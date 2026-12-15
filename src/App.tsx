import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom';
import { ShieldX, ArrowLeft } from 'lucide-react';
import Sidebar from '@/components/Sidebar';
import TopBar from '@/components/TopBar';
import Dashboard from '@/pages/Dashboard';
import SkillsHub from '@/pages/SkillsHub';
import Products from '@/pages/Products';
import Ads from '@/pages/Ads';
import Purchase from '@/pages/Purchase';
import Inventory from '@/pages/Inventory';
import Profit from '@/pages/Profit';
import Keywords from '@/pages/Keywords';
import Analytics from '@/pages/Analytics';
import Users from '@/pages/Users';
import SpApi from '@/pages/SpApi';
import Settings from '@/pages/Settings';
import Stores from '@/pages/Stores';
import Login from '@/pages/Login';
import { useAuthStore } from '@/store/auth';
import { useStoresStore } from '@/store/stores';
import { authApi } from '@/lib/api';
import type { PermissionKey } from '@/lib/permissions';
import { useEffect, useState } from 'react';

const PAGE_TITLES: Record<string, string> = {
  '/': '仪表盘',
  '/skills': '技能中心',
  '/products': '商品管理',
  '/ads': '广告管理',
  '/purchase': '采购管理',
  '/inventory': '库存物流',
  '/profit': '利润分析',
  '/keywords': '关键词竞品',
  '/analytics': '数据分析',
  '/users': '用户管理',
  '/settings/stores': '店铺管理',
  '/settings/sp-api': 'SP-API 接入',
};

function Shell({ children }: { children: React.ReactNode }) {
  const path = window.location.pathname;
  const title = path.startsWith('/skills') ? PAGE_TITLES['/skills'] : (PAGE_TITLES[path] || 'SellerOS');
  // 移动端侧边栏抽屉开合状态
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="h-screen flex overflow-hidden bg-bg">
      <Sidebar mobileOpen={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <TopBar title={title} onMenu={() => setMenuOpen(true)} />
        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
      {menuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}

// 403 无权限页
function Forbidden({ required }: { required: PermissionKey | PermissionKey[] }) {
  const req = Array.isArray(required) ? required.join(' / ') : required;
  return (
    <div className="h-full flex items-center justify-center p-4 md:p-6 page-bg">
      <div className="card p-6 sm:p-10 max-w-md text-center">
        <div className="mx-auto w-12 h-12 rounded-full bg-rose/10 border border-rose/30 flex items-center justify-center">
          <ShieldX size={22} className="text-rose" strokeWidth={1.8} />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-text-primary">无访问权限</h2>
        <p className="mt-2 text-xs text-text-muted leading-relaxed">
          当前角色无权访问该页面，需要权限
          <span className="mono text-amber"> {req}</span>。
        </p>
        <Link to="/" className="btn-primary inline-flex items-center gap-2 mt-6">
          <ArrowLeft size={14} strokeWidth={2} /> 返回仪表盘
        </Link>
      </div>
    </div>
  );
}

// 路由守卫：未登录 → /login；无权限 → 403 页
function ProtectedRoute({
  children,
  permission,
}: {
  children: React.ReactNode;
  permission?: PermissionKey | PermissionKey[];
}) {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const can = useAuthStore((s) => s.can);
  if (!token || !user) return <Navigate to="/login" replace />;
  const allowed = !permission || (Array.isArray(permission) ? permission.some(can) : can(permission));
  if (!allowed) return <Shell><Forbidden required={permission!} /></Shell>;
  return <Shell>{children}</Shell>;
}

// 已登录访问 /login → 跳首页
function GuestRoute({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  if (token && user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  // 启动时从 localStorage 恢复登录态，并向服务端同步最新用户/权限快照
  const hydrate = useAuthStore((s) => s.hydrate);
  const syncSession = useAuthStore((s) => s.syncSession);
  const token = useAuthStore((s) => s.token);
  const storesReady = useStoresStore((s) => s.ready);
  const loadStores = useStoresStore((s) => s.load);

  useEffect(() => {
    hydrate();
    if (!useAuthStore.getState().token) return;
    authApi
      .me()
      .then((me) => {
        syncSession(
          { id: me.id, username: me.username, name: me.name, role: me.role as any },
          me.permissions
        );
      })
      .catch(() => {
        // 401 已由 api 层统一登出处理
      });
  }, [hydrate, syncSession]);

  // 登录后拉取可访问店铺，未就绪前不渲染业务页面（避免带上旧店铺上下文）
  useEffect(() => {
    if (token) loadStores();
    else useStoresStore.getState().reset();
  }, [token, loadStores]);

  if (token && !storesReady) {
    return (
      <div className="h-screen bg-bg flex items-center justify-center">
        <span className="text-xs text-text-muted font-mono">正在加载店铺…</span>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={
          <GuestRoute><Login /></GuestRoute>
        } />
        <Route path="/" element={<ProtectedRoute permission="dashboard:read"><Dashboard /></ProtectedRoute>} />
        <Route path="/skills" element={<ProtectedRoute permission="skills:read"><SkillsHub /></ProtectedRoute>} />
        <Route path="/skills/:id" element={<ProtectedRoute permission="skills:read"><SkillsHub /></ProtectedRoute>} />
        <Route path="/products" element={<ProtectedRoute permission="products:read"><Products /></ProtectedRoute>} />
        <Route path="/ads" element={<ProtectedRoute permission="ads:read"><Ads /></ProtectedRoute>} />
        <Route path="/purchase" element={<ProtectedRoute permission="purchase:read"><Purchase /></ProtectedRoute>} />
        <Route path="/inventory" element={<ProtectedRoute permission="inventory:read"><Inventory /></ProtectedRoute>} />
        <Route path="/profit" element={<ProtectedRoute permission={['profit:pnl', 'profit:calculate']}><Profit /></ProtectedRoute>} />
        <Route path="/keywords" element={<ProtectedRoute permission="keywords:read"><Keywords /></ProtectedRoute>} />
        <Route path="/analytics" element={<ProtectedRoute permission="analytics:read"><Analytics /></ProtectedRoute>} />
        <Route path="/users" element={<ProtectedRoute permission="users:read"><Users /></ProtectedRoute>} />
        <Route path="/settings/stores" element={<ProtectedRoute permission="stores:read"><Stores /></ProtectedRoute>} />
        <Route path="/settings/sp-api" element={<ProtectedRoute permission="sp:sync"><SpApi /></ProtectedRoute>} />
        <Route path="/settings/sellersprite" element={<ProtectedRoute permission="sellersprite:manage"><Settings /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
