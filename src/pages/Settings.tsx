import { useEffect, useState } from 'react';
import {
  CheckCircle2, AlertTriangle, Loader2, RefreshCw, Save, Trash2,
  Plug, Database, Clock, Shield, Zap, Lock, Eye, EyeOff,
} from 'lucide-react';
import { sellerspriteApi, type SellerspriteStatus } from '@/lib/api';

export default function Settings() {
  const [status, setStatus] = useState<SellerspriteStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<'sync' | 'cache' | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [lastSyncResult, setLastSyncResult] = useState<SellerspriteStatus['lastSyncResult']>(null);

  async function loadStatus() {
    try {
      const s = await sellerspriteApi.status();
      setStatus(s);
      // 自动填充上次同步结果详情
      setLastSyncResult(s.lastSyncResult ?? null);
    } catch (e: any) {
      setErr(e.message || '读取状态失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadStatus(); }, []);

  async function handleSave() {
    setSaving(true); setErr(''); setMsg('');
    try {
      const r = await sellerspriteApi.saveKey(key);
      setMsg(`密钥已保存 · ${r.keyMasked}`);
      setKey(''); setShowKey(false);
      await loadStatus();
    } catch (e: any) {
      setErr(e.message || '保存失败');
    } finally { setSaving(false); }
  }

  async function handleClearKey() {
    if (!confirm('确认清除卖家精灵密钥？清除后 SellerOS 将使用本地 seed 数据')) return;
    setSaving(true); setErr(''); setMsg('');
    try {
      await sellerspriteApi.clearKey();
      setMsg('密钥已清除');
      setKey(''); setShowKey(false);
      await loadStatus();
    } catch (e: any) {
      setErr(e.message || '清除失败');
    } finally { setSaving(false); }
  }

  async function handleSync() {
    setBusy('sync'); setErr(''); setMsg(''); setLastSyncResult(null);
    try {
      const r = await sellerspriteApi.sync();
      setLastSyncResult(r);
      if (!r.enabled) {
        setMsg('未配置密钥，已跳过');
      } else {
        const parts: string[] = [];
        if (r.products) parts.push(`商品 ${r.products.updated}/${r.products.tried}`);
        if (r.competitors) parts.push(`竞品 ${r.competitors.updated}/${r.competitors.tried}`);
        if (r.keywords) parts.push(`关键词 ${r.keywords.updated}/${r.keywords.tried}`);
        if (r.kpiEstimates) parts.push(`KPI ${r.kpiEstimates.updated}/${r.kpiEstimates.tried}`);
        setMsg(`同步完成 · ${r.durationMs}ms · ${parts.join(' · ') || '无数据变更'}`);
        if (r.errors?.length) setErr(r.errors.join('；'));
      }
      await loadStatus();
    } catch (e: any) {
      setErr(e.message || '同步失败');
    } finally { setBusy(null); }
  }

  async function handleClearCache() {
    setBusy('cache'); setErr(''); setMsg('');
    try {
      const r = await sellerspriteApi.clearCache();
      setMsg(`已清理 ${r.cleared} 条缓存`);
      await loadStatus();
    } catch (e: any) {
      setErr(e.message || '清缓存失败');
    } finally { setBusy(null); }
  }

  const disabled = !status?.enabled;

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div>
        <h2 className="text-xl font-semibold text-text-primary">系统设置</h2>
        <p className="text-xs text-text-muted mt-1">卖家精灵接入 · 密钥管理 · 数据同步</p>
      </div>

      {loading && (
        <div className="card p-10 text-center text-xs text-text-muted">
          <Loader2 size={18} className="animate-spin inline" />
        </div>
      )}

      {!loading && status && (
        <>
          {/* 顶部状态卡 */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="card p-5 lg:col-span-2">
              <div className="flex items-center justify-between mb-4">
                <h3 className="section-title">连接状态</h3>
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded border ${
                    status.enabled
                      ? 'text-emerald bg-emerald/10 border-emerald/30'
                      : 'text-amber bg-amber/10 border-amber/30'
                  }`}
                >
                  {status.enabled ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                  {status.enabled ? '已启用' : '未配置'}
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div>
                  <div className="text-[11px] text-text-muted uppercase tracking-wider">网关</div>
                  <div className="mono text-text-primary mt-1 text-xs truncate">{status.baseUrl}</div>
                </div>
                <div>
                  <div className="text-[11px] text-text-muted uppercase tracking-wider">密钥来源</div>
                  <div className="text-text-primary mt-1 text-xs">{status.source === 'db+env' ? 'DB + 环境变量' : status.source === 'env+db' ? '环境变量 + DB' : '仅 DB'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-text-muted uppercase tracking-wider">密钥长度</div>
                  <div className="mono text-text-primary mt-1 text-xs">{status.keyLength} chars</div>
                </div>
                <div>
                  <div className="text-[11px] text-text-muted uppercase tracking-wider">加密方式</div>
                  <div className="text-text-primary mt-1 text-xs">AES-256-GCM</div>
                </div>
              </div>
              {status.keyMasked && (
                <div className="mt-4 pt-4 border-t border-border">
                  <div className="text-[11px] text-text-muted uppercase tracking-wider mb-1">已保存密钥（脱敏）</div>
                  <div className="mono text-amber text-sm">{status.keyMasked}</div>
                </div>
              )}
            </div>

            <div className="card p-5">
              <h3 className="section-title mb-3">缓存状态</h3>
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-text-muted text-xs">总缓存条数</span>
                  <span className="mono text-text-primary">{status.cache.total}</span>
                </div>
                {Object.entries(status.cache.byProvider).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between">
                    <span className="text-text-muted text-xs">{k}</span>
                    <span className="mono text-text-primary">{v}</span>
                  </div>
                ))}
                {status.lastSyncAt && (
                  <div className="pt-2 mt-2 border-t border-border">
                    <div className="text-[11px] text-text-muted">上次同步</div>
                    <div className="mono text-text-primary text-xs mt-0.5">{new Date(status.lastSyncAt).toLocaleString()}</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 密钥保存表单 */}
          <div className="card p-5">
            <h3 className="section-title mb-3 flex items-center gap-2">
              <Lock size={14} className="text-amber" /> 密钥配置
            </h3>
            <p className="text-[11px] text-text-muted mb-4 leading-relaxed">
              在卖家精灵后台（<span className="mono text-text-secondary">mcp.sellersprite.com/v2/mcp</span>）获取 secret-key，粘贴到下方。
              密钥使用 AES-256-GCM 加密存储于数据库 <span className="mono text-text-secondary">app_settings</span> 表，进程热加载，**无需重启**。
            </p>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="粘贴你的 secret-key（如 8957c4cd9rdc4a0eaa3c257e68bu767p）"
                  className="w-full pl-3 pr-10 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary placeholder:text-text-muted/60 focus:border-amber/60 outline-none font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-text-muted hover:text-text-primary"
                  title={showKey ? '隐藏' : '显示'}
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              <button
                onClick={handleSave}
                disabled={!key.trim() || saving}
                className="btn-primary inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                保存
              </button>
              {status.hasKey && (
                <button
                  onClick={handleClearKey}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-rose/30 text-rose hover:bg-rose/10 text-sm disabled:opacity-50"
                >
                  <Trash2 size={14} />
                  清除
                </button>
              )}
            </div>
          </div>

          {/* 操作按钮 */}
          <div className="card p-5">
            <h3 className="section-title mb-4">数据同步</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                onClick={handleSync}
                disabled={disabled || busy !== null}
                className="flex items-center gap-3 p-4 rounded-md border border-border bg-bg-3/40 hover:border-amber/40 transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RefreshCw size={18} className={`text-amber ${busy === 'sync' ? 'animate-spin' : ''}`} />
                <div>
                  <div className="text-sm text-text-primary">立即同步数据</div>
                  <div className="text-[11px] text-text-muted mt-0.5">竞品 / 关键词 / 商品 / KPI 估算，写入本地 SQLite</div>
                </div>
              </button>
              <button
                onClick={handleClearCache}
                disabled={busy !== null || status.cache.total === 0}
                className="flex items-center gap-3 p-4 rounded-md border border-border bg-bg-3/40 hover:border-amber/40 transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Database size={18} className={`text-sky ${busy === 'cache' ? 'animate-pulse' : ''}`} />
                <div>
                  <div className="text-sm text-text-primary">清理缓存</div>
                  <div className="text-[11px] text-text-muted mt-0.5">强制下次同步时重新调用卖家精灵 API</div>
                </div>
              </button>
            </div>

            {/* 同步结果详情 */}
            {lastSyncResult && (
              <div className="mt-4 p-3 rounded bg-bg-3 border border-border text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 text-text-muted mb-1">
                  <Clock size={11} /> 上次同步结果（{lastSyncResult.durationMs}ms）
                </div>
                {lastSyncResult.products && <div className="mono text-text-secondary">商品: {lastSyncResult.products.updated}/{lastSyncResult.products.tried}</div>}
                {lastSyncResult.competitors && <div className="mono text-text-secondary">竞品: {lastSyncResult.competitors.updated}/{lastSyncResult.competitors.tried}</div>}
                {lastSyncResult.keywords && <div className="mono text-text-secondary">关键词: {lastSyncResult.keywords.updated}/{lastSyncResult.keywords.tried}</div>}
                {lastSyncResult.kpiEstimates && <div className="mono text-text-secondary">KPI估算: {lastSyncResult.kpiEstimates.updated}/{lastSyncResult.kpiEstimates.tried}</div>}
                {lastSyncResult.errors.length > 0 && (
                  <div className="text-rose mt-1">{lastSyncResult.errors.join('；')}</div>
                )}
              </div>
            )}
          </div>

          {/* 提示条 */}
          {!status.hasKey && (
            <div className="card p-4 border-amber/30 bg-amber/5">
              <div className="flex items-start gap-2 text-xs">
                <AlertTriangle size={14} className="text-amber shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <div className="text-amber font-semibold mb-1">未配置密钥</div>
                  SellerOS 当前使用本地 seed 演示数据。保存密钥后，<strong>商品 / 竞品 / 关键词 / Dashboard KPI</strong> 将自动从卖家精灵拉取真实数据。
                  <div className="mt-2 text-text-muted">
                    卖家精灵套餐：<span className="text-text-secondary">MCP Pro 年付 ¥3,533 / 8,000 次/月</span>（含缓存层后够用）
                  </div>
                </div>
              </div>
            </div>
          )}

          {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}
          {msg && <div className="text-xs text-emerald bg-emerald/10 border border-emerald/20 rounded px-3 py-2">{msg}</div>}
        </>
      )}
    </div>
  );
}
