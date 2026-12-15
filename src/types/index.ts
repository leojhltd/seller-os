export type SkillScene =
  | 'research'
  | 'keywords'
  | 'listing'
  | 'ads'
  | 'supply'
  | 'profit'
  | 'compliance'
  | 'analytics'
  | 'ops'
  | 'ai';

export type Platform =
  | 'amazon-us'
  | 'amazon-uk'
  | 'amazon-de'
  | 'amazon-jp'
  | 'amazon-ca'
  | 'amazon-fr'
  | 'multi';

export type DataSource = 'sp-api' | 'seller-sprite' | 'sif' | 'manual' | 'ads-api';

export interface SkillIO {
  fields: { name: string; desc: string; required: boolean }[];
  example?: string;
}

export interface Skill {
  id: string;
  title: string;
  scene: SkillScene;
  platforms: Platform[];
  dataSources: DataSource[];
  summary: string;
  description: string;
  steps: string[];
  useFor: string[];
  notUseFor: string[];
  inputs: SkillIO;
  outputs: SkillIO;
  author: string;
  stars: number;
  usageCount: number;
  updatedAt: string;
  tags: string[];
  isPaid?: boolean;
  requiresReasoning?: boolean;
}

export interface Product {
  asin: string;
  sku: string;
  title: string;
  image: string;
  price: number;
  bsr: number;
  category: string;
  inventory: number;
  listingScore: number;
  hasVariations: boolean;
  ean: string;
  brand: string;
  status: 'active' | 'inactive' | 'suppressed';
}

export interface AdCampaign {
  id: string;
  name: string;
  type: 'SP' | 'SB' | 'SD';
  status: 'enabled' | 'paused' | 'archived';
  budget: number;
  spend: number;
  clicks: number;
  impressions: number;
  orders: number;
  sales: number;
  acos: number;
  roas: number;
  ctr: number;
  cpc: number;
  cvr: number;
}

export interface InventoryItem {
  sku: string;
  asin: string;
  title: string;
  warehouse: string;
  afnFulfillable: number;
  afnReserved: number;
  afnUnsellable: number;
  age90plus: number;
  last30dSales: number;
  daysOfSupply: number;
  restockSuggestion: number;
}

export interface KPIDelta {
  value: number;
  delta: number; // percentage, positive is up
}

export interface DashboardKPI {
  todaySales: KPIDelta;
  todayOrders: KPIDelta;
  avgAcos: KPIDelta; // lower is better → inverted sign
  inventoryDays: KPIDelta;
  organicSessions: KPIDelta;
  conversionRate: KPIDelta;
}

export interface TrendPoint {
  date: string;
  sales: number;
  spend: number;
  orders: number;
}

export interface KeywordItem {
  id: string;
  term: string;
  intent: 'core' | 'longtail' | 'competitor' | 'brand';
  searchVol: number;
  cpc: number;
  competition: number;
  currentRank: number;
  targetRank: number;
  trend: 'up' | 'down' | 'flat';
}

export interface Competitor {
  asin: string;
  title: string;
  price: number;
  bsr: number;
  reviews: number;
  rating: number;
  change24h: { price?: number; bsr?: number; reviews?: number };
}

export const SCENE_META: Record<
  SkillScene,
  { label: string; color: string; icon: string }
> = {
  research: { label: '选品与市场', color: 'bg-skill-research/15 text-skill-research border-skill-research/30', icon: 'compass' },
  keywords: { label: '关键词与竞品', color: 'bg-skill-keywords/15 text-skill-keywords border-skill-keywords/30', icon: 'search' },
  listing: { label: 'Listing 与创意', color: 'bg-skill-listing/15 text-skill-listing border-skill-listing/30', icon: 'file-text' },
  ads: { label: '广告投放', color: 'bg-skill-ads/15 text-skill-ads border-skill-ads/30', icon: 'megaphone' },
  supply: { label: '库存物流与利润', color: 'bg-skill-supply/15 text-skill-supply border-skill-supply/30', icon: 'package' },
  profit: { label: '利润与费用', color: 'bg-skill-profit/15 text-skill-profit border-skill-profit/30', icon: 'trending-up' },
  compliance: { label: '合规与风控', color: 'bg-skill-compliance/15 text-skill-compliance border-skill-compliance/30', icon: 'shield' },
  analytics: { label: '数据分析与诊断', color: 'bg-skill-analytics/15 text-skill-analytics border-skill-analytics/30', icon: 'bar-chart-2' },
  ops: { label: '店铺运营', color: 'bg-skill-ops/15 text-skill-ops border-skill-ops/30', icon: 'settings' },
  ai: { label: 'AI 与自动化', color: 'bg-skill-ai/15 text-skill-ai border-skill-ai/30', icon: 'sparkles' },
};
