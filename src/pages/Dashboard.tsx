import KpiCard from '@/components/KpiCard';
import HealthRing from '@/components/HealthRing';
import TrendChart from '@/components/TrendChart';
import { SKILLS } from '@/data/skills';
import { useStore } from '@/store/useStore';
import { fmtCurrency, fmtPercent, fmtNumber } from '@/utils/format';
import { AlertTriangle, Package, Megaphone, FileText, ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import SkillDetail from '@/components/SkillDetail';
import { dashboardApi, type DashboardKpi, type TrendPoint, type TodoItem } from '@/lib/api';
import { useStoresStore } from '@/store/stores';

const TODO_ICONS: Record<string, any> = {
  库存: Package, 广告: Megaphone, Listing: FileText, 合规: AlertTriangle,
};

// 待办事项类型 → 对应业务路由
const TODO_ROUTE: Record<string, string> = {
  Listing: '/products',
  库存: '/inventory',
  广告: '/ads',
  合规: '/analytics',
};

export default function Dashboard() {
  const [kpi, setKpi] = useState<DashboardKpi | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [scope, setScope] = useState<'store' | 'all'>('store');
  const [trendDays, setTrendDays] = useState<7 | 30 | 90>(30);
  const storeCount = useStoresStore((s) => s.stores.length);
  const navigate = useNavigate();

  useEffect(() => {
    const q = scope === 'all' ? 'all' as const : undefined;
    dashboardApi.kpi(q).then(setKpi).catch(() => setKpi(null));
    dashboardApi.todos(q).then(setTodos).catch(() => setTodos([]));
  }, [scope]);

  useEffect(() => {
    const q = scope === 'all' ? 'all' as const : undefined;
    dashboardApi.trend(trendDays, q).then(setTrend).catch(() => setTrend([]));
  }, [scope, trendDays]);

  const { starred, recent, toggleStar, markUsed } = useStore();
  const [openSkill, setOpenSkill] = useState<string | null>(null);

  const recentSkills = useMemo(
    () => recent.map((id) => SKILLS.find((s) => s.id === id)!).filter(Boolean),
    [recent]
  );
  const open = openSkill ? SKILLS.find((s) => s.id === openSkill) : null;

  return (
    <div className="p-4 md:p-6 space-y-6 page-bg">
      {/* KPI */}
      <section>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div className="flex items-center gap-3">
            <h2 className="section-title">
              今日快照{scope === 'all' ? ` · 全部店铺汇总（${storeCount} 店）` : ''}
            </h2>
            {storeCount > 1 && (
              <div className="flex items-center gap-1">
                <button onClick={() => setScope('store')} className={`btn-tab ${scope === 'store' ? 'btn-tab-active' : ''}`}>
                  当前店铺
                </button>
                <button onClick={() => setScope('all')} className={`btn-tab ${scope === 'all' ? 'btn-tab-active' : ''}`}>
                  全部汇总
                </button>
              </div>
            )}
          </div>
          <span className="text-xs text-text-muted">
            {scope === 'all' ? '聚合所有可访问店铺' : '数据每 15 分钟刷新'}
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {!kpi && (
            <div className="card p-5 col-span-full text-center text-xs text-text-muted">暂无 KPI 数据</div>
          )}
          {kpi && (
            <>
              <KpiCard label="今日销售额" kpi={kpi.todaySales} formatter={(v) => fmtCurrency(v)} />
              <KpiCard label="今日订单" kpi={kpi.todayOrders} formatter={(v) => fmtNumber(v)} />
              <KpiCard label="平均 ACOS" kpi={kpi.avgAcos} formatter={(v) => fmtPercent(v)} inverted />
              <KpiCard label="库存周转天数" kpi={kpi.inventoryDays} formatter={(v) => `${v} 天`} inverted />
              <KpiCard label="自然访客" kpi={kpi.organicSessions} formatter={(v) => fmtNumber(v)} />
              <KpiCard label="转化率" kpi={kpi.conversionRate} formatter={(v) => fmtPercent(v)} />
            </>
          )}
        </div>
      </section>

      {/* 趋势 + 健康度 */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="card p-5 xl:col-span-2 fade-in-up">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
            <h2 className="section-title">{trendDays} 天销售趋势</h2>
            <div className="flex items-center gap-2">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setTrendDays(d)}
                  className={`btn-tab ${trendDays === d ? 'btn-tab-active' : ''}`}
                >
                  {d}D
                </button>
              ))}
            </div>
          </div>
          {trend.length > 0 ? (
            <TrendChart data={trend} height={260} />
          ) : (
            <div className="h-[260px] flex items-center justify-center text-xs text-text-muted">暂无趋势数据</div>
          )}
        </div>
        <div className="card p-5 fade-in-up">
          <h2 className="section-title mb-4">店铺健康度</h2>
          <div className="grid grid-cols-2 gap-3">
            <HealthRing label="Listing 质量" value={82} />
            <HealthRing label="广告健康" value={74} />
            <HealthRing label="库存健康" value={56} />
            <HealthRing label="账号健康" value={95} />
          </div>
        </div>
      </section>

      {/* 待办 + 最近 Skill */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="card p-5 xl:col-span-2 fade-in-up">
          <div className="flex items-center justify-between mb-4">
            <h2 className="section-title">待办事项</h2>
            <button className="btn-ghost" onClick={() => navigate('/skills')}>全部查看</button>
          </div>
          <div className="space-y-2">
            {todos.length === 0 && (
              <div className="py-8 text-center text-xs text-text-muted">暂无待办事项</div>
            )}
            {todos.map((t, i) => {
              const Icon = TODO_ICONS[t.type] || Package;
              const route = TODO_ROUTE[t.type];
              const color =
                t.level === 'urgent'
                  ? 'text-rose bg-rose/10 border-rose/30'
                  : t.level === 'warning'
                  ? 'text-amber bg-amber/10 border-amber/30'
                  : 'text-sky bg-sky/10 border-sky/30';
              return (
                <div
                  key={i}
                  role="button"
                  tabIndex={0}
                  onClick={() => route && navigate(route)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && route && navigate(route)}
                  className={`flex items-start gap-3 p-3 rounded-lg border border-border transition-colors ${
                    route ? 'cursor-pointer bg-bg-3/40 hover:border-amber/50 hover:bg-amber/5' : 'bg-bg-3/40'
                  }`}
                >
                  <div className={`shrink-0 w-8 h-8 rounded-md border flex items-center justify-center ${color}`}>
                    <Icon size={15} strokeWidth={1.8} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-text-muted font-mono uppercase tracking-wider">{t.type}</span>
                      <span className={`text-[10px] font-mono px-1.5 rounded ${
                        t.level === 'urgent' ? 'bg-rose/15 text-rose' :
                        t.level === 'warning' ? 'bg-amber/15 text-amber' : 'bg-sky/15 text-sky'
                      }`}>
                        {t.level === 'urgent' ? '紧急' : t.level === 'warning' ? '注意' : '提示'}
                      </span>
                    </div>
                    <div className="text-sm text-text-primary font-medium mt-0.5">{t.title}</div>
                    <div className="text-xs text-text-muted mt-1">{t.hint}</div>
                  </div>
                  {route && (
                    <span className="shrink-0 text-text-muted transition-colors group-hover:text-amber">
                      <ArrowRight size={16} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="card p-5 fade-in-up">
          <div className="flex items-center justify-between mb-4">
            <h2 className="section-title">最近使用的 Skill</h2>
            <button className="btn-ghost" onClick={() => navigate('/skills')}>更多</button>
          </div>
          <div className="space-y-2">
            {recentSkills.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  markUsed(s.id);
                  setOpenSkill(s.id);
                }}
                className="w-full flex items-start gap-3 p-2.5 rounded-md hover:bg-bg-3 transition-colors text-left group"
              >
                <div className="shrink-0 w-1 h-full min-h-[36px] rounded" style={{
                  backgroundColor: sceneBarColor(s.scene),
                }} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-text-primary font-medium truncate group-hover:text-amber transition-colors">
                    {s.title}
                  </div>
                  <div className="text-[11px] text-text-muted mt-0.5 truncate">{s.summary}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {open && (
        <SkillDetail
          skill={open}
          starred={starred.has(open.id)}
          onStar={() => toggleStar(open.id)}
          onClose={() => setOpenSkill(null)}
        />
      )}
    </div>
  );
}

function sceneBarColor(scene: string) {
  const map: Record<string, string> = {
    research: '#8B5CF6', keywords: '#EC4899', listing: '#06B6D4',
    ads: '#F59E0B', supply: '#14B8A6', profit: '#22C55E',
    compliance: '#A78BFA', analytics: '#3B82F6', ops: '#64748B', ai: '#F472B6',
  };
  return map[scene] || '#64748B';
}
