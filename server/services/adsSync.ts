// Ads API → 本地 SQLite 同步
// 目标：拉取 SP/SB/SD Campaigns + 每日 Summary，写入 campaigns 表替换 mock 数据
import db from '../db.js';
import { adsFetch, adsList, type AdsConfig } from './adsApiClient.js';

interface RawCampaign {
  campaignId?: string;
  campaign_id?: string;
  id?: string;
  name?: string;
  state?: string;       // enabled / paused / archived
  budget?: { budgetType?: string; budget?: number };
  budgetType?: string;
  dailyBudget?: number;
  lifetimeBudget?: number;
  [k: string]: any;
}

interface RawSummary {
  cost?: number; spend?: number; impressions?: number; clicks?: number; orders?: number; sales?: number;
  acos?: number; roas?: number; ctr?: number; cpc?: number; cvr?: number;
  [k: string]: any;
}

function normCampaignId(r: RawCampaign): string | null {
  return String(r.campaignId ?? r.campaign_id ?? r.id ?? '').trim() || null;
}
function normState(s?: string): 'enabled' | 'paused' | 'archived' {
  const v = String(s ?? '').toLowerCase();
  if (v.includes('archived')) return 'archived';
  if (v.includes('pause')) return 'paused';
  return 'enabled';
}

function extractBudget(r: RawCampaign): number {
  if (typeof r.dailyBudget === 'number') return r.dailyBudget;
  if (typeof r.lifetimeBudget === 'number') return r.lifetimeBudget;
  if (typeof r.budget === 'number') return r.budget;
  if (r.budget && typeof r.budget === 'object') {
    const b = (r.budget as any).budget;
    if (typeof b === 'number') return b;
  }
  return 0;
}

// Ads API 三种 Campaigns list endpoint（不同版本号）
const CAMPAIGN_ENDPOINTS: Array<{ type: 'SP' | 'SB' | 'SD'; path: string }> = [
  { type: 'SP', path: '/sp/campaigns/list' },     // 或 /sp/v4/campaigns/list
  { type: 'SB', path: '/sb/v4/campaigns/list' },
  { type: 'SD', path: '/sd/campaigns' },
];

// Summary endpoint（可能是异步 Report，也可能是同步 /campaigns/{id}/summary）
// 这里用同步的 per-campaign summary 端点；Report API 后续可接
const SUMMARY_ENDPOINT_SP = (campaignId: string) => `/sp/campaigns/${campaignId}/summary`;
const SUMMARY_ENDPOINT_SB = (campaignId: string) => `/sb/v4/campaigns/${campaignId}/summary`;
const SUMMARY_ENDPOINT_SD = (campaignId: string) => `/sd/campaigns/${campaignId}/summary`;

export interface SyncResult {
  campaignTypes: { SP: number; SB: number; SD: number };
  updated: number;          // 本次 upsert 的行数
  skippedNoSummary: number; // 有 Campaign 但 Summary 拉不到的数量
  errors: string[];
}

