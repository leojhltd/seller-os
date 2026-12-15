import { useEffect, useState } from 'react';
import { X, KeyRound, ShieldCheck, ShieldOff, UserPlus, Loader2 } from 'lucide-react';
import { authApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth';

// 自助修改密码弹窗
export default function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOldPassword('');
    setNewPassword('');
    setConfirm('');
    setErr('');
    setMsg('');
  }, [open]);

  if (!open) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (newPassword.length < 6) {
      setErr('新密码至少 6 位');
      return;
    }
    if (newPassword !== confirm) {
      setErr('两次输入的新密码不一致');
      return;
    }
    setLoading(true);
    try {
      // 改密后服务端会吊销旧的 refresh token，这里换上新 token 对保持当前会话
      const res = await authApi.changePassword(oldPassword, newPassword);
      useAuthStore.getState().setTokens(res.token, res.refreshToken);
      setMsg('密码已更新，其它设备已被强制下线');
      setOldPassword('');
      setNewPassword('');
      setConfirm('');
    } catch (e: any) {
      setErr(e.message || '修改失败');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} className="relative card p-6 w-full max-w-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">修改密码</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">当前密码</label>
          <input
            type="password"
            value={oldPassword}
            onChange={(e) => setOldPassword(e.target.value)}
            required
            autoComplete="current-password"
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">新密码（至少 6 位）</label>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            autoComplete="new-password"
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">确认新密码</label>
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            autoComplete="new-password"
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
          />
        </div>

        {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}
        {msg && <div className="text-xs text-emerald bg-emerald/10 border border-emerald/20 rounded px-3 py-2">{msg}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost">取消</button>
          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2 disabled:opacity-60">
            {loading && <Loader2 size={14} className="animate-spin" />}
            确认修改
          </button>
        </div>
      </form>
    </div>
  );
}
