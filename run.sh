#!/bin/sh
# SellerOS runtime entry
# Production mode: Express serves both API (/api/*) and frontend static files
# PORT 由部署平台注入（默认 8000），Express 绑定 0.0.0.0
set -eu

export PORT="${PORT:-8000}"
export NODE_ENV=production

echo "=== SellerOS starting on port $PORT ==="

# tsx 直接运行 TypeScript 后端（无需预编译）
# cwd 已是 output_dir（dist/），server/index.ts 相对路径正确
exec npx tsx server/index.ts
