import './env.js';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import skillsRouter from './routes/skills.js';
import dashboardRouter from './routes/dashboard.js';
import productsRouter, { UPLOAD_DIR } from './routes/products.js';
import adsRouter from './routes/ads.js';
import inventoryRouter from './routes/inventory.js';
import purchaseRouter from './routes/purchase.js';
import profitRouter from './routes/profit.js';
import keywordsRouter from './routes/keywords.js';
import analyticsRouter from './routes/analytics.js';
import usersRouter from './routes/users.js';
import storesRouter from './routes/stores.js';
import spRouter from './routes/sp.js';
import authRouter from './routes/auth.js';
import sellerspriteRouter from './routes/sellersprite.js';
import { authenticate, requirePermission, type AuthRequest } from './middleware/auth.js';
import { resolveStore } from './middleware/store.js';
import { getPermissions } from './permissions.js';

const app = express();
// 部署平台注入 PORT，本地开发用 API_PORT 或 4000
const PORT = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);

app.use(cors());
// 商品图片以 DataURL 上传，放宽 JSON body 限制（服务端仍限制 5MB）
app.use(express.json({ limit: '8mb' }));
// 上传图片静态访问（免 token，供 <img> 直接加载）
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

export function ok<T>(res: Response, data: T, message?: string) {
  return res.json({ success: true, message: message ?? 'ok', data });
}
export function fail(res: Response, message: string, status = 400) {
  return res.status(status).json({ success: false, message, data: null });
}

// ========= 免 token =========
app.get('/api/health', (_req, res) => {
  ok(res, { uptime: process.uptime(), ts: Date.now() });
});
app.use('/api/auth', authRouter);

// ========= 认证 + 权限分层（仅对 /api 生效，不影响前端路由 /login 等） =========
app.use('/api', authenticate);

// 卖家精灵管理（admin / supervisor 专属）
app.use('/api/sellersprite', requirePermission('sellersprite:manage'), sellerspriteRouter);

// dashboard — 全角色可读 dashboard:read
app.use('/api/dashboard', requirePermission('dashboard:read'), resolveStore, dashboardRouter);

// skills
app.use('/api/skills', (req: AuthRequest, res, next) => {
  // 先读权限校验（所有路由必须有 read）
  if (!getPermissions(req.user!.role).has('skills:read')) {
    return res.status(403).json({ success: false, message: 'Forbidden: requires permission "skills:read"' });
  }
  // POST /skills → create
  if (req.method === 'POST' && (req.path === '/' || req.path === '')) {
    if (!getPermissions(req.user!.role).has('skills:create')) {
      return res.status(403).json({ success: false, message: 'Forbidden: requires permission "skills:create"' });
    }
  }
  // POST /skills/:id/star 或 /use 或 /run → star-use
  if (req.method === 'POST' && /^\/[^/]+\/(star|use|run)$/.test(req.path)) {
    if (!getPermissions(req.user!.role).has('skills:star-use')) {
      return res.status(403).json({ success: false, message: 'Forbidden: requires permission "skills:star-use"' });
    }
  }
  next();
}, skillsRouter);

// products — 读 products:read，写 products:write
app.use('/api/products', (req: AuthRequest, res, next) => {
  const need = req.method === 'GET' ? 'products:read' : 'products:write';
  if (!getPermissions(req.user!.role).has(need)) {
    return res.status(403).json({ success: false, message: `Forbidden: requires permission "${need}"` });
  }
  next();
}, resolveStore, productsRouter);

// ads
app.use('/api/ads', (req: AuthRequest, res, next) => {
  if (req.method === 'POST' && (req.path === '/diagnose' || req.path === '/diagnose/')) {
    if (!getPermissions(req.user!.role).has('ads:diagnose')) {
      return res.status(403).json({ success: false, message: 'Forbidden: requires permission "ads:diagnose"' });
    }
  } else {
    if (!getPermissions(req.user!.role).has('ads:read')) {
      return res.status(403).json({ success: false, message: 'Forbidden: requires permission "ads:read"' });
    }
  }
  next();
}, resolveStore, adsRouter);

