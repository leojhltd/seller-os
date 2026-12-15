import { Router } from 'express';
import db from '../db.js';
import { ok, fail } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';

const router = Router();

router.get('/', (req: AuthRequest, res) => {
  const rows = db.prepare('SELECT * FROM inventory WHERE store_id = ? ORDER BY days_of_supply ASC').all(req.storeId!) as any[];
  // 采购在途：待下单 / 待收货采购单中尚未到货的数量，按 SKU 汇总
  const inboundRows = db.prepare(`
    SELECT i.sku, SUM(i.quantity - i.received_qty) AS inbound
    FROM purchase_order_items i
    JOIN purchase_orders o ON o.store_id = i.store_id AND o.id = i.po_id
    WHERE i.store_id = ? AND o.status IN ('to_order','to_receive')
    GROUP BY i.sku`).all(req.storeId!) as any[];
  const inboundMap = new Map(inboundRows.map((r) => [r.sku, Number(r.inbound) || 0]));

  const list = rows.map((r) => ({
    sku: r.sku, asin: r.asin, title: r.title, warehouse: r.warehouse,
    afnFulfillable: r.afn_fulfillable, afnReserved: r.afn_reserved,
    afnUnsellable: r.afn_unsellable, age90plus: r.age_90plus,
    last30dSales: r.last_30d_sales, daysOfSupply: r.days_of_supply,
    restockSuggestion: r.restock_suggestion,
    inbound: inboundMap.get(r.sku) ?? 0,
  }));
  const summary = {
    totalFulfillable: rows.reduce((s, r) => s + r.afn_fulfillable, 0),
    totalReserved: rows.reduce((s, r) => s + r.afn_reserved, 0),
    totalUnsellable: rows.reduce((s, r) => s + r.afn_unsellable, 0),
    totalAge90: rows.reduce((s, r) => s + r.age_90plus, 0),
    totalInbound: list.reduce((s, r) => s + r.inbound, 0),
    outOfStock: rows.filter((r) => r.afn_fulfillable === 0).length,
    overstocked: rows.filter((r) => r.days_of_supply > 90).length,
  };
  ok(res, { list, summary });
});

// GET /api/inventory/restock
router.get('/restock', (req: AuthRequest, res) => {
  const rows = db.prepare('SELECT sku, title, warehouse, afn_fulfillable, last_30d_sales, days_of_supply, restock_suggestion FROM inventory WHERE store_id = ? ORDER BY days_of_supply ASC').all(req.storeId!) as any[];
  ok(res, rows);
});

// GET /api/inventory/shipments —— 最近创建的货件
router.get('/shipments', (req: AuthRequest, res) => {
  const rows = db
    .prepare(`SELECT s.*, u.name AS created_by_name FROM shipments s LEFT JOIN users u ON u.id = s.created_by
      WHERE s.store_id = ? ORDER BY s.created_at DESC LIMIT 20`)
    .all(req.storeId!) as any[];
  ok(res, rows.map((r) => ({
    id: r.id, sku: r.sku, quantity: r.quantity, status: r.status, note: r.note,
    createdAt: r.created_at, createdBy: r.created_by_name || r.created_by,
  })));
});

// POST /api/inventory/shipments —— 创建补货货件（草稿）
router.post('/shipments', (req: AuthRequest, res) => {
  const { sku, quantity, note } = req.body ?? {};

  const item = db.prepare('SELECT sku FROM inventory WHERE store_id = ? AND sku = ?').get(req.storeId!, sku) as any;
  if (!item) return fail(res, 'SKU 不存在', 404);
  if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
    return fail(res, '补货数量必须为 1-100000 的整数');
  }
  if (note !== undefined && (typeof note !== 'string' || note.length > 200)) {
    return fail(res, '备注不能超过 200 字符');
  }

  const now = new Date().toISOString();
  const id = `SHP-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  db.prepare('INSERT INTO shipments (id, store_id, sku, quantity, status, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, req.storeId!, sku, quantity, 'draft', (note ?? '').trim(), req.user!.id, now);

  ok(res, {
    id, sku, quantity, status: 'draft', note: (note ?? '').trim(),
    createdAt: now, createdBy: req.user!.name,
  }, '货件已创建');
});

export default router;
