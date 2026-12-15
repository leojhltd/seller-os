// 统一 API 客户端 —— 对接后端 Express + SQLite
// 约定返回格式：{ success: boolean, message: string, data: T | null }

import { useAuthStore } from '@/store/auth';

export interface ApiResp<T> {
  success: boolean;
  message: string;
  data: T | null;
}

const BASE = '/api';

// 单飞刷新：并发 401 只触发一次 /auth/refresh
let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return null;
  try {
    const res = await fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const body = (await res.json()) as ApiResp<{ token: string; refreshToken: string }>;
    if (!res.ok || !body.success || !body.data) return null;
    useAuthStore.getState().setTokens(body.data.token, body.data.refreshToken);
    return body.data.token;
  } catch {
    return null;
  }
}

async function req<T>(path: string, init?: RequestInit, retried = false): Promise<T> {
  // 自动注入 token（auth/login / auth/refresh 除外）
  const token = useAuthStore.getState().token;
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...((init?.headers as any) || {}) };
  if (token && !path.startsWith('/auth/login')) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  // 当前店铺：写入请求头，后端据此隔离数据
  const storeId = localStorage.getItem('sellersos_store');
  if (storeId && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    headers['X-Store-Id'] = storeId;
  }

  const res = await fetch(`${BASE}${path}`, { ...init, headers });

  // 401：先用 refresh token 静默续期并重试一次，失败才登出
  if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    if (!retried) {
      if (!refreshPromise) {
        refreshPromise = refreshAccessToken().finally(() => { refreshPromise = null; });
      }
      const newToken = await refreshPromise;
      if (newToken) return req<T>(path, init, true);
    }
    useAuthStore.getState().logout();
    if (!path.startsWith('/auth/me') && !path.startsWith('/health')) {
      const current = window.location.pathname;
      if (current !== '/login') window.location.href = '/login';
    }
    throw new Error('Unauthorized');
  }

  const body = (await res.json()) as ApiResp<T>;
  if (!body.success) throw new Error(body.message || `HTTP ${res.status}`);
  return body.data as T;
}

export const api = {
  get: <T>(path: string) => req<T>(path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown) =>
    req<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }),
  put: <T>(path: string, body?: unknown) =>
    req<T>(path, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    }),
  patch: <T>(path: string, body?: unknown) =>
    req<T>(path, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    }),
  del: <T>(path: string) => req<T>(path, { method: 'DELETE' }),
};

// ========== Skills ==========
export interface SkillListItem {
  id: string; title: string; scene: string; platforms: string[]; dataSources: string[];
  summary: string; description: string; steps: string[]; useFor: string[]; notUseFor: string[];
  inputs: { fields: { name: string; desc: string; required: boolean }[] };
  outputs: { fields: { name: string; desc: string; required: boolean }[] };
  author: string; stars: number; usageCount: number; updatedAt: string; tags: string[]; isPaid?: boolean;
  requiresReasoning?: boolean;
}

// 技能中心推理模型配置（API Key 只返回是否已配置）
export interface AiConfigStatus {
  enabled: boolean;
  configured: boolean;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
  hasApiKey: boolean;
  source: 'database' | 'env';
}

export interface AiConfigInput {
  enabled?: boolean;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  temperature?: number;
  maxTokens?: number;
}

export interface SkillRunStep {
  name: string;
  status: 'success' | 'failed';
  log: string;
  ms: number;
}

export interface SkillRunOutput {
  name: string;
  desc: string;
  value: string;
}

export interface SkillRun {
  id: string;
  skillId: string;
  skillTitle: string | null;
  userId: string;
  userName: string;
  status: 'success' | 'failed';
  mode: string;
  inputs: Record<string, string>;
  steps: SkillRunStep[];
  outputs: SkillRunOutput[];
  error: string | null;
  durationMs: number;
  createdAt: string;
}

export const skillsApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return api.get<SkillListItem[]>(`/skills${qs}`);
  },
  get: (id: string) => api.get<SkillListItem>(`/skills/${id}`),
  create: (payload: Partial<SkillListItem>) => api.post<{ id: string }>('/skills', payload),
  toggleStar: (id: string, userId = 'current') => api.post<{ starred: boolean }>(`/skills/${id}/star`, { userId }),
  markUsed: (id: string, userId = 'current') => api.post<{ ok: true }>(`/skills/${id}/use`, { userId }),
  run: (id: string, inputs: Record<string, string>) => api.post<SkillRun>(`/skills/${id}/run`, { inputs }),
  runs: (id: string, limit = 10) => api.get<SkillRun[]>(`/skills/${id}/runs?limit=${limit}`),
  runDetail: (runId: string) => api.get<SkillRun>(`/skills/runs/${runId}`),
  aiConfig: () => api.get<AiConfigStatus>('/skills/ai-config'),
  saveAiConfig: (payload: AiConfigInput) => api.put<AiConfigStatus>('/skills/ai-config', payload),
};

