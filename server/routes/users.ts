// 用户管理 —— 仅 admin（users:read / users:manage）可访问
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import db from '../db.js';
import { ok, fail } from '../index.js';
import { type AuthRequest } from '../middleware/auth.js';
import { type Role } from '../permissions.js';

const router = Router();

const ROLES: Role[] = ['admin', 'supervisor', 'operator', 'finance'];
const MIN_PASSWORD = 6;

interface UserRow {
  id: string;
  username: string;
  name: string;
  role: Role;
  status: 'active' | 'disabled';
  created_at: string;
}

function publicUser(row: UserRow, storeIds: string[] = []) {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    status: row.status,
    storeIds,
    createdAt: row.created_at,
  };
}

function assignStores(userId: string, storeIds: string[]) {
  db.prepare('DELETE FROM user_stores WHERE user_id = ?').run(userId);
  const now = new Date().toISOString();
  const ins = db.prepare('INSERT OR IGNORE INTO user_stores (user_id, store_id, created_at) VALUES (?,?,?)');
  for (const sid of storeIds) ins.run(userId, sid, now);
}

function validStoreIds(input: unknown): string[] | null {
  if (!Array.isArray(input)) return null;
  const ids = [...new Set(input.map((v) => String(v)))];
  if (!ids.length) return ids;
  const ph = ids.map(() => '?').join(',');
  const found = (db.prepare(`SELECT id FROM stores WHERE id IN (${ph})`).all(...ids) as any[]).map((r) => r.id);
  if (found.length !== ids.length) return null;
  return ids;
}

// GET /api/users —— 列表（不含密码哈希）
router.get('/', (_req: AuthRequest, res) => {
  const rows = db
    .prepare('SELECT id, username, name, role, status, created_at FROM users ORDER BY created_at ASC')
    .all() as UserRow[];
  const assignments = db.prepare('SELECT user_id, store_id FROM user_stores').all() as any[];
  const map = new Map<string, string[]>();
  for (const a of assignments) {
    map.set(a.user_id, [...(map.get(a.user_id) || []), a.store_id]);
  }
  return ok(res, rows.map((r) => publicUser(r, map.get(r.id) || [])));
});

// POST /api/users —— 新建用户
router.post('/', (req: AuthRequest, res) => {
  const { username, name, role, password, storeIds } = req.body || {};
  const uname = String(username || '').trim();
  const unameLower = uname.toLowerCase();
  const displayName = String(name || '').trim();

  if (!uname || !displayName || !password) return fail(res, '用户名、姓名、密码均为必填', 400);
  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(uname)) {
    return fail(res, '用户名需为 3-32 位字母、数字、下划线或短横线', 400);
  }
  if (!ROLES.includes(role)) return fail(res, '角色不合法', 400);
  if (String(password).length < MIN_PASSWORD) return fail(res, `密码至少 ${MIN_PASSWORD} 位`, 400);

  const nextStoreIds = storeIds === undefined ? ['st-default'] : validStoreIds(storeIds);
  if (nextStoreIds === null) return fail(res, '店铺参数不合法', 400);

  const exists = db
    .prepare('SELECT id FROM users WHERE LOWER(username) = ?')
    .get(unameLower) as { id: string } | undefined;
  if (exists) return fail(res, '用户名已存在', 409);

  const now = new Date().toISOString();
  const id = `u-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    'INSERT INTO users (id, username, password_hash, name, role, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)'
  ).run(id, uname, bcrypt.hashSync(String(password), 10), displayName, role, 'active', now, now);

  assignStores(id, nextStoreIds);

  return ok(res, { id, storeIds: nextStoreIds }, '用户已创建');
});

// PATCH /api/users/:id —— 修改姓名 / 角色 / 启停账号
router.patch('/:id', (req: AuthRequest, res) => {
  const { id } = req.params;
  const operator = req.user!;
  const target = db
    .prepare('SELECT id, username, name, role, status, created_at FROM users WHERE id = ?')
    .get(id) as UserRow | undefined;
  if (!target) return fail(res, '用户不存在', 404);

  const { name, role, status, storeIds } = req.body || {};
  const nextRole: Role = role === undefined ? target.role : role;
  const nextStatus: 'active' | 'disabled' = status === undefined ? target.status : status;
  const nextName = name === undefined ? target.name : String(name).trim();
  const nextStoreIds = storeIds === undefined ? undefined : validStoreIds(storeIds);

  if (role !== undefined && !ROLES.includes(role)) return fail(res, '角色不合法', 400);
  if (status !== undefined && !['active', 'disabled'].includes(status)) return fail(res, '状态不合法', 400);
  if (!nextName) return fail(res, '姓名不能为空', 400);
  if (storeIds !== undefined && nextStoreIds === null) return fail(res, '店铺参数不合法', 400);
  if (nextStoreIds && nextStoreIds.length === 0) return fail(res, '请至少保留一个可访问店铺', 400);

  // 防止管理员把自己锁在门外
  if (target.id === operator.id && (nextRole !== target.role || nextStatus !== 'active')) {
    return fail(res, '不能修改自己的角色或停用自己的账号', 400);
  }

  // 至少保留一个启用状态的管理员
  const losingAdmin =
    target.role === 'admin' && target.status === 'active' && (nextRole !== 'admin' || nextStatus !== 'active');
  if (losingAdmin) {
    const otherAdmins = db
      .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND status = 'active' AND id != ?")
      .get(target.id) as { c: number };
    if (otherAdmins.c === 0) return fail(res, '系统至少需要保留一名启用状态的管理员', 400);
  }

  db.prepare('UPDATE users SET name = ?, role = ?, status = ?, updated_at = ? WHERE id = ?').run(
    nextName,
    nextRole,
    nextStatus,
    new Date().toISOString(),
    target.id
  );

  // 停用账号：吊销其全部 refresh token，强制下线
  if (nextStatus === 'disabled') {
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(target.id);
  }
  if (nextStoreIds) assignStores(target.id, nextStoreIds);

  const updated = db
    .prepare('SELECT id, username, name, role, status, created_at FROM users WHERE id = ?')
    .get(target.id) as UserRow;
  const currentStores = (db.prepare('SELECT store_id FROM user_stores WHERE user_id = ?').all(target.id) as any[]).map(
    (r) => r.store_id,
  );
  return ok(res, publicUser(updated, currentStores), '用户已更新');
});

// POST /api/users/:id/reset-password —— 管理员重置密码
router.post('/:id/reset-password', (req: AuthRequest, res) => {
  const { id } = req.params;
  const { password } = req.body || {};
  if (!password) return fail(res, '新密码必填', 400);
  if (String(password).length < MIN_PASSWORD) return fail(res, `密码至少 ${MIN_PASSWORD} 位`, 400);

  const target = db.prepare('SELECT id FROM users WHERE id = ?').get(id) as { id: string } | undefined;
  if (!target) return fail(res, '用户不存在', 404);

  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    bcrypt.hashSync(String(password), 10),
    new Date().toISOString(),
    target.id
  );
  // 重置密码后吊销旧会话
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(target.id);

  return ok(res, { ok: true }, '密码已重置');
});

export default router;
