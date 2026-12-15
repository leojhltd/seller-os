// 卖家精灵 (SellerSprite) API 适配层
// 网关: https://api.sellersprite.com/
// 鉴权: Header secret-key
// 文档: https://sellersprite.github.io/
// 密钥优先级：DB（app_settings.sellersprite_key_enc）> 环境变量 SELLERSPRITE_KEY
// 路由 POST /api/sellersprite/save 保存后自动热加载，**不需要重启**

import { cachedCall, clearCache, type CacheOptions } from './cache.js';
import db from '../db.js';
import { decryptSecret } from './crypto.js';

const BASE_URL = 'https://api.sellersprite.com';

// ---------- 密钥热加载 ----------
// 模块级可变状态，refreshSpriteKey() 会更新它。
let _currentKey: string = '';
let _lastRefreshAt = 0;

export function refreshSpriteKey(): string {
  // 1) 先从 DB 读（应用配置页保存的加密值）
  try {
    const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('sellersprite_key_enc') as any;
    if (row?.value) {
      const decrypted = decryptSecret(row.value);
      if (decrypted) {
        _currentKey = decrypted;
        _lastRefreshAt = Date.now();
        return _currentKey;
      }
    }
  } catch {
    // db 还没 ready → 跳过，用 env
  }
  // 2) fallback 到环境变量
  _currentKey = (process.env.SELLERSPRITE_KEY || '').trim();
  _lastRefreshAt = Date.now();
  return _currentKey;
}

function getKey(): string {
  // 懒加载：首次调用时从 DB/env 读一次（之后靠 refreshSpriteKey 手动触发）
  if (!_currentKey) refreshSpriteKey();
  return _currentKey;
}

export const SELLERSPRITE_ENABLED = () => getKey().length > 0;

// ---------- 统一 fetch ----------

interface SpriteApiResponse<T = any> {
  code: 'OK' | string;
  message: string;
  data: T | null;
}

export class SpriteApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'SpriteApiError';
    this.code = code;
  }
}

