// Skill 执行引擎
// 职责：校验输入 → 按 Skill 定义调用推理模型 → 产出结构化交付物
// 所有 Skill 统一走 AI 推理；未配置推理模型时由路由层拦截并提示配置。

export interface EngineField {
  name: string;
  desc: string;
  required: boolean;
}

export interface EngineSkill {
  id: string;
  title: string;
  summary?: string;
  steps: string[];
  dataSources: string[];
  inputs: { fields: EngineField[] };
  outputs: { fields: EngineField[] };
  requiresReasoning?: boolean;
}

export interface EngineUser {
  id: string;
  name: string;
}

export interface RunStep {
  name: string;
  status: 'success' | 'failed';
  log: string;
  ms: number;
}

export interface RunOutput {
  name: string;
  desc: string;
  value: string;
}

export interface RunResult {
  mode: 'ai';
  model: string;
  steps: RunStep[];
  outputs: RunOutput[];
  durationMs: number;
}

// 推理模型接入点：由路由层注入，引擎不关心具体服务商
export interface SkillAi {
  model: string;
  generate: (prompt: { system: string; user: string }) => Promise<string>;
}

const SOURCE_LABEL: Record<string, string> = {
  'sp-api': 'Amazon SP-API',
  'ads-api': 'Amazon Ads API',
  'seller-sprite': '卖家精灵',
  sif: 'SIF',
  manual: '手动输入',
};

export function labelSource(source: string): string {
  return SOURCE_LABEL[source] || source;
}

// 返回缺失的必填输入字段名
export function missingRequiredInputs(skill: EngineSkill, inputs: Record<string, string>): string[] {
  return skill.inputs.fields
    .filter((f) => f.required && !String(inputs[f.name] ?? '').trim())
    .map((f) => f.name);
}

// 构造推理提示词：Skill 定义 + 本次输入 + 目标交付字段
function buildPrompt(skill: EngineSkill, field: EngineField, inputs: Record<string, string>, user: EngineUser) {
  const inputLines = Object.entries(inputs)
    .filter(([, v]) => String(v).trim())
    .map(([k, v]) => `- ${k}：${String(v).slice(0, 400)}${String(v).length > 400 ? '…' : ''}`)
    .join('\n');

  const system = [
    '你是资深亚马逊卖家运营专家，擅长广告诊断、Listing 优化、关键词分析、库存与利润规划。',
    '请严格按照给定 Skill 的定义完成任务，输出可直接交付给运营团队的中文 Markdown。',
    '只能使用输入参数中提供的数据；数据不足时说明需要补充哪些数据及相应假设，禁止编造具体数值。',
    '只输出交付物正文，不要输出解释、前言、代码块围栏或多余元信息。',
  ].join('\n');

  const userPrompt = [
    `## Skill`,
    skill.title,
    skill.summary ? `\n${skill.summary}` : '',
    '',
    '## 执行步骤',
    skill.steps.map((s, i) => `${i + 1}. ${s}`).join('\n'),
    '',
    '## 本次输入参数',
    inputLines || '- （未填写）',
    '',
    '## 需要交付的字段',
    `- ${field.name}：${field.desc}`,
    '',
    `## 背景`,
    `- 执行人：${user.name}`,
    `- 数据源：${skill.dataSources.length ? skill.dataSources.map(labelSource).join(' / ') : '内置规则'}`,
  ]
    .join('\n')
    .trim();

  return { system, user: userPrompt };
}

export async function executeSkill(
  skill: EngineSkill,
  inputs: Record<string, string>,
  user: EngineUser,
  ai: SkillAi,
): Promise<RunResult> {
  const started = Date.now();
  const outputs: RunOutput[] = [];
  for (const field of skill.outputs.fields) {
    const value = await ai.generate(buildPrompt(skill, field, inputs, user));
    outputs.push({ name: field.name, desc: field.desc, value });
  }

  const durationMs = Date.now() - started;
  const stepCount = skill.steps.length;
  const per = stepCount ? Math.floor(durationMs / stepCount) : 0;
  const steps: RunStep[] = skill.steps.map((step, i) => ({
    name: step,
    status: 'success',
    log: `由 ${ai.model} 完成推理：${step}`,
    ms: i === stepCount - 1 ? durationMs - per * (stepCount - 1) : per,
  }));

  return { mode: 'ai', model: ai.model, steps, outputs, durationMs };
}
