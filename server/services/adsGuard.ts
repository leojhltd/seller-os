// 广告 ↔ 库存联动守卫
// 规则：某活动关联产品的可售库存 ≤ 1 时，自动暂停该活动并禁用其全部关键词竞价
import db from '../db.js';

export interface GuardedCampaign {
  id: string;
  name: string;
  asin: string;
  stock: number;
}

export interface InventoryGuardResult {
  // 本次实际暂停的活动
  pausedCampaigns: GuardedCampaign[];
  // 当前所有受库存限制（非归档）的活动，供前端持续提示
  restrictedCampaigns: GuardedCampaign[];
  // 本次实际禁用的关键词数
  disabledKeywords: number;
}

// 库存阈值：≤ 1 即视为不可投放
export const LOW_STOCK_THRESHOLD = 1;

/**
 * 执行一次库存守卫。幂等：已暂停的活动不会重复暂停，已禁用的关键词不会重复计数。
 */
export function guardAdsByInventory(storeId: string): InventoryGuardResult {
  // 库存不足的活动（归档活动不参与投放，跳过）
  const riskRows = db.prepare(`
    SELECT c.id, c.name, c.asin, c.status, MIN(i.afn_fulfillable) AS stock
    FROM campaigns c
    JOIN inventory i ON i.store_id = c.store_id AND i.asin = c.asin
    WHERE c.store_id = ?
      AND c.status <> 'archived'
      AND c.asin <> ''
      AND i.afn_fulfillable <= ?
    GROUP BY c.id, c.name, c.asin, c.status
  `).all(storeId, LOW_STOCK_THRESHOLD) as { id: string; name: string; asin: string; status: string; stock: number }[];

  const restrictedCampaigns: GuardedCampaign[] = riskRows.map((r) => ({
    id: r.id, name: r.name, asin: r.asin, stock: r.stock,
  }));

  if (riskRows.length === 0) {
    return { pausedCampaigns: [], restrictedCampaigns: [], disabledKeywords: 0 };
  }

  const now = new Date().toISOString();
  const pauseCampaign = db.prepare(
    "UPDATE campaigns SET status = 'paused', updated_at = ? WHERE store_id = ? AND id = ?"
  );
  const disableKeywords = db.prepare(
    "UPDATE ad_keywords SET status = 'disabled', updated_at = ? WHERE store_id = ? AND campaign_id = ? AND status = 'enabled'"
  );

  const pausedCampaigns: GuardedCampaign[] = [];
  let disabledKeywords = 0;

  const tx = db.transaction(() => {
    for (const r of riskRows) {
      if (r.status === 'enabled') {
        pauseCampaign.run(now, storeId, r.id);
        pausedCampaigns.push({ id: r.id, name: r.name, asin: r.asin, stock: r.stock });
      }
      // 无论活动是否已暂停，其关键词竞价都应关闭
      disabledKeywords += disableKeywords.run(now, storeId, r.id).changes;
    }
  });
  tx();

  if (pausedCampaigns.length > 0 || disabledKeywords > 0) {
    console.log(
      `[ads-guard] 库存 ≤ ${LOW_STOCK_THRESHOLD}：暂停 ${pausedCampaigns.length} 个活动、禁用 ${disabledKeywords} 个关键词`
    );
  }

  return { pausedCampaigns, restrictedCampaigns, disabledKeywords };
}
