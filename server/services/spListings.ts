// Listings Items API —— 新建 / 更新 Listing
// 规范：
//   PUT   /listings/2021-08-01/items/{sellerId}/{sku}?marketplaceIds=xxx
//         body: { productType, requirements: 'LISTING', attributes: {...} }
//   PATCH /listings/2021-08-01/items/{sellerId}/{sku}?marketplaceIds=xxx
//         body: { productType, patches: [{ op, path, value }] }
// 必填属性来自 Product Type Definitions API（requirements=LISTING）。
import db from '../db.js';
import { spGet, spRequest, SpApiError, SpApiNotConfiguredError, type SpConfig } from './spApiClient.js';

export interface ListingInput {
  sku: string;
  productType: string;
  title: string;
  brand?: string;
  price: number;
  quantity: number;
  category?: string;
  image?: string;
  description?: string;
  attributes?: Record<string, unknown>;
}

export interface ListingSubmission {
  mode: 'demo' | 'live';
  sku: string;
  asin: string | null;
  asinPending?: boolean;
  listingStatus: string;
  submissionId?: string;
  issues: { code: string; message: string; attributeNames?: string[] }[];
  message: string;
}

const LANGUAGE_TAG = 'en_US';
const CURRENCY = 'USD';

// 未配置凭证时走本地演示模式
export function isListingLive(cfg: SpConfig | null): boolean {
  return !!cfg && !!cfg.clientId && !!cfg.clientSecret && !!cfg.refreshToken;
}

const DEMO_PRODUCT_TYPES = [
  { name: 'PRODUCT', displayName: '通用商品（PRODUCT）' },
  { name: 'LUGGAGE', displayName: '箱包（LUGGAGE）' },
  { name: 'SHIRT', displayName: '衬衫（SHIRT）' },
  { name: 'SHOES', displayName: '鞋类（SHOES）' },
  { name: 'CELLULAR_PHONE', displayName: '手机（CELLULAR_PHONE）' },
  { name: 'HOME', displayName: '家居（HOME）' },
  { name: 'SPORTING_GOODS', displayName: '运动户外（SPORTING_GOODS）' },
  { name: 'TOYS_AND_GAMES', displayName: '玩具（TOYS_AND_GAMES）' },
];

const DEMO_PROPERTIES = [
  { name: 'item_name', title: '商品标题', type: 'array', required: true, description: 'Amazon 商品标题，通常 ≤ 200 字符' },
  { name: 'brand', title: '品牌', type: 'array', required: true, description: '品牌名称（需已完成品牌备案）' },
  { name: 'purchasable_offer', title: '售价', type: 'array', required: true, description: '含税售价、币种与站点' },
  { name: 'product_description', title: '商品描述', type: 'array', required: false, description: '商品描述文案' },
  { name: 'fulfillment_availability', title: '库存', type: 'array', required: false, description: '默认配送渠道的可售数量' },
  { name: 'main_product_image_locator', title: '主图', type: 'array', required: false, description: '主图链接，需为 Amazon 可访问的 HTTPS 地址' },
];

const DEMO_REQUIRED = DEMO_PROPERTIES.filter((p) => p.required).map((p) => p.name);

interface ResolvedAsin {
  asin: string;
  title?: string;
  brand?: string;
  image?: string;
}

interface ListingMeta {
  mode: 'demo' | 'live';
  productTypes: { name: string; displayName: string }[];
  productType: string;
  required: string[];
  properties: { name: string; title: string; type: string; required: boolean; description?: string }[];
}

function issuesOf(raw: any): ListingSubmission['issues'] {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .filter((i) => i && i.severity !== 'WARNING')
    .map((i) => ({
      code: String(i.code || ''),
      message: String(i.message || ''),
      attributeNames: Array.isArray(i.attributeNames) ? i.attributeNames : undefined,
    }));
}

function issuesText(issues: ListingSubmission['issues']): string {
  if (issues.length === 0) return '未返回具体原因';
  return issues
    .slice(0, 5)
    .map((i) => (i.attributeNames?.length ? `${i.attributeNames.join('/')}: ${i.message}` : i.message))
    .join('；');
}

// 把表单里的便捷字段组装为 Listings Items 规范的 attributes
// 用户在「附加属性」里提供的同名属性优先
function buildAttributes(input: ListingInput, marketplaceId: string): Record<string, unknown> {
  const attrs: Record<string, unknown> = { ...(input.attributes ?? {}) };

  if (input.title && attrs.item_name === undefined) {
    attrs.item_name = [{ value: input.title, language_tag: LANGUAGE_TAG, marketplace_id: marketplaceId }];
  }
  if (input.brand && attrs.brand === undefined) {
    attrs.brand = [{ value: input.brand, language_tag: LANGUAGE_TAG, marketplace_id: marketplaceId }];
  }
  if (input.description && attrs.product_description === undefined) {
    attrs.product_description = [{ value: input.description, language_tag: LANGUAGE_TAG, marketplace_id: marketplaceId }];
  }
  if (Number.isFinite(input.price) && attrs.purchasable_offer === undefined) {
    attrs.purchasable_offer = [
      {
        marketplace_id: marketplaceId,
        currency: CURRENCY,
        our_price: [{ schedule: [{ value_with_tax: input.price }] }],
      },
    ];
  }
  if (Number.isInteger(input.quantity) && attrs.fulfillment_availability === undefined) {
    attrs.fulfillment_availability = [
      { fulfillment_channel_code: 'DEFAULT', quantity: input.quantity, marketplace_id: marketplaceId },
    ];
  }
  return attrs;
}

