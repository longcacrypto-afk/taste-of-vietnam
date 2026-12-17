import React, { useCallback, useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost } from '../../../lib/api';
import { useAppUi } from '../../../lib/i18n';

interface ProviderPreset {
  id: string;
  label: string;
  badge: string;
  api_format: 'openai' | 'anthropic';
  base_url: string;
  key_optional?: boolean;
  models: string[];
  default_model: string;
  default_vision_model: string;
  hint: string;
}

interface SavedProvider {
  id: string;
  name: string;
  provider_type: string;
  api_format: 'openai' | 'anthropic';
  base_url: string;
  model: string;
  vision_model?: string;
  has_api_key: boolean;
  api_key_masked?: string;
  timeout_ms?: number;
  max_tokens?: number;
  reasoning_effort?: string | null;
  note?: string;
  enabled: boolean;
  is_active: boolean;
  last_test_ok?: boolean | null;
  last_test_at?: string | null;
  last_latency_ms?: number | null;
  last_error_code?: string | null;
}

const PRESET_ICON: Record<string, string> = {
  chatgpt_subscription: '⚡',
  openai: '🟢',
  gemini: '💎',
  anthropic: '🟠',
  cometapi: '☄️',
  openrouter: '🔀',
  deepseek: '🐋',
  groq: '🚀',
  ollama: '🦙',
  custom: '🧩',
};

