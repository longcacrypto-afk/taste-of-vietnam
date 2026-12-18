// =============================================================================
// AI BRAIN & MEMORY ENGINE (MCP gbrain + Local Semantic/Procedural/Episodic Brain)
//
// 3-Layer Cognitive Architecture:
//   1. Semantic Memory   : Culinary knowledge, Q&A, regional tips <-> MCP gbrain
//   2. Procedural Memory : Măm AI behavior playbooks & few-shot rules (no code deploy)
//   3. Episodic/User Gov : User memory policy (max_facts, auto_extract) + HITL queue
//
// Security & Rule 6 Guardrails:
//   - Secrets (client_secret, bearer_token) stay server-side & are ALWAYS masked on GET.
//   - OAuth2 client_credentials auto-refreshes access token before expiry.
//   - Brain recall enriches explanations/playbooks ONLY; never invents places/prices
//     and never relaxes Lá Guard hard allergies.
//   - Zero PII is ever pushed to shared gbrain workspace.
// =============================================================================
import crypto from 'node:crypto';
import { removeVietnameseTones } from './textUtils.js';
import { localDate, addDays } from '../modules/m11m13_shared.js';

const M = 'M9';
export const BRAIN_CONFIG_ID = 'M9-BRAIN-CONFIG';

export const BRAIN_SCOPES = [
  { id: 'am_thuc_3_mien', label: 'Ẩm thực 3 miền' },
  { id: 'bien_hoa', label: 'Đặc sản & Quán Biên Hòa' },
  { id: 'me_va_be', label: 'Mẹ bỉm & Bé nhỏ' },
  { id: 'dinh_duong', label: 'Dinh dưỡng & Bệnh lý (Tiểu đường, Gout...)' },
  { id: 'meo_nau', label: 'Mẹo nấu bếp & Tủ lạnh' },
  { id: 'xu_ly_tinh_huong', label: 'Xử lý tình huống & Nhóm ăn' }
];

export const DEFAULT_BRAIN_CONFIG = {
  mcp: {
    enabled: false,
    endpoint: '',
    transport: 'streamable_http',
    auth_mode: 'oauth2_client_credentials', // 'oauth2_client_credentials' | 'bearer' | 'none'
    token_url: '',
    client_id: '',
    client_secret: '',
    bearer_token: '',
    scope: 'read write',
    write_source: 'tastevn-workspace',
    federated_read: ['tastevn-workspace', 'default']
  },
  runtime: {
    enable_runtime_recall: true,
    enable_auto_push: false,
    enable_chat_gap_tracking: true,
    recall_timeout_ms: 1800,
    max_context_snippets: 3
  },
  user_memory_policy: {
    max_facts: 40,
    idle_hours: 12,
    auto_extract_memory: true,
    pii_strict_guard: true
  },
  updated_at: null
};

export const DEFAULT_PLAYBOOKS = [
  {
    id: 'PB-MOM-BABY',
    name: 'Tư vấn Mẹ bỉm & Gia đình có bé nhỏ',
    audience: 'me_va_be',
    trigger_keywords: ['bé', 'con nhỏ', 'mẹ bỉm', 'biếng ăn', 'ăn dặm', 'trẻ nhỏ'],
    instruction: 'Luôn ưu tiên món mềm, không cay, ít dầu mỡ; nhắc mẹ nêm nhạt riêng phần của bé và tuyệt đối tôn trọng dị ứng cả mẹ lẫn bé.',
    example_q: 'Bé 2 tuổi biếng ăn, nhà có thịt heo với trứng nấu gì nhanh?',
    example_a: 'Gợi ý món mềm dễ ăn như Canh Cải Ngọt Thịt Bằm hoặc Trứng Chiên Thịt Bằm (15 phút), nhắc vớt riêng phần bé trước khi nêm đậm.',
    priority: 10,
    active: true
  },
  {
    id: 'PB-MIXED-GROUP',
    name: 'Xử lý nhóm hỗn hợp (mặn + chay)',
    audience: 'xu_ly_tinh_huong',
    trigger_keywords: ['nhóm', 'ăn chay', 'liên hoan', 'bạn chay', 'công ty'],
    instruction: 'Khi nhóm đông có 1–2 người ăn chay, KHÔNG ép cả nhóm ăn chay toàn bộ; gợi ý 1 món chay riêng + 2 món mặn chia bàn và đề xuất mở Phòng Bình Chọn Nhóm.',
    example_q: 'Nhóm 6 người liên hoan 600k, có 1 bạn ăn chay',
    example_a: 'Chọn 1 món chay chuẩn vị (Mì Quảng Chay / Chả Giò Chay) kèm 2 món mặn đại chúng để cả bàn đều có món hợp gu.',
    priority: 9,
    active: true
  },
  {
    id: 'PB-SENIOR-HEALTH',
    name: 'Tư vấn người lớn tuổi / tiểu đường / gout / cao huyết áp',
    audience: 'dinh_duong',
    trigger_keywords: ['tiểu đường', 'cao huyết áp', 'gout', 'lớn tuổi', 'chú', 'bác', 'ông', 'bà'],
    instruction: 'Gợi ý món thanh đạm, ít đường, giảm mặn, hạn chế nội tạng/hải sản giàu purin; luôn nhấn mạnh thông tin chỉ mang tính tham khảo, không thay thế tư vấn bác sĩ.',
    example_q: 'Chú 65 tuổi bị tiểu đường và gout muốn ăn món nước thanh đạm',
    example_a: 'Ưu tiên món nước trong ít béo, nhắc gia giảm muối/đường khi nấu và kiểm tra nguyên liệu trực tiếp với quán.',
    priority: 9,
    active: true
  }
];

