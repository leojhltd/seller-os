import { useEffect, useState } from 'react';
import {
  X, Play, Loader2, CheckCircle2, ChevronLeft, History, Copy, Timer, User, Database,
} from 'lucide-react';
import { skillsApi, type SkillListItem, type SkillRun, type AiConfigStatus } from '@/lib/api';
import { useAuthStore } from '@/store/auth';

interface Props {
  skill: SkillListItem;
  onClose: () => void;
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString('zh-CN', { hour12: false });
}

export default function SkillRunPanel({ skill, onClose }: Props) {
  const can = useAuthStore((s) => s.can);
  const canRun = can('skills:star-use');

  const [inputs, setInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(skill.inputs.fields.map((f) => [f.name, '']))
  );
  const [run, setRun] = useState<SkillRun | null>(null);
  const [history, setHistory] = useState<SkillRun[]>([]);
  const [running, setRunning] = useState(false);
  const [loadingRun, setLoadingRun] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<AiConfigStatus | null>(null);

  useEffect(() => {
    skillsApi.runs(skill.id, 5).then(setHistory).catch(() => setHistory([]));
  }, [skill.id]);

  useEffect(() => {
    skillsApi.aiConfig().then(setAiStatus).catch(() => setAiStatus(null));
  }, []);

  // 所有 Skill 统一走 AI 推理，模型未配置时不允许执行
  const aiReady = !!aiStatus?.configured;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setRunning(true);
    try {
      const res = await skillsApi.run(skill.id, inputs);
      setRun(res);
      skillsApi.runs(skill.id, 5).then(setHistory).catch(() => {});
    } catch (e: any) {
      setErr(e.message || '执行失败');
    } finally {
      setRunning(false);
    }
  }

  async function openHistory(id: string) {
    setErr('');
    setLoadingRun(true);
    try {
      setRun(await skillsApi.runDetail(id));
    } catch (e: any) {
      setErr(e.message || '加载执行记录失败');
    } finally {
      setLoadingRun(false);
    }
  }

  async function copyValue(name: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(name);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setErr('复制失败，请手动选择文本');
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div className="relative card w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-border">
          <div className="min-w-0">
            <div className="text-[11px] text-text-muted font-mono uppercase">Skill Execution</div>
            <h3 className="text-base font-semibold text-text-primary truncate mt-0.5">{skill.title}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded hover:bg-bg-3 text-text-muted shrink-0">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}

          {loadingRun && (
            <div className="py-16 text-center text-text-muted text-xs">
              <Loader2 size={18} className="animate-spin inline" />
            </div>
          )}

          {/* 执行结果 */}
          {run && !loadingRun && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <button
                  onClick={() => setRun(null)}
                  className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-primary"
                >
                  <ChevronLeft size={14} /> 返回输入表单
                </button>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald">
                  <CheckCircle2 size={13} />
                  {run.status === 'success' ? '执行成功' : '执行失败'}
                  <span className="text-amber border border-amber/30 bg-amber/10 rounded px-1.5 py-0.5 ml-1">
                    {run.mode === 'ai' ? 'AI 推理' : '模拟执行'}
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] text-text-muted font-mono">
                <span className="inline-flex items-center gap-1.5"><Timer size={12} /> {(run.durationMs / 1000).toFixed(2)}s · {run.id}</span>
                <span className="inline-flex items-center gap-1.5 justify-end"><User size={12} /> {run.userName}</span>
                <span className="col-span-2">{fmtTime(run.createdAt)}</span>
              </div>

              <section>
                <h4 className="section-title mb-2">执行步骤</h4>
                <ol className="space-y-1.5">
                  {run.steps.map((s, i) => (
                    <li key={i} className="flex items-start gap-2.5 p-2.5 rounded-md bg-bg-3/50 border border-border">
                      <CheckCircle2 size={14} className={s.status === 'success' ? 'text-emerald mt-0.5' : 'text-rose mt-0.5'} />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-text-primary">{s.name}</div>
                        <div className="text-[11px] text-text-muted mt-0.5">{s.log}</div>
                      </div>
                      <span className="text-[10px] text-text-muted font-mono shrink-0">{s.ms}ms</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="section-title">交付产物</h4>
                  <span className="text-[10px] text-text-muted inline-flex items-center gap-1">
                    <Database size={11} /> {run.outputs.length} 项
                  </span>
                </div>
                <div className="space-y-3">
                  {run.outputs.map((o) => (
                    <div key={o.name} className="rounded-md border border-border bg-bg-3/40 overflow-hidden">
                      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border">
                        <div className="min-w-0">
                          <span className="mono text-xs text-emerald">{o.name}</span>
                          <span className="text-[11px] text-text-muted ml-2">{o.desc}</span>
                        </div>
                        <button
                          onClick={() => copyValue(o.name, o.value)}
                          className="inline-flex items-center gap-1 text-[11px] text-text-muted hover:text-amber shrink-0"
                        >
                          <Copy size={12} /> {copied === o.name ? '已复制' : '复制'}
                        </button>
                      </div>
                      <pre className="px-3 py-3 text-[11px] leading-relaxed text-text-secondary whitespace-pre-wrap max-h-64 overflow-y-auto font-mono">
                        {o.value}
                      </pre>
                    </div>
                  ))}
                </div>
              </section>

              <div className="flex justify-end pt-1">
                <button onClick={() => setRun(null)} className="btn-primary inline-flex items-center gap-2">
                  <Play size={14} /> 再次执行
                </button>
              </div>
            </div>
          )}

          {/* 输入表单 + 历史 */}
          {!run && !loadingRun && (
            <>
              <form onSubmit={submit} className="space-y-4">
                <div
                  className={`text-[11px] rounded px-3 py-2 leading-relaxed border ${
                    aiReady
                      ? 'text-emerald bg-emerald/10 border-emerald/20'
                      : 'text-amber bg-amber/10 border-amber/20'
                  }`}
                >
                  {aiReady
                    ? `执行模式：AI 推理（${aiStatus?.model}）。交付物由模型基于本次输入生成。`
                    : '执行模式：AI 推理。尚未配置推理模型，请先在技能中心点击「AI 推理未配置」完成配置后再执行。'}
                </div>

                {skill.inputs.fields.length === 0 && (
                  <div className="text-xs text-text-muted py-4 text-center">该 Skill 无需输入，可直接执行</div>
                )}

                {skill.inputs.fields.map((f) => (
                  <div key={f.name} className="space-y-1">
                    <label className="flex items-center gap-1.5 text-[11px] text-text-muted">
                      <span className="mono text-text-secondary">{f.name}</span>
                      <span>{f.desc}</span>
                      {f.required && <span className="text-rose">*必填</span>}
                    </label>
                    <textarea
                      rows={2}
                      value={inputs[f.name] ?? ''}
                      onChange={(e) => setInputs({ ...inputs, [f.name]: e.target.value })}
                      placeholder={f.required ? '必填' : '选填'}
                      className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none resize-y"
                    />
                  </div>
                ))}

                <div className="flex justify-end gap-2">
                  <button type="button" onClick={onClose} className="btn-ghost">取消</button>
                  <button
                    type="submit"
                    disabled={!canRun || running || !aiReady}
                    title={!canRun ? '当前角色无执行权限' : !aiReady ? '请先配置推理模型' : undefined}
                    className="btn-primary inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                    {running ? '执行中…' : '开始执行'}
                  </button>
                </div>
              </form>

              <section>
                <h4 className="section-title mb-2 flex items-center gap-1.5">
                  <History size={13} className="text-text-muted" /> 最近执行
                </h4>
                {history.length === 0 && (
                  <div className="py-6 text-center text-xs text-text-muted">暂无执行记录</div>
                )}
                <div className="space-y-1.5">
                  {history.map((h) => (
                    <button
                      key={h.id}
                      onClick={() => openHistory(h.id)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md border border-border bg-bg-3/40 hover:border-border-light text-left transition-colors"
                    >
                      <CheckCircle2 size={13} className={h.status === 'success' ? 'text-emerald' : 'text-rose'} />
                      <span className="flex-1 mono text-[11px] text-text-secondary truncate">
                        {fmtTime(h.createdAt)} · {(h.durationMs / 1000).toFixed(2)}s
                      </span>
                      <span className="text-[10px] text-text-muted">{h.outputs.length} 项产物</span>
                      <ChevronLeft size={13} className="text-text-muted rotate-180" />
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
