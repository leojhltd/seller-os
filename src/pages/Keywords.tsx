import { useEffect, useState } from 'react';
import { Search, ArrowUp, ArrowDown, Minus, Eye, Plus } from 'lucide-react';
import { keywordsApi } from '@/lib/api';

const INTENT_META: Record<string, { label: string; color: string }> = {
  core: { label: '核心词', color: 'bg-skill-ads/15 text-skill-ads border-skill-ads/30' },
  longtail: { label: '长尾词', color: 'bg-skill-listing/15 text-skill-listing border-skill-listing/30' },
  competitor: { label: '竞品词', color: 'bg-skill-compliance/15 text-skill-compliance border-skill-compliance/30' },
  brand: { label: '品牌词', color: 'bg-skill-analytics/15 text-skill-analytics border-skill-analytics/30' },
};

export default function Keywords() {
  const [intent, setIntent] = useState<'all' | 'core' | 'longtail' | 'competitor' | 'brand'>('all');
  const [kws, setKws] = useState<any[]>([]);
  const [cps, setCps] = useState<any[]>([]);

  useEffect(() => {
    keywordsApi.list(intent === 'all' ? undefined : intent).then(setKws).catch(() => setKws([]));
  }, [intent]);

  useEffect(() => {
    keywordsApi.competitors().then(setCps).catch(() => setCps([]));
  }, []);

  const filtered = kws;
  const competitors = cps;

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">关键词与竞品</h2>
          <p className="text-xs text-text-muted mt-1">关键词库 · 竞品 ASIN 监控</p>
        </div>
        <button className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed" disabled title="新增关键词功能开发中">
          <Plus size={16} strokeWidth={2} /> 新增关键词
        </button>
      </div>

      {/* Keywords */}
      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <Search size={14} className="text-text-muted" />
          <span className="text-xs text-text-muted">按意图筛选:</span>
          {(['all', 'core', 'longtail', 'competitor', 'brand'] as const).map((i) => (
            <button
              key={i}
              onClick={() => setIntent(i)}
              className={`px-3 py-1 text-xs rounded transition-colors ${
                intent === i ? 'bg-bg-4 text-amber border border-amber/30' : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              {i === 'all' ? '全部' : INTENT_META[i].label}
            </button>
          ))}
        </div>

        <div className="table-scroll">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="border-b border-border text-[11px] text-text-muted uppercase tracking-wider">
              <th className="px-3 py-2.5 text-left font-medium">关键词</th>
              <th className="px-3 py-2.5 text-center font-medium">意图</th>
              <th className="px-3 py-2.5 text-right font-medium">搜索量</th>
              <th className="px-3 py-2.5 text-right font-medium">CPC</th>
              <th className="px-3 py-2.5 text-right font-medium">竞争度</th>
              <th className="px-3 py-2.5 text-right font-medium">当前排名</th>
              <th className="px-3 py-2.5 text-right font-medium">目标</th>
              <th className="px-3 py-2.5 text-center font-medium">趋势</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-xs text-text-muted">暂无关键词数据</td>
              </tr>
            )}
            {filtered.map((k) => {
              const meta = INTENT_META[k.intent];
              const TrendIcon = k.trend === 'up' ? ArrowUp : k.trend === 'down' ? ArrowDown : Minus;
              const trendColor = k.trend === 'up' ? 'text-emerald' : k.trend === 'down' ? 'text-rose' : 'text-text-muted';
              return (
                <tr key={k.id} className="border-b border-border/60 hover:bg-bg-3/40">
                  <td className="px-3 py-2.5 text-text-primary font-medium">{k.term}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={`chip-scene border ${meta.color}`}>{meta.label}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right mono text-text-secondary">{k.searchVol.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right mono text-amber">${k.cpc.toFixed(2)}</td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <div className="w-16 h-1.5 rounded-full bg-bg-3 overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${k.competition * 100}%`, backgroundColor: k.competition > 0.7 ? '#EF4444' : k.competition > 0.5 ? '#F59E0B' : '#10B981' }} />
                      </div>
                      <span className="mono text-[11px] text-text-muted">{(k.competition * 100).toFixed(0)}%</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right mono text-text-secondary">#{k.currentRank}</td>
                  <td className="px-3 py-2.5 text-right mono text-emerald">#{k.targetRank}</td>
                  <td className={`px-3 py-2.5 text-center ${trendColor}`}>
                    <TrendIcon size={14} strokeWidth={2.2} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>

      {/* Competitors */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="section-title">竞品 ASIN 监控</h3>
          <button className="btn-ghost border border-border disabled:opacity-50 disabled:cursor-not-allowed" disabled title="管理监控列表功能开发中">
            <Eye size={14} /> 管理监控列表
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {competitors.length === 0 && (
            <div className="col-span-full py-8 text-center text-xs text-text-muted">暂无竞品数据</div>
          )}
          {competitors.map((c) => {
            const deltaP = c.change24h.price;
            const deltaB = c.change24h.bsr;
            return (
              <div key={c.asin} className="card card-hover p-4">
                <div className="text-xs mono text-text-muted mb-1">{c.asin}</div>
                <div className="text-sm text-text-primary font-medium leading-snug line-clamp-2 h-10">{c.title}</div>
                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <div className="text-[10px] text-text-muted uppercase tracking-wider">价格</div>
                    <div className="mono text-lg font-semibold text-text-primary">${c.price.toFixed(2)}</div>
                    {deltaP !== undefined && (
                      <div className={`text-[11px] mono ${deltaP < 0 ? 'text-emerald' : 'text-rose'}`}>
                        {deltaP > 0 ? '+' : ''}{deltaP} (24h)
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-text-muted uppercase tracking-wider">BSR</div>
                    <div className="mono text-lg font-semibold text-text-primary">#{c.bsr}</div>
                    {deltaB !== undefined && (
                      <div className={`text-[11px] mono ${deltaB < 0 ? 'text-emerald' : 'text-rose'}`}>
                        {deltaB} (24h)
                      </div>
                    )}
                  </div>
                </div>
                <div className="mt-3 pt-3 border-t border-border flex items-center justify-between text-xs text-text-muted">
                  <span>⭐ {c.rating} · {c.reviews.toLocaleString()} 评论</span>
                  <button
                    className="text-amber hover:underline"
                    onClick={() => window.open(`https://www.amazon.com/dp/${c.asin}`, '_blank', 'noopener')}
                  >
                    查看详情 →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
