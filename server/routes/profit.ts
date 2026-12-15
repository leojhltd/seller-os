import { Router } from 'express';
import db from '../db.js';
import { ok } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';

const router = Router();

// GET /api/profit/pnl
router.get('/pnl', (req: AuthRequest, res) => {
  const rows = db.prepare('SELECT * FROM pnl WHERE store_id = ? ORDER BY month DESC').all(req.storeId!) as any[];
  ok(res, rows.map((r) => ({
    month: r.month, revenue: r.revenue, cogs: r.cogs, ads: r.ads,
    logistics: r.logistics, other: r.other,
    profit: +(r.revenue - r.cogs - r.ads - r.logistics - r.other).toFixed(2),
    margin: r.revenue > 0 ? +((r.revenue - r.cogs - r.ads - r.logistics - r.other) / r.revenue * 100).toFixed(1) : 0,
  })));
});

// POST /api/profit/calculate — 前端计算器调用
router.post('/calculate', (req, res) => {
  const { price = 0, landed = 0, weight = 0 } = req.body || {};
  const referralFee = price * 0.15;
  const fbaFee = 4.95 + weight * 0.38;
  const closing = 0.45;
  const totalFees = referralFee + fbaFee + closing;
  const grossProfit = price - landed - totalFees;
  const margin = price > 0 ? (grossProfit / price) * 100 : 0;
  ok(res, {
    inputs: { price, landed, weight },
    breakdown: [
      { label: '售价', value: price, positive: true },
      { label: '采购+头程', value: -landed, positive: false },
      { label: '佣金 15%', value: -referralFee, positive: false },
      { label: 'FBA 费', value: -fbaFee, positive: false },
      { label: '固定费', value: -closing, positive: false },
    ],
    totalFees: +totalFees.toFixed(2),
    grossProfit: +grossProfit.toFixed(2),
    margin: +margin.toFixed(1),
  });
});

export default router;
