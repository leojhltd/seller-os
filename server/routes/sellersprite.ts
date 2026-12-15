// 卖家精灵管理路由（仅 admin / supervisor）
import { Router } from 'express';
import db from '../db.js';
import { encryptSecret, decryptSecret } from '../services/crypto.js';
import { getSpriteStatus as getSpriteBaseStatus, refreshSpriteKey } from '../services/sellersprite.js';
import { getCacheStats, clearCache as clearAllCache } from '../services/cache.js';
import { syncSellerSprite } from '../scripts/sync-sellersprite.js';
import { ok, fail } from '../index.js';
import { requirePermission, type AuthRequest } from '../middleware/auth.js';

const router = Router();

// ---------- 读写 DB ----------

const KEY_SETTING = 'sellersprite_key_enc';
const SYNC_AT_SETTING = 'sellersprite_last_sync_at';
const SYNC_RESULT_SETTING = 'sellersprite_last_sync_result';

function readEncKey(): string {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(KEY_SETTING) as any;
  return row?.value ?? '';
}

function writeEncKey(enc: string) {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(KEY_SETTING, enc, new Date().toISOString());
}

// ---------- GET status ----------

router.get('/status', requirePermission('sellersprite:manage'), (_req, res) => {
  refreshSpriteKey(); // 每次 status 顺便从 DB 热加载一下 key
  const enc = readEncKey();
  const dbKey = decryptSecret(enc);
  const base = getSpriteBaseStatus();
  const lastSync = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(SYNC_AT_SETTING) as any;
  const lastResult = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(SYNC_RESULT_SETTING) as any;

  ok(res, {
    ...base,
    enabled: base.enabled, // DB 或环境变量任一提供 key 即启用
    hasKey: base.enabled,
    keyMasked: dbKey ? dbKey.slice(0, 6) + '*'.repeat(Math.max(0, dbKey.length - 6)) : base.keyPrefix,
    keyLength: dbKey ? dbKey.length : base.keyLength,
    source: dbKey ? (process.env.SELLERSPRITE_KEY ? 'env+db' : 'db') : (process.env.SELLERSPRITE_KEY ? 'env' : 'none'),
    cache: getCacheStats(),
    lastSyncAt: lastSync?.value ?? null,
    lastSyncResult: lastResult?.value ? JSON.parse(lastResult.value) : null,
  });
});

// ---------- POST save ----------

router.post('/save', requirePermission('sellersprite:manage'), (req: AuthRequest, res) => {
  const raw = typeof req.body?.key === 'string' ? req.body.key.trim() : '';

  // 清除 key
  if (!raw) {
    db.prepare('DELETE FROM app_settings WHERE key = ?').run(KEY_SETTING);
    refreshSpriteKey();
    return ok(res, { saved: true, cleared: true }, '已清除卖家精灵密钥');
  }

  // 基本格式校验（卖家精灵 key 看起来像 32 位 hex）
  if (raw.length < 10) return fail(res, '密钥格式不正确（长度过短）');

  // 加密存库
  const enc = encryptSecret(raw);
  writeEncKey(enc);

  // 热加载到进程内存（不重启即可生效）
  refreshSpriteKey();

  ok(res, {
    saved: true,
    keyMasked: raw.slice(0, 6) + '*'.repeat(Math.max(0, raw.length - 6)),
  }, '密钥已保存（AES-256-GCM 加密）');
});

// ---------- POST sync ----------

router.post('/sync', requirePermission('sellersprite:manage'), async (req: AuthRequest, res, next) => {
  try {
    refreshSpriteKey(); // 确保用最新 key
    const result = await syncSellerSprite({
      storeId: (req.body?.storeId as string) || undefined,
      marketplace: (req.body?.marketplace as string) || undefined,
      skipProducts: !!req.body?.skipProducts,
      skipCompetitors: !!req.body?.skipCompetitors,
      skipKeywords: !!req.body?.skipKeywords,
      skipKpi: !!req.body?.skipKpi,
    });

    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(SYNC_AT_SETTING, new Date().toISOString(), new Date().toISOString());

    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(SYNC_RESULT_SETTING, JSON.stringify(result), new Date().toISOString());

    ok(res, result, result.enabled ? '同步完成' : '未配置密钥，已跳过');
  } catch (e) { next(e); }
});

// ---------- POST clear-cache ----------

router.post('/clear-cache', requirePermission('sellersprite:manage'), (_req, res) => {
  const cleared = clearAllCache('sellersprite');
  ok(res, { cleared }, `已清理 ${cleared} 条卖家精灵缓存`);
});

export default router;
