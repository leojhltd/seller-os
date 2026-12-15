import { Router } from 'express';
import crypto from 'crypto';
import db from '../db.js';
import { ok, fail } from '../index.js';
import { type AuthRequest } from '../middleware/auth.js';
import { executeSkill, missingRequiredInputs, type RunResult, type SkillAi } from '../services/skillEngine.js';
import { aiReasoning, getAiStatus, saveAiSettings, type AiSettingsInput } from '../services/aiClient.js';

const router = Router();

interface SkillRow {
  id: string; title: string; scene: string; platforms: string; data_sources: string;
  summary: string; description: string; steps: string; use_for: string; not_use_for: string;
  inputs_fields: string; outputs_fields: string; author: string; stars: number;
  usage_count: number; updated_at: string; tags: string; is_paid: number;
  requires_reasoning: number;
}

function parseSkill(row: SkillRow) {
  return {
    id: row.id,
    title: row.title,
    scene: row.scene,
    platforms: JSON.parse(row.platforms),
    dataSources: JSON.parse(row.data_sources),
    summary: row.summary,
    description: row.description,
    steps: JSON.parse(row.steps),
    useFor: JSON.parse(row.use_for),
    notUseFor: JSON.parse(row.not_use_for),
    inputs: { fields: JSON.parse(row.inputs_fields) },
    outputs: { fields: JSON.parse(row.outputs_fields) },
    author: row.author,
    stars: row.stars,
    usageCount: row.usage_count,
    updatedAt: row.updated_at,
    tags: JSON.parse(row.tags),
    isPaid: !!row.is_paid,
    requiresReasoning: row.requires_reasoning !== 0,
  };
}

// GET /api/skills?scene=&platform=&source=&q=&access=&sort=
router.get('/', (req, res) => {
  const { scene, platform, source, q, access, sort } = req.query;
  const clauses: string[] = [];
  const args: any[] = [];

  if (scene && scene !== 'all') {
    clauses.push('scene = ?');
    args.push(scene);
  }
  if (platform && platform !== 'all') {
    clauses.push('platforms LIKE ?');
    args.push(`%"${platform}"%`);
  }
  if (source && source !== 'all') {
    clauses.push('data_sources LIKE ?');
    args.push(`%"${source}"%`);
  }
  if (q) {
    clauses.push('(title LIKE ? OR summary LIKE ? OR tags LIKE ?)');
    args.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (access === 'free') {
    clauses.push('is_paid = 0');
  } else if (access === 'paid') {
    clauses.push('is_paid = 1');
  }

  let orderBy = 'updated_at DESC';
  if (sort === 'stars') orderBy = 'stars DESC';
  else if (sort === 'usage') orderBy = 'usage_count DESC';

  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const rows = db
    .prepare(`SELECT * FROM skills ${where} ORDER BY ${orderBy}`)
    .all(...args) as SkillRow[];
  ok(res, rows.map(parseSkill));
});

// GET /api/skills/ai-config — 推理模型配置状态（不含 API Key 明文）
router.get('/ai-config', (_req, res) => {
  ok(res, getAiStatus());
});

// PUT /api/skills/ai-config — 保存推理模型配置（仅管理员）
router.put('/ai-config', (req: AuthRequest, res) => {
  if (req.user!.role !== 'admin') return fail(res, '仅管理员可修改推理模型配置', 403);
  try {
    const b = (req.body || {}) as AiSettingsInput;
    return ok(res, saveAiSettings(b), '推理模型配置已保存');
  } catch (e) {
    return fail(res, (e as Error).message, 400);
  }
});

// GET /api/skills/:id
router.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM skills WHERE id = ?').get(req.params.id) as SkillRow | undefined;
  if (!row) return fail(res, 'Skill not found', 404);
  ok(res, parseSkill(row));
});