export async function syncCampaigns(storeId: string, cfg: AdsConfig): Promise<SyncResult> {
  const result: SyncResult = {
    campaignTypes: { SP: 0, SB: 0, SD: 0 },
    updated: 0,
    skippedNoSummary: 0,
    errors: [],
  };
  const rows: Array<{
    store_id: string; id: string; name: string; type: 'SP' | 'SB' | 'SD';
    status: 'enabled' | 'paused' | 'archived';
    budget: number; spend: number; clicks: number; impressions: number;
    orders: number; sales: number; acos: number; roas: number; ctr: number; cpc: number; cvr: number;
  }> = [];

  for (const ep of CAMPAIGN_ENDPOINTS) {
    try {
      const list = await adsList<RawCampaign>(cfg, ep.path);
      result.campaignTypes[ep.type] = list.length;

      for (const camp of list) {
        const id = normCampaignId(camp);
        if (!id) continue;

        // 尝试拉该 Campaign 的 summary（同步 endpoint，快速）
        let summary: RawSummary = {};
        try {
          const sumPath =
            ep.type === 'SP' ? SUMMARY_ENDPOINT_SP(id)
            : ep.type === 'SB' ? SUMMARY_ENDPOINT_SB(id)
            : SUMMARY_ENDPOINT_SD(id);
          const sumResp = await adsFetch<any>({ cfg, path: sumPath, timeoutMs: 8000 });
          summary = (sumResp && typeof sumResp === 'object' && !Array.isArray(sumResp)) ? sumResp : {};
        } catch (e) {
          result.skippedNoSummary++;
          // summary 失败不阻塞 campaigns 入库
        }

        const spend = Number(summary.cost ?? summary.spend ?? 0);
        const clicks = Number(summary.clicks ?? 0);
        const impressions = Number(summary.impressions ?? 0);
        const orders = Number(summary.orders ?? 0);
        const sales = Number(summary.sales ?? 0);
        const acos = sales > 0 ? Number(((spend / sales) * 100).toFixed(2)) : 0;
        const roas = spend > 0 ? Number((sales / spend).toFixed(2)) : 0;
        const ctr = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;
        const cpc = clicks > 0 ? Number((spend / clicks).toFixed(2)) : 0;
        const cvr = clicks > 0 ? Number(((orders / clicks) * 100).toFixed(2)) : 0;

        rows.push({
          store_id: storeId,
          id,
          name: String(camp.name ?? `Campaign ${id}`),
          type: ep.type,
          status: normState(camp.state),
          budget: extractBudget(camp),
          spend, clicks, impressions, orders, sales, acos, roas, ctr, cpc, cvr,
        });
      }
    } catch (e: any) {
      result.errors.push(`${ep.type}: ${e?.message || String(e)}`);
    }
  }

  // 用事务 upsert —— SQLite 3.24+ 支持 ON CONFLICT DO UPDATE
  if (rows.length > 0) {
    const upsert = db.prepare(`INSERT INTO campaigns
      (store_id, id, name, type, status, budget, spend, clicks, impressions, orders, sales, acos, roas, ctr, cpc, cvr)
      VALUES (@store_id, @id, @name, @type, @status, @budget, @spend, @clicks, @impressions, @orders, @sales, @acos, @roas, @ctr, @cpc, @cvr)
      ON CONFLICT(store_id, id) DO UPDATE SET
        name=excluded.name, type=excluded.type, status=excluded.status, budget=excluded.budget,
        spend=excluded.spend, clicks=excluded.clicks, impressions=excluded.impressions,
        orders=excluded.orders, sales=excluded.sales, acos=excluded.acos, roas=excluded.roas,
        ctr=excluded.ctr, cpc=excluded.cpc, cvr=excluded.cvr`);
    const tx = db.transaction(() => { for (const r of rows) upsert.run(r); });
    tx();
    result.updated = rows.length;
  }

  // 更新同步时间戳
  db.prepare('UPDATE stores SET ads_last_synced_at = ?, updated_at = ? WHERE id = ?')
    .run(new Date().toISOString(), new Date().toISOString(), storeId);

  return result;
}

// 测试 Ads API 连通性（拉 Campaigns 列表不写入，验证 token + endpoint）
export async function testAdsConnection(cfg: AdsConfig): Promise<{ reachable: boolean; campaignCount: number; advertiserId: string; region: string }> {
  const list = await adsList<RawCampaign>(cfg, '/sp/campaigns/list');
  return { reachable: true, campaignCount: list.length, advertiserId: cfg.advertiserId, region: cfg.region };
}

// 单 Campaign 轻量刷新（有凭证时更新一条 summary，演示模式不用）
export async function syncOneCampaignFromAmazon(storeId: string, cfg: AdsConfig, type: 'SP' | 'SB' | 'SD', campaignId: string): Promise<void> {
  const sumPath =
    type === 'SP' ? SUMMARY_ENDPOINT_SP(campaignId)
    : type === 'SB' ? SUMMARY_ENDPOINT_SB(campaignId)
    : SUMMARY_ENDPOINT_SD(campaignId);
  const sum = await adsFetch<any>({ cfg, path: sumPath, timeoutMs: 8000 }).catch(() => null);
  if (!sum || typeof sum !== 'object') return;

  const spend = Number(sum.cost ?? sum.spend ?? 0);
  const clicks = Number(sum.clicks ?? 0);
  const impressions = Number(sum.impressions ?? 0);
  const orders = Number(sum.orders ?? 0);
  const sales = Number(sum.sales ?? 0);

  db.prepare(`UPDATE campaigns SET
    spend=?, clicks=?, impressions=?, orders=?, sales=?,
    acos=?, roas=?, ctr=?, cpc=?, cvr=?, updated_at=?
    WHERE store_id = ? AND id = ?`).run(
    spend, clicks, impressions, orders, sales,
    sales > 0 ? +(spend / sales * 100).toFixed(2) : 0,
    spend > 0 ? +(sales / spend).toFixed(2) : 0,
    impressions > 0 ? +(clicks / impressions * 100).toFixed(2) : 0,
    clicks > 0 ? +(spend / clicks).toFixed(2) : 0,
    clicks > 0 ? +(orders / clicks * 100).toFixed(2) : 0,
    new Date().toISOString(), storeId, campaignId,
  );
}
