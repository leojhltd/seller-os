import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { encryptSecret } from './services/crypto.js';

// SQLite 数据库路径：优先 DATA_DIR（Docker/云主机挂载持久化卷），否则用系统临时目录
// 未设置 DATA_DIR 时行为与部署平台一致（重启后数据丢失，启动自动 seed 初始账号与演示数据）
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(os.tmpdir(), 'sellersos-data'));
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'sellers.db');

const db = new Database(DB_PATH);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

// 是否写入演示业务数据：生产环境默认关闭，可用 SEED_DEMO=true/false 显式覆盖
// 关闭后仅保留技能库、店铺与管理员账号，商品/广告/库存/采购等业务表为空
const SEED_DEMO = process.env.SEED_DEMO
  ? process.env.SEED_DEMO === 'true'
  : process.env.NODE_ENV !== 'production';

// ========== SCHEMA ==========
db.exec(`
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  scene TEXT NOT NULL,
  platforms TEXT NOT NULL,          -- JSON array
  data_sources TEXT NOT NULL,        -- JSON array
  summary TEXT NOT NULL,
  description TEXT NOT NULL,
  steps TEXT NOT NULL,               -- JSON array
  use_for TEXT NOT NULL,             -- JSON array
  not_use_for TEXT NOT NULL,         -- JSON array
  inputs_fields TEXT NOT NULL,       -- JSON array
  outputs_fields TEXT NOT NULL,      -- JSON array
  author TEXT NOT NULL,
  stars INTEGER NOT NULL DEFAULT 0,
  usage_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  tags TEXT NOT NULL,                -- JSON array
  is_paid INTEGER NOT NULL DEFAULT 0,
  requires_reasoning INTEGER NOT NULL DEFAULT 1  -- 1=需要 AI 推理才能产出交付物
);

CREATE TABLE IF NOT EXISTS skill_stars (
  skill_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (skill_id, user_id),
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS skill_usage_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  skill_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS skill_runs (
  id TEXT PRIMARY KEY,
  skill_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('success','failed')),
  mode TEXT NOT NULL DEFAULT 'simulated',
  inputs TEXT NOT NULL,               -- JSON object
  steps TEXT NOT NULL,                -- JSON array [{name,status,log,ms}]
  outputs TEXT NOT NULL,              -- JSON array [{name,desc,value}]
  error TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_skill_runs_skill_user ON skill_runs(skill_id, user_id, created_at DESC);

-- 全局设置（AI 推理模型配置等，API Key 加密存储）
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'amazon',
  region TEXT NOT NULL DEFAULT 'na',
  marketplace_id TEXT NOT NULL DEFAULT 'ATVPDKIKX0DER',
  seller_id TEXT NOT NULL DEFAULT '',
  sp_client_id TEXT NOT NULL DEFAULT '',
  sp_client_secret_enc TEXT NOT NULL DEFAULT '',
  sp_refresh_token_enc TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_stores (
  user_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, store_id)
);

CREATE TABLE IF NOT EXISTS products (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  product_type TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  image TEXT NOT NULL,
  price REAL NOT NULL,
  bsr INTEGER NOT NULL,
  category TEXT NOT NULL,
  inventory INTEGER NOT NULL DEFAULT 0,
  listing_score INTEGER NOT NULL DEFAULT 0,
  has_variations INTEGER NOT NULL DEFAULT 0,
  ean TEXT NOT NULL,
  brand TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  owner_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  first_order_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (store_id, asin)
);

CREATE TABLE IF NOT EXISTS campaigns (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('SP','SB','SD')),
  status TEXT NOT NULL CHECK(status IN ('enabled','paused','archived')),
  budget REAL NOT NULL DEFAULT 0,
  spend REAL NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  orders INTEGER NOT NULL DEFAULT 0,
  sales REAL NOT NULL DEFAULT 0,
  acos REAL NOT NULL DEFAULT 0,
  roas REAL NOT NULL DEFAULT 0,
  ctr REAL NOT NULL DEFAULT 0,
  cpc REAL NOT NULL DEFAULT 0,
  cvr REAL NOT NULL DEFAULT 0,
  asin TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (store_id, id)
);

-- 广告投放关键词/定向 + 单次点击竞价（bid）
CREATE TABLE IF NOT EXISTS ad_keywords (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  text TEXT NOT NULL,
  match_type TEXT NOT NULL DEFAULT 'exact',
  bid REAL NOT NULL DEFAULT 0,
  suggested_bid REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'enabled',
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  spend REAL NOT NULL DEFAULT 0,
  orders INTEGER NOT NULL DEFAULT 0,
  sales REAL NOT NULL DEFAULT 0,
  updated_at TEXT,
  PRIMARY KEY (store_id, id)
);

-- 客户实际搜索词（Search Term Report），只读；可一键添加为投放关键词
CREATE TABLE IF NOT EXISTS ad_search_terms (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  term TEXT NOT NULL,
  triggered_by TEXT NOT NULL DEFAULT '',
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  spend REAL NOT NULL DEFAULT 0,
  orders INTEGER NOT NULL DEFAULT 0,
  sales REAL NOT NULL DEFAULT 0,
  updated_at TEXT,
  PRIMARY KEY (store_id, id)
);

CREATE TABLE IF NOT EXISTS inventory (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  sku TEXT NOT NULL,
  asin TEXT NOT NULL,
  title TEXT NOT NULL,
  warehouse TEXT NOT NULL,
  afn_fulfillable INTEGER NOT NULL DEFAULT 0,
  afn_reserved INTEGER NOT NULL DEFAULT 0,
  afn_unsellable INTEGER NOT NULL DEFAULT 0,
  age_90plus INTEGER NOT NULL DEFAULT 0,
  last_30d_sales INTEGER NOT NULL DEFAULT 0,
  days_of_supply INTEGER NOT NULL DEFAULT 0,
  restock_suggestion INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (store_id, sku)
);

CREATE TABLE IF NOT EXISTS keywords (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  id TEXT NOT NULL,
  term TEXT NOT NULL,
  intent TEXT NOT NULL CHECK(intent IN ('core','longtail','competitor','brand')),
  search_vol INTEGER NOT NULL DEFAULT 0,
  cpc REAL NOT NULL DEFAULT 0,
  competition REAL NOT NULL DEFAULT 0,
  current_rank INTEGER NOT NULL DEFAULT 0,
  target_rank INTEGER NOT NULL DEFAULT 0,
  trend TEXT NOT NULL CHECK(trend IN ('up','down','flat')),
  PRIMARY KEY (store_id, id),
  UNIQUE (store_id, term)
);

CREATE TABLE IF NOT EXISTS competitors (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  asin TEXT NOT NULL,
  title TEXT NOT NULL,
  price REAL NOT NULL,
  bsr INTEGER NOT NULL,
  reviews INTEGER NOT NULL,
  rating REAL NOT NULL,
  delta_price REAL,
  delta_bsr INTEGER,
  delta_reviews INTEGER,
  PRIMARY KEY (store_id, asin)
);

CREATE TABLE IF NOT EXISTS pnl (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  month TEXT NOT NULL,
  revenue REAL NOT NULL DEFAULT 0,
  cogs REAL NOT NULL DEFAULT 0,
  ads REAL NOT NULL DEFAULT 0,
  logistics REAL NOT NULL DEFAULT 0,
  other REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (store_id, month)
);

CREATE TABLE IF NOT EXISTS trend (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  date TEXT NOT NULL,
  sales INTEGER NOT NULL,
  spend REAL NOT NULL,
  orders INTEGER NOT NULL,
  PRIMARY KEY (store_id, date)
);

CREATE TABLE IF NOT EXISTS dashboard_kpi (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  date TEXT NOT NULL,
  today_sales REAL NOT NULL,
  today_sales_delta REAL NOT NULL,
  today_orders INTEGER NOT NULL,
  today_orders_delta REAL NOT NULL,
  avg_acos REAL NOT NULL,
  avg_acos_delta REAL NOT NULL,
  inventory_days INTEGER NOT NULL,
  inventory_days_delta REAL NOT NULL,
  organic_sessions INTEGER NOT NULL,
  organic_sessions_delta REAL NOT NULL,
  conversion_rate REAL NOT NULL,
  conversion_rate_delta REAL NOT NULL,
  PRIMARY KEY (store_id, date)
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','supervisor','operator','finance')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_refresh_hash ON refresh_tokens(token_hash);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL DEFAULT 'st-default',
  sku TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','in_transit','received','cancelled')),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- 供应商
CREATE TABLE IF NOT EXISTS suppliers (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (store_id, id)
);

-- 采购单（列表按单汇总，明细挂在 purchase_order_items）
-- status：draft 待提交 / to_order 待下单 / to_receive 待收货 / completed 已完成 / void 已作废
CREATE TABLE IF NOT EXISTS purchase_orders (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','to_order','to_receive','completed','void')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK(payment_status IN ('unpaid','partial','paid')),
  country TEXT NOT NULL DEFAULT 'DE',
  supplier_name TEXT NOT NULL,
  warehouse TEXT NOT NULL DEFAULT '',
  buyer_name TEXT NOT NULL DEFAULT '',
  total_amount REAL NOT NULL DEFAULT 0,
  total_qty INTEGER NOT NULL DEFAULT 0,
  received_qty INTEGER NOT NULL DEFAULT 0,
  urgent INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  submitted_at TEXT,
  expected_at TEXT,
  received_at TEXT,
  PRIMARY KEY (store_id, id)
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  store_id TEXT NOT NULL DEFAULT 'st-default',
  id TEXT NOT NULL,
  po_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  asin TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  shop TEXT NOT NULL DEFAULT '',
  msku TEXT NOT NULL DEFAULT '',
  fnsku TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '件',
  unit_price REAL NOT NULL DEFAULT 0,
  moq_price REAL NOT NULL DEFAULT 0,
  delivery_price REAL NOT NULL DEFAULT 0,
  supplier_quote REAL NOT NULL DEFAULT 0,
  reference_price REAL NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL DEFAULT 0,
  received_qty INTEGER NOT NULL DEFAULT 0,
  image TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (store_id, id)
);

CREATE INDEX IF NOT EXISTS idx_po_items_po ON purchase_order_items(store_id, po_id);
CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_orders(store_id, status, created_at DESC);

-- 外部 API 缓存层：卖家精灵 / SP-API 等第三方 API 响应缓存
-- cache_key 约定：{provider}:{endpoint}:{hash(params)}（hash 用简单 sha1 摘要）
CREATE TABLE IF NOT EXISTS api_cache (
  cache_key TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  data TEXT NOT NULL,                -- JSON 字符串
  expires_at INTEGER NOT NULL,        -- Unix ms
  created_at INTEGER NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_api_cache_expires ON api_cache(expires_at);
CREATE INDEX IF NOT EXISTS idx_api_cache_provider ON api_cache(provider);
`);

