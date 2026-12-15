import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { Lock, User, Shield } from 'lucide-react';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const resp = await authApi.login(username, password);
      login(resp.token, { ...resp.user } as any, resp.refreshToken);
      navigate('/', { replace: true });
    } catch (err: any) {
      setError(err.message || '登录失败');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center px-4 py-8 page-bg">
      {/* 背景装饰 */}
      <div className="absolute inset-0 bg-gradient-to-br from-bg via-bg-1 to-bg-2 opacity-80 pointer-events-none" />

      <div className="relative card w-full max-w-md p-6 sm:p-8 fade-in-up">
        {/* Logo */}
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 rounded-lg bg-amber flex items-center justify-center shadow-glow">
            <span className="text-bg font-mono font-bold text-lg">S</span>
          </div>
          <div>
            <h1 className="font-semibold text-text-primary">SellerOS</h1>
            <p className="text-[11px] text-text-muted font-mono">亚马逊卖家智能管理平台</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-[11px] text-text-muted font-medium uppercase tracking-wider">用户名</label>
            <div className="mt-1 relative">
              <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="input pl-9"
                placeholder="请输入用户名"
                autoFocus
              />
            </div>
          </div>
          <div>
            <label className="text-[11px] text-text-muted font-medium uppercase tracking-wider">密码</label>
            <div className="mt-1 relative">
              <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input pl-9"
                placeholder="••••••••"
              />
            </div>
          </div>

          {error && (
            <div className="text-xs text-rose bg-rose/10 border border-rose/30 rounded-md px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full justify-center h-10 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <Shield size={16} strokeWidth={2} />
            {loading ? '登录中...' : '登录 SellerOS'}
          </button>
        </form>

        <div className="mt-6 text-center text-[10px] text-text-muted">
          SellerOS · INTERNAL · v1.0 · ⚠️ 仅限内部使用
        </div>
      </div>
    </div>
  );
}
