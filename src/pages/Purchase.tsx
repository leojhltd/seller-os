import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Plus, Printer, RefreshCw, Zap, Package, Trash2, X, Loader2, CheckCircle2,
  ChevronDown, ChevronRight, Search, AlertCircle, Truck,
} from 'lucide-react';
import {
  purchaseApi, type PurchaseOrder, type PurchaseItemInput, type PurchaseResp,
  type PurchaseStatus, type PurchaseQuery,
} from '@/lib/api';
import { useAuthStore } from '@/store/auth';

const STATUS_META: Record<PurchaseStatus, { label: string; cls: string }> = {
  draft: { label: '待提交', cls: 'bg-bg-4/60 text-text-secondary border-border' },
  to_order: { label: '待下单', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
  to_receive: { label: '待收货', cls: 'bg-amber/15 text-amber border-amber/30' },
  completed: { label: '已完成', cls: 'bg-emerald/15 text-emerald border-emerald/30' },
  void: { label: '已作废', cls: 'bg-rose/10 text-rose border-rose/30' },
};

const PAYMENT_LABEL: Record<string, string> = { unpaid: '未付款', partial: '部分付款', paid: '已付款' };
const COUNTRY_LABEL: Record<string, string> = {
  DE: '德国', US: '美国', UK: '英国', JP: '日本', FR: '法国', IT: '意大利', ES: '西班牙', CA: '加拿大',
};

const TABS: { key: 'all' | PurchaseStatus; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'draft', label: '待提交' },
  { key: 'to_order', label: '待下单' },
  { key: 'to_receive', label: '待收货' },
  { key: 'completed', label: '已完成' },
  { key: 'void', label: '已作废' },
];

interface Filters {
  receiptStatus: string;
  paymentStatus: string;
  country: string;
  shop: string;
  supplier: string;
  warehouse: string;
  buyer: string;
  urgent: boolean;
  start: string;
  end: string;
  keyword: string;
  poNo: string;
}

const EMPTY_FILTERS: Filters = {
  receiptStatus: '', paymentStatus: '', country: '', shop: '',
  supplier: '', warehouse: '', buyer: '', urgent: false,
  start: '', end: '', keyword: '', poNo: '',
};

const inputCls =
  'px-2.5 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary placeholder:text-text-muted outline-none focus:border-amber/60';