// ========== Dashboard ==========
export interface DashboardKpi {
  todaySales: { value: number; delta: number };
  todayOrders: { value: number; delta: number };
  avgAcos: { value: number; delta: number };
  inventoryDays: { value: number; delta: number };
  organicSessions: { value: number; delta: number };
  conversionRate: { value: number; delta: number };
}

export interface TrendPoint { date: string; sales: number; spend: number; orders: number }
export interface TodoItem { type: string; title: string; hint: string; level: 'urgent' | 'warning' | 'info' }

export const dashboardApi = {
  kpi: (scope?: 'all') => api.get<DashboardKpi>(`/dashboard/kpi${scope === 'all' ? '?scope=all' : ''}`),
  trend: (days = 30, scope?: 'all') =>
    api.get<TrendPoint[]>(`/dashboard/trend?days=${days}${scope === 'all' ? '&scope=all' : ''}`),
  todos: (scope?: 'all') => api.get<TodoItem[]>(`/dashboard/todos${scope === 'all' ? '?scope=all' : ''}`),
};

// ========== Products ==========
export interface Product {
  asin: string; sku: string; title: string; image: string; price: number; bsr: number; category: string;
  inventory: number; listingScore: number; hasVariations: boolean; ean: string; brand: string; status: string;
  productType?: string;
}

export interface ListingMeta {
  mode: 'demo' | 'live';
  productTypes: { name: string; displayName: string }[];
  productType: string;
  required: string[];
  properties: { name: string; title: string; type: string; required: boolean; description?: string }[];
}

export interface ListingInput {
  sku: string; productType: string; title: string; brand?: string; price: number; quantity?: number;
  category?: string; image?: string; description?: string; attributes?: Record<string, unknown>;
}

export interface ListingCreated {
  mode: 'demo' | 'live';
  sku: string;
  asin: string | null;
  asinPending?: boolean;
  listingStatus: string;
  submissionId?: string;
  issues: { code: string; message: string; attributeNames?: string[] }[];
  message: string;
}

export interface ProductImportRow {
  sku: string; asin?: string; productType?: string; title: string; brand?: string;
  price: number | string; inventory?: number | string; category?: string; image?: string; ean?: string; status?: string;
}

export type ProductImportMode = 'new' | 'price_quantity' | 'details' | 'images' | 'catalog';

export interface ProductImportResult {
  mode?: ProductImportMode;
  total: number; created: number; updated: number;
  failed: { row: number; sku: string; message: string }[];
}

// 卖家精灵选品
export interface SpriteResearchItem {
  asin: string; title: string; image: string; brand: string;
  price: number; bsr: number; rating: number; reviews: number;
  monthlySales: number; revenue: number; category: string; exists: boolean;
}

export interface SpriteResearchResult {
  enabled: boolean;
  items: SpriteResearchItem[];
  page: number;
  size: number;
  hasMore: boolean;
  message?: string;
}

export interface SpriteResearchParams {
  keyword?: string;
  marketplace?: string;
  minPrice?: string;
  maxPrice?: string;
  minRating?: string;
  page?: number;
  size?: number;
}

export const productsApi = {
  list: (params?: { q?: string; status?: string; minScore?: string }) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return api.get<Product[]>(`/products${qs}`);
  },
  get: (asin: string) => api.get<Product>(`/products/${asin}`),
  update: (asin: string, payload: { title?: string; price?: number; inventory?: number; status?: string; image?: string }) =>
    api.put<Product>(`/products/${asin}`, payload),
  listingMeta: (productType?: string, keyword?: string) => {
    const qs = new URLSearchParams();
    if (productType) qs.set('productType', productType);
    if (keyword) qs.set('keyword', keyword);
    const s = qs.toString();
    return api.get<ListingMeta>(`/products/listing-meta${s ? `?${s}` : ''}`);
  },
  createListing: (payload: ListingInput) => api.post<ListingCreated>('/products/listing', payload),
  uploadListingImage: (payload: { dataUrl: string; filename?: string }) =>
    api.post<{ url: string; size: number }>('/products/listing-image', payload),
  importProducts: (rows: ProductImportRow[], mode: ProductImportMode = 'new') =>
    api.post<ProductImportResult>('/products/import', { mode, rows }),
  research: (params: SpriteResearchParams) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return api.get<SpriteResearchResult>(`/products/research?${qs.toString()}`);
  },
  importResearch: (items: SpriteResearchItem[]) =>
    api.post<{ created: number; updated: number; failed: { asin: string; message: string }[] }>(
      '/products/research/import',
      { items }
    ),
};

