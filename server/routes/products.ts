import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import db, { DATA_DIR } from '../db.js';
import { ok, fail } from '../index.js';
import type { AuthRequest } from '../middleware/auth.js';
import { getStoreSpConfig } from '../middleware/store.js';
import { SpApiError, SpApiNotConfiguredError } from '../services/spApiClient.js';
import { createListing, findCatalogProduct, generateLocalAsin, getListingMeta, patchListing, type ListingInput } from '../services/spListings.js';
import { productResearch, SELLERSPRITE_ENABLED } from '../services/sellersprite.js';

const router = Router();

const PRODUCT_STATUS = ['active', 'inactive', 'suppressed'];

// 商品图片本地上传目录（与 SQLite 同放 DATA_DIR，生产环境需挂载持久化卷）
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const IMAGE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function toDto(r: any) {
  return {
    asin: r.asin, sku: r.sku, title: r.title, image: r.image, price: r.price,
    bsr: r.bsr, category: r.category, inventory: r.inventory, listingScore: r.listing_score,
    hasVariations: !!r.has_variations, ean: r.ean, brand: r.brand, status: r.status,
    productType: r.product_type || '',
  };
}

function handleSpError(e: unknown, res: any, next: (err?: any) => void) {
  if (e instanceof SpApiNotConfiguredError) return fail(res, e.message, 400);
  if (e instanceof SpApiError) {
    if (e.status === 400) return fail(res, e.message, 400);
    return fail(res, e.message, e.status === 429 ? 429 : 502);
  }
  next(e);
}

// 本地图片上传：前端读取文件为 DataURL 后提交，后端落盘并通过 /uploads 静态访问
router.post('/listing-image', (req: AuthRequest, res) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const matched = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!matched) return fail(res, '图片格式需为 PNG / JPEG / WEBP / GIF');

  const buf = Buffer.from(matched[2], 'base64');
  if (buf.length === 0) return fail(res, '图片内容为空');
  if (buf.length > 5 * 1024 * 1024) return fail(res, '图片大小不能超过 5MB');

  const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${IMAGE_EXT[matched[1]]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);
  return ok(res, { url: `/uploads/${filename}`, size: buf.length }, '上传成功');
});

// ---------- 卖家精灵选品 ----------

// 选品搜索：关键词/价格/评分筛选，结果标记是否已在商品库
router.get('/research', async (req: AuthRequest, res, next) => {
  try {
    const storeId = req.storeId!;
    const storeRegion = (db.prepare('SELECT region FROM stores WHERE id = ?').get(storeId) as any)?.region || 'US';
    const keyword = String(req.query.keyword ?? '').trim();
    const marketplace = (String(req.query.marketplace ?? storeRegion).trim() || 'US').toUpperCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const size = Math.min(50, Math.max(10, Number(req.query.size) || 20));
    const minPrice = req.query.minPrice !== undefined && req.query.minPrice !== '' ? Number(req.query.minPrice) : undefined;
    const maxPrice = req.query.maxPrice !== undefined && req.query.maxPrice !== '' ? Number(req.query.maxPrice) : undefined;
    const minRating = req.query.minRating !== undefined && req.query.minRating !== '' ? Number(req.query.minRating) : undefined;

    if (!SELLERSPRITE_ENABLED()) {
      return ok(res, { enabled: false, items: [], page, size, hasMore: false });
    }

    const rows = await productResearch({
      marketplace,
      keyword: keyword || undefined,
      minPrice: Number.isFinite(minPrice as number) ? minPrice : undefined,
      maxPrice: Number.isFinite(maxPrice as number) ? maxPrice : undefined,
      minRating: Number.isFinite(minRating as number) ? minRating : undefined,
      page,
      size,
    });

    if (!Array.isArray(rows)) {
      return ok(res, { enabled: true, items: [], page, size, hasMore: false, message: '卖家精灵数据获取失败，请稍后重试' });
    }

    const asins = rows.map((r) => String(r.asin || '').toUpperCase()).filter(Boolean);
    const existing = new Set<string>();
    if (asins.length) {
      const marks = asins.map(() => '?').join(',');
      const found = db
        .prepare(`SELECT asin FROM products WHERE store_id = ? AND asin IN (${marks})`)
        .all(storeId, ...asins) as { asin: string }[];
      found.forEach((r) => existing.add(r.asin));
    }

    const items = rows.map((r) => {
      const asin = String(r.asin || '').toUpperCase();
      return {
        asin,
        title: r.title ?? '',
        image: r.imageUrl ?? r.image ?? '',
        brand: r.brand ?? '',
        price: Number(r.price) || 0,
        bsr: Number(r.bsr) || 0,
        rating: Number(r.rating) || 0,
        reviews: Number(r.ratings) || 0,
        monthlySales: Number(r.units) || 0,
        revenue: Number(r.revenue) || 0,
        category: r.nodeLabelPath ?? r.bsrId ?? '',
        exists: existing.has(asin),
      };
    });

    return ok(res, { enabled: true, items, page, size, hasMore: rows.length >= size });
  } catch (e) {
    next(e);
  }
});

