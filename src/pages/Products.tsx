import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import StatusBadge from '@/components/StatusBadge';
import { Search, Plus, Edit2, BarChart3, Filter, X, Loader2, CheckCircle2, AlertTriangle, RefreshCw, Upload, FileSpreadsheet, ImagePlus, FileArchive, Sparkles } from 'lucide-react';
import { productsApi, type Product, type ListingMeta, type ProductImportRow, type ProductImportResult, type ProductImportMode } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import ResearchProductsModal from '@/components/ResearchProductsModal';

// 图片加载失败时的占位图（内联 SVG，无外部依赖）
const IMG_FALLBACK =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"><rect width="88" height="88" fill="#22262e"/><circle cx="33" cy="34" r="6" fill="#4b5563"/><path d="M20 62l14-16 9 11 7-8 12 13z" fill="#4b5563"/></svg>',
  );

const STATUS_OPTIONS = [
  { value: 'active', label: '在售' },
  { value: 'inactive', label: '停售' },
  { value: 'suppressed', label: '抑制' },
];

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

const IMAGE_EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

// 展开 zip：包内图片按文件名作为 SKU
async function expandImageFiles(files: File[]): Promise<File[]> {
  const result: File[] = [];
  for (const file of files) {
    const isZip = file.type === 'application/zip' || /\.zip$/i.test(file.name);
    if (!isZip) {
      result.push(file);
      continue;
    }
    const zip = await JSZip.loadAsync(file);
    for (const [entryName, entry] of Object.entries(zip.files)) {
      if (entry.dir || entryName.includes('__MACOSX')) continue;
      const base = entryName.split('/').pop() || '';
      if (!base || base.startsWith('.')) continue;
      const ext = base.split('.').pop()?.toLowerCase() || '';
      const mime = IMAGE_EXT_MIME[ext];
      if (!mime) continue;
      const blob = await entry.async('blob');
      result.push(new File([blob], base, { type: mime }));
    }
  }
  return result;
}

// Excel 表头别名（中英文均支持）
const IMPORT_FIELDS: Record<string, string> = {
  sku: 'sku', 商家sku: 'sku', sku编码: 'sku',
  asin: 'asin',
  producttype: 'productType', 商品类型: 'productType', 产品类型: 'productType',
  title: 'title', 标题: 'title', 商品标题: 'title', 商品名称: 'title',
  brand: 'brand', 品牌: 'brand',
  price: 'price', 售价: 'price', 价格: 'price',
  inventory: 'inventory', quantity: 'inventory', 库存: 'inventory', 数量: 'inventory',
  category: 'category', 类目: 'category', 分类: 'category',
  image: 'image', 主图: 'image', 图片: 'image', 主图链接: 'image', 图片链接: 'image',
  ean: 'ean', upc: 'ean',
  status: 'status', 状态: 'status',
};

function normalizeHeader(key: string): string {
  return key.trim().toLowerCase().replace(/\s+/g, '');
}

// 把工作表首行表头映射为后端字段，价格 / 库存保留原始值交由后端校验
function parseSheetRows(fileRows: Record<string, unknown>[]): ProductImportRow[] {
  return fileRows
    .map((row) => {
      const out: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row)) {
        const field = IMPORT_FIELDS[normalizeHeader(key)];
        if (field) out[field] = typeof value === 'string' ? value.trim() : value;
      }
      return {
        sku: String(out.sku ?? '').trim(),
        asin: out.asin === undefined ? undefined : String(out.asin).trim(),
        productType: out.productType === undefined ? undefined : String(out.productType).trim(),
        title: String(out.title ?? '').trim(),
        brand: out.brand === undefined ? undefined : String(out.brand).trim(),
        price: (out.price ?? '') as number | string,
        inventory: (out.inventory ?? '') as number | string,
        category: out.category === undefined ? undefined : String(out.category).trim(),
        image: out.image === undefined ? undefined : String(out.image).trim(),
        ean: out.ean === undefined ? undefined : String(out.ean).trim(),
        status: out.status === undefined ? undefined : String(out.status).trim(),
      };
    })
    .filter((row) => row.sku || row.title);
}

// 导入场景（对齐亚马逊卖家后台的批量模板分类）
const IMPORT_SCENARIOS: { key: ProductImportMode; title: string; desc: string }[] = [
  { key: 'new', title: '发布新商品', desc: '完整商品信息，SKU 不存在则新增，已存在则覆盖' },
  { key: 'price_quantity', title: '更新价格和数量', desc: '仅更新已有商品的售价与库存' },
  { key: 'details', title: '更新商品详情', desc: '仅更新已有商品的标题、品牌、类目、主图、EAN' },
  { key: 'images', title: '更新主图', desc: '按 SKU 批量替换主图链接' },
  { key: 'catalog', title: '添加目录已有商品', desc: 'SKU 已存在则更新价格与库存；不存在则按 ASIN / EAN 从本地库或亚马逊目录匹配后新增' },
];