// ========== Ads ==========
export interface Campaign {
  id: string; name: string; type: 'SP' | 'SB' | 'SD'; status: string;
  budget: number; spend: number; clicks: number; impressions: number;
  orders: number; sales: number; acos: number; roas: number; ctr: number; cpc: number; cvr: number;
}

export interface AdsResp {
  list: Campaign[];
  totals: { spend: number; sales: number; orders: number; clicks: number; impressions: number; weightedAcos: number };
  // 库存联动：受库存限制的活动 / 本次自动处理结果
  inventoryGuard?: {
    pausedCampaigns: { id: string; name: string; asin: string; stock: number }[];
    restrictedCampaigns: { id: string; name: string; asin: string; stock: number }[];
    disabledKeywords: number;
  };
}

// 投放关键词 / 定向（竞价挂在关键词层级，不在 Campaign 层级）
export interface AdKeyword {
  id: string; campaignId: string; text: string; matchType: string;
  bid: number; suggestedBid: number; status: string;
  impressions: number; clicks: number; spend: number;
  orders: number; sales: number; acos: number;
}

// 客户实际搜索词（Search Term Report）
export interface AdSearchTerm {
  id: string; campaignId: string; term: string; triggeredBy: string;
  impressions: number; clicks: number; spend: number;
  orders: number; sales: number; acos: number;
}

export const adsApi = {
  list: (type?: 'SP' | 'SB' | 'SD') => api.get<AdsResp>(type ? `/ads?type=${type}` : '/ads'),
  diagnose: () => api.post<any>('/ads/diagnose', {}),
  sync: () => api.post<any>('/ads/sync', {}),
  updateCampaign: (id: string, payload: { state?: string; dailyBudget?: number }) =>
    api.patch<any>(`/ads/campaigns/${id}`, payload),
  keywords: (campaignId: string) =>
    api.get<{ list: AdKeyword[] }>(`/ads/keywords?campaignId=${encodeURIComponent(campaignId)}`),
  updateKeyword: (id: string, payload: { bid?: number; status?: 'enabled' | 'disabled' }) =>
    api.patch<any>(`/ads/keywords/${id}`, payload),
  searchTerms: (campaignId: string) =>
    api.get<{ list: AdSearchTerm[] }>(`/ads/search-terms?campaignId=${encodeURIComponent(campaignId)}`),
  createKeyword: (payload: { campaignId: string; text: string; matchType: string; bid: number }) =>
    api.post<{ keyword: AdKeyword; mode: string }>('/ads/keywords', payload),
};

// ========== Inventory ==========
export interface InventoryRow {
  sku: string; asin: string; title: string; warehouse: string;
  afnFulfillable: number; afnReserved: number; afnUnsellable: number; age90plus: number;
  last30dSales: number; daysOfSupply: number; restockSuggestion: number;
  inbound: number;
}

export interface InventoryResp {
  list: InventoryRow[];
  summary: {
    totalFulfillable: number; totalReserved: number; totalUnsellable: number; totalAge90: number;
    totalInbound: number; outOfStock: number; overstocked: number;
  };
}

export interface Shipment {
  id: string; sku: string; quantity: number; status: string; note: string;
  createdAt: string; createdBy: string;
}

export const inventoryApi = {
  all: () => api.get<InventoryResp>('/inventory'),
  restock: () => api.get<any[]>('/inventory/restock'),
  createShipment: (payload: { sku: string; quantity: number; note?: string }) =>
    api.post<Shipment>('/inventory/shipments', payload),
};

// ========== Purchase（采购管理） ==========
export type PurchaseStatus = 'draft' | 'to_order' | 'to_receive' | 'completed' | 'void';
export type PurchasePaymentStatus = 'unpaid' | 'partial' | 'paid';

export interface PurchaseItem {
  id: string; poId: string; sku: string; asin: string; title: string;
  shop: string; msku: string; fnsku: string; unit: string;
  unitPrice: number; moqPrice: number; deliveryPrice: number;
  supplierQuote: number; referencePrice: number;
  quantity: number; receivedQty: number; image: string;
}