export default function Purchase() {
  const can = useAuthStore((s) => s.can);
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = useState<'all' | PurchaseStatus>('all');
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [more, setMore] = useState(false);
  const [data, setData] = useState<PurchaseResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showAllItems, setShowAllItems] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [creating, setCreating] = useState(false);

  async function load(silent = false) {
    if (!silent) setLoading(true);
    try {
      const params: PurchaseQuery = {
        status: tab === 'all' ? undefined : tab,
        receiptStatus: filters.receiptStatus || undefined,
        paymentStatus: filters.paymentStatus || undefined,
        country: filters.country || undefined,
        shop: filters.shop || undefined,
        supplier: filters.supplier || undefined,
        warehouse: filters.warehouse || undefined,
        buyer: filters.buyer || undefined,
        urgent: filters.urgent ? '1' : undefined,
        start: filters.start || undefined,
        end: filters.end || undefined,
        keyword: filters.keyword.trim() || undefined,
        poNo: filters.poNo.trim() || undefined,
      };
      const res = await purchaseApi.list(params);
      setData(res);
      setSelected((prev) => prev.filter((id) => res.list.some((o) => o.id === id)));
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || '加载采购单失败' });
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  // tab / 筛选变化后统一防抖刷新
  useEffect(() => {
    const t = setTimeout(() => load(), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, filters]);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  const list = data?.list ?? [];
  const totals = data?.totals;
  const options = data?.options;
  const allSelected = list.length > 0 && list.every((o) => selected.includes(o.id));

  function patchFilters(patch: Partial<Filters>) {
    setFilters((f) => ({ ...f, ...patch }));
  }

  function toggleExpand(id: string) {
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelect(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function toggleSelectAll() {
    setSelected(allSelected ? [] : list.map((o) => o.id));
  }

  async function act(order: PurchaseOrder, payload: Parameters<typeof purchaseApi.update>[1], okText: string) {
    setBusyId(order.id);
    try {
      await purchaseApi.update(order.id, payload);
      setMsg({ ok: true, text: okText });
      await load(true);
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || '操作失败' });
    } finally {
      setBusyId(null);
    }
  }

  async function receive(order: PurchaseOrder) {
    setBusyId(order.id);
    try {
      await purchaseApi.receive(order.id);
      setMsg({ ok: true, text: `${order.id} 已确认收货，采购单完成` });
      await load(true);
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || '确认收货失败' });
    } finally {
      setBusyId(null);
    }
  }

  async function markUrgent() {
    if (selected.length === 0) return;
    try {
      await Promise.all(selected.map((id) => purchaseApi.update(id, { urgent: true })));
      setMsg({ ok: true, text: `已将 ${selected.length} 张采购单标记为加急` });
      await load(true);
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || '加急失败' });
    }
  }

  return (
    <div className="p-4 md:p-6 space-y-4 page-bg">
      {/* 状态 tab */}
      <div className="flex items-center gap-1 border-b border-border flex-wrap">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`relative px-4 py-2.5 text-sm transition-colors ${
              tab === t.key ? 'text-amber' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            {t.label}
            {tab === t.key && <span className="absolute left-3 right-3 -bottom-px h-0.5 rounded-full bg-amber" />}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2 pb-1.5">
          {can('purchase:write') && (
            <button onClick={() => setCreating(true)} className="btn-primary text-sm">
              <Plus size={15} strokeWidth={2.2} /> 创建采购单
            </button>
          )}
          <button
            onClick={markUrgent}
            disabled={selected.length === 0}
            className="btn-ghost disabled:opacity-40 disabled:cursor-not-allowed"
            title="加急选中的采购单"
          >
            <Zap size={14} /> 加急{selected.length > 0 ? ` (${selected.length})` : ''}
          </button>
          <button onClick={() => window.print()} className="btn-ghost" title="打印当前列表">
            <Printer size={14} /> 打印
          </button>
          <button onClick={() => load()} className="btn-ghost" title="刷新">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> 刷新
          </button>
        </div>
      </div>

      {/* 筛选条 */}
      <div className="card p-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filters.receiptStatus}
            onChange={(e) => patchFilters({ receiptStatus: e.target.value })}
            className={inputCls}
          >
            <option value="">收货状态</option>
            <option value="unreceived">未收货</option>
            <option value="partial">部分收货</option>
            <option value="received">全部收货</option>
          </select>
          <select
            value={filters.paymentStatus}
            onChange={(e) => patchFilters({ paymentStatus: e.target.value })}
            className={inputCls}
          >
            <option value="">付款状态</option>
            <option value="unpaid">未付款</option>
            <option value="partial">部分付款</option>
            <option value="paid">已付款</option>
          </select>
          <select
            value={filters.country}
            onChange={(e) => patchFilters({ country: e.target.value })}
            className={inputCls}
          >
            <option value="">国家(地区)</option>
            {(options?.countries ?? []).map((c) => (
              <option key={c} value={c}>{COUNTRY_LABEL[c] ? `${COUNTRY_LABEL[c]} (${c})` : c}</option>
            ))}
          </select>
          <select
            value={filters.shop}
            onChange={(e) => patchFilters({ shop: e.target.value })}
            className={inputCls}
          >
            <option value="">全部店铺</option>
            {(options?.shops ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select
            value={filters.supplier}
            onChange={(e) => patchFilters({ supplier: e.target.value })}
            className={inputCls}
          >
            <option value="">供应商</option>
            {(options?.suppliers ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select
            value={filters.warehouse}
            onChange={(e) => patchFilters({ warehouse: e.target.value })}
            className={inputCls}
          >
            <option value="">采购仓库</option>
            {(options?.warehouses ?? []).map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
          <select
            value={filters.buyer}
            onChange={(e) => patchFilters({ buyer: e.target.value })}
            className={inputCls}
          >
            <option value="">采购员</option>
            {(options?.buyers ?? []).map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-text-secondary px-2">
            <input
              type="checkbox"
              checked={filters.urgent}
              onChange={(e) => patchFilters({ urgent: e.target.checked })}
              className="accent-amber"
            />
            加急
          </label>
          <div className="flex items-center gap-1 text-xs text-text-muted">
            <input
              type="date"
              value={filters.start}
              onChange={(e) => patchFilters({ start: e.target.value })}
              className={inputCls}
            />
            <span>~</span>
            <input
              type="date"
              value={filters.end}
              onChange={(e) => patchFilters({ end: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              value={filters.keyword}
              onChange={(e) => patchFilters({ keyword: e.target.value })}
              placeholder="采购单号 / SKU / 品名 / 供应商 模糊搜索"
              className={`${inputCls} pl-7 w-72`}
            />
          </div>
          {more && (
            <input
              value={filters.poNo}
              onChange={(e) => patchFilters({ poNo: e.target.value })}
              placeholder="采购单号"
              className={`${inputCls} w-40`}
            />
          )}
          <button onClick={() => setMore((v) => !v)} className="btn-ghost text-xs">
            {more ? '收起筛选' : '更多筛选'}
          </button>
          <button onClick={() => setFilters(EMPTY_FILTERS)} className="btn-ghost text-xs">重置</button>
          <div className="ml-auto flex items-center gap-3 text-[11px] text-text-muted">
            <span className="inline-flex items-center gap-1"><Truck size={12} /> 在途 {totals ? totals.qty - totals.receivedQty : 0} 件</span>
            <span>共 {totals?.count ?? 0} 单</span>
          </div>
        </div>
      </div>

      {msg && (
        <div className={`flex items-center gap-1.5 text-xs rounded px-3 py-2 border ${
          msg.ok ? 'text-emerald bg-emerald/10 border-emerald/20' : 'text-rose bg-rose/10 border-rose/20'
        }`}>
          {msg.ok ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />} {msg.text}
        </div>
      )}

      {/* 采购单列表：按单汇总 + 展开明细 */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[1180px]">
            <thead>
              <tr className="border-b border-border text-[11px] text-text-muted uppercase tracking-wider bg-bg-1/40">
                <th className="px-2 py-2.5 w-8">
                  <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} className="accent-amber" />
                </th>
                <th className="px-2 py-2.5 text-left font-medium w-12">图片</th>
                <th className="px-2 py-2.5 text-left font-medium">业务标识</th>
                <th className="px-2 py-2.5 text-left font-medium">排名/SKU</th>
                <th className="px-2 py-2.5 text-left font-medium">品名/SKU</th>
                <th className="px-2 py-2.5 text-left font-medium">品名/SKU（单位）</th>
                <th className="px-2 py-2.5 text-left font-medium">店铺</th>
                <th className="px-2 py-2.5 text-left font-medium">MSKU/FNSKU</th>
                <th className="px-2 py-2.5 text-right font-medium">单价</th>
                <th className="px-2 py-2.5 text-right font-medium">起订价</th>
                <th className="px-2 py-2.5 text-right font-medium">交货价</th>
                <th className="px-2 py-2.5 text-right font-medium">供应商报价</th>
                <th className="px-2 py-2.5 text-right font-medium">参考价</th>
                <th className="px-2 py-2.5 text-right font-medium">采购数量</th>
                <th className="px-2 py-2.5 text-right font-medium">已收货</th>
              </tr>
            </thead>
            <tbody>
              {loading && list.length === 0 && (
                <tr>
                  <td colSpan={15} className="px-3 py-16 text-center text-xs text-text-muted">
                    <Loader2 size={16} className="animate-spin inline mr-2" /> 加载采购单…
                  </td>
                </tr>
              )}
              {!loading && list.length === 0 && (
                <tr>
                  <td colSpan={15} className="px-3 py-16 text-center">
                    <Package size={26} className="mx-auto text-text-dim mb-2" strokeWidth={1.5} />
                    <div className="text-xs text-text-muted">暂无采购单</div>
                  </td>
                </tr>
              )}

              {list.map((order) => {
                const meta = STATUS_META[order.status];
                const isCollapsed = collapsed.has(order.id);
                const limit = showAllItems[order.id] ? order.items.length : 5;
                const visible = order.items.slice(0, limit);
                const remain = order.items.length - visible.length;

                return (
                  <Fragment key={order.id}>
                    <tr className="border-b border-border bg-bg-3/30 hover:bg-bg-3/50 transition-colors">
                      <td className="px-2 py-2.5 align-top">
                        <input
                          type="checkbox"
                          checked={selected.includes(order.id)}
                          onChange={() => toggleSelect(order.id)}
                          className="accent-amber"
                        />
                      </td>
                      <td colSpan={14} className="px-2 py-2.5">
                        <div className="flex items-center gap-3 flex-wrap text-xs">
                          <button onClick={() => toggleExpand(order.id)} className="inline-flex items-center gap-1.5 hover:text-amber">
                            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                            <span className="mono text-amber font-semibold">{order.id}</span>
                          </button>
                          <span className={`chip-scene border ${meta.cls}`}>{meta.label}</span>
                          {order.urgent && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-rose">
                              <Zap size={11} /> 加急
                            </span>
                          )}
                          <span className="text-text-muted">供应商</span>
                          <span className="text-text-primary">{order.supplier}</span>
                          <span className="text-text-muted">仓库</span>
                          <span className="text-text-primary">{order.warehouse || '—'}</span>
                          <span className="text-text-muted">采购员</span>
                          <span className="text-text-primary">{order.buyer || '—'}</span>
                          <span className="text-text-muted">{PAYMENT_LABEL[order.paymentStatus]}</span>

                          <span className="ml-auto text-text-muted">
                            采购总额 <span className="mono text-text-primary font-semibold">￥{order.totalAmount.toFixed(2)}</span>
                          </span>
                          <span className="text-text-muted">
                            到货量{' '}
                            <span className={`mono ${order.receivedQty >= order.totalQty ? 'text-emerald' : 'text-amber'}`}>
                              {order.receivedQty} / {order.totalQty}
                            </span>
                          </span>

                          {can('purchase:write') && (
                            <span className="flex items-center gap-1.5">
                              {busyId === order.id && <Loader2 size={12} className="animate-spin text-amber" />}
                              {order.status === 'draft' && (
                                <>
                                  <button
                                    onClick={() => act(order, { status: 'to_order' }, `${order.id} 已提交，进入待下单`)}
                                    disabled={busyId === order.id}
                                    className="px-2 py-1 rounded bg-amber/15 text-amber hover:bg-amber/25 transition-colors"
                                  >
                                    提交
                                  </button>
                                  <button
                                    onClick={() => act(order, { status: 'void' }, `${order.id} 已作废`)}
                                    disabled={busyId === order.id}
                                    className="px-2 py-1 rounded bg-rose/10 text-rose hover:bg-rose/20 transition-colors"
                                  >
                                    作废
                                  </button>
                                </>
                              )}
                              {order.status === 'to_order' && (
                                <>
                                  <button
                                    onClick={() => act(order, { status: 'to_receive' }, `${order.id} 已下单，进入待收货`)}
                                    disabled={busyId === order.id}
                                    className="px-2 py-1 rounded bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 transition-colors"
                                  >
                                    下单
                                  </button>
                                  <button
                                    onClick={() => act(order, { urgent: !order.urgent }, order.urgent ? '已取消加急' : '已标记加急')}
                                    disabled={busyId === order.id}
                                    className="px-2 py-1 rounded bg-bg-4 text-text-secondary hover:text-text-primary transition-colors"
                                  >
                                    {order.urgent ? '取消加急' : '加急'}
                                  </button>
                                  <button
                                    onClick={() => act(order, { status: 'void' }, `${order.id} 已作废`)}
                                    disabled={busyId === order.id}
                                    className="px-2 py-1 rounded bg-rose/10 text-rose hover:bg-rose/20 transition-colors"
                                  >
                                    作废
                                  </button>
                                </>
                              )}
                              {order.status === 'to_receive' && (
                                <>
                                  <button
                                    onClick={() => receive(order)}
                                    disabled={busyId === order.id}
                                    className="px-2 py-1 rounded bg-emerald/15 text-emerald hover:bg-emerald/25 transition-colors"
                                  >
                                    确认收货
                                  </button>
                                  <button
                                    onClick={() => act(order, { status: 'void' }, `${order.id} 已作废`)}
                                    disabled={busyId === order.id}
                                    className="px-2 py-1 rounded bg-rose/10 text-rose hover:bg-rose/20 transition-colors"
                                  >
                                    作废
                                  </button>
                                </>
                              )}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>

                    {!isCollapsed && visible.map((item) => (
                      <tr key={item.id} className="border-b border-border/40 hover:bg-bg-3/25">
                        <td className="px-2 py-2" />
                        <td className="px-2 py-2">
                          <div className="w-9 h-9 rounded bg-bg-3 border border-border flex items-center justify-center">
                            <Package size={15} className="text-text-dim" strokeWidth={1.6} />
                          </div>
                        </td>
                        <td className="px-2 py-2 text-text-dim">—</td>
                        <td className="px-2 py-2 mono text-[11px] text-text-muted">—</td>
                        <td className="px-2 py-2 max-w-[240px]">
                          <div className="text-text-primary text-xs truncate" title={item.title}>{item.title}</div>
                          <div className="mono text-[10px] text-text-muted">{item.sku}</div>
                        </td>
                        <td className="px-2 py-2 text-[11px] text-text-muted">
                          {item.unit ? `— (${item.unit})` : '—'}
                        </td>
                        <td className="px-2 py-2">
                          <div className="text-xs text-text-primary">{item.shop || '—'}</div>
                          <div className="text-[10px] text-text-muted">
                            {COUNTRY_LABEL[order.country] || order.country}
                          </div>
                        </td>
                        <td className="px-2 py-2 mono text-[11px] text-text-muted">
                          {item.msku || item.fnsku || '—'}
                        </td>
                        <td className="px-2 py-2 text-right mono text-xs">￥{item.unitPrice.toFixed(2)}</td>
                        <td className="px-2 py-2 text-right mono text-xs text-text-muted">￥{item.moqPrice.toFixed(2)}</td>
                        <td className={`px-2 py-2 text-right mono text-xs ${item.deliveryPrice < item.unitPrice ? 'text-emerald' : ''}`}>
                          ￥{item.deliveryPrice.toFixed(2)}
                        </td>
                        <td className="px-2 py-2 text-right mono text-xs text-emerald">￥{item.supplierQuote.toFixed(2)}</td>
                        <td className="px-2 py-2 text-right mono text-xs text-text-muted">￥{item.referencePrice.toFixed(2)}</td>
                        <td className="px-2 py-2 text-right mono text-xs text-text-primary">{item.quantity}</td>
                        <td className={`px-2 py-2 text-right mono text-xs ${item.receivedQty >= item.quantity ? 'text-emerald' : 'text-amber'}`}>
                          {item.receivedQty}
                        </td>
                      </tr>
                    ))}

                    {!isCollapsed && remain > 0 && (
                      <tr className="border-b border-border/40">
                        <td colSpan={15} className="py-1.5 text-center">
                          <button
                            onClick={() => setShowAllItems((s) => ({ ...s, [order.id]: true }))}
                            className="text-[11px] text-sky-400 hover:text-sky-300"
                          >
                            展开剩余 {remain} 个商品 <ChevronDown size={11} className="inline" />
                          </button>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}

              {list.length > 0 && (
                <tr className="bg-bg-3/60 border-t border-border">
                  <td className="px-2 py-2.5" />
                  <td colSpan={12} className="px-2 py-2.5 text-xs text-text-secondary">
                    总计 <span className="mono text-text-primary font-semibold">{totals?.count ?? 0}</span> 单 · 采购数量{' '}
                    <span className="mono text-text-primary">{totals?.qty ?? 0}</span> 件 · 已收货{' '}
                    <span className="mono text-emerald">{totals?.receivedQty ?? 0}</span> 件
                  </td>
                  <td className="px-2 py-2.5 text-right mono text-sm font-semibold text-amber">
                    ￥{(totals?.amount ?? 0).toFixed(2)}
                  </td>
                  <td className="px-2 py-2.5" />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {creating && (
        <CreatePurchaseModal
          suppliers={options?.suppliers ?? []}
          warehouses={options?.warehouses ?? []}
          shops={options?.shops ?? []}
          defaultBuyer={user?.name ?? ''}
          onClose={() => setCreating(false)}
          onCreated={(text) => {
            setCreating(false);
            setMsg({ ok: true, text });
            load(true);
          }}
        />
      )}
    </div>
  );
}

// ============ 创建采购单弹窗 ============
interface DraftItem {
  sku: string;
  title: string;
  shop: string;
  msku: string;
  unitPrice: string;
  quantity: string;
}

const emptyItem = (): DraftItem => ({ sku: '', title: '', shop: '', msku: '', unitPrice: '1.00', quantity: '1' });

function CreatePurchaseModal({
  suppliers, warehouses, shops, defaultBuyer, onClose, onCreated,
}: {
  suppliers: string[];
  warehouses: string[];
  shops: string[];
  defaultBuyer: string;
  onClose: () => void;
  onCreated: (text: string) => void;
}) {
  const [supplier, setSupplier] = useState('');
  const [warehouse, setWarehouse] = useState(warehouses[0] ?? '');
  const [buyer, setBuyer] = useState(defaultBuyer);
  const [country, setCountry] = useState('DE');
  const [expectedAt, setExpectedAt] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [note, setNote] = useState('');
  const [items, setItems] = useState<DraftItem[]>([emptyItem()]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const total = useMemo(
    () => items.reduce((s, it) => s + (Number(it.unitPrice) || 0) * (Number(it.quantity) || 0), 0),
    [items],
  );

  function patchItem(idx: number, patch: Partial<DraftItem>) {
    setItems((list) => list.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!supplier.trim()) return setErr('请填写供应商');
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.sku.trim()) return setErr(`第 ${i + 1} 行缺少 SKU`);
      if (!it.title.trim()) return setErr(`第 ${i + 1} 行缺少品名`);
      const qty = Number(it.quantity);
      if (!Number.isInteger(qty) || qty < 1) return setErr(`第 ${i + 1} 行数量必须为大于 0 的整数`);
      if (!Number.isFinite(Number(it.unitPrice)) || Number(it.unitPrice) < 0) return setErr(`第 ${i + 1} 行单价不合法`);
    }

    const payloadItems: PurchaseItemInput[] = items.map((it) => ({
      sku: it.sku.trim(),
      title: it.title.trim(),
      shop: it.shop.trim(),
      msku: it.msku.trim(),
      unitPrice: Number(it.unitPrice),
      quantity: Number(it.quantity),
    }));

    setLoading(true);
    try {
      const order = await purchaseApi.create({
        supplier: supplier.trim(),
        warehouse: warehouse.trim(),
        buyer: buyer.trim(),
        country,
        urgent,
        note: note.trim(),
        expectedAt: expectedAt || undefined,
        items: payloadItems,
      });
      onCreated(`采购单 ${order.id} 已创建（${order.totalQty} 件 · ￥${order.totalAmount.toFixed(2)}）`);
    } catch (e: any) {
      setErr(e.message || '创建失败');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} className="relative card p-6 w-full max-w-3xl max-h-[90vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Plus size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">创建采购单</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="space-y-1 col-span-2">
            <label className="text-[11px] text-text-muted">供应商 *</label>
            <input
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              list="po-suppliers"
              placeholder="选择或输入供应商"
              className="input"
            />
            <datalist id="po-suppliers">
              {suppliers.map((s) => <option key={s} value={s} />)}
            </datalist>
          </div>
          <div className="space-y-1 col-span-2">
            <label className="text-[11px] text-text-muted">采购仓库</label>
            <input
              value={warehouse}
              onChange={(e) => setWarehouse(e.target.value)}
              list="po-warehouses"
              className="input"
            />
            <datalist id="po-warehouses">
              {warehouses.map((w) => <option key={w} value={w} />)}
            </datalist>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">采购员</label>
            <input value={buyer} onChange={(e) => setBuyer(e.target.value)} className="input" />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">国家(地区)</label>
            <select value={country} onChange={(e) => setCountry(e.target.value)} className="input">
              {Object.entries(COUNTRY_LABEL).map(([code, label]) => (
                <option key={code} value={code}>{label} ({code})</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">预计到货</label>
            <input type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} className="input" />
          </div>
          <label className="flex items-end gap-1.5 pb-2 text-xs text-text-secondary">
            <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="accent-amber" />
            加急
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-text-muted uppercase tracking-wider">采购商品</span>
            <button
              type="button"
              onClick={() => setItems((list) => [...list, emptyItem()])}
              className="btn-ghost text-xs"
            >
              <Plus size={13} /> 添加商品
            </button>
          </div>

          <div className="border border-border rounded-lg overflow-x-auto">
            <div className="grid grid-cols-[1fr_1.4fr_0.9fr_0.8fr_0.7fr_auto] gap-2 px-3 py-2 bg-bg-3/60 text-[10px] text-text-muted uppercase tracking-wider min-w-[560px]">
              <span>SKU</span>
              <span>品名</span>
              <span>店铺</span>
              <span>单价</span>
              <span>数量</span>
              <span />
            </div>
            {items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_1.4fr_0.9fr_0.8fr_0.7fr_auto] gap-2 px-3 py-2 border-t border-border/60 items-center min-w-[560px]">
                <input
                  value={it.sku}
                  onChange={(e) => patchItem(idx, { sku: e.target.value })}
                  placeholder="JMT5K-..."
                  className="input py-1.5 text-xs"
                />
                <input
                  value={it.title}
                  onChange={(e) => patchItem(idx, { title: e.target.value })}
                  placeholder="商品品名"
                  className="input py-1.5 text-xs"
                />
                <input
                  value={it.shop}
                  onChange={(e) => patchItem(idx, { shop: e.target.value })}
                  list="po-shops"
                  placeholder="店铺"
                  className="input py-1.5 text-xs"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={it.unitPrice}
                  onChange={(e) => patchItem(idx, { unitPrice: e.target.value })}
                  className="input py-1.5 text-xs text-right"
                />
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={it.quantity}
                  onChange={(e) => patchItem(idx, { quantity: e.target.value })}
                  className="input py-1.5 text-xs text-right"
                />
                <button
                  type="button"
                  onClick={() => setItems((list) => (list.length > 1 ? list.filter((_, i) => i !== idx) : list))}
                  disabled={items.length === 1}
                  className="p-1.5 rounded text-text-muted hover:text-rose hover:bg-rose/10 disabled:opacity-30"
                  title="删除该行"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <datalist id="po-shops">
              {shops.map((s) => <option key={s} value={s} />)}
            </datalist>
          </div>
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>{items.length} 个商品 · 合计 {items.reduce((s, it) => s + (Number(it.quantity) || 0), 0)} 件</span>
            <span>
              预估总额 <span className="mono text-amber font-semibold">￥{total.toFixed(2)}</span>
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">备注（可选）</label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="如：交期 / 付款方式 / 特殊要求"
            className="input"
          />
        </div>

        {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost">取消</button>
          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2 disabled:opacity-60">
            {loading && <Loader2 size={14} className="animate-spin" />}
            创建采购单
          </button>
        </div>
      </form>
    </div>
  );
}