const IMPORT_TEMPLATES: Record<ProductImportMode, { headers: string[]; sample: (string | number)[]; file: string }> = {
  new: {
    headers: ['SKU', 'productType', '标题', '品牌', '售价', '库存', '类目', '主图', 'EAN', 'ASIN', '状态'],
    sample: ['HF-CORE-NEW-L', 'PRODUCT', '示例商品标题', '示例品牌', 99.99, 100, 'Sports & Outdoors', '', '6971234567890', '', 'active'],
    file: '商品导入模板-发布新商品.xlsx',
  },
  price_quantity: {
    headers: ['SKU', '售价', '库存'],
    sample: ['HF-CORE-NEW-L', 19.99, 100],
    file: '商品导入模板-价格和数量.xlsx',
  },
  details: {
    headers: ['SKU', '标题', '品牌', '类目', '主图', 'EAN'],
    sample: ['HF-CORE-NEW-L', '更新后的标题', '示例品牌', 'Sports & Outdoors', 'https://example.com/main.jpg', '6971234567890'],
    file: '商品导入模板-商品详情.xlsx',
  },
  images: {
    headers: ['SKU', '主图'],
    sample: ['HF-CORE-NEW-L', 'https://example.com/main.jpg'],
    file: '商品导入模板-主图.xlsx',
  },
  catalog: {
    headers: ['SKU', 'ASIN', 'EAN', '售价', '库存'],
    sample: ['HF-CORE-CAT-L', 'B0XXXXXXXX', '6971234567890', 19.99, 100],
    file: '商品导入模板-目录已有商品.xlsx',
  },
};

const IMPORT_PREVIEW_COLUMNS: Record<
  ProductImportMode,
  { key: keyof ProductImportRow; label: string; right?: boolean }[]
> = {
  new: [
    { key: 'sku', label: 'SKU' },
    { key: 'title', label: '标题' },
    { key: 'price', label: '售价', right: true },
    { key: 'inventory', label: '库存', right: true },
  ],
  price_quantity: [
    { key: 'sku', label: 'SKU' },
    { key: 'price', label: '售价', right: true },
    { key: 'inventory', label: '库存', right: true },
  ],
  details: [
    { key: 'sku', label: 'SKU' },
    { key: 'title', label: '标题' },
    { key: 'brand', label: '品牌' },
    { key: 'category', label: '类目' },
    { key: 'image', label: '主图' },
  ],
  images: [
    { key: 'sku', label: 'SKU' },
    { key: 'image', label: '主图' },
  ],
  catalog: [
    { key: 'sku', label: 'SKU' },
    { key: 'asin', label: 'ASIN' },
    { key: 'ean', label: 'EAN' },
    { key: 'price', label: '售价', right: true },
    { key: 'inventory', label: '库存', right: true },
  ],
};

function downloadImportTemplate(mode: ProductImportMode) {
  const tpl = IMPORT_TEMPLATES[mode];
  const sheet = XLSX.utils.aoa_to_sheet([tpl.headers, tpl.sample]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Products');
  XLSX.writeFile(book, tpl.file);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });
}

function fileBaseName(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}

function handleImgError(e: React.SyntheticEvent<HTMLImageElement>) {
  e.currentTarget.onerror = null;
  e.currentTarget.src = IMG_FALLBACK;
}