export interface PurchaseOrder {
  id: string;
  status: PurchaseStatus;
  paymentStatus: PurchasePaymentStatus;
  country: string;
  supplier: string;
  warehouse: string;
  buyer: string;
  totalAmount: number;
  totalQty: number;
  receivedQty: number;
  urgent: boolean;
  note: string;
  createdBy: string;
  createdAt: string;
  submittedAt: string | null;
  expectedAt: string | null;
  receivedAt: string | null;
  items: PurchaseItem[];
}

export interface PurchaseResp {
  list: PurchaseOrder[];
  totals: { count: number; amount: number; qty: number; receivedQty: number };
  options: {
    suppliers: string[]; warehouses: string[]; buyers: string[]; shops: string[]; countries: string[];
  };
}

export interface PurchaseQuery {
  status?: string; paymentStatus?: string; country?: string; shop?: string;
  supplier?: string; warehouse?: string; buyer?: string; urgent?: string;
  start?: string; end?: string; keyword?: string; receiptStatus?: string; poNo?: string;
}

export interface PurchaseItemInput {
  sku: string; title: string; quantity: number; unitPrice: number;
  shop?: string; msku?: string; fnsku?: string; unit?: string;
  moqPrice?: number; deliveryPrice?: number; supplierQuote?: number; referencePrice?: number;
}

export const purchaseApi = {
  list: (params?: PurchaseQuery) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params ?? {})) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const s = qs.toString();
    return api.get<PurchaseResp>(`/purchase${s ? `?${s}` : ''}`);
  },
  create: (payload: {
    supplier: string; warehouse?: string; buyer?: string; country?: string;
    urgent?: boolean; note?: string; expectedAt?: string; items: PurchaseItemInput[];
  }) => api.post<PurchaseOrder>('/purchase', payload),
  update: (id: string, payload: {
    status?: PurchaseStatus; urgent?: boolean;
    paymentStatus?: PurchasePaymentStatus; note?: string;
  }) => api.patch<PurchaseOrder>(`/purchase/${encodeURIComponent(id)}`, payload),
  receive: (id: string) => api.post<PurchaseOrder>(`/purchase/${encodeURIComponent(id)}/receive`, {}),
};

// ========== Profit ==========
export const profitApi = {
  pnl: () => api.get<any[]>('/profit/pnl'),
  calculate: (payload: { price: number; landed: number; weight: number }) =>
    api.post<any>('/profit/calculate', payload),
};

// ========== Keywords ==========
export const keywordsApi = {
  list: (intent?: string) => api.get<any[]>(intent ? `/keywords/keywords?intent=${intent}` : '/keywords/keywords'),
  competitors: () => api.get<any[]>('/keywords/competitors'),
};

// ========== Analytics ==========
export interface ProductSalesRow {
  asin: string;
  sku: string;
  title: string;
  image: string;
  price: number;
  status: string;
  storeId: string;
  storeName: string;
  ownerId: string;
  ownerName: string;
  createdAt: string;
  firstOrderAt: string;
  sales30: number;
  revenue30: number;
  available: number;
}

export interface ProductSalesResult {
  items: ProductSalesRow[];
  owners: { id: string; name: string }[];
  statuses: string[];
  summary: { products: number; units: number; revenue: number };
}

export interface ProductSalesParams {
  owner?: string;
  status?: string;
  createdFrom?: string;
  createdTo?: string;
  firstFrom?: string;
  firstTo?: string;
  scope?: string;
  salesValue?: string;
  storeScope?: string;
}

export const analyticsApi = {
  funnel: () => api.get<any>('/analytics/funnel'),
  sources: () => api.get<any[]>('/analytics/sources'),
  hourly: () => api.get<any[]>('/analytics/hourly'),
  trend: (days = 21) => api.get<any[]>(`/analytics/trend?days=${days}`),
  productSales: (params: ProductSalesParams) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return api.get<ProductSalesResult>(`/analytics/product-sales?${qs.toString()}`);
  },
};

// ========== SP-API（卖家授权与数据同步） ==========
export interface SpStatus {
  configured: boolean;
  region: string;
  marketplaceId: string;
  missing: string[];
  invalidRegion: boolean;
  tokenCached: boolean;
  storeId?: string;
  storeName?: string;
}

export interface SpMarketplace { id: string; name: string; countryCode: string }

export interface SpTestResult {
  count: number;
  region: string;
  marketplaces: SpMarketplace[];
}

