// =============================================================================
// PROVIDER-AGNOSTIC LLM CLIENT (OpenAI Chat Completions + Anthropic Messages)
// Supports environment variables AND live Admin-configured provider profiles
// stored encrypted in PostgreSQL (SYS/llm_provider):
//   - OpenAI API / ChatGPT Plus·Pro Subscription Bridge / Codex Proxy
//   - Google Gemini (AI Studio OpenAI-compatible)
//   - Anthropic Claude (Messages API)
//   - CometAPI, OpenRouter, DeepSeek, Groq, Ollama Local, Custom OpenAI/Anthropic
//
// chatCompletion() never throws: it returns { ok, content, usage, model, latency_ms }
// or { ok:false, error_code, status }. Callers fall back to the local engine.
// =============================================================================
import crypto from 'node:crypto';

const DEFAULT_BASE = 'https://api.cometapi.com/v1';
const GEMINI_OPENAI_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai';
export const DEFAULT_MODEL = 'gemini-2.5-flash-lite';

export const LLM_PROVIDER_PRESETS = [
  {
    id: 'chatgpt_subscription',
    label: 'ChatGPT Subscription (Plus / Pro)',
    badge: 'Subscription',
    api_format: 'openai',
    base_url: 'http://127.0.0.1:8317/v1',
    key_optional: true,
    models: ['gpt-5', 'gpt-5-mini', 'gpt-4o', 'gpt-4.1', 'o4-mini'],
    default_model: 'gpt-5-mini',
    default_vision_model: 'gpt-4o',
    hint: 'Kết nối gói thuê bao ChatGPT Plus / Pro / Team qua OpenAI-compatible Bridge (vd: Codex OAuth Proxy, CLIProxyAPI, LiteLLM Gateway) bằng Base URL + Token phiên của bạn.'
  },
  {
    id: 'openai',
    label: 'OpenAI API (ChatGPT)',
    badge: 'API Key',
    api_format: 'openai',
    base_url: 'https://api.openai.com/v1',
    key_optional: false,
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini', 'gpt-5-mini'],
    default_model: 'gpt-4o-mini',
    default_vision_model: 'gpt-4o-mini',
    hint: 'API chính thức từ platform.openai.com. Hỗ trợ JSON mode và Vision phân tích ảnh món ăn / tủ lạnh.'
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    badge: 'Khuyên dùng',
    api_format: 'openai',
    base_url: GEMINI_OPENAI_BASE,
    key_optional: false,
    models: ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    default_model: 'gemini-2.5-flash-lite',
    default_vision_model: 'gemini-2.5-flash',
    hint: 'Lấy API key tại aistudio.google.com. Phản hồi rất nhanh, hỗ trợ tốt tiếng Việt và nhận diện ảnh nguyên liệu.'
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    badge: 'Messages API',
    api_format: 'anthropic',
    base_url: 'https://api.anthropic.com/v1',
    key_optional: false,
    models: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    default_model: 'claude-sonnet-4-20250514',
    default_vision_model: 'claude-sonnet-4-20250514',
    hint: 'Gọi trực tiếp Anthropic Messages API (x-api-key). Xuất sắc cho biên tập công thức và câu chuyện di sản.'
  },
  {
    id: 'river',
    label: 'River AI (Multi-Model · Vision)',
    badge: 'Nhanh · Vision',
    api_format: 'openai',
    base_url: 'https://api.river.ai/v1',
    key_optional: false,
    models: ['deepseek-ai/DeepSeek-V4.1-Flash', 'Qwen/Qwen4-35B-A3B-FP8', 'moonshotai/Kimi-K3', 'Qwen/Qwen3.8-27B-FP8', 'zai-org/GLM-5.3-Flash'],
    default_model: 'deepseek-ai/DeepSeek-V4.1-Flash',
    default_vision_model: 'deepseek-ai/DeepSeek-V4.1-Flash',
    hint: 'Tương thích OpenAI, hỗ trợ JSON mode nhanh và nhận diện ảnh nguyên liệu/món ăn bằng Vision.'
  },
  {
    id: 'cometapi',
    label: 'CometAPI Gateway',
    badge: 'Multi-Model',
    api_format: 'openai',
    base_url: DEFAULT_BASE,
    key_optional: false,
    models: ['gemini-2.5-flash-lite', 'gpt-4o-mini', 'claude-3-7-sonnet-latest', 'deepseek-chat'],
    default_model: 'gemini-2.5-flash-lite',
    default_vision_model: 'gemini-2.5-flash',
    hint: 'Cổng đa model tương thích OpenAI, dùng 1 API key gọi Gemini, GPT, Claude, DeepSeek.'
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (200+ Models)',
    badge: 'Aggregator',
    api_format: 'openai',
    base_url: 'https://openrouter.ai/api/v1',
    key_optional: false,
    models: ['openai/gpt-4o-mini', 'google/gemini-2.5-flash', 'anthropic/claude-3.7-sonnet', 'deepseek/deepseek-chat'],
    default_model: 'google/gemini-2.5-flash',
    default_vision_model: 'google/gemini-2.5-flash',
    hint: 'Truy cập hàng trăm model từ một tài khoản OpenRouter duy nhất.'
  },
  {
    id: 'deepseek',
    label: 'DeepSeek API',
    badge: 'Tiết kiệm',
    api_format: 'openai',
    base_url: 'https://api.deepseek.com/v1',
    key_optional: false,
    models: ['deepseek-chat', 'deepseek-reasoner'],
    default_model: 'deepseek-chat',
    default_vision_model: '',
    hint: 'Chi phí rất thấp cho chat văn bản và trích xuất công thức món Việt.'
  },
  {
    id: 'groq',
    label: 'Groq Cloud',
    badge: 'Siêu tốc',
    api_format: 'openai',
    base_url: 'https://api.groq.com/openai/v1',
    key_optional: false,
    models: ['llama-3.3-70b-versatile', 'meta-llama/llama-4-scout-17b-16e-instruct'],
    default_model: 'llama-3.3-70b-versatile',
    default_vision_model: 'meta-llama/llama-4-scout-17b-16e-instruct',
    hint: 'Tốc độ suy luận cực nhanh (LPU) cho phản hồi Măm AI tức thì.'
  },
  {
    id: 'ollama',
    label: 'Ollama / Local AI',
    badge: 'Miễn phí · Local',
    api_format: 'openai',
    base_url: 'http://127.0.0.1:11434/v1',
    key_optional: true,
    models: ['qwen2.5:7b', 'gemma3:12b', 'llama3.2'],
    default_model: 'qwen2.5:7b',
    default_vision_model: 'gemma3:12b',
    hint: 'Chạy model mã nguồn mở ngay trên máy chủ nội bộ, không cần API key.'
  },
  {
    id: 'custom',
    label: 'Nhà cung cấp khác (Custom)',
    badge: 'Tùy chỉnh',
    api_format: 'openai',
    base_url: '',
    key_optional: true,
    models: [],
    default_model: '',
    default_vision_model: '',
    hint: 'Tương thích mọi endpoint OpenAI (/chat/completions) hoặc Anthropic (/messages): LiteLLM, vLLM, Azure OpenAI, Together, Fireworks, xAI Grok...'
  }
];

