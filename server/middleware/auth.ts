import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import db from '../db.js';
import { type PermissionKey, hasPermission, type Role } from '../permissions.js';

const JWT_SECRET = process.env.JWT_SECRET || 'sellersos-dev-secret-change-in-prod-2026';
const ACCESS_EXPIRES = process.env.ACCESS_TOKEN_EXPIRES || '2h';
const REFRESH_EXPIRES = '7d';

export interface JwtPayload {
  sub: string;
  username: string;
  role: Role;
  token_type: 'access' | 'refresh';
  jti?: string;
  iat: number;
  exp: number;
}

export interface AuthRequest extends Request {
  user?: {
    id: string;
    username: string;
    name: string;
    role: Role;
    status: 'active' | 'disabled';
  };
  // 由 resolveStore 注入的当前店铺
  storeId?: string;
}

export function signToken(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: ACCESS_EXPIRES });
}

export function signRefreshToken(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: REFRESH_EXPIRES });
}

function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}

// verifyRefreshToken: 仅接受 token_type=refresh 的 token
export function verifyRefreshToken(token: string): JwtPayload {
  const payload = verifyToken(token);
  if (payload.token_type !== 'refresh') throw new Error('Invalid token type');
  return payload;
}

// authenticate: 验证 token + 查库确认账号存在且启用
export function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Missing token' });
  }
  const token = header.slice(7).trim();
  try {
    const payload = verifyToken(token);
    if (payload.token_type !== 'access') {
      return res.status(401).json({ success: false, message: 'Invalid token type' });
    }
    const row = db
      .prepare('SELECT id, username, name, role, status FROM users WHERE id = ?')
      .get(payload.sub) as any;
    if (!row) {
      return res.status(401).json({ success: false, message: 'User not found' });
    }
    if (row.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Account disabled' });
    }
    req.user = {
      id: row.id,
      username: row.username,
      name: row.name,
      role: row.role as Role,
      status: row.status,
    };
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
}

// requireRole: 限定角色
export function requireRole(...roles: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ success: false, message: 'Unauthenticated' });
    if (roles.length > 0 && !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: requires role ${roles.join('/')}`,
      });
    }
    next();
  };
}

// requirePermission: 限定权限 key（核心新能力）
export function requirePermission(key: PermissionKey) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ success: false, message: 'Unauthenticated' });
    if (!hasPermission(req.user.role, key)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: requires permission "${key}"`,
      });
    }
    next();
  };
}

export { JWT_SECRET };
