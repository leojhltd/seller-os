// 通用第三方 API 缓存层（db-backed，better-sqlite3）
// 时效保证：
//   1) 每个端点有独立 TTL（见 sellersprite.ts CACHE 表）
//   2) 每次 cachedCall 都会检查 expires_at > now，过期自动 refetch
//   3) fetch 成功后顺手清理 1 条最老的过期记录，防止表无限膨胀
//   4) hashKey 用 SHA1 摘要，碰撞近零

import crypto from 'crypto';
import db from '../db.js';

export interface CacheOptions {
  /** 过期时间，单位秒 */
  ttl: number;
  /** key 前缀，如 'sellersprite' / 'spapi' */
  provider: string;
  /** 端点路径，如 'keyword/miner' */
  endpoint: string;
}

function hashKey(provider: string, endpoint: string, params: unknown): string {
  // 用 SHA1 做 params 摘要，碰撞率近零（避免 Java String.hashCode 的碰撞风险）
  const raw = `${provider}:${endpoint}:${typeof params === 'string' ? params : JSON.stringify(params ?? {})}`;
  const digest = crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16);
  return `${provider}:${endpoint}:${digest}`;
}

/** 先查缓存，miss 或过期则执行 fetcher 并落缓存 */
export async function cachedCall<T>(
  params: unknown,
  opts: CacheOptions,
  fetcher: () => Promise<T>
): Promise<T> {
  const key = hashKey(opts.provider, opts.endpoint, params);
  const now = Date.now();

  // 查缓存
  const cached = db
    .prepare('SELECT data, expires_at, hit_count FROM api_cache WHERE cache_key = ?')
    .get(key) as any;

  if (cached && cached.expires_at > now) {
    // 命中：只在命中次数不多时才 UPDATE（减少写入压力）
    if (cached.hit_count < 50) {
      db.prepare('UPDATE api_cache SET hit_count = hit_count + 1 WHERE cache_key = ?').run(key);
    }
    try {
      return JSON.parse(cached.data) as T;
    } catch {
      // 缓存损坏 → 忽略，重新拉
    }
  }

  // 远端拉取
  const result = await fetcher();

  // 如果 fetcher 返回 null（比如没配 key / API 出错），**不写缓存**
  // 避免 null 结果被缓存住导致后续一直拿不到真实数据
  if (result === null || result === undefined) {
    // 顺手清理 1 条最老的过期记录（积灰治理）
    try {
      db.prepare('DELETE FROM api_cache WHERE expires_at < ? LIMIT 1').run(now);
    } catch {}
    return result as T;
  }

  // 写缓存（PUT 语义：不管之前有没有）
  db.prepare(
    `INSERT INTO api_cache (cache_key, provider, endpoint, data, expires_at, created_at, hit_count)
     VALUES (?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(cache_key) DO UPDATE SET
       data = excluded.data,
       expires_at = excluded.expires_at,
       created_at = excluded.created_at,
       hit_count = 0`
  ).run(
    key,
    opts.provider,
    opts.endpoint,
    JSON.stringify(result),
    now + opts.ttl * 1000,
    now,
  );

  // fetch 成功后顺手清理 5 条最老的过期记录（平衡开销和治理频率）
  try {
    db.prepare('DELETE FROM api_cache WHERE expires_at < ? LIMIT 5').run(now);
  } catch {}

  return result;
}

/** 手动清某 provider 的全部缓存 */
export function clearCache(provider?: string): number {
  if (provider) {
    return db.prepare('DELETE FROM api_cache WHERE provider = ?').run(provider).changes;
  }
  return db.prepare('DELETE FROM api_cache').run().changes;
}

/** 查看缓存状态（健康检查用） */
export function getCacheStats(): { total: number; byProvider: Record<string, number>; expiredCount: number } {
  const total = (db.prepare('SELECT COUNT(*) as c FROM api_cache').get() as { c: number }).c;
  const expired = (db.prepare('SELECT COUNT(*) as c FROM api_cache WHERE expires_at < ?').get(Date.now()) as { c: number }).c;
  const rows = db.prepare('SELECT provider, COUNT(*) as c FROM api_cache GROUP BY provider').all() as { provider: string; c: number }[];
  const byProvider: Record<string, number> = {};
  for (const r of rows) byProvider[r.provider] = r.c;
  return { total, byProvider, expiredCount: expired };
}

/** 清理过期缓存（全量） */
export function purgeExpired(): number {
  return db.prepare('DELETE FROM api_cache WHERE expires_at < ?').run(Date.now()).changes;
}
