import { Router } from 'express';
import db from '../db.js';
import { ok } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';
import { accessibleStoreIds } from '../middleware/store.js';

const router = Router();

function kpiDto(row: any, scope: 'store' | 'all' = 'store', storeCount = 1) {
  return {
    scope,
    storeCount,
    todaySales: { value: row.today_sales, delta: row.today_sales_delta },
    todayOrders: { value: row.today_orders, delta: row.today_orders_delta },
    avgAcos: { value: row.avg_acos, delta: row.avg_acos_delta },
    inventoryDays: { value: row.inventory_days, delta: row.inventory_days_delta },
    organicSessions: { value: row.organic_sessions, delta: row.organic_sessions_delta },
    conversionRate: { value: row.conversion_rate, delta: row.conversion_rate_delta },
  };
}

// GET /api/dashboard/kpi?scope=all —— 单店最新 KPI / 多店汇总
router.get('/kpi', (req: AuthRequest, res) => {
  if (String(req.query.scope) === 'all') {
    const ids = accessibleStoreIds(req.user!);
    if (!ids.length) return ok(res, null);
    const ph = ids.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT * FROM dashboard_kpi WHERE store_id IN (${ph})
        AND date = (SELECT MAX(date) FROM dashboard_kpi k2 WHERE k2.store_id = dashboard_kpi.store_id)`)
      .all(...ids) as any[];
    if (!rows.length) return ok(res, null);

    const sum = (f: string) => rows.reduce((s, r) => s + Number(r[f] || 0), 0);
    const avg = (f: string) => sum(f) / rows.length;
    return ok(res, {
      scope: 'all',
      storeCount: rows.length,
      todaySales: { value: sum('today_sales'), delta: avg('today_sales_delta') },
      todayOrders: { value: sum('today_orders'), delta: avg('today_orders_delta') },
      avgAcos: { value: avg('avg_acos'), delta: avg('avg_acos_delta') },
      inventoryDays: { value: avg('inventory_days'), delta: avg('inventory_days_delta') },
      organicSessions: { value: sum('organic_sessions'), delta: avg('organic_sessions_delta') },
      conversionRate: { value: avg('conversion_rate'), delta: avg('conversion_rate_delta') },
    });
  }

  const row = db.prepare('SELECT * FROM dashboard_kpi WHERE store_id = ? ORDER BY date DESC LIMIT 1').get(req.storeId!) as any;
  if (!row) return ok(res, null);
  return ok(res, kpiDto(row));
});

// GET /api/dashboard/trend?days=30&scope=all
router.get('/trend', (req: AuthRequest, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));

  if (String(req.query.scope) === 'all') {
    const ids = accessibleStoreIds(req.user!);
    if (!ids.length) return ok(res, []);
    const ph = ids.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT date, SUM(sales) AS sales, SUM(spend) AS spend, SUM(orders) AS orders
        FROM trend WHERE store_id IN (${ph}) GROUP BY date ORDER BY date DESC LIMIT ?`)
      .all(...ids, days)
      .reverse() as any[];
    return ok(res, rows.map((r) => ({ date: r.date, sales: r.sales, spend: r.spend, orders: r.orders })));
  }

  const rows = db.prepare('SELECT * FROM trend WHERE store_id = ? ORDER BY date DESC LIMIT ?').all(req.storeId!, days).reverse() as any[];
  return ok(res, rows.map((r) => ({ date: r.date, sales: r.sales, spend: r.spend, orders: r.orders })));
});

// GET /api/dashboard/todos?scope=all
router.get('/todos', (req: AuthRequest, res) => {
  const all = String(req.query.scope) === 'all';
  const ids = all ? accessibleStoreIds(req.user!) : [req.storeId!];
  if (!ids.length) return ok(res, []);
  const ph = ids.map(() => '?').join(',');

  const outOfStock = db.prepare(`SELECT sku, title FROM products WHERE store_id IN (${ph}) AND inventory = 0 AND status = 'active'`).all(...ids) as any[];
  const lowListing = db.prepare(`SELECT sku, title, listing_score FROM products WHERE store_id IN (${ph}) AND listing_score < 70`).all(...ids) as any[];
  const suppressed = db.prepare(`SELECT sku, title FROM products WHERE store_id IN (${ph}) AND status = 'suppressed'`).all(...ids) as any[];
  const badAcos = db.prepare(`SELECT name, acos FROM campaigns WHERE store_id IN (${ph}) AND acos > 15 AND status != 'archived'`).all(...ids) as any[];

  const todos = [
    ...outOfStock.slice(0, 2).map((o) => ({
      type: '库存', title: `${o.title} 已断货`, hint: `建议补货`, level: 'urgent',
    })),
    ...badAcos.slice(0, 2).map((a) => ({
      type: '广告', title: `${a.name} ACOS ${a.acos}%`, hint: '高于 15% 阈值', level: 'warning',
    })),
    ...lowListing.slice(0, 2).map((l) => ({
      type: 'Listing', title: `${l.title} 质量分 ${l.listing_score}`, hint: '建议执行 Listing Skill', level: 'info',
    })),
    ...suppressed.slice(0, 1).map((s) => ({
      type: '合规', title: `${s.title} 处于抑制状态`, hint: '检查 Amazon 绩效通知', level: 'warning',
    })),
  ];
  return ok(res, todos.slice(0, 5));
});

export default router;