// POST /api/skills  — 新增
router.post('/', (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.scene) return fail(res, 'title and scene required');
  const id = b.id || 'sk-' + Date.now().toString(36);
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO skills (id, title, scene, platforms, data_sources, summary, description, steps,
      use_for, not_use_for, inputs_fields, outputs_fields, author, stars, usage_count, updated_at, tags, is_paid, requires_reasoning)
    VALUES (@id, @title, @scene, @platforms, @data_sources, @summary, @description, @steps,
      @use_for, @not_use_for, @inputs_fields, @outputs_fields, @author, 0, 0, @now, @tags, 0, @requires_reasoning)
  `).run({
    id, title: b.title, scene: b.scene,
    platforms: JSON.stringify(b.platforms || []),
    data_sources: JSON.stringify(b.dataSources || []),
    summary: b.summary || '', description: b.description || b.summary || '',
    steps: JSON.stringify(b.steps || []),
    use_for: JSON.stringify(b.useFor || []),
    not_use_for: JSON.stringify(b.notUseFor || []),
    inputs_fields: JSON.stringify((b.inputs?.fields) || []),
    outputs_fields: JSON.stringify((b.outputs?.fields) || []),
    author: b.author || '匿名', now,
    tags: JSON.stringify(b.tags || []),
    requires_reasoning: 1,
  });
  ok(res, { id }, 'created');
});

// POST /api/skills/:id/star  — 切换收藏
router.post('/:id/star', (req, res) => {
  const user_id = (req.body?.userId || 'current').toString();
  const skill_id = req.params.id;
  const existing = db.prepare('SELECT 1 FROM skill_stars WHERE skill_id = ? AND user_id = ?').get(skill_id, user_id);
  if (existing) {
    db.prepare('DELETE FROM skill_stars WHERE skill_id = ? AND user_id = ?').run(skill_id, user_id);
    db.prepare('UPDATE skills SET stars = stars - 1 WHERE id = ?').run(skill_id);
    return ok(res, { starred: false });
  }
  db.prepare('INSERT INTO skill_stars VALUES (?,?,?)').run(skill_id, user_id, new Date().toISOString());
  db.prepare('UPDATE skills SET stars = stars + 1 WHERE id = ?').run(skill_id);
  return ok(res, { starred: true });
});

// POST /api/skills/:id/use  — 记录使用
router.post('/:id/use', (req, res) => {
  const user_id = (req.body?.userId || 'current').toString();
  const skill_id = req.params.id;
  db.prepare('INSERT INTO skill_usage_log (skill_id, user_id, created_at) VALUES (?,?,?)').run(
    skill_id, user_id, new Date().toISOString()
  );
  db.prepare('UPDATE skills SET usage_count = usage_count + 1 WHERE id = ?').run(skill_id);
  return ok(res, { ok: true });
});

interface SkillRunRow {
  id: string;
  skill_id: string;
  skill_title?: string;
  user_id: string;
  user_name: string;
  status: string;
  mode: string;
  inputs: string;
  steps: string;
  outputs: string;
  error: string | null;
  duration_ms: number;
  created_at: string;
}

function parseRun(row: SkillRunRow) {
  return {
    id: row.id,
    skillId: row.skill_id,
    skillTitle: row.skill_title ?? null,
    userId: row.user_id,
    userName: row.user_name,
    status: row.status,
    mode: row.mode,
    inputs: JSON.parse(row.inputs),
    steps: JSON.parse(row.steps),
    outputs: JSON.parse(row.outputs),
    error: row.error,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
  };
}

// POST /api/skills/:id/run — 执行 Skill（需 skills:star-use）
// 已配置推理模型且 Skill 需要推理时走 AI 生成，否则回退模拟执行
router.post('/:id/run', async (req: AuthRequest, res) => {
  const row = db.prepare('SELECT * FROM skills WHERE id = ?').get(req.params.id) as SkillRow | undefined;
  if (!row) return fail(res, 'Skill not found', 404);
  const skill = parseSkill(row);

  // 只接受 Skill 声明过的输入字段，单字段截断 2000 字符，避免任意数据落库
  const raw = (req.body?.inputs ?? {}) as Record<string, unknown>;
  const declared = new Set(skill.inputs.fields.map((f) => f.name));
  const inputs: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (declared.has(k) && v !== undefined && v !== null) inputs[k] = String(v).slice(0, 2000);
  }

  const missing = missingRequiredInputs(skill, inputs);
  if (missing.length) return fail(res, `缺少必填输入：${missing.join('、')}`, 400);

  const user = { id: req.user!.id, name: req.user!.name };
  const now = new Date();

  const aiStatus = getAiStatus();
  if (!aiStatus.configured) {
    return fail(res, '该 Skill 需要 AI 推理，请先在技能中心配置推理模型', 400);
  }
  const ai: SkillAi = {
    model: aiStatus.model,
    generate: ({ system, user: prompt }) =>
      aiReasoning(
        [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        { temperature: aiStatus.temperature, maxTokens: aiStatus.maxTokens },
      ),
  };

  let result: RunResult;
  try {
    result = await executeSkill(skill, inputs, user, ai);
  } catch (e) {
    return fail(res, `AI 推理失败：${(e as Error).message}`, 502);
  }

  const id = `run-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = now.toISOString();

  db.transaction(() => {
    db.prepare(`
      INSERT INTO skill_runs (id, skill_id, user_id, user_name, status, mode, inputs, steps, outputs,
        error, duration_ms, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      id, skill.id, user.id, user.name, 'success', result.mode,
      JSON.stringify(inputs), JSON.stringify(result.steps), JSON.stringify(result.outputs),
      null, result.durationMs, createdAt
    );
    db.prepare('INSERT INTO skill_usage_log (skill_id, user_id, created_at) VALUES (?,?,?)').run(skill.id, user.id, createdAt);
    db.prepare('UPDATE skills SET usage_count = usage_count + 1 WHERE id = ?').run(skill.id);
  })();

  return ok(
    res,
    {
      id,
      skillId: skill.id,
      skillTitle: skill.title,
      userId: user.id,
      userName: user.name,
      status: 'success',
      mode: result.mode,
      model: result.model ?? null,
      inputs,
      steps: result.steps,
      outputs: result.outputs,
      error: null,
      durationMs: result.durationMs,
      createdAt,
    },
    '执行完成'
  );
});

// GET /api/skills/:id/runs — 当前用户在该 Skill 下的执行记录
router.get('/:id/runs', (req: AuthRequest, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
  const rows = db
    .prepare(
      `SELECT r.*, s.title AS skill_title FROM skill_runs r
       JOIN skills s ON s.id = r.skill_id
       WHERE r.skill_id = ? AND r.user_id = ?
       ORDER BY r.created_at DESC LIMIT ?`
    )
    .all(req.params.id, req.user!.id, limit) as SkillRunRow[];
  return ok(res, rows.map(parseRun));
});

// GET /api/skills/runs/:runId — 执行详情（本人或管理员）
router.get('/runs/:runId', (req: AuthRequest, res) => {
  const row = db
    .prepare(
      `SELECT r.*, s.title AS skill_title FROM skill_runs r
       JOIN skills s ON s.id = r.skill_id WHERE r.id = ?`
    )
    .get(req.params.runId) as SkillRunRow | undefined;
  if (!row) return fail(res, 'Run not found', 404);
  if (row.user_id !== req.user!.id && req.user!.role !== 'admin') {
    return fail(res, 'Forbidden: not your run', 403);
  }
  return ok(res, parseRun(row));
});

export default router;
