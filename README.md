# SellerOS

亚马逊卖家智能管理平台。前端 React + TypeScript + Vite + Tailwind，后端 Express + SQLite，支持多店铺、多角色权限、SP-API 数据同步与技能中心 AI 推理。

---

## 功能说明

### 仪表盘

- 今日快照 KPI：销售额、订单量、平均 ACOS、库存周转天数、自然访客、转化率，带环比涨跌
- 销售趋势图：支持 7 / 30 / 90 天切换
- 待办事项：库存、广告、Listing、合规四类，可点击跳转到对应业务页
- 店铺健康度环形图
- 「当前店铺 / 全部汇总」统计范围切换（多店铺时出现）

### 技能中心

- 技能库：按场景、平台、数据源分类，支持搜索与筛选
- 技能详情：适用场景、不适用场景、输入输出字段、执行步骤
- 一键执行：优先走 AI 推理产出交付物，未配置 AI 时回退模拟执行
- 执行记录：保留历史运行结果、耗时、每步日志
- 收藏与使用记录，创建自定义技能
- AI 模型配置：OpenAI 兼容接口，支持界面配置（优先级高于环境变量），API Key 加密存储

### 商品管理

- 商品列表：ASIN、SKU、标题、图片、价格、BSR、类目、库存、Listing 评分
- 商品图片上传与编辑
- Excel 批量导入
- 卖家精灵选品检索，按条件筛选后一键导入为商品
- Listing 生成与更新，可回写亚马逊

### 广告管理

- Campaign 列表：类型（SP / SB / SD）、状态、预算、花费、点击、曝光、订单、销售额、ACOS、ROAS、CTR、CPC、CVR
- 广告活动启用 / 暂停
- 投放关键词：匹配类型、当前竞价、建议竞价、效果数据，支持在线调价
- Search Term 报告：查看客户实际搜索词，一键添加为投放关键词
- 广告诊断：按 ACOS 与花费占比给出优化建议
- 从亚马逊广告 API 同步数据

### 库存物流

- 库存明细：FBA 可售、预留、不可售、90 天以上库龄、近 30 天销量、可售天数
- 补货建议：按可售天数计算建议补货量
- 货件管理：创建发货单，跟踪草稿 / 在途 / 已收货 / 已取消状态
- 从 SP-API 同步库存

### 采购管理

- 采购单：供应商、SKU、数量、单价、状态流转
- 收货入库：确认收货后自动增加对应 SKU 库存
- 供应商档案维护

### 利润分析

- 月度 P&L：收入、成本、广告费、物流费、其他费用
- 利润计算器：按输入参数测算单品利润与毛利率
- 瀑布图展示收入到净利的拆解
- 财务角色只读查看

### 关键词与竞品

- 关键词库：核心词 / 长尾词 / 竞品词 / 品牌词分类
- 关键词指标：搜索量、CPC、竞争度、当前排名、目标排名、趋势
- 竞品监控：ASIN、价格、BSR、评论数、评分及变动

### 数据分析

- 销量筛查：按创建时间、首单时间区间筛选
- 销量数量区间筛选（大于 / 小于指定件数）
- 统计范围切换：当前店铺 或 全部可访问店铺汇总
- 汇总卡片 + 明细表格，支持排序
- 销售漏斗、流量来源、分时段数据、销售趋势图

### 用户与权限

四种角色，权限粒度到操作级：

| 角色 | 说明 |
| --- | --- |
| `admin` | 全部权限，含用户管理与店铺管理 |
| `supervisor` | 业务全权限 + SP-API 同步 + 卖家精灵配置，无用户管理 |
| `operator` | 商品、广告、库存、采购的只读或操作权限，无利润报表与用户管理 |
| `finance` | 仪表盘、采购只读、利润报表、数据分析 |

支持创建用户、修改角色、启停账号、重置密码。

### 店铺与第三方接入

- 多店铺管理：店铺名称、平台、区域、Marketplace ID、Seller ID
- 店铺级 SP-API 凭证：Client ID / Secret / Refresh Token，加密后入库
- 用户与店铺绑定，非管理员只能看到被授权的店铺
- SP-API 连通性测试、库存同步、商品目录同步
- 卖家精灵 API Key 配置、数据同步、缓存清理

### 登录与安全

- JWT 登录，Access Token + Refresh Token 双令牌
- 登录接口限流
- 密码 bcrypt 加密存储
- 前端路由守卫 + 后端接口权限校验双层控制
- 生产环境支持修改密码、密码重置脚本

### 界面

- 深色主题，响应式布局
- 移动端侧边栏抽屉 + 顶栏汉堡菜单
- 表格横向滚动适配小屏

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | React 18、TypeScript、Vite 6、Tailwind CSS 3、Zustand、React Router 7、Recharts、Lucide |
| 后端 | Node.js 20、Express 4、tsx、better-sqlite3 |
| 数据库 | SQLite（WAL 模式，外键开启） |
| 认证 | jsonwebtoken、bcryptjs |
| 部署 | Docker 多阶段构建、Docker Compose、Nginx 反向代理（可选） |

---

## 目录结构

