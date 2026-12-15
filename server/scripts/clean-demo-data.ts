// 清理演示/测试数据（生产环境上线使用）
//
// 用法（容器内）：
//   docker compose exec sellersos node --import tsx server/scripts/clean-demo-data.ts --yes
//   docker compose exec sellersos node --import tsx server/scripts/clean-demo-data.ts --yes --dry-run
//   docker compose exec sellersos node --import tsx server/scripts/clean-demo-data.ts --yes --with-skills
//
// 会清空：商品、库存、广告活动/关键词/搜索词、关键词竞品、利润、趋势、看板 KPI、
//        货件、供应商、采购单、卖家精灵缓存，以及 seed 出来的演示账号 leo/pikka/wang
// 会保留：管理员账号、店铺配置、技能中心内容（技能库）、系统设置

import '../env.js';
import db, { DATA_DIR } from '../db.js';

const argv = process.argv.slice(2);
if (!argv.includes('--yes')) {
  console.error('该操作会删除全部业务数据，确认请加 --yes 参数');
  console.error('示例：node --import tsx server/scripts/clean-demo-data.ts --yes');
  process.exit(1);
}

const dryRun = argv.includes('--dry-run');
const withSkills = argv.includes('--with-skills');

// 业务数据表：按依赖顺序删除（先子表后主表）；技能库与用户使用记录不在此列
const BUSINESS_TABLES = [
  'purchase_order_items',
  'purchase_orders',
  'shipments',
  'suppliers',
  'products',
  'inventory',
  'campaigns',
  'ad_keywords',
  'ad_search_terms',
  'keywords',
  'competitors',
  'pnl',
  'trend',
  'dashboard_kpi',
  'api_cache',
  'login_log',
];

const DEMO_USERS = ['leo', 'pikka', 'wang'];

function count(table: string): number {
  try {
    return (db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;
  } catch {
    return -1; // 表不存在
  }
}

console.log(`数据库：${DATA_DIR}${dryRun ? '（dry-run，不会写入）' : ''}`);
console.log('清理前：');
for (const t of BUSINESS_TABLES) console.log(`  ${t.padEnd(22)} ${count(t)}`);
console.log(`  ${'users'.padEnd(22)} ${count('users')}（保留管理员）`);

if (dryRun) {
  console.log('dry-run 结束，未做任何修改');
  process.exit(0);
}

const run = db.transaction(() => {
  for (const t of BUSINESS_TABLES) {
    try {
      db.prepare(`DELETE FROM ${t}`).run();
    } catch {
      // 表不存在时忽略
    }
  }
  const marks = DEMO_USERS.map(() => '?').join(',');
  db.prepare(`DELETE FROM users WHERE username IN (${marks})`).run(...DEMO_USERS);
  db.prepare('DELETE FROM user_stores WHERE user_id NOT IN (SELECT id FROM users)').run();
  if (withSkills) db.prepare('DELETE FROM skills').run();
});

// 大批量删除时临时关闭外键检查，结束后校验一次完整性
db.pragma('foreign_keys = OFF');
run();
db.pragma('foreign_keys = ON');

const broken = db.prepare('PRAGMA foreign_key_check').all();
console.log('\n清理后：');
for (const t of BUSINESS_TABLES) console.log(`  ${t.padEnd(22)} ${count(t)}`);
console.log(`  ${'users'.padEnd(22)} ${count('users')}`);
if (withSkills) console.log(`  skills 已清空`);

if (broken.length) {
  console.error('\n外键校验发现问题：', broken);
  process.exit(1);
}
console.log('\n清理完成。生产环境请确认 SEED_DEMO=false，避免重启后重新写入演示数据。');