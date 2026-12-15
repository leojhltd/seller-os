// SP-API 数据同步：连通性自检、FBA 库存、商品目录
// 只使用卖家已授权的只读接口，不修改亚马逊侧数据。
import db from '../db.js';
import { spGet, SpApiError, type SpConfig } from './spApiClient.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// GET /sellers/v1/marketplaceParticipations —— 校验 LWA 与授权是否有效
export async function testConnection(cfg: SpConfig) {
  const data = await spGet<any>(cfg, '/sellers/v1/marketplaceParticipations');
  const list: any[] = data?.payload || [];
  return {
    count: list.length,
    region: cfg.region,
    marketplaces: list.map((p) => ({
      id: p.marketplace?.id,
      name: p.marketplace?.name,
      countryCode: p.marketplace?.countryCode,
    })),
  };
}

// FBA 库存同步：更新当前店铺 inventory 表的可售/预留/不可售数量
export async function syncInventory(storeId: string, cfg: SpConfig) {
  let nextToken: string | undefined;
  let pages = 0;
  let fetched = 0;
  let updated = 0;
  let unmatched = 0;

  do {
    const data = await spGet<any>(cfg, '/fba/inventory/v1/summaries', {
      details: 'true',
      granularityType: 'Marketplace',
      granularityId: cfg.marketplaceId,
      marketplaceIds: cfg.marketplaceId,
      nextToken,
    });
    const summaries: any[] = data?.payload?.inventorySummaries || [];
    fetched += summaries.length;

    for (const s of summaries) {
      const sku = String(s.sellerSku || '');
      if (!sku) continue;
      const fulfillable = Number(s.inventoryDetails?.fulfillableQuantity ?? 0);
      const reserved = Number(s.inventoryDetails?.reservedQuantity?.totalReservedQuantity ?? 0);
      const unsellable = Number(s.inventoryDetails?.unfulfillableQuantity?.totalUnfulfillableQuantity ?? 0);
      const info = db
        .prepare('UPDATE inventory SET afn_fulfillable = ?, afn_reserved = ?, afn_unsellable = ? WHERE store_id = ? AND sku = ?')
        .run(fulfillable, reserved, unsellable, storeId, sku);
      if (info.changes > 0) updated++;
      else unmatched++;
    }

    nextToken = data?.payload?.nextToken || undefined;
    pages++;
  } while (nextToken && pages < 10); // 最多 10 页，避免异常分页拖垮服务

  return { pages, fetched, updated, unmatched, marketplaceId: cfg.marketplaceId };
}

// 商品目录同步：按当前店铺本地 ASIN 逐个拉取标题 / 品牌 / 主图
export async function syncCatalog(storeId: string, cfg: SpConfig, limit = 20) {
  const asins = (
    db.prepare('SELECT asin FROM products WHERE store_id = ? ORDER BY bsr ASC LIMIT ?').all(storeId, limit) as { asin: string }[]
  ).map((r) => r.asin);

  let updated = 0;
  const failed: { asin: string; message: string }[] = [];
  let firstError: unknown = null;

  for (let i = 0; i < asins.length; i++) {
    const asin = asins[i];
    if (i > 0) await sleep(300); // 目录接口限流保护
    try {
      const data = await spGet<any>(cfg, `/catalog/2022-04-01/items/${encodeURIComponent(asin)}`, {
        marketplaceIds: cfg.marketplaceId,
        includedData: 'summaries,images',
      });
      const summary = data?.summaries?.[0];
      const title: string | undefined = summary?.itemName;
      const brand: string | undefined = summary?.brand;
      const image: string | undefined = data?.images?.[0]?.images?.[0]?.link;
      if (!title && !brand && !image) continue;
      const info = db
        .prepare(
          'UPDATE products SET title = COALESCE(?, title), brand = COALESCE(?, brand), image = COALESCE(?, image) WHERE store_id = ? AND asin = ?'
        )
        .run(title ?? null, brand ?? null, image ?? null, storeId, asin);
      if (info.changes > 0) updated++;
    } catch (e) {
      // 授权/网络类错误与具体 ASIN 无关，直接中断
      if (e instanceof SpApiError && (e.code === 'LWA_TOKEN_ERROR' || e.status === 0)) throw e;
      firstError = firstError || e;
      if (e instanceof SpApiError && e.status === 429) {
        failed.push({ asin, message: '触发限流，请稍后重试' });
        break;
      }
      failed.push({ asin, message: (e as Error).message });
    }
  }

  // 全部失败（常见于凭证/授权异常）时向上抛出，避免把故障伪装成成功
  if (asins.length > 0 && updated === 0 && failed.length === asins.length && firstError) {
    throw firstError;
  }

  return { requested: asins.length, updated, failed };
}
