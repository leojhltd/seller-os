import { useEffect, useState } from 'react';
import { Search, RotateCcw, Loader2, Package, TrendingUp, DollarSign, AlertTriangle } from 'lucide-react';
import {
  analyticsApi,
  type ProductSalesParams,
  type ProductSalesResult,
} from '@/lib/api';
import DateRangePicker from '@/components/DateRangePicker';

const EMPTY_FILTERS: ProductSalesParams = {
  owner: '',
  status: '',
  createdFrom: '',
  createdTo: '',
  firstFrom: '',
  firstTo: '',
  scope: 'sales',
  salesValue: '',
  storeScope: 'store',
};

const STATUS_LABEL: Record<string, string> = {
  active: '在售',
  suppressed: '已抑制',
  inactive: '已下架',
  disabled: '已停售',
  draft: '草稿',
};

const STATUS_STYLE: Record<string, string> = {
  active: 'bg-emerald/10 text-emerald border-emerald/20',
  suppressed: 'bg-amber/10 text-amber border-amber/20',
  inactive: 'bg-bg-3 text-text-muted border-border',
  disabled: 'bg-bg-3 text-text-muted border-border',
  draft: 'bg-skill-listing/10 text-skill-listing border-skill-listing/20',
};

const SCOPE_OPTIONS = [
  { value: 'sales', label: '所选时间内有销量' },
  { value: 'zero', label: '所选时间内无销量' },
  { value: 'gt', label: '销量大于' },
  { value: 'lt', label: '销量小于' },
  { value: 'all', label: '全部商品' },
];

function fmtDate(v: string) {
  return v ? v.slice(0, 10) : '—';
}

