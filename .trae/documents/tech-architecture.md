## 1. 架构设计

```mermaid
flowchart TD
    subgraph Frontend["前端 (React + Vite)"]
        A[路由层 react-router-dom]
        B[状态管理 zustand]
        C[UI 组件库 Tailwind + Lucide]
        D[页面层 8 个主页面]
        A --> B
        B --> C
        C --> D
    end
    subgraph Data["数据层"]
        E[Mock 数据 TypeScript 常量]
        F[本地状态 zustand store]
    end
    D --> E
    D --> F
```

内部使用 MVP 阶段不依赖真实后端，所有数据由前端 mock 提供，方便快速迭代 UI 和交互。

## 2. 技术选型

- **前端框架**：React 18 + TypeScript
- **构建工具**：Vite（vite-init 模板 `react-ts`）
- **样式**：Tailwind CSS 3
- **路由**：react-router-dom
- **状态管理**：zustand
- **图表**：原生 SVG + CSS 实现（轻量、可定制）
- **图标**：lucide-react
- **后端**：无（前端 mock 数据，后续可接入 Express）
- **数据库**：无（zustand 内存态 + mock 数据文件）

## 3. 路由定义

| 路由 | 用途 |
|------|------|
| `/` | 仪表盘首页，默认路由 |
| `/skills` | 技能中心，支持筛选参数 |
| `/skills/:id` | 技能详情（抽屉式，仍在 /skills 路由下但可分享链接） |
| `/products` | 商品/ASIN 管理 |
| `/ads` | 广告活动管理 |
| `/inventory` | 库存物流管理 |
| `/profit` | 利润分析与费用计算 |
| `/keywords` | 关键词与竞品 |
| `/analytics` | 数据分析与诊断 |
| `/team` | 团队（后续） |

## 4. 数据模型（Mock 数据结构）

### 4.1 Skill 类型

```typescript
interface Skill {
  id: string
  title: string
  scene: SkillScene           // research | keywords | listing | ads | supply | profit | compliance | analytics | ops | ai
  platforms: Platform[]       // amazon-us | amazon-eu | amazon-jp | ...
  dataSources: DataSource[]   // sp-api | seller-sprite | sif | manual
  summary: string
  description: string         // markdown
  steps: string[]             // 操作步骤
  useFor: string[]            // 适用场景关键词
  notUseFor: string[]         // 不适用场景
  inputs: SkillIO             // 输入字段说明
  outputs: SkillIO            // 输出字段说明
  author: string
  stars: number
  usageCount: number
  updatedAt: string
  tags: string[]
}

type SkillScene =
  | 'research' | 'keywords' | 'listing' | 'ads'
  | 'supply' | 'profit' | 'compliance' | 'analytics'
  | 'ops' | 'ai'
```

### 4.2 ASIN 类型

```typescript
interface Product {
  asin: string
  sku: string
  title: string
  image: string
  price: number
  bsr: number
  category: string
  inventory: number
  listingScore: number       // 0-100
  hasVariations: boolean
  ean: string
  brand: string
  status: 'active' | 'inactive' | 'suppressed'
}
```

### 4.3 广告活动类型

```typescript
interface AdCampaign {
  id: string
  name: string
  type: 'SP' | 'SB' | 'SD'
  status: 'enabled' | 'paused' | 'archived'
  budget: number
  spend: number
  clicks: number
  impressions: number
  orders: number
  sales: number
  acos: number              // %
  roas: number
  ctr: number               // %
  cpc: number
  cvr: number               // %
}
```

### 4.4 仪表盘 KPI 类型

```typescript
interface DashboardKPI {
  todaySales: { value: number; delta: number }
  todayOrders: { value: number; delta: number }
  avgAcos: { value: number; delta: number }
  inventoryDays: { value: number; delta: number }
  organicSessions: { value: number; delta: number }
  conversionRate: { value: number; delta: number }
}
```

## 5. 目录结构

```
src/
├── components/
│   ├── Sidebar.tsx           # 左侧导航
│   ├── TopBar.tsx            # 顶部栏（搜索 + 用户）
│   ├── KpiCard.tsx           # KPI 卡片
│   ├── HealthRing.tsx        # 健康度环形图
│   ├── TrendChart.tsx        # 销售趋势折线图
│   ├── SkillCard.tsx         # 技能卡片
│   ├── SkillDetail.tsx       # 技能详情抽屉
│   ├── FilterBar.tsx         # 技能中心筛选栏
│   ├── DataTable.tsx         # 通用数据表格
│   ├── StatusBadge.tsx       # 状态徽章
│   └── ProfitWaterfall.tsx   # 利润瀑布图
├── pages/
│   ├── Dashboard.tsx
│   ├── SkillsHub.tsx
│   ├── Products.tsx
│   ├── Ads.tsx
│   ├── Inventory.tsx
│   ├── Profit.tsx
│   ├── Keywords.tsx
│   └── Analytics.tsx
├── data/
│   ├── skills.ts             # 30+ 条精选 Skill mock 数据
│   ├── products.ts
│   ├── ads.ts
│   ├── inventory.ts
│   └── dashboard.ts
├── store/
│   └── useStore.ts           # zustand store（收藏、筛选等）
├── types/
│   └── index.ts              # 类型定义
├── utils/
│   └── format.ts             # 数字/货币/百分比格式化
├── App.tsx
├── main.tsx
└── index.css
```

## 6. 关键设计决策

1. **纯前端 + Mock 起步**：内部 MVP 阶段无后端，数据放在 `src/data/` 下的 TypeScript 文件中，结构贴近真实 API 响应，后续可无痛替换为 fetch 调用
2. **图表用 SVG 原生绘制**：避免引入 recharts/chart.js 等重量级依赖，自己实现轻量折线图和环形图，完全可控样式
3. **技能详情用抽屉而非独立页**：保持在 Skills Hub 上下文内，URL 可分享但视觉上不跳转
4. **场景配色**：每个 Skill 场景（广告/Listing/库存等）配一个独特左侧色条，帮助用户快速视觉定位
5. **暗色主题优先**：运维/数据平台天然适合暗色，减少视觉疲劳，强调数据对比度
