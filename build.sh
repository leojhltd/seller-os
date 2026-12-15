#!/bin/sh
# SellerOS FunctionWeb build script
# Node.js 20 + Express + SQLite + React(Vite)
set -eu

export NPM_CONFIG_REGISTRY='https://registry.npmjs.org/'

# 1. 安装依赖（远程构建从官方 npm registry）
npm ci --registry='https://registry.npmjs.org/'

# 2. 前端编译：Vite → web-dist/（临时目录）
npx vite build --outDir web-dist

# 3. 生产裁剪：移除 devDependencies
npm prune --omit=dev

# 4. 组装 output_dir = dist/
rm -rf dist
mkdir -p dist

# 运行入口
cp run.sh dist/
chmod 755 dist/run.sh

# 后端源码（tsx 直接运行 .ts，不需要预编译）
cp -R server dist/server

# 包元数据 + 配置（runtime 需要）
cp package.json package-lock.json dist/
cp tsconfig.json dist/
cp vite.config.ts dist/
cp tailwind.config.js dist/ 2>/dev/null || true
cp postcss.config.js dist/ 2>/dev/null || true

# 生产依赖（better-sqlite3 native 会在这里被远程 Linux 平台重新安装/编译）
cp -R node_modules dist/node_modules

# 前端编译产物（index.html + assets/）
cp -R web-dist/* dist/

# 清理临时
rm -rf web-dist

echo "=== build complete: $(ls dist | tr '\n' ' ') ==="