// ========== 多店铺迁移 ==========
function hasColumn(table: string, col: string): boolean {
  try {
    return (db.prepare(`PRAGMA table_info(${table})`).all() as any[]).some((c) => c.name === col);
  } catch {
    return false;
  }
}

// 旧库（单店铺）升级为带 store_id 的复合主键结构，数据归入默认店铺
function migrateToMultiStore() {
  if (hasColumn('products', 'store_id')) {
    if (!hasColumn('shipments', 'store_id')) {
      db.exec("ALTER TABLE shipments ADD COLUMN store_id TEXT NOT NULL DEFAULT 'st-default'");
    }
    return;
  }

  console.log('[db] migrating to multi-store schema...');
  db.pragma('foreign_keys = OFF');
  const rebuild = (table: string, ddl: string, cols: string) => {
    db.exec(`ALTER TABLE ${table} RENAME TO ${table}__legacy`);
    db.exec(ddl);
    db.exec(`INSERT INTO ${table} (store_id, ${cols}) SELECT 'st-default', ${cols} FROM ${table}__legacy`);
    db.exec(`DROP TABLE ${table}__legacy`);
  };

  db.transaction(() => {
    rebuild('products', `CREATE TABLE products (
      store_id TEXT NOT NULL DEFAULT 'st-default', asin TEXT NOT NULL, sku TEXT NOT NULL, title TEXT NOT NULL,
      image TEXT NOT NULL, price REAL NOT NULL, bsr INTEGER NOT NULL, category TEXT NOT NULL,
      inventory INTEGER NOT NULL DEFAULT 0, listing_score INTEGER NOT NULL DEFAULT 0,
      has_variations INTEGER NOT NULL DEFAULT 0, ean TEXT NOT NULL, brand TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active', PRIMARY KEY (store_id, asin)
    )`, 'asin, sku, title, image, price, bsr, category, inventory, listing_score, has_variations, ean, brand, status');

    rebuild('campaigns', `CREATE TABLE campaigns (
      store_id TEXT NOT NULL DEFAULT 'st-default', id TEXT NOT NULL, name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('SP','SB','SD')),
      status TEXT NOT NULL CHECK(status IN ('enabled','paused','archived')),
      budget REAL NOT NULL DEFAULT 0, spend REAL NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0,
      impressions INTEGER NOT NULL DEFAULT 0, orders INTEGER NOT NULL DEFAULT 0, sales REAL NOT NULL DEFAULT 0,
      acos REAL NOT NULL DEFAULT 0, roas REAL NOT NULL DEFAULT 0, ctr REAL NOT NULL DEFAULT 0,
      cpc REAL NOT NULL DEFAULT 0, cvr REAL NOT NULL DEFAULT 0, PRIMARY KEY (store_id, id)
    )`, 'id, name, type, status, budget, spend, clicks, impressions, orders, sales, acos, roas, ctr, cpc, cvr');

    rebuild('inventory', `CREATE TABLE inventory (
      store_id TEXT NOT NULL DEFAULT 'st-default', sku TEXT NOT NULL, asin TEXT NOT NULL, title TEXT NOT NULL,
      warehouse TEXT NOT NULL, afn_fulfillable INTEGER NOT NULL DEFAULT 0, afn_reserved INTEGER NOT NULL DEFAULT 0,
      afn_unsellable INTEGER NOT NULL DEFAULT 0, age_90plus INTEGER NOT NULL DEFAULT 0,
      last_30d_sales INTEGER NOT NULL DEFAULT 0, days_of_supply INTEGER NOT NULL DEFAULT 0,
      restock_suggestion INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (store_id, sku)
    )`, 'sku, asin, title, warehouse, afn_fulfillable, afn_reserved, afn_unsellable, age_90plus, last_30d_sales, days_of_supply, restock_suggestion');

    rebuild('keywords', `CREATE TABLE keywords (
      store_id TEXT NOT NULL DEFAULT 'st-default', id TEXT NOT NULL, term TEXT NOT NULL,
      intent TEXT NOT NULL CHECK(intent IN ('core','longtail','competitor','brand')),
      search_vol INTEGER NOT NULL DEFAULT 0, cpc REAL NOT NULL DEFAULT 0, competition REAL NOT NULL DEFAULT 0,
      current_rank INTEGER NOT NULL DEFAULT 0, target_rank INTEGER NOT NULL DEFAULT 0,
      trend TEXT NOT NULL CHECK(trend IN ('up','down','flat')),
      PRIMARY KEY (store_id, id), UNIQUE (store_id, term)
    )`, 'id, term, intent, search_vol, cpc, competition, current_rank, target_rank, trend');

    rebuild('competitors', `CREATE TABLE competitors (
      store_id TEXT NOT NULL DEFAULT 'st-default', asin TEXT NOT NULL, title TEXT NOT NULL, price REAL NOT NULL,
      bsr INTEGER NOT NULL, reviews INTEGER NOT NULL, rating REAL NOT NULL,
      delta_price REAL, delta_bsr INTEGER, delta_reviews INTEGER, PRIMARY KEY (store_id, asin)
    )`, 'asin, title, price, bsr, reviews, rating, delta_price, delta_bsr, delta_reviews');

    rebuild('pnl', `CREATE TABLE pnl (
      store_id TEXT NOT NULL DEFAULT 'st-default', month TEXT NOT NULL,
      revenue REAL NOT NULL DEFAULT 0, cogs REAL NOT NULL DEFAULT 0, ads REAL NOT NULL DEFAULT 0,
      logistics REAL NOT NULL DEFAULT 0, other REAL NOT NULL DEFAULT 0, PRIMARY KEY (store_id, month)
    )`, 'month, revenue, cogs, ads, logistics, other');

    rebuild('trend', `CREATE TABLE trend (
      store_id TEXT NOT NULL DEFAULT 'st-default', date TEXT NOT NULL,
      sales INTEGER NOT NULL, spend REAL NOT NULL, orders INTEGER NOT NULL, PRIMARY KEY (store_id, date)
    )`, 'date, sales, spend, orders');

    rebuild('dashboard_kpi', `CREATE TABLE dashboard_kpi (
      store_id TEXT NOT NULL DEFAULT 'st-default', date TEXT NOT NULL,
      today_sales REAL NOT NULL, today_sales_delta REAL NOT NULL, today_orders INTEGER NOT NULL,
      today_orders_delta REAL NOT NULL, avg_acos REAL NOT NULL, avg_acos_delta REAL NOT NULL,
      inventory_days INTEGER NOT NULL, inventory_days_delta REAL NOT NULL,
      organic_sessions INTEGER NOT NULL, organic_sessions_delta REAL NOT NULL,
      conversion_rate REAL NOT NULL, conversion_rate_delta REAL NOT NULL, PRIMARY KEY (store_id, date)
    )`, 'date, today_sales, today_sales_delta, today_orders, today_orders_delta, avg_acos, avg_acos_delta, inventory_days, inventory_days_delta, organic_sessions, organic_sessions_delta, conversion_rate, conversion_rate_delta');

    if (!hasColumn('shipments', 'store_id')) {
      db.exec("ALTER TABLE shipments ADD COLUMN store_id TEXT NOT NULL DEFAULT 'st-default'");
    }
  })();
  db.pragma('foreign_keys = ON');
  console.log('[db] multi-store migration done');
}

