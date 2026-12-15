import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import db from '../db.js';
import { ok, fail } from '../index.js';
import {
  authenticate,
  signToken,
  signRefreshToken,
  verifyRefreshToken,
  type AuthRequest,
} from '../middleware/auth.js';
import { getPermissions, type Role } from '../permissions.js';

const router = Router();

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// 登录防爆破：15 分钟内最多 5 次失败尝试（成功请求不计数）
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many login attempts, please try again in 15 minutes', data: null },
});

interface LoginRow {
  id: string;
  username: string;
  name: string;
  role: string;
  password_hash: string;
  status: string;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function issueRefreshToken(user: { id: string; username: string; role: string }): string {
  const refreshToken = signRefreshToken({
    sub: user.id,
    username: user.username,
    role: user.role as Role,
    token_type: 'refresh',
    jti: crypto.randomUUID(), // 保证同秒签发的 refresh token 也唯一
  });
  const now = Date.now();
  db.prepare(
    'INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked, created_at) VALUES (?,?,?,?,?,?)'
  ).run(
    crypto.randomUUID(),
    user.id,
    hashToken(refreshToken),
    new Date(now + REFRESH_TTL_MS).toISOString(),
    0,
    new Date(now).toISOString()
  );
  return refreshToken;
}

function issueAccessToken(user: { id: string; username: string; role: string }): string {
  return signToken({
    sub: user.id,
    username: user.username,
    role: user.role as Role,
    token_type: 'access',
  });
}

// POST /api/auth/login
router.post('/login', loginLimiter, (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return fail(res, 'username & password required', 400);

  const row = db
    .prepare('SELECT * FROM users WHERE username = ?')
    .get(username) as LoginRow | undefined;
  if (!row) return fail(res, 'Invalid credentials', 401);
  if (row.status !== 'active') return fail(res, 'Account disabled', 403);

  const valid = bcrypt.compareSync(password, row.password_hash);
  if (!valid) return fail(res, 'Invalid credentials', 401);

  const token = issueAccessToken(row);
  const refreshToken = issueRefreshToken(row);

  // 记录登录日志
  db.prepare('INSERT INTO login_log (user_id, created_at) VALUES (?, ?)').run(row.id, new Date().toISOString());

  // 清理该用户已过期的 refresh token，避免表无限增长
  db.prepare('DELETE FROM refresh_tokens WHERE user_id = ? AND expires_at < ?').run(
    row.id,
    new Date().toISOString()
  );

  return ok(res, {
    token,
    refreshToken,
    user: {
      id: row.id,
      username: row.username,
      name: row.name,
      role: row.role,
    },
  });
});

// POST /api/auth/refresh — 用 refresh token 换取新的 access + refresh（轮换）
router.post('/refresh', (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken) return fail(res, 'refreshToken required', 400);

  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    return fail(res, 'Invalid or expired refresh token', 401);
  }

  const record = db
    .prepare('SELECT id, revoked, expires_at FROM refresh_tokens WHERE token_hash = ?')
    .get(hashToken(refreshToken)) as { id: string; revoked: number; expires_at: string } | undefined;
  if (!record || record.revoked) return fail(res, 'Refresh token revoked', 401);
  if (new Date(record.expires_at).getTime() < Date.now()) return fail(res, 'Refresh token expired', 401);

  const user = db
    .prepare('SELECT id, username, name, role, status FROM users WHERE id = ?')
    .get(payload.sub) as LoginRow | undefined;
  if (!user) return fail(res, 'User not found', 401);
  if (user.status !== 'active') return fail(res, 'Account disabled', 403);

  // 轮换：旧 refresh token 立即失效
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE id = ?').run(record.id);

  return ok(res, {
    token: issueAccessToken(user),
    refreshToken: issueRefreshToken(user),
    user: { id: user.id, username: user.username, name: user.name, role: user.role },
  });
});

// GET /api/auth/me — 校验 token 并返回服务端权限快照
router.get('/me', authenticate, (req: AuthRequest, res) => {
  const u = req.user!;
  return ok(res, {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    status: u.status,
    permissions: Array.from(getPermissions(u.role)),
  });
});

// POST /api/auth/change-password — 自助修改密码（需登录）
// 成功后吊销该用户全部 refresh token，并返回新的 token 对，当前会话无缝续上
router.post('/change-password', authenticate, (req: AuthRequest, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!oldPassword || !newPassword) return fail(res, 'oldPassword & newPassword required', 400);

  const row = db
    .prepare('SELECT id, username, name, role, password_hash, status FROM users WHERE id = ?')
    .get(req.user!.id) as LoginRow | undefined;
  if (!row) return fail(res, 'User not found', 401);

  if (!bcrypt.compareSync(String(oldPassword), row.password_hash)) {
    return fail(res, '当前密码不正确', 400);
  }
  if (String(newPassword).length < 6) return fail(res, '新密码至少 6 位', 400);
  if (bcrypt.compareSync(String(newPassword), row.password_hash)) {
    return fail(res, '新密码不能与当前密码相同', 400);
  }

  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    bcrypt.hashSync(String(newPassword), 10),
    new Date().toISOString(),
    row.id
  );
  // 强制其它设备会话失效
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(row.id);

  return ok(
    res,
    {
      token: issueAccessToken(row),
      refreshToken: issueRefreshToken(row),
      user: { id: row.id, username: row.username, name: row.name, role: row.role },
    },
    '密码已更新'
  );
});

// POST /api/auth/logout — 吊销 refresh token（access token 过期也能调用）
router.post('/logout', (req, res) => {
  const { refreshToken } = req.body || {};
  if (refreshToken) {
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?').run(hashToken(refreshToken));
  }
  return ok(res, { ok: true });
});

export default router;