// 亚马逊侧提交后按 SKU 反查 ASIN（Listing 可能尚未被目录收录，失败时返回 null）
async function resolveAsin(cfg: SpConfig, sku: string): Promise<ResolvedAsin | null> {
  try {
    const data = await spGet<any>(cfg, '/catalog/2022-04-01/items', {
      identifiers: sku,
      identifiersType: 'SKU',
      marketplaceIds: cfg.marketplaceId,
      includedData: 'summaries,images',
    });
    const item = data?.items?.[0];
    if (!item?.asin) return null;
    return {
      asin: String(item.asin),
      title: item.summaries?.[0]?.itemName,
      brand: item.summaries?.[0]?.brand,
      image: item.images?.[0]?.images?.[0]?.link,
    };
  } catch {
    return null;
  }
}

// 按 ASIN / EAN 查询目录商品（真实模式走 Catalog Items API）
export async function findCatalogProduct(
  cfg: SpConfig | null,
  identifiers: { asin?: string; ean?: string }
): Promise<ResolvedAsin | null> {
  if (!isListingLive(cfg)) return null;
  const live = cfg as SpConfig;
  const identifier = identifiers.asin || identifiers.ean;
  if (!identifier) return null;
  try {
    const data = await spGet<any>(live, '/catalog/2022-04-01/items', {
      identifiers: identifier,
      identifiersType: identifiers.asin ? 'ASIN' : 'EAN',
      marketplaceIds: live.marketplaceId,
      includedData: 'summaries,images',
    });
    const item = data?.items?.[0];
    if (!item?.asin) return null;
    return {
      asin: String(item.asin),
      title: item.summaries?.[0]?.itemName,
      brand: item.summaries?.[0]?.brand,
      image: item.images?.[0]?.images?.[0]?.link,
    };
  } catch {
    return null;
  }
}

export function generateLocalAsin(storeId: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    const asin =
      'B0' +
      Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    const exists = db.prepare('SELECT 1 FROM products WHERE store_id = ? AND asin = ?').get(storeId, asin);
    if (!exists) return asin;
  }
  return 'B0' + Date.now().toString(36).toUpperCase().slice(-8);
}