// 2026-11-24 新增：Ads API 凭证字段（4 列）+ 上次同步时间
function migrateAdsCredentials() {
  const cols = ['ads_client_id', 'ads_client_secret_enc', 'ads_refresh_token_enc', 'advertiser_id', 'ads_last_synced_at'];
  let added = false;
  for (const c of cols) {
    if (!hasColumn('stores', c)) {
      db.exec(`ALTER TABLE stores ADD COLUMN ${c} TEXT NOT NULL DEFAULT ''`);
      added = true;
    }
  }
  if (added) console.log('[db] migrated ads credentials columns on stores');

  // campaigns 表：给 UPDATE 写操作加 updated_at 跟踪
  if (!hasColumn('campaigns', 'updated_at')) {
    db.exec(`ALTER TABLE campaigns ADD COLUMN updated_at TEXT`);
    // 回填 seed 数据一个初始时间，避免 null
    db.prepare("UPDATE campaigns SET updated_at = ? WHERE updated_at IS NULL").run(new Date().toISOString());
    console.log('[db] migrated campaigns.updated_at');
  }
}

// 2026-11-25 新增：products.product_type（Listings Items API 的 productType）
function migrateProductType() {
  if (!hasColumn('products', 'product_type')) {
    db.exec("ALTER TABLE products ADD COLUMN product_type TEXT NOT NULL DEFAULT ''");
    console.log('[db] migrated products.product_type');
  }
}

// 2026-11-25 新增：skills.requires_reasoning（是否需要 AI 推理）
function migrateSkillReasoning() {
  if (!hasColumn('skills', 'requires_reasoning')) {
    db.exec('ALTER TABLE skills ADD COLUMN requires_reasoning INTEGER NOT NULL DEFAULT 1');
    console.log('[db] migrated skills.requires_reasoning');
  }
}

// 2026-11-26 新增：商品销量筛查所需的 Listing 负责人 / 创建时间 / 首单时间
function migrateProductAnalyticsFields() {
  if (!hasColumn('products', 'owner_id')) {
    db.exec("ALTER TABLE products ADD COLUMN owner_id TEXT NOT NULL DEFAULT ''");
    console.log('[db] migrated products.owner_id');
  }
  if (!hasColumn('products', 'created_at')) {
    db.exec("ALTER TABLE products ADD COLUMN created_at TEXT NOT NULL DEFAULT ''");
    console.log('[db] migrated products.created_at');
  }
  if (!hasColumn('products', 'first_order_at')) {
    db.exec("ALTER TABLE products ADD COLUMN first_order_at TEXT NOT NULL DEFAULT ''");
    console.log('[db] migrated products.first_order_at');
  }

  // 新插入的商品自动补创建时间（种子数据在触发器创建前写入，由下方回填处理）
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_products_created_at
    AFTER INSERT ON products
    WHEN NEW.created_at = ''
    BEGIN
      UPDATE products
      SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE store_id = NEW.store_id AND asin = NEW.asin;
    END;
  `);

  const rows = db
    .prepare("SELECT store_id, asin, sku, owner_id, created_at, first_order_at FROM products WHERE created_at = '' OR owner_id = ''")
    .all() as { store_id: string; asin: string; sku: string; owner_id: string; created_at: string; first_order_at: string }[];
  if (!rows.length) return;

  const owners = (db.prepare("SELECT id FROM users WHERE role IN ('admin','supervisor','operator') ORDER BY id").all() as { id: string }[]).map((u) => u.id);
  const sales = new Map<string, number>();
  for (const r of db.prepare('SELECT sku, last_30d_sales FROM inventory').all() as { sku: string; last_30d_sales: number }[]) {
    sales.set(r.sku, r.last_30d_sales);
  }

  const upd = db.prepare('UPDATE products SET owner_id = ?, created_at = ?, first_order_at = ? WHERE store_id = ? AND asin = ?');
  const DAY = 86400000;
  const now = Date.now();
  for (const r of rows) {
    const hash = [...r.asin].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    const createdAt = r.created_at || new Date(now - (60 + (hash % 300)) * DAY).toISOString();
    const sales30 = sales.get(r.sku) ?? 0;
    const firstOrderAt = r.first_order_at || (sales30 > 0 ? new Date(new Date(createdAt).getTime() + (5 + (hash % 25)) * DAY).toISOString() : '');
    const ownerId = r.owner_id || (owners.length ? owners[hash % owners.length] : '');
    upd.run(ownerId, createdAt, firstOrderAt, r.store_id, r.asin);
  }
  console.log(`[db] backfilled analytics fields for ${rows.length} products`);
}

// campaigns.asin：广告 ↔ 产品库存联动所需（老库补列 + 幂等回填）
function migrateCampaignAsin() {
  if (!hasColumn('campaigns', 'asin')) {
    db.exec("ALTER TABLE campaigns ADD COLUMN asin TEXT NOT NULL DEFAULT ''");
    console.log('[db] migrated campaigns.asin');
  }
  // 只回填空值，不覆盖已有值
  const map: Record<string, string> = {
    c1: 'B0ABC12345', c2: 'B0MNO33333', c3: 'B0GHI11111', c4: 'B0YZA77777',
    c5: 'B0VWX66666', c6: 'B0PQR44444', c7: 'B0ABC12345', c8: 'B0JKL22222',
    c9: 'B0STU55555', c10: 'B0DEF67890', c11: 'B0BCD88888', c12: 'B0PQR44444',
  };
  const upd = db.prepare(
    "UPDATE campaigns SET asin = ? WHERE store_id = 'st-default' AND id = ? AND (asin IS NULL OR asin = '')"
  );
  for (const [id, asin] of Object.entries(map)) upd.run(asin, id);
}

// 默认店铺：优先使用 .env 中的单套凭证（仅首次迁入）
function ensureDefaultStore() {
  const now = new Date().toISOString();
  const region = (process.env.SP_API_REGION || 'na').trim().toLowerCase();
  const marketplaceId = (process.env.SP_API_MARKETPLACE_ID || 'ATVPDKIKX0DER').trim();

  const exists = db.prepare('SELECT id FROM stores WHERE id = ?').get('st-default');
  if (!exists) {
    db.prepare(`INSERT INTO stores (id, name, platform, region, marketplace_id, seller_id, sp_client_id, sp_client_secret_enc, sp_refresh_token_enc, status, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      'st-default', '默认店铺（US）', 'amazon', region, marketplaceId,
      (process.env.SP_API_SELLER_ID || '').trim(), '', '', '', 'active', now, now,
    );
    console.log('[db] seeded default store');
  }

  const store = db.prepare('SELECT * FROM stores WHERE id = ?').get('st-default') as any;
  const clientId = (process.env.SP_API_CLIENT_ID || '').trim();
  if (store && !store.sp_client_id && clientId) {
    db.prepare('UPDATE stores SET sp_client_id = ?, sp_client_secret_enc = ?, sp_refresh_token_enc = ?, updated_at = ? WHERE id = ?').run(
      clientId,
      encryptSecret((process.env.SP_API_CLIENT_SECRET || '').trim()),
      encryptSecret((process.env.SP_API_REFRESH_TOKEN || '').trim()),
      new Date().toISOString(),
      'st-default',
    );
    console.log('[db] imported SP-API credentials from env into default store');
  }
}

// 所有用户默认拥有默认店铺访问权（管理员本身可访问全部）
function ensureUserStores() {
  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO user_stores (user_id, store_id, created_at) SELECT id, 'st-default', ? FROM users").run(now);
}

