// AI 推理配置与调用（兼容 OpenAI Chat Completions 协议）
// 配置存 app_settings 表，API Key 加密存储；未落库时回退到环境变量。
import db from '../db.js';
import { decryptSecret, encryptSecret } from './crypto.js';

const KEYS = {
  enabled: 'ai_enabled',
  baseUrl: 'ai_base_url',
  apiKeyEnc: 'ai_api_key_enc',
  model: 'ai_model',
  temperature: 'ai_temperature',
  maxTokens: 'ai_max_tokens',
} as const;

export const AI_DEFAULTS = {
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  temperature: 0.3,
  maxTokens: 2048,
};

export interface AiStatus {
  enabled: boolean;
  configured: boolean;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
  hasApiKey: boolean;
  source: 'database' | 'env';
}

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function readSetting(key: string): string {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? '';
}

function writeSetting(key: string, value: string) {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, value, new Date().toISOString());
}

function deleteSetting(key: string) {
  db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
}

function numberOr(value: string, fallback: number): number {
  if (!value.trim()) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// 数据库配置优先，其次环境变量，最后内置默认值
function resolveConfig() {
  const dbBaseUrl = readSetting(KEYS.baseUrl).trim();
  const dbModel = readSetting(KEYS.model).trim();
  const dbEnabled = readSetting(KEYS.enabled).trim();
  const encryptedKey = readSetting(KEYS.apiKeyEnc);
  const dbTemp = readSetting(KEYS.temperature).trim();
  const dbTokens = readSetting(KEYS.maxTokens).trim();

  const envBaseUrl = (process.env.AI_API_BASE_URL || '').trim();
  const envModel = (process.env.AI_MODEL || '').trim();
  const envKey = (process.env.AI_API_KEY || '').trim();
  const envEnabled = (process.env.AI_ENABLED || '').trim();

  const baseUrl = dbBaseUrl || envBaseUrl || AI_DEFAULTS.baseUrl;
  const model = dbModel || envModel || AI_DEFAULTS.model;
  const apiKey = decryptSecret(encryptedKey) || envKey;
  const enabled = (dbEnabled || envEnabled || 'true') !== 'false';
  const hasDbConfig = !!(dbBaseUrl || dbModel || encryptedKey);
  const temperature = numberOr(dbTemp, AI_DEFAULTS.temperature);
  const maxTokens = Math.round(numberOr(dbTokens, AI_DEFAULTS.maxTokens));

  return {
    enabled,
    baseUrl,
    model,
    apiKey,
    temperature,
    maxTokens,
    hasDbConfig,
  };
}

export function getAiStatus(): AiStatus {
  const cfg = resolveConfig();
  return {
    enabled: cfg.enabled,
    configured: cfg.enabled && !!cfg.apiKey && !!cfg.baseUrl && !!cfg.model,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    temperature: cfg.temperature,
    maxTokens: cfg.maxTokens,
    hasApiKey: !!cfg.apiKey,
    source: cfg.hasDbConfig ? 'database' : 'env',
  };
}

export interface AiSettingsInput {
  enabled?: boolean;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  temperature?: number;
  maxTokens?: number;
}

export function saveAiSettings(input: AiSettingsInput): AiStatus {
  if (typeof input.enabled === 'boolean') writeSetting(KEYS.enabled, input.enabled ? 'true' : 'false');

  if (typeof input.baseUrl === 'string') {
    const baseUrl = input.baseUrl.trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s]+$/.test(baseUrl)) throw new Error('Base URL 需为合法的 http(s) 地址');
    writeSetting(KEYS.baseUrl, baseUrl);
  }

  if (typeof input.model === 'string') {
    const model = input.model.trim();
    if (!model || model.length > 100) throw new Error('模型名称长度需在 1-100 字符之间');
    writeSetting(KEYS.model, model);
  }

  if (typeof input.temperature === 'number') {
    if (!Number.isFinite(input.temperature) || input.temperature < 0 || input.temperature > 2) {
      throw new Error('温度需在 0-2 之间');
    }
    writeSetting(KEYS.temperature, String(input.temperature));
  }

  if (typeof input.maxTokens === 'number') {
    if (!Number.isInteger(input.maxTokens) || input.maxTokens < 128 || input.maxTokens > 8192) {
      throw new Error('最大输出 tokens 需在 128-8192 之间');
    }
    writeSetting(KEYS.maxTokens, String(input.maxTokens));
  }

  if (input.clearApiKey) {
    deleteSetting(KEYS.apiKeyEnc);
  } else if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    writeSetting(KEYS.apiKeyEnc, encryptSecret(input.apiKey.trim()));
  }

  return getAiStatus();
}

// 调用推理模型，返回纯文本内容；异常信息可直接返回给前端排查
export async function aiReasoning(
  messages: AiMessage[],
  opts: { temperature?: number; maxTokens?: number; timeoutMs?: number } = {},
): Promise<string> {
  const cfg = resolveConfig();
  if (!cfg.apiKey) throw new Error('未配置 AI API Key');
  if (!cfg.baseUrl) throw new Error('未配置 AI Base URL');

  const url = /\/chat\/completions$/.test(cfg.baseUrl) ? cfg.baseUrl : `${cfg.baseUrl}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: opts.temperature ?? cfg.temperature,
        max_tokens: opts.maxTokens ?? cfg.maxTokens,
        messages,
      }),
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) throw new Error(`推理接口返回 ${res.status}：${raw.slice(0, 200)}`);

    const data = JSON.parse(raw) as { choices?: { message?: { content?: string } }[] };
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new Error('推理模型未返回有效内容');
    return content.trim();
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('推理超时，请检查模型服务或调小输出长度');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