// Process-wide runtime override loaded from Admin DB (SYS/llm_provider).
let runtimeOverride = null;

// Process-wide status for /health (no secrets).
const status = {
  calls: 0, ok_calls: 0, failed_calls: 0,
  last_error_code: null, last_error_at: null, last_ok_at: null, last_latency_ms: null,
  tokens: { prompt: 0, completion: 0, total: 0 },
  breaker_until: 0
};

// Errors that will not fix themselves on the next request: pause the provider a while
// so every chat does not pay a round trip (quota added later → works after the pause).
const BREAKER_CODES = new Set(['insufficient_user_quota', 'invalid_api_key', 'http_401', 'http_402', 'http_403']);
const breakerMs = () => Math.max(0, Number(process.env.LLM_BREAKER_MS ?? 120000) || 0);

// ── AES-256-GCM Secret Encryption for Admin DB Provider Keys ─────────────────
function secretCipherKey() {
  const seed = process.env.LLM_ENCRYPTION_KEY || process.env.JWT_SECRET || 'tov-local-llm-provider-key-v1';
  return crypto.createHash('sha256').update(String(seed)).digest();
}

export function encryptSecret(plain) {
  const raw = String(plain || '').trim();
  if (!raw) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', secretCipherKey(), iv);
  const enc = Buffer.concat([cipher.update(raw, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptSecret(stored) {
  const s = String(stored || '').trim();
  if (!s) return '';
  if (!s.startsWith('enc:v1:')) return s;
  try {
    const [, , ivHex, tagHex, dataHex] = s.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', secretCipherKey(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(plain) {
  const raw = String(plain || '').trim();
  if (!raw) return '';
  if (raw.length <= 8) return '••••' + raw.slice(-2);
  return `${raw.slice(0, 4)}••••${raw.slice(-4)}`;
}

export function setRuntimeLlmOverride(cfg) {
  if (!cfg) {
    runtimeOverride = null;
    status.breaker_until = 0;
    return;
  }
  runtimeOverride = {
    id: cfg.id || null,
    name: cfg.name || cfg.provider_type || 'Admin Provider',
    providerType: cfg.provider_type || cfg.provider || 'custom',
    apiFormat: cfg.api_format === 'anthropic' ? 'anthropic' : 'openai',
    baseUrl: String(cfg.base_url || '').replace(/\/+$/, ''),
    apiKey: cfg.api_key !== undefined ? String(cfg.api_key || '') : decryptSecret(cfg.api_key_enc || ''),
    keyOptional: Boolean(cfg.key_optional || ['ollama', 'chatgpt_subscription', 'custom'].includes(cfg.provider_type)),
    model: String(cfg.model || DEFAULT_MODEL).trim(),
    visionModel: String(cfg.vision_model || '').trim() || null,
    timeoutMs: Math.min(60000, Math.max(500, Number(cfg.timeout_ms) || 12000)),
    maxTokens: Math.min(8192, Math.max(64, Number(cfg.max_tokens) || 1024)),
    reasoningEffort: ['none', 'minimal', 'low', 'medium', 'high'].includes(cfg.reasoning_effort) ? cfg.reasoning_effort : null,
    disabled: cfg.enabled === false
  };
  status.breaker_until = 0;
}

export function getRuntimeLlmOverride() {
  return runtimeOverride ? { ...runtimeOverride, apiKey: undefined, has_api_key: Boolean(runtimeOverride.apiKey) } : null;
}

export function llmConfig(env = process.env) {
  // Use Admin DB runtime provider ONLY when reading the live process env (never breaks unit tests passing custom env).
  if (env === process.env && runtimeOverride) {
    const r = runtimeOverride;
    const configured = Boolean(r.baseUrl && r.model && (r.apiKey || r.keyOptional)) && !r.disabled;
    return {
      configured,
      disabled: r.disabled,
      apiKey: r.apiKey,
      baseUrl: r.baseUrl,
      provider: r.providerType,
      providerId: r.id,
      providerName: r.name,
      apiFormat: r.apiFormat,
      model: r.model,
      visionModel: r.visionModel,
      timeoutMs: r.timeoutMs,
      maxTokens: r.maxTokens,
      reasoningEffort: r.reasoningEffort,
      source: 'admin_db'
    };
  }
  const disabled = String(env.LLM_DISABLED || '').toLowerCase() === 'true';
  let apiKey = env.LLM_API_KEY || '';
  let baseUrl = (env.LLM_BASE_URL || DEFAULT_BASE).replace(/\/+$/, '');
  let provider = /river\.ai/.test(baseUrl) ? 'river' : /cometapi\.com/.test(baseUrl) ? 'cometapi' : 'openai_compatible';
  if (!apiKey && env.GEMINI_API_KEY) {
    apiKey = env.GEMINI_API_KEY;
    if (!env.LLM_BASE_URL) { baseUrl = GEMINI_OPENAI_BASE; provider = 'gemini_openai'; }
  }
  const timeoutMs = Math.min(60000, Math.max(500, Number(env.LLM_TIMEOUT_MS) || 8000));
  const maxTokens = Math.min(8192, Math.max(64, Number(env.LLM_MAX_TOKENS) || 1024));
  const effort = ['none', 'minimal', 'low', 'medium', 'high'].includes(env.LLM_REASONING_EFFORT) ? env.LLM_REASONING_EFFORT : null;
  return {
    configured: Boolean(apiKey) && !disabled,
    disabled,
    apiKey,
    baseUrl,
    provider,
    providerId: null,
    providerName: null,
    apiFormat: 'openai',
    model: env.LLM_MODEL || DEFAULT_MODEL,
    visionModel: env.LLM_VISION_MODEL || null,
    timeoutMs,
    maxTokens,
    reasoningEffort: effort,
    source: 'env'
  };
}

/** Safe status for /health: never the key. */
export function llmHealth(env = process.env) {
  const c = llmConfig(env);
  return {
    configured: c.configured,
    source: c.source,
    provider: c.provider,
    provider_id: c.providerId,
    provider_name: c.providerName,
    api_format: c.apiFormat,
    model: c.model,
    vision_model: c.visionModel,
    base_url: c.baseUrl,
    timeout_ms: c.timeoutMs,
    calls: status.calls,
    ok_calls: status.ok_calls,
    failed_calls: status.failed_calls,
    last_error_code: status.last_error_code,
    last_error_at: status.last_error_at,
    last_ok_at: status.last_ok_at,
    last_latency_ms: status.last_latency_ms,
    tokens_used: { ...status.tokens },
    paused_until: status.breaker_until > Date.now() ? new Date(status.breaker_until).toISOString() : null
  };
}

export function resetLlmStatus() {
  Object.assign(status, {
    calls: 0, ok_calls: 0, failed_calls: 0, last_error_code: null, last_error_at: null,
    last_ok_at: null, last_latency_ms: null, tokens: { prompt: 0, completion: 0, total: 0 }, breaker_until: 0
  });
}

export function llmAvailable(env = process.env) {
  return llmConfig(env).configured && status.breaker_until <= Date.now();
}

function fail(code, httpStatus = null, latency = null, record = true) {
  if (record) {
    status.failed_calls++;
    status.last_error_code = code;
    status.last_error_at = new Date().toISOString();
    if (latency != null) status.last_latency_ms = latency;
    if (BREAKER_CODES.has(code) && breakerMs() > 0) status.breaker_until = Date.now() + breakerMs();
  }
  return { ok: false, error_code: code, status: httpStatus, latency_ms: latency };
}

/** Provider error body → short stable code (no message text, which may echo input). */
function errorCode(httpStatus, body) {
  const e = body && typeof body === 'object' ? (body.error || body) : {};
  const raw = typeof e.code === 'string' && e.code ? e.code : typeof e.type === 'string' ? e.type : '';
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  if (/insufficient_user_quota|insufficient_quota/.test(raw) || /quota|credit balance/.test(msg)) return 'insufficient_user_quota';
  if (httpStatus === 401 || /invalid token|invalid api key|invalid_api_key|authentication_error/.test(msg) || raw === 'authentication_error') return 'invalid_api_key';
  if (httpStatus === 429) return 'rate_limited';
  if (/^[a-z0-9_]{2,48}$/.test(raw) && raw !== 'cometapi_error' && raw !== 'upstream_error') return raw;
  return `http_${httpStatus}`;
}

/** Remove ```json fences some models add even in JSON mode. */
export function stripFences(text) {
  const t = String(text ?? '').trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1].trim() : t;
}

/** Convert OpenAI-style messages (including image_url data URLs) into Anthropic Messages payload. */
function toAnthropicPayload(messages, { model, maxTokens, temperature }) {
  const sysParts = [];
  const conv = [];
  for (const m of (messages || [])) {
    if (m.role === 'system') {
      if (typeof m.content === 'string') sysParts.push(m.content);
      continue;
    }
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    if (Array.isArray(m.content)) {
      const blocks = [];
      for (const part of m.content) {
        if (part?.type === 'text' && part.text) blocks.push({ type: 'text', text: String(part.text) });
        if (part?.type === 'image_url' && typeof part.image_url?.url === 'string') {
          const match = part.image_url.url.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
          if (match) blocks.push({ type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } });
        }
      }
      if (blocks.length) conv.push({ role, content: blocks });
    } else if (typeof m.content === 'string' && m.content.trim()) {
      conv.push({ role, content: m.content });
    }
  }
  const body = { model, max_tokens: maxTokens, temperature, messages: conv.length ? conv : [{ role: 'user', content: 'OK' }] };
  if (sysParts.length) body.system = sysParts.join('\n\n');
  return body;
}

async function dispatchCompletion(c, { messages, json = false, maxTokens, temperature = 0.2, fetchImpl, model, timeoutMs, recordStatus = true }) {
  const f = fetchImpl || globalThis.fetch;
  if (recordStatus) status.calls++;
  const started = Date.now();
  const targetModel = model || c.model;
  const maxTok = maxTokens || c.maxTokens || 1024;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.min(60000, Math.max(500, Number(timeoutMs) || c.timeoutMs || 10000)));
  let res, data;
  try {
    if (c.apiFormat === 'anthropic') {
      const headers = {
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01'
      };
      if (c.apiKey) headers['x-api-key'] = c.apiKey;
      const endpoint = c.baseUrl.endsWith('/messages') ? c.baseUrl : `${c.baseUrl}/messages`;
      res = await f(endpoint, {
        method: 'POST',
        signal: ctrl.signal,
        headers,
        body: JSON.stringify(toAnthropicPayload(messages, { model: targetModel, maxTokens: maxTok, temperature }))
      });
    } else {
      const body = { model: targetModel, messages, temperature, max_tokens: maxTok };
      if (json) body.response_format = { type: 'json_object' };
      if (c.reasoningEffort) body.reasoning_effort = c.reasoningEffort;
      const headers = { 'Content-Type': 'application/json' };
      if (c.apiKey) headers.Authorization = `Bearer ${c.apiKey}`;
      if (/openrouter\.ai/i.test(c.baseUrl)) {
        headers['HTTP-Referer'] = 'https://taste-of-vietnam.onrender.com';
        headers['X-Title'] = 'Taste of Vietnam';
      }
      const endpoint = c.baseUrl.endsWith('/chat/completions') ? c.baseUrl : `${c.baseUrl}/chat/completions`;
      res = await f(endpoint, {
        method: 'POST',
        signal: ctrl.signal,
        headers,
        body: JSON.stringify(body)
      });
    }
    const text = await res.text();
    try { data = JSON.parse(text); } catch { data = null; }
  } catch (e) {
    clearTimeout(timer);
    const latency = Date.now() - started;
    return fail(e?.name === 'AbortError' || ctrl.signal.aborted ? 'timeout' : 'network_error', null, latency, recordStatus);
  }
  clearTimeout(timer);
  const latency = Date.now() - started;
  if (!res.ok) {
    const rawMsg = typeof data?.error?.message === 'string'
      ? data.error.message
      : Array.isArray(data) && typeof data[0]?.error?.message === 'string'
        ? data[0].error.message
        : typeof data?.message === 'string'
          ? data.message
          : '';
    const detail = rawMsg ? rawMsg.replace(/[\r\n]+/g, ' ').slice(0, 180) : null;
    return { ...fail(errorCode(res.status, data), res.status, latency, recordStatus), ...(detail ? { error_detail: detail } : {}) };
  }

  let content = null;
  let usage = null;
  let finishReason = null;
  if (c.apiFormat === 'anthropic') {
    if (data && data.type === 'error') return fail(errorCode(res.status, data), res.status, latency, recordStatus);
    const textBlock = Array.isArray(data?.content) ? data.content.find(b => b?.type === 'text' && typeof b.text === 'string') : null;
    content = textBlock?.text ?? null;
    usage = data?.usage ? {
      prompt_tokens: Number(data.usage.input_tokens) || 0,
      completion_tokens: Number(data.usage.output_tokens) || 0,
      total_tokens: (Number(data.usage.input_tokens) || 0) + (Number(data.usage.output_tokens) || 0),
      reasoning_tokens: 0
    } : null;
    finishReason = data?.stop_reason || null;
  } else {
    if (data && data.error && !data.choices) return fail(errorCode(res.status, data), res.status, latency, recordStatus);
    content = data?.choices?.[0]?.message?.content;
    usage = data?.usage ? {
      prompt_tokens: Number(data.usage.prompt_tokens) || 0,
      completion_tokens: Number(data.usage.completion_tokens) || 0,
      total_tokens: Number(data.usage.total_tokens) || 0,
      reasoning_tokens: Number(data.usage.completion_tokens_details?.reasoning_tokens) || 0
    } : null;
    finishReason = data?.choices?.[0]?.finish_reason || null;
  }

  if (usage && recordStatus) {
    status.tokens.prompt += usage.prompt_tokens;
    status.tokens.completion += usage.completion_tokens;
    status.tokens.total += usage.total_tokens;
  }
  if (typeof content !== 'string' || !content.trim()) {
    return { ...fail('empty_content', res.status, latency, recordStatus), usage };
  }
  if (recordStatus) {
    status.ok_calls++;
    status.last_ok_at = new Date().toISOString();
    status.last_latency_ms = latency;
  }
  return {
    ok: true,
    content: stripFences(content),
    usage,
    model: data?.model || targetModel,
    latency_ms: latency,
    finish_reason: finishReason
  };
}

/**
 * POST {base}/chat/completions (or Anthropic /messages).
 * Empty content (e.g. a thinking model that spent all tokens reasoning) is a failure.
 */
export async function chatCompletion({ messages, json = false, maxTokens, temperature = 0.2, fetchImpl, env = process.env, model, timeoutMs } = {}) {
  const c = llmConfig(env);
  if (!c.configured) return { ok: false, error_code: c.disabled ? 'disabled' : 'not_configured' };
  if (status.breaker_until > Date.now()) return { ok: false, error_code: 'paused_' + (status.last_error_code || 'error') };
  return dispatchCompletion(c, { messages, json, maxTokens, temperature, fetchImpl, model, timeoutMs, recordStatus: true });
}

/** Isolated test call for a specific Admin provider profile (does not trip the live runtime breaker). */
export async function testProviderConfig(profile, { fetchImpl } = {}) {
  const apiKey = profile.api_key !== undefined ? String(profile.api_key || '') : decryptSecret(profile.api_key_enc || '');
  const baseUrl = String(profile.base_url || '').replace(/\/+$/, '');
  const apiFormat = profile.api_format === 'anthropic' ? 'anthropic' : 'openai';
  const model = String(profile.model || '').trim();
  const keyOptional = Boolean(profile.key_optional || ['ollama', 'chatgpt_subscription', 'custom'].includes(profile.provider_type));
  if (!baseUrl || !model) return { ok: false, error_code: 'missing_base_url_or_model', latency_ms: 0 };
  if (!apiKey && !keyOptional) return { ok: false, error_code: 'missing_api_key', latency_ms: 0 };
  return dispatchCompletion(
    {
      apiFormat,
      baseUrl,
      apiKey,
      model,
      timeoutMs: Math.min(25000, Math.max(3000, Number(profile.timeout_ms) || 15000)),
      maxTokens: 512,
      reasoningEffort: null
    },
    {
      messages: [{ role: 'user', content: 'Trả lời ngắn gọn 1 từ: OK' }],
      maxTokens: 512,
      temperature: 0,
      fetchImpl,
      recordStatus: false
    }
  );
}
