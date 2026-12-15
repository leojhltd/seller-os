import { NavLink, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import {
  LayoutDashboard, Sparkles, Package, Megaphone, ShoppingCart, Warehouse, Calculator,
  Search, BarChart3, LogOut, Shield, Users, KeyRound, Plug, Store, ChevronDown, X,
  Sparkle, Settings as SettingsIcon,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth';
import { useStoresStore } from '@/store/stores';
import { authApi } from '@/lib/api';
import ChangePasswordModal from '@/components/ChangePasswordModal';
import type { PermissionKey } from '@/lib/permissions';

interface NavItem {
  to: string;
  label: string;
  icon: any;
  end?: boolean;
  permission: PermissionKey | PermissionKey[];
}

const NAV: NavItem[] = [
  { to: '/', label: '仪表盘', icon: LayoutDashboard, end: true, permission: 'dashboard:read' },
  { to: '/skills', label: '技能中心', icon: Sparkles, permission: 'skills:read' },
  { to: '/products', label: '商品管理', icon: Package, permission: 'products:read' },
  { to: '/ads', label: '广告管理', icon: Megaphone, permission: 'ads:read' },
  { to: '/purchase', label: '采购管理', icon: ShoppingCart, permission: 'purchase:read' },
  { to: '/inventory', label: '库存物流', icon: Warehouse, permission: 'inventory:read' },
  { to: '/profit', label: '利润分析', icon: Calculator, permission: ['profit:pnl', 'profit:calculate'] as any },
  { to: '/keywords', label: '关键词竞品', icon: Search, permission: 'keywords:read' },
  { to: '/analytics', label: '数据分析', icon: BarChart3, permission: 'analytics:read' },
  { to: '/users', label: '用户管理', icon: Users, permission: 'users:read' },
  { to: '/settings/stores', label: '店铺管理', icon: Store, permission: 'stores:read' },
  { to: '/settings/sp-api', label: 'SP-API 接入', icon: Plug, permission: 'sp:sync' },
  { to: '/settings/sellersprite', label: '卖家精灵', icon: SettingsIcon, permission: 'sellersprite:manage' },
];

export default function Sidebar({
  mobileOpen = false,
  onClose,
}: {
  mobileOpen?: boolean;
  onClose?: () => void;
}) {
  const { user, logout, can, permissions } = useAuthStore();
  const { stores, currentStoreId, switchStore, load } = useStoresStore();
  const navigate = useNavigate();
  const [pwdOpen, setPwdOpen] = useState(false);
  const firstChar = (user?.name ?? 'U').charAt(0).toUpperCase();

  useEffect(() => {
    if (!stores.length) load();
  }, [stores.length, load]);

  const currentStore = stores.find((s) => s.id === currentStoreId);

  function hasNavPerm(p: PermissionKey | PermissionKey[]): boolean {
    if (Array.isArray(p)) return p.some((k) => can(k)); // 任一即可进入
    return can(p);
  }

  const visibleNav = NAV.filter((item) => hasNavPerm(item.permission));

  function handleLogout() {
    authApi.logout().catch(() => {}); // 服务端吊销 refresh token，失败不阻塞本地登出
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <aside
      className={`fixed md:static inset-y-0 left-0 z-50 w-[220px] shrink-0 bg-bg-1 border-r border-border flex flex-col transition-transform duration-300 md:translate-x-0 ${
        mobileOpen ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      <div className="h-16 flex items-center gap-2 px-5 border-b border-border">
        <div className="w-8 h-8 rounded-md bg-amber flex items-center justify-center">
          <span className="text-bg font-mono font-bold text-sm">S</span>
        </div>
        <div className="leading-tight">
          <div className="font-semibold text-text-primary">SellerOS</div>
          <div className="text-[10px] text-text-muted font-mono">INTERNAL · v1.0</div>
        </div>
        <button
          onClick={onClose}
          className="ml-auto md:hidden p-1.5 rounded hover:bg-bg-3 text-text-muted hover:text-text-primary"
          aria-label="关闭菜单"
        >
          <X size={16} />
        </button>
      </div>

      {/* 店铺切换器 */}
      <div className="px-3 pt-3">
        <div className="relative">
          <Store size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-amber" />
          <select
            value={currentStoreId ?? ''}
            onChange={(e) => switchStore(e.target.value)}
            disabled={stores.length === 0}
            className="w-full appearance-none pl-8 pr-7 py-2 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60 disabled:opacity-60"
            title="切换店铺"
          >
            {stores.length === 0 && <option value="">无可用店铺</option>}
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
        </div>
        <div className="mt-1 px-1 text-[10px] text-text-muted font-mono truncate">
          {currentStore
            ? `${currentStore.marketplaceId} · ${currentStore.region.toUpperCase()} · ${currentStore.hasCredentials ? '已授权' : '未配置凭证'}`
            : '未选择店铺'}
        </div>
      </div>

      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        {visibleNav.length === 0 && (
          <div className="px-3 py-6 text-center text-xs text-text-muted">
            暂无权限<br />请联系管理员
          </div>
        )}
        {visibleNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) =>
                `relative flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                  isActive ? 'text-amber bg-bg-3' : 'text-text-secondary hover:text-text-primary hover:bg-bg-3/60'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r bg-amber" />
                  )}
                  <Icon size={18} strokeWidth={1.8} />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-border space-y-2">
        <div className="px-3 py-2 rounded-lg bg-bg-3 flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-amber to-amber-dark flex items-center justify-center text-bg text-xs font-bold">
            {firstChar}
          </div>
          <div className="flex-1 leading-tight min-w-0">
            <div className="text-xs text-text-primary truncate">{user?.name ?? '—'}</div>
            <div className="text-[10px] text-text-muted font-mono">{user?.role ?? ''} · {permissions.size} 权限</div>
          </div>
          <button
            onClick={handleLogout}
            title="退出登录"
            className="p-1.5 rounded hover:bg-rose/10 text-text-muted hover:text-rose transition-colors"
          >
            <LogOut size={14} strokeWidth={1.8} />
          </button>
        </div>
        <button
          onClick={() => setPwdOpen(true)}
          className="w-full flex items-center gap-1.5 px-3 py-1.5 rounded text-[11px] text-text-muted hover:text-amber hover:bg-bg-3 transition-colors"
        >
          <KeyRound size={12} strokeWidth={1.8} />
          <span>修改密码</span>
        </button>
        <div className="flex items-center gap-1.5 px-3 text-[10px] text-text-muted">
          <Shield size={11} className="text-emerald" />
          <span>会话有效 · {user?.username ?? '—'}</span>
        </div>
      </div>

      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </aside>
  );
}
