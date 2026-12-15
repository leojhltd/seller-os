// 前后端共享的权限定义
// 命名规范：resource:action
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

export const ROLE_LABEL: Record<Role, string> = {
  admin: '管理员', supervisor: '运营主管', operator: '运营专员', finance: '财务',
};

export const ROLE_COLOR: Record<Role, string> = {
  admin: 'bg-rose/15 text-rose border-rose/30',
  supervisor: 'bg-amber/15 text-amber border-amber/30',
  operator: 'bg-sky/15 text-sky border-sky/30',
  finance: 'bg-emerald/15 text-emerald border-emerald/30',
};

export default ROLE_PERMS;
