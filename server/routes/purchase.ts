// 采购管理 —— 采购单列表（按单汇总 + 商品明细）、创建、状态流转、收货
import { Router } from 'express';
import db from '../db.js';
import { ok, fail } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';

const router = Router();

const STATUSES = ['draft', 'to_order', 'to_receive', 'completed', 'void'];
// 允许的状态流转：待提交 → 待下单 → 待收货 → 已完成；未进入完成态前都可作废
const STATUS_NEXT: Record<string, string[]> = {
  draft: ['to_order', 'void'],
  to_order: ['to_receive', 'void'],
  to_receive: ['void'],
  completed: [],
  void: [],
};

function mapItem(r: any) {
  return {
    id: r.id,
    poId: r.po_id,
    sku: r.sku,
    asin: r.asin,
    title: r.title,
    shop: r.shop,
    msku: r.msku,
    fnsku: r.fnsku,
    unit: r.unit,
    unitPrice: r.unit_price,
    moqPrice: r.moq_price,
    deliveryPrice: r.delivery_price,
    supplierQuote: r.supplier_quote,
    referencePrice: r.reference_price,
    quantity: r.quantity,
    receivedQty: r.received_qty,
    image: r.image,
  };
}

function mapOrder(r: any, items: any[]) {
  return {
    id: r.id,
    status: r.status,
    paymentStatus: r.payment_status,
    country: r.country,
    supplier: r.supplier_name,
    warehouse: r.warehouse,
    buyer: r.buyer_name,
    totalAmount: r.total_amount,
    totalQty: r.total_qty,
    receivedQty: r.received_qty,
    urgent: !!r.urgent,
    note: r.note,
    createdBy: r.created_by,
    createdAt: r.created_at,
    submittedAt: r.submitted_at,
    expectedAt: r.expected_at,
    receivedAt: r.received_at,
    items: items.map(mapItem),
  };
}

function loadOrder(storeId: string, id: string) {
  const row = db.prepare('SELECT * FROM purchase_orders WHERE store_id = ? AND id = ?').get(storeId, id) as any;
  if (!row) return null;
  const items = db.prepare('SELECT * FROM purchase_order_items WHERE store_id = ? AND po_id = ? ORDER BY rowid ASC').all(storeId, id) as any[];
  return mapOrder(row, items);
}

const uniq = (arr: string[]) => Array.from(new Set(arr.filter(Boolean))).sort();

// GET /api/purchase —— 采购单列表（支持截图中的全部筛选项）
router.get('/', (req: AuthRequest, res) => {
  const storeId = req.storeId!;
  const q = req.query as Record<string, string | undefined>;
  const clauses: string[] = ['o.store_id = ?'];
  const args: any[] = [storeId];

  if (q.status && q.status !== 'all') {
    clauses.push('o.status = ?');
    args.push(q.status);
  }
  if (q.supplier) { clauses.push('o.supplier_name = ?'); args.push(q.supplier); }
  if (q.warehouse) { clauses.push('o.warehouse = ?'); args.push(q.warehouse); }
  if (q.buyer) { clauses.push('o.buyer_name = ?'); args.push(q.buyer); }
  if (q.country) { clauses.push('o.country = ?'); args.push(q.country); }
  if (q.paymentStatus) { clauses.push('o.payment_status = ?'); args.push(q.paymentStatus); }
  if (q.urgent === '1') clauses.push('o.urgent = 1');
  if (q.receiptStatus === 'unreceived') clauses.push('o.received_qty = 0');
  if (q.receiptStatus === 'partial') clauses.push('o.received_qty > 0 AND o.received_qty < o.total_qty');
  if (q.receiptStatus === 'received') clauses.push('o.total_qty > 0 AND o.received_qty >= o.total_qty');
  if (q.start) { clauses.push('substr(o.created_at, 1, 10) >= ?'); args.push(q.start); }
  if (q.end) { clauses.push('substr(o.created_at, 1, 10) <= ?'); args.push(q.end); }
  if (q.shop) {
    clauses.push(`EXISTS (SELECT 1 FROM purchase_order_items i
      WHERE i.store_id = o.store_id AND i.po_id = o.id AND i.shop = ?)`);
    args.push(q.shop);
  }
  if (q.poNo) { clauses.push('o.id LIKE ?'); args.push(`%${q.poNo}%`); }
  if (q.keyword) {
    const like = `%${q.keyword}%`;
    clauses.push(`(o.id LIKE ? OR o.supplier_name LIKE ? OR o.warehouse LIKE ? OR o.buyer_name LIKE ?
      OR EXISTS (SELECT 1 FROM purchase_order_items i WHERE i.store_id = o.store_id AND i.po_id = o.id
        AND (i.sku LIKE ? OR i.title LIKE ? OR i.msku LIKE ?)))`);
    args.push(like, like, like, like, like, like, like);
  }

  const orders = db
    .prepare(`SELECT o.* FROM purchase_orders o WHERE ${clauses.join(' AND ')} ORDER BY o.created_at DESC, o.id DESC`)
    .all(...args) as any[];

  // 明细一次取回后按单分组，避免 N+1
  const allItems = db.prepare('SELECT * FROM purchase_order_items WHERE store_id = ? ORDER BY rowid ASC').all(storeId) as any[];
  const itemsByPo = new Map<string, any[]>();
  for (const it of allItems) {
    const arr = itemsByPo.get(it.po_id) ?? [];
    arr.push(it);
    itemsByPo.set(it.po_id, arr);
  }

  const list = orders.map((o) => mapOrder(o, itemsByPo.get(o.id) ?? []));
  const totals = { count: list.length, amount: 0, qty: 0, receivedQty: 0 };
  for (const o of list) {
    totals.amount += o.totalAmount;
    totals.qty += o.totalQty;
    totals.receivedQty += o.receivedQty;
  }
  totals.amount = +totals.amount.toFixed(2);

  const supplierNames = (db.prepare('SELECT name FROM suppliers WHERE store_id = ?').all(storeId) as any[]).map((r) => r.name);
  const options = {
    suppliers: uniq([...supplierNames, ...orders.map((o) => o.supplier_name)]),
    warehouses: uniq(orders.map((o) => o.warehouse)),
    buyers: uniq(orders.map((o) => o.buyer_name)),
    shops: uniq(allItems.map((i) => i.shop)),
    countries: uniq(orders.map((o) => o.country)),
  };

  ok(res, { list, totals, options });
});

