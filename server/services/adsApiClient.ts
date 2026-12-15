// Amazon Ads API 客户端
// 与 SP-API 独立：endpoint 不同、refresh token scope 不同、header 需要 Amazon-Advertising-API-Scope
// 认证：同一套 OAuth2，但 Ads API 用 ads scope 的 refresh token（前缀通常是 Atzr...）
import { decryptSecret } from './crypto.js';

export interface AdsConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  advertiserId: string;
  region: 'na' | 'eu' | 'fe';
}

export class AdsApiNotConfiguredError extends Error {
  constructor(m = 'Ads API 未配置') {
    super(m);
    this.name = 'AdsApiNotConfiguredError';
  }
}

export class AdsApiError extends Error {
  status: number;
  body: any;
  constructor(message: string, status: number, body?: any) {
    super(message);
    this.name = 'AdsApiError';
    this.status = status;
    this.body = body;
  }
}

// Ads API 各区域 token endpoint 和 resource endpoint
export const ADS_ENDPOINTS: Record<string, { tokenUrl: string; apiHost: string }> = {
  na: { tokenUrl: 'https://api.amazon.com/auth/o2/token', apiHost: 'https://advertising-api.amazon.com' },
  eu: { tokenUrl: 'https://api.amazon.co.uk/auth/o2/token', apiHost: 'https://advertising-api-eu.amazon.com' },
  fe: { tokenUrl: 'https://api.amazon.co.jp/auth/o2/token', apiHost: 'https://advertising-api-fe.amazon.com' },
};

export function requireAdsConfig(cfg: AdsConfig | null | undefined): AdsConfig {
  if (!cfg || !cfg.clientId || !cfg.clientSecret || !cfg.refreshToken || !cfg.advertiserId) {
    throw new AdsApiNotConfiguredError('Ads API 凭证未完整配置（需要 Client ID / Secret / Refresh Token / Advertiser ID）');
  }
  return cfg;
}

export function adsConfigStatus(cfg: AdsConfig | null | undefined): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!cfg || !cfg.clientId) missing.push('Client ID');
  if (!cfg?.clientSecret) missing.push('Client Secret');
  if (!cfg?.refreshToken) missing.push('Refresh Token');
  if (!cfg?.advertiserId) missing.push('Advertiser ID');
  return { ok: missing.length === 0, missing };
}

// —— Token 缓存（按 config identity 缓存，支持多店铺并发）——
interface TokenEntry { token: string; expiresAt: number }
const tokenCache = new Map<string, TokenEntry>();
function cacheKey(cfg: AdsConfig): string {
  return `${cfg.region}:${cfg.advertiserId}:${cfg.refreshToken.slice(0, 12)}`;
}
function invalidateToken(cfg: AdsConfig) { tokenCache.delete(cacheKey(cfg)); }

async function fetchAccessToken(cfg: AdsConfig): Promise<string> {
  const key = cacheKey(cfg);
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;

  const ep = ADS_ENDPOINTS[cfg.region];
  const resp = await fetch(ep.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
    }),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new AdsApiError(`Ads token 换取失败 ${resp.status}: ${text.slice(0, 300)}`, resp.status);
  }
  const json = await resp.json();
  const token = json.access_token;
  const expiresIn = Number(json.expires_in ?? 3600);
  tokenCache.set(key, { token, expiresAt: Date.now() + expiresIn * 1000 });
  return token;
}

// —— 请求封装 ——
export interface AdsRequest {
  cfg: AdsConfig;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  path: string;                // 例如 "/sb/v4/campaigns/list"
  query?: Record<string, string | number | boolean | undefined>;
  body?: any;
  timeoutMs?: number;
}

