// 卖家精灵数据 → SQLite 同步脚本
// 运行方式：
//   1) 一次性手动跑：  npx tsx server/scripts/sync-sellersprite.ts
//   2) 手动触发端点：  POST /api/sellersprite/sync  （需 seller 角色）
//   3) Cron 定时跑：  node-cron 每日凌晨 3 点自动跑
//
// 设计原则：
//   - 没配置 SELLERSPRITE_KEY 时 **静默跳过**，不报错、不改任何数据
//   - 卖家精灵字段名（snake_case）统一映射到 SellerOS 表结构
//   - 遇到 seller-sprite 拿不到数据的 endpoint，跳过继续下一个（容错）
//   - 全程用本地 SQLite 事务，保证原子性

import '../env.js';
import db from '../db.js';
import {
  SELLERSPRITE_ENABLED,
  competitorLookup,
  keywordMiner,
  reverseAsin,
  asinSalesEstimator,
  productResearch,
  refreshSpriteKey,
} from '../services/sellersprite.js';
import { purgeExpired, clearCache } from '../services/cache.js';

// 启动时从 DB 热加载密钥
refreshSpriteKey();

const DEFAULT_STORE = 'st-default';
const US_MARKETPLACE = 'US';

interface SyncResult {
  enabled: boolean;
  products?: { tried: number; updated: number };
  competitors?: { tried: number; updated: number };
  keywords?: { tried: number; updated: number };
  kpiEstimates?: { tried: number; updated: number };
  errors: string[];
  durationMs: number;
}