// POST /api/purchase —— 创建采购单
router.post('/', (req: AuthRequest, res) => {
  const storeId = req.storeId!;
  const body = req.body ?? {};
  const supplier = String(body.supplier ?? '').trim();
  if (!supplier) return fail(res, '请选择供应商');
  if (!Array.isArray(body.items) || body.items.length === 0) return fail(res, '请至少添加一个采购商品');

  const items: any[] = [];
  for (let i = 0; i < body.items.length; i++) {
    const raw = body.items[i] ?? {};
    const sku = String(raw.sku ?? '').trim();
    const title = String(raw.title ?? '').trim();
    const quantity = Number(raw.quantity);
    const unitPrice = Number(raw.unitPrice ?? 0);
    if (!sku) return fail(res, `第 ${i + 1} 行商品缺少 SKU`);
    if (!title) return fail(res, `第 ${i + 1} 行商品缺少品名`);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
      return fail(res, `第 ${i + 1} 行采购数量必须为 1-100000 的整数`);
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) return fail(res, `第 ${i + 1} 行单价不合法`);
    const num = (v: any, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
    items.push({
      sku,
      title,
      quantity,
      unitPrice,
      asin: String(raw.asin ?? '').trim(),
      shop: String(raw.shop ?? '').trim(),
      msku: String(raw.msku ?? '').trim(),
      fnsku: String(raw.fnsku ?? '').trim(),
      unit: String(raw.unit ?? '件').trim() || '件',
      moqPrice: num(raw.moqPrice, unitPrice),
      deliveryPrice: num(raw.deliveryPrice, unitPrice),
      supplierQuote: num(raw.supplierQuote, unitPrice),
      referencePrice: num(raw.referencePrice, unitPrice),
    });
  }

  const now = new Date();
  const ymd = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const prefix = `PO${ymd}`;
  const existing = db
    .prepare("SELECT COUNT(*) AS c FROM purchase_orders WHERE store_id = ? AND id LIKE ?")
    .get(storeId, `${prefix}%`) as { c: number };
  let seq = existing.c + 1;
  let id = `${prefix}${String(seq).padStart(3, '0')}`;
  while (db.prepare('SELECT 1 FROM purchase_orders WHERE store_id = ? AND id = ?').get(storeId, id)) {
    seq += 1;
    id = `${prefix}${String(seq).padStart(3, '0')}`;
  }

  const totalAmount = +items.reduce((s, it) => s + it.unitPrice * it.quantity, 0).toFixed(2);
  const totalQty = items.reduce((s, it) => s + it.quantity, 0);
  const createdAt = now.toISOString();
  const expectedAt = body.expectedAt ? String(body.expectedAt) : null;

  const insert = db.transaction(() => {
    db.prepare(`INSERT INTO purchase_orders
      (store_id, id, status, payment_status, country, supplier_name, warehouse, buyer_name,
       total_amount, total_qty, received_qty, urgent, note, created_by, created_at, submitted_at, expected_at, received_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      storeId, id, 'draft', 'unpaid',
      String(body.country ?? 'DE').trim().toUpperCase() || 'DE',
      supplier,
      String(body.warehouse ?? '').trim(),
      String(body.buyer ?? req.user!.name).trim(),
      totalAmount, totalQty, 0,
      body.urgent ? 1 : 0,
      String(body.note ?? '').trim(),
      req.user!.name, createdAt, null, expectedAt, null,
    );
    const insItem = db.prepare(`INSERT INTO purchase_order_items
      (store_id, id, po_id, sku, asin, title, shop, msku, fnsku, unit,
       unit_price, moq_price, delivery_price, supplier_quote, reference_price, quantity, received_qty, image)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    items.forEach((it, idx) => {
      insItem.run(
        storeId, `${id}-${idx + 1}`, id, it.sku, it.asin, it.title, it.shop, it.msku, it.fnsku, it.unit,
        it.unitPrice, it.moqPrice, it.deliveryPrice, it.supplierQuote, it.referencePrice,
        it.quantity, 0, '',
      );
    });
  });
  insert();

  ok(res, loadOrder(storeId, id), '采购单已创建');
});

// PATCH /api/purchase/:id —— 状态流转 / 加急 / 付款状态 / 备注
router.patch('/:id', (req: AuthRequest, res) => {
  const storeId = req.storeId!;
  const row = db.prepare('SELECT * FROM purchase_orders WHERE store_id = ? AND id = ?').get(storeId, req.params.id) as any;
  if (!row) return fail(res, '采购单不存在', 404);

  const { status, urgent, paymentStatus, note } = req.body ?? {};
  if (status !== undefined) {
    if (!STATUSES.includes(status)) return fail(res, '采购单状态不合法');
    if (status !== row.status && !(STATUS_NEXT[row.status] ?? []).includes(status)) {
      return fail(res, '当前状态不允许该操作');
    }
  }
  if (paymentStatus !== undefined && !['unpaid', 'partial', 'paid'].includes(paymentStatus)) {
    return fail(res, '付款状态不合法');
  }

  const sets: string[] = [];
  const args: any[] = [];
  if (status !== undefined) {
    sets.push('status = ?');
    args.push(status);
    if (status === 'to_order' && !row.submitted_at) {
      sets.push('submitted_at = ?');
      args.push(new Date().toISOString());
    }
  }
  if (urgent !== undefined) { sets.push('urgent = ?'); args.push(urgent ? 1 : 0); }
  if (paymentStatus !== undefined) { sets.push('payment_status = ?'); args.push(paymentStatus); }
  if (note !== undefined) { sets.push('note = ?'); args.push(String(note).slice(0, 500)); }
  if (sets.length === 0) return fail(res, '没有需要更新的字段');

  db.prepare(`UPDATE purchase_orders SET ${sets.join(', ')} WHERE store_id = ? AND id = ?`).run(...args, storeId, req.params.id);
  ok(res, loadOrder(storeId, req.params.id), '采购单已更新');
});

// POST /api/purchase/:id/receive —— 确认收货（全部到货，转为已完成）
router.post('/:id/receive', (req: AuthRequest, res) => {
  const storeId = req.storeId!;
  const row = db.prepare('SELECT * FROM purchase_orders WHERE store_id = ? AND id = ?').get(storeId, req.params.id) as any;
  if (!row) return fail(res, '采购单不存在', 404);
  if (row.status !== 'to_receive') return fail(res, '仅待收货的采购单可以确认收货');

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare('UPDATE purchase_order_items SET received_qty = quantity WHERE store_id = ? AND po_id = ?').run(storeId, req.params.id);
    db.prepare('UPDATE purchase_orders SET status = ?, received_qty = total_qty, received_at = ? WHERE store_id = ? AND id = ?')
      .run('completed', now, storeId, req.params.id);
  })();

  ok(res, loadOrder(storeId, req.params.id), '已确认收货，采购单完成');
});

export default router;