// ========== SEED ==========
function seed() {
  const count = db.prepare('SELECT COUNT(*) as c FROM skills').get() as { c: number };
  if (count.c > 0) return;

  const now = new Date().toISOString();

  const skillsSeed = [
    { id: 'sk-001', title: 'Amazon ACOS 诊断与优化', scene: 'ads', platforms: ['amazon-us','amazon-uk','amazon-de'], data_sources: ['ads-api','sp-api'], summary: '拉取 30 天 SP/SB/SD 报告，计算 CTR/CPC/CVR/ROAS/TACOS，对比 Benchmark，输出单变量优化实验。', description: '## ACOS 诊断\n\n自动对账广告花费与归因销售，区分关键词、商品投放、受众和竞价策略贡献。', steps: ['导入 Amazon Ads 报告','系统自动匹配账户盈亏平衡 ACOS','分维度计算 CTR/CPC/CVR/ROAS','对比 Benchmark 百分位','生成单变量优化建议'], use_for: ['ACOS 太高','广告亏损','CTR/CVR 异常'], not_use_for: ['全新活动结构','批量无审核改动'], inputs: [{ name: 'searchTermReport.csv', desc: '搜索词报告', required: true }], outputs: [{ name: 'optimizationPlan.md', desc: '优化清单', required: true }], author: 'Bruce', stars: 42, usage_count: 1286, updated_at: '2026-11-18', tags: ['acos','ads'], is_paid: 0 },
    { id: 'sk-002', title: '选品蓝海快筛', scene: 'research', platforms: ['amazon-us'], data_sources: ['seller-sprite','sif'], summary: '输入核心关键词，返回搜索量、供需比、价格带、评论密度，5 分钟判断蓝海。', description: '## 蓝海快筛\n\n综合搜索量增长率、卖家数、评论集中度打分。', steps: ['输入核心关键词','拉取 SIF 数据','计算供需比','输出蓝海评分'], use_for: ['新品选品','找蓝海'], not_use_for: ['深度机会评估'], inputs: [{ name: 'keyword', desc: '种子关键词', required: true }], outputs: [{ name: 'score', desc: '1-5 分', required: true }], author: 'Leo', stars: 36, usage_count: 912, updated_at: '2026-11-15', tags: ['product','research'], is_paid: 1 },
    { id: 'sk-003', title: 'Listing 质量分与修复', scene: 'listing', platforms: ['amazon-us','amazon-uk','amazon-jp'], data_sources: ['sp-api'], summary: '检查标题/五点/描述/A+ 的字符数与关键词覆盖，给出修复清单。', description: '## Listing 质量评分\n\n按 Amazon A9 信号维度打分。', steps: ['输入 ASIN 列表','调用 SP-API','按维度打分','输出修复建议'], use_for: ['Listing 怎么优化','转化率低'], not_use_for: ['全新 Listing 撰写'], inputs: [{ name: 'asins', desc: 'ASIN 列表', required: true }], outputs: [{ name: 'fixes', desc: '修复清单', required: true }], author: 'Pikka', stars: 28, usage_count: 745, updated_at: '2026-11-10', tags: ['listing'], is_paid: 0 },
    { id: 'sk-004', title: '关键词调研与意图分组', scene: 'keywords', platforms: ['amazon-us'], data_sources: ['seller-sprite','sif'], summary: '反查竞品 ASIN 关键词，按意图分组，可直接导出到广告活动。', description: '## 关键词分组\n\n基于亚马逊搜索建议和竞品词频。', steps: ['输入 3-5 竞品 ASIN','反查所有关键词','聚类 + 意图识别','导出 CSV'], use_for: ['新品关键词','关键词太多'], not_use_for: ['搜索词报告处理'], inputs: [{ name: 'competitorAsins', desc: '竞品 ASIN', required: true }], outputs: [{ name: 'groups.csv', desc: '分组表', required: true }], author: 'Chen', stars: 31, usage_count: 689, updated_at: '2026-11-08', tags: ['keywords'], is_paid: 0 },
    { id: 'sk-005', title: 'FBA 补货建议', scene: 'supply', platforms: ['amazon-us'], data_sources: ['sp-api'], summary: '基于销量趋势 + 备货周期 + 在途库存，自动计算建议补货量。', description: '## 智能补货', steps: ['同步 FBA 库存','读取销量趋势','输入备货周期','计算建议补货'], use_for: ['补货订多少','怕断货'], not_use_for: ['工厂产能规划'], inputs: [{ name: 'leadTimeDays', desc: '备货周期', required: true }], outputs: [{ name: 'restockPlan', desc: '补货计划', required: true }], author: 'Zhang', stars: 25, usage_count: 540, updated_at: '2026-11-12', tags: ['inventory'], is_paid: 0 },
    { id: 'sk-006', title: 'FBA/FBM 利润测算', scene: 'profit', platforms: ['amazon-us'], data_sources: ['manual'], summary: '输入售价、采购、头程、佣金、FBA 费 → 实时算毛利，对比两种模式。', description: '## 利润计算器', steps: ['填写成本参数','选择 FBA 尺寸','自动计算费用','对比两种模式'], use_for: ['利润率怎么算','FBA 和 FBM 哪个划算'], not_use_for: ['年度财务报表'], inputs: [{ name: 'price', desc: '售价', required: true }], outputs: [{ name: 'waterfall', desc: '瀑布图', required: true }], author: 'Wang', stars: 34, usage_count: 1023, updated_at: '2026-11-05', tags: ['profit'], is_paid: 0 },
    { id: 'sk-007', title: '广告搜索词报告 Pivot', scene: 'ads', platforms: ['amazon-us'], data_sources: ['ads-api'], summary: '把搜索词报告透视到 ASIN 维度，找出零转化花费和高价值关键词。', description: '## 搜索词 Pivot', steps: ['导入报告','透视到 ASIN','识别零转化词','生成动作清单'], use_for: ['广告费花在哪','哪些词该否定'], not_use_for: ['自动执行否定'], inputs: [{ name: 'report.csv', desc: '搜索词报告', required: true }], outputs: [{ name: 'actions.md', desc: '清单', required: true }], author: 'Bruce', stars: 22, usage_count: 470, updated_at: '2026-11-02', tags: ['ads'], is_paid: 0 },
    { id: 'sk-008', title: '有机排名打法', scene: 'keywords', platforms: ['amazon-us'], data_sources: ['seller-sprite','sp-api'], summary: 'CTR 基准 → SB 顶部 → SP 排名活动 → 站外引流完整方案。', description: '## 排名打法', steps: ['设定目标关键词','基准 CTR/CVR','SB 顶部抢位','SP 排名活动','站外邮件引流'], use_for: ['关键词排名打上去','自然排名不动'], not_use_for: ['操纵评论'], inputs: [{ name: 'keyword', desc: '目标关键词', required: true }], outputs: [{ name: 'plan.md', desc: '执行计划', required: true }], author: 'Chen', stars: 19, usage_count: 325, updated_at: '2026-10-28', tags: ['ranking'], is_paid: 0 },
    { id: 'sk-009', title: '变体 Listing 搭建', scene: 'listing', platforms: ['amazon-us','amazon-uk','amazon-jp'], data_sources: ['manual'], summary: '正确选择变体主题，生成子体 SKU/EAN 映射。', description: '## 父子变体 SOP', steps: ['选择变体主题','命名子体属性','分配 EAN/UPC','保存验证'], use_for: ['怎么加变体','父子体怎么建'], not_use_for: ['合并/拆分变体'], inputs: [{ name: 'variationTheme', desc: '主题', required: true }], outputs: [{ name: 'fillSheet', desc: '填写表', required: true }], author: 'Xie', stars: 16, usage_count: 298, updated_at: '2026-10-23', tags: ['listing','variation'], is_paid: 0 },
    { id: 'sk-010', title: '供应商直发 FBA 货件计划', scene: 'supply', platforms: ['amazon-us'], data_sources: ['manual'], summary: '工厂直发亚马逊仓的完整货件计划：箱规、FNSKU、头程报价。', description: '## 工厂直发 FBA', steps: ['收集箱规','创建货件','打印 FNSKU','贴标装箱','头程发运'], use_for: ['供应商直发 FBA'], not_use_for: ['货代下单'], inputs: [{ name: 'cartons', desc: '箱规', required: true }], outputs: [{ name: 'shipmentPlan', desc: '货件计划', required: true }], author: 'Zhang', stars: 14, usage_count: 256, updated_at: '2026-10-16', tags: ['fba'], is_paid: 0 },
    { id: 'sk-011', title: '账号健康日巡检', scene: 'compliance', platforms: ['amazon-us'], data_sources: ['sp-api'], summary: '每天自动检查 ODR、迟发率、取消率、政策违规。', description: '## 账号健康监控', steps: ['拉取绩效指标','比对阈值','标记异常','推送告警'], use_for: ['账号健康看哪里','怕被封'], not_use_for: ['申诉撰写'], inputs: [{ name: 'accountId', desc: '账号', required: true }], outputs: [{ name: 'dailyReport', desc: '巡检报告', required: true }], author: 'Li', stars: 20, usage_count: 612, updated_at: '2026-11-17', tags: ['compliance'], is_paid: 0 },
    { id: 'sk-012', title: '销售趋势诊断', scene: 'analytics', platforms: ['amazon-us'], data_sources: ['sp-api'], summary: '自动拆分销售波动是来自流量、转化、价格还是库存。', description: '## 销售下降归因', steps: ['选时间范围','拉 Traffic/CVR/Price','归因分析','输出结论'], use_for: ['销量掉了','流量少了'], not_use_for: ['预测未来销量'], inputs: [{ name: 'dateRange', desc: '时间范围', required: true }], outputs: [{ name: 'diagnosis', desc: '归因报告', required: true }], author: 'Zhao', stars: 26, usage_count: 580, updated_at: '2026-11-14', tags: ['analytics'], is_paid: 0 },
    { id: 'sk-013', title: '广告起始竞价建议', scene: 'ads', platforms: ['amazon-us'], data_sources: ['manual'], summary: '目标 ACOS / 售价 / CVR 反推起始竞价和策略。', description: '## 起始竞价反推', steps: ['输入目标 ACOS','输入售价和 CVR','反推 bid','选竞价策略'], use_for: ['起始竞价怎么定','没曝光怎么办'], not_use_for: ['批量调 bid'], inputs: [{ name: 'targetAcos', desc: '目标 ACOS', required: true }], outputs: [{ name: 'bid', desc: '建议竞价', required: true }], author: 'Pikka', stars: 15, usage_count: 398, updated_at: '2026-10-20', tags: ['ads','bid'], is_paid: 0 },
    { id: 'sk-014', title: 'AI 生成主图变体', scene: 'ai', platforms: ['amazon-us'], data_sources: ['manual'], summary: '从搜索词挖掘点击假设 → AI 生成合规图 → MYE 验证。', description: '## 主图 AI 迭代', steps: ['挖掘点击假设','AI 生成变体','合规检查','A/B 测试'], use_for: ['主图怎么优化','点击率低'], not_use_for: ['误导性图片'], inputs: [{ name: 'productPhoto', desc: '产品图', required: true }], outputs: [{ name: 'variants', desc: '变体集合', required: true }], author: 'Xie', stars: 18, usage_count: 210, updated_at: '2026-11-01', tags: ['ai','image'], is_paid: 0 },
    { id: 'sk-015', title: '库存库龄分析', scene: 'supply', platforms: ['amazon-us'], data_sources: ['sp-api'], summary: '识别 >90 天滞销库存，计算仓储费 vs 清仓折扣平衡点。', description: '## 滞销库存处理', steps: ['读取库龄','标记 >90 天','计算仓储费','方案对比'], use_for: ['过期库存','滞销库存'], not_use_for: ['新品备货'], inputs: [{ name: 'inventoryReport', desc: '库存报告', required: true }], outputs: [{ name: 'plan', desc: '清仓方案', required: true }], author: 'Zhang', stars: 13, usage_count: 180, updated_at: '2026-10-25', tags: ['inventory'], is_paid: 0 },
    { id: 'sk-016', title: 'P&L 月度报表', scene: 'profit', platforms: ['amazon-us'], data_sources: ['sp-api','manual'], summary: '自动合并收入、COGS、广告费、物流费，生成站点级 P&L。', description: '## 月度 P&L', steps: ['选择月份','拉收入/费用','匹配 COGS','生成报表'], use_for: ['月度利润','各个站点赚多少'], not_use_for: ['税务申报'], inputs: [{ name: 'month', desc: '月份', required: true }], outputs: [{ name: 'pnl.xlsx', desc: '报表', required: true }], author: 'Wang', stars: 21, usage_count: 342, updated_at: '2026-11-03', tags: ['pnl'], is_paid: 0 },
    { id: 'sk-017', title: 'ACOS 竞价降阶梯方案', scene: 'ads', platforms: ['amazon-us'], data_sources: ['ads-api'], summary: '按 ACOS 比例分阶梯降竞价，每次只动一个变量。', description: '## 阶梯降 ACOS', steps: ['排序高 ACOS 词','分阶梯','每周降 10-15%','7 天验证'], use_for: ['ACOS 太高怎么降','广告太烧钱'], not_use_for: ['新品冷启动期'], inputs: [{ name: 'currentAcos', desc: '当前 ACOS', required: true }], outputs: [{ name: 'schedule', desc: '时间表', required: true }], author: 'Pikka', stars: 17, usage_count: 289, updated_at: '2026-10-29', tags: ['ads','acos'], is_paid: 0 },
    { id: 'sk-018', title: '机会探测器 Niche 评估', scene: 'research', platforms: ['amazon-us'], data_sources: ['sp-api'], summary: '解读 Opportunity Explorer 数据：搜索量、增长、点击份额、卖家密度。', description: '## Niche 机会评估', steps: ['进入 Opportunity Explorer','定位类目','读数据指标','决策'], use_for: ['商机探测器怎么用','细分市场数据'], not_use_for: ['跳过合规检查'], inputs: [{ name: 'nicheKeyword', desc: '细分关键词', required: true }], outputs: [{ name: 'verdict', desc: 'Go/Hold', required: true }], author: 'Chen', stars: 24, usage_count: 401, updated_at: '2026-11-18', tags: ['research'], is_paid: 0 },
  ];

  const insertSkill = db.prepare(`
    INSERT INTO skills (id, title, scene, platforms, data_sources, summary, description, steps, use_for, not_use_for, inputs_fields, outputs_fields, author, stars, usage_count, updated_at, tags, is_paid)
    VALUES (@id, @title, @scene, @platforms, @data_sources, @summary, @description, @steps, @use_for, @not_use_for, @inputs, @outputs, @author, @stars, @usage_count, @updated_at, @tags, @is_paid)
  `);
  for (const s of skillsSeed) {
    insertSkill.run({
      ...s,
      platforms: JSON.stringify(s.platforms),
      data_sources: JSON.stringify(s.data_sources),
      steps: JSON.stringify(s.steps),
      use_for: JSON.stringify(s.use_for),
      not_use_for: JSON.stringify(s.not_use_for),
      inputs: JSON.stringify(s.inputs),
      outputs: JSON.stringify(s.outputs),
      tags: JSON.stringify(s.tags),
    });
  }

  if (!SEED_DEMO) {
    console.log('[db] SEED_DEMO=false，跳过演示业务数据（商品/广告/库存/采购等）');
    return;
  }

  // 商品主图：由文生图服务生成，避免外链失效
  const img = (prompt: string) =>
    `https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=${encodeURIComponent(prompt)}&image_size=square`;

  const productsSeed = [
    ['B0ABC12345','HF-CORE-BLK-L','HydraFlex 高强度可调节哑铃 20kg 套装 - 黑色',img('black adjustable dumbbell set 20kg product photo studio white background'),89.99,124,'Sports & Outdoors',234,87,1,'6971234567890','HydraFlex','active'],
    ['B0DEF67890','HF-CORE-BLK-M','HydraFlex 高强度可调节哑铃 15kg 套装 - 黑色',img('pair of black adjustable dumbbells 15kg product photo white background'),69.99,198,'Sports & Outdoors',0,82,1,'6971234567889','HydraFlex','active'],
    ['B0GHI11111','BR-TOOTH-WHT','BrightSmile 声波电动牙刷 - 珍珠白',img('white sonic electric toothbrush with charging base product photo white background'),39.99,56,'Health & Household',512,92,1,'6979876543210','BrightSmile','active'],
    ['B0JKL22222','BR-TOOTH-BLK','BrightSmile 声波电动牙刷 - 曜石黑',img('black sonic electric toothbrush product photo white background'),39.99,88,'Health & Household',178,91,1,'6979876543211','BrightSmile','active'],
    ['B0MNO33333','CO-KETTLE-1.8L','ChefOne 玻璃电热水壶 1.8L',img('clear glass electric kettle 1.8 liter product photo white background'),34.99,412,'Kitchen & Dining',45,68,0,'6975544332211','ChefOne','suppressed'],
    ['B0PQR44444','CO-PAN-28CM','ChefOne 不粘平底锅 28cm',img('black nonstick frying pan 28cm product photo white background'),29.99,678,'Kitchen & Dining',389,85,1,'6975544332212','ChefOne','active'],
    ['B0STU55555','SO-PILLOW-QUEEN','SleepOrtho 记忆棉颈椎枕 Queen',img('white memory foam contour neck pillow product photo white background'),49.99,234,'Home & Kitchen',0,78,0,'6973322114455','SleepOrtho','active'],
    ['B0VWX66666','SO-MATTRESS-TWIN','SleepOrtho 凝胶记忆棉床垫 Twin 10"',img('gel memory foam twin mattress product photo light background'),329.99,89,'Home & Kitchen',22,94,1,'6973322114456','SleepOrtho','active'],
    ['B0YZA77777','TR-BACKPACK-30L','TrailPeak 徒步背包 30L',img('olive green hiking backpack 30 liter product photo white background'),59.99,345,'Sports & Outdoors',156,80,1,'6977766554433','TrailPeak','active'],
    ['B0BCD88888','TR-TENT-4P','TrailPeak 户外帐篷 4人',img('four person camping tent product photo outdoor neutral background'),179.99,156,'Sports & Outdoors',34,88,0,'6977766554434','TrailPeak','inactive'],
  ];
  const insP = db.prepare('INSERT INTO products (asin, sku, title, image, price, bsr, category, inventory, listing_score, has_variations, ean, brand, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
  for (const r of productsSeed) insP.run(...r);

  // id, name, type, status, budget, spend, clicks, impressions, orders, sales, acos, roas, ctr, cpc, cvr
  const campaignsSeed = [
    // SP: 6 条 · 覆盖健康 / 高 ACOS / 零转化 / 竞品词 / 品牌防御 / 长尾
    ['c1','HF-Adjustable-Dumbbell-SP','SP','enabled',150,142.35,982,18450,41,2986.32,4.77,20.98,5.32,0.145,4.17],
    ['c2','CO-Kettle-Auto-SP','SP','enabled',60,58.34,342,8920,5,174.95,33.3,3.0,3.83,0.17,1.46],
    ['c3','Brand-Defense-SP-Toothbrush','SP','enabled',80,78.9,224,6300,0,0,0,0,3.56,0.352,0],
    ['c4','TR-Backpack-Competitor-SP','SP','enabled',90,87.56,412,9830,11,659.89,13.27,7.54,4.19,0.213,2.67],
    ['c5','SO-Mattress-Organic-SP','SP','enabled',220,215.88,612,14200,16,5412.77,3.99,25.07,4.31,0.353,2.61],
    ['c6','CO-Pan-Discount-SP','SP','archived',0,189.22,1890,42300,42,1214.24,15.58,6.42,4.47,0.1,2.22],
    // SB: 3 条 · 搜索顶部 / 图片 / 视频
    ['c7','HF-Dumbbell-TopSearch-SB','SB','enabled',60,58.8,245,10200,11,967.2,6.08,16.45,2.4,0.24,4.49],
    ['c8','BR-Toothbrush-Lifestyle-SB','SB','enabled',100,97.3,312,14800,14,1234.6,7.88,12.69,2.11,0.312,4.49],
    ['c9','SO-Pillow-Video-SB','SB','paused',50,0,0,0,0,0,0,0,0,0,0],
    // SD: 3 条 · 商品定向 / 竞品 ASIN / 品类防御
    ['c10','HF-Dumbbell-SD-ASIN-Target','SD','enabled',70,66.5,218,7200,8,532.4,12.49,8.01,3.03,0.305,3.67],
    ['c11','TR-Tent-SD-Competitor-ASINs','SD','enabled',80,78.15,304,9100,7,412.6,18.94,5.28,3.34,0.257,2.3],
    ['c12','CO-Kitchen-SD-Category-Defense','SD','enabled',120,118.44,452,12600,19,1714.22,6.91,14.47,3.59,0.262,4.2],
  ];
  const insC = db.prepare('INSERT INTO campaigns (id, name, type, status, budget, spend, clicks, impressions, orders, sales, acos, roas, ctr, cpc, cvr) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  for (const r of campaignsSeed) insC.run(...r);

  const invSeed = [
    ['HF-CORE-BLK-L','B0ABC12345','HydraFlex 哑铃 20kg 黑 L','ONT8',234,18,6,12,156,45,800],
    ['HF-CORE-BLK-M','B0DEF67890','HydraFlex 哑铃 15kg 黑 M','ONT8',0,0,0,0,98,0,500],
    ['BR-TOOTH-WHT','B0GHI11111','BrightSmile 电动牙刷 白','LAX9',512,42,11,45,328,47,1200],
    ['BR-TOOTH-BLK','B0JKL22222','BrightSmile 电动牙刷 黑','LAX9',178,15,3,8,186,29,800],
    ['CO-KETTLE-1.8L','B0MNO33333','ChefOne 电水壶 1.8L','SMF3',45,4,0,0,22,61,200],
    ['CO-PAN-28CM','B0PQR44444','ChefOne 平底锅 28cm','SMF3',389,28,8,22,145,80,400],
    ['SO-PILLOW-QUEEN','B0STU55555','SleepOrtho 颈椎枕 Queen','IND9',0,0,0,0,67,0,400],
    ['SO-MATTRESS-TWIN','B0VWX66666','SleepOrtho 床垫 Twin 10"','IND9',22,6,0,0,18,36,80],
    ['TR-BACKPACK-30L','B0YZA77777','TrailPeak 徒步背包 30L','BWI2',156,12,4,0,78,60,400],
    ['TR-TENT-4P','B0BCD88888','TrailPeak 帐篷 4人','BWI2',34,3,0,15,12,102,100],
  ];
  const insI = db.prepare('INSERT INTO inventory (sku, asin, title, warehouse, afn_fulfillable, afn_reserved, afn_unsellable, age_90plus, last_30d_sales, days_of_supply, restock_suggestion) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  for (const r of invSeed) insI.run(...r);

  const kwSeed = [
    ['k1','adjustable dumbbells 20kg','core',82000,0.42,0.85,12,5,'up'],
    ['k2','portable dumbbell set','longtail',18000,0.28,0.55,8,3,'up'],
    ['k3','bowflex dumbbells alternative','competitor',12000,0.52,0.65,14,6,'flat'],
    ['k4','hydraflex adjustable weight','brand',5200,0.18,0.3,2,1,'up'],
    ['k5','home workout equipment men','longtail',24000,0.35,0.72,22,8,'down'],
    ['k6','electric toothbrush sonic','core',145000,0.38,0.9,18,8,'up'],
    ['k7','sonicare replacement','competitor',38000,0.45,0.82,32,12,'flat'],
    ['k8','memory foam pillow neck support','core',68000,0.32,0.78,15,6,'up'],
    ['k9','gel mattress topper twin','longtail',22000,0.28,0.6,26,10,'up'],
    ['k10','camping backpack waterproof 30l','core',41000,0.3,0.75,19,7,'up'],
  ];
  const insK = db.prepare('INSERT INTO keywords (id, term, intent, search_vol, cpc, competition, current_rank, target_rank, trend) VALUES (?,?,?,?,?,?,?,?,?)');
  for (const r of kwSeed) insK.run(...r);

  const cmpSeed = [
    ['B07XYZ1234','Bowflex SelectTech 552',429.0,23,12400,4.6,null,-3,null],
    ['B08ABC5678','NordicTrack Adjustable Dumbbells',349.99,56,3200,4.4,-10,null,null],
    ['B09DEF9012','YETI Adjustable Weight Set',299.99,89,890,4.3,null,null,null],
    ['B05GHI3456','Philips Sonicare ProtectiveClean',69.99,18,28900,4.5,null,2,null],
    ['B06JKL7890','Oral-B iO Series 4',79.99,42,15200,4.4,null,null,null],
  ];
  const insCm = db.prepare('INSERT INTO competitors (asin, title, price, bsr, reviews, rating, delta_price, delta_bsr, delta_reviews) VALUES (?,?,?,?,?,?,?,?,?)');
  for (const r of cmpSeed) insCm.run(...r);

  const pnlSeed = [
    ['2026-06',128500,33400,10200,4900,3100],
    ['2026-07',132400,34200,10800,5100,3200],
    ['2026-08',156300,39800,12500,5900,3300],
    ['2026-09',142180,36400,11800,5400,3200],
    ['2026-10',168450,42100,13200,6100,3400],
    ['2026-11',184723,45600,14400,6800,3600],
  ];
  const insPn = db.prepare('INSERT INTO pnl (month, revenue, cogs, ads, logistics, other) VALUES (?,?,?,?,?,?)');
  for (const r of pnlSeed) insPn.run(...r);

  // 趋势 30 天
  const SALES = [4200,3900,5100,4800,5600,6200,5900,6800,7100,6500,7800,8200,7600,8900,9300,8800,10100,10500,9800,11200,11800,10900,12400,13100,12600,13800,14200,13500,14800,15200];
  const TODAY = new Date(2026, 10, 23);
  const insT = db.prepare('INSERT INTO trend (date, sales, spend, orders) VALUES (?,?,?,?)');
  for (let i = 0; i < 30; i++) {
    const d = new Date(TODAY);
    d.setDate(d.getDate() - (29 - i));
    const dateStr = `${d.getMonth() + 1}/${d.getDate()}`;
    const sales = SALES[i];
    const spend = +(sales * (0.08 + Math.random() * 0.04)).toFixed(2);
    const orders = Math.round(sales / 65);
    insT.run(dateStr, sales, spend, orders);
  }

  // Dashboard KPI
  db.prepare(`INSERT INTO dashboard_kpi (date, today_sales, today_sales_delta, today_orders, today_orders_delta, avg_acos, avg_acos_delta, inventory_days, inventory_days_delta, organic_sessions, organic_sessions_delta, conversion_rate, conversion_rate_delta)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    '2026-11-23',
    18472.35, 12.4, 286, 8.2,
    7.8, -1.6,
    38, -4.2,
    14280, 15.8,
    4.8, 0.5
  );

  // ===== 种子用户 =====
  ensureSeedUsers();

  console.log('[db] seed complete');
}

// 初始账号：
//   生产环境（SEED_DEMO=false）只建管理员，密码取 ADMIN_PASSWORD，未配置则随机生成并打印一次
//   演示环境额外建 4 个角色账号，方便本地体验权限差异
function ensureSeedUsers() {
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  if (userCount.c > 0) return;

  const now = new Date().toISOString();
  const insU = db.prepare(
    'INSERT INTO users (id, username, password_hash, name, role, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)'
  );

  if (!SEED_DEMO) {
    const username = (process.env.ADMIN_USERNAME || 'admin').trim();
    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    const password = envPassword || crypto.randomBytes(9).toString('base64url');
    insU.run('u-admin', username, bcrypt.hashSync(password, 10), '管理员', 'admin', 'active', now, now);
    console.log(`[db] 已创建管理员账号：${username}`);
    if (!envPassword) {
      console.log(`[db] 未设置 ADMIN_PASSWORD，本次随机密码：${password}（仅本次启动打印，请立即修改）`);
    }
    return;
  }

  const users = [
    { id: 'u-admin',    username: 'admin',    password: 'admin123',    name: '管理员 · Admin',    role: 'admin' },
    { id: 'u-super',    username: 'leo',      password: 'leo123',      name: '运营主管 · Leo',    role: 'supervisor' },
    { id: 'u-operator', username: 'pikka',    password: 'pikka123',    name: '运营专员 · Pikka',  role: 'operator' },
    { id: 'u-finance',  username: 'wang',     password: 'wang123',     name: '财务 · Wang',       role: 'finance' },
  ];
  for (const u of users) {
    insU.run(u.id, u.username, bcrypt.hashSync(u.password, 10), u.name, u.role, 'active', now, now);
  }
  console.log('[db] seeded 4 users');
}

// 投放关键词/定向 + 单次点击竞价 seed
// 用 INSERT OR IGNORE 保证幂等：老库升级时也会补上，且不会覆盖用户改过的 bid
function seedAdKeywords() {
  // [id, campaign_id, text, match_type, bid, suggested_bid, impressions, clicks, spend, orders, sales]
  const rows: [string, string, string, string, number, number, number, number, number, number, number][] = [
    // c1 HF-Adjustable-Dumbbell-SP（合计与活动口径一致）
    ['ak1', 'c1', 'adjustable dumbbells 20kg', 'exact', 0.55, 0.65, 3200, 420, 62.5, 18, 1310],
    ['ak2', 'c1', 'dumbbell set', 'phrase', 0.42, 0.5, 2400, 330, 48.2, 13, 945],
    ['ak3', 'c1', 'home gym weights', 'broad', 0.3, 0.36, 1600, 232, 31.65, 10, 731],
    // c2 CO-Kettle-Auto-SP（高 ACOS，3.83% CTR）
    ['ak4', 'c2', 'electric kettle', 'exact', 0.22, 0.26, 1800, 200, 34.0, 3, 105.0],
    ['ak5', 'c2', 'kettle stainless steel', 'phrase', 0.18, 0.21, 1200, 142, 24.34, 2, 69.95],
    // c3 Brand-Defense-SP-Toothbrush（零转化）
    ['ak6', 'c3', 'brand toothbrush', 'exact', 0.4, 0.46, 1200, 120, 42.0, 0, 0],
    ['ak7', 'c3', 'toothbrush brand name', 'phrase', 0.35, 0.4, 900, 104, 36.9, 0, 0],
    // c4 TR-Backpack-Competitor-SP
    ['ak8', 'c4', 'travel backpack', 'exact', 0.25, 0.3, 3000, 260, 55.0, 7, 420.0],
    ['ak9', 'c4', 'carry on backpack', 'phrase', 0.2, 0.24, 1600, 152, 32.56, 4, 239.89],
    // c5 SO-Mattress-Organic-SP（健康标杆）
    ['ak10', 'c5', 'organic mattress', 'exact', 0.4, 0.46, 4000, 300, 108.0, 8, 2700.0],
    ['ak11', 'c5', 'mattress queen', 'phrase', 0.35, 0.4, 2600, 200, 70.0, 5, 1680.0],
    ['ak12', 'c5', 'non toxic mattress', 'broad', 0.3, 0.35, 1500, 112, 37.88, 3, 1032.77],
    // c6 CO-Pan-Discount-SP（已归档）
    ['ak13', 'c6', 'frying pan', 'exact', 0.1, 0.12, 8000, 1890, 189.22, 42, 1214.24],
    // SB 活动：关键词定向
    ['ak14', 'c7', 'dumbbell', 'exact', 0.28, 0.33, 5000, 245, 58.8, 11, 967.2],
    ['ak15', 'c8', 'electric toothbrush', 'exact', 0.35, 0.4, 6000, 312, 97.3, 14, 1234.6],
    ['ak16', 'c9', 'pillow', 'exact', 0.3, 0.35, 0, 0, 0, 0, 0],
    // SD 活动：ASIN / 品类定向
    ['ak17', 'c10', 'ASIN B07XYZ1234 定向', 'asin', 0.32, 0.37, 2400, 218, 66.5, 8, 532.4],
    ['ak18', 'c11', 'ASIN B08ABC5678 定向', 'asin', 0.26, 0.3, 3200, 304, 78.15, 7, 412.6],
    ['ak19', 'c12', 'Kitchen & Dining 品类', 'category', 0.26, 0.3, 4500, 452, 118.44, 19, 1714.22],
  ];
  const ins = db.prepare(`INSERT OR IGNORE INTO ad_keywords
    (id, campaign_id, text, match_type, bid, suggested_bid, impressions, clicks, spend, orders, sales, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  const now = new Date().toISOString();
  let added = 0;
  for (const r of rows) {
    const res = ins.run(...r, now);
    if (res.changes > 0) added++;
  }
  if (added > 0) console.log(`[db] seeded ${added} ad keywords`);
}

// 客户实际搜索词 seed（Search Term Report 的演示数据）
function seedSearchTerms() {
  // [id, campaign_id, term, triggered_by, impressions, clicks, spend, orders, sales]
  const rows: [string, string, string, string, number, number, number, number, number][] = [
    ['st1', 'c1', 'adjustable dumbbells 20kg pair', 'adjustable dumbbells 20kg', 800, 45, 25.2, 4, 240.0],
    ['st2', 'c1', 'best adjustable dumbbells', 'adjustable dumbbells 20kg', 600, 28, 15.6, 2, 128.0],
    ['st3', 'c2', 'electric kettle 1.7 litre', 'electric kettle', 500, 30, 6.8, 1, 36.0],
    ['st4', 'c2', 'cordless stainless kettle', 'kettle stainless steel', 300, 14, 2.6, 0, 0],
    ['st5', 'c3', 'cheap toothbrush brand', 'brand toothbrush', 400, 22, 9.0, 0, 0],
    ['st6', 'c3', 'toothbrush bulk pack', 'brand toothbrush', 260, 12, 4.5, 0, 0],
    ['st7', 'c4', 'travel backpack carry on size', 'travel backpack', 900, 60, 16.0, 3, 180.0],
    ['st8', 'c4', 'backpack for flights', 'carry on backpack', 420, 20, 4.2, 1, 60.0],
    ['st9', 'c5', 'organic mattress queen size', 'organic mattress', 1200, 80, 32.4, 3, 1050.0],
    ['st10', 'c5', 'non toxic mattress for kids', 'non toxic mattress', 700, 40, 12.8, 2, 690.0],
    ['st11', 'c5', 'mattress queen organic cotton', 'mattress queen', 600, 35, 12.6, 1, 340.0],
    ['st12', 'c6', 'non stick frying pan', 'frying pan', 2000, 120, 12.6, 3, 90.0],
    ['st13', 'c7', 'dumbbell set for home', 'dumbbell', 1500, 65, 15.6, 3, 270.0],
    ['st14', 'c8', 'electric toothbrush adult', 'electric toothbrush', 1800, 70, 24.5, 4, 360.0],
    ['st15', 'c9', 'memory foam pillow side sleeper', 'pillow', 0, 0, 0, 0, 0],
    ['st16', 'c10', 'asin b07xyz1234', 'ASIN B07XYZ1234 定向', 0, 0, 0, 0, 0],
    ['st17', 'c11', 'asin b08abc5678', 'ASIN B08ABC5678 定向', 0, 0, 0, 0, 0],
    ['st18', 'c12', 'kitchen organizer', 'Kitchen & Dining 品类', 600, 30, 8.0, 2, 120.0],
    ['st19', 'c12', 'dining room storage', 'Kitchen & Dining 品类', 400, 18, 4.7, 1, 60.0],
  ];
  const ins = db.prepare(`INSERT OR IGNORE INTO ad_search_terms
    (id, campaign_id, term, triggered_by, impressions, clicks, spend, orders, sales, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const now = new Date().toISOString();
  let added = 0;
  for (const r of rows) {
    const res = ins.run(...r, now);
    if (res.changes > 0) added++;
  }
  if (added > 0) console.log(`[db] seeded ${added} ad search terms`);
}

// 采购单 seed：与截图同款的 3 张已完成采购单 + 各状态演示单，保证 tab 切换有数据
function seedPurchaseOrders() {
  const storeId = 'st-default';
  const count = db.prepare('SELECT COUNT(*) AS c FROM purchase_orders WHERE store_id = ?').get(storeId) as { c: number };
  if (count.c > 0) return;

  const createdAt = '2026-09-21T10:24:00.000Z';
  const suppliers = [
    ['sup-jianeng', '义乌市嘉能电子商务商行', '陈恳', '13800001234'],
    ['sup-daoxin', '义乌市道新制袋厂', '魏娟', '13800005678'],
    ['sup-jiaweina', '义乌市伽维娜贸易有限公司', '金晶', '13800009012'],
  ];
  const insSup = db.prepare('INSERT OR IGNORE INTO suppliers (store_id, id, name, contact, phone, created_at) VALUES (?,?,?,?,?,?)');
  for (const s of suppliers) insSup.run(storeId, ...s, createdAt);

  type SeedItem = [string, string, number, number, number?]; // sku / 品名 / 单价 / 数量 / 已收货
  const orders: {
    id: string; status: string; payment: string; country: string;
    supplier: string; warehouse: string; buyer: string; urgent: number;
    createdAt: string; expectedAt: string | null; receivedAt: string | null; note: string;
    items: SeedItem[];
  }[] = [
    {
      id: 'PO260921012', status: 'completed', payment: 'paid', country: 'DE',
      supplier: '义乌市嘉能电子商务商行', warehouse: '深圳欣兴国际物流有限公司', buyer: '陈炫瑄',
      urgent: 0, createdAt: '2026-09-21T10:24:00.000Z', expectedAt: '2026-09-28', receivedAt: '2026-09-25T08:30:00.000Z', note: '',
      items: [
        ['JMT5K-ZS115-BS-DE', '精选钥匙扣-自然色S-15-白色-德国', 0.82, 50, 50],
        ['JMT5K-HG08-BS-DE', '精选钥匙扣-葡萄8色-德国', 1.43, 10, 10],
      ],
    },
    {
      id: 'PO260921011', status: 'completed', payment: 'paid', country: 'DE',
      supplier: '义乌市道新制袋厂', warehouse: '深圳欣兴国际物流有限公司', buyer: '陈炫瑄',
      urgent: 0, createdAt: '2026-09-21T09:48:00.000Z', expectedAt: '2026-09-28', receivedAt: '2026-09-25T08:32:00.000Z', note: '',
      items: [
        ['JMTSK-LWX767-BS-DE', '精选钥匙扣-轮滑鞋767-白色-德国', 1.25, 20, 20],
        ['JMTSK-FJ772-BS-DE', '精选钥匙扣-小飞机772-白色-德国', 1.7, 10, 10],
        ['JMTSK-FJ773-BS-DE', '精选钥匙扣-小飞机773-白色-德国', 1.25, 10, 10],
        ['JMT5K-DCC774-BS-DE', '精选钥匙扣-电车774-白色-德国', 1.2, 10, 10],
        ['JMTSK-DCC775-BS-DE', '精选钥匙扣-电车775-白色-德国', 1.85, 50, 50],
        ['JMTSK-ZS116-BS-DE', '精选钥匙扣-自然色16-白色-德国', 1.55, 30, 30],
        ['JMTSK-ZS117-BS-DE', '精选钥匙扣-自然色17-白色-德国', 1.55, 30, 30],
        ['JMTSK-HG09-BS-DE', '精选钥匙扣-葡萄9色-德国', 1.65, 30, 30],
        ['JMTSK-HG10-BS-DE', '精选钥匙扣-葡萄10色-德国', 1.65, 30, 30],
        ['JMTSK-FJ776-BS-DE', '精选钥匙扣-小飞机776-白色-德国', 1.85, 30, 30],
        ['JMTSK-FJ777-BS-DE', '精选钥匙扣-小飞机777-白色-德国', 1.85, 30, 30],
        ['JMTSK-DCC778-BS-DE', '精选钥匙扣-电车778-白色-德国', 2.05, 25, 25],
        ['JMTSK-DCC779-BS-DE', '精选钥匙扣-电车779-白色-德国', 3.13, 25, 25],
      ],
    },
    {
      id: 'PO260921010', status: 'completed', payment: 'paid', country: 'DE',
      supplier: '义乌市伽维娜贸易有限公司', warehouse: '深圳欣兴国际物流有限公司', buyer: '陈炫瑄',
      urgent: 0, createdAt: '2026-09-21T09:10:00.000Z', expectedAt: '2026-09-28', receivedAt: '2026-09-25T08:35:00.000Z', note: '',
      items: [
        ['JMTSK-ZS118-BS-DE', '精选钥匙扣-自然色18-白色-德国', 1.45, 20, 20],
        ['JMTSK-ZS119-BS-DE', '精选钥匙扣-自然色19-白色-德国', 2.4, 20, 20],
      ],
    },
    {
      id: 'PO260918006', status: 'to_receive', payment: 'partial', country: 'DE',
      supplier: '义乌市道新制袋厂', warehouse: '深圳欣兴国际物流有限公司', buyer: '陈炫瑄',
      urgent: 1, createdAt: '2026-09-18T09:12:00.000Z', expectedAt: '2026-09-30', receivedAt: null, note: '首批 40 件已到仓，剩余待收',
      items: [
        ['JMTSK-HG11-BS-DE', '精选钥匙扣-葡萄11色-德国', 1.6, 60, 40],
        ['JMTSK-HG12-BS-DE', '精选钥匙扣-葡萄12色-德国', 1.5, 40, 0],
      ],
    },
    {
      id: 'PO260918005', status: 'to_order', payment: 'unpaid', country: 'DE',
      supplier: '义乌市伽维娜贸易有限公司', warehouse: '深圳欣兴国际物流有限公司', buyer: 'Pikka',
      urgent: 0, createdAt: '2026-09-18T08:20:00.000Z', expectedAt: '2026-10-05', receivedAt: null, note: '',
      items: [
        ['JMTSK-FJ780-BS-DE', '精选钥匙扣-小飞机780-白色-德国', 1.6, 50, 0],
        ['JMTSK-DCC781-BS-DE', '精选钥匙扣-电车781-白色-德国', 1.2, 30, 0],
      ],
    },
    {
      id: 'PO260917003', status: 'draft', payment: 'unpaid', country: 'DE',
      supplier: '义乌市嘉能电子商务商行', warehouse: '深圳欣兴国际物流有限公司', buyer: 'Leo',
      urgent: 0, createdAt: '2026-09-17T14:05:00.000Z', expectedAt: '2026-10-08', receivedAt: null, note: '待确认交期',
      items: [
        ['JMTSK-ZS120-BS-DE', '精选钥匙扣-自然色20-白色-德国', 0.9, 60, 0],
      ],
    },
    {
      id: 'PO260910002', status: 'void', payment: 'unpaid', country: 'DE',
      supplier: '义乌市道新制袋厂', warehouse: '深圳欣兴国际物流有限公司', buyer: 'Pikka',
      urgent: 0, createdAt: '2026-09-10T11:00:00.000Z', expectedAt: '2026-09-20', receivedAt: null, note: '供应商断货，已作废',
      items: [
        ['JMTSK-HG13-BS-DE', '精选钥匙扣-葡萄13色-德国', 2.2, 40, 0],
      ],
    },
  ];

  const insOrder = db.prepare(`INSERT INTO purchase_orders
    (store_id, id, status, payment_status, country, supplier_name, warehouse, buyer_name,
     total_amount, total_qty, received_qty, urgent, note, created_by, created_at, submitted_at, expected_at, received_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insItem = db.prepare(`INSERT INTO purchase_order_items
    (store_id, id, po_id, sku, asin, title, shop, msku, fnsku, unit,
     unit_price, moq_price, delivery_price, supplier_quote, reference_price, quantity, received_qty, image)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);

  for (const o of orders) {
    const totalAmount = +o.items.reduce((s, it) => s + it[2] * it[3], 0).toFixed(2);
    const totalQty = o.items.reduce((s, it) => s + it[3], 0);
    const receivedQty = o.items.reduce((s, it) => s + (it[4] ?? 0), 0);
    insOrder.run(
      storeId, o.id, o.status, o.payment, o.country, o.supplier, o.warehouse, o.buyer,
      totalAmount, totalQty, receivedQty, o.urgent, o.note, o.buyer, o.createdAt,
      o.status === 'draft' ? null : o.createdAt, o.expectedAt, o.receivedAt,
    );
    o.items.forEach((it, idx) => {
      insItem.run(
        storeId, `${o.id}-${idx + 1}`, o.id, it[0], '', it[1], 'YinCan-DE', '', '', '件',
        it[2], it[2], it[2], it[2], it[2], it[3], it[4] ?? 0, '',
      );
    });
  }
  console.log(`[db] seeded ${orders.length} purchase orders`);
}

// 采购联动演示：为在途采购单里的钥匙扣 SKU 补库存记录，让「采购在途」列有真实数据
function seedPurchaseLinkedInventory() {
  const rows: [string, string, string, string, number, number, number, number, number, number, number][] = [
    // sku, asin, title, warehouse, fulfillable, reserved, unsellable, age90+, last30d, days, restock
    ['JMTSK-HG11-BS-DE', 'B0KEYHG11DE', '精选钥匙扣-葡萄11色-德国', 'ONT8', 0, 0, 0, 0, 35, 0, 300],
    ['JMTSK-HG12-BS-DE', 'B0KEYHG12DE', '精选钥匙扣-葡萄12色-德国', 'LAX9', 3, 0, 0, 0, 28, 3, 260],
    ['JMTSK-FJ780-BS-DE', 'B0KEYFJ780DE', '精选钥匙扣-小飞机780-白色-德国', 'LAX9', 5, 1, 0, 0, 42, 4, 300],
    ['JMTSK-ZS120-BS-DE', 'B0KEYZS120DE', '精选钥匙扣-自然色20-白色-德国', 'ONT8', 8, 0, 0, 0, 16, 15, 160],
  ];
  const ins = db.prepare(`INSERT OR IGNORE INTO inventory
    (store_id, sku, asin, title, warehouse, afn_fulfillable, afn_reserved, afn_unsellable,
     age_90plus, last_30d_sales, days_of_supply, restock_suggestion)
    VALUES ('st-default', ?,?,?,?,?,?,?,?,?,?,?)`);
  let added = 0;
  for (const r of rows) {
    if (ins.run(...r).changes > 0) added++;
  }
  if (added > 0) console.log(`[db] seeded ${added} purchase-linked inventory rows`);
}

migrateToMultiStore();
migrateAdsCredentials();
ensureDefaultStore();
seed();
ensureSeedUsers();
migrateProductType();
migrateSkillReasoning();
migrateCampaignAsin();
migrateProductAnalyticsFields();
// 演示业务数据只在 SEED_DEMO 打开时写入，生产环境重启不会再把清理过的数据补回来
if (SEED_DEMO) {
  seedAdKeywords();
  seedSearchTerms();
  seedPurchaseOrders();
  seedPurchaseLinkedInventory();
}
ensureUserStores();

export default db;