```text
.
├── src/                     # 前端源码
│   ├── components/          # 通用组件（Sidebar、TopBar、图表、弹窗等）
│   ├── pages/               # 业务页面
│   ├── store/               # Zustand 状态（登录态、店铺、技能）
│   ├── lib/                 # API 封装、权限定义
│   └── data/                # 技能库静态数据
├── server/                  # 后端源码
│   ├── index.ts             # Express 入口、路由挂载、静态资源
│   ├── db.ts                # 建表、初始化、演示数据 seed
│   ├── permissions.ts       # 角色权限矩阵
│   ├── middleware/          # 认证、权限、店铺上下文
│   ├── routes/              # 各业务模块路由
│   ├── services/            # SP-API、广告 API、卖家精灵、AI、缓存、加密
│   └── scripts/             # 运维脚本（重置密码、清理数据、同步）
├── Dockerfile               # 生产镜像（多阶段构建）
├── docker-compose.yml       # Compose 编排
├── .env.example             # 环境变量模板
└── build.sh / run.sh        # 非 Docker 部署脚本
```

---

## 本地开发

要求 Node.js 20+。

```bash
npm install
cp .env.example .env      # 按需填写
npm run dev:all           # 同时启动前端 5173 和后端 4000
```

也可分开启动：

```bash
npm run server            # 后端 http://localhost:4000
npm run dev               # 前端 http://localhost:5173，代理 /api 与 /uploads
```

开发模式（`NODE_ENV` 非 production）默认写入演示数据，方便查看界面。

常用命令：

```bash
npm run check             # 类型检查
npm run build             # 构建前端产物到 dist/
npm run lint              # ESLint
```

---

## Docker 部署（生产环境）

### 1. 准备代码

```bash
git clone https://github.com/leojhltd/seller-os.git /opt/aiamazon
cd /opt/aiamazon
```

### 2. 配置环境变量

```bash
cp .env.example .env
```

编辑 `.env`，至少设置：

```env
JWT_SECRET=用 openssl rand -hex 32 生成
STORE_SECRET=用 openssl rand -hex 32 生成
ADMIN_USERNAME=admin
ADMIN_PASSWORD=你的初始化密码
SEED_DEMO=false
```

首次启动时，若 `users` 表为空，会按 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 创建一个管理员。不填密码则随机生成，并在容器日志中打印一次。

`SEED_DEMO` 在 `docker-compose.yml` 中已固定为 `false`，Compose 的 `environment` 优先级高于 `env_file`，生产环境不会写入演示数据。

### 3. 构建并启动

```bash
docker compose up -d --build
```

查看状态与日志：

```bash
docker compose ps
docker compose logs -f --tail=100 sellersos
```

健康检查：

```bash
curl -fsS http://127.0.0.1:8000/api/health
```

期望返回：

```json
{"success":true,"message":"ok","data":{"uptime":1.23,"ts":1700000000000}}
```

### 4. 国内网络构建参数

Dockerfile 默认使用阿里云 APT 源和 npmmirror npm 源。需要换源时：

```bash
docker compose build \
  --build-arg APT_MIRROR=mirrors.tuna.tsinghua.edu.cn \
  --build-arg NPM_REGISTRY=https://registry.npmjs.org
docker compose up -d
```

### 5. Nginx 反向代理（可选）

```nginx
server {
    listen 443 ssl;
    server_name your-domain.com;

    ssl_certificate     /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    client_max_body_size 20m;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

`client_max_body_size` 需要放宽，商品图片以 DataURL 上传。

---

## 数据持久化

SQLite 数据库、WAL 文件和上传图片统一存放在 `DATA_DIR`（Docker 中为 `/data`），由命名卷 `sellersos-data` 挂载：

```yaml
volumes:
  - sellersos-data:/data
```

```text
/data
├── sellers.db
├── sellers.db-wal
├── sellers.db-shm
└── uploads/          # 商品图片
```

容器重建、`docker compose down`、重新构建镜像都不会丢失数据。只有 `docker compose down -v` 或手动删除卷才会清空。

确认卷的挂载位置：

```bash
docker volume ls | grep sellersos-data
docker inspect sellersos --format '{{range .Mounts}}{{.Name}} -> {{.Destination}}{{"\n"}}{{end}}'
```

---

## 运维命令

### 重置密码

```bash
docker compose exec sellersos \
  node --import tsx server/scripts/reset-password.ts <用户名> <新密码>
```

不传参数时列出所有用户：

```bash
docker compose exec sellersos \
  node --import tsx server/scripts/reset-password.ts --list
```

密码至少 8 位。修改后会吊销该用户的 Refresh Token。

### 清理演示数据

> **警告**：该脚本会 `DELETE` 整张业务表，不区分测试数据与真实数据。生产库中如已有真实业务记录，请不要执行。

先预览（不写入）：

```bash
docker compose exec sellersos \
  node --import tsx server/scripts/clean-demo-data.ts --yes --dry-run
```

确认后执行：

```bash
docker compose exec sellersos \
  node --import tsx server/scripts/clean-demo-data.ts --yes