export default function Analytics() {
  const [filters, setFilters] = useState<ProductSalesParams>(EMPTY_FILTERS);
  const [data, setData] = useState<ProductSalesResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  function load(f: ProductSalesParams) {
    setLoading(true);
    setErr('');
    analyticsApi
      .productSales(f)
      .then(setData)
      .catch((e: any) => setErr(e.message || '加载失败'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load(EMPTY_FILTERS);
  }, []);

  function set<K extends keyof ProductSalesParams>(key: K, value: ProductSalesParams[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  function reset() {
    setFilters(EMPTY_FILTERS);
    load(EMPTY_FILTERS);
  }

  // 数据范围切换：当前店铺 / 全站（全部可访问店铺汇总）
  function switchScope(v: string) {
    const next = { ...filters, storeScope: v };
    setFilters(next);
    load(next);
  }

  const items = data?.items ?? [];
  const summary = data?.summary ?? { products: 0, units: 0, revenue: 0 };
  const owners = data?.owners ?? [];
  const statuses = data?.statuses ?? [];
  const showStore = filters.storeScope === 'all';

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">数据分析</h2>
          <p className="text-xs text-text-muted mt-1">商品销量筛查 · 按负责人 / 状态 / 创建时间 / 首单时间筛选</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center rounded-md border border-border overflow-hidden">
            {[
              { v: 'store', label: '当前店铺' },
              { v: 'all', label: '全站' },
            ].map((o) => (
              <button
                key={o.v}
                type="button"
                onClick={() => switchScope(o.v)}
                className={`px-3 py-1.5 text-[11px] transition-colors ${
                  filters.storeScope === o.v
                    ? 'bg-amber text-bg font-medium'
                    : 'text-text-secondary hover:bg-bg-3'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-text-muted font-mono">销量口径：近 30 天</span>
        </div>
      </div>

      {/* 筛选区：仅保留截图红框内的 5 个筛选项 */}
      <section className="card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[11px] text-text-muted">
            Listing负责人
            <select
              value={filters.owner}
              onChange={(e) => set('owner', e.target.value)}
              className="min-w-[150px] px-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
            >
              <option value="">全部负责人</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-text-muted">
            商品状态
            <select
              value={filters.status}
              onChange={(e) => set('status', e.target.value)}
              className="min-w-[120px] px-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
            >
              <option value="">全部状态</option>
              {statuses.map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s] || s}</option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1 text-[11px] text-text-muted">
            创建时间
            <DateRangePicker
              value={{ from: filters.createdFrom || '', to: filters.createdTo || '' }}
              onChange={(r) => setFilters((prev) => ({ ...prev, createdFrom: r.from, createdTo: r.to }))}
            />
          </div>

          <div className="flex flex-col gap-1 text-[11px] text-text-muted">
            首单时间
            <DateRangePicker
              align="right"
              value={{ from: filters.firstFrom || '', to: filters.firstTo || '' }}
              onChange={(r) => setFilters((prev) => ({ ...prev, firstFrom: r.from, firstTo: r.to }))}
            />
          </div>

          <div className="flex flex-col gap-1 text-[11px] text-text-muted">
            统计范围
            <div className="flex items-center gap-1.5">
              <select
                value={filters.scope}
                onChange={(e) => {
                  const v = e.target.value;
                  setFilters((prev) => ({
                    ...prev,
                    scope: v,
                    salesValue: (v === 'gt' || v === 'lt') && !prev.salesValue ? '10' : prev.salesValue,
                  }));
                }}
                className="min-w-[160px] px-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
              >
                {SCOPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              {(filters.scope === 'gt' || filters.scope === 'lt') && (
                <>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={filters.salesValue ?? ''}
                    onChange={(e) => set('salesValue', e.target.value)}
                    placeholder="数量"
                    className="w-16 px-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
                  />
                  <span className="text-[11px] text-text-muted shrink-0">件</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button onClick={reset} className="btn-ghost border border-border text-xs">
              <RotateCcw size={14} /> 重置
            </button>
            <button onClick={() => load(filters)} disabled={loading} className="btn-primary text-xs disabled:opacity-50">
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              查询
            </button>
          </div>
        </div>
      </section>

      {/* 汇总 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <SummaryCard icon={<Package size={16} />} label="商品数" value={summary.products.toLocaleString()} />
        <SummaryCard icon={<TrendingUp size={16} />} label="近 30 天销量" value={summary.units.toLocaleString()} />
        <SummaryCard icon={<DollarSign size={16} />} label="近 30 天销售额" value={`$${summary.revenue.toLocaleString()}`} />
      </div>

      {err && (
        <div className="flex items-center gap-1.5 text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">
          <AlertTriangle size={13} /> {err}
        </div>
      )}

      {/* 结果 */}
      <section className="card overflow-hidden">
        <div className="table-scroll">
          <table className={`w-full text-sm ${showStore ? 'min-w-[1120px]' : 'min-w-[1000px]'}`}>
            <thead className="bg-bg-1">
              <tr className="border-b border-border text-[11px] text-text-muted uppercase tracking-wider">
                <th className="px-4 py-2.5 text-left font-medium">商品</th>
                {showStore && <th className="px-4 py-2.5 text-left font-medium">店铺</th>}
                <th className="px-4 py-2.5 text-left font-medium">Listing负责人</th>
                <th className="px-4 py-2.5 text-center font-medium">商品状态</th>
                <th className="px-4 py-2.5 text-left font-medium">创建时间</th>
                <th className="px-4 py-2.5 text-left font-medium">首单时间</th>
                <th className="px-4 py-2.5 text-right font-medium">近30天销量</th>
                <th className="px-4 py-2.5 text-right font-medium">销售额</th>
                <th className="px-4 py-2.5 text-right font-medium">可售库存</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={showStore ? 9 : 8} className="px-4 py-12 text-center text-xs text-text-muted">
                    <Loader2 size={16} className="animate-spin inline mr-2" /> 正在加载商品销量…
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={showStore ? 9 : 8} className="px-4 py-12 text-center text-xs text-text-muted">
                    当前筛选条件下没有商品，试试放宽条件或切换统计范围
                  </td>
                </tr>
              )}
              {!loading && items.map((it) => (
                <tr key={`${it.storeId}-${it.asin}-${it.sku}`} className="border-b border-border/60 hover:bg-bg-3/40">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      {it.image ? (
                        <img
                          src={it.image}
                          alt=""
                          loading="lazy"
                          className="w-10 h-10 rounded-md object-cover bg-bg-3 border border-border shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-md bg-bg-3 border border-border shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-text-primary font-medium line-clamp-1 max-w-[320px]">{it.title}</div>
                        <div className="text-[11px] text-text-muted mono mt-0.5">{it.asin} · {it.sku}</div>
                      </div>
                    </div>
                  </td>
                  {showStore && <td className="px-4 py-2.5 text-xs text-text-secondary">{it.storeName}</td>}
                  <td className="px-4 py-2.5 text-text-secondary text-xs">{it.ownerName || '未分配'}</td>
                  <td className="px-4 py-2.5 text-center">
                    <span className={`text-[10px] px-2 py-0.5 rounded border ${STATUS_STYLE[it.status] || 'bg-bg-3 text-text-muted border-border'}`}>
                      {STATUS_LABEL[it.status] || it.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 mono text-xs text-text-secondary">{fmtDate(it.createdAt)}</td>
                  <td className="px-4 py-2.5 mono text-xs text-text-secondary">{fmtDate(it.firstOrderAt)}</td>
                  <td className="px-4 py-2.5 text-right mono text-text-primary">{it.sales30.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right mono text-text-primary">${it.revenue30.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right mono text-text-secondary">{it.available.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function SummaryCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="card p-4 flex items-center gap-3">
      <div className="w-9 h-9 rounded-md bg-amber/10 border border-amber/20 flex items-center justify-center text-amber">
        {icon}
      </div>
      <div>
        <div className="text-[11px] text-text-muted">{label}</div>
        <div className="mono text-lg font-semibold text-text-primary">{value}</div>
      </div>
    </div>
  );
}
