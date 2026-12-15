import { Router } from 'express';
import db from '../db.js';
import { ok, fail } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';
import { getStoreAdsConfig } from '../middleware/store.js';
import { requireAdsConfig, AdsApiError, AdsApiNotConfiguredError } from '../services/adsApiClient.js';
import { updateCampaignOnAmazon, updateKeywordBidOnAmazon, updateKeywordStatusOnAmazon } from '../services/adsApiClient.js';
import { guardAdsByInventory } from '../services/adsGuard.js';
import { syncCampaigns } from '../services/adsSync.js';

const router = Router();

router.get('/', (req: AuthRequest, res) => {
  // 每次读列表前先跑一次库存守卫：产品可售库存 ≤ 1 时自动暂停广告 + 禁用竞价
  const guard = guardAdsByInventory(req.storeId!);

  const { type, status } = req.query;
  const clauses: string[] = ['store_id = ?'];
  const args: any[] = [req.storeId!];
  if (type) { clauses.push('type = ?'); args.push(type); }
  if (status) { clauses.push('status = ?'); args.push(status); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const rows = db.prepare(`SELECT * FROM campaigns ${where} ORDER BY type ASC, name ASC`).all(...args) as any[];
  const list = rows.map((r) => ({
    id: r.id, name: r.name, type: r.type, status: r.status,
    budget: r.budget, spend: r.spend, clicks: r.clicks, impressions: r.impressions,
    orders: r.orders, sales: r.sales, roas: r.sales > 0 ? +(r.sales / r.spend).toFixed(1) : 0,
    acos: r.sales > 0 ? +(r.spend / r.sales * 100).toFixed(1) : 0,
    ctr: r.ctr, cpc: r.cpc, cvr: r.cvr,
  }));

  // 汇总
  const totals = rows.reduce(
    (acc, a) => {
      acc.spend += a.spend; acc.sales += a.sales; acc.orders += a.orders;
      acc.clicks += a.clicks; acc.impressions += a.impressions;
      return acc;
    },
    { spend: 0, sales: 0, orders: 0, clicks: 0, impressions: 0 }
  );
  const weightedAcos = totals.sales > 0 ? +(totals.spend / totals.sales * 100).toFixed(1) : 0;
  ok(res, { list, totals: { ...totals, weightedAcos }, inventoryGuard: guard });
});

// GET /api/ads/keywords?campaignId=c1 — 某活动下的投放关键词/定向 + 单次点击竞价
router.get('/keywords', (req: AuthRequest, res) => {
  const campaignId = String(req.query.campaignId ?? '').trim();
  if (!campaignId) return fail(res, '缺少 campaignId', 400);

  const rows = db.prepare(
    'SELECT * FROM ad_keywords WHERE store_id = ? AND campaign_id = ? ORDER BY spend DESC, text ASC'
  ).all(req.storeId!, campaignId) as any[];

  const list = rows.map((r) => ({
    id: r.id,
    campaignId: r.campaign_id,
    text: r.text,
    matchType: r.match_type,
    bid: r.bid,
    suggestedBid: r.suggested_bid,
    status: r.status,
    impressions: r.impressions,
    clicks: r.clicks,
    spend: r.spend,
    orders: r.orders,
    sales: r.sales,
    acos: r.sales > 0 ? +(r.spend / r.sales * 100).toFixed(1) : 0,
  }));
  ok(res, { list });
});

// GET /api/ads/search-terms?campaignId=c1 — 客户实际搜索词（Search Term Report）
router.get('/search-terms', (req: AuthRequest, res) => {
  const campaignId = String(req.query.campaignId ?? '').trim();
  if (!campaignId) return fail(res, '缺少 campaignId', 400);

  const rows = db.prepare(
    'SELECT * FROM ad_search_terms WHERE store_id = ? AND campaign_id = ? ORDER BY sales DESC, clicks DESC, term ASC'
  ).all(req.storeId!, campaignId) as any[];

  const list = rows.map((r) => ({
    id: r.id,
    campaignId: r.campaign_id,
    term: r.term,
    triggeredBy: r.triggered_by,
    impressions: r.impressions,
    clicks: r.clicks,
    spend: r.spend,
    orders: r.orders,
    sales: r.sales,
    acos: r.sales > 0 ? +(r.spend / r.sales * 100).toFixed(1) : 0,
  }));
  ok(res, { list });
});

// POST /api/ads/keywords — 自定义添加投放关键词
// 暂为演示模式写本地：真实 Amazon 需先有 adGroup 层级，后续接入
router.post('/keywords', (req: AuthRequest, res) => {
  const campaignId = String(req.body?.campaignId ?? '').trim();
  const text = String(req.body?.text ?? '').trim();
  const matchType = String(req.body?.matchType ?? 'exact').trim();
  const rawBid = req.body?.bid;

  if (!campaignId) return fail(res, '缺少 campaignId', 400);
  if (!text) return fail(res, '关键词不能为空', 400);
  if (!['exact', 'phrase', 'broad', 'asin', 'category'].includes(matchType)) {
    return fail(res, '匹配方式不合法', 400);
  }
  if (typeof rawBid !== 'number' || !Number.isFinite(rawBid) || rawBid < 0.02 || rawBid > 100) {
    return fail(res, '竞价需要 0.02–100 之间的数字', 400);
  }

  const camp = db.prepare('SELECT id FROM campaigns WHERE store_id = ? AND id = ?')
    .get(req.storeId!, campaignId) as any;
  if (!camp) return fail(res, '活动不存在', 404);

  const dup = db.prepare(
    'SELECT id FROM ad_keywords WHERE store_id = ? AND campaign_id = ? AND lower(text) = lower(?)'
  ).get(req.storeId!, campaignId, text) as any;
  if (dup) return fail(res, '该关键词已存在', 409);

  const bid = Math.round(rawBid * 100) / 100;
  const id = `ak${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  db.prepare(`INSERT INTO ad_keywords
    (store_id, id, campaign_id, text, match_type, bid, suggested_bid, status, updated_at)
    VALUES (?,?,?,?,?,?,?, 'enabled', ?)`)
    .run(req.storeId!, id, campaignId, text, matchType, bid, bid, new Date().toISOString());

  ok(res, {
    keyword: {
      id, campaignId, text, matchType, bid, suggestedBid: bid, status: 'enabled',
      impressions: 0, clicks: 0, spend: 0, orders: 0, sales: 0, acos: 0,
    },
    mode: 'demo',
  }, '已添加关键词（演示模式，未同步 Amazon）');
});

// POST /api/ads/diagnose — 模拟 ACOS 诊断（后续改为调 Search Term Report）
router.post('/diagnose', (_req, res) => {
  ok(res, {
    summary: '本次诊断覆盖 8 个活动，3 个建议立即调整。',
    findings: [
      { campaign: 'CO-Kettle-Auto', issue: 'ACOS 33.3% 远超阈值', suggestion: '暂停 25% 竞价，7 天后验证' },
      { campaign: 'Brand-Defense-SD', issue: '零转化花费', suggestion: '整活动暂停一周观察' },
      { campaign: 'TR-Backpack-Competitor', issue: '竞品词流量分散', suggestion: 'Top 5 ASIN 提价 10%，否定长尾' },
    ],
    nextAction: '建议执行 ACOS 阶梯降 Skill (sk-017)',
  });
});

// POST /api/ads/sync — 从 Amazon Ads API 拉取 Campaigns + Summary 存本地
router.post('/sync', async (req: AuthRequest, res, next) => {
  try {
    const cfg = requireAdsConfig(getStoreAdsConfig(req.storeId!));
    const result = await syncCampaigns(req.storeId!, cfg);
    ok(res, result, `同步完成：更新 ${result.updated} 条 Campaign`);
  } catch (e) {
    if (e instanceof AdsApiNotConfiguredError) return fail(res, e.message, 400);
    if (e instanceof AdsApiError) return fail(res, `Ads API 错误 ${e.status}: ${e.message}`, e.status === 429 ? 429 : 502);
    next(e);
  }
});

// PATCH /api/ads/campaigns/:id — 更新单个 Campaign 的状态或预算
// 有 Ads API 凭证 → 真调 Amazon + 覆盖本地；无凭证 → 演示模式直接改本地
router.patch('/campaigns/:id', async (req: AuthRequest, res, next) => {
  const id = String(req.params.id ?? '').trim();
  if (!id) return fail(res, 'Campaign ID 缺失', 400);
  const row = db.prepare('SELECT * FROM campaigns WHERE store_id = ? AND id = ?').get(req.storeId!, id) as any;
  if (!row) return fail(res, 'Campaign 不存在', 404);

  const body = req.body ?? {};
  const allowedStates = ['enabled', 'paused', 'archived'] as const;
  const newState = typeof body.state === 'string' && allowedStates.includes(body.state as any)
    ? (body.state as typeof allowedStates[number]) : undefined;
  const newBudget = typeof body.dailyBudget === 'number' && body.dailyBudget >= 0 && body.dailyBudget <= 100000
    ? Math.round(body.dailyBudget * 100) / 100 : undefined;

  if (!newState && newBudget === undefined) return fail(res, '需要 state 或 dailyBudget 至少一项', 400);

  const hasAdsCred = !!getStoreAdsConfig(req.storeId!);

  try {
    if (hasAdsCred) {
      // 真调 Amazon
      await updateCampaignOnAmazon(getStoreAdsConfig(req.storeId!)!, {
        campaignId: id,
        type: row.type,
        state: newState,
        dailyBudget: newBudget,
      });
      // Amazon 成功后拉一次该 Campaign 的 summary 覆盖本地（轻量）
      try {
        const { syncOneCampaignFromAmazon } = await import('../services/adsSync.js');
        await syncOneCampaignFromAmazon(req.storeId!, getStoreAdsConfig(req.storeId!)!, row.type, id);
      } catch {
        // summary 拉不到也没事，至少本地 state/budget 先更新
      }
    }

    // 本地更新（无论真调还是演示模式）
    const sets: string[] = [];
    const args: any[] = [];
    if (newState) { sets.push('status = ?'); args.push(newState); }
    if (newBudget !== undefined) { sets.push('budget = ?'); args.push(newBudget); }
    if (!sets.length) return ok(res, { id, state: row.status, budget: row.budget }, '无变更');
    args.push(new Date().toISOString(), req.storeId!, id);
    db.prepare(`UPDATE campaigns SET ${sets.join(', ')}, updated_at = ? WHERE store_id = ? AND id = ?`).run(...args);

    const updated = db.prepare('SELECT * FROM campaigns WHERE store_id = ? AND id = ?').get(req.storeId!, id) as any;
    ok(res, {
      id: updated.id, type: updated.type, status: updated.status, budget: updated.budget,
      mode: hasAdsCred ? 'amazon' : 'demo',
    }, hasAdsCred ? '已同步到 Amazon' : '演示模式：已更新本地（未同步 Amazon）');
  } catch (e) {
    if (e instanceof AdsApiNotConfiguredError) {
      // 走到这里说明在有凭证判断后凭证丢了，fallback 到演示模式
      const sets: string[] = [];
      const args: any[] = [];
      if (newState) { sets.push('status = ?'); args.push(newState); }
      if (newBudget !== undefined) { sets.push('budget = ?'); args.push(newBudget); }
      db.prepare(`UPDATE campaigns SET ${sets.join(', ')}, updated_at = ? WHERE store_id = ? AND id = ?`).run(...args, new Date().toISOString(), req.storeId!, id);
      return ok(res, { id, mode: 'demo' }, '演示模式：已更新本地');
    }
    if (e instanceof AdsApiError) return fail(res, `Ads API 错误 ${e.status}: ${e.message}`, e.status === 429 ? 429 : 502);
    next(e);
  }
});

// PATCH /api/ads/keywords/:id — 调整单次点击竞价（bid）
// 有 Ads API 凭证 → 真调 Amazon；无凭证 → 演示模式直接改本地
router.patch('/keywords/:id', async (req: AuthRequest, res, next) => {
  const id = String(req.params.id ?? '').trim();
  if (!id) return fail(res, '关键词 ID 缺失', 400);

  const row = db.prepare('SELECT * FROM ad_keywords WHERE store_id = ? AND id = ?').get(req.storeId!, id) as any;
  if (!row) return fail(res, '关键词不存在', 404);

  const rawBid = req.body?.bid;
  const rawStatus = req.body?.status;
  const hasBid = rawBid !== undefined;
  const hasStatus = rawStatus !== undefined;
  if (!hasBid && !hasStatus) return fail(res, '需要 bid 或 status', 400);

  let newBid: number | undefined;
  if (hasBid) {
    if (typeof rawBid !== 'number' || !Number.isFinite(rawBid) || rawBid < 0.02 || rawBid > 100) {
      return fail(res, '竞价需要 0.02–100 之间的数字', 400);
    }
    newBid = Math.round(rawBid * 100) / 100;
  }
  let newStatus: 'enabled' | 'disabled' | undefined;
  if (hasStatus) {
    if (rawStatus !== 'enabled' && rawStatus !== 'disabled') {
      return fail(res, 'status 只能是 enabled 或 disabled', 400);
    }
    newStatus = rawStatus;
  }

  // 竞价/状态挂在该活动对应的广告类型下（SP/SB 用 keywords 端点，SD 用 targets 端点）
  const camp = db.prepare('SELECT type FROM campaigns WHERE store_id = ? AND id = ?')
    .get(req.storeId!, row.campaign_id) as any;
  const cfg = getStoreAdsConfig(req.storeId!);
  const hasAdsCred = !!cfg;

  const applyLocal = () => {
    const sets: string[] = [];
    const vals: any[] = [];
    if (newBid !== undefined) { sets.push('bid = ?'); vals.push(newBid); }
    if (newStatus !== undefined) { sets.push('status = ?'); vals.push(newStatus); }
    sets.push('updated_at = ?'); vals.push(new Date().toISOString());
    db.prepare(`UPDATE ad_keywords SET ${sets.join(', ')} WHERE store_id = ? AND id = ?`)
      .run(...vals, req.storeId!, id);
  };

  try {
    if (hasAdsCred && camp) {
      if (newBid !== undefined) {
        await updateKeywordBidOnAmazon(cfg!, { keywordId: id, type: camp.type, bid: newBid });
      }
      if (newStatus !== undefined) {
        await updateKeywordStatusOnAmazon(cfg!, { keywordId: id, type: camp.type, status: newStatus });
      }
    }
    applyLocal();
    ok(
      res,
      { id, bid: newBid ?? row.bid, status: newStatus ?? row.status, mode: hasAdsCred ? 'amazon' : 'demo' },
      hasAdsCred ? '已同步到 Amazon' : '演示模式：已更新本地（未同步 Amazon）'
    );
  } catch (e) {
    if (e instanceof AdsApiNotConfiguredError) {
      // 有凭证判断后凭证丢失，fallback 到演示模式
      applyLocal();
      return ok(res, { id, bid: newBid ?? row.bid, status: newStatus ?? row.status, mode: 'demo' }, '演示模式：已更新本地');
    }
    if (e instanceof AdsApiError) return fail(res, `Ads API 错误 ${e.status}: ${e.message}`, e.status === 429 ? 429 : 502);
    next(e);
  }
});

export default router;