```

清理范围：商品、库存、广告活动、广告关键词、搜索词、关键词库、竞品、利润、趋势、看板 KPI、货件、供应商、采购单、API 缓存、登录日志，以及 `leo` / `pikka` / `wang` 三个演示账号。

保留：管理员与其他用户、店铺配置、系统设置、技能库。

加 `--with-skills` 会同时清空技能库。

### 备份与恢复

```bash
# 备份
docker compose exec -T sellersos sh -c \
  'cp /data/sellers.db /data/backup-$(date +%Y%m%d-%H%M%S).db'

# 导出到宿主机
docker compose cp sellersos:/data/sellers.db ./sellers-backup.db

# 恢复
docker compose stop sellersos
docker compose cp ./sellers-backup.db sellersos:/data/sellers.db
docker compose start sellersos
```

### 更新版本

```bash
cd /opt/aiamazon
git pull --ff-only origin main
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:8000/api/health
```

---

## 环境变量说明

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `JWT_SECRET` | 是 | JWT 签名密钥，`openssl rand -hex 32` |
| `STORE_SECRET` | 建议 | 店铺凭证加密密钥，留空回退到 `JWT_SECRET` |
| `ADMIN_USERNAME` | 否 | 初始管理员用户名，默认 `admin` |
| `ADMIN_PASSWORD` | 否 | 初始管理员密码，仅首次建号生效 |
| `SEED_DEMO` | 否 | 是否写入演示数据，生产保持 `false` |
| `NODE_ENV` | 否 | Compose 中固定为 `production` |
| `PORT` | 否 | 服务端口，默认 `8000` |
| `DATA_DIR` | 否 | 数据目录，Docker 中为 `/data` |
| `STATIC_DIR` | 否 | 前端产物目录，Docker 中为 `/app/public` |
| `TZ` | 否 | 时区，默认 `Asia/Shanghai` |
| `AI_API_BASE_URL` | 否 | OpenAI 兼容接口地址 |
| `AI_API_KEY` | 否 | AI 接口密钥 |
| `AI_MODEL` | 否 | 模型名，默认 `gpt-4o-mini` |
| `AI_ENABLED` | 否 | 设为 `false` 时技能回退模拟执行 |
| `SP_API_CLIENT_ID` | 否 | SP-API LWA Client ID |
| `SP_API_CLIENT_SECRET` | 否 | SP-API LWA Client Secret |
| `SP_API_REFRESH_TOKEN` | 否 | SP-API Refresh Token |
| `SP_API_REGION` | 否 | `na` / `eu` / `fe` |
| `SP_API_MARKETPLACE_ID` | 否 | 默认 `ATVPDKIKX0DER`（美国站） |

SP-API 与卖家精灵凭证也可在界面中按店铺配置，界面配置优先。

---

## 主要接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查（免认证） |
| POST | `/api/auth/login` | 登录 |
| POST | `/api/auth/refresh` | 刷新 Token |
| GET | `/api/auth/me` | 当前用户与权限 |
| POST | `/api/auth/change-password` | 修改密码 |
| GET | `/api/dashboard/kpi` | 仪表盘 KPI |
| GET | `/api/dashboard/trend` | 销售趋势 |
| GET | `/api/dashboard/todos` | 待办事项 |
| GET | `/api/products` | 商品列表 |
| GET | `/api/products/research` | 卖家精灵选品检索 |
| POST | `/api/products/import` | 批量导入商品 |
| GET | `/api/ads` | 广告活动列表 |
| GET | `/api/ads/keywords` | 投放关键词 |
| GET | `/api/ads/search-terms` | 搜索词报告 |
| POST | `/api/ads/diagnose` | 广告诊断 |
| GET | `/api/inventory` | 库存明细 |
| GET | `/api/inventory/restock` | 补货建议 |
| POST | `/api/inventory/shipments` | 创建货件 |
| GET | `/api/purchase` | 采购单列表 |
| POST | `/api/purchase/:id/receive` | 采购单收货 |
| GET | `/api/profit/pnl` | 月度利润表 |
| POST | `/api/profit/calculate` | 利润测算 |
| GET | `/api/keywords/keywords` | 关键词库 |
| GET | `/api/keywords/competitors` | 竞品列表 |
| GET | `/api/analytics/product-sales` | 销量筛查 |
| GET | `/api/stores/mine` | 当前用户可访问店铺 |
| GET | `/api/sp/status` | SP-API 授权状态 |
| POST | `/api/sp/sync/inventory` | 同步库存 |
| GET | `/api/skills` | 技能列表 |

除 `/api/health` 与 `/api/auth/*` 外，其余接口都需要 `Authorization: Bearer <token>`。

---

## 安全建议

- `.env` 不提交到 Git，已在 `.gitignore` 与 `.dockerignore` 中排除
- 生产环境必须设置 `JWT_SECRET` 与 `STORE_SECRET`，不要使用默认值
- 首次部署后立即在界面修改管理员密码
- 定期备份 `/data/sellers.db`
- 建议只通过 HTTPS 暴露服务，可用 Nginx + Let's Encrypt

---

## License

私有项目，未经授权不得分发。
