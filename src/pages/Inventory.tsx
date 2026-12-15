import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, AlertCircle, TrendingDown, Plus, ArrowRight, X, Loader2, CheckCircle2, Truck, Search } from 'lucide-react';
import { inventoryApi, type InventoryResp, type InventoryRow } from '@/lib/api';
import { useAuthStore } from '@/store/auth';

export default function Inventory() {
  const can = useAuthStore((s) => s.can);
  const navigate = useNavigate();
  const [data, setData] = useState<InventoryResp | null>(null);
  const [creating, setCreating] = useState<{ sku?: string; quantity?: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [q, setQ] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'out' | 'low' | 'over'>('all');

  useEffect(() => {
    inventoryApi.all().then(setData).catch(() => setData(null));
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const list = data?.list ?? [];
  const s = data?.summary;
  const totalFulfillable = s?.totalFulfillable ?? list.reduce((a: number, b: any) => a + b.afnFulfillable, 0);
  const totalReserved = s?.totalReserved ?? list.reduce((a: number, b: any) => a + b.afnReserved, 0);
  const totalUnsellable = s?.totalUnsellable ?? list.reduce((a: number, b: any) => a + b.afnUnsellable, 0);
  const totalAge90 = s?.totalAge90 ?? list.reduce((a: number, b: any) => a + b.age90plus, 0);
  const totalInbound = s?.totalInbound ?? list.reduce((a: number, b: any) => a + (b.inbound ?? 0), 0);
  const outOfStock = s?.outOfStock ?? list.filter((i: any) => i.afnFulfillable === 0).length;
  const overstocked = s?.overstocked ?? list.filter((i: any) => i.daysOfSupply > 90).length;
  const lowStock = list.filter((i) => i.afnFulfillable > 0 && i.daysOfSupply <= 15).length;

  const filtered = list.filter((i) => {
    const kw = q.trim().toLowerCase();
    if (kw && !i.sku.toLowerCase().includes(kw) && !i.title.toLowerCase().includes(kw)) return false;
    if (stockFilter === 'out') return i.afnFulfillable === 0;
    if (stockFilter === 'low') return i.afnFulfillable > 0 && i.daysOfSupply <= 15;
    if (stockFilter === 'over') return i.daysOfSupply > 90;
    return true;
  });

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">库存物流</h2>
          <p className="text-xs text-text-muted mt-1">FBA 实时数据 · US 站点</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => navigate('/purchase')} className="btn-ghost">
            <Truck size={16} strokeWidth={1.8} /> 采购管理
          </button>
          {can('inventory:write') && (
            <button onClick={() => setCreating({})} disabled={list.length === 0} className="btn-primary disabled:opacity-50">
              <Plus size={16} strokeWidth={2} /> 创建货件
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-1.5 text-xs text-emerald bg-emerald/10 border border-emerald/20 rounded px-3 py-2">
          <CheckCircle2 size={13} /> {notice}
        </div>
      )}

      {outOfStock > 0 && (
        <div className="flex items-center gap-2 text-xs rounded px-3 py-2 border border-rose/30 bg-rose/10 text-rose">
          <AlertCircle size={14} />
          有 <span className="mono font-semibold">{outOfStock}</span> 个 SKU 可售库存为 0，系统已联动关闭对应广告与关键词竞价；
          建议尽快补货。
          <button onClick={() => navigate('/purchase')} className="ml-auto underline underline-offset-2 hover:text-rose/80">
            去创建采购单
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          { icon: Package, label: '可售库存', value: totalFulfillable.toLocaleString(), hint: '件' },
          { icon: Package, label: '预留', value: totalReserved.toLocaleString(), hint: '件' },
          { icon: AlertCircle, label: '不可售', value: totalUnsellable.toLocaleString(), hint: '件', color: 'text-amber' },
          { icon: Truck, label: '采购在途', value: totalInbound.toLocaleString(), hint: '件', color: 'text-emerald' },
          { icon: AlertCircle, label: '缺货 SKU', value: String(outOfStock), hint: '个', color: 'text-rose' },
          { icon: TrendingDown, label: '库龄 > 90 天', value: totalAge90.toLocaleString(), hint: '件', color: 'text-amber' },
        ].map((m) => {
          const Icon = m.icon;
          return (
            <div key={m.label} className="card p-4 card-hover">
              <div className="flex items-center gap-2 mb-2">
                <Icon size={13} className="text-text-muted" />
                <span className="text-[11px] text-text-muted uppercase tracking-wider">{m.label}</span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className={`mono text-2xl font-semibold ${m.color || 'text-text-primary'}`}>{m.value}</span>
                <span className="text-xs text-text-muted">{m.hint}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card p-5 fade-in-up">
          <h3 className="section-title mb-4">FBA 库存结构</h3>
          <div className="space-y-3">
            {[
              { label: '可售', value: totalFulfillable, color: '#10B981' },
              { label: '预留', value: totalReserved, color: '#F59E0B' },
              { label: '不可售', value: totalUnsellable, color: '#EF4444' },
            ].map((row) => {
              const total = totalFulfillable + totalReserved + totalUnsellable;
              const pct = total > 0 ? (row.value / total) * 100 : 0;
              return (
                <div key={row.label}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-text-secondary">{row.label}</span>
                    <span className="mono text-text-primary">{row.value.toLocaleString()} · {pct.toFixed(1)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-bg-3 overflow-hidden">
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: row.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card p-5 fade-in-up lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="section-title">补货建议（智能）</h3>
            <span className="text-[11px] text-text-muted font-mono">基于 30 天销量 + 备货周期 25 天</span>
          </div>
          <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
            {list.length === 0 && (
              <div className="py-8 text-center text-xs text-text-muted">暂无补货建议</div>
            )}
            {list.map((i: any) => {
              const urgent = i.daysOfSupply === 0;
              const over = i.daysOfSupply > 90;
              return (
                <div
                  key={i.sku}
                  className={`flex items-center gap-3 p-2.5 rounded-md border transition-colors ${
                    urgent ? 'bg-rose/5 border-rose/20' : over ? 'bg-amber/5 border-amber/20' : 'bg-bg-3/40 border-border hover:border-border-light'
                  }`}
                >
                  <div className="w-20 shrink-0">
                    <div className="text-[10px] text-text-muted font-mono uppercase">{i.warehouse}</div>
                    <div className={`mono text-base font-semibold ${urgent ? 'text-rose' : over ? 'text-amber' : 'text-text-primary'}`}>
                      {i.daysOfSupply}d
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-text-primary truncate">{i.title}</div>
                    <div className="text-[11px] text-text-muted mono">{i.sku} · 月销 {i.last30dSales}</div>
                  </div>
                  <div className="w-24 text-right shrink-0">
                    <div className="text-[10px] text-text-muted">建议补货</div>
                    <div className="mono text-sm font-semibold text-amber">+{i.restockSuggestion}</div>
                  </div>
                  {can('inventory:write') && (
                    <button
                      onClick={() => setCreating({ sku: i.sku, quantity: Math.max(1, i.restockSuggestion) })}
                      title="创建补货货件"
                      className="p-1.5 rounded hover:bg-bg-4 text-text-muted hover:text-amber transition-colors"
                    >
                      <ArrowRight size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <h3 className="section-title">库存明细</h3>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="搜索 SKU / 标题"
                className="input pl-7 py-1.5 text-xs w-52"
              />
            </div>
            <div className="flex items-center gap-0.5">
              {([
                ['all', `全部 ${list.length}`],
                ['out', `缺货 ${outOfStock}`],
                ['low', `低库存 ${lowStock}`],
                ['over', `滞销 ${overstocked}`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setStockFilter(key)}
                  className={`btn-tab text-xs ${stockFilter === key ? 'btn-tab-active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="table-scroll">
        <table className="w-full text-sm min-w-[840px]">
          <thead>
            <tr className="border-b border-border text-[11px] text-text-muted uppercase tracking-wider">
              <th className="px-3 py-2.5 text-left font-medium">SKU</th>
              <th className="px-3 py-2.5 text-left font-medium">标题</th>
              <th className="px-3 py-2.5 text-left font-medium">仓</th>
              <th className="px-3 py-2.5 text-right font-medium">可售</th>
              <th className="px-3 py-2.5 text-right font-medium">预留</th>
              <th className="px-3 py-2.5 text-right font-medium">采购在途</th>
              <th className="px-3 py-2.5 text-right font-medium">90天+</th>
              <th className="px-3 py-2.5 text-right font-medium">周转</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-xs text-text-muted">暂无库存数据</td>
              </tr>
            )}
            {filtered.map((i: any) => (
              <tr key={i.sku} className="border-b border-border/60 hover:bg-bg-3/40">
                <td className="px-3 py-2.5 mono text-text-secondary text-xs">{i.sku}</td>
                <td className="px-3 py-2.5 text-text-primary">{i.title}</td>
                <td className="px-3 py-2.5 mono text-text-muted">{i.warehouse}</td>
                <td className={`px-3 py-2.5 text-right mono ${i.afnFulfillable === 0 ? 'text-rose font-semibold' : ''}`}>
                  {i.afnFulfillable}
                </td>
                <td className="px-3 py-2.5 text-right mono">{i.afnReserved}</td>
                <td className={`px-3 py-2.5 text-right mono ${i.inbound > 0 ? 'text-emerald' : 'text-text-muted'}`}>
                  {i.inbound > 0 ? i.inbound : '—'}
                </td>
                <td className={`px-3 py-2.5 text-right mono ${i.age90plus > 0 ? 'text-amber' : 'text-text-muted'}`}>
                  {i.age90plus || '—'}
                </td>
                <td className={`px-3 py-2.5 text-right mono font-semibold ${
                  i.daysOfSupply === 0 ? 'text-rose' : i.daysOfSupply > 90 ? 'text-amber' : 'text-emerald'
                }`}>
                  {i.daysOfSupply}d
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {creating && (
        <CreateShipmentModal
          items={list}
          initialSku={creating.sku}
          initialQuantity={creating.quantity}
          onClose={() => setCreating(null)}
          onCreated={(msg) => {
            setCreating(null);
            setNotice(msg);
          }}
        />
      )}
    </div>
  );
}

// ============ 创建货件 ============
function CreateShipmentModal({
  items,
  initialSku,
  initialQuantity,
  onClose,
  onCreated,
}: {
  items: InventoryRow[];
  initialSku?: string;
  initialQuantity?: number;
  onClose: () => void;
  onCreated: (msg: string) => void;
}) {
  const firstSku = initialSku || items[0]?.sku || '';
  const [sku, setSku] = useState(firstSku);
  const [quantity, setQuantity] = useState(
    String(initialQuantity ?? Math.max(1, items.find((i) => i.sku === firstSku)?.restockSuggestion ?? 100)),
  );
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const current = items.find((i) => i.sku === sku);

  function changeSku(next: string) {
    setSku(next);
    const item = items.find((i) => i.sku === next);
    setQuantity(String(Math.max(1, item?.restockSuggestion ?? 1)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) {
      setErr('补货数量必须为 1-100000 的整数');
      return;
    }
    setLoading(true);
    try {
      const res = await inventoryApi.createShipment({ sku, quantity: qty, note: note.trim() || undefined });
      onCreated(`货件 ${res.id} 已创建（草稿 · ${res.sku} · ${res.quantity} 件）`);
    } catch (e: any) {
      setErr(e.message || '创建失败');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} className="relative card p-6 w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Plus size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">创建补货货件</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">SKU</label>
          <select
            value={sku}
            onChange={(e) => changeSku(e.target.value)}
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
          >
            {items.map((i) => (
              <option key={i.sku} value={i.sku}>{i.sku} · {i.title}</option>
            ))}
          </select>
          {current && (
            <div className="text-[11px] text-text-muted pt-0.5">
              仓库 {current.warehouse} · 周转 {current.daysOfSupply}d · 月销 {current.last30dSales} · 系统建议 +{current.restockSuggestion}
            </div>
          )}
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">补货数量</label>
          <input
            type="number"
            min="1"
            step="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">备注（可选）</label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="如：季度补货 / 紧急空运"
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
          />
        </div>

        <div className="text-[11px] text-text-muted bg-bg-3/60 border border-border rounded px-3 py-2">
          创建后为草稿状态，需在亚马逊后台确认发货；同步 SP-API 后可按实际入仓更新。
        </div>

        {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost">取消</button>
          <button type="submit" disabled={loading || !sku} className="btn-primary inline-flex items-center gap-2 disabled:opacity-60">
            {loading && <Loader2 size={14} className="animate-spin" />}
            创建货件
          </button>
        </div>
      </form>
    </div>
  );
}