// inventory — 读 inventory:read，创建货件 inventory:write
app.use('/api/inventory', (req: AuthRequest, res, next) => {
  const need = req.method === 'GET' ? 'inventory:read' : 'inventory:write';
  if (!getPermissions(req.user!.role).has(need)) {
    return res.status(403).json({ success: false, message: `Forbidden: requires permission "${need}"` });
  }
  next();
}, resolveStore, inventoryRouter);

// purchase — 读 purchase:read，创建/流转/收货 purchase:write
app.use('/api/purchase', (req: AuthRequest, res, next) => {
  const need = req.method === 'GET' ? 'purchase:read' : 'purchase:write';
  if (!getPermissions(req.user!.role).has(need)) {
    return res.status(403).json({ success: false, message: `Forbidden: requires permission "${need}"` });
  }
  next();
}, resolveStore, purchaseRouter);

// profit
app.use('/api/profit', (req: AuthRequest, res, next) => {
  if (req.method === 'GET' && req.path === '/pnl') {
    if (!getPermissions(req.user!.role).has('profit:pnl')) {
      return res.status(403).json({ success: false, message: 'Forbidden: requires permission "profit:pnl"' });
    }
  } else {
    if (!getPermissions(req.user!.role).has('profit:calculate')) {
      return res.status(403).json({ success: false, message: 'Forbidden: requires permission "profit:calculate"' });
    }
  }
  next();
}, resolveStore, profitRouter);

// keywords — keywords:read
app.use('/api/keywords', requirePermission('keywords:read'), resolveStore, keywordsRouter);

// analytics — analytics:read
app.use('/api/analytics', requirePermission('analytics:read'), resolveStore, analyticsRouter);

// users — 读取需 users:read，写操作需 users:manage
app.use('/api/users', (req: AuthRequest, res, next) => {
  const needed = req.method === 'GET' ? 'users:read' : 'users:manage';
  if (!getPermissions(req.user!.role).has(needed)) {
    return res.status(403).json({ success: false, message: `Forbidden: requires permission "${needed}"` });
  }
  next();
}, usersRouter);

// 店铺管理（/mine 所有登录用户可访问，其余在路由内部校验权限）
app.use('/api/stores', storesRouter);

// sp-api — 卖家授权与数据同步（admin / supervisor）
app.use('/api/sp', requirePermission('sp:sync'), resolveStore, spRouter);

// ========= 生产模式：serve 前端静态产物 + SPA fallback =========
// build.sh 会同时把 Vite 前端产物和 server/ 源码放到 dist/ 作为 output_dir，
// runtime cwd 即 dist/，NODE_ENV=production；开发模式下跳过，Vite dev server 处理
if (process.env.NODE_ENV === 'production') {
  // 默认从运行目录读取前端产物；Docker 等场景可用 STATIC_DIR 指定独立目录，避免把服务端源码暴露为静态资源
  const staticRoot = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : process.cwd();
  if (fs.existsSync(path.join(staticRoot, 'index.html'))) {
    app.use(express.static(staticRoot, { index: false }));
    // SPA fallback：所有非 /api 路由返回 index.html
    app.get(/^\/(?!api).*/, (_req, res) => {
      res.sendFile(path.join(staticRoot, 'index.html'));
    });
    console.log('[static] serving frontend from', staticRoot);
  }
}

// ========= 404 =========
app.use((_req, res) => {
  fail(res, 'Route not found', 404);
});

// ========= 全局错误 =========
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[api] error:', err);
  fail(res, err.message || 'Internal error', 500);
});

app.listen(PORT, () => {
  console.log(`\n  🚀 SellerOS API running on http://localhost:${PORT}\n`);
});