// 写入本地商品与库存，便于列表 / 库存 / 广告模块立即使用
function insertLocalProduct(
  storeId: string,
  input: ListingInput,
  data: { asin: string; status: string; title?: string; brand?: string; image?: string }
) {
  const title = data.title || input.title;
  const brand = data.brand || input.brand || '';
  const image = data.image || input.image || '';

  db.prepare(
    `INSERT INTO products (store_id, asin, sku, product_type, title, image, price, bsr, category, inventory, listing_score, has_variations, ean, brand, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    storeId,
    data.asin,
    input.sku,
    input.productType,
    title,
    image,
    input.price,
    0,
    input.category || '未分类',
    input.quantity,
    0,
    0,
    '',
    brand,
    data.status
  );

  db.prepare(
    `INSERT OR IGNORE INTO inventory (store_id, sku, asin, title, warehouse, afn_fulfillable, afn_reserved, afn_unsellable, age_90plus, last_30d_sales, days_of_supply, restock_suggestion)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(storeId, input.sku, data.asin, title, 'FBA', input.quantity, 0, 0, 0, 0, 0, 0);
}

// 新建 Listing：首次 PUT 即创建，SKU 已存在时为整条覆盖
export async function createListing(
  storeId: string,
  cfg: SpConfig | null,
  input: ListingInput
): Promise<ListingSubmission> {
  if (!isListingLive(cfg)) {
    const asin = generateLocalAsin(storeId);
    insertLocalProduct(storeId, input, { asin, status: 'active' });
    return {
      mode: 'demo',
      sku: input.sku,
      asin,
      listingStatus: 'ACCEPTED',
      issues: [],
      message: '演示模式：未配置 SP-API 凭证，已生成本地 ASIN 并写入商品与库存',
    };
  }

  const live = cfg as SpConfig;
  if (!live.sellerId) {
    throw new SpApiNotConfiguredError(
      'SP-API 未配置 Seller ID，无法创建 Listing。请在「店铺管理」中补充 Seller ID。'
    );
  }

  const body = {
    productType: input.productType,
    requirements: 'LISTING',
    attributes: buildAttributes(input, live.marketplaceId),
  };

  const resp = await spRequest<any>(
    live,
    'PUT',
    `/listings/2021-08-01/items/${encodeURIComponent(live.sellerId)}/${encodeURIComponent(input.sku)}`,
    { query: { marketplaceIds: live.marketplaceId }, body }
  );

  const listingStatus = String(resp?.status || 'UNKNOWN');
  const issues = issuesOf(resp?.issues);
  if (listingStatus === 'INVALID') {
    throw new SpApiError(400, 'LISTING_INVALID', `亚马逊拒绝了该 Listing：${issuesText(issues)}`, issues);
  }

  const resolved = await resolveAsin(live, input.sku);
  const asin = resolved?.asin || `PENDING-${input.sku}`;
  insertLocalProduct(storeId, input, {
    asin,
    status: resolved ? 'active' : 'inactive',
    title: resolved?.title,
    brand: resolved?.brand,
    image: resolved?.image,
  });

  return {
    mode: 'live',
    sku: input.sku,
    asin: resolved?.asin ?? null,
    asinPending: !resolved,
    listingStatus,
    submissionId: resp?.submissionId ? String(resp.submissionId) : undefined,
    issues,
    message: resolved
      ? `Listing 已提交亚马逊（${listingStatus}），ASIN ${resolved.asin}`
      : `Listing 已提交亚马逊（${listingStatus}），ASIN 待亚马逊生成，本地暂以 PENDING-${input.sku} 标记`,
  };
}

// 更新已有 Listing：仅 patch 顶层属性（Amazon 不支持嵌套 patch）
export async function patchListing(
  cfg: SpConfig | null,
  product: { sku: string; productType: string; title: string; price: number }
): Promise<{ mode: 'demo' | 'live' | 'skipped'; listingStatus?: string; submissionId?: string }> {
  if (!isListingLive(cfg)) return { mode: 'demo' };
  if (!product.productType) return { mode: 'skipped' };

  const live = cfg as SpConfig;
  if (!live.sellerId) {
    throw new SpApiNotConfiguredError(
      'SP-API 未配置 Seller ID，无法同步 Listing。请在「店铺管理」中补充 Seller ID。'
    );
  }

  const patches = [
    {
      op: 'replace',
      path: '/attributes/item_name',
      value: [{ value: product.title, language_tag: LANGUAGE_TAG, marketplace_id: live.marketplaceId }],
    },
    {
      op: 'replace',
      path: '/attributes/purchasable_offer',
      value: [
        {
          marketplace_id: live.marketplaceId,
          currency: CURRENCY,
          our_price: [{ schedule: [{ value_with_tax: product.price }] }],
        },
      ],
    },
  ];

  const resp = await spRequest<any>(
    live,
    'PATCH',
    `/listings/2021-08-01/items/${encodeURIComponent(live.sellerId)}/${encodeURIComponent(product.sku)}`,
    { query: { marketplaceIds: live.marketplaceId }, body: { productType: product.productType, patches } }
  );

  const listingStatus = String(resp?.status || 'UNKNOWN');
  const issues = issuesOf(resp?.issues);
  if (listingStatus === 'INVALID') {
    throw new SpApiError(400, 'LISTING_INVALID', `亚马逊拒绝了本次更新：${issuesText(issues)}`, issues);
  }
  return { mode: 'live', listingStatus, submissionId: resp?.submissionId };
}

// 属性模板：真实模式走 Product Type Definitions API，演示模式返回内置常用属性
export async function getListingMeta(
  cfg: SpConfig | null,
  productType: string,
  keyword: string
): Promise<ListingMeta> {
  if (!isListingLive(cfg)) {
    const kw = keyword.toLowerCase();
    const types = DEMO_PRODUCT_TYPES.filter(
      (t) => !kw || t.name.toLowerCase().includes(kw) || t.displayName.toLowerCase().includes(kw)
    );
    return {
      mode: 'demo',
      productTypes: types,
      productType: productType || 'PRODUCT',
      required: DEMO_REQUIRED,
      properties: DEMO_PROPERTIES,
    };
  }

  const live = cfg as SpConfig;
  if (!productType) {
    const data = await spGet<any>(live, '/definitions/2020-09-01/productTypes', {
      marketplaceIds: live.marketplaceId,
      keywords: keyword || undefined,
    });
    return {
      mode: 'live',
      productTypes: (data?.productTypes ?? [])
        .slice(0, 50)
        .map((t: any) => ({ name: String(t.name), displayName: String(t.displayName || t.name) })),
      productType: '',
      required: [],
      properties: [],
    };
  }

  const def = await spGet<any>(
    live,
    `/definitions/2020-09-01/productTypes/${encodeURIComponent(productType)}`,
    {
      marketplaceIds: live.marketplaceId,
      requirements: 'LISTING',
      sellerId: live.sellerId || undefined,
      locale: 'en_US',
    }
  );
  const schema = def?.schema ?? {};
  const required: string[] = Array.isArray(schema.required) ? schema.required : [];
  const props: Record<string, any> = schema.properties ?? {};
  return {
    mode: 'live',
    productTypes: [],
    productType,
    required,
    properties: Object.entries(props)
      .slice(0, 80)
      .map(([name, p]) => ({
        name,
        title: String(p?.title || name),
        type: String(p?.type || ''),
        required: required.includes(name),
        description: typeof p?.description === 'string' ? p.description.slice(0, 160) : '',
      })),
  };
}