export default function Products() {
  const can = useAuthStore((s) => s.can);
  const [keyword, setKeyword] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [list, setList] = useState<Product[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  // 高级筛选
  const [showFilter, setShowFilter] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterMinScore, setFilterMinScore] = useState('');

  const [editing, setEditing] = useState<Product | null>(null);
  const [analyzing, setAnalyzing] = useState<Product | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [researching, setResearching] = useState(false);
  const [bulkImages, setBulkImages] = useState(false);
  const [notice, setNotice] = useState('');

  // 防抖搜索 300ms
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(keyword), 300);
    return () => clearTimeout(t);
  }, [keyword]);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (debouncedQ) params.q = debouncedQ;
    if (filterStatus) params.status = filterStatus;
    if (filterMinScore) params.minScore = filterMinScore;
    productsApi.list(params).then(setList).catch(() => setList([]));
  }, [debouncedQ, filterStatus, filterMinScore, reloadKey]);

  // 保存成功提示 3 秒后自动消失
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  const filtered = list;
  const hasFilter = !!filterStatus || !!filterMinScore;

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">商品管理</h2>
          <p className="text-xs text-text-muted mt-1">{filtered.length} 个 ASIN · US 站点</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setResearching(true)}
            className="btn-ghost border border-amber/40 text-amber hover:bg-amber/10"
            title="调用卖家精灵按关键词/价格/评分选品，并加入商品库"
          >
            <Sparkles size={15} /> 选品
          </button>
          <button
            onClick={() => setImporting(true)}
            disabled={!can('products:write')}
            className="btn-ghost border border-border disabled:opacity-50 disabled:cursor-not-allowed"
            title="通过 Excel 批量导入商品"
          >
            <FileSpreadsheet size={15} /> 批量导入
          </button>
          <button
            onClick={() => setBulkImages(true)}
            disabled={!can('products:write')}
            className="btn-ghost border border-border disabled:opacity-50 disabled:cursor-not-allowed"
            title="按 SKU 批量上传商品主图"
          >
            <ImagePlus size={15} /> 批量传图
          </button>
          <button
            onClick={() => setCreating(true)}
            disabled={!can('products:write')}
            className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
            title={can('products:write') ? '通过 Listings Items API 新建 Listing' : '无新建权限'}
          >
            <Plus size={16} strokeWidth={2} /> 新增 Listing
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-1.5 text-xs text-emerald bg-emerald/10 border border-emerald/20 rounded px-3 py-2">
          <CheckCircle2 size={13} /> {notice}
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索 ASIN、SKU、标题..."
            className="input pl-9"
          />
        </div>
        <button
          onClick={() => setShowFilter((v) => !v)}
          className={`btn-ghost border ${hasFilter ? 'border-amber/40 text-amber' : 'border-border'}`}
        >
          <Filter size={14} /> 高级筛选{hasFilter ? ' · 已启用' : ''}
        </button>
      </div>

      {showFilter && (
        <div className="card px-4 py-3 flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 text-text-muted">
            状态
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-2 py-1.5 rounded-md bg-bg-3 border border-border text-text-primary outline-none focus:border-amber/60"
            >
              <option value="">全部</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-text-muted">
            Listing 分
            <select
              value={filterMinScore}
              onChange={(e) => setFilterMinScore(e.target.value)}
              className="px-2 py-1.5 rounded-md bg-bg-3 border border-border text-text-primary outline-none focus:border-amber/60"
            >
              <option value="">不限</option>
              <option value="85">≥ 85</option>
              <option value="70">≥ 70</option>
            </select>
          </label>
          {hasFilter && (
            <button
              onClick={() => { setFilterStatus(''); setFilterMinScore(''); }}
              className="text-text-muted hover:text-amber transition-colors"
            >
              重置
            </button>
          )}
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="table-scroll">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="border-b border-border text-[11px] text-text-muted uppercase tracking-wider">
              <th className="px-4 py-3 text-left font-medium">商品</th>
              <th className="px-3 py-3 text-left font-mono font-medium">ASIN</th>
              <th className="px-3 py-3 text-right font-medium">价格</th>
              <th className="px-3 py-3 text-right font-medium">BSR</th>
              <th className="px-3 py-3 text-right font-medium">库存</th>
              <th className="px-3 py-3 text-center font-medium">Listing 分</th>
              <th className="px-3 py-3 text-center font-medium">状态</th>
              <th className="px-3 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-xs text-text-muted">
                  暂无商品数据
                </td>
              </tr>
            )}
            {filtered.map((p) => {
              const scoreColor = p.listingScore >= 85 ? 'text-emerald' : p.listingScore >= 70 ? 'text-amber' : 'text-rose';
              return (
                <tr key={p.asin} className="border-b border-border/60 hover:bg-bg-3/40 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={p.image || IMG_FALLBACK}
                        alt=""
                        loading="lazy"
                        onError={handleImgError}
                        className="w-11 h-11 rounded-md object-cover bg-bg-3 border border-border"
                      />
                      <div className="min-w-0">
                        <div className="text-text-primary font-medium line-clamp-1 max-w-[320px]">{p.title}</div>
                        <div className="text-[11px] text-text-muted mono mt-0.5">{p.sku}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 mono text-text-secondary">{p.asin}</td>
                  <td className="px-3 py-3 text-right mono text-text-primary">${p.price.toFixed(2)}</td>
                  <td className="px-3 py-3 text-right mono text-text-secondary">{p.bsr.toLocaleString()}</td>
                  <td className="px-3 py-3 text-right mono">
                    <span className={p.inventory === 0 ? 'text-rose' : 'text-text-primary'}>
                      {p.inventory.toLocaleString()}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-center mono">
                    <span className={`font-semibold ${scoreColor}`}>{p.listingScore}</span>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <StatusBadge status={p.status} />
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {can('products:write') && (
                        <button
                          onClick={() => setEditing(p)}
                          className="p-1.5 rounded hover:bg-bg-3 text-text-muted hover:text-amber transition-colors"
                          title="编辑"
                        >
                          <Edit2 size={14} />
                        </button>
                      )}
                      <button
                        onClick={() => setAnalyzing(p)}
                        className="p-1.5 rounded hover:bg-bg-3 text-text-muted hover:text-amber transition-colors"
                        title="分析"
                      >
                        <BarChart3 size={14} />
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

      {editing && (
        <EditProductModal
          key={editing.asin}
          product={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setNotice(`${editing.asin} 已保存`);
            setEditing(null);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {creating && (
        <CreateListingModal
          onClose={() => setCreating(false)}
          onCreated={(msg) => {
            setNotice(msg);
            setCreating(false);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {importing && (
        <ImportProductsModal
          onClose={() => setImporting(false)}
          onDone={(msg) => {
            setNotice(msg);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {researching && (
        <ResearchProductsModal
          onClose={() => setResearching(false)}
          onImported={(msg) => {
            setNotice(msg);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {bulkImages && (
        <BulkImageModal
          products={list}
          onClose={() => setBulkImages(false)}
          onDone={(msg) => {
            setNotice(msg);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {analyzing && <AnalysisModal product={analyzing} onClose={() => setAnalyzing(null)} />}
    </div>
  );
}

// ============ 编辑商品 ============
function EditProductModal({
  product,
  onClose,
  onSaved,
}: {
  product: Product;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(product.title);
  const [price, setPrice] = useState(String(product.price));
  const [inventory, setInventory] = useState(String(product.inventory));
  const [status, setStatus] = useState(product.status);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const nextPrice = Number(price);
    const nextInventory = Number(inventory);
    if (!title.trim()) return setErr('标题不能为空');
    if (!Number.isFinite(nextPrice) || nextPrice < 0) return setErr('售价必须为不小于 0 的数字');
    if (!Number.isInteger(nextInventory) || nextInventory < 0) return setErr('库存必须为不小于 0 的整数');

    setLoading(true);
    try {
      await productsApi.update(product.asin, {
        title: title.trim(),
        price: nextPrice,
        inventory: nextInventory,
        status,
      });
      onSaved();
    } catch (e: any) {
      setErr(e.message || '保存失败');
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
            <Edit2 size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">编辑商品</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-text-muted mono">
          <span>{product.asin}</span>
          <span>·</span>
          <span>{product.sku}</span>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">标题</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">售价（USD）</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">库存</label>
            <input
              type="number"
              min="0"
              step="1"
              value={inventory}
              onChange={(e) => setInventory(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">状态</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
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

// ============ 商品分析 ============
function AnalysisModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const p = product;
  const tips: string[] = [];
  if (p.inventory === 0) tips.push('库存为 0，建议立即补货或暂停相关广告');
  if (p.listingScore < 70) tips.push('Listing 分偏低，优先优化标题、五点描述与主图');
  else if (p.listingScore < 85) tips.push('Listing 分中等，可补充 A+ 内容与关键词覆盖');
  if (p.status === 'suppressed') tips.push('Listing 被抑制，需检查合规、类目与图片问题');
  if (p.status === 'inactive') tips.push('商品已停售，确认是否为主动下架');
  if (!p.hasVariations) tips.push('无变体，可评估合并变体以聚合评论与流量');
  if (tips.length === 0) tips.push('当前指标健康，保持监控即可');

  const metrics = [
    { label: '售价', value: `$${p.price.toFixed(2)}` },
    { label: 'BSR', value: p.bsr.toLocaleString() },
    { label: '库存', value: p.inventory.toLocaleString() },
    { label: 'Listing 分', value: String(p.listingScore) },
    { label: '变体', value: p.hasVariations ? '有' : '无' },
    { label: '类目', value: p.category },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative card p-6 w-full max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">商品分析</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <img
            src={p.image || IMG_FALLBACK}
            alt=""
            onError={handleImgError}
            className="w-14 h-14 rounded-md object-cover bg-bg-3 border border-border"
          />
          <div className="min-w-0">
            <div className="text-sm text-text-primary font-medium line-clamp-2">{p.title}</div>
            <div className="text-[11px] text-text-muted mono mt-1">{p.asin} · {p.sku} · {p.brand}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {metrics.map((m) => (
            <div key={m.label} className="rounded-md bg-bg-3 px-3 py-2">
              <div className="text-[10px] text-text-muted">{m.label}</div>
              <div className="text-xs text-text-primary mono mt-0.5 line-clamp-1">{m.value}</div>
            </div>
          ))}
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] text-text-muted mb-1">
            <span>Listing 质量分</span>
            <span className="mono">{p.listingScore}/100</span>
          </div>
          <div className="h-1.5 rounded-full bg-bg-3 overflow-hidden">
            <div
              className={`h-full rounded-full ${p.listingScore >= 85 ? 'bg-emerald' : p.listingScore >= 70 ? 'bg-amber' : 'bg-rose'}`}
              style={{ width: `${Math.min(100, Math.max(0, p.listingScore))}%` }}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] text-text-muted">建议动作</div>
          {tips.map((t) => (
            <div key={t} className="flex items-start gap-2 text-xs text-text-secondary">
              <AlertTriangle size={13} className="text-amber shrink-0 mt-0.5" />
              <span>{t}</span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-1">
          <StatusBadge status={p.status} />
          <button onClick={onClose} className="btn-ghost">关闭</button>
        </div>
      </div>
    </div>
  );
}

// ============ 新增 Listing ============
function CreateListingModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (msg: string) => void;
}) {
  const [sku, setSku] = useState('');
  const [productType, setProductType] = useState('PRODUCT');
  const [title, setTitle] = useState('');
  const [brand, setBrand] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [category, setCategory] = useState('');
  const [image, setImage] = useState('');
  const [description, setDescription] = useState('');
  const [attributesText, setAttributesText] = useState('');
  const [meta, setMeta] = useState<ListingMeta | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  async function uploadImage(file: File) {
    setErr('');
    if (!IMAGE_TYPES.includes(file.type)) return setErr('仅支持 PNG / JPEG / WEBP / GIF 图片');
    if (file.size > 5 * 1024 * 1024) return setErr('图片大小不能超过 5MB');
    setUploading(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const r = await productsApi.uploadListingImage({ dataUrl, filename: file.name });
      setImage(r.url);
    } catch (e: any) {
      setErr(e.message || '图片上传失败');
    } finally {
      setUploading(false);
    }
  }

  async function loadMeta(pt: string) {
    setMetaLoading(true);
    setErr('');
    try {
      setMeta(await productsApi.listingMeta(pt));
    } catch (e: any) {
      setErr(e.message || '加载属性模板失败');
    } finally {
      setMetaLoading(false);
    }
  }

  useEffect(() => {
    loadMeta('PRODUCT');
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const nextPrice = Number(price);
    const nextQuantity = Number(quantity);
    if (!sku.trim()) return setErr('请填写 SKU');
    if (!productType.trim()) return setErr('请填写 productType');
    if (!title.trim()) return setErr('标题不能为空');
    if (!Number.isFinite(nextPrice) || nextPrice < 0) return setErr('售价必须为不小于 0 的数字');
    if (!Number.isInteger(nextQuantity) || nextQuantity < 0) return setErr('库存必须为不小于 0 的整数');

    let attributes: Record<string, unknown> | undefined;
    if (attributesText.trim()) {
      try {
        const parsed = JSON.parse(attributesText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid');
        attributes = parsed as Record<string, unknown>;
      } catch {
        return setErr('附加属性必须是合法的 JSON 对象');
      }
    }

    setLoading(true);
    try {
      const r = await productsApi.createListing({
        sku: sku.trim(),
        productType: productType.trim().toUpperCase(),
        title: title.trim(),
        brand: brand.trim(),
        price: nextPrice,
        quantity: nextQuantity,
        category: category.trim(),
        image: image.trim(),
        description: description.trim(),
        attributes,
      });
      onCreated(r.message);
    } catch (e: any) {
      setErr(e.message || '创建失败');
    } finally {
      setLoading(false);
    }
  }

  const inputCls =
    'w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} className="relative card p-6 w-full max-w-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Plus size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">新增 Listing</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="px-2 py-0.5 rounded bg-bg-3 text-text-muted mono">
            PUT /listings/2021-08-01/items/{'{sellerId}'}/{'{sku}'}
          </span>
          {meta && (
            <span
              className={`px-2 py-0.5 rounded border ${
                meta.mode === 'live'
                  ? 'text-emerald border-emerald/30 bg-emerald/10'
                  : 'text-amber border-amber/30 bg-amber/10'
              }`}
            >
              {meta.mode === 'live' ? '真实接口' : '演示模式（未配置凭证）'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">SKU *</label>
            <input value={sku} onChange={(e) => setSku(e.target.value)} required placeholder="如 HF-CORE-NEW-L" className={inputCls} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">productType *</label>
            <div className="flex gap-2">
              <input
                value={productType}
                onChange={(e) => setProductType(e.target.value)}
                list="listing-product-types"
                required
                placeholder="PRODUCT"
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => loadMeta(productType.trim().toUpperCase())}
                disabled={metaLoading}
                className="btn-ghost border border-border shrink-0 px-2"
                title="读取 Product Type Definitions 的必填属性"
              >
                {metaLoading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              </button>
            </div>
            <datalist id="listing-product-types">
              {(meta?.productTypes ?? []).map((t) => (
                <option key={t.name} value={t.name}>{t.displayName}</option>
              ))}
            </datalist>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">标题 *</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} className={inputCls} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">品牌</label>
            <input value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={100} className={inputCls} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">类目（本地展示）</label>
            <input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={100} className={inputCls} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">售价（USD）*</label>
            <input type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required className={inputCls} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">库存</label>
            <input type="number" min="0" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={inputCls} />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">主图（本地上传，≤ 5MB）</label>
          <div className="flex items-center gap-3">
            <label className="btn-ghost border border-border cursor-pointer inline-flex items-center gap-2">
              {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              {uploading ? '上传中' : '选择图片'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (file) uploadImage(file);
                }}
              />
            </label>
            {image ? (
              <>
                <img
                  src={image}
                  alt=""
                  onError={handleImgError}
                  className="w-12 h-12 rounded-md object-cover bg-bg-3 border border-border"
                />
                <button
                  type="button"
                  onClick={() => setImage('')}
                  className="text-[11px] text-text-muted hover:text-rose transition-colors"
                >
                  移除
                </button>
              </>
            ) : (
              <span className="text-[11px] text-text-muted">未选择图片</span>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">商品描述</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">附加属性（JSON 对象，可选，按 productType 规范填写）</label>
          <textarea
            value={attributesText}
            onChange={(e) => setAttributesText(e.target.value)}
            rows={3}
            placeholder='{"color": [{"value": "Black", "language_tag": "en_US", "marketplace_id": "ATVPDKIKX0DER"}]}'
            className={`${inputCls} font-mono text-xs resize-y`}
          />
        </div>

        {meta && (
          <div className="rounded-md border border-border bg-bg-3/40 px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-text-muted">
              <span>{meta.mode === 'live' ? `productType ${meta.productType} 必填属性` : '常用必填属性（演示）'}</span>
              <span className="mono">{meta.required.length} 项</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(meta.required.length ? meta.required : ['item_name', 'brand', 'purchasable_offer']).slice(0, 12).map((name) => (
                <span key={name} className="px-1.5 py-0.5 rounded bg-bg-3 border border-border text-[10px] text-text-secondary mono">
                  {name}
                </span>
              ))}
            </div>
            {meta.properties.length > 0 && (
              <div className="text-[10px] text-text-muted leading-relaxed">
                {meta.properties
                  .slice(0, 6)
                  .map((p) => `${p.name}${p.required ? '*' : ''}`)
                  .join(' · ')}
                {meta.properties.length > 6 ? ` · 等 ${meta.properties.length} 项` : ''}
              </div>
            )}
          </div>
        )}

        {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost">取消</button>
          <button type="submit" disabled={loading || uploading} className="btn-primary inline-flex items-center gap-2 disabled:opacity-60">
            {loading && <Loader2 size={14} className="animate-spin" />}
            提交 Listing
          </button>
        </div>
      </form>
    </div>
  );
}

// ============ Excel 批量导入 ============
function ImportProductsModal({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [mode, setMode] = useState<ProductImportMode>('new');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ProductImportRow[]>([]);
  const [result, setResult] = useState<ProductImportResult | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  function changeMode(next: ProductImportMode) {
    setMode(next);
    setFileName('');
    setRows([]);
    setResult(null);
    setErr('');
  }

  async function handleFile(file: File) {
    setErr('');
    setResult(null);
    try {
      const buffer = await file.arrayBuffer();
      const book = XLSX.read(buffer, { type: 'array' });
      const sheet = book.Sheets[book.SheetNames[0]];
      if (!sheet) throw new Error('文件中没有工作表');
      const parsed = parseSheetRows(XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' }));
      if (parsed.length === 0) throw new Error('未识别到有效数据，请确认表头包含 SKU 等必填列');
      setRows(parsed);
      setFileName(file.name);
    } catch (e: any) {
      setRows([]);
      setFileName('');
      setErr(e.message || '解析文件失败');
    }
  }

  async function submit() {
    setErr('');
    setLoading(true);
    try {
      const r = await productsApi.importProducts(rows, mode);
      setResult(r);
      onDone(`导入完成：新增 ${r.created}，更新 ${r.updated}，失败 ${r.failed.length}`);
    } catch (e: any) {
      setErr(e.message || '导入失败');
    } finally {
      setLoading(false);
    }
  }

  const scenario = IMPORT_SCENARIOS.find((s) => s.key === mode)!;
  const previewColumns = IMPORT_PREVIEW_COLUMNS[mode];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative card p-6 w-full max-w-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">Excel 批量导入</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {IMPORT_SCENARIOS.map((scenarioItem) => (
            <button
              key={scenarioItem.key}
              type="button"
              onClick={() => changeMode(scenarioItem.key)}
              className={`text-left px-3 py-2 rounded-md border transition-colors ${
                mode === scenarioItem.key
                  ? 'border-amber/60 bg-amber/10'
                  : 'border-border bg-bg-3/40 hover:bg-bg-3'
              }`}
            >
              <div className={`text-xs font-medium ${mode === scenarioItem.key ? 'text-amber' : 'text-text-primary'}`}>
                {scenarioItem.title}
              </div>
              <div className="text-[10px] text-text-muted mt-0.5 leading-relaxed">{scenarioItem.desc}</div>
            </button>
          ))}
        </div>

        <p className="text-[11px] text-text-muted leading-relaxed">
          {scenario.desc}。支持 .xlsx / .xls / .csv，中英文表头均可。SP-API 没有 Excel / 图片模板下载接口，模板由系统按场景生成（真实模式下字段与 Product Type Definitions 对齐）。
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => downloadImportTemplate(mode)} className="btn-ghost border border-border inline-flex items-center gap-2">
            <FileSpreadsheet size={14} /> 下载模板
          </button>
          <label className="btn-ghost border border-border cursor-pointer inline-flex items-center gap-2">
            <Upload size={14} /> 选择文件
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.currentTarget.value = '';
                if (file) handleFile(file);
              }}
            />
          </label>
          {fileName && <span className="text-[11px] text-text-secondary mono">{fileName} · {rows.length} 行</span>}
        </div>

        {rows.length > 0 && !result && (
          <div className="border border-border rounded-md overflow-hidden">
            <div className="table-scroll">
            <table className="w-full text-xs min-w-[640px]">
              <thead>
                <tr className="bg-bg-3/60 text-[10px] text-text-muted uppercase tracking-wider">
                  {previewColumns.map((col) => (
                    <th key={col.key} className={`px-3 py-2 font-medium ${col.right ? 'text-right' : 'text-left'}`}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 8).map((row, idx) => (
                  <tr key={`${row.sku}-${idx}`} className="border-t border-border/60">
                    {previewColumns.map((col) => {
                      const value = String(row[col.key] ?? '');
                      return (
                        <td
                          key={col.key}
                          className={`px-3 py-1.5 ${col.right ? 'text-right mono' : 'text-text-secondary'} ${
                            col.key === 'title' ? 'text-text-primary line-clamp-1 max-w-[260px]' : ''
                          }`}
                        >
                          {value || '-'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {rows.length > 8 && (
              <div className="px-3 py-1.5 text-[10px] text-text-muted border-t border-border/60">仅预览前 8 行，共 {rows.length} 行</div>
            )}
          </div>
        )}

        {result && (
          <div className="space-y-2">
            <div className="text-xs text-emerald bg-emerald/10 border border-emerald/20 rounded px-3 py-2 flex items-center gap-1.5">
              <CheckCircle2 size={13} /> 共 {result.total} 行，新增 {result.created}，更新 {result.updated}，失败 {result.failed.length}
            </div>
            {result.failed.length > 0 && (
              <div className="border border-rose/30 rounded-md overflow-hidden">
                <div className="px-3 py-2 text-[11px] text-rose bg-rose/10">失败明细</div>
                <div className="max-h-40 overflow-y-auto divide-y divide-border/60">
                  {result.failed.slice(0, 30).map((f) => (
                    <div key={`${f.row}-${f.sku}`} className="px-3 py-1.5 text-[11px] text-text-secondary">
                      第 {f.row} 行{f.sku ? ` · ${f.sku}` : ''}：{f.message}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="btn-ghost">{result ? '关闭' : '取消'}</button>
          {!result && (
            <button
              onClick={submit}
              disabled={rows.length === 0 || loading}
              className="btn-primary inline-flex items-center gap-2 disabled:opacity-60"
            >
              {loading && <Loader2 size={14} className="animate-spin" />}
              开始导入
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ============ 按 SKU 批量上传主图 ============
interface BulkImageItem {
  file: File;
  sku: string;
  product?: Product;
  state: 'pending' | 'uploading' | 'done' | 'failed';
  message?: string;
}

function BulkImageModal({
  products,
  onClose,
  onDone,
}: {
  products: Product[];
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [items, setItems] = useState<BulkImageItem[]>([]);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [err, setErr] = useState('');

  async function pick(files: FileList) {
    setErr('');
    setParsing(true);
    try {
      const expanded = await expandImageFiles(Array.from(files));
      const next: BulkImageItem[] = expanded.map((file) => {
        const sku = fileBaseName(file.name).trim();
        const product =
          products.find((p) => p.sku === sku) ||
          products.find((p) => p.sku.toLowerCase() === sku.toLowerCase());
        let state: BulkImageItem['state'] = 'pending';
        let message: string | undefined;
        if (!IMAGE_TYPES.includes(file.type)) {
          state = 'failed';
          message = '仅支持 PNG / JPEG / WEBP / GIF';
        } else if (file.size > 5 * 1024 * 1024) {
          state = 'failed';
          message = '图片不能超过 5MB';
        } else if (!product) {
          state = 'failed';
          message = `未找到 SKU 为 ${sku || '（空）'} 的商品`;
        }
        return { file, sku, product, state, message };
      });
      if (next.length === 0) setErr('压缩包中未找到支持的图片文件');
      setItems(next);
      setFinished(false);
    } catch (e: any) {
      setErr(e.message || '解析压缩包失败');
    } finally {
      setParsing(false);
    }
  }

  async function start() {
    setRunning(true);
    const next = [...items];
    let success = 0;
    for (let i = 0; i < next.length; i++) {
      const item = next[i];
      if (item.state === 'failed' || !item.product) continue;
      next[i] = { ...item, state: 'uploading' };
      setItems([...next]);
      try {
        const dataUrl = await readFileAsDataUrl(item.file);
        const uploaded = await productsApi.uploadListingImage({ dataUrl, filename: item.file.name });
        await productsApi.update(item.product.asin, { image: uploaded.url });
        next[i] = { ...item, state: 'done' };
        success++;
      } catch (e: any) {
        next[i] = { ...item, state: 'failed', message: e.message || '上传失败' };
      }
      setItems([...next]);
    }
    setRunning(false);
    setFinished(true);
    onDone(`批量传图完成：成功 ${success} 张，失败 ${next.filter((i) => i.state === 'failed').length} 张`);
  }

  const matched = items.filter((i) => i.state !== 'failed').length;
  const failed = items.filter((i) => i.state === 'failed').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative card p-6 w-full max-w-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ImagePlus size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">批量上传主图</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <p className="text-[11px] text-text-muted leading-relaxed">
          支持单张 / 多张图片，或上传 .zip 压缩包（包内图片按文件名 = SKU 匹配，如 <span className="mono">HF-CORE-NEW-L.jpg</span>）。
          图片支持 PNG / JPEG / WEBP / GIF，单张 ≤ 5MB。亚马逊 SP-API 没有独立的批量图片上传接口，图片通过 Listing 图片属性以 URL 提交，此处上传到本站图床并绑定商品。
        </p>

        <label className="btn-ghost border border-border cursor-pointer inline-flex items-center gap-2">
          {parsing ? <Loader2 size={14} className="animate-spin" /> : <FileArchive size={14} />}
          {parsing ? '解压中…' : '选择图片或压缩包'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,.zip,application/zip"
            multiple
            className="hidden"
            disabled={running || parsing}
            onChange={(e) => {
              const files = e.target.files;
              e.currentTarget.value = '';
              if (files?.length) pick(files);
            }}
          />
        </label>

        {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}

        {items.length > 0 && (
          <div className="border border-border rounded-md overflow-hidden">
            <div className="px-3 py-1.5 text-[10px] text-text-muted bg-bg-3/60 flex items-center justify-between">
              <span>共 {items.length} 张 · 可匹配 {matched} · 失败 {failed}</span>
              {finished && <span className="text-emerald">已完成</span>}
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-border/60">
              {items.map((item, idx) => (
                <div key={`${item.file.name}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-3 text-[11px]">
                  <div className="min-w-0">
                    <div className="text-text-primary mono line-clamp-1">{item.file.name}</div>
                    <div className="text-text-muted mt-0.5">
                      {item.product ? `→ ${item.product.title}` : item.message}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 ${
                      item.state === 'done'
                        ? 'text-emerald'
                        : item.state === 'failed'
                          ? 'text-rose'
                          : item.state === 'uploading'
                            ? 'text-amber'
                            : 'text-text-muted'
                    }`}
                  >
                    {item.state === 'done'
                      ? '已上传'
                      : item.state === 'failed'
                        ? item.message || '失败'
                        : item.state === 'uploading'
                          ? '上传中…'
                          : '待上传'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="btn-ghost">{finished ? '关闭' : '取消'}</button>
          {!finished && (
            <button
              onClick={start}
              disabled={running || parsing || matched === 0}
              className="btn-primary inline-flex items-center gap-2 disabled:opacity-60"
            >
              {running && <Loader2 size={14} className="animate-spin" />}
              开始上传
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
