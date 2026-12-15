import { useState } from 'react';
import type { Skill } from '@/types';
import { SCENE_META } from '@/types';
import { X, Star, Play, Clock, AlertTriangle, CheckCircle, ArrowRight, Copy } from 'lucide-react';
import SkillRunPanel from '@/components/SkillRunPanel';
import type { SkillListItem } from '@/lib/api';
import { useAuthStore } from '@/store/auth';

interface Props {
  skill: Skill;
  starred: boolean;
  onStar: () => void;
  onClose: () => void;
}

export default function SkillDetail({ skill, starred, onStar, onClose }: Props) {
  const meta = SCENE_META[skill.scene];
  const can = useAuthStore((s) => s.can);
  const [runOpen, setRunOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleCopySop() {
    const text = skill.description;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard API 不支持时静默忽略
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative ml-auto w-full max-w-[560px] h-full bg-bg-1 border-l border-border slide-in-right overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-bg-1/95 backdrop-blur border-b border-border px-6 py-4 flex items-start gap-4 z-10">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <span className={`chip-scene border ${meta.color}`}>{meta.label}</span>
              {skill.isPaid && <span className="chip border-amber/40 text-amber text-[10px]">付费</span>}
              <span className="chip border-emerald/30 text-emerald text-[10px]">需 AI 推理</span>
            </div>
            <h2 className="text-xl font-semibold text-text-primary leading-tight">{skill.title}</h2>
            <div className="flex items-center gap-3 mt-2 text-[11px] text-text-muted font-mono">
              <span className="flex items-center gap-1">
                <Star size={11} className="text-amber" fill="#F59E0B" />
                {skill.stars}
              </span>
              <span className="flex items-center gap-1">
                <Play size={11} />
                {skill.usageCount.toLocaleString()}
              </span>
              <span className="flex items-center gap-1">
                <Clock size={11} />
                {skill.updatedAt}
              </span>
              <span>· {skill.author}</span>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={onStar}
              className={`p-2 rounded-md transition-colors ${
                starred ? 'text-amber hover:bg-amber/10' : 'text-text-muted hover:text-amber hover:bg-bg-3'
              }`}
            >
              <Star size={18} fill={starred ? 'currentColor' : 'none'} strokeWidth={1.8} />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-md text-text-muted hover:text-text-primary hover:bg-bg-3 transition-colors"
            >
              <X size={18} strokeWidth={1.8} />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* 简介 */}
          <section>
            <p className="text-sm text-text-secondary leading-relaxed">{skill.summary}</p>
          </section>

          {/* 适用 / 不适用 */}
          <section className="grid grid-cols-2 gap-3">
            <div className="card p-4">
              <div className="flex items-center gap-1.5 mb-2 text-xs font-semibold text-emerald">
                <CheckCircle size={13} /> 适用场景
              </div>
              <ul className="space-y-1">
                {skill.useFor.map((u) => (
                  <li key={u} className="text-xs text-text-secondary flex items-start gap-1.5">
                    <span className="text-emerald mt-1">·</span>
                    <span>{u}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-1.5 mb-2 text-xs font-semibold text-rose">
                <AlertTriangle size={13} /> 不适用
              </div>
              <ul className="space-y-1">
                {skill.notUseFor.map((u) => (
                  <li key={u} className="text-xs text-text-secondary flex items-start gap-1.5">
                    <span className="text-rose mt-1">·</span>
                    <span>{u}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* 操作步骤 */}
          <section>
            <h3 className="section-title mb-3">操作步骤</h3>
            <ol className="space-y-2">
              {skill.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-3 p-3 rounded-lg bg-bg-3/60 border border-border">
                  <span className="shrink-0 w-6 h-6 rounded-full bg-amber text-bg text-xs font-bold font-mono flex items-center justify-center">
                    {i + 1}
                  </span>
                  <span className="text-sm text-text-primary pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* 输入 / 输出 */}
          <section>
            <h3 className="section-title mb-3">输入 / 输出</h3>
            <div className="card divide-y divide-border">
              <div className="p-4">
                <div className="text-xs font-semibold text-amber mb-2">所需输入</div>
                <ul className="space-y-1.5">
                  {skill.inputs.fields.map((f) => (
                    <li key={f.name} className="text-xs flex gap-2">
                      <span className="mono text-text-primary bg-bg-3 px-1.5 rounded border border-border">
                        {f.name}
                      </span>
                      <span className="text-text-muted">{f.desc}</span>
                      {f.required && <span className="text-rose">*必填</span>}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="p-4">
                <div className="text-xs font-semibold text-emerald mb-2">交付输出</div>
                <ul className="space-y-1.5">
                  {skill.outputs.fields.map((f) => (
                    <li key={f.name} className="text-xs flex gap-2">
                      <span className="mono text-text-primary bg-bg-3 px-1.5 rounded border border-border">
                        {f.name}
                      </span>
                      <span className="text-text-muted">{f.desc}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* 标签 */}
          <section>
            <div className="flex flex-wrap gap-1.5">
              {skill.tags.map((t) => (
                <span key={t} className="chip">#{t}</span>
              ))}
              {skill.platforms.map((p) => (
                <span key={p} className="chip mono">{p}</span>
              ))}
            </div>
          </section>

          {/* 行动按钮 */}
          <section className="flex gap-3 pt-2">
            <button
              onClick={() => setRunOpen(true)}
              disabled={!can('skills:star-use')}
              title={can('skills:star-use') ? undefined : '当前角色无执行权限'}
              className="btn-primary flex-1 justify-center disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ArrowRight size={16} strokeWidth={2} /> 启动此 Skill
            </button>
            <button className="btn-ghost border border-border px-3" onClick={handleCopySop}>
              {copied ? <CheckCircle size={14} className="text-emerald" /> : <Copy size={14} />}
              {copied ? '已复制' : '复制 SOP'}
            </button>
          </section>
        </div>
      </div>

      {runOpen && (
        <SkillRunPanel skill={skill as unknown as SkillListItem} onClose={() => setRunOpen(false)} />
      )}
    </div>
  );
}