export function AdminLlmProvidersPanel({ onMutated }: { onMutated?: () => void }) {
  const { toast } = useAppUi();
  const [busy, setBusy] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [presets, setPresets] = useState<ProviderPreset[]>([]);
  const [items, setItems] = useState<SavedProvider[]>([]);
  const [liveHealth, setLiveHealth] = useState<any>(null);
  const [liveTestMsg, setLiveTestMsg] = useState<any>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Add / Edit form state
  const [editId, setEditId] = useState<string | null>(null);
  const [providerType, setProviderType] = useState<string>('gemini');
  const [name, setName] = useState('Google Gemini');
  const [apiFormat, setApiFormat] = useState<'openai' | 'anthropic'>('openai');
  const [baseUrl, setBaseUrl] = useState('https://generativelanguage.googleapis.com/v1beta/openai');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-2.5-flash');
  const [visionModel, setVisionModel] = useState('gemini-2.5-flash');
  const [timeoutMs, setTimeoutMs] = useState('12000');
  const [maxTokens, setMaxTokens] = useState('1024');
  const [reasoningEffort, setReasoningEffort] = useState('');
  const [note, setNote] = useState('');
  const [activateOnSave, setActivateOnSave] = useState(true);

  const loadProviders = useCallback(async () => {
    try {
      const res = await apiGet<{
        presets?: ProviderPreset[];
        live_health?: any;
        items?: SavedProvider[];
      }>('/admin/llm-providers');
      setPresets(res.presets || []);
      setLiveHealth(res.live_health || null);
      setItems(res.items || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  const activePreset = presets.find((p) => p.id === providerType) || null;

  const applyPreset = (p: ProviderPreset) => {
    setEditId(null);
    setProviderType(p.id);
    setName(p.label);
    setApiFormat(p.api_format);
    setBaseUrl(p.base_url);
    setModel(p.default_model || '');
    setVisionModel(p.default_vision_model || '');
    setApiKey('');
    setNote('');
    setActivateOnSave(true);
  };

  const startEdit = (item: SavedProvider) => {
    setEditId(item.id);
    setProviderType(item.provider_type || 'custom');
    setName(item.name || '');
    setApiFormat(item.api_format === 'anthropic' ? 'anthropic' : 'openai');
    setBaseUrl(item.base_url || '');
    setModel(item.model || '');
    setVisionModel(item.vision_model || '');
    setApiKey('');
    setTimeoutMs(String(item.timeout_ms || 12000));
    setMaxTokens(String(item.max_tokens || 1024));
    setReasoningEffort(item.reasoning_effort || '');
    setNote(item.note || '');
    setActivateOnSave(Boolean(item.is_active));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!baseUrl.trim() || !model.trim()) {
      const msg = 'Cần nhập Base URL và tên Model AI';
      setFormError(msg);
      toast(msg, 'danger');
      return;
    }
    if (!editId && !apiKey.trim() && !activePreset?.key_optional) {
      const msg = `Nhà cung cấp "${activePreset?.label || providerType}" cần nhập API Key / Token trước khi lưu.`;
      setFormError(msg);
      toast(msg, 'danger');
      return;
    }
    setBusy(true);
    try {
      if (editId) {
        await apiPatch(`/admin/llm-providers/${encodeURIComponent(editId)}`, {
          name: name.trim(),
          provider_type: providerType,
          api_format: apiFormat,
          base_url: baseUrl.trim(),
          model: model.trim(),
          vision_model: visionModel.trim(),
          ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
          timeout_ms: Number(timeoutMs) || 12000,
          max_tokens: Number(maxTokens) || 1024,
          reasoning_effort: reasoningEffort || null,
          note: note.trim(),
        });
        toast(`Đã cập nhật nhà cung cấp "${name.trim()}"`, 'herb');
        setEditId(null);
      } else {
        await apiPost('/admin/llm-providers', {
          name: name.trim() || activePreset?.label || 'AI Provider',
          provider_type: providerType,
          api_format: apiFormat,
          base_url: baseUrl.trim(),
          model: model.trim(),
          vision_model: visionModel.trim(),
          api_key: apiKey.trim(),
          timeout_ms: Number(timeoutMs) || 12000,
          max_tokens: Number(maxTokens) || 1024,
          reasoning_effort: reasoningEffort || null,
          note: note.trim(),
          activate: activateOnSave,
        });
        toast(
          activateOnSave
            ? `Đã thêm & kích hoạt "${name.trim()}" (${model.trim()}) chạy ngay!`
            : `Đã lưu cấu hình "${name.trim()}"`,
          'herb'
        );
      }
      setApiKey('');
      setFormError(null);
      await loadProviders();
      onMutated?.();
    } catch (err) {
      const msg = (err as Error).message || 'Không lưu được cấu hình AI Provider';
      setFormError(msg);
      toast(msg, 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Live Active Runtime Status */}
      <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
              AI RUNTIME ĐANG HOẠT ĐỘNG · MĂM AI, MĂM VISION & AGENT COPILOT
            </div>
            <h2 className="font-editorial font-semibold text-[22px] mt-0.5 flex flex-wrap items-center gap-2">
              <span>
                {liveHealth?.configured
                  ? `${liveHealth.provider_name || liveHealth.provider} · ${liveHealth.model}`
                  : 'Đang chạy bộ xử lý cục bộ (Chưa kích hoạt LLM ngoài)'}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  liveHealth?.configured
                    ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                    : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                }`}
              >
                {liveHealth?.source === 'admin_db' ? 'Cấu hình Admin DB' : 'Biến môi trường'}
              </span>
            </h2>
            <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-1">
              Giao thức: <strong>{liveHealth?.api_format || 'openai'}</strong> · Vision:{' '}
              <strong>{liveHealth?.vision_model || liveHealth?.model || '—'}</strong> · Endpoint:{' '}
              <span className="font-mono text-[11.5px]">{liveHealth?.base_url || '—'}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await apiPost<any>('/admin/system/test-llm', {});
                  setLiveTestMsg(res);
                  toast(
                    res.ok
                      ? `Kết nối LLM Live OK (${res.latency_ms}ms)`
                      : res.message || `Lỗi kết nối (${res.error_code})`,
                    res.ok ? 'herb' : 'espresso'
                  );
                  await loadProviders();
                } catch (err) {
                  toast((err as Error).message || 'Không kiểm thử được LLM', 'danger');
                } finally {
                  setBusy(false);
                }
              }}
              className="px-4 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
            >
              🔌 Kiểm thử Live
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await apiPost('/admin/system/llm-reset', { reason: 'Admin mở khóa Circuit Breaker LLM' });
                  toast('Đã mở khóa Circuit Breaker & reset bộ đếm', 'herb');
                  await loadProviders();
                } finally {
                  setBusy(false);
                }
              }}
              className="px-3.5 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
            >
              ↻ Reset Breaker
            </button>
            {liveHealth?.source === 'admin_db' && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await apiPost('/admin/llm-providers/use-env', { reason: 'Chuyển về biến môi trường server' });
                    toast('Đã chuyển về cấu hình biến môi trường server', 'espresso');
                    await loadProviders();
                    onMutated?.();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
              >
                ↩ Dùng biến môi trường
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12px]">
          <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
            <div className="text-[11px] text-[var(--tov-text-muted)]">Lượt gọi / Thành công</div>
            <div className="font-editorial font-semibold text-[19px]">
              {liveHealth?.calls ?? 0} / <span className="text-[var(--tov-herb)]">{liveHealth?.ok_calls ?? 0}</span>
            </div>
          </div>
          <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
            <div className="text-[11px] text-[var(--tov-text-muted)]">Lỗi / Tạm ngắt</div>
            <div className="font-editorial font-semibold text-[19px] text-[var(--tov-danger)]">
              {liveHealth?.failed_calls ?? 0}
            </div>
          </div>
          <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
            <div className="text-[11px] text-[var(--tov-text-muted)]">Độ trễ gần nhất</div>
            <div className="font-editorial font-semibold text-[19px]">
              {liveHealth?.last_latency_ms != null ? `${liveHealth.last_latency_ms}ms` : '—'}
            </div>
          </div>
          <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
            <div className="text-[11px] text-[var(--tov-text-muted)]">Tổng Token phiên</div>
            <div className="font-editorial font-semibold text-[19px]">
              {(liveHealth?.tokens_used?.total ?? 0).toLocaleString('vi-VN')}
            </div>
          </div>
        </div>

        {liveTestMsg && (
          <div
            className={`p-3 rounded-[14px] text-[12px] ${
              liveTestMsg.ok
                ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
            }`}
          >
            <strong>
              {liveTestMsg.ok
                ? `✓ ${liveTestMsg.provider} · ${liveTestMsg.model} (${liveTestMsg.latency_ms}ms)`
                : `ℹ ${liveTestMsg.error_code}`}
            </strong>
            {liveTestMsg.reply_preview
              ? ` — Phản hồi: "${liveTestMsg.reply_preview}"`
              : liveTestMsg.message
                ? ` — ${liveTestMsg.message}`
                : ''}
          </div>
        )}
      </div>

      {/* 2. Quick Provider Presets + Add / Edit Form */}
      <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-editorial font-semibold text-[21px]">
              {editId ? `✏️ Đang sửa cấu hình: ${name}` : '+ Thêm Nhà cung cấp AI & Model mới'}
            </h3>
            <p className="text-[12.5px] text-[var(--tov-text-muted)]">
              Chọn nhanh mẫu ChatGPT Subscription, OpenAI API, Google Gemini, Claude, OpenRouter, Ollama hoặc tự nhập mọi nhà cung cấp khác. Khóa API được mã hóa AES-256-GCM trong CSDL.
            </p>
          </div>
          {editId && (
            <button
              type="button"
              onClick={() => {
                setEditId(null);
                setApiKey('');
              }}
              className="px-3.5 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
            >
              Hủy sửa
            </button>
          )}
        </div>

        {/* 10 Clickable Provider Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2">
          {presets.map((p) => {
            const active = providerType === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                className={`p-3 rounded-[14px] border text-left cursor-pointer transition-all space-y-1 ${
                  active
                    ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)]'
                    : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[15px]">{PRESET_ICON[p.id] || '🤖'}</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-bg-surface)] text-[9.5px] font-bold text-[var(--tov-text-muted)]">
                    {p.badge}
                  </span>
                </div>
                <div className="font-semibold text-[12px] leading-snug text-[var(--tov-text-primary)]">{p.label}</div>
              </button>
            );
          })}
        </div>

        {activePreset?.hint && (
          <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-secondary)]">
            💡 <strong>{activePreset.label}:</strong> {activePreset.hint}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-3">
          {formError && (
            <div className="p-3 rounded-[14px] bg-[var(--tov-danger-soft)] border border-[var(--tov-danger)]/30 text-[var(--tov-danger)] text-[12.5px] font-medium">
              ⚠️ {formError}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-[13px]">
            <label className="md:col-span-4 space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Tên gợi nhớ cấu hình *</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="vd: ChatGPT Plus Bridge / Gemini Chính"
                className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
              />
            </label>
            <label className="md:col-span-3 space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Định dạng giao thức API</span>
              <select
                value={apiFormat}
                onChange={(e) => setApiFormat(e.target.value as 'openai' | 'anthropic')}
                className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
              >
                <option value="openai">OpenAI Compatible (/chat/completions)</option>
                <option value="anthropic">Anthropic Messages (/messages)</option>
              </select>
            </label>
            <label className="md:col-span-5 space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Base URL Endpoint *</span>
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.openai.com/v1 hoặc http://127.0.0.1:8317/v1"
                className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] font-mono text-[12px]"
              />
            </label>

            <label className="md:col-span-6 space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">
                API Key / Subscription Token {editId ? '(Để trống nếu giữ nguyên khóa cũ)' : activePreset?.key_optional ? '(Tùy chọn)' : '*'}
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={editId ? '•••••••• (nhập mới để thay đổi)' : 'sk-... / AIza... / Bearer token'}
                className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] font-mono text-[12px]"
              />
            </label>

            <label className="md:col-span-3 space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Model Chat / Text *</span>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="gpt-5-mini / gemini-2.5-flash..."
                className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] font-mono text-[12px]"
              />
            </label>
            <label className="md:col-span-3 space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Model Vision (đọc ảnh Măm AI)</span>
              <input
                value={visionModel}
                onChange={(e) => setVisionModel(e.target.value)}
                placeholder="gpt-4o / gemini-2.5-flash..."
                className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] font-mono text-[12px]"
              />
            </label>
          </div>

          {activePreset && activePreset.models.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
              <span className="text-[var(--tov-text-muted)] font-semibold">Chọn nhanh model:</span>
              {activePreset.models.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModel(m)}
                  className={`px-2.5 py-0.5 rounded-full border font-mono text-[11px] cursor-pointer ${
                    model === m
                      ? 'bg-[var(--tov-espresso)] text-white border-[var(--tov-espresso)]'
                      : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12.5px]">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Timeout (ms)</span>
              <input
                type="number"
                min={1000}
                max={60000}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(e.target.value)}
                className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Max Tokens</span>
              <input
                type="number"
                min={64}
                max={8192}
                value={maxTokens}
                onChange={(e) => setMaxTokens(e.target.value)}
                className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Reasoning Effort</span>
              <select
                value={reasoningEffort}
                onChange={(e) => setReasoningEffort(e.target.value)}
                className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
              >
                <option value="">Mặc định</option>
                <option value="none">none</option>
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Ghi chú nội bộ</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Gói Plus tháng 12..."
                className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {!editId ? (
              <label className="inline-flex items-center gap-2 text-[12.5px] font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={activateOnSave}
                  onChange={(e) => setActivateOnSave(e.target.checked)}
                />
                <span>Kích hoạt chạy ngay cho Măm AI, Măm Vision & Agent Copilot sau khi lưu</span>
              </label>
            ) : (
              <span className="text-[12px] text-[var(--tov-text-muted)]">
                Đang chỉnh sửa cấu hình <strong className="font-mono">{editId}</strong>
              </span>
            )}
            <button
              type="submit"
              disabled={busy}
              className="px-6 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {editId ? '💾 Lưu cập nhật' : '+ Lưu nhà cung cấp AI'}
            </button>
          </div>
        </form>
      </div>

      {/* 3. Saved Provider Profiles List */}
      <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-editorial font-semibold text-[21px]">Danh sách Nhà cung cấp AI đã lưu ({items.length})</h3>
          <span className="text-[11.5px] text-[var(--tov-text-muted)]">
            🔒 API Key được mã hóa AES-256-GCM · không xuất trong Backup JSON / Audit Log
          </span>
        </div>

        {items.length === 0 ? (
          <p className="text-[13px] text-[var(--tov-text-muted)]">
            Chưa có cấu hình nhà cung cấp AI nào trong CSDL. Chọn 1 mẫu ở phía trên (ChatGPT Subscription, OpenAI, Gemini, Claude, OpenRouter, Ollama...) để thêm ngay.
          </p>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className={`p-4 rounded-[18px] border flex flex-wrap items-center justify-between gap-3 text-[12.5px] ${
                  item.is_active
                    ? 'bg-[var(--tov-herb-soft)]/50 border-[var(--tov-herb)]/40'
                    : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)]'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px]">{PRESET_ICON[item.provider_type] || '🤖'}</span>
                    <strong className="text-[14px]">{item.name}</strong>
                    {item.is_active && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-herb)] text-white text-[10px] font-bold">
                        ● ĐANG CHẠY LIVE
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[10.5px] font-mono">
                      {item.model}
                    </span>
                    {item.vision_model && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">
                        Vision: {item.vision_model}
                      </span>
                    )}
                    {item.last_test_ok === true && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-bold">
                        ✓ {item.last_latency_ms ?? 0}ms
                      </span>
                    )}
                    {item.last_test_ok === false && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[10.5px] font-bold">
                        ✗ {item.last_error_code || 'Lỗi'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-[var(--tov-text-muted)] break-all">
                    <span className="font-mono">{item.base_url}</span> · Giao thức: <strong>{item.api_format}</strong> · Khóa:{' '}
                    <span className="font-mono">{item.has_api_key ? item.api_key_masked || 'Đã mã hóa' : 'Không cần khóa'}</span>
                    {item.note ? ` · ${item.note}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {!item.is_active && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await apiPost(`/admin/llm-providers/${encodeURIComponent(item.id)}/activate`, {});
                          toast(`Đã chuyển sang "${item.name}" (${item.model})!`, 'herb');
                          await loadProviders();
                          onMutated?.();
                        } catch (err) {
                          toast((err as Error).message || 'Không kích hoạt được', 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      ✓ Kích hoạt
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy || testingId === item.id}
                    onClick={async () => {
                      setTestingId(item.id);
                      try {
                        const res = await apiPost<any>(`/admin/llm-providers/${encodeURIComponent(item.id)}/test`, {});
                        toast(
                          res.ok
                            ? `✓ "${item.name}" phản hồi OK (${res.latency_ms}ms)`
                            : `✗ "${item.name}" lỗi: ${res.error_code}${res.error_detail ? ` — ${res.error_detail}` : ''}`,
                          res.ok ? 'herb' : 'danger'
                        );
                        await loadProviders();
                      } catch (err) {
                        toast((err as Error).message || 'Lỗi kiểm thử', 'danger');
                      } finally {
                        setTestingId(null);
                      }
                    }}
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {testingId === item.id ? 'Đang thử...' : '🔌 Test'}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(item)}
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (!window.confirm(`Xóa cấu hình AI "${item.name}"?`)) return;
                      setBusy(true);
                      try {
                        await apiDelete(`/admin/llm-providers/${encodeURIComponent(item.id)}`);
                        toast(`Đã xóa "${item.name}"`, 'espresso');
                        await loadProviders();
                        onMutated?.();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
