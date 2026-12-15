import { useEffect, useState } from 'react';
import { Plug, RefreshCw, PackageSearch, Loader2, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';
import { spApi, type SpStatus } from '@/lib/api';

type Action = 'test' | 'inventory' | 'catalog';

export default function SpApi() {
  const [status, setStatus] = useState<SpStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Action | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [detail, setDetail] = useState<unknown>(null);

  async function loadStatus() {
    try {
      setStatus(await spApi.status());
    } catch (e: any) {
      setErr(e.message || '读取配置状态失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStatus();
  }, []);

  async function run(action: Action) {
    setBusy(action);
    setErr('');
    setMsg('');
    setDetail(null);
    try {
      if (action === 'test') {
        const r = await spApi.test();
        setMsg(`连接成功，已授权 ${r.count} 个站点`);
        setDetail(r);
      } else if (action === 'inventory') {
        const r = await spApi.syncInventory();
        setMsg(`库存同步完成：更新 ${r.updated} 个 SKU，未匹配 ${r.unmatched} 个`);
        setDetail(r);
      } else {
        const r = await spApi.syncCatalog(20);
        setMsg(`目录同步完成：更新 ${r.updated}/${r.requested} 个 ASIN`);
        setDetail(r);
      }
    } catch (e: any) {
      setErr(e.message || '操作失败');
    } finally {
      setBusy(null);
    }
  }

  const disabled = !status?.configured;

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div>
        <h2 className="text-xl font-semibold text-text-primary">SP-API 接入</h2>
        <p className="text-xs text-text-muted mt-1">Amazon Selling Partner API · 卖家授权与数据同步</p>
      </div>

      {loading && (
        <div className="card p-10 text-center text-xs text-text-muted">
          <Loader2 size={18} className="animate-spin inline" />
        </div>
      )}

      {!loading && status && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="card p-5 lg:col-span-2">
              <div className="flex items-center justify-between mb-4">
                <h3 className="section-title">连接状态</h3>
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded border ${
                    status.configured
                      ? 'text-emerald bg-emerald/10 border-emerald/30'
                      : 'text-amber bg-amber/10 border-amber/30'
                  }`}
                >
                  {status.configured ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                  {status.configured ? '已配置' : '未配置'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-[11px] text-text-muted uppercase tracking-wider">区域</div>
                  <div className="mono text-text-primary mt-1">{status.region}</div>
                </div>
                <div>
                  <div className="text-[11px] text-text-muted uppercase tracking-wider">站点 Marketplace</div>
                  <div className="mono text-text-primary mt-1">{status.marketplaceId}</div>
                </div>
                <div>
                  <div className="text-[11px] text-text-muted uppercase tracking-wider">Access Token</div>
                  <div className="mono text-text-primary mt-1">{status.tokenCached ? '已缓存' : '未获取'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-text-muted uppercase tracking-wider">凭证来源</div>
                  <div className="text-text-primary mt-1 text-xs">服务端环境变量（不下发前端）</div>
                </div>
              </div>
            </div>

            <div className="card p-5">
              <h3 className="section-title mb-3">授权自检</h3>
              <button
                onClick={() => run('test')}
                disabled={disabled || busy !== null}
                className="btn-primary w-full justify-center inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy === 'test' ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />}
                测试连接
              </button>
              <p className="text-[11px] text-text-muted mt-3 leading-relaxed">
                调用 sellers/v1/marketplaceParticipations 验证 LWA 授权与站点权限。
              </p>
            </div>
          </div>

          {!status.configured && (
            <div className="card p-5 border-amber/30">
              <div className="flex items-center gap-2 text-amber text-sm font-semibold mb-3">
                <ShieldCheck size={15} /> 待完成配置
              </div>
              {status.missing.length > 0 && (
                <div className="text-xs text-text-secondary mb-3">
                  缺少环境变量：
                  {status.missing.map((m) => (
                    <span key={m} className="mono text-rose bg-rose/10 border border-rose/20 rounded px-1.5 py-0.5 ml-1.5">
                      {m}
                    </span>
                  ))}
                </div>
              )}
              {status.invalidRegion && (
                <div className="text-xs text-rose mb-3">SP_API_REGION 不合法，可选 na / eu / fe</div>
              )}
              <pre className="text-[11px] leading-relaxed text-text-secondary bg-bg-3 border border-border rounded p-3 font-mono overflow-x-auto">{`# 项目根目录 .env（已加入 .gitignore）
SP_API_CLIENT_ID=amzn1.application-oa2-client.xxx
SP_API_CLIENT_SECRET=xxx
SP_API_REFRESH_TOKEN=Atzr|xxx
SP_API_REGION=na
SP_API_MARKETPLACE_ID=ATVPDKIKX0DER   # 美国站`}</pre>
              <p className="text-[11px] text-text-muted mt-3">
                保存后重启 <span className="mono text-text-secondary">npm run server</span> 使配置生效。
              </p>
            </div>
          )}

          {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}
          {msg && <div className="text-xs text-emerald bg-emerald/10 border border-emerald/20 rounded px-3 py-2">{msg}</div>}

          <div className="card p-5">
            <h3 className="section-title mb-4">数据同步</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                onClick={() => run('inventory')}
                disabled={disabled || busy !== null}
                className="flex items-center gap-3 p-4 rounded-md border border-border bg-bg-3/40 hover:border-amber/40 transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RefreshCw size={18} className={`text-amber ${busy === 'inventory' ? 'animate-spin' : ''}`} />
                <div>
                  <div className="text-sm text-text-primary">同步 FBA 库存</div>
                  <div className="text-[11px] text-text-muted mt-0.5">更新可售 / 预留 / 不可售数量</div>
                </div>
              </button>
              <button
                onClick={() => run('catalog')}
                disabled={disabled || busy !== null}
                className="flex items-center gap-3 p-4 rounded-md border border-border bg-bg-3/40 hover:border-amber/40 transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <PackageSearch size={18} className={`text-emerald ${busy === 'catalog' ? 'animate-pulse' : ''}`} />
                <div>
                  <div className="text-sm text-text-primary">同步商品目录</div>
                  <div className="text-[11px] text-text-muted mt-0.5">拉取最近 20 个 ASIN 的标题 / 品牌 / 主图</div>
                </div>
              </button>
            </div>
            {detail !== null && (
              <pre className="mt-4 text-[11px] leading-relaxed text-text-secondary bg-bg-3 border border-border rounded p-3 font-mono overflow-x-auto max-h-60">
                {JSON.stringify(detail, null, 2)}
              </pre>
            )}
          </div>
        </>
      )}
    </div>
  );
}
