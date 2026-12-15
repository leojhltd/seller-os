import type { InventoryItem, DashboardKPI, TrendPoint, KeywordItem, Competitor } from '@/types';

export const INVENTORY: InventoryItem[] = [
  { sku: 'HF-CORE-BLK-L', asin: 'B0ABC12345', title: 'HydraFlex 哑铃 20kg 黑 L', warehouse: 'ONT8', afnFulfillable: 234, afnReserved: 18, afnUnsellable: 6, age90plus: 12, last30dSales: 156, daysOfSupply: 45, restockSuggestion: 800 },
  { sku: 'HF-CORE-BLK-M', asin: 'B0DEF67890', title: 'HydraFlex 哑铃 15kg 黑 M', warehouse: 'ONT8', afnFulfillable: 0, afnReserved: 0, afnUnsellable: 0, age90plus: 0, last30dSales: 98, daysOfSupply: 0, restockSuggestion: 500 },
  { sku: 'BR-TOOTH-WHT', asin: 'B0GHI11111', title: 'BrightSmile 电动牙刷 白', warehouse: 'LAX9', afnFulfillable: 512, afnReserved: 42, afnUnsellable: 11, age90plus: 45, last30dSales: 328, daysOfSupply: 47, restockSuggestion: 1200 },
  { sku: 'BR-TOOTH-BLK', asin: 'B0JKL22222', title: 'BrightSmile 电动牙刷 黑', warehouse: 'LAX9', afnFulfillable: 178, afnReserved: 15, afnUnsellable: 3, age90plus: 8, last30dSales: 186, daysOfSupply: 29, restockSuggestion: 800 },
  { sku: 'CO-KETTLE-1.8L', asin: 'B0MNO33333', title: 'ChefOne 电水壶 1.8L', warehouse: 'SMF3', afnFulfillable: 45, afnReserved: 4, afnUnsellable: 0, age90plus: 0, last30dSales: 22, daysOfSupply: 61, restockSuggestion: 200 },
  { sku: 'CO-PAN-28CM', asin: 'B0PQR44444', title: 'ChefOne 平底锅 28cm', warehouse: 'SMF3', afnFulfillable: 389, afnReserved: 28, afnUnsellable: 8, age90plus: 22, last30dSales: 145, daysOfSupply: 80, restockSuggestion: 400 },
  { sku: 'SO-PILLOW-QUEEN', asin: 'B0STU55555', title: 'SleepOrtho 颈椎枕 Queen', warehouse: 'IND9', afnFulfillable: 0, afnReserved: 0, afnUnsellable: 0, age90plus: 0, last30dSales: 67, daysOfSupply: 0, restockSuggestion: 400 },
  { sku: 'SO-MATTRESS-TWIN', asin: 'B0VWX66666', title: 'SleepOrtho 床垫 Twin 10"', warehouse: 'IND9', afnFulfillable: 22, afnReserved: 6, afnUnsellable: 0, age90plus: 0, last30dSales: 18, daysOfSupply: 36, restockSuggestion: 80 },
  { sku: 'TR-BACKPACK-30L', asin: 'B0YZA77777', title: 'TrailPeak 徒步背包 30L', warehouse: 'BWI2', afnFulfillable: 156, afnReserved: 12, afnUnsellable: 4, age90plus: 0, last30dSales: 78, daysOfSupply: 60, restockSuggestion: 400 },
  { sku: 'TR-TENT-4P', asin: 'B0BCD88888', title: 'TrailPeak 帐篷 4人', warehouse: 'BWI2', afnFulfillable: 34, afnReserved: 3, afnUnsellable: 0, age90plus: 15, last30dSales: 12, daysOfSupply: 102, restockSuggestion: 100 },
];

export const DASHBOARD_KPI: DashboardKPI = {
  todaySales: { value: 18472.35, delta: 12.4 },
  todayOrders: { value: 286, delta: 8.2 },
  avgAcos: { value: 7.8, delta: -1.6 }, // -1.6 表示比昨天低 1.6pp
  inventoryDays: { value: 38, delta: -4.2 },
  organicSessions: { value: 14280, delta: 15.8 },
  conversionRate: { value: 4.8, delta: 0.5 },
};

