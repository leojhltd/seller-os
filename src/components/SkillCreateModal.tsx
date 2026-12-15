import { useState } from 'react';
import { X, Plus, Loader2 } from 'lucide-react';
import { skillsApi } from '@/lib/api';

const DATA_SOURCE_OPTIONS: { key: string; label: string }[] = [
  { key: 'sp-api', label: 'Amazon SP-API' },
  { key: 'ads-api', label: 'Amazon Ads API' },
  { key: 'seller-sprite', label: '卖家精灵' },
  { key: 'sif', label: 'SIF' },
  { key: 'manual', label: '手动输入' },
];

const PLATFORM_OPTIONS = ['US', 'UK', 'DE', 'FR', 'JP', 'CA'];

// 多行文本 → 字符串数组（每行一条）
function toLines(value: string): string[] {
  return value
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

// 字段定义行格式：名称|说明|是否必填
function toFields(value: string): { name: string; desc: string; required: boolean }[] {
  return toLines(value)
    .map((line) => {
      const [name, desc = '', flag = ''] = line.split('|').map((s) => s.trim());
      return { name, desc, required: /^(required|true|必填|是)$/i.test(flag) };
    })
    .filter((f) => f.name);
}

export default function SkillCreateModal({
  open,
  sceneOptions,
  onClose,
  onCreated,
}: {
  open: boolean;
  sceneOptions: string[];
  onClose: () => void;
  onCreated?: () => void;
}) {
  const [title, setTitle] = useState('');
  const [scene, setScene] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [steps, setSteps] = useState('');
  const [inputsText, setInputsText] = useState('');
  const [outputsText, setOutputsText] = useState('交付物名称|说明');
  const [useFor, setUseFor] = useState('');
  const [notUseFor, setNotUseFor] = useState('');
  const [dataSources, setDataSources] = useState<string[]>(['manual']);
  const [platforms, setPlatforms] = useState<string[]>(['US']);
  const [tags, setTags] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const toggle = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');

    const name = title.trim();
    const stepList = toLines(steps);
    const outputFields = toFields(outputsText);
    const inputFields = toFields(inputsText);

    if (name.length < 2 || name.length > 60) return setErr('标题长度需在 2-60 字符之间');
    if (!scene.trim()) return setErr('请填写所属场景');
    if (summary.trim().length < 5) return setErr('简介至少 5 个字符');
    if (stepList.length === 0) return setErr('至少填写 1 个执行步骤（每行一步）');
    if (outputFields.length === 0) return setErr('至少定义 1 个输出字段（格式：名称|说明）');

    setSaving(true);
    try {
      await skillsApi.create({
        title: name,
        scene: scene.trim(),
        summary: summary.trim(),
        description: description.trim() || summary.trim(),
        steps: stepList,
        useFor: toLines(useFor),
        notUseFor: toLines(notUseFor),
        inputs: { fields: inputFields },
        outputs: { fields: outputFields },
        dataSources,
        platforms,
        tags: tags
          .split(/[,，]/)
          .map((t) => t.trim())
          .filter(Boolean),
      });
      onCreated?.();
      onClose();
    } catch (e: any) {
      setErr(e.message || '发布失败');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} className="relative card p-6 w-full max-w-2xl space-y-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Plus size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">发布 Skill</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <p className="text-[11px] text-text-muted">
          发布后 Skill 会进入技能中心仓库，执行时统一由推理模型按定义生成交付物。
        </p>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">标题 *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="如：Amazon 广告预算再分配"
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">所属场景 *</label>
            <input
              value={scene}
              onChange={(e) => setScene(e.target.value)}
              list="skill-scene-options"
              placeholder="如：广告投放"
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
            />
            <datalist id="skill-scene-options">
              {sceneOptions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">一句话简介 *</label>
          <input
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="说明这个 Skill 解决什么问题、产出什么"
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">详细说明</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="不填则与简介一致"
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none resize-y"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">执行步骤 *（每行一步）</label>
            <textarea
              value={steps}
              onChange={(e) => setSteps(e.target.value)}
              rows={4}
              placeholder={'汇总近 30 天广告数据\n按 ACOS 与花费排序定位问题\n输出优化动作清单'}
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none resize-y"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">
              输出字段 *（每行：名称|说明）
            </label>
            <textarea
              value={outputsText}
              onChange={(e) => setOutputsText(e.target.value)}
              rows={4}
              placeholder={'诊断结论|问题定位与优先级\n优化动作|可直接执行的调整清单'}
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none resize-y"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">
            输入字段（每行：名称|说明|必填，例如 ACOS 目标|期望 ACOS 上限|required）
          </label>
          <textarea
            value={inputsText}
            onChange={(e) => setInputsText(e.target.value)}
            rows={3}
            placeholder={'广告报表|近 30 天广告数据|required'}
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none resize-y"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">适用场景（每行一条）</label>
            <textarea
              value={useFor}
              onChange={(e) => setUseFor(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none resize-y"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">不适用场景（每行一条）</label>
            <textarea
              value={notUseFor}
              onChange={(e) => setNotUseFor(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none resize-y"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] text-text-muted">数据源</label>
          <div className="flex flex-wrap gap-1.5">
            {DATA_SOURCE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => toggle(dataSources, opt.key, setDataSources)}
                className={`chip border text-[11px] ${
                  dataSources.includes(opt.key)
                    ? 'border-amber/50 text-amber bg-amber/10'
                    : 'border-border text-text-muted'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-[11px] text-text-muted">适用平台</label>
            <div className="flex flex-wrap gap-1.5">
              {PLATFORM_OPTIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => toggle(platforms, p, setPlatforms)}
                  className={`chip border text-[11px] ${
                    platforms.includes(p)
                      ? 'border-emerald/40 text-emerald bg-emerald/10'
                      : 'border-border text-text-muted'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">标签（逗号分隔）</label>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="广告,ACOS,优化"
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none"
            />
          </div>
        </div>

        {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost">取消</button>
          <button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-2 disabled:opacity-60">
            {saving && <Loader2 size={14} className="animate-spin" />}
            发布
          </button>
        </div>
      </form>
    </div>
  );
}
