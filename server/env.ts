// 在其它模块读取 process.env 之前加载项目根目录的 .env
// （auth / sp-api 等模块在 import 时就会读取环境变量，因此本文件必须最先被引入）
import fs from 'fs';
import path from 'path';

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  try {
    process.loadEnvFile(envPath);
    console.log('[env] loaded .env');
  } catch (e) {
    console.warn('[env] failed to load .env:', (e as Error).message);
  }
}
