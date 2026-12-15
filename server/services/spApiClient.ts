// SP-API 客户端 —— LWA（Login with Amazon）授权 + 请求封装
// 凭证只从服务端环境变量读取，不落库、不返回给前端。

export interface SpConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  region: string;
  marketplaceId: string;
  sellerId: string;
}

export interface SpConfigStatus {
  configured: boolean;
  region: string;
  marketplaceId: string;
  missing: string[];
  invalidRegion: boolean;
  tokenCached: boolean;
}

const REGION_HOST: Record<string, string> = {
  na: 'https://sellingpartnerapi-na.amazon.com',
  eu: 'https://sellingpartnerapi-eu.amazon.com',
  fe: 'https://sellingpartnerapi-fe.amazon.com',
};

// 仅用于本地联调/自动化测试的 Endpoint 覆盖（生产环境不设置即可）
const DEFAULT_LWA_TOKEN_URL = 'https://api.amazon.com/auth/o2/token';
const DEFAULT_MARKETPLACE = 'ATVPDKIKX0DER'; // amazon.com (US)

export class SpApiNotConfiguredError extends Error {
  constructor(message = 'SP-API 未配置：缺少卖家授权凭证') {
    super(message);
    this.name = 'SpApiNotConfiguredError';
  }
}

export class SpApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'SpApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// 多店铺形态下，凭证由 stores 表按店铺提供（默认店铺可回退 .env）
export function getSpConfigStatus(cfg: SpConfig | null): SpConfigStatus {
  if (!cfg) {
    return { configured: false, region: '', marketplaceId: '', missing: ['店铺不存在'], invalidRegion: false, tokenCached: false };
  }
  const missing: string[] = [];
  if (!cfg.clientId) missing.push('Client ID');
  if (!cfg.clientSecret) missing.push('Client Secret');
  if (!cfg.refreshToken) missing.push('Refresh Token');
  const invalidRegion = !REGION_HOST[cfg.region];
  return {
    configured: missing.length === 0 && !invalidRegion,
    region: cfg.region,
    marketplaceId: cfg.marketplaceId,
    missing,
    invalidRegion,
    tokenCached: isTokenCached(cfg),
  };
}

export function requireSpConfig(cfg: SpConfig | null): SpConfig {
  if (!cfg) {
    throw new SpApiNotConfiguredError('店铺不存在');
  }
  const missing: string[] = [];
  if (!cfg.clientId) missing.push('Client ID');
  if (!cfg.clientSecret) missing.push('Client Secret');
  if (!cfg.refreshToken) missing.push('Refresh Token');
  if (missing.length) {
    throw new SpApiNotConfiguredError(
      `SP-API 未配置：缺少 ${missing.join('、')}。请在「店铺管理」中填写该店铺的授权凭证。`
    );
  }
  if (!REGION_HOST[cfg.region]) {
    throw new SpApiNotConfiguredError(`区域不合法：${cfg.region}（可选 na / eu / fe）`);
  }
  return cfg;
}

// token 缓存（按店铺凭证隔离），提前 60s 视为过期
const tokenCache = new Map<string, { token: string; expiresAt: number }>();
const cacheKey = (cfg: SpConfig) => `${cfg.clientId}::${cfg.refreshToken}`;

function isTokenCached(cfg: SpConfig): boolean {
  const hit = tokenCache.get(cacheKey(cfg));
  return !!hit && hit.expiresAt > Date.now();
}

function invalidateToken(cfg: SpConfig) {
  tokenCache.delete(cacheKey(cfg));
}

async function fetchAccessToken(cfg: SpConfig): Promise<string> {
  const key = cacheKey(cfg);
  const hit = tokenCache.get(key);
  if (hit && hit.expiresAt > Date.now() + 60_000) return hit.token;

  let res: Response;
  try {
    res = await fetch(process.env.SP_API_LWA_ENDPOINT || DEFAULT_LWA_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: cfg.refreshToken,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
      }).toString(),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new SpApiError(0, 'NETWORK_ERROR', `无法连接 LWA 授权服务：${(e as Error).message}`);
  }

  const body = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || !body.access_token) {
    throw new SpApiError(
      res.status,
      'LWA_TOKEN_ERROR',
      `LWA 授权失败：${body.error_description || body.error || `HTTP ${res.status}`}`
    );
  }
  tokenCache.set(key, {
    token: body.access_token,
    expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000,
  });
  return tokenCache.get(key)!.token;
}

function buildUrl(cfg: SpConfig, path: string, query?: Record<string, unknown>): URL {
  const base = process.env.SP_API_ENDPOINT?.replace(/\/+$/, '') || REGION_HOST[cfg.region];
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  return url;
}

async function rawRequest(
  cfg: SpConfig,
  method: string,
  path: string,
  opts: { query?: Record<string, unknown>; body?: unknown } = {}
) {
  const token = await fetchAccessToken(cfg);
  let res: Response;
  try {
    res = await fetch(buildUrl(cfg, path, opts.query), {
      method,
      headers: {
        'x-amz-access-token': token,
        'Content-Type': 'application/json',
        'User-Agent': 'SellerOS/1.0 (Language=TypeScript)',
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new SpApiError(0, 'NETWORK_ERROR', `SP-API 请求失败：${(e as Error).message}`);
  }
  const body = (await res.json().catch(() => ({}))) as any;
  return { res, body };
}

// 通用请求：401 时清空 token 缓存并重试一次
export async function spRequest<T = any>(
  cfg: SpConfig,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  opts: { query?: Record<string, unknown>; body?: unknown } = {}
): Promise<T> {
  let { res, body } = await rawRequest(cfg, method, path, opts);
  if (res.status === 401) {
    invalidateToken(cfg);
    ({ res, body } = await rawRequest(cfg, method, path, opts));
  }
  if (!res.ok) {
    const err = body?.errors?.[0];
    throw new SpApiError(
      res.status,
      err?.code || `HTTP_${res.status}`,
      `SP-API ${path} 调用失败：${err?.message || res.statusText || res.status}`,
      err?.details
    );
  }
  return body as T;
}

// GET 请求
export async function spGet<T = any>(cfg: SpConfig, path: string, query?: Record<string, unknown>): Promise<T> {
  return spRequest<T>(cfg, 'GET', path, { query });
}