export const DEFAULT_BRAIN_DOCS = [
  {
    id: 'BDOC-BIENHOA-LOCAL',
    slug: 'taste-of-vietnam/bien-hoa-food-context',
    title: 'Bối cảnh Ẩm thực địa phương Biên Hòa – Đồng Nai',
    scope: 'bien_hoa',
    kind: 'article',
    content: 'Biên Hòa giao thoa khẩu vị 3 miền: sáng phổ biến Phở, Bún Bò Huế, Bánh Mì, Mì Quảng dọc trục 30/4 – Cách Mạng Tháng 8 – Đồng Khởi; trưa dân văn phòng ưa Cơm Tấm, Cơm Nhà và quán Chay thanh đạm quanh Tân Tiến, Quyết Thắng.',
    tags: ['bien-hoa', 'dong-nai', 'dia-phuong'],
    salience: 9,
    active: true
  },
  {
    id: 'BDOC-QUICK-20M',
    slug: 'taste-of-vietnam/meo-nau-nhanh-20-phut',
    title: 'Mẹo nấu cơm nhà gọn trong 15–20 phút cho người bận rộn',
    scope: 'meo_nau',
    kind: 'tip',
    content: 'Với người ít vào bếp, nên ưu tiên công thức 1 chảo hoặc 1 nồi (Trứng chiên thịt bằm, Canh cải ngọt thịt bằm, Đậu hũ sốt cà chua, Thịt luộc mắm nêm) để hạn chế cháy khét và rút thời gian dọn rửa.',
    tags: ['nau-nhanh', 'nguoi-moi', 'com-nha'],
    salience: 8,
    active: true
  }
];

// Runtime OAuth2 token cache (in-memory only, never persisted to disk/git)
const oauthTokenCache = new Map();

