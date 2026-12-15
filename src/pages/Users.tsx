import { useEffect, useState } from 'react';
import { UserPlus, KeyRound, ShieldCheck, ShieldOff, Loader2, Users as UsersIcon, X, Store } from 'lucide-react';
import { usersApi, storesApi, type AppUser, type StoreItem } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { ROLE_LABEL, ROLE_COLOR, type Role } from '@/lib/permissions';

const ROLES: Role[] = ['admin', 'supervisor', 'operator', 'finance'];

export default function Users() {
  const me = useAuthStore((s) => s.user);
  const [list, setList] = useState<AppUser[]>([]);
  const [allStores, setAllStores] = useState<StoreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  // 新建用户弹窗
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ username: '', name: '', role: 'operator' as Role, password: '', storeIds: [] as string[] });
  const [creating, setCreating] = useState(false);

  // 重置密码弹窗
  const [resetTarget, setResetTarget] = useState<AppUser | null>(null);
  const [resetPwd, setResetPwd] = useState('');
  const [resetting, setResetting] = useState(false);

  // 分配店铺弹窗
  const [storeTarget, setStoreTarget] = useState<AppUser | null>(null);
  const [storeSel, setStoreSel] = useState<string[]>([]);
  const [savingStores, setSavingStores] = useState(false);

  async function reload() {
    try {
      const [data, stores] = await Promise.all([usersApi.list(), storesApi.list().catch(() => [])]);
      setList(data);
      setAllStores(stores);
      setErr('');
    } catch (e: any) {
      setErr(e.message || '加载用户失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
  }, []);

  async function changeRole(u: AppUser, role: Role) {
    if (role === u.role) return;
    setBusyId(u.id);
    setErr('');
    setMsg('');
    try {
      await usersApi.update(u.id, { role });
      await reload();
      setMsg(`已将 ${u.name} 的角色调整为${ROLE_LABEL[role]}`);
    } catch (e: any) {
      setErr(e.message || '修改角色失败');
    } finally {
      setBusyId(null);
    }
  }

  async function toggleStatus(u: AppUser) {
    setBusyId(u.id);
    setErr('');
    setMsg('');
    try {
      const next = u.status === 'active' ? 'disabled' : 'active';
      await usersApi.update(u.id, { status: next });
      await reload();
      setMsg(`${u.name} 已${next === 'active' ? '启用' : '停用'}`);
    } catch (e: any) {
      setErr(e.message || '操作失败');
    } finally {
      setBusyId(null);
    }
  }

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (form.password.length < 6) {
      setErr('密码至少 6 位');
      return;
    }
    setCreating(true);
    try {
      await usersApi.create(form);
      setCreateOpen(false);
      setForm({ username: '', name: '', role: 'operator', password: '', storeIds: [] });
      await reload();
      setMsg('用户已创建');
    } catch (e: any) {
      setErr(e.message || '创建失败');
    } finally {
      setCreating(false);
    }
  }

  async function submitStores() {
    if (!storeTarget) return;
    if (!storeSel.length) {
      setErr('请至少选择一个店铺');
      return;
    }
    setSavingStores(true);
    setErr('');
    try {
      await usersApi.update(storeTarget.id, { storeIds: storeSel });
      setMsg(`已更新 ${storeTarget.name} 的店铺访问范围`);
      setStoreTarget(null);
      await reload();
    } catch (e: any) {
      setErr(e.message || '分配店铺失败');
    } finally {
      setSavingStores(false);
    }
  }

  async function submitReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setErr('');
    setMsg('');
    if (resetPwd.length < 6) {
      setErr('密码至少 6 位');
      return;
    }
    setResetting(true);
    try {
      await usersApi.resetPassword(resetTarget.id, resetPwd);
      setMsg(`已重置 ${resetTarget.name} 的密码，其旧会话已失效`);
      setResetTarget(null);
      setResetPwd('');
    } catch (e: any) {
      setErr(e.message || '重置失败');
    } finally {
      setResetting(false);
    }
  }

  const activeCount = list.filter((u) => u.status === 'active').length;

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">用户管理</h2>
          <p className="text-xs text-text-muted mt-1">团队账号与角色权限 · 仅管理员可操作</p>
        </div>
        <button
          onClick={() => {
            setCreateOpen(true);
            setForm((f) => ({ ...f, storeIds: allStores[0] ? [allStores[0].id] : [] }));
          }}
          className="btn-primary"
        >
          <UserPlus size={16} strokeWidth={2} /> 新建用户
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: '总用户数', value: list.length },
          { label: '启用中', value: activeCount, color: 'text-emerald' },
          { label: '已停用', value: list.length - activeCount, color: 'text-rose' },
          { label: '管理员', value: list.filter((u) => u.role === 'admin').length, color: 'text-amber' },
        ].map((m) => (
          <div key={m.label} className="card p-4">
            <div className="text-[11px] text-text-muted uppercase tracking-wider">{m.label}</div>
            <div className={`mono text-2xl font-semibold mt-1 ${m.color || 'text-text-primary'}`}>{m.value}</div>
          </div>
        ))}
      </div>

      {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}
      {msg && <div className="text-xs text-emerald bg-emerald/10 border border-emerald/20 rounded px-3 py-2">{msg}</div>}

      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="section-title">账号列表</h3>
          <span className="text-[11px] text-text-muted font-mono">{list.length} users</span>
        </div>
        <div className="table-scroll">
        <table className="w-full text-sm min-w-[860px]">
          <thead>
            <tr className="border-b border-border text-[11px] text-text-muted uppercase tracking-wider">
              <th className="px-3 py-2.5 text-left font-medium">用户</th>
              <th className="px-3 py-2.5 text-left font-medium">用户名</th>
              <th className="px-3 py-2.5 text-left font-medium">角色</th>
              <th className="px-3 py-2.5 text-left font-medium">店铺</th>
              <th className="px-3 py-2.5 text-left font-medium">状态</th>
              <th className="px-3 py-2.5 text-left font-medium">创建时间</th>
              <th className="px-3 py-2.5 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-xs text-text-muted">
                  <Loader2 size={16} className="animate-spin inline" />
                </td>
              </tr>
            )}
            {!loading && list.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-xs text-text-muted">暂无用户</td>
              </tr>
            )}
            {list.map((u) => {
              const isSelf = u.id === me?.id;
              return (
                <tr key={u.id} className="border-b border-border/60 hover:bg-bg-3/40">
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-bg-3 flex items-center justify-center text-[11px] font-bold text-amber">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <span className="text-text-primary">{u.name}</span>
                      {isSelf && <span className="text-[10px] text-text-muted border border-border rounded px-1">我</span>}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 mono text-xs text-text-secondary">{u.username}</td>
                  <td className="px-3 py-2.5">
                    {isSelf ? (
                      <span className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] ${ROLE_COLOR[u.role]}`}>
                        {ROLE_LABEL[u.role]}
                      </span>
                    ) : (
                      <select
                        value={u.role}
                        disabled={busyId === u.id}
                        onChange={(e) => changeRole(u, e.target.value as Role)}
                        className={`px-2 py-1 rounded border text-[11px] bg-bg-3 outline-none cursor-pointer ${ROLE_COLOR[u.role]}`}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r} className="bg-bg-1 text-text-primary">
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    {u.role === 'admin' ? (
                      <span className="text-[11px] text-amber">全部店铺</span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-text-secondary truncate max-w-[150px]" title={
                          u.storeIds.map((id) => allStores.find((s) => s.id === id)?.name || id).join('、')
                        }>
                          {u.storeIds.length
                            ? u.storeIds.map((id) => allStores.find((s) => s.id === id)?.name || id).join('、')
                            : '未分配'}
                        </span>
                        <button
                          onClick={() => {
                            setStoreTarget(u);
                            setStoreSel(u.storeIds);
                          }}
                          className="text-[11px] text-text-muted hover:text-amber inline-flex items-center gap-0.5"
                          title="分配店铺"
                        >
                          <Store size={11} /> 分配
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] ${
                        u.status === 'active' ? 'text-emerald' : 'text-rose'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${u.status === 'active' ? 'bg-emerald' : 'bg-rose'}`} />
                      {u.status === 'active' ? '启用' : '停用'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 mono text-xs text-text-muted">
                    {new Date(u.createdAt).toLocaleDateString('zh-CN')}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => {
                          setResetTarget(u);
                          setResetPwd('');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-text-muted hover:text-amber hover:bg-amber/10 transition-colors"
                      >
                        <KeyRound size={12} /> 重置密码
                      </button>
                      <button
                        disabled={isSelf || busyId === u.id}
                        onClick={() => toggleStatus(u)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                          u.status === 'active'
                            ? 'text-text-muted hover:text-rose hover:bg-rose/10'
                            : 'text-text-muted hover:text-emerald hover:bg-emerald/10'
                        }`}
                      >
                        {u.status === 'active' ? <ShieldOff size={12} /> : <ShieldCheck size={12} />}
                        {u.status === 'active' ? '停用' : '启用'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>

      {/* 新建用户 */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setCreateOpen(false)} />
          <form onSubmit={submitCreate} className="relative card p-6 w-full max-w-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UsersIcon size={16} className="text-amber" />
                <h3 className="text-sm font-semibold text-text-primary">新建用户</h3>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1 rounded hover:bg-bg-3 text-text-muted">
                <X size={15} />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-text-muted">用户名（登录名）</label>
              <input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                required
                placeholder="3-32 位字母/数字/下划线"
                className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-text-muted">姓名</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                placeholder="显示名称"
                className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-text-muted">角色</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-text-muted">可访问店铺</label>
              <div className="space-y-1.5 rounded-md bg-bg-3 border border-border p-2.5">
                {allStores.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.storeIds.includes(s.id)}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          storeIds: e.target.checked
                            ? [...f.storeIds, s.id]
                            : f.storeIds.filter((id) => id !== s.id),
                        }))
                      }
                      className="accent-amber"
                    />
                    <span className="truncate">{s.name}</span>
                    <span className="text-[10px] text-text-muted mono ml-auto">{s.marketplaceId}</span>
                  </label>
                ))}
                {allStores.length === 0 && <div className="text-[11px] text-text-muted">暂无店铺</div>}
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-text-muted">初始密码（至少 6 位）</label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
                autoComplete="new-password"
                className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setCreateOpen(false)} className="btn-ghost">取消</button>
              <button type="submit" disabled={creating} className="btn-primary inline-flex items-center gap-2 disabled:opacity-60">
                {creating && <Loader2 size={14} className="animate-spin" />} 创建
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 分配店铺 */}
      {storeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setStoreTarget(null)} />
          <div className="relative card p-6 w-full max-w-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Store size={16} className="text-amber" />
                <h3 className="text-sm font-semibold text-text-primary">分配店铺</h3>
              </div>
              <button onClick={() => setStoreTarget(null)} className="p-1 rounded hover:bg-bg-3 text-text-muted">
                <X size={15} />
              </button>
            </div>
            <p className="text-xs text-text-muted">
              为 <span className="text-text-primary">{storeTarget.name}</span>（{storeTarget.username}）设置可访问的店铺。
            </p>
            <div className="space-y-1.5 rounded-md bg-bg-3 border border-border p-2.5">
              {allStores.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={storeSel.includes(s.id)}
                    onChange={(e) =>
                      setStoreSel((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)))
                    }
                    className="accent-amber"
                  />
                  <span className="truncate">{s.name}</span>
                  <span className="text-[10px] text-text-muted mono ml-auto">{s.marketplaceId}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setStoreTarget(null)} className="btn-ghost">取消</button>
              <button
                onClick={submitStores}
                disabled={savingStores}
                className="btn-primary inline-flex items-center gap-2 disabled:opacity-60"
              >
                {savingStores && <Loader2 size={14} className="animate-spin" />} 保存
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 重置密码 */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setResetTarget(null)} />
          <form onSubmit={submitReset} className="relative card p-6 w-full max-w-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound size={16} className="text-amber" />
                <h3 className="text-sm font-semibold text-text-primary">重置密码</h3>
              </div>
              <button type="button" onClick={() => setResetTarget(null)} className="p-1 rounded hover:bg-bg-3 text-text-muted">
                <X size={15} />
              </button>
            </div>
            <p className="text-xs text-text-muted">
              为 <span className="text-text-primary">{resetTarget.name}</span>（{resetTarget.username}）设置新密码，其已有会话将全部失效。
            </p>
            <div className="space-y-1">
              <label className="text-[11px] text-text-muted">新密码（至少 6 位）</label>
              <input
                type="text"
                value={resetPwd}
                onChange={(e) => setResetPwd(e.target.value)}
                required
                autoFocus
                className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setResetTarget(null)} className="btn-ghost">取消</button>
              <button type="submit" disabled={resetting} className="btn-primary inline-flex items-center gap-2 disabled:opacity-60">
                {resetting && <Loader2 size={14} className="animate-spin" />} 确认重置
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