export async function adsFetch<T = any>(req: AdsRequest): Promise<T> {
  const cfg = requireAdsConfig(req.cfg);
  const token = await fetchAccessToken(cfg);
  const ep = ADS_ENDPOINTS[cfg.region];

  let url = ep.apiHost + req.path;
  if (req.query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(req.query)) {
      if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
    }
    const qs = params.toString();
    if (qs) url += '?' + qs;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 30_000);

  const resp = await fetch(url, {
    method: req.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Amazon-Advertising-API-ClientId': cfg.clientId,
      'Amazon-Advertising-API-Scope': cfg.advertiserId,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
    signal: controller.signal,
  }).finally(() => clearTimeout(timer));

  if (resp.status === 401) {
    invalidateToken(cfg);
    // 单次重试
    const token2 = await fetchAccessToken(cfg);
    const resp2 = await fetch(url, {
      method: req.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token2}`,
        'Amazon-Advertising-API-ClientId': cfg.clientId,
        'Amazon-Advertising-API-Scope': cfg.advertiserId,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
    });
    return parseAdsResponse<T>(resp2);
  }

  return parseAdsResponse<T>(resp);
}

async function parseAdsResponse<T>(resp: Response): Promise<T> {
  const text = await resp.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch {
    if (!resp.ok) throw new AdsApiError(`Ads API ${resp.status}: ${text.slice(0, 300)}`, resp.status);
    return null as any;
  }
  if (!resp.ok) {
    const msg = json?.message || json?.error_description || json?.errors?.[0]?.message || `Ads API ${resp.status}`;
    throw new AdsApiError(msg, resp.status, json);
  }
  return json as T;
}

// 便捷：POST /path/list（Ads API Campaigns List 风格）
export async function adsList<T>(cfg: AdsConfig, path: string, body?: any): Promise<T[]> {
  const resp = await adsFetch<any>({ cfg, method: 'POST', path, body: body ?? {} });
  if (Array.isArray(resp)) return resp as T[];
  if (resp && typeof resp === 'object') {
    for (const k of ['campaigns', 'results', 'items', 'data', 'adGroupList', 'adGroups']) {
      if (Array.isArray(resp[k])) return resp[k] as T[];
    }
  }
  return [];
}

// —— 写操作：更新 Campaign ——
// 按 type 路由到正确的 endpoint + 字段名略有不同
const UPDATE_ENDPOINTS: Record<string, string> = {
  SP: '/sp/campaigns',
  SB: '/sb/v4/campaigns',
  SD: '/sd/campaigns',
};

// Ads API 接受的 state 值大小写风格不统一，统一转大写下划线
function normStateForApi(s: string): string {
  const v = String(s).toUpperCase().replace(/[^A-Z_]/g, '');
  if (v === 'ARCHIVE' || v === 'ARCHIVED') return 'ARCHIVE';
  if (v === 'PAUSE' || v === 'PAUSED') return 'PAUSE';
  // enabled / enabled 或 ENABLE 都接受 → ENABLE
  return 'ENABLE';
}

export interface UpdateCampaignInput {
  campaignId: string;
  type: 'SP' | 'SB' | 'SD';
  state?: 'enabled' | 'paused' | 'archived';
  dailyBudget?: number;
}

export async function updateCampaignOnAmazon(cfg: AdsConfig, input: UpdateCampaignInput): Promise<{ success: boolean; campaignId: string }> {
  const path = UPDATE_ENDPOINTS[input.type];
  if (!path) throw new AdsApiError(`不支持的 Campaign 类型 ${input.type}`, 400);

  const body: any = { campaignId: input.campaignId };
  if (input.state) body.state = normStateForApi(input.state);
  if (typeof input.dailyBudget === 'number') {
    body.dailyBudget = Math.round(input.dailyBudget * 100) / 100;
    body.budgetType = 'DAILY';
  }

  // 有些 endpoint 支持单对象，有些需要数组 → 两种都试
  try {
    await adsFetch<any>({ cfg, method: 'PUT', path, body });
    return { success: true, campaignId: input.campaignId };
  } catch (e1) {
    // 如果单对象失败（SB 尤其常见），试数组包装
    try {
      await adsFetch<any>({ cfg, method: 'PUT', path, body: [body] });
      return { success: true, campaignId: input.campaignId };
    } catch {
      // 原始错误更有信息量
      throw e1;
    }
  }
}

// —— 写操作：更新投放关键词/定向的单次点击竞价（bid） ——
// 竞价挂在关键词（SP/SB）或定向（SD）层级，不是 Campaign 层级
const KEYWORD_ENDPOINTS: Record<string, string> = {
  SP: '/sp/keywords',
  SB: '/sb/v4/keywords',
  SD: '/sd/targets',
};

export interface UpdateKeywordBidInput {
  keywordId: string;
  type: 'SP' | 'SB' | 'SD';
  bid: number;
}

export async function updateKeywordBidOnAmazon(
  cfg: AdsConfig,
  input: UpdateKeywordBidInput
): Promise<{ success: boolean; keywordId: string }> {
  const path = KEYWORD_ENDPOINTS[input.type];
  if (!path) throw new AdsApiError(`不支持的广告类型 ${input.type}`, 400);

  const bid = Math.round(input.bid * 100) / 100;
  // SP/SB 用 keywordId；SD 的定向用 targetId
  const body: any = input.type === 'SD'
    ? { targetId: input.keywordId, bid }
    : { keywordId: input.keywordId, bid };

  try {
    await adsFetch<any>({ cfg, method: 'PUT', path, body });
    return { success: true, keywordId: input.keywordId };
  } catch (e1) {
    try {
      await adsFetch<any>({ cfg, method: 'PUT', path, body: [body] });
      return { success: true, keywordId: input.keywordId };
    } catch {
      throw e1;
    }
  }
}

export interface UpdateKeywordStatusInput {
  keywordId: string;
  type: 'SP' | 'SB' | 'SD';
  status: 'enabled' | 'disabled';
}

// 关键词/定向的启用与暂停（Amazon 侧用 ENABLED / PAUSED）
export async function updateKeywordStatusOnAmazon(
  cfg: AdsConfig,
  input: UpdateKeywordStatusInput
): Promise<{ success: boolean; keywordId: string; status: string }> {
  const path = KEYWORD_ENDPOINTS[input.type];
  if (!path) throw new AdsApiError(`不支持的广告类型 ${input.type}`, 400);

  const state = input.status === 'enabled' ? 'ENABLED' : 'PAUSED';
  const body: any = input.type === 'SD'
    ? { targetId: input.keywordId, state }
    : { keywordId: input.keywordId, state };

  try {
    await adsFetch<any>({ cfg, method: 'PUT', path, body });
    return { success: true, keywordId: input.keywordId, status: state };
  } catch (e1) {
    try {
      await adsFetch<any>({ cfg, method: 'PUT', path, body: [body] });
      return { success: true, keywordId: input.keywordId, status: state };
    } catch {
      throw e1;
    }
  }
}