export function maskSecret(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

export async function getRawBrainConfig(ms) {
  const saved = await ms.get(BRAIN_CONFIG_ID);
  const envUrl = String(process.env.MCP_GBRAIN_URL || '').trim();
  const envToken = String(process.env.MCP_GBRAIN_TOKEN || '').trim();
  const mcp = {
    ...DEFAULT_BRAIN_CONFIG.mcp,
    ...(envUrl ? { endpoint: envUrl, enabled: true } : {}),
    ...(envToken ? { bearer_token: envToken, auth_mode: 'bearer' } : {}),
    ...(saved?.mcp || {})
  };
  const runtime = { ...DEFAULT_BRAIN_CONFIG.runtime, ...(saved?.runtime || {}) };
  const user_memory_policy = { ...DEFAULT_BRAIN_CONFIG.user_memory_policy, ...(saved?.user_memory_policy || {}) };
  return { mcp, runtime, user_memory_policy, updated_at: saved?.updated_at || null };
}

export async function getPublicBrainConfig(ms) {
  const raw = await getRawBrainConfig(ms);
  return {
    mcp: {
      enabled: !!raw.mcp.enabled,
      endpoint: raw.mcp.endpoint || '',
      transport: raw.mcp.transport || 'streamable_http',
      auth_mode: raw.mcp.auth_mode || 'oauth2_client_credentials',
      token_url: raw.mcp.token_url || '',
      client_id: raw.mcp.client_id || '',
      has_client_secret: Boolean(raw.mcp.client_secret),
      client_secret_masked: maskSecret(raw.mcp.client_secret),
      has_bearer_token: Boolean(raw.mcp.bearer_token),
      bearer_token_masked: maskSecret(raw.mcp.bearer_token),
      scope: raw.mcp.scope || 'read write',
      write_source: raw.mcp.write_source || 'tastevn-workspace',
      federated_read: Array.isArray(raw.mcp.federated_read) ? raw.mcp.federated_read : ['tastevn-workspace', 'default']
    },
    runtime: raw.runtime,
    user_memory_policy: raw.user_memory_policy,
    updated_at: raw.updated_at
  };
}

export async function saveBrainConfig(ms, patch) {
  const cur = await getRawBrainConfig(ms);
  const nextMcp = { ...cur.mcp };
  if (patch.mcp && typeof patch.mcp === 'object') {
    const p = patch.mcp;
    if (p.enabled !== undefined) nextMcp.enabled = p.enabled === true;
    if (p.endpoint !== undefined) nextMcp.endpoint = String(p.endpoint || '').trim().slice(0, 400);
    if (p.transport !== undefined) nextMcp.transport = 'streamable_http';
    if (['oauth2_client_credentials', 'bearer', 'none'].includes(p.auth_mode)) nextMcp.auth_mode = p.auth_mode;
    if (p.token_url !== undefined) nextMcp.token_url = String(p.token_url || '').trim().slice(0, 400);
    if (p.client_id !== undefined) nextMcp.client_id = String(p.client_id || '').trim().slice(0, 200);
    // Only overwrite secrets if a new non-masked value was explicitly provided
    if (typeof p.client_secret === 'string' && p.client_secret.trim() && !p.client_secret.includes('••••')) {
      nextMcp.client_secret = p.client_secret.trim().slice(0, 300);
    }
    if (p.clear_client_secret === true) nextMcp.client_secret = '';
    if (typeof p.bearer_token === 'string' && p.bearer_token.trim() && !p.bearer_token.includes('••••')) {
      nextMcp.bearer_token = p.bearer_token.trim().slice(0, 500);
    }
    if (p.clear_bearer_token === true) nextMcp.bearer_token = '';
    if (p.scope !== undefined) nextMcp.scope = String(p.scope || 'read write').trim().slice(0, 80);
    if (p.write_source !== undefined) nextMcp.write_source = String(p.write_source || 'tastevn-workspace').trim().slice(0, 80);
    if (Array.isArray(p.federated_read)) {
      nextMcp.federated_read = p.federated_read.map(x => String(x || '').trim()).filter(Boolean).slice(0, 10);
    } else if (typeof p.federated_read === 'string') {
      nextMcp.federated_read = p.federated_read.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean).slice(0, 10);
    }
  }
  const nextRuntime = {
    ...cur.runtime,
    ...(patch.runtime && typeof patch.runtime === 'object' ? {
      ...(patch.runtime.enable_runtime_recall !== undefined ? { enable_runtime_recall: patch.runtime.enable_runtime_recall === true } : {}),
      ...(patch.runtime.enable_auto_push !== undefined ? { enable_auto_push: patch.runtime.enable_auto_push === true } : {}),
      ...(patch.runtime.enable_chat_gap_tracking !== undefined ? { enable_chat_gap_tracking: patch.runtime.enable_chat_gap_tracking === true } : {}),
      ...(patch.runtime.recall_timeout_ms !== undefined ? { recall_timeout_ms: Math.max(500, Math.min(8000, Math.trunc(Number(patch.runtime.recall_timeout_ms) || 1800))) } : {}),
      ...(patch.runtime.max_context_snippets !== undefined ? { max_context_snippets: Math.max(1, Math.min(6, Math.trunc(Number(patch.runtime.max_context_snippets) || 3))) } : {})
    } : {})
  };
  const nextPolicy = {
    ...cur.user_memory_policy,
    ...(patch.user_memory_policy && typeof patch.user_memory_policy === 'object' ? {
      ...(patch.user_memory_policy.max_facts !== undefined ? { max_facts: Math.max(10, Math.min(100, Math.trunc(Number(patch.user_memory_policy.max_facts) || 40))) } : {}),
      ...(patch.user_memory_policy.idle_hours !== undefined ? { idle_hours: Math.max(1, Math.min(168, Math.trunc(Number(patch.user_memory_policy.idle_hours) || 12))) } : {}),
      ...(patch.user_memory_policy.auto_extract_memory !== undefined ? { auto_extract_memory: patch.user_memory_policy.auto_extract_memory === true } : {}),
      pii_strict_guard: true
    } : {})
  };
  const next = { mcp: nextMcp, runtime: nextRuntime, user_memory_policy: nextPolicy, updated_at: new Date().toISOString() };
  // Bust OAuth token cache whenever MCP credentials change
  oauthTokenCache.clear();
  if (await ms.get(BRAIN_CONFIG_ID)) await ms.update(BRAIN_CONFIG_ID, next);
  else {
    try { await ms.insert({ module: M, kind: 'brain_config', id: BRAIN_CONFIG_ID, data: next }); }
    catch (e) { if (e.status === 409) await ms.update(BRAIN_CONFIG_ID, next); else throw e; }
  }
  return getPublicBrainConfig(ms);
}

