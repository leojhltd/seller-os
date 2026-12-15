import { useState } from 'react';
import { SCENE_META } from '@/types';
import type { SkillScene, DataSource } from '@/types';
import { Filter } from 'lucide-react';

interface Props {
  scene: SkillScene | 'all';
  onScene: (s: SkillScene | 'all') => void;
}

const SCENES: (SkillScene | 'all')[] = [
  'all',
  'research',
  'keywords',
  'listing',
  'ads',
  'supply',
  'profit',
  'compliance',
  'analytics',
  'ops',
  'ai',
];

const SOURCES: { value: DataSource | 'all'; label: string }[] = [
  { value: 'all', label: '全部数据源' },
  { value: 'sp-api', label: 'SP-API' },
  { value: 'ads-api', label: 'Ads API' },
  { value: 'seller-sprite', label: '卖家精灵' },
  { value: 'sif', label: 'SIF' },
  { value: 'manual', label: '手动输入' },
];

const PLATFORMS = [
  'all',
  'amazon-us',
  'amazon-uk',
  'amazon-de',
  'amazon-jp',
  'amazon-ca',
  'amazon-fr',
];

export default function FilterBar({ scene, onScene }: Props) {
  const [platform, setPlatform] = useState('all');
  const [source, setSource] = useState<DataSource | 'all'>('all');
  const [access, setAccess] = useState<'all' | 'free' | 'paid'>('all');

  return (
    <div className="space-y-4">
      {/* 场景按钮 */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => onScene('all')}
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            scene === 'all'
              ? 'bg-bg-3 text-amber border border-border-light'
              : 'text-text-secondary hover:text-text-primary hover:bg-bg-3/50'
          }`}
        >
          全部场景
        </button>
        {SCENES.filter((s) => s !== 'all').map((s) => {
          const active = scene === s;
          const meta = SCENE_META[s];
          return (
            <button
              key={s}
              onClick={() => onScene(s)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors border ${
                active ? meta.color + ' border-current' : 'text-text-secondary border-transparent hover:text-text-primary hover:bg-bg-3/50'
              }`}
            >
              {meta.label}
            </button>
          );
        })}
      </div>

      {/* 次级筛选 */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-text-secondary">
          <Filter size={14} strokeWidth={1.8} />
          <span className="text-xs">筛选</span>
        </div>
        <select
          value={platform}
          onChange={(e) => setPlatform(e.target.value)}
          className="input !w-auto !py-1.5 text-xs"
        >
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>{p === 'all' ? '全部平台' : p.toUpperCase()}</option>
          ))}
        </select>
        <select
          value={source}
          onChange={(e) => setSource(e.target.value as DataSource | 'all')}
          className="input !w-auto !py-1.5 text-xs"
        >
          {SOURCES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
        <div className="flex items-center gap-1 p-0.5 rounded-md bg-bg-3 border border-border">
          {(['all', 'free', 'paid'] as const).map((a) => (
            <button
              key={a}
              onClick={() => setAccess(a)}
              className={`px-3 py-1 text-xs rounded transition-colors ${
                access === a ? 'bg-bg-4 text-text-primary' : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              {a === 'all' ? '全部' : a === 'free' ? '免费' : '付费'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
