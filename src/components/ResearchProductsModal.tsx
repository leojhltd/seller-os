import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search, X, Loader2, CheckCircle2, ChevronLeft, ChevronRight, Sparkles, AlertTriangle,
} from 'lucide-react';
import { productsApi, type SpriteResearchItem, type SpriteResearchResult } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { useStoresStore } from '@/store/stores';

const MARKETPLACES = ['US', 'UK', 'DE', 'FR', 'IT', 'ES', 'CA', 'JP', 'MX', 'AU'];
const PAGE_SIZES = [20, 50];

// 图片加载失败时的占位图
const IMG_FALLBACK =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"><rect width="88" height="88" fill="#22262e"/><circle cx="33" cy="34" r="6" fill="#4b5563"/><path d="M20 62l14-16 9 11 7-8 12 13z" fill="#4b5563"/></svg>',
  );

function handleImgError(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (img.src !== IMG_FALLBACK) img.src = IMG_FALLBACK;
}

export default function ResearchProductsModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (msg: string) => void;
}) {
  const can = useAuthStore((s) => s.can);
  const stores = useStoresStore((s) => s.stores);
  const currentStoreId = useStoresStore((s) => s.currentStoreId);
  const storeRegion = (stores.find((s) => s.id === currentStoreId)?.region || 'US').toUpperCase();

  const [marketplace, setMarketplace] = useState(MARKETPLACES.includes(storeRegion) ? storeRegion : 'US');
  const [keyword, setKeyword] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [size, setSize] = useState(20);
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SpriteResearchResult | null>(null);
  const [selected, setSelected] = useState<Record<string, SpriteResearchItem>>({});
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [importing, setImporting] = useState(false);

  async function search(pageNo: number) {
    setLoading(true);
    setErr('');
    setNotice('');
    try {
      const r = await productsApi.research({
        marketplace,
        keyword: keyword.trim() || undefined,
        minPrice: minPrice || undefined,
        maxPrice: maxPrice || undefined,
        minRating: minRating || undefined,
        page: pageNo,
        size,
      });
      setResult(r);
      setPage(r.page);
      setSelected({});
    } catch (e: any) {
      setErr(e.message || '选品搜索失败');
    } finally {
      setLoading(false);
    }
  }

  // 打开即按默认条件拉一页热门商品
  useEffect(() => {
    search(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = result?.items ?? [];
  const importable = items.filter((it) => !it.exists);
  const selectedList = Object.values(selected);

  function toggle(item: SpriteResearchItem) {
    if (item.exists) return;
    setSelected((prev) => {
      const next = { ...prev };
      if (next[item.asin]) delete next[item.asin];
      else next[item.asin] = item;
      return next;
    });
  }

  function toggleAll() {
    const allSelected = importable.length > 0 && importable.every((it) => selected[it.asin]);
    if (allSelected) {
      setSelected({});
      return;
    }
    const next: Record<string, SpriteResearchItem> = {};
    importable.forEach((it) => { next[it.asin] = it; });
    setSelected(next);
  }

  async function submitImport() {
    if (selectedList.length === 0) return;
    setImporting(true);
    setErr('');
    try {
      const r = await productsApi.importResearch(selectedList);
      const asins = new Set(selectedList.map((it) => it.asin));
      setResult((prev) =>
        prev
          ? { ...prev, items: prev.items.map((it) => (asins.has(it.asin) ? { ...it, exists: true } : it)) }
          : prev
      );
      setSelected({});
      const msg = `已加入商品库：新增 ${r.created}，更新 ${r.updated}${r.failed.length ? `，失败 ${r.failed.length}` : ''}`;
      setNotice(msg);
      onImported(msg);
    } catch (e: any) {
      setErr(e.message || '加入商品库失败');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative card w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* 标题 */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">卖家精灵选品</h3>
            <span className="text-[10px] text-text-muted font-mono hidden sm:inline">PRODUCT RESEARCH · 缓存 7 天</span>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        {/* 筛选 */}
        <div className="px-4 sm:px-6 py-3 border-b border-border flex flex-wrap items-end gap-2 shrink-0">
          <label className="flex flex-col gap-1 text-[10px] text-text-muted">
            站点
            <select
              value={marketplace}
              onChange={(e) => setMarketplace(e.target.value)}
              className="px-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
            >
              {MARKETPLACES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-text-muted flex-1 min-w-[180px]">
            关键词
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') search(1); }}
                placeholder="如 yoga mat / dog bed"
                className="w-full pl-8 pr-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
              />
            </div>
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-text-muted">
            价格区间（$）
            <div className="flex items-center gap-1">
              <input
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                inputMode="decimal"
                placeholder="最低"
                className="w-16 px-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
              />
              <span className="text-text-muted">-</span>
              <input
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                inputMode="decimal"
                placeholder="最高"
                className="w-16 px-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
              />
            </div>
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-text-muted">
            最低评分
            <select
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              className="px-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
            >
              <option value="">不限</option>
              <option value="3">≥ 3.0</option>
              <option value="4">≥ 4.0</option>
              <option value="4.5">≥ 4.5</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-text-muted">
            每页
            <select
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
              className="px-2 py-1.5 rounded-md bg-bg-3 border border-border text-xs text-text-primary outline-none focus:border-amber/60"
            >
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} 条</option>)}
            </select>
          </label>
          <button
            onClick={() => search(1)}
            disabled={loading}
            className="btn-primary text-xs disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            搜索
          </button>
        </div>

        {/* 提示 */}
        {(err || notice || (result && !result.enabled) || result?.message) && (
          <div className="px-4 sm:px-6 py-2 shrink-0">
            {err && (
              <div className="flex items-center gap-1.5 text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">
                <AlertTriangle size={13} /> {err}
              </div>
            )}
            {notice && !err && (
              <div className="flex items-center gap-1.5 text-xs text-emerald bg-emerald/10 border border-emerald/20 rounded px-3 py-2">
                <CheckCircle2 size={13} /> {notice}
              </div>
            )}
            {result && !result.enabled && !err && (
              <div className="flex items-center gap-2 flex-wrap text-xs text-amber bg-amber/10 border border-amber/20 rounded px-3 py-2">
                <AlertTriangle size={13} />
                卖家精灵尚未配置 API 密钥，暂时无法选品。请管理员先在
                <Link to="/settings/sellersprite" onClick={onClose} className="underline hover:text-text-primary">
                  「卖家精灵」设置页
                </Link>
                保存密钥并启用。
              </div>
            )}
            {result?.enabled && result.message && !err && (
              <div className="flex items-center gap-1.5 text-xs text-amber bg-amber/10 border border-amber/20 rounded px-3 py-2">
                <AlertTriangle size={13} /> {result.message}
              </div>
            )}
          </div>
        )}

        {/* 结果 */}
        <div className="flex-1 overflow-y-auto">
          <div className="table-scroll">
            <table className="w-full text-sm min-w-[880px]">
              <thead className="sticky top-0 z-10 bg-bg-1">
                <tr className="border-b border-border text-[11px] text-text-muted uppercase tracking-wider">
                  <th className="px-3 py-2.5 text-left">
                    <input
                      type="checkbox"
                      aria-label="全选可导入"
                      checked={importable.length > 0 && importable.every((it) => selected[it.asin])}
                      onChange={toggleAll}
                      className="accent-amber align-middle"
                    />
                  </th>
                  <th className="px-3 py-2.5 text-left font-medium">商品</th>
                  <th className="px-3 py-2.5 text-left font-mono font-medium">ASIN</th>
                  <th className="px-3 py-2.5 text-right font-medium">价格</th>
                  <th className="px-3 py-2.5 text-right font-medium">BSR</th>
                  <th className="px-3 py-2.5 text-right font-medium">评分</th>
                  <th className="px-3 py-2.5 text-right font-medium">月销量</th>
                  <th className="px-3 py-2.5 text-left font-medium">类目</th>
                  <th className="px-3 py-2.5 text-center font-medium">状态</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-xs text-text-muted">
                      <Loader2 size={16} className="animate-spin inline mr-2" /> 正在拉取卖家精灵选品数据…
                    </td>
                  </tr>
                )}
                {!loading && items.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-xs text-text-muted">
                      {result && !result.enabled ? '配置密钥后即可搜索选品' : '暂无结果，换个关键词或放宽筛选条件试试'}
                    </td>
                  </tr>
                )}
                {!loading && items.map((it) => (
                  <tr
                    key={it.asin}
                    onClick={() => toggle(it)}
                    className={`border-b border-border/60 transition-colors ${
                      it.exists ? 'opacity-60' : selected[it.asin] ? 'bg-amber/5' : 'hover:bg-bg-3/40 cursor-pointer'
                    }`}
                  >
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`选择 ${it.asin}`}
                        checked={!!selected[it.asin]}
                        disabled={it.exists}
                        onChange={() => toggle(it)}
                        onClick={(e) => e.stopPropagation()}
                        className="accent-amber align-middle"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-3">
                        <img
                          src={it.image || IMG_FALLBACK}
                          alt=""
                          loading="lazy"
                          onError={handleImgError}
                          className="w-10 h-10 rounded-md object-cover bg-bg-3 border border-border shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-text-primary font-medium line-clamp-1 max-w-[300px]">{it.title}</div>
                          <div className="text-[11px] text-text-muted mt-0.5">{it.brand || '—'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 mono text-text-secondary">{it.asin}</td>
                    <td className="px-3 py-2.5 text-right mono text-text-primary">${it.price.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right mono text-text-secondary">{it.bsr ? it.bsr.toLocaleString() : '—'}</td>
                    <td className="px-3 py-2.5 text-right mono text-text-secondary">
                      {it.rating ? `${it.rating.toFixed(1)} (${it.reviews.toLocaleString()})` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right mono text-text-secondary">{it.monthlySales ? it.monthlySales.toLocaleString() : '—'}</td>
                    <td className="px-3 py-2.5 text-text-muted text-xs max-w-[180px] truncate" title={it.category}>
                      {it.category || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {it.exists ? (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-bg-3 text-text-muted border border-border">已在库</span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-emerald/10 text-emerald border border-emerald/20">可导入</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 底部操作 */}
        <div className="px-4 sm:px-6 py-3 border-t border-border flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="text-[11px] text-text-muted flex items-center gap-2">
            <span>第 {page} 页</span>
            <span className="text-border">|</span>
            <span>已选 <span className="text-amber mono">{selectedList.length}</span> 条</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => search(page - 1)}
              disabled={loading || page <= 1}
              className="btn-ghost border border-border text-xs disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ChevronLeft size={14} /> 上一页
            </button>
            <button
              onClick={() => search(page + 1)}
              disabled={loading || !result?.hasMore}
              className="btn-ghost border border-border text-xs disabled:opacity-50 disabled:cursor-not-allowed"
            >
              下一页 <ChevronRight size={14} />
            </button>
            <button
              onClick={submitImport}
              disabled={importing || selectedList.length === 0 || !can('products:write')}
              className="btn-primary text-xs disabled:opacity-50 disabled:cursor-not-allowed"
              title={can('products:write') ? '把勾选的商品写入本地商品库' : '无写入权限'}
            >
              {importing ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              加入商品库{selectedList.length ? `（${selectedList.length}）` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
