import type { Skill } from '@/types';
import { SCENE_META } from '@/types';
import { Star, Play, Clock } from 'lucide-react';

interface Props {
  skill: Skill;
  starred: boolean;
  onStar: () => void;
  onOpen: () => void;
}

export default function SkillCard({ skill, starred, onStar, onOpen }: Props) {
  const meta = SCENE_META[skill.scene];
  const sourceLabel: Record<string, string> = {
    'sp-api': 'SP-API',
    'ads-api': 'Ads API',
    'seller-sprite': '卖家精灵',
    sif: 'SIF',
    manual: '手动输入',
  };

  return (
    <div
      className="card card-hover fade-in-up cursor-pointer relative overflow-hidden group"
      onClick={onOpen}
    >
      {/* 左侧色条 */}
      <div
        className="absolute left-0 top-0 bottom-0 w-1"
        style={{ backgroundColor: `var(--tw-color-${skill.scene}, ${colorOf(skill.scene)})` }}
      />
      <div className="p-5 pl-6 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              <span className={`chip-scene border ${meta.color}`}>{meta.label}</span>
              {skill.isPaid && <span className="chip text-[10px] border-amber/40 text-amber">付费</span>}
            </div>
            <h3 className="text-sm font-semibold text-text-primary leading-snug line-clamp-2 group-hover:text-amber transition-colors">
              {skill.title}
            </h3>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onStar();
            }}
            className={`shrink-0 p-1.5 rounded-md transition-colors ${
              starred
                ? 'text-amber hover:bg-amber/10'
                : 'text-text-muted hover:text-amber hover:bg-bg-3'
            }`}
          >
            <Star size={16} fill={starred ? 'currentColor' : 'none'} strokeWidth={1.8} />
          </button>
        </div>

        <p className="text-xs text-text-secondary leading-relaxed line-clamp-2">{skill.summary}</p>

        <div className="flex flex-wrap gap-1.5">
          {skill.dataSources.map((d) => (
            <span key={d} className="chip">{sourceLabel[d] || d}</span>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-border">
          <div className="flex items-center gap-3 text-[11px] text-text-muted font-mono">
            <span className="flex items-center gap-1">
              <Star size={11} className="text-amber" fill="#F59E0B" />
              {skill.stars}
            </span>
            <span className="flex items-center gap-1">
              <Play size={11} />
              {(skill.usageCount / 1000).toFixed(1)}K
            </span>
            <span className="flex items-center gap-1">
              <Clock size={11} />
              {skill.updatedAt.slice(5)}
            </span>
          </div>
          <span className="text-[11px] text-text-muted">{skill.author}</span>
        </div>
      </div>
    </div>
  );
}

function colorOf(scene: string) {
  const map: Record<string, string> = {
    research: '#8B5CF6',
    keywords: '#EC4899',
    listing: '#06B6D4',
    ads: '#F59E0B',
    supply: '#14B8A6',
    profit: '#22C55E',
    compliance: '#A78BFA',
    analytics: '#3B82F6',
    ops: '#64748B',
    ai: '#F472B6',
  };
  return map[scene] || '#64748B';
}
