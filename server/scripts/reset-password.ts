// 快速重置用户密码（生产环境在容器内执行，无需登录管理后台）
//
// 用法：
//   docker compose exec sellersos node --import tsx server/scripts/reset-password.ts <用户名> <新密码>
//   docker compose exec sellersos node --import tsx server/scripts/reset-password.ts --list
//
// 本地开发可直接：
//   npm run reset-password -- admin 新的密码

import '../env.js';
import bcrypt from 'bcryptjs';
import db, { DATA_DIR } from '../db.js';

const args = process.argv.slice(2).filter((a) => a !== '--');

function listUsers() {
  const rows = db
    .prepare('SELECT username, name, role, status FROM users ORDER BY username')
    .all() as { username: string; name: string; role: string; status: string }[];
  console.log(`数据库：${DATA_DIR}`);
  console.log('用户名\t角色\t状态\t姓名');
  for (const r of rows) console.log(`${r.username}\t${r.role}\t${r.status}\t${r.name}`);
}

if (args[0] === '--list' || args[0] === '-l') {
  listUsers();
  process.exit(0);
}

const [username, newPassword] = args;

if (!username || !newPassword) {
  console.error('用法：reset-password.ts <用户名> <新密码>');
  console.error('     reset-password.ts --list   （查看可重置的账号）');
  process.exit(1);
}

if (newPassword.length < 8) {
  console.error('新密码至少 8 位');
  process.exit(1);
}

const user = db
  .prepare('SELECT id, username FROM users WHERE username = ?')
  .get(username) as { id: string; username: string } | undefined;

if (!user) {
  console.error(`用户不存在：${username}`);
  listUsers();
  process.exit(1);
}

const now = new Date().toISOString();
const run = db.transaction(() => {
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    bcrypt.hashSync(newPassword, 10),
    now,
    user.id
  );
  // 密码变更后吊销该用户所有 refresh token，强制重新登录
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(user.id);
});

run();
console.log(`已重置 ${user.username} 的密码，并吊销其所有登录会话。`);