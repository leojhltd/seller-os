// 店铺上下文：解析当前店铺、访问控制、SP-API/Ads API 凭证读取
import { Response, NextFunction } from 'express';
import db from '../db.js';
import type { AuthRequest } from './auth.js';
import { decryptSecret } from '../services/crypto.js';
import type { SpConfig } from '../services/spApiClient.js';
import type { AdsConfig } from '../services/adsApiClient.js';

export interface StoreRow {
  id: string;
  name: string;
  platform: string;
  region: string;
  marketplace_id: string;
  seller_id: string;
  sp_client_id: string;
  status: string;
  created_at: string;
  updated_at: string;
}

const STORE_FIELDS = 'id, name, platform, region, marketplace_id, seller_id, sp_client_id, status, created_at, updated_at';

// 管理员可访问全部店铺；其他角色只能访问 user_stores 中分配的店铺
export function listAccessibleStores(user: { id: string; role: string }): StoreRow[] {
  if (user.role === 'admin') {
    return db.prepare(`SELECT ${STORE_FIELDS} FROM stores ORDER BY created_at ASC`).all() as StoreRow[];
  }
  return db
    .prepare(`SELECT s.id, s.name, s.platform, s.region, s.marketplace_id, s.seller_id, s.sp_client_id, s.status, s.created_at, s.updated_at
      FROM stores s JOIN user_stores us ON us.store_id = s.id WHERE us.user_id = ? ORDER BY s.created_at ASC`)
    .all(user.id) as StoreRow[];
}

export function accessibleStoreIds(user: { id: string; role: string }): string[] {
  return listAccessibleStores(user).map((s) => s.id);
}

export function resolveStore(req: AuthRequest, res: Response, next: NextFunction) {
  const raw = String(req.headers['x-store-id'] || req.query.storeId || '').trim();
  const ids = accessibleStoreIds(req.user!);
  if (ids.length === 0) {
    return res.status(403).json({ success: false, message: '当前账号未分配任何店铺，请联系管理员' });
  }
  const storeId = raw || ids[0];
  if (!ids.includes(storeId)) {
    return res.status(403).json({ success: false, message: '无权访问该店铺' });
  }
  req.storeId = storeId;
  next();
}

// 读取店铺的 SP-API 配置；默认店铺在未配置时回退到 .env
export function getStoreSpConfig(storeId: string): SpConfig | null {
  const row = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId) as any;
  if (!row) return null;

  const isDefault = storeId === 'st-default';
  const clientId = row.sp_client_id || (isDefault ? (process.env.SP_API_CLIENT_ID || '').trim() : '');
  const clientSecret =
    decryptSecret(row.sp_client_secret_enc) || (isDefault ? (process.env.SP_API_CLIENT_SECRET || '').trim() : '');
  const refreshToken =
    decryptSecret(row.sp_refresh_token_enc) || (isDefault ? (process.env.SP_API_REFRESH_TOKEN || '').trim() : '');

  return {
    clientId,
    clientSecret,
    refreshToken,
    region: row.region || 'na',
    marketplaceId: row.marketplace_id || 'ATVPDKIKX0DER',
    sellerId:
      (row.seller_id || '').trim() || (isDefault ? (process.env.SP_API_SELLER_ID || '').trim() : ''),
  };
}

export function storeHasCredentials(storeId: string): boolean {
  const cfg = getStoreSpConfig(storeId);
  return !!cfg && !!cfg.clientId && !!cfg.clientSecret && !!cfg.refreshToken;
}

// 读取店铺的 Ads API 配置（不回退 env —— Ads 不支持）
export function getStoreAdsConfig(storeId: string): AdsConfig | null {
  const row = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId) as any;
  if (!row) return null;
  const clientId = (row.ads_client_id || '').trim();
  const clientSecret = decryptSecret(row.ads_client_secret_enc || '');
  const refreshToken = decryptSecret(row.ads_refresh_token_enc || '');
  const advertiserId = (row.advertiser_id || '').trim();
  if (!clientId || !clientSecret || !refreshToken || !advertiserId) return null;
  return { clientId, clientSecret, refreshToken, advertiserId, region: (row.region || 'na') as AdsConfig['region'] };
}

export function storeHasAdsCredentials(storeId: string): boolean {
  return !!getStoreAdsConfig(storeId);
}

export function storeAdsLastSyncedAt(storeId: string): string | null {
  const row = db.prepare('SELECT ads_last_synced_at FROM stores WHERE id = ?').get(storeId) as any;
  return row?.ads_last_synced_at || null;
}

export function storeDataCounts(storeId: string) {
  const tables = ['products', 'campaigns', 'inventory', 'keywords', 'competitors', 'pnl', 'trend', 'dashboard_kpi', 'shipments', 'purchase_orders', 'purchase_order_items'];
  return tables.reduce((sum, t) => {
    const row = db.prepare(`SELECT COUNT(*) AS c FROM ${t} WHERE store_id = ?`).get(storeId) as any;
    return sum + Number(row?.c || 0);
  }, 0);
}
