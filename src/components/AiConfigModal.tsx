import { useEffect, useState } from 'react';
import { X, Sparkles, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { skillsApi, type AiConfigStatus } from '@/lib/api';
import { useAuthStore } from '@/store/auth';

// 技能中心推理模型配置：Skill 的分析 / 生成类交付物依赖模型推理
export default function AiConfigModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: (status: AiConfigStatus) => void;
}) {
  const role = useAuthStore((s) => s.user?.role);
  const canEdit = role === 'admin';

  const [status, setStatus] = useState<AiConfigStatus | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [temperature, setTemperature] = useState('0.3');
  const [maxTokens, setMaxTokens] = useState('2048');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErr('');
    setMsg('');
    setApiKey('');
    setLoading(true);
    skillsApi
      .aiConfig()
      .then((s) => {
        setStatus(s);
        setEnabled(s.enabled);
        setBaseUrl(s.baseUrl);
        setModel(s.model);
        setTemperature(String(s.temperature));
        setMaxTokens(String(s.maxTokens));
      })
      .catch((e: Error) => setErr(e.message || '读取配置失败'))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    const temp = Number(temperature);
    const tokens = Number(maxTokens);
    if (!Number.isFinite(temp) || temp < 0 || temp > 2) {
      setErr('温度需在 0-2 之间');
      return;
    }
    if (!Number.isInteger(tokens) || tokens < 128 || tokens > 8192) {
      setErr('最大输出 tokens 需为 128-8192 的整数');
      return;
    }
    setSaving(true);
    try {
      const next = await skillsApi.saveAiConfig({
        enabled,
        baseUrl,
        model,
        temperature: temp,
        maxTokens: tokens,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      });
      setStatus(next);
      setApiKey('');
      setMsg('配置已保存，后续 Skill 执行将使用该模型推理');
      onSaved?.(next);
    } catch (e: any) {
      setErr(e.message || '保存失败');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} className="relative card p-6 w-full max-w-lg space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-amber" />
            <h3 className="text-sm font-semibold text-text-primary">推理模型配置</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-bg-3 text-text-muted">
            <X size={15} />
          </button>
        </div>

        <p className="text-[11px] leading-relaxed text-text-muted">
          技能中心的所有 Skill 统一走 AI 推理生成交付物。未配置模型时无法执行 Skill；
          配置后按 OpenAI 兼容协议调用
          <span className="text-text-secondary"> /chat/completions</span>。
        </p>

        {status && (
          <div
            className={`flex items-center gap-1.5 text-xs rounded px-3 py-2 border ${
              status.configured
                ? 'text-emerald bg-emerald/10 border-emerald/20'
                : 'text-amber bg-amber/10 border-amber/20'
            }`}
          >
            {status.configured ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
            {status.configured
              ? `已启用推理：${status.model}（${status.baseUrl}）`
              : '尚未配置完整的推理模型，Skill 将以模拟模式执行'}
            <span className="text-text-muted ml-auto">
              {status.source === 'env' ? '来源：环境变量' : '来源：系统配置'}
            </span>
          </div>
        )}

        <label className="flex items-center justify-between rounded-md bg-bg-3 border border-border px-3 py-2">
          <span className="text-xs text-text-secondary">启用 AI 推理</span>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            disabled={!canEdit}
            className="accent-amber"
          />
        </label>

        <div className="space-y-1">
          <label className="text-[11px] text-text-muted">Base URL（OpenAI 兼容接口）</label>
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            disabled={!canEdit || loading}
            placeholder="https://api.openai.com/v1"
            className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none disabled:opacity-60"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">模型名称</label>
            <input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              disabled={!canEdit || loading}
              placeholder="gpt-4o-mini"
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none disabled:opacity-60"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">API Key</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              disabled={!canEdit || loading}
              autoComplete="new-password"
              placeholder={status?.hasApiKey ? '已保存，留空则不修改' : 'sk-...'}
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none disabled:opacity-60"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">温度（0-2，越低越稳定）</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="2"
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              disabled={!canEdit || loading}
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none disabled:opacity-60"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-muted">最大输出 tokens</label>
            <input
              type="number"
              step="1"
              min="128"
              max="8192"
              value={maxTokens}
              onChange={(e) => setMaxTokens(e.target.value)}
              disabled={!canEdit || loading}
              className="w-full px-3 py-2 rounded-md bg-bg-3 border border-border text-sm text-text-primary focus:border-amber/60 outline-none disabled:opacity-60"
            />
          </div>
        </div>

        {!canEdit && (
          <div className="text-[11px] text-text-muted">仅管理员可修改推理模型配置，你可以查看当前状态。</div>
        )}
        {err && <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded px-3 py-2">{err}</div>}
        {msg && <div className="text-xs text-emerald bg-emerald/10 border border-emerald/20 rounded px-3 py-2">{msg}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost">关闭</button>
          <button
            type="submit"
            disabled={!canEdit || saving || loading}
            className="btn-primary inline-flex items-center gap-2 disabled:opacity-60"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            保存配置
          </button>
        </div>
      </form>
    </div>
  );
}