// 把选品结果加入本地商品库
router.post('/research/import', (req: AuthRequest, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : null;
  if (!items || items.length === 0) return fail(res, '请选择要加入商品库的商品');
  if (items.length > 100) return fail(res, '单次最多导入 100 条');

  const storeId = req.storeId!;
  const existsStmt = db.prepare('SELECT 1 FROM products WHERE store_id = ? AND asin = ?');
  const upsert = db.prepare(
    `INSERT INTO products (store_id, asin, sku, product_type, title, image, price, bsr, category, inventory, listing_score, has_variations, ean, brand, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(store_id, asin) DO UPDATE SET
       title = excluded.title,
       image = excluded.image,
       price = excluded.price,
       bsr = excluded.bsr,
       category = excluded.category,
       brand = excluded.brand`
  );

  let created = 0;
  let updated = 0;
  const failed: { asin: string; message: string }[] = [];

  for (const raw of items) {
    const asin = String(raw?.asin || '').toUpperCase().trim();
    const title = String(raw?.title || '').trim();
    if (!asin) {
      failed.push({ asin: '', message: '缺少 ASIN' });
      continue;
    }
    if (!title) {
      failed.push({ asin, message: '缺少标题' });
      continue;
    }
    const existed = !!existsStmt.get(storeId, asin);
    upsert.run(
      storeId,
      asin,
      `SP-${asin}`,
      '',
      title,
      String(raw?.image || ''),
      Number(raw?.price) || 0,
      Number(raw?.bsr) || 0,
      String(raw?.category || ''),
      0,
      0,
      0,
      '',
      String(raw?.brand || ''),
      'active',
    );
    if (existed) updated++;
    else created++;
  }

  return ok(res, { created, updated, failed });
});

// Excel 批量导入：按 SKU 幂等 upsert 到本地商品库
const IMPORT_LIMIT = 500;

type ImportMode = 'new' | 'price_quantity' | 'details' | 'images' | 'catalog';
const IMPORT_MODES: ImportMode[] = ['new', 'price_quantity', 'details', 'images', 'catalog'];
const IMPORT_MODE_LABEL: Record<ImportMode, string> = {
  new: '发布新商品',
  price_quantity: '更新价格和数量',
  details: '更新商品详情',
  images: '更新主图',
  catalog: '添加目录已有商品',
};

interface ImportPayload {
  sku: string;
  asin?: string;
  productType: string;
  title: string;
  brand?: string;
  price: number;
  inventory: number;
  category?: string;
  image?: string;
  ean?: string;
  status: string;
}

interface ImportItem {
  row: number;
  kind: ImportMode;
  sku: string;
  asin: string;
  exists: boolean;
  newData?: ImportPayload;
  price?: number;
  inventory?: number;
  patch?: Record<string, string>;
  invTitle?: string;
}