// ── SSRF Guard for External MCP / OAuth2 URLs ────────────────────────────────
function assertPublicHttpUrl(rawUrl) {
  let u;
  try { u = new URL(String(rawUrl || '').trim()); } catch { throw new Error('URL kết nối không hợp lệ'); }
  if (!['https:', 'http:'].includes(u.protocol)) throw new Error('Chỉ hỗ trợ giao thức https:// hoặc http://');
  const h = u.hostname.toLowerCase();
  if (['localhost', '127.0.0.1', '::1', '0.0.0.0', '169.254.169.254'].includes(h) || /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(h)) {
    throw new Error('Không cho phép kết nối tới địa chỉ mạng nội bộ (SSRF guard)');
  }
  return u.toString();
}

// ── OAuth2 client_credentials Auto-Refresh + Streamable-HTTP MCP Client ──────
export async function resolveMcpAccessToken(mcpCfg, fetchImpl = globalThis.fetch) {
  if (mcpCfg.auth_mode === 'none') return null;
  if (mcpCfg.auth_mode === 'bearer' && mcpCfg.bearer_token) return mcpCfg.bearer_token;

  if (mcpCfg.token_url && mcpCfg.client_id && mcpCfg.client_secret) {
    const cacheKey = `${mcpCfg.token_url}::${mcpCfg.client_id}`;
    const cached = oauthTokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

    const tokenUrl = assertPublicHttpUrl(mcpCfg.token_url);
    const form = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: mcpCfg.client_id,
      client_secret: mcpCfg.client_secret,
      scope: mcpCfg.scope || 'read write'
    });
    const resp = await fetchImpl(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form.toString(),
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) {
      if (mcpCfg.bearer_token) return mcpCfg.bearer_token; // graceful fallback to static bearer if configured
      throw new Error(`OAuth2 token endpoint trả về HTTP ${resp.status}`);
    }
    const json = await resp.json();
    const token = json.access_token || json.token;
    if (!token) throw new Error('OAuth2 không trả về access_token');
    const ttlMs = (Number(json.expires_in) || 3600) * 1000;
    oauthTokenCache.set(cacheKey, { token, expiresAt: Date.now() + ttlMs });
    return token;
  }

  if (mcpCfg.bearer_token) return mcpCfg.bearer_token;
  return null;
}

function parseMcpResponseBody(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return null;
  // Support SSE `event: message\ndata: {...}` from Streamable-HTTP MCP servers
  if (txt.includes('data:')) {
    const dataLines = txt.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).filter(Boolean);
    for (let i = dataLines.length - 1; i >= 0; i--) {
      try { return JSON.parse(dataLines[i]); } catch {}
    }
  }
  return JSON.parse(txt);
}

