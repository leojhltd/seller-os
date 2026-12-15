import { useEffect, useMemo, useState } from 'react';
import FilterBar from '@/components/FilterBar';
import SkillCard from '@/components/SkillCard';
import SkillDetail from '@/components/SkillDetail';
import type { Skill } from '@/types';
import { useStore } from '@/store/useStore';
import type { SkillScene } from '@/types';
import { Search, Plus, Sparkles } from 'lucide-react';
import { skillsApi, type SkillListItem, type AiConfigStatus } from '@/lib/api';
import AiConfigModal from '@/components/AiConfigModal';
import SkillCreateModal from '@/components/SkillCreateModal';
import { useAuthStore } from '@/store/auth';
import { useParams } from 'react-router-dom';

export default function SkillsHub() {
  const { scene, starred, setScene, toggleStar, markUsed } = useStore();
  const can = useAuthStore((s) => s.can);
  const { id: urlId } = useParams<{ id?: string }>();
  const [keyword, setKeyword] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [skills, setSkills] = useState<SkillListItem[]>([]);
  const [sortBy, setSortBy] = useState<'updated' | 'stars' | 'usage'>('updated');
  const [aiStatus, setAiStatus] = useState<AiConfigStatus | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // 推理模型状态：Skill 的分析 / 生成能力依赖模型推理
  useEffect(() => {
    skillsApi.aiConfig().then(setAiStatus).catch(() => setAiStatus(null));
  }, []);

  // URL /skills/:id → 自动打开对应 Skill
  useEffect(() => {
    if (urlId) setOpenId(urlId);
  }, [urlId]);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (scene !== 'all') params.scene = scene;
    if (keyword) params.q = keyword;
    skillsApi.list(params).then(setSkills).catch(() => setSkills([]));
  }, [scene, keyword, reloadKey]);

  // 本地排序（updated/stars/usage）—— 后端也可以支持，但先本地排更轻量
  const filtered = useMemo(() => {
    const arr = [...skills];
    if (sortBy === 'stars') arr.sort((a, b) => b.stars - a.stars);
    else if (sortBy === 'usage') arr.sort((a, b) => b.usageCount - a.usageCount);
    else arr.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return arr;
  }, [skills, sortBy]);

  const open = openId ? (skills.find((s) => s.id === openId) ?? null) : null;

  return (
    <div className="p-4 md:p-6 space-y-6 page-bg">
      {/* Header + Submit */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">技能中心</h2>
          <p className="text-xs text-text-muted mt-1">
            {skills.length} 个由人和 Agent 共建的能力仓库 · 按场景和平台归类
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setAiOpen(true)}
            className={`chip inline-flex items-center gap-1.5 border transition-colors ${
              aiStatus?.configured
                ? 'border-emerald/30 text-emerald hover:bg-emerald/10'
                : 'border-amber/30 text-amber hover:bg-amber/10'
            }`}
            title="配置 Skill 执行时使用的推理模型"
          >
            <Sparkles size={13} />
            {aiStatus?.configured ? `AI 推理：${aiStatus.model}` : 'AI 推理未配置'}
          </button>
          {can('skills:create') && (
            <button onClick={() => setCreating(true)} className="btn-primary">
              <Plus size={16} strokeWidth={2} /> 发布 Skill
            </button>
          )}
        </div>
      </div>

      {/* 搜索 */}
      <div className="relative">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
          strokeWidth={1.8}
        />
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="搜索 Skill 标题、标签或关键词..."
          className="input pl-9"
        />
      </div>

      <FilterBar scene={scene} onScene={(s) => setScene(s as SkillScene | 'all')} />

      {/* 结果计数 + 排序 */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="text-xs text-text-muted">
          显示 <span className="text-text-primary font-mono">{filtered.length}</span> 个 Skill
          {scene !== 'all' && (
            <>
              {' · 场景: '}
              <span className="text-amber">{scene}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-1 p-0.5 rounded-md bg-bg-3 border border-border">
          {[
            { key: 'updated', label: '最近更新' },
            { key: 'stars', label: '最多 Star' },
            { key: 'usage', label: '最多使用' },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setSortBy(t.key as 'updated' | 'stars' | 'usage')}
              className={`px-3 py-1 text-xs rounded transition-colors ${
                sortBy === t.key ? 'bg-bg-4 text-text-primary' : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 卡片网格 */}
      {filtered.length === 0 ? (
        <div className="card p-16 text-center">
          <div className="text-text-muted">没有匹配的 Skill</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((s) => (
            <SkillCard
              key={s.id}
              skill={s as unknown as Skill}
              starred={starred.has(s.id)}
              onStar={() => toggleStar(s.id)}
              onOpen={() => {
                markUsed(s.id);
                setOpenId(s.id);
              }}
            />
          ))}
        </div>
      )}

      {open && (
        <SkillDetail
          skill={open as unknown as Skill}
          starred={starred.has(open.id)}
          onStar={() => toggleStar(open.id)}
          onClose={() => setOpenId(null)}
        />
      )}

      <AiConfigModal open={aiOpen} onClose={() => setAiOpen(false)} onSaved={setAiStatus} />
      <SkillCreateModal
        open={creating}
        sceneOptions={Array.from(new Set(skills.map((s) => s.scene)))}
        onClose={() => setCreating(false)}
        onCreated={() => setReloadKey((k) => k + 1)}
      />
    </div>
  );
}
