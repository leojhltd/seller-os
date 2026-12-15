// 后端权限定义 —— 与前端 src/lib/permissions.ts 保持完全一致
// 后端独立维护这份文件以避免 import 前端 src/ 目录（生产部署时后端单独打包）

export type PermissionKey =
  | 'dashboard:read'
  | 'skills:read' | 'skills:create' | 'skills:star-use'
  | 'products:read' | 'products:write'
  | 'ads:read' | 'ads:diagnose'
  | 'inventory:read' | 'inventory:write'
  | 'purchase:read' | 'purchase:write'
  | 'profit:pnl' | 'profit:calculate'
  | 'keywords:read'
  | 'analytics:read'
  | 'users:read' | 'users:manage'
  | 'stores:read' | 'stores:manage'
  | 'sp:sync'
  | 'sellersprite:manage';

export type Role = 'admin' | 'supervisor' | 'operator' | 'finance';

const ROLE_PERMS: Record<Role, PermissionKey[]> = {
  admin: [
    'dashboard:read',
    'skills:read', 'skills:create', 'skills:star-use',
    'products:read', 'products:write',
    'ads:read', 'ads:diagnose',
    'inventory:read', 'inventory:write',
    'purchase:read', 'purchase:write',
    'profit:pnl', 'profit:calculate',
    'keywords:read',
    'analytics:read',
    'users:read', 'users:manage',
    'stores:read', 'stores:manage',
    'sp:sync',
    'sellersprite:manage',
  ],
  supervisor: [
    'dashboard:read',
    'skills:read', 'skills:create', 'skills:star-use',
    'products:read', 'products:write',
    'ads:read', 'ads:diagnose',
    'inventory:read', 'inventory:write',
    'purchase:read', 'purchase:write',
    'profit:pnl', 'profit:calculate',
    'keywords:read',
    'analytics:read',
    'sp:sync',
    'sellersprite:manage',
  ],
  operator: [
    'dashboard:read',
    'skills:read', 'skills:star-use',
    'products:read',
    'ads:read',
    'inventory:read', 'inventory:write',
    'purchase:read', 'purchase:write',
    'profit:calculate',
    'keywords:read',
  ],
  finance: [
    'dashboard:read',
    'purchase:read',
    'profit:pnl', 'profit:calculate',
    'analytics:read',
  ],
};

export function getPermissions(role: Role): Set<PermissionKey> {
  return new Set(ROLE_PERMS[role] || []);
}

export function hasPermission(role: Role, key: PermissionKey): boolean {
  return getPermissions(role).has(key);
}

export default ROLE_PERMS;