export function extractMcpToolPayload(rpcResult) {
  const content = rpcResult?.result?.content;
  if (!Array.isArray(content)) return rpcResult?.result ?? null;
  const textParts = content.filter(c => c && c.type === 'text' && typeof c.text === 'string').map(c => c.text.trim()).filter(Boolean);
  if (!textParts.length) return null;
  const joined = textParts.join('\n').trim();
  try { return JSON.parse(joined); } catch {}
  // Many MCP servers (including gbrain) append a plain-text footer block after a JSON block
  for (const part of textParts) {
    if (part.startsWith('[') || part.startsWith('{')) {
      try { return JSON.parse(part); } catch {}
    }
  }
  // Fallback: extract leading JSON array/object if trailing notes were appended to the same text block
  if (joined.startsWith('[')) {
    const end = joined.lastIndexOf(']');
    if (end > 0) { try { return JSON.parse(joined.slice(0, end + 1)); } catch {} }
  }
  return { text: joined };
}

export async function callMcpRpc(mcpCfg, method, params = {}, { timeoutMs = 8000, fetchImpl = globalThis.fetch, sessionId = null } = {}) {
  if (!mcpCfg?.endpoint) throw new Error('Chưa cấu hình MCP gbrain endpoint URL');
  const endpoint = assertPublicHttpUrl(mcpCfg.endpoint);
  const token = await resolveMcpAccessToken(mcpCfg, fetchImpl);
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {})
  };
  const resp = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: crypto.randomInt(1, 999999), method, params }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const nextSession = resp.headers?.get?.('mcp-session-id') || sessionId;
  const rawText = await resp.text();
  if (!resp.ok) throw new Error(`MCP server trả về HTTP ${resp.status}: ${rawText.slice(0, 180)}`);
  const parsed = parseMcpResponseBody(rawText);
  if (parsed?.error) throw new Error(`MCP error: ${parsed.error.message || JSON.stringify(parsed.error)}`);
  return { parsed, sessionId: nextSession };
}

export async function callGbrainTool(mcpCfg, toolName, args = {}, opts = {}) {
  const { parsed } = await callMcpRpc(mcpCfg, 'tools/call', { name: toolName, arguments: args }, opts);
  return extractMcpToolPayload(parsed);
}

export async function testMcpConnection(ms, fetchImpl = globalThis.fetch) {
  const cfg = await getRawBrainConfig(ms);
  const t0 = Date.now();
  const initRes = await callMcpRpc(cfg.mcp, 'initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'taste-of-vietnam-brain', version: '1.0.0' }
  }, { timeoutMs: 8000, fetchImpl });

  const sid = initRes.sessionId;
  let toolsCount = 0;
  let sampleTools = [];
  try {
    const tl = await callMcpRpc(cfg.mcp, 'tools/list', {}, { timeoutMs: 7000, fetchImpl, sessionId: sid });
    const tools = tl.parsed?.result?.tools || [];
    toolsCount = tools.length;
    sampleTools = tools.slice(0, 12).map(t => t.name);
  } catch {}

  let identity = null;
  let health = null;
  try {
    identity = await callGbrainTool(cfg.mcp, 'get_brain_identity', {}, { timeoutMs: 6000, fetchImpl, sessionId: sid });
  } catch {}
  try {
    health = await callGbrainTool(cfg.mcp, 'get_brain_health', {}, { timeoutMs: 6000, fetchImpl, sessionId: sid });
  } catch {}

  return {
    connected: true,
    latency_ms: Date.now() - t0,
    server_info: initRes.parsed?.result?.serverInfo || null,
    auth_mode: cfg.mcp.auth_mode,
    write_source: cfg.mcp.write_source,
    federated_read: cfg.mcp.federated_read,
    tools_count: toolsCount,
    sample_tools: sampleTools,
    identity,
    health
  };
}

export async function scanGbrainHealth(ms, fetchImpl = globalThis.fetch) {
  const cfg = await getRawBrainConfig(ms);
  const connected = Boolean(cfg.mcp.enabled && cfg.mcp.endpoint);
  if (!connected) {
    return {
      mcp_connected: false,
      note: 'Chưa bật kết nối MCP gbrain — đang hiển thị kiểm tra trên Bộ não cục bộ của ứng dụng.',
      health: null,
      contradictions: [],
      orphans: [],
      wanted_pages: []
    };
  }
  const safeCall = async (tool, args = {}) => {
    try { return await callGbrainTool(cfg.mcp, tool, args, { timeoutMs: 7000, fetchImpl }); }
    catch { return null; }
  };
  const [health, contradictions, orphans, wanted] = await Promise.all([
    safeCall('get_brain_health', {}),
    safeCall('find_contradictions', { limit: 15 }),
    safeCall('find_orphans', { limit: 15 }),
    safeCall('wanted_pages', { limit: 15 })
  ]);
  return {
    mcp_connected: true,
    checked_at: new Date().toISOString(),
    health,
    contradictions: Array.isArray(contradictions) ? contradictions : (contradictions?.items || contradictions?.contradictions || (contradictions?.text ? [{ summary: contradictions.text.slice(0, 400) }] : [])),
    orphans: Array.isArray(orphans) ? orphans : (orphans?.items || orphans?.orphans || (orphans?.text ? [{ summary: orphans.text.slice(0, 400) }] : [])),
    wanted_pages: Array.isArray(wanted) ? wanted : (wanted?.items || wanted?.wanted || (wanted?.text ? [{ summary: wanted.text.slice(0, 400) }] : []))
  };
}

