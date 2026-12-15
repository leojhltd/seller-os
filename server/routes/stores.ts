import { Router } from 'express';
import db from '../db.js';
import { ok, fail } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';
import { requirePermission } from '../middleware/auth.js';
import { listAccessibleStores, getStoreSpConfig, storeDataCounts, storeHasCredentials, getStoreAdsConfig, storeHasAdsCredentials, storeAdsLastSyncedAt } from '../middleware/store.js';
import { encryptSecret } from '../services/crypto.js';
import { requireSpConfig, SpApiError, SpApiNotConfiguredError } from '../services/spApiClient.js';
import { requireAdsConfig, AdsApiError, AdsApiNotConfiguredError } from '../services/adsApiClient.js';
import { testConnection } from '../services/spSync.js';
import { testAdsConnection } from '../services/adsSync.js';

const router = Router();
const REGIONS = ['na', 'eu', 'fe'];

function toDto(row: any) {
  return {
    id: row.id,
    name: row.name,
    platform: row.platform,
    region: row.region,
    marketplaceId: row.marketplace_id,
    sellerId: row.seller_id,
    status: row.status,
    hasCredentials: storeHasCredentials(row.id),
    hasAdsCredentials: storeHasAdsCredentials(row.id),
    advertiserId: (row.advertiser_id || '').trim(),
    adsLastSyncedAt: storeAdsLastSyncedAt(row.id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// GET /api/stores/mine — 当前用户可访问的店铺（所有登录用户）
router.get('/mine', (req: AuthRequest, res) => {
  return ok(res, listAccessibleStores(req.user!).map(toDto));
});

// GET /api/stores — 全部店铺（admin）
router.get('/', requirePermission('stores:read'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM stores ORDER BY created_at ASC').all() as any[];
  return ok(res, rows.map(toDto));
});

// POST /api/stores — 新建店铺
router.post('/', requirePermission('stores:manage'), (req, res) => {
  const {
    name, region = 'na', marketplaceId = 'ATVPDKIKX0DER', sellerId = '',
    clientId = '', clientSecret = '', refreshToken = '',
    adsClientId = '', adsClientSecret = '', adsRefreshToken = '', advertiserId = '',
  } = req.body ?? {};

  if (typeof name !== 'string' || !name.trim() || name.trim().length > 40) return fail(res, '店铺名称必填，且不超过 40 字符');
  if (!REGIONS.includes(String(region))) return fail(res, '区域仅支持 na / eu / fe');
  if (typeof marketplaceId !== 'string' || !marketplaceId.trim() || marketplaceId.length > 40) return fail(res, 'Marketplace ID 不合法');
  if (typeof sellerId !== 'string' || sellerId.length > 60) return fail(res, 'Seller ID 不合法');
  for (const [label, v] of [
    ['Client ID', clientId], ['Client Secret', clientSecret], ['Refresh Token', refreshToken],
    ['Ads Client ID', adsClientId], ['Ads Client Secret', adsClientSecret], ['Ads Refresh Token', adsRefreshToken],
    ['Advertiser ID', advertiserId],
  ] as const) {
    if (typeof v !== 'string' || v.length > 2000) return fail(res, `${label} 不合法`);
  }

  const now = new Date().toISOString();
  const id = `st-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  db.prepare(`INSERT INTO stores
    (id, name, platform, region, marketplace_id, seller_id, sp_client_id, sp_client_secret_enc, sp_refresh_token_enc,
     ads_client_id, ads_client_secret_enc, ads_refresh_token_enc, advertiser_id,
     status, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, name.trim(), 'amazon', region, marketplaceId.trim(), sellerId.trim(),
    clientId.trim(), encryptSecret(clientSecret.trim()), encryptSecret(refreshToken.trim()),
    adsClientId.trim(), encryptSecret(adsClientSecret.trim()), encryptSecret(adsRefreshToken.trim()),
    advertiserId.trim(),
    'active', now, now,
  );

  if (req.user) {
    db.prepare('INSERT OR IGNORE INTO user_stores (user_id, store_id, created_at) VALUES (?,?,?)').run(req.user.id, id, now);
  }

  const row = db.prepare('SELECT * FROM stores WHERE id = ?').get(id) as any;
  return ok(res, toDto(row), '店铺已创建');
});

// PATCH /api/stores/:id — 修改店铺信息 / 凭证（凭证留空则保持不变）
router.patch('/:id', requirePermission('stores:manage'), (req, res) => {
  const row = db.prepare('SELECT * FROM stores WHERE id = ?').get(req.params.id) as any;
  if (!row) return fail(res, '店铺不存在', 404);

  const body = req.body ?? {};
  const name = body.name !== undefined ? String(body.name).trim() : row.name;
  const region = body.region !== undefined ? String(body.region) : row.region;
  const marketplaceId = body.marketplaceId !== undefined ? String(body.marketplaceId).trim() : row.marketplace_id;
  const sellerId = body.sellerId !== undefined ? String(body.sellerId).trim() : row.seller_id;
  const status = body.status !== undefined ? String(body.status) : row.status;
  const advertiserId = body.advertiserId !== undefined ? String(body.advertiserId).trim() : (row.advertiser_id || '');

  if (!name || name.length > 40) return fail(res, '店铺名称必填，且不超过 40 字符');
  if (!REGIONS.includes(region)) return fail(res, '区域仅支持 na / eu / fe');
  if (!marketplaceId || marketplaceId.length > 40) return fail(res, 'Marketplace ID 不合法');
  if (sellerId.length > 60) return fail(res, 'Seller ID 不合法');
  if (!['active', 'disabled'].includes(status)) return fail(res, '状态仅支持 active / disabled');

  let clientId = row.sp_client_id;
  let secretEnc = row.sp_client_secret_enc;
  let refreshEnc = row.sp_refresh_token_enc;
  let adsClientId = row.ads_client_id;
  let adsSecretEnc = row.ads_client_secret_enc;
  let adsRefreshEnc = row.ads_refresh_token_enc;

  if (body.clientId !== undefined) clientId = String(body.clientId).trim();
  if (body.clientSecret) secretEnc = encryptSecret(String(body.clientSecret).trim());
  if (body.refreshToken) refreshEnc = encryptSecret(String(body.refreshToken).trim());
  if (body.adsClientId !== undefined) adsClientId = String(body.adsClientId).trim();
  if (body.adsClientSecret) adsSecretEnc = encryptSecret(String(body.adsClientSecret).trim());
  if (body.adsRefreshToken) adsRefreshEnc = encryptSecret(String(body.adsRefreshToken).trim());

  db.prepare(`UPDATE stores SET
    name=?, region=?, marketplace_id=?, seller_id=?, advertiser_id=?, status=?,
    sp_client_id=?, sp_client_secret_enc=?, sp_refresh_token_enc=?,
    ads_client_id=?, ads_client_secret_enc=?, ads_refresh_token_enc=?,
    updated_at=? WHERE id=?`)
    .run(name, region, marketplaceId, sellerId, advertiserId, status,
      clientId, secretEnc, refreshEnc,
      adsClientId, adsSecretEnc, adsRefreshEnc,
      new Date().toISOString(), req.params.id);

  return ok(res, toDto(db.prepare('SELECT * FROM stores WHERE id = ?').get(req.params.id)), '店铺已更新');
});

// DELETE /api/stores/:id — 仅允许删除无业务数据且非默认店铺
router.delete('/:id', requirePermission('stores:manage'), (req, res) => {
  const id = req.params.id;
  if (id === 'st-default') return fail(res, '默认店铺不可删除');
  const row = db.prepare('SELECT id FROM stores WHERE id = ?').get(id);
  if (!row) return fail(res, '店铺不存在', 404);

  const count = storeDataCounts(id);
  if (count > 0) return fail(res, `该店铺仍有 ${count} 条业务数据，请先清理后再删除`, 400);

  db.transaction(() => {
    db.prepare('DELETE FROM user_stores WHERE store_id = ?').run(id);
    db.prepare('DELETE FROM stores WHERE id = ?').run(id);
  })();
  return ok(res, { id }, '店铺已删除');
});

// POST /api/stores/:id/test — 测试指定店铺的 SP-API 授权
router.post('/:id/test', requirePermission('stores:manage'), async (req, res, next) => {
  try {
    const row = db.prepare('SELECT id FROM stores WHERE id = ?').get(req.params.id);
    if (!row) return fail(res, '店铺不存在', 404);
    const cfg = requireSpConfig(getStoreSpConfig(req.params.id));
    return ok(res, await testConnection(cfg), '连接成功');
  } catch (e) {
    if (e instanceof SpApiNotConfiguredError) return fail(res, e.message, 400);
    if (e instanceof SpApiError) return fail(res, e.message, e.status === 429 ? 429 : 502);
    next(e);
  }
});

export default router;
