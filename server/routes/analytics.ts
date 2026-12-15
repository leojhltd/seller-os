import { Router } from 'express';
import db from '../db.js';
import { ok } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';
import { accessibleStoreIds } from '../middleware/store.js';

const router = Router();

// GET /api/analytics/funnel
router.get('/funnel', (req: AuthRequest, res) => {
  const kpi = db.prepare('SELECT * FROM dashboard_kpi WHERE store_id = ? ORDER BY date DESC LIMIT 1').get(req.storeId!) as any;
  if (!kpi) return ok(res, null);
  ok(res, {
    steps: [
      { label: '曝光', value: 42850 },
      { label: '点击', value: 1682, rate: 3.9 },
      { label: '加购', value: 286, rate: 17.0 },
      { label: '购买', value: 138, rate: 8.2 },
    ],
    metrics: {
      ctr: 3.9, addToCartRate: 17.0, conversionRate: kpi.conversion_rate, aov: 64.6,
    },
  });
});

// GET /api/analytics/sources
router.get('/sources', (_req, res) => {
  ok(res, [
    { label: '自然搜索', value: 52, color: '#3B82F6' },
    { label: '广告', value: 31, color: '#F59E0B' },
    { label: '优惠券/Lightning', value: 9, color: '#10B981' },
    { label: '站外引流', value: 5, color: '#EC4899' },
    { label: '其他', value: 3, color: '#64748B' },
  ]);
});

// GET /api/analytics/hourly
router.get('/hourly', (_req, res) => {
  const values = [2, 1, 1, 1, 2, 3, 6, 12, 28, 48, 72, 85, 90, 88, 95, 92, 82, 65, 45, 30, 20, 12, 8, 4];
  ok(res, values.map((v, h) => ({ hour: h, orders: v })));
});

// GET /api/analytics/trend — 订单 / 销售
router.get('/trend', (req: AuthRequest, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 21));
  const rows = db.prepare('SELECT * FROM trend WHERE store_id = ? ORDER BY date DESC LIMIT ?').all(req.storeId!, days).reverse() as any[];
  ok(res, rows);
});

// GET /api/analytics/product-sales — 商品销量筛查
// 筛选：Listing 负责人 / 商品状态 / 创建时间 / 首单时间 / 统计范围
// 销量口径：库存表中的近 30 天销量
router.get('/product-sales', (req: AuthRequest, res) => {
  const storeId = req.storeId!;
  const q = req.query;
  const owner = String(q.owner ?? '').trim();
  const status = String(q.status ?? '').trim();
  const createdFrom = String(q.createdFrom ?? '').trim();
  const createdTo = String(q.createdTo ?? '').trim();
  const firstFrom = String(q.firstFrom ?? '').trim();
  const firstTo = String(q.firstTo ?? '').trim();
  const scope = String(q.scope ?? 'sales');
  const salesValue = Number(q.salesValue ?? '');
  // 数据范围：all = 当前账号可访问的全部店铺汇总；store = 当前店铺
  const storeIds = q.storeScope === 'all' ? accessibleStoreIds(req.user!) : [storeId];
  const storeMarks = storeIds.map(() => '?').join(',');

  const clauses: string[] = [`p.store_id IN (${storeMarks})`];
  const params: any[] = [...storeIds];
  if (owner) { clauses.push('p.owner_id = ?'); params.push(owner); }
  if (status) { clauses.push('p.status = ?'); params.push(status); }
  if (createdFrom) { clauses.push('substr(p.created_at, 1, 10) >= ?'); params.push(createdFrom); }
  if (createdTo) { clauses.push('substr(p.created_at, 1, 10) <= ?'); params.push(createdTo); }
  if (firstFrom) { clauses.push("p.first_order_at <> '' AND substr(p.first_order_at, 1, 10) >= ?"); params.push(firstFrom); }
  if (firstTo) { clauses.push("p.first_order_at <> '' AND substr(p.first_order_at, 1, 10) <= ?"); params.push(firstTo); }
  if (scope === 'sales') clauses.push('COALESCE(i.last_30d_sales, 0) > 0');
  else if (scope === 'zero') clauses.push('COALESCE(i.last_30d_sales, 0) = 0');
  else if (scope === 'gt' && Number.isFinite(salesValue) && salesValue >= 0) {
    clauses.push('COALESCE(i.last_30d_sales, 0) > ?');
    params.push(salesValue);
  } else if (scope === 'lt' && Number.isFinite(salesValue) && salesValue >= 0) {
    clauses.push('COALESCE(i.last_30d_sales, 0) < ?');
    params.push(salesValue);
  }

  const items = db
    .prepare(
      `SELECT
         p.asin, p.sku, p.title, p.image, p.price, p.status,
         p.store_id AS storeId, COALESCE(st.name, p.store_id) AS storeName,
         p.owner_id AS ownerId, COALESCE(NULLIF(u.name, ''), '未分配') AS ownerName,
         p.created_at AS createdAt, p.first_order_at AS firstOrderAt,
         COALESCE(i.last_30d_sales, 0) AS sales30,
         ROUND(COALESCE(i.last_30d_sales, 0) * p.price, 2) AS revenue30,
         COALESCE(i.afn_fulfillable, 0) AS available
       FROM products p
       LEFT JOIN stores st ON st.id = p.store_id
       LEFT JOIN inventory i ON i.store_id = p.store_id AND i.sku = p.sku
       LEFT JOIN users u ON u.id = p.owner_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY sales30 DESC, p.bsr ASC`
    )
    .all(...params) as any[];

  const owners = db
    .prepare(
      `SELECT DISTINCT u.id AS id, u.name AS name
       FROM products p JOIN users u ON u.id = p.owner_id
       WHERE p.store_id IN (${storeMarks}) AND p.owner_id <> ''
       ORDER BY u.name`
    )
    .all(...storeIds) as { id: string; name: string }[];

  const statuses = (db.prepare(`SELECT DISTINCT status FROM products WHERE store_id IN (${storeMarks}) ORDER BY status`).all(...storeIds) as { status: string }[])
    .map((r) => r.status);

  ok(res, {
    items,
    owners,
    statuses,
    summary: {
      products: items.length,
      units: items.reduce((sum, it) => sum + Number(it.sales30 || 0), 0),
      revenue: Math.round(items.reduce((sum, it) => sum + Number(it.revenue30 || 0), 0) * 100) / 100,
    },
  });
});

export default router;
