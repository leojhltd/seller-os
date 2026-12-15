import { Router } from 'express';
import db from '../db.js';
import { ok } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';

const router = Router();

router.get('/keywords', (req: AuthRequest, res) => {
  const { intent, q } = req.query;
  const clauses: string[] = ['store_id = ?'];
  const args: any[] = [req.storeId!];
  if (intent && intent !== 'all') { clauses.push('intent = ?'); args.push(intent); }
  if (q) { clauses.push('term LIKE ?'); args.push(`%${q}%`); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const rows = db.prepare(`SELECT * FROM keywords ${where} ORDER BY search_vol DESC`).all(...args) as any[];
  ok(res, rows.map((r) => ({
    id: r.id, term: r.term, intent: r.intent, searchVol: r.search_vol,
    cpc: r.cpc, competition: r.competition, currentRank: r.current_rank,
    targetRank: r.target_rank, trend: r.trend,
  })));
});

router.get('/competitors', (req: AuthRequest, res) => {
  const rows = db.prepare('SELECT * FROM competitors WHERE store_id = ? ORDER BY bsr ASC').all(req.storeId!) as any[];
  ok(res, rows.map((r) => ({
    asin: r.asin, title: r.title, price: r.price, bsr: r.bsr,
    reviews: r.reviews, rating: r.rating,
    change24h: {
      price: r.delta_price ?? undefined,
      bsr: r.delta_bsr ?? undefined,
      reviews: r.delta_reviews ?? undefined,
    },
  })));
});

export default router;