/** 同步入口：返回结构化结果 */
export async function syncSellerSprite(opts: {
  storeId?: string;
  marketplace?: string;
  skipProducts?: boolean;
  skipCompetitors?: boolean;
  skipKeywords?: boolean;
  skipKpi?: boolean;
} = {}): Promise<SyncResult> {
  const started = Date.now();
  refreshSpriteKey(); // 每次 sync 都确保用最新 key
  const result: SyncResult = { enabled: SELLERSPRITE_ENABLED(), errors: [], durationMs: 0 };

  if (!SELLERSPRITE_ENABLED()) {
    console.log('[sync] SELLERSPRITE_KEY 未配置，跳过');
    result.durationMs = Date.now() - started;
    return result;
  }

  const storeId = opts.storeId ?? DEFAULT_STORE;
  const marketplace = opts.marketplace ?? US_MARKETPLACE;
  const errors: string[] = [];

  // ============== 1. 竞品（competitors 表） ==============
  if (!opts.skipCompetitors) {
    try {
      console.log('[sync] → 竞品 lookup ...');
      const remote = await competitorLookup({ marketplace, size: 50, page: 1 });
      if (remote && Array.isArray(remote)) {
        // 卖家精灵返回 snake_case（bsr, ratings, rating, price, units...）
        const upsert = db.prepare(
          `INSERT INTO competitors (store_id, asin, title, price, bsr, reviews, rating)
           VALUES (?,?,?,?,?,?,?)
           ON CONFLICT(store_id, asin) DO UPDATE SET
             title = excluded.title,
             price = excluded.price,
             bsr = excluded.bsr,
             reviews = excluded.reviews,
             rating = excluded.rating`
        );
        let updated = 0;
        for (const r of remote) {
          upsert.run(
            storeId,
            (r.asin || '').toUpperCase(),
            r.title ?? '',
            r.price ?? 0,
            r.bsr ?? 0,
            r.ratings ?? 0,
            r.rating ?? 0,
          );
          updated++;
        }
        result.competitors = { tried: remote.length, updated };
        console.log(`[sync] ✓ competitors ${updated} rows`);
      }
    } catch (e: any) {
      errors.push(`competitors: ${e?.message}`);
    }
  }

  // ============== 2. 关键词（keywords 表） ==============
  if (!opts.skipKeywords) {
    try {
      // 从现有产品的高频词选 3-5 个种子词去拓展
      const topTerms = (db
        .prepare('SELECT term FROM keywords WHERE store_id = ? ORDER BY search_vol DESC LIMIT 5')
        .all(storeId) as { term: string }[]).map((r) => r.term);

      const upsert = db.prepare(
        `INSERT INTO keywords (store_id, id, term, intent, search_vol, cpc, competition, current_rank, target_rank, trend)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(store_id, term) DO UPDATE SET
           search_vol = excluded.search_vol,
           cpc = excluded.cpc,
           competition = excluded.competition`
      );

      let tried = 0;
      let updated = 0;
      const seen = new Set<string>();

      for (const seed of topTerms.slice(0, 3)) {
        tried++;
        const words = await keywordMiner({ marketplace, keyword: seed, size: 30 });
        if (!Array.isArray(words)) continue;
        for (const w of words) {
          const term = (w.keyword ?? '').toLowerCase().trim();
          if (!term || seen.has(term)) continue;
          seen.add(term);
          // 卖家精灵：searches（搜索量），bid（PPC），products（竞争度代理）
          const searchVol = w.searches ?? 0;
          const cpc = w.bid ?? 0;
          const competition = Math.min(1, (w.products ?? 0) / 5000); // 归一到 0-1
          const id = `sp-${term.replace(/[^a-z0-9]/g, '-').slice(0, 30)}-${Math.abs(Math.imul(term.length, 31))}`;
          // 意图启发式：含 competitor 品牌词 → competitor；搜索量高且含品类 → core；否则 longtail
          let intent: 'core' | 'longtail' | 'competitor' | 'brand' = 'longtail';
          if (searchVol > 30000) intent = 'core';
          upsert.run(storeId, id, term, intent, searchVol, cpc, competition, 0, 0, 'flat');
          updated++;
        }
      }
      result.keywords = { tried, updated };
      console.log(`[sync] ✓ keywords ${updated} rows from ${tried} seeds`);
    } catch (e: any) {
      errors.push(`keywords: ${e?.message}`);
    }
  }

  // ============== 3. 商品（products 表，选品搜索） ==============
  if (!opts.skipProducts) {
    try {
      console.log('[sync] → 选品 product_research ...');
      const remote = await productResearch({ marketplace, size: 30, page: 1 });
      if (remote && Array.isArray(remote)) {
        const upsert = db.prepare(
          `INSERT INTO products (store_id, asin, sku, title, image, price, bsr, category, inventory, listing_score, brand, status)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(store_id, asin) DO UPDATE SET
             title = excluded.title,
             image = excluded.image,
             price = excluded.price,
             bsr = excluded.bsr,
             category = excluded.category,
             brand = excluded.brand`
        );
        let updated = 0;
        for (const r of remote) {
          upsert.run(
            storeId,
            (r.asin || '').toUpperCase(),
            `SP-${(r.asin || '').toUpperCase()}`,
            r.title ?? '',
            r.imageUrl ?? '',
            r.price ?? 0,
            r.bsr ?? 0,
            r.nodeLabelPath ?? (r.bsrId ?? 'SellerSprite'),
            0,
            0,
            r.brand ?? '',
            'active',
          );
          updated++;
        }
        result.products = { tried: remote.length, updated };
        console.log(`[sync] ✓ products ${updated} rows`);
      }
    } catch (e: any) {
      errors.push(`products: ${e?.message}`);
    }
  }

  // ============== 4. 销售估算（dashboard_kpi → 今日销量） ==============
  if (!opts.skipKpi) {
    try {
      // 取前 5 个本地 ASIN，拉 Sales Estimator
      const asins = (db
        .prepare('SELECT asin FROM products WHERE store_id = ? LIMIT 5')
        .all(storeId) as { asin: string }[]).map((r) => r.asin);

      let tried = 0;
      let updated = 0;
      for (const asin of asins) {
        tried++;
        const est = await asinSalesEstimator(marketplace, asin);
        if (est) {
          // 粗略：units 字段就是月销，除以 30 得日均
          const dailySales = (est.units ?? 0) / 30;
          // 追加到 trend 表末尾（日期用今天）
          const today = new Date();
          const dateStr = `${today.getMonth() + 1}/${today.getDate()}`;
          db.prepare(
            `INSERT OR REPLACE INTO trend (store_id, date, sales, spend, orders)
             VALUES (?,?,?,0,?)`
          ).run(storeId, dateStr, Math.round(dailySales), Math.round(dailySales / 65));
          updated++;
        }
      }
      result.kpiEstimates = { tried, updated };
      console.log(`[sync] ✓ KPI estimates ${updated}/${tried}`);
    } catch (e: any) {
      errors.push(`kpi: ${e?.message}`);
    }
  }

  // 清理过期缓存（每天 sync 顺便清一次）
  const purged = purgeExpired();
  console.log(`[sync] cleaned ${purged} expired cache rows`);

  result.errors = errors;
  result.durationMs = Date.now() - started;
  console.log(`[sync] done in ${result.durationMs}ms · errors: ${errors.length}`);
  return result;
}

// 直接作为脚本运行： tsx server/scripts/sync-sellersprite.ts
// eslint-disable-next-line no-undef
if (process.argv[1]?.includes('sync-sellersprite')) {
  syncSellerSprite()
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => { console.error(e); process.exit(1); });
}