router.post('/import', async (req: AuthRequest, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!rows) return fail(res, '缺少 rows 数组');
  if (rows.length === 0) return fail(res, '导入数据为空');
  if (rows.length > IMPORT_LIMIT) return fail(res, `单次最多导入 ${IMPORT_LIMIT} 行`);

  const mode = String(req.body?.mode ?? 'new') as ImportMode;
  if (!IMPORT_MODES.includes(mode)) return fail(res, `mode 需为 ${IMPORT_MODES.join(' / ')}`);

  const storeId = req.storeId!;
  const failed: { row: number; sku: string; message: string }[] = [];
  const valid: ImportItem[] = [];

  for (let i = 0; i < rows.length; i++) {
    const rowNo = i + 2; // Excel 第 1 行为表头
    const raw = rows[i] ?? {};
    const sku = String(raw.sku ?? '').trim();
    const pushFail = (message: string) => failed.push({ row: rowNo, sku, message });

    if (!/^[A-Za-z0-9._-]{1,40}$/.test(sku)) {
      pushFail('SKU 只能包含字母、数字及 . _ -，长度 1-40');
      continue;
    }

    const existing = db
      .prepare('SELECT * FROM products WHERE store_id = ? AND sku = ?')
      .get(storeId, sku) as any;
    if ((mode === 'price_quantity' || mode === 'details' || mode === 'images') && !existing) {
      pushFail('该模板仅更新已有商品，SKU 不存在');
      continue;
    }

    if (mode === 'new') {
      const title = String(raw.title ?? '').trim();
      if (!title || title.length > 200) {
        pushFail('标题长度需在 1-200 字符之间');
        continue;
      }

      const price = Number(raw.price);
      if (!Number.isFinite(price) || price < 0) {
        pushFail('售价必须为不小于 0 的数字');
        continue;
      }

      const quantity = raw.inventory === undefined || raw.inventory === '' ? 0 : Number(raw.inventory);
      if (!Number.isInteger(quantity) || quantity < 0) {
        pushFail('库存必须为不小于 0 的整数');
        continue;
      }

      const productType = String(raw.productType ?? '').trim().toUpperCase() || 'PRODUCT';
      if (!/^[A-Z0-9_]{2,40}$/.test(productType)) {
        pushFail('productType 不合法（如 PRODUCT）');
        continue;
      }

      const status = String(raw.status ?? '').trim() || 'active';
      if (!PRODUCT_STATUS.includes(status)) {
        pushFail(`状态必须是 ${PRODUCT_STATUS.join(' / ')} 之一`);
        continue;
      }

      const asin = String(raw.asin ?? '').trim().toUpperCase();
      if (asin && !/^[A-Z0-9]{10}$/.test(asin)) {
        pushFail('ASIN 需为 10 位字母数字');
        continue;
      }
      if (asin) {
        const conflict = db
          .prepare('SELECT sku FROM products WHERE store_id = ? AND asin = ?')
          .get(storeId, asin) as any;
        if (conflict && conflict.sku !== sku) {
          pushFail(`ASIN ${asin} 已被 SKU ${conflict.sku} 占用`);
          continue;
        }
      }

      valid.push({
        row: rowNo,
        kind: 'new',
        sku,
        exists: !!existing,
        asin: asin || existing?.asin || generateLocalAsin(storeId),
        newData: {
          sku,
          productType,
          title,
          brand: String(raw.brand ?? '').trim() || existing?.brand || '',
          price,
          inventory: quantity,
          category: String(raw.category ?? '').trim() || existing?.category || '未分类',
          image: String(raw.image ?? '').trim() || existing?.image || '',
          ean: String(raw.ean ?? '').trim() || existing?.ean || '',
          status,
          asin,
        },
      });
    } else if (mode === 'price_quantity') {
      const price = Number(raw.price);
      if (!Number.isFinite(price) || price < 0) {
        pushFail('售价必须为不小于 0 的数字');
        continue;
      }
      const quantity =
        raw.inventory === undefined || raw.inventory === '' ? existing.inventory : Number(raw.inventory);
      if (!Number.isInteger(quantity) || quantity < 0) {
        pushFail('库存必须为不小于 0 的整数');
        continue;
      }
      valid.push({
        row: rowNo, kind: mode, sku, exists: true, asin: existing.asin,
        price, inventory: quantity, invTitle: existing.title,
      });
    } else if (mode === 'details') {
      const patch: Record<string, string> = {};
      const title = String(raw.title ?? '').trim();
      if (title) {
        if (title.length > 200) {
          pushFail('标题长度需在 1-200 字符之间');
          continue;
        }
        patch.title = title;
      }
      const brand = String(raw.brand ?? '').trim();
      if (brand) {
        if (brand.length > 100) {
          pushFail('品牌长度不能超过 100 字符');
          continue;
        }
        patch.brand = brand;
      }
      const category = String(raw.category ?? '').trim();
      if (category) {
        if (category.length > 100) {
          pushFail('类目长度不能超过 100 字符');
          continue;
        }
        patch.category = category;
      }
      const image = String(raw.image ?? '').trim();
      if (image) {
        if (image.length > 500) {
          pushFail('图片地址过长');
          continue;
        }
        patch.image = image;
      }
      const ean = String(raw.ean ?? '').trim();
      if (ean) {
        if (ean.length > 20) {
          pushFail('EAN/UPC 长度不能超过 20 字符');
          continue;
        }
        patch.ean = ean;
      }
      if (Object.keys(patch).length === 0) {
        pushFail('未提供任何可更新的详情字段');
        continue;
      }
      valid.push({ row: rowNo, kind: mode, sku, exists: true, asin: existing.asin, patch });
    } else if (mode === 'catalog') {
      const asin = String(raw.asin ?? '').trim().toUpperCase();
      const ean = String(raw.ean ?? '').trim();
      if (!asin && !ean) {
        pushFail('缺少 ASIN 或 EAN/UPC 编码');
        continue;
      }
      if (asin && !/^[A-Z0-9]{10}$/.test(asin)) {
        pushFail('ASIN 需为 10 位字母数字');
        continue;
      }
      if (!asin && !/^[0-9]{8,14}$/.test(ean)) {
        pushFail('EAN/UPC 需为 8-14 位数字');
        continue;
      }
      const price = Number(raw.price);
      if (!Number.isFinite(price) || price < 0) {
        pushFail('售价必须为不小于 0 的数字');
        continue;
      }
      const quantity = raw.inventory === undefined || raw.inventory === '' ? 0 : Number(raw.inventory);
      if (!Number.isInteger(quantity) || quantity < 0) {
        pushFail('库存必须为不小于 0 的整数');
        continue;
      }

      // SKU 已有记录：ASIN 一致则按价格 / 库存更新（可重复导入）
      if (existing) {
        if (asin && existing.asin !== asin) {
          pushFail(`SKU ${sku} 已关联 ASIN ${existing.asin}，与表格中的 ASIN ${asin} 不一致`);
          continue;
        }
        valid.push({
          row: rowNo, kind: 'price_quantity', sku, exists: true, asin: existing.asin,
          price, inventory: quantity, invTitle: existing.title,
        });
        continue;
      }

      // 先查本地商品库，未命中且为真实模式时再查 Catalog Items API
      const matched = (
        asin
          ? db.prepare('SELECT * FROM products WHERE store_id = ? AND asin = ?').get(storeId, asin)
          : db.prepare('SELECT * FROM products WHERE store_id = ? AND ean = ?').get(storeId, ean)
      ) as any;
      if (matched) {
        pushFail(`ASIN ${matched.asin} 已在商品库中（SKU ${matched.sku}），请改用该 SKU 或「更新价格和数量」模板`);
        continue;
      }

      const remote = await findCatalogProduct(getStoreSpConfig(storeId), { asin, ean });
      if (!remote) {
        pushFail('未找到编码对应的商品（本地库与亚马逊目录均无记录）');
        continue;
      }

      const title = String(raw.title ?? '').trim() || String(remote.title || '');
      if (!title) {
        pushFail('目录商品缺少标题，请在表格中补充「标题」列');
        continue;
      }

      valid.push({
        row: rowNo,
        kind: 'new',
        sku,
        exists: false,
        asin: remote.asin,
        newData: {
          sku,
          productType: String(raw.productType ?? '').trim().toUpperCase() || 'PRODUCT',
          title,
          brand: String(raw.brand ?? '').trim() || remote.brand || '',
          price,
          inventory: quantity,
          category: String(raw.category ?? '').trim() || '未分类',
          image: String(raw.image ?? '').trim() || remote.image || '',
          ean: ean || '',
          status: 'active',
        },
      });
    } else {
      const image = String(raw.image ?? '').trim();
      if (!image) {
        pushFail('缺少主图地址');
        continue;
      }
      if (image.length > 500) {
        pushFail('图片地址过长');
        continue;
      }
      if (!/^(https?:\/\/|\/uploads\/)/.test(image)) {
        pushFail('主图需为 http(s):// 或 /uploads/ 地址');
        continue;
      }
      valid.push({ row: rowNo, kind: mode, sku, exists: true, asin: existing.asin, patch: { image } });
    }
  }

  let created = 0;
  let updated = 0;

  const upsertInventory = db.prepare(
    `INSERT INTO inventory (store_id, sku, asin, title, warehouse, afn_fulfillable, afn_reserved, afn_unsellable, age_90plus, last_30d_sales, days_of_supply, restock_suggestion)
     VALUES (?,?,?,?,?,?,0,0,0,0,0,0)
     ON CONFLICT(store_id, sku) DO UPDATE SET asin = excluded.asin, title = excluded.title, afn_fulfillable = excluded.afn_fulfillable`
  );

  db.transaction(() => {
    for (const item of valid) {
      if (item.kind === 'new') {
        const d = item.newData!;
        if (item.exists) {
          db.prepare(
            `UPDATE products SET asin = ?, product_type = ?, title = ?, brand = ?, price = ?, inventory = ?,
               category = ?, image = ?, ean = ?, status = ? WHERE store_id = ? AND sku = ?`
          ).run(
            item.asin, d.productType, d.title, d.brand, d.price, d.inventory,
            d.category, d.image, d.ean, d.status, storeId, d.sku
          );
          updated++;
        } else {
          db.prepare(
            `INSERT INTO products (store_id, asin, sku, product_type, title, image, price, bsr, category, inventory, listing_score, has_variations, ean, brand, status)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
          ).run(
            storeId, item.asin, d.sku, d.productType, d.title, d.image, d.price, 0,
            d.category, d.inventory, 0, 0, d.ean, d.brand, d.status
          );
          created++;
        }
        upsertInventory.run(storeId, d.sku, item.asin, d.title, 'FBA', d.inventory);
      } else if (item.kind === 'price_quantity') {
        db.prepare('UPDATE products SET price = ?, inventory = ? WHERE store_id = ? AND sku = ?').run(
          item.price, item.inventory, storeId, item.sku
        );
        upsertInventory.run(storeId, item.sku, item.asin, item.invTitle || '', 'FBA', item.inventory);
        updated++;
      } else {
        // details / images：仅更新表格中出现的白名单字段
        const patch = item.patch!;
        const keys = Object.keys(patch);
        db.prepare(
          `UPDATE products SET ${keys.map((key) => `${key} = ?`).join(', ')} WHERE store_id = ? AND sku = ?`
        ).run(...keys.map((key) => patch[key]), storeId, item.sku);
        updated++;
      }
    }
  })();

  return ok(
    res,
    { mode, total: rows.length, created, updated, failed },
    `导入完成（${IMPORT_MODE_LABEL[mode]}）：新增 ${created}，更新 ${updated}，失败 ${failed.length}`
  );
});

// 属性模板：真实模式读取 Product Type Definitions，演示模式返回内置常用属性
router.get('/listing-meta', async (req: AuthRequest, res, next) => {
  try {
    const payload = await getListingMeta(
      getStoreSpConfig(req.storeId!),
      String(req.query.productType || '').trim(),
      String(req.query.keyword || '').trim()
    );
    return ok(res, payload);
  } catch (e) {
    return handleSpError(e, res, next);
  }
});

// 新建 Listing：PUT /listings/2021-08-01/items/{sellerId}/{sku}
router.post('/listing', async (req: AuthRequest, res, next) => {
  const body = req.body ?? {};

  const sku = typeof body.sku === 'string' ? body.sku.trim() : '';
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(sku)) {
    return fail(res, 'SKU 只能包含字母、数字及 . _ -，长度 1-40');
  }
  const duplicated = db
    .prepare('SELECT asin FROM products WHERE store_id = ? AND sku = ?')
    .get(req.storeId!, sku);
  if (duplicated) return fail(res, `SKU ${sku} 已存在，请使用编辑功能更新已有商品`);

  const productType = typeof body.productType === 'string' ? body.productType.trim().toUpperCase() : '';
  if (!/^[A-Z0-9_]{2,40}$/.test(productType)) {
    return fail(res, 'productType 不合法，应为亚马逊商品类型名（如 PRODUCT）');
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 200) return fail(res, '标题长度需在 1-200 字符之间');

  if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price < 0) {
    return fail(res, '售价必须为不小于 0 的数字');
  }

  const quantity = body.quantity === undefined ? 0 : body.quantity;
  if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 0) {
    return fail(res, '库存必须为不小于 0 的整数');
  }

  if (body.brand !== undefined && (typeof body.brand !== 'string' || body.brand.length > 100)) {
    return fail(res, '品牌长度不能超过 100 字符');
  }
  if (body.category !== undefined && (typeof body.category !== 'string' || body.category.length > 100)) {
    return fail(res, '类目长度不能超过 100 字符');
  }
  if (
    body.attributes !== undefined &&
    (typeof body.attributes !== 'object' || body.attributes === null || Array.isArray(body.attributes))
  ) {
    return fail(res, '附加属性需为 JSON 对象');
  }

  const input: ListingInput = {
    sku,
    productType,
    title,
    brand: typeof body.brand === 'string' ? body.brand.trim() : '',
    price: body.price,
    quantity,
    category: typeof body.category === 'string' ? body.category.trim() : '',
    image: typeof body.image === 'string' ? body.image.trim() : '',
    description: typeof body.description === 'string' ? body.description.trim() : '',
    attributes: body.attributes,
  };

  try {
    const result = await createListing(req.storeId!, getStoreSpConfig(req.storeId!), input);
    return ok(res, result, result.message);
  } catch (e) {
    return handleSpError(e, res, next);
  }
});

router.get('/', (req: AuthRequest, res) => {
  const { q, status, minScore } = req.query;
  const clauses: string[] = ['store_id = ?'];
  const args: any[] = [req.storeId!];
    const qs = typeof q === 'string' ? q : '';
  if (qs) {
    clauses.push('(LOWER(title) LIKE ? OR LOWER(asin) LIKE ? OR LOWER(sku) LIKE ?)');
    const lq = `%${qs.toLowerCase()}%`;
    args.push(lq, lq, lq);
  }
  if (status) { clauses.push('status = ?'); args.push(status); }
  if (minScore) { clauses.push('listing_score >= ?'); args.push(Number(minScore)); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const rows = db.prepare(`SELECT * FROM products ${where} ORDER BY bsr ASC`).all(...args) as any[];
  ok(res, rows.map(toDto));
});

router.get('/:asin', (req: AuthRequest, res) => {
  const row = db.prepare('SELECT * FROM products WHERE store_id = ? AND asin = ?').get(req.storeId!, req.params.asin) as any;
  ok(res, row ? toDto(row) : null);
});

// 编辑商品：标题 / 售价 / 库存 / 状态；已配置凭证且已知 productType 时同步 patch 亚马逊 Listing
router.put('/:asin', async (req: AuthRequest, res, next) => {
  const asin = req.params.asin;
  const exists = db.prepare('SELECT * FROM products WHERE store_id = ? AND asin = ?').get(req.storeId!, asin) as any;
  if (!exists) return fail(res, '商品不存在', 404);

  const body = req.body ?? {};
  const updates: string[] = [];
  const args: any[] = [];

  if (body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 200) return fail(res, '标题长度需在 1-200 字符之间');
    updates.push('title = ?'); args.push(title);
  }
  if (body.price !== undefined) {
    const price = body.price;
    if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
      return fail(res, '售价必须为不小于 0 的数字');
    }
    updates.push('price = ?'); args.push(price);
  }
  if (body.inventory !== undefined) {
    const inventory = body.inventory;
    if (typeof inventory !== 'number' || !Number.isInteger(inventory) || inventory < 0) {
      return fail(res, '库存必须为不小于 0 的整数');
    }
    updates.push('inventory = ?'); args.push(inventory);
  }
  if (body.status !== undefined) {
    if (!PRODUCT_STATUS.includes(body.status)) {
      return fail(res, `状态必须是 ${PRODUCT_STATUS.join(' / ')} 之一`);
    }
    updates.push('status = ?'); args.push(body.status);
  }
  if (body.image !== undefined) {
    const image = typeof body.image === 'string' ? body.image.trim() : '';
    if (image.length > 500) return fail(res, '图片地址过长');
    updates.push('image = ?'); args.push(image);
  }

  if (updates.length === 0) return fail(res, '没有需要更新的字段');

  // 标题 / 售价变更时先同步亚马逊，成功后再落库，避免本地与平台不一致
  if ((body.title !== undefined || body.price !== undefined) && exists.product_type) {
    try {
      await patchListing(getStoreSpConfig(req.storeId!), {
        sku: exists.sku,
        productType: exists.product_type,
        title: body.title !== undefined ? String(body.title).trim() : exists.title,
        price: body.price !== undefined ? Number(body.price) : Number(exists.price),
      });
    } catch (e) {
      return handleSpError(e, res, next);
    }
  }

  db.prepare(`UPDATE products SET ${updates.join(', ')} WHERE store_id = ? AND asin = ?`).run(...args, req.storeId!, asin);
  const row = db.prepare('SELECT * FROM products WHERE store_id = ? AND asin = ?').get(req.storeId!, asin) as any;
  ok(res, toDto(row), '已保存');
});

export default router;
