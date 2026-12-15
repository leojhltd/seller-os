import { useCallback, useEffect, useState } from 'react';
import { Store, Plus, Pencil, Trash2, Plug, X, Loader2, CheckCircle2, AlertCircle, Globe } from 'lucide-react';
import { storesApi, type StoreItem } from '@/lib/api';
import { useStoresStore } from '@/store/stores';

const REGIONS: { value: string; label: string }[] = [
  { value: 'na', label: '北美 (na)' },
  { value: 'eu', label: '欧洲 (eu)' },
  { value: 'fe', label: '远东 (fe)' },
];

export default function Stores() {
  const [list, setList] = useState<StoreItem[]>([]);
  const [modal, setModal] = useState<StoreItem | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState<'ok' | 'err'>('ok');
  const [testing, setTesting] = useState<string>('');
  const [testResult, setTestResult] = useState<Record<string, { ok: boolean; text: string }>>({});
  const currentStoreId = useStoresStore((s) => s.currentStoreId);
  const reloadCtx = useStoresStore((s) => s.load);

  const reload = useCallback(() => {
    storesApi.list().then(setList).catch((e: any) => {
      setNotice(e.message || '加载店铺失败');
      setNoticeType('err');
    });
  }, []);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  function flash(text: string, type: 'ok' | 'err' = 'ok') {
    setNotice(text);
    setNoticeType(type);
  }

  async function handleTest(s: StoreItem) {
    setTesting(s.id);
    setTestResult((prev) => ({ ...prev, [s.id]: { ok: true, text: '测试中…' } }));
    try {
      const r = await storesApi.test(s.id);
      const names = r.marketplaces.map((m) => m.countryCode || m.id).filter(Boolean).join(' / ');
      setTestResult((prev) => ({ ...prev, [s.id]: { ok: true, text: `连接成功 · ${r.count} 个授权站点${names ? ` (${names})` : ''}` } }));
    } catch (e: any) {
      setTestResult((prev) => ({ ...prev, [s.id]: { ok: false, text: e.message || '连接失败' } }));
    } finally {
      setTesting('');
    }
  }

  async function handleDelete(s: StoreItem) {
    if (!window.confirm(`确认删除店铺「${s.name}」？该操作不可撤销。`)) return;
    try {
      await storesApi.remove(s.id);
      flash(`店铺「${s.name}」已删除`);
      reload();
      reloadCtx();
    } catch (e: any) {
      flash(e.message || '删除失败', 'err');
    }
  }

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">店铺管理</h2>
          <p className="text-xs text-text-muted mt-1">{list.length} 个店铺 · 每个店铺独立授权与数据</p>
        </div>
        <button className="btn-primary" onClick={() => setModal('new')}>
          <Plus size={16} strokeWidth={2} /> 新建店铺
        </button>
      </div>

      {notice && (
        <div className={`flex items-center gap-1.5 text-xs rounded px-3 py-2 border ${
          noticeType === 'ok' ? 'text-emerald bg-emerald/10 border-emerald/20' : 'text-rose bg-rose/10 border-rose/20'
        }`}>
          {noticeType === 'ok' ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />} {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {list.length === 0 && (
          <div className="card p-10 text-center text-xs text-text-muted lg:col-span-2">暂无店铺</div>
        )}
        {list.map((s) => {
          const result = testResult[s.id];
          return (
            <div key={s.id} className="card p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-9 h-9 rounded-md bg-amber/10 border border-amber/20 flex items-center justify-center shrink-0">
                    <Store size={16} className="text-amber" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-text-primary truncate">{s.name}</span>
                      {s.id === currentStoreId && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber/15 text-amber border border-amber/30">当前</span>
                      )}
                      {s.status === 'disabled' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-3 text-text-muted border border-border">已停用</span>
                      )}
                    </div>
                    <div className="text-[11px] text-text-muted mono mt-0.5 flex items-center gap-1">
                      <Globe size={10} /> {s.region.toUpperCase()} · {s.marketplaceId}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => setModal(s)} title="编辑" className="p-1.5 rounded hover:bg-bg-3 text-text-muted hover:text-amber">
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => handleDelete(s)}
                    disabled={s.id === 'st-default'}
                    title={s.id === 'st-default' ? '默认店铺不可删除' : '删除'}
                    className="p-1.5 rounded hover:bg-bg-3 text-text-muted hover:text-rose disabled:opacity-30 disabled:hover:text-text-muted"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-4 text-[11px]">
                <span className="text-text-muted">Seller ID</span>
                <span className="mono text-text-secondary truncate">{s.sellerId || '—'}</span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${s.hasCredentials ? 'bg-emerald' : 'bg-rose'}`} />
                    <span className={s.hasCredentials ? 'text-emerald' : 'text-rose'}>
                      {s.hasCredentials ? 'SP-API 已配置' : 'SP-API 未配置'}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${s.hasAdsCredentials ? 'bg-emerald' : 'bg-amber'}`} />
                    <span className={s.hasAdsCredentials ? 'text-emerald' : 'text-amber'}>
                      {s.hasAdsCredentials ? 'Ads API 已配置' : 'Ads API 未配置'}
                    </span>
                  </span>
                </div>
                <span className="text-text-muted">创建于 {s.createdAt.slice(0, 10)}</span>
              </div>
              {s.hasAdsCredentials && s.adsLastSyncedAt && (
                <div className="text-[10px] text-text-muted mono">上次同步：{new Date(s.adsLastSyncedAt).toLocaleString()}</div>
              )}

              <div className="flex items-center justify-between pt-1 border-t border-border/60">
                <button
                  onClick={() => handleTest(s)}
                  disabled={testing === s.id}
                  className="btn-ghost inline-flex items-center gap-1.5 text-xs disabled:opacity-60"
                >
                  {testing === s.id ? <Loader2 size={13} className="animate-spin" /> : <Plug size={13} />}
                  测试连接
                </button>
                {result && (
                  <span className={`text-[11px] truncate max-w-[60%] ${result.ok ? 'text-emerald' : 'text-rose'}`} title={result.text}>
                    {result.text}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {modal && (
        <StoreForm
          initial={modal === 'new' ? null : modal}
          onClose={() => setModal(null)}
          onSaved={(msg) => {
            setModal(null);
            flash(msg);
            reload();
            reloadCtx();
          }}
        />
      )}
    </div>
  );
}

function StoreForm({
  initial,
  onClose,
  onSaved,
}: {
  initial: StoreItem | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [region, setRegion] = useState(initial?.region ?? 'na');
  const [marketplaceId, setMarketplaceId] = useState(initial?.marketplaceId ?? 'ATVPDKIKX0DER');
  const [sellerId, setSellerId] = useState(initial?.sellerId ?? '');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [refreshToken, setRefreshToken] = useState('');
  const [status, setStatus] = useState(initial?.status ?? 'active');
  // Ads API 独立凭证（刷新 token scope 不同、有独立 advertiser_id）
  const [adsClientId, setAdsClientId] = useState('');
  const [adsClientSecret, setAdsClientSecret] = useState('');
  const [adsRefreshToken, setAdsRefreshToken] = useState('');
  const [advertiserId, setAdvertiserId] = useState(initial?.advertiserId ?? '');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!name.trim()) return setErr('店铺名称必填');
    setLoading(true);
    try {
      if (initial) {
        await storesApi.update(initial.id, {
          name: name.trim(), region, marketplaceId: marketplaceId.trim(), sellerId: sellerId.trim(),
          status, advertiserId: advertiserId.trim(),
          ...(clientId ? { clientId: clientId.trim() } : {}),
          ...(clientSecret ? { clientSecret: clientSecret.trim() } : {}),
          ...(refreshToken ? { refreshToken: refreshToken.trim() } : {}),
          ...(adsClientId ? { adsClientId: adsClientId.trim() } : {}),
          ...(adsClientSecret ? { adsClientSecret: adsClientSecret.trim() } : {}),
          ...(adsRefreshToken ? { adsRefreshToken: adsRefreshToken.trim() } : {}),
        });
        onSaved(`店铺「${name.trim()}」已更新`);
      } else {
        await storesApi.create({
          name: name.trim(), region, marketplaceId: marketplaceId.trim(), sellerId: sellerId.trim(),
          advertiserId: advertiserId.trim(),
          clientId: clientId.trim(), clientSecret: clientSecret.trim(), refreshToken: refreshToken.trim(),
          adsClientId: adsClientId.trim(), adsClientSecret: adsClientSecret.trim(), adsRefreshToken: adsRefreshToken.trim(),
        });
        onSaved(`店铺「${name.trim()}」已创建`);
      }
    } catch (e: any) {
      setErr(e.message || '保存失败');
    } finally {
      setLoading(false);
    }
  }

  const inputCls = 'w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} className="relative card p-6 w-full max-w-lg space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Store size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">{initial ? '编辑店铺' : '新建店铺'}</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1 col-span-2">
            <label className="text-[11px] text-text-muted">店铺名称</label>
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} placeholder="如：US 主账号 - 家居店" className={inputCls} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">区域</label>
            <select value={region} onChange={(e) => setRegion(e.target.value)} className={inputCls}>
              {REGIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">Marketplace ID</label>
            <input value={marketplaceId} onChange={(e) => setMarketplaceId(e.target.value)} required className={inputCls} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">Seller ID</label>
            <input value={sellerId} onChange={(e) => setSellerId(e.target.value)} placeholder="A1XXXXXXXXXXXX" className={inputCls} />
          </div>
          {initial && (
            <div className="space-y-1">
              <label className="text-[11px] text-text-muted">状态</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as 'active' | 'disabled')} className={inputCls}>
                <option value="active">启用</option>
                <option value="disabled">停用</option>
              </select>
            </div>
          )}
        </div>

        <div className="pt-1 border-t border-border">
          <div className="text-[11px] text-text-muted mb-2 mt-2">SP-API 授权（LWA）</div>
          <div className="space-y-2">
            <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder={initial ? 'Client ID（留空保持不变）' : 'Client ID'} className={inputCls} />
            <input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder={initial ? 'Client Secret（留空保持不变）' : 'Client Secret'} className={inputCls} />
            <input type="password" value={refreshToken} onChange={(e) => setRefreshToken(e.target.value)} placeholder={initial ? 'Refresh Token（留空保持不变）' : 'Refresh Token'} className={inputCls} />
          </div>
        </div>

        <div className="pt-1 border-t border-border">
          <div className="flex items-center justify-between mb-2 mt-2">
            <span className="text-[11px] text-text-muted font-medium">Amazon Ads API 授权</span>
            <span className="text-[10px] text-amber">独立的 refresh token · 前缀 Atzr</span>
          </div>
          <div className="space-y-2">
            <input value={advertiserId} onChange={(e) => setAdvertiserId(e.target.value)} placeholder="Advertiser ID（数字）" className={inputCls} />
            <input value={adsClientId} onChange={(e) => setAdsClientId(e.target.value)} placeholder={initial ? 'Ads Client ID（留空保持不变）' : 'Ads Client ID'} className={inputCls} />
            <input type="password" value={adsClientSecret} onChange={(e) => setAdsClientSecret(e.target.value)} placeholder={initial ? 'Ads Client Secret（留空保持不变）' : 'Ads Client Secret'} className={inputCls} />
            <input type="password" value={adsRefreshToken} onChange={(e) => setAdsRefreshToken(e.target.value)} placeholder={initial ? 'Ads Refresh Token（留空保持不变）' : 'Ads Refresh Token'} className={inputCls} />
          </div>
          <p className="text-[11px] text-text-muted mt-2">
            在 Seller Central → Advertising API 授权中心申请，勾选 Ads 相关 scope。一个卖家账号可以有多个 Advertiser ID。
          </p>
        </div>

        {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost">取消</button>
          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2 disabled:opacity-60">
            {loading && <Loader2 size={14} className="animate-spin" />}
            保存
          </button>
        </div>
      </form>
    </div>
  );
}
