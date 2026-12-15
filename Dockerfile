# SellerOS 生产镜像（多阶段构建）
# 构建：docker compose up -d --build
# 国内网络优化：Debian 源走阿里云，npm 走 npmmirror
# 如需换源：docker compose build --build-arg APT_MIRROR=mirrors.tuna.tsinghua.edu.cn --build-arg NPM_REGISTRY=https://registry.npmjs.org

ARG NODE_IMAGE=node:20-bookworm-slim

# ---------- 1. 构建阶段：安装依赖、打包前端、精简为生产依赖 ----------
FROM ${NODE_IMAGE} AS build
WORKDIR /app

ARG APT_MIRROR=mirrors.aliyun.com
ARG NPM_REGISTRY=https://registry.npmmirror.com

# better-sqlite3 预编译下载失败时需要本地编译，因此构建阶段保留工具链
# 换成国内 Debian 源，避免 apt 拉包卡住（bookworm 用 deb822 格式的 debian.sources）
RUN for f in /etc/apt/sources.list.d/debian.sources /etc/apt/sources.list; do \
      if [ -f "$f" ]; then \
        sed -i "s@deb.debian.org@${APT_MIRROR}@g; s@security.debian.org@${APT_MIRROR}@g" "$f"; \
      fi; \
    done \
  && apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
# 服务器访问 GitHub 预编译包常超时，这里直接本地编译 better-sqlite3（工具链已装好，结果可缓存）
RUN npm_config_build_from_source=true npm ci --registry="${NPM_REGISTRY}"

COPY . .
# tsc -b && vite build → 前端产物输出到 /app/dist
RUN npm run build

# 只保留生产依赖：原生模块在这里编译/安装，产物与运行镜像同架构同系统，可直接复制
RUN npm prune --omit=dev && npm cache clean --force

# ---------- 2. 运行阶段：复制现成产物，不再安装依赖 ----------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=8000 \
    DATA_DIR=/data \
    STATIC_DIR=/app/public \
    TZ=Asia/Shanghai
WORKDIR /app

COPY package.json ./
# 直接复用构建阶段已精简的生产依赖，运行阶段无需 python/g++ 等编译工具链
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./public
COPY --from=build /app/server ./server
COPY --from=build /app/tsconfig.json ./tsconfig.json

# SQLite 数据库与上传图片都落在 DATA_DIR，生产环境必须挂载持久化卷
RUN mkdir -p /data && chown -R node:node /data /app
USER node

EXPOSE 8000
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--import", "tsx", "server/index.ts"]