export async function pushDocToGbrain(ms, doc, fetchImpl = globalThis.fetch) {
  const cfg = await getRawBrainConfig(ms);
  if (!cfg.mcp.endpoint) throw new Error('Chưa cấu hình MCP gbrain endpoint URL');
  const slug = doc.slug || `taste-of-vietnam/${removeVietnameseTones(doc.title || doc.id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}`;
  const md = [
    `# ${doc.title}`,
    '',
    `- Scope: ${doc.scope || 'am_thuc_3_mien'}`,
    `- Kind: ${doc.kind || 'article'}`,
    `- Tags: ${(doc.tags || []).join(', ')}`,
    '',
    doc.content || ''
  ].join('\n');
  let res = null;
  try {
    res = await callGbrainTool(cfg.mcp, 'put_page', {
      slug,
      title: doc.title,
      content: md,
      source: cfg.mcp.write_source || 'tastevn-workspace'
    }, { timeoutMs: 8000, fetchImpl });
  } catch {
    res = await callGbrainTool(cfg.mcp, 'remember', {
      content: `${doc.title}: ${doc.content}`,
      tags: doc.tags || [doc.scope || 'tastevn']
    }, { timeoutMs: 8000, fetchImpl });
  }
  return { synced: true, slug, response: res };
}

// ── Local Brain Docs, Playbooks, Proposals & Chronicle ───────────────────────
export async function listBrainDocs(ms) {
  const saved = await ms.list(M, 'brain_doc');
  if (saved.length > 0) return saved.sort((a, b) => Number(b.salience || 5) - Number(a.salience || 5) || String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')));
  return DEFAULT_BRAIN_DOCS.map(d => ({ ...d, is_builtin_default: true }));
}

export async function ensureBrainDocsSeeded(ms) {
  const saved = await ms.list(M, 'brain_doc');
  if (saved.length > 0) return saved;
  for (const d of DEFAULT_BRAIN_DOCS) {
    try { await ms.insert({ module: M, kind: 'brain_doc', id: d.id, data: { ...d, hits_count: 0, created_at: new Date().toISOString() } }); }
    catch (e) { if (e.status !== 409) throw e; }
  }
  return ms.list(M, 'brain_doc');
}

export async function listBrainPlaybooks(ms) {
  const saved = await ms.list(M, 'brain_playbook');
  if (saved.length > 0) return saved.sort((a, b) => Number(b.priority || 5) - Number(a.priority || 5));
  return DEFAULT_PLAYBOOKS.map(p => ({ ...p, is_builtin_default: true }));
}

export async function ensurePlaybooksSeeded(ms) {
  const saved = await ms.list(M, 'brain_playbook');
  if (saved.length > 0) return saved;
  for (const p of DEFAULT_PLAYBOOKS) {
    try { await ms.insert({ module: M, kind: 'brain_playbook', id: p.id, data: { ...p, created_at: new Date().toISOString() } }); }
    catch (e) { if (e.status !== 409) throw e; }
  }
  return ms.list(M, 'brain_playbook');
}

export async function recordBrainEvent(ms, { eventType, title, scope = 'general', detail = '', actorId = null }) {
  try {
    const id = `BEV-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    return await ms.insert({
      module: M,
      kind: 'brain_event',
      id,
      data: {
        event_type: String(eventType || 'note'),
        title: String(title || '').slice(0, 140),
        scope: String(scope || 'general'),
        detail: String(detail || '').slice(0, 300),
        actor_id: actorId || null,
        local_date: localDate(),
        created_at: new Date().toISOString()
      }
    });
  } catch {
    return null;
  }
}

function unwrapGbrainText(val) {
  let s = String(val || '').trim();
  if (!s) return '';
  // Strip gbrain untrusted-content fence: [quoted conversation excerpt from ...]\n```text\n...\n```
  s = s.replace(/^\[quoted[^\]]*\]\s*/i, '');
  const fence = s.match(/^```[a-z0-9_-]*\s*([\s\S]*?)\s*```$/i);
  if (fence) s = fence[1].trim();
  return s.replace(/\s+/g, ' ').trim();
}

// ── Runtime Recall for Măm AI (Local Playbooks + Semantic Docs + Optional gbrain) ──
export async function recallBrainForQuery(ms, query, { fetchImpl = globalThis.fetch } = {}) {
  const rawQuery = String(query || '').trim();
  if (!rawQuery) return { playbooks: [], docs: [], gbrain_hits: [], prompt_block: '' };
  const qNorm = removeVietnameseTones(rawQuery).toLowerCase();
  const qTokens = [...new Set(qNorm.split(/[^a-z0-9]+/).filter(t => t.length >= 2))];

  const [cfg, docs, playbooks] = await Promise.all([
    getRawBrainConfig(ms),
    listBrainDocs(ms),
    listBrainPlaybooks(ms)
  ]);

  const maxSnippets = Number(cfg.runtime.max_context_snippets) || 3;

  // 1. Match active Procedural Playbooks
  const matchedPlaybooks = playbooks
    .filter(p => p.active !== false)
    .map(p => {
      const kws = Array.isArray(p.trigger_keywords) ? p.trigger_keywords : [];
      const hitCount = kws.filter(k => qNorm.includes(removeVietnameseTones(String(k)).toLowerCase())).length;
      return { p, score: hitCount * 10 + Number(p.priority || 5) };
    })
    .filter(x => x.score >= 10)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(x => ({ id: x.p.id, name: x.p.name, audience: x.p.audience, instruction: x.p.instruction }));

  // 2. Match active Local Semantic Knowledge Docs
  const matchedDocs = docs
    .filter(d => d.active !== false)
    .map(d => {
      const hay = removeVietnameseTones(`${d.title || ''} ${d.content || ''} ${(d.tags || []).join(' ')}`).toLowerCase();
      let hits = 0;
      for (const tok of qTokens) if (hay.includes(tok)) hits += 1;
      return { d, score: hits * 4 + Number(d.salience || 5) * 0.25 };
    })
    .filter(x => x.score >= 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSnippets)
    .map(x => ({ id: x.d.id, title: x.d.title, scope: x.d.scope, excerpt: String(x.d.content || '').slice(0, 260) }));

  // 3. Optional live recall from MCP gbrain (strict timeout, never blocks Măm AI)
  let gbrainHits = [];
  if (cfg.mcp.enabled && cfg.mcp.endpoint && cfg.runtime.enable_runtime_recall) {
    try {
      const raw = await callGbrainTool(cfg.mcp, 'search', { query: rawQuery.slice(0, 120), limit: 3 }, {
        timeoutMs: Number(cfg.runtime.recall_timeout_ms) || 1800,
        fetchImpl
      });
      let parsedRaw = raw;
      if (raw && !Array.isArray(raw) && typeof raw.text === 'string' && raw.text.trim().startsWith('[')) {
        try { parsedRaw = JSON.parse(raw.text); } catch {}
      }
      const list = Array.isArray(parsedRaw) ? parsedRaw : (parsedRaw?.results || parsedRaw?.items || parsedRaw?.hits || []);
      gbrainHits = list.slice(0, 3).map((h, i) => {
        const cleanTitle = unwrapGbrainText(h.title) || h.slug || 'Tri thức gbrain';
        const cleanExcerpt = unwrapGbrainText(h.chunk_text || h.snippet || h.excerpt || h.content || h.summary || '');
        return {
          slug: h.slug || h.id || `gbrain-${i}`,
          title: cleanTitle.slice(0, 120),
          excerpt: cleanExcerpt.slice(0, 260)
        };
      }).filter(h => h.excerpt);
      if (!gbrainHits.length && raw?.text && raw.text.length > 20) {
        gbrainHits = [{ slug: 'gbrain-recall', title: 'Tri thức từ gbrain', excerpt: unwrapGbrainText(raw.text).slice(0, 240) }];
      }
    } catch {
      gbrainHits = [];
    }
  }

  const lines = [];
  if (matchedPlaybooks.length) {
    lines.push('QUY TẮC ĐÀO TẠO (Playbook):');
    for (const pb of matchedPlaybooks) lines.push(`- ${pb.name}: ${pb.instruction}`);
  }
  if (matchedDocs.length || gbrainHits.length) {
    lines.push('TRI THỨC BỘ NÃO (chỉ dùng để tư vấn/giải thích, KHÔNG bịa tên quán/giá):');
    for (const d of matchedDocs) lines.push(`- [${d.title}]: ${d.excerpt}`);
    for (const g of gbrainHits) lines.push(`- [gbrain · ${g.title}]: ${g.excerpt}`);
  }

  return {
    playbooks: matchedPlaybooks,
    docs: matchedDocs,
    gbrain_hits: gbrainHits,
    prompt_block: lines.join('\n').slice(0, 1200)
  };
}

// ── Knowledge Growth Analytics & Anonymized User Memory Insights ─────────────
export async function buildBrainOverview(repo, ms) {
  const [pubCfg, docs, playbooks, proposals, events, mems, convs] = await Promise.all([
    getPublicBrainConfig(ms),
    listBrainDocs(ms),
    listBrainPlaybooks(ms),
    ms.list(M, 'brain_proposal'),
    ms.list(M, 'brain_event'),
    ms.list('M3', 'memory'),
    ms.list('M3', 'conversation')
  ]);

  // 14-day knowledge growth time-series
  const today = localDate();
  const growth14d = [];
  for (let i = 13; i >= 0; i--) {
    const day = addDays(today, -i);
    const dayEvents = events.filter(e => (e.local_date || '') === day);
    growth14d.push({
      date: day,
      added: dayEvents.filter(e => ['doc_created', 'proposal_approved', 'playbook_created', 'playground_fix'].includes(e.event_type)).length,
      synced: dayEvents.filter(e => e.event_type === 'gbrain_sync').length,
      recalls: dayEvents.filter(e => e.event_type === 'recall_hit').length,
      gaps: dayEvents.filter(e => e.event_type === 'knowledge_gap').length
    });
  }

  // Anonymized User Memory Insights (strictly zero PII — aggregate counts of trait keys only!)
  const traitCounts = new Map();
  let totalUserFacts = 0;
  for (const m of mems) {
    const facts = Array.isArray(m.facts) ? m.facts : [];
    totalUserFacts += facts.length;
    for (const f of facts) {
      if (!f || !f.k || f.k === 'name' || f.k === 'address') continue; // never expose names
      const label = f.t || f.k;
      traitCounts.set(label, (traitCounts.get(label) || 0) + 1);
    }
  }
  const topTraits = [...traitCounts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // Real Unanswered / Low-Confidence Knowledge Gaps from brain_event
  const gapEvents = events
    .filter(e => e.event_type === 'knowledge_gap')
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 15)
    .map(e => ({ id: e.id, query: e.title, detail: e.detail, created_at: e.created_at }));

  const chronicle = [...events]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 30);

  const syncedDocsCount = docs.filter(d => !!d.gbrain_synced_at).length;
  const totalRecalls = events.filter(e => e.event_type === 'recall_hit').length;

  return {
    config: pubCfg,
    scopes: BRAIN_SCOPES,
    summary: {
      total_docs: docs.length,
      active_docs: docs.filter(d => d.active !== false).length,
      synced_gbrain_docs: syncedDocsCount,
      total_playbooks: playbooks.length,
      active_playbooks: playbooks.filter(p => p.active !== false).length,
      pending_proposals: proposals.filter(p => p.status === 'pending_review').length,
      user_memories_count: mems.length,
      total_user_facts: totalUserFacts,
      conversations_count: convs.length,
      total_recalls: totalRecalls,
      knowledge_gaps_count: gapEvents.length
    },
    docs,
    playbooks,
    proposals: [...proposals].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, 40),
    growth_14d: growth14d,
    knowledge_gaps: gapEvents,
    user_memory_insights: {
      users_with_memory: mems.length,
      total_facts: totalUserFacts,
      avg_facts_per_user: mems.length ? Number((totalUserFacts / mems.length).toFixed(1)) : 0,
      top_traits: topTraits
    },
    chronicle
  };
}