const SALES = [
  4200, 3900, 5100, 4800, 5600, 6200, 5900, 6800, 7100, 6500,
  7800, 8200, 7600, 8900, 9300, 8800, 10100, 10500, 9800, 11200,
  11800, 10900, 12400, 13100, 12600, 13800, 14200, 13500, 14800, 15200,
];
const SPEND = SALES.map((s) => +(s * (0.08 + Math.random() * 0.04)).toFixed(2));
const ORDERS = SALES.map((s) => Math.round(s / 65));

function genDates(n: number): string[] {
  const dates: string[] = [];
  const today = new Date(2026, 10, 23);
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    dates.push(`${d.getMonth() + 1}/${d.getDate()}`);
  }
  return dates;
}

export const TREND_30D: TrendPoint[] = SALES.map((s, i) => ({
  date: genDates(30)[i],
  sales: s,
  spend: SPEND[i],
  orders: ORDERS[i],
}));

export const KEYWORDS: KeywordItem[] = [
  { id: 'k1', term: 'adjustable dumbbells 20kg', intent: 'core', searchVol: 82000, cpc: 0.42, competition: 0.85, currentRank: 12, targetRank: 5, trend: 'up' },
  { id: 'k2', term: 'portable dumbbell set', intent: 'longtail', searchVol: 18000, cpc: 0.28, competition: 0.55, currentRank: 8, targetRank: 3, trend: 'up' },
  { id: 'k3', term: 'bowflex dumbbells alternative', intent: 'competitor', searchVol: 12000, cpc: 0.52, competition: 0.65, currentRank: 14, targetRank: 6, trend: 'flat' },
  { id: 'k4', term: 'hydraflex adjustable weight', intent: 'brand', searchVol: 5200, cpc: 0.18, competition: 0.3, currentRank: 2, targetRank: 1, trend: 'up' },
  { id: 'k5', term: 'home workout equipment men', intent: 'longtail', searchVol: 24000, cpc: 0.35, competition: 0.72, currentRank: 22, targetRank: 8, trend: 'down' },
  { id: 'k6', term: 'electric toothbrush sonic', intent: 'core', searchVol: 145000, cpc: 0.38, competition: 0.9, currentRank: 18, targetRank: 8, trend: 'up' },
  { id: 'k7', term: 'sonicare replacement', intent: 'competitor', searchVol: 38000, cpc: 0.45, competition: 0.82, currentRank: 32, targetRank: 12, trend: 'flat' },
  { id: 'k8', term: 'memory foam pillow neck support', intent: 'core', searchVol: 68000, cpc: 0.32, competition: 0.78, currentRank: 15, targetRank: 6, trend: 'up' },
  { id: 'k9', term: 'gel mattress topper twin', intent: 'longtail', searchVol: 22000, cpc: 0.28, competition: 0.6, currentRank: 26, targetRank: 10, trend: 'up' },
  { id: 'k10', term: 'camping backpack waterproof 30l', intent: 'core', searchVol: 41000, cpc: 0.3, competition: 0.75, currentRank: 19, targetRank: 7, trend: 'up' },
];

export const COMPETITORS: Competitor[] = [
  { asin: 'B07XYZ1234', title: 'Bowflex SelectTech 552', price: 429.0, bsr: 23, reviews: 12400, rating: 4.6, change24h: { bsr: -3 } },
  { asin: 'B08ABC5678', title: 'NordicTrack Adjustable Dumbbells', price: 349.99, bsr: 56, reviews: 3200, rating: 4.4, change24h: { price: -10 } },
  { asin: 'B09DEF9012', title: 'YETI Adjustable Weight Set', price: 299.99, bsr: 89, reviews: 890, rating: 4.3, change24h: {} },
  { asin: 'B05GHI3456', title: 'Philips Sonicare ProtectiveClean', price: 69.99, bsr: 18, reviews: 28900, rating: 4.5, change24h: { bsr: 2 } },
  { asin: 'B06JKL7890', title: 'Oral-B iO Series 4', price: 79.99, bsr: 42, reviews: 15200, rating: 4.4, change24h: {} },
];
