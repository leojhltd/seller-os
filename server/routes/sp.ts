import { Router } from 'express';
import db from '../db.js';
import { ok, fail } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';
import { getStoreSpConfig } from '../middleware/store.js';
import { getSpConfigStatus, requireSpConfig, SpApiError, SpApiNotConfiguredError } from '../services/spApiClient.js';
import { testConnection, syncInventory, syncCatalog } from '../services/spSync.js';

const router = Router();

// GET /api/sp/status — 当前店铺的配置状态（不含任何凭证内容）
router.get('/status', (req: AuthRequest, res) => {
  const storeId = req.storeId!;
  const store = db.prepare('SELECT id, name, region FROM stores WHERE id = ?').get(storeId) as any;
  return ok(res, {
    ...getSpConfigStatus(getStoreSpConfig(storeId)),
    storeId,
    storeName: store?.name ?? '',
  });
});

function handleError(e: unknown, res: any) {
  if (e instanceof SpApiNotConfiguredError) return fail(res, e.message, 400);
  if (e instanceof SpApiError) return fail(res, e.message, e.status === 429 ? 429 : 502);
  throw e;
}

// POST /api/sp/test — 验证当前店铺授权并返回已授权站点
router.post('/test', async (req: AuthRequest, res, next) => {
  try {
    const cfg = requireSpConfig(getStoreSpConfig(req.storeId!));
    return ok(res, await testConnection(cfg), '连接成功');
  } catch (e) {
    try {
      return handleError(e, res);
    } catch (err) {
      next(err);
    }
  }
});

// POST /api/sp/sync/inventory — 同步当前店铺 FBA 库存
router.post('/sync/inventory', async (req: AuthRequest, res, next) => {
  try {
    const cfg = requireSpConfig(getStoreSpConfig(req.storeId!));
    return ok(res, await syncInventory(req.storeId!, cfg), '库存同步完成');
  } catch (e) {
    try {
      return handleError(e, res);
    } catch (err) {
      next(err);
    }
  }
});

// POST /api/sp/sync/catalog — 同步当前店铺商品目录
router.post('/sync/catalog', async (req: AuthRequest, res, next) => {
  const limit = Math.min(Math.max(Number(req.body?.limit) || 20, 1), 50);
  try {
    const cfg = requireSpConfig(getStoreSpConfig(req.storeId!));
    return ok(res, await syncCatalog(req.storeId!, cfg, limit), '目录同步完成');
  } catch (e) {
    try {
      return handleError(e, res);
    } catch (err) {
      next(err);
    }
  }
});

export default router;