export interface SpInventorySync {
  pages: number;
  fetched: number;
  updated: number;
  unmatched: number;
  marketplaceId: string;
}

export interface SpCatalogSync {
  requested: number;
  updated: number;
  failed: { asin: string; message: string }[];
}

export const spApi = {
  status: () => api.get<SpStatus>('/sp/status'),
  test: () => api.post<SpTestResult>('/sp/test'),
  syncInventory: () => api.post<SpInventorySync>('/sp/sync/inventory'),
  syncCatalog: (limit = 20) => api.post<SpCatalogSync>('/sp/sync/catalog', { limit }),
};

// ========== Stores（多店铺管理） ==========
export interface StoreItem {
  id: string;
  name: string;
  platform: string;
  region: string;
  marketplaceId: string;
  sellerId: string;
  status: 'active' | 'disabled';
  hasCredentials: boolean;
  hasAdsCredentials?: boolean;
  advertiserId?: string;
  adsLastSyncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const storesApi = {
  mine: () => api.get<StoreItem[]>('/stores/mine'),
  list: () => api.get<StoreItem[]>('/stores'),
  create: (payload: any) => api.post<StoreItem>('/stores', payload),
  update: (id: string, payload: any) => api.patch<StoreItem>(`/stores/${id}`, payload),
  remove: (id: string) => api.del<{ id: string }>(`/stores/${id}`),
  test: (id: string) => api.post<SpTestResult>(`/stores/${id}/test`),
  adsTest: (id: string) => api.post<any>(`/stores/${id}/ads-test`),
};

// ========== Auth ==========
export interface LoginResp {
  token: string;
  refreshToken: string;
  user: { id: string; username: string; name: string; role: string };
}
export interface MeResp {
  id: string; username: string; name: string; role: string; status: string; permissions: string[];
}
export const authApi = {
  login: (username: string, password: string) => api.post<LoginResp>('/auth/login', { username, password }),
  me: () => api.get<MeResp>('/auth/me'),
  changePassword: (oldPassword: string, newPassword: string) =>
    api.post<LoginResp>('/auth/change-password', { oldPassword, newPassword }),
  logout: () => api.post('/auth/logout', { refreshToken: useAuthStore.getState().refreshToken }),
};

// ========== Users（用户管理，仅 admin） ==========
export interface AppUser {
  id: string;
  username: string;
  name: string;
  role: 'admin' | 'supervisor' | 'operator' | 'finance';
  status: 'active' | 'disabled';
  storeIds: string[];
  createdAt: string;
}

export const usersApi = {
  list: () => api.get<AppUser[]>('/users'),
  create: (payload: { username: string; name: string; role: string; password: string; storeIds?: string[] }) =>
    api.post<{ id: string; storeIds: string[] }>('/users', payload),
  update: (id: string, payload: { name?: string; role?: string; status?: string; storeIds?: string[] }) =>
    api.patch<AppUser>(`/users/${id}`, payload),
  resetPassword: (id: string, password: string) =>
    api.post<{ ok: true }>(`/users/${id}/reset-password`, { password }),
};

// ========== 卖家精灵管理（仅 admin / supervisor） ==========
export interface SellerspriteStatus {
  enabled: boolean;
  hasKey: boolean;
  keyMasked: string;
  keyLength: number;
  source: string;
  baseUrl: string;
  cache: { total: number; byProvider: Record<string, number> };
  lastSyncAt: string | null;
  lastSyncResult: SyncResultLite | null;
}

interface SyncResultLite {
  enabled: boolean;
  products?: { tried: number; updated: number };
  competitors?: { tried: number; updated: number };
  keywords?: { tried: number; updated: number };
  kpiEstimates?: { tried: number; updated: number };
  errors: string[];
  durationMs: number;
}

export const sellerspriteApi = {
  status: () => api.get<SellerspriteStatus>('/sellersprite/status'),
  saveKey: (key: string) => api.post<{ saved: boolean; keyMasked: string }>('/sellersprite/save', { key }),
  clearKey: () => api.post<{ saved: boolean; cleared: boolean }>('/sellersprite/save', { key: '' }),
  sync: (opts?: { storeId?: string; marketplace?: string; skipProducts?: boolean; skipCompetitors?: boolean; skipKeywords?: boolean; skipKpi?: boolean }) =>
    api.post<SyncResultLite>('/sellersprite/sync', opts ?? {}),
  clearCache: () => api.post<{ cleared: number }>('/sellersprite/clear-cache'),
};