async function spriteFetch<T>(
  method: 'GET' | 'POST',
  path: string,
  params?: Record<string, any>,
): Promise<T | null> {
  const key = getKey();
  if (!key) return null;

  const url = new URL(`${BASE_URL}${path}`);
  let body: string | undefined;

  if (method === 'GET' && params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  } else if (method === 'POST' && params) {
    body = JSON.stringify(params);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000); // 15s 超时

  try {
    const resp = await fetch(url, {
      method,
      headers: {
        'secret-key': key,
        'Content-Type': 'application/json;charset=utf-8',
        'Accept': 'application/json',
      },
      body,
      signal: controller.signal,
    });

    if (!resp.ok) {
      console.warn(`[sellersprite] HTTP ${resp.status} ${method} ${path}`);
      return null;
    }

    const json = (await resp.json()) as SpriteApiResponse<T>;
    if (json.code !== 'OK') {
      console.warn(`[sellersprite] ${json.code} ${json.message}`);
      return null;
    }
    return json.data;
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      console.warn(`[sellersprite] timeout ${method} ${path}`);
    } else {
      console.warn(`[sellersprite] error ${method} ${path}: ${e?.message ?? e}`);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- 缓存配置（不同端点不同 TTL）----------

const CACHE: Record<string, CacheOptions> = {
  // 选品/竞品：数据更新慢，7 天
  productResearch:       { provider: 'sellersprite', endpoint: 'product/research',         ttl: 7 * 24 * 3600 },
  competitorLookup:      { provider: 'sellersprite', endpoint: 'product/competitor-lookup', ttl: 7 * 24 * 3600 },
  productNode:           { provider: 'sellersprite', endpoint: 'product/node',              ttl: 30 * 24 * 3600 }, // 类目几乎不变
  asinDetail:            { provider: 'sellersprite', endpoint: 'product/detail',             ttl: 3 * 24 * 3600 },

  // 关键词：3 天更新一次够了
  keywordMiner:          { provider: 'sellersprite', endpoint: 'keyword/miner',             ttl: 3 * 24 * 3600 },
  keywordResearch:       { provider: 'sellersprite', endpoint: 'keyword/research',          ttl: 3 * 24 * 3600 },
  keywordDistribution:   { provider: 'sellersprite', endpoint: 'keyword/distribution',      ttl: 7 * 24 * 3600 },
  reverseAsin:           { provider: 'sellersprite', endpoint: 'traffic/keyword',            ttl: 7 * 24 * 3600 },
  googleTrends:          { provider: 'sellersprite', endpoint: 'google/trends',             ttl: 7 * 24 * 3600 },

  // 销量估算：1 天刷一次
  salesEstimatorAsin:    { provider: 'sellersprite', endpoint: 'sales-estimator/asin',      ttl: 24 * 3600 },
  salesEstimatorBsr:     { provider: 'sellersprite', endpoint: 'sales-estimator/bsr',       ttl: 24 * 3600 },
};

// ---------- 对外 API ----------

/** 1. 选品搜索 — 替换 SQLite products 表 */
export async function productResearch(params: {
  marketplace: string;           // US / UK / DE / JP / CA ...
  keyword?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  nodeIdPath?: string;
  page?: number;
  size?: number;
}) {
  return cachedCall(params, CACHE.productResearch, () =>
    spriteFetch<any[]>('POST', '/v1/product/research', params)
  );
}

/** 2. 竞品查找 — 按品牌/卖家名/ASIN 列表 */
export async function competitorLookup(params: {
  marketplace: string;
  brand?: string;
  sellerName?: string;
  asins?: string[];
  page?: number;
  size?: number;
}) {
  return cachedCall(params, CACHE.competitorLookup, () =>
    spriteFetch<any[]>('POST', '/v1/product/competitor-lookup', params)
  );
}

/** 3. ASIN 详情 */
export async function asinDetail(marketplace: string, asin: string) {
  return cachedCall({ marketplace, asin }, CACHE.asinDetail, () =>
    spriteFetch<any>('GET', `/v1/product/detail`, { marketplace, asin })
  );
}

/** 4. 关键词挖掘 */
export async function keywordMiner(params: {
  marketplace: string;
  keyword: string;
  historyDate?: string;   // yyyyMM，默认近 30 天
  minSearch?: number;
  page?: number;
  size?: number;
}) {
  return cachedCall(params, CACHE.keywordMiner, () =>
    spriteFetch<any[]>('GET', '/v1/keyword/miner', params)
  );
}

/** 5. Reverse ASIN — 反查 ASIN 的所有流量关键词（最吃配额） */
export async function reverseAsin(marketplace: string, asin: string) {
  return cachedCall({ marketplace, asin }, CACHE.reverseAsin, () =>
    spriteFetch<any[]>('POST', '/v1/traffic/keyword', { marketplace, asin })
  );
}

/** 6. Google Trends */
export async function googleTrends(keyword: string, geo = 'US') {
  return cachedCall({ keyword, geo }, CACHE.googleTrends, () =>
    spriteFetch<any>('GET', '/v1/google/trends', { keyword, geo })
  );
}

/** 7. ASIN 销量估算 */
export async function asinSalesEstimator(marketplace: string, asin: string) {
  return cachedCall({ marketplace, asin }, CACHE.salesEstimatorAsin, () =>
    spriteFetch<any>('GET', `/v1/sales-estimator/asin`, { marketplace, asin })
  );
}

// ---------- 状态 / 工具 ----------

export function getSpriteStatus() {
  refreshSpriteKey();
  const key = _currentKey;
  return {
    enabled: key.length > 0,
    hasKey: key.length > 0,
    keyPrefix: key ? key.slice(0, 6) + '****' : '',
    keyLength: key.length,
    baseUrl: BASE_URL,
    lastRefreshAt: _lastRefreshAt || null,
  };
}

/** 清理所有卖家精灵缓存（手动 / 后台同步前清） */
export function clearSpriteCache() {
  return clearCache('sellersprite');
}
