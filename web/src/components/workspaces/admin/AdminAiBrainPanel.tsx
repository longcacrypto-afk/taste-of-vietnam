import React, { useCallback, useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../../../lib/api';
import { useAppUi } from '../../../lib/i18n';

type BrainTab = 'connector' | 'trainer' | 'governance' | 'health' | 'growth';

export function AdminAiBrainPanel({ onMutated }: { onMutated?: () => void }) {
  const { toast } = useAppUi();
  const [tab, setTab] = useState<BrainTab>('connector');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<any>(null);

  // Config state
  const [mcpForm, setMcpForm] = useState<any>(null);
  const [runtimeForm, setRuntimeForm] = useState<any>(null);
  const [policyForm, setPolicyForm] = useState<any>(null);
  const [cfgReason, setCfgReason] = useState('');
  const [testResult, setTestResult] = useState<any>(null);
  const [healthScan, setHealthScan] = useState<any>(null);

  // New Doc form
  const [docTitle, setDocTitle] = useState('');
  const [docScope, setDocScope] = useState('am_thuc_3_mien');
  const [docKind, setDocKind] = useState<'article' | 'qa' | 'tip'>('article');
  const [docContent, setDocContent] = useState('');
  const [docTags, setDocTags] = useState('');
  const [docSalience, setDocSalience] = useState('8');
  const [docPush, setDocPush] = useState(false);

  // New Playbook form
  const [pbName, setPbName] = useState('');
  const [pbAudience, setPbAudience] = useState('xu_ly_tinh_huong');
  const [pbKeywords, setPbKeywords] = useState('');
  const [pbInstruction, setPbInstruction] = useState('');
  const [pbPriority, setPbPriority] = useState('8');

  // Live Playground state
  const [pgQuery, setPgQuery] = useState('Bé 2 tuổi biếng ăn, nhà có thịt heo với trứng gà nấu món gì mềm nhanh?');
  const [pgResult, setPgResult] = useState<any>(null);
  const [pgFixText, setPgFixText] = useState('');
  const [pgBusy, setPgBusy] = useState(false);

  // Privacy Clear User Memory
  const [clearUid, setClearUid] = useState('');
  const [clearReason, setClearReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<any>('/admin/brain/overview');
      setData(res);
      const m = res.config?.mcp || {};
      setMcpForm({
        enabled: !!m.enabled,
        endpoint: m.endpoint || '',
        auth_mode: m.auth_mode || 'oauth2_client_credentials',
        token_url: m.token_url || '',
        client_id: m.client_id || '',
        client_secret: '',
        client_secret_masked: m.client_secret_masked || '',
        bearer_token: '',
        bearer_token_masked: m.bearer_token_masked || '',
        scope: m.scope || 'read write',
        write_source: m.write_source || 'tastevn-workspace',
        federated_read: Array.isArray(m.federated_read) ? m.federated_read.join(', ') : 'tastevn-workspace, default',
      });
      setRuntimeForm({ ...(res.config?.runtime || {}) });
      setPolicyForm({ ...(res.config?.user_memory_policy || {}) });
    } catch (e) {
      toast((e as Error).message || 'Không tải được dữ liệu AI Brain', 'danger');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const saveConfig = async (customReason?: string) => {
    if (!mcpForm) return;
    setBusy(true);
    try {
      await apiPut('/admin/brain/config', {
        mcp: {
          enabled: mcpForm.enabled,
          endpoint: mcpForm.endpoint,
          auth_mode: mcpForm.auth_mode,
          token_url: mcpForm.token_url,
          client_id: mcpForm.client_id,
          ...(mcpForm.client_secret.trim() ? { client_secret: mcpForm.client_secret.trim() } : {}),
          ...(mcpForm.bearer_token.trim() ? { bearer_token: mcpForm.bearer_token.trim() } : {}),
          scope: mcpForm.scope,
          write_source: mcpForm.write_source,
          federated_read: mcpForm.federated_read,
        },
        runtime: runtimeForm,
        user_memory_policy: policyForm,
        reason: (customReason || cfgReason).trim() || 'Cập nhật cấu hình AI Brain & MCP gbrain',
      });
      setCfgReason('');
      toast('Đã lưu cấu hình AI Brain & MCP gbrain (có Audit, che khóa bí mật)!', 'herb');
      await load();
      onMutated?.();
    } catch (e) {
      toast((e as Error).message || 'Lưu cấu hình thất bại', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const runMcpTest = async () => {
    setBusy(true);
    setTestResult(null);
    try {
      const r = await apiPost<any>('/admin/brain/mcp/test', {});
      setTestResult(r);
      toast(`Kết nối MCP gbrain thành công (${r.latency_ms}ms · ${r.tools_count} tools)!`, 'herb');
    } catch (e) {
      setTestResult({ connected: false, error: (e as Error).message });
      toast((e as Error).message || 'Kết nối MCP gbrain thất bại', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const runHealthScan = async () => {
    setBusy(true);
    try {
      const r = await apiPost<any>('/admin/brain/mcp/health', {});
      setHealthScan(r);
      toast(r.mcp_connected ? 'Đã quét xong Sức khỏe Bộ não gbrain!' : 'Đã kiểm tra Bộ não cục bộ (chưa bật MCP)', 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không quét được sức khỏe não', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const syncPushToGbrain = async () => {
    setBusy(true);
    try {
      const r = await apiPost<any>('/admin/brain/mcp/sync-push', { reason: 'Đồng bộ tri thức đã duyệt lên MCP gbrain' });
      toast(`Đã đồng bộ ${r.pushed_count} tài liệu lên gbrain${r.failed_count ? ` (${r.failed_count} lỗi)` : ''}!`, r.failed_count ? 'espresso' : 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Đồng bộ lên gbrain thất bại', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const createDoc = async () => {
    if (docTitle.trim().length < 3 || docContent.trim().length < 10) {
      toast('Nhập tiêu đề (≥3 ký tự) và nội dung kiến thức (≥10 ký tự)', 'danger');
      return;
    }
    setBusy(true);
    try {
      const r = await apiPost<any>('/admin/brain/docs', {
        title: docTitle.trim(),
        scope: docScope,
        kind: docKind,
        content: docContent.trim(),
        tags: docTags,
        salience: Number(docSalience) || 8,
        push_to_gbrain: docPush,
        reason: `Đào tạo tài liệu tri thức mới: ${docTitle.trim()}`,
      });
      setDocTitle('');
      setDocContent('');
      setDocTags('');
      toast(r.sync_warning ? `Đã lưu cục bộ (chưa đẩy được gbrain: ${r.sync_warning})` : 'Đã lưu tài liệu tri thức vào AI Brain!', 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Không tạo được tài liệu tri thức', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const createPlaybook = async () => {
    if (pbName.trim().length < 3 || pbInstruction.trim().length < 10 || !pbKeywords.trim()) {
      toast('Nhập đủ tên Playbook, từ khóa kích hoạt và quy tắc hướng dẫn AI', 'danger');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/admin/brain/playbooks', {
        name: pbName.trim(),
        audience: pbAudience,
        trigger_keywords: pbKeywords,
        instruction: pbInstruction.trim(),
        priority: Number(pbPriority) || 8,
        reason: `Tạo Playbook đào tạo AI: ${pbName.trim()}`,
      });
      setPbName('');
      setPbKeywords('');
      setPbInstruction('');
      toast('Đã tạo Playbook đào tạo Măm AI!', 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Không tạo được Playbook', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const runPlayground = async () => {
    if (pgQuery.trim().length < 2) return;
    setPgBusy(true);
    try {
      const r = await apiPost<any>('/admin/brain/playground/test', { query: pgQuery.trim(), use_llm: true });
      setPgResult(r);
    } catch (e) {
      toast((e as Error).message || 'Chạy thử Playground thất bại', 'danger');
    } finally {
      setPgBusy(false);
    }
  };

  const submitPlaygroundFeedback = async (verdict: 'keep' | 'fix') => {
    if (!pgResult) return;
    if (verdict === 'fix' && pgFixText.trim().length < 8) {
      toast('Nhập hướng dẫn trả lời chuẩn (≥8 ký tự) để dạy AI', 'danger');
      return;
    }
    setPgBusy(true);
    try {
      await apiPost('/admin/brain/playground/feedback', {
        verdict,
        query: pgResult.query,
        ideal_answer: pgFixText.trim(),
        scope: 'xu_ly_tinh_huong',
      });
      setPgFixText('');
      toast(verdict === 'keep' ? '👍 Đã ghi nhận câu trả lời đạt chuẩn!' : '🎓 Đã tạo bài học mới đưa vào Hàng đợi Duyệt Trí nhớ!', 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Gửi đánh giá thất bại', 'danger');
    } finally {
      setPgBusy(false);
    }
  };

  const decideProposal = async (id: string, decision: 'approve' | 'reject') => {
    setBusy(true);
    try {
      await apiPost(`/admin/brain/proposals/${encodeURIComponent(id)}/decide`, {
        decision,
        push_to_gbrain: Boolean(mcpForm?.enabled),
        reason: decision === 'approve' ? 'Duyệt nạp bài học vào AI Brain' : 'Loại bỏ đề xuất chưa phù hợp',
      });
      toast(decision === 'approve' ? 'Đã duyệt & nạp vào AI Brain!' : 'Đã loại bỏ đề xuất', 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Xử lý đề xuất thất bại', 'danger');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !data || !mcpForm) {
    return <div className="p-8 text-center text-[14px] text-[var(--tov-text-muted)]">Đang tải AI Brain & Bộ nhớ...</div>;
  }

  const sum = data.summary || {};
  const scopes: Array<{ id: string; label: string }> = data.scopes || [];
  const maxGrowth = Math.max(1, ...(data.growth_14d || []).map((d: any) => (d.added || 0) + (d.synced || 0) + (d.recalls || 0)));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[22px] font-bold text-[var(--tov-text-primary)]">AI Brain, MCP gbrain & Quản trị Bộ nhớ</h2>
          <p className="text-[13px] text-[var(--tov-text-muted)]">
            Kết nối não MCP gbrain (OAuth2 tự làm mới token), đào tạo tri thức & Playbook cho Măm AI, duyệt trí nhớ HITL và theo dõi tăng trưởng tri thức.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="h-9 px-3.5 rounded-[10px] bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer"
        >
          Làm mới
        </button>
      </div>

      {/* 5 Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">MCP gbrain</div>
          <div className={`text-[18px] font-bold mt-1 ${mcpForm.enabled && mcpForm.endpoint ? 'text-emerald-600' : 'text-amber-600'}`}>
            {mcpForm.enabled && mcpForm.endpoint ? '● Đang bật' : '○ Chưa bật'}
          </div>
          <div className="text-[11px] text-[var(--tov-text-muted)] truncate">{mcpForm.write_source || 'tastevn-workspace'}</div>
        </div>
        <div className="p-4 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Tri thức (Semantic)</div>
          <div className="text-[22px] font-bold mt-0.5">{sum.active_docs ?? 0}/{sum.total_docs ?? 0}</div>
          <div className="text-[11px] text-[var(--tov-herb)]">{sum.synced_gbrain_docs ?? 0} đã đồng bộ gbrain</div>
        </div>
        <div className="p-4 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Playbook Đào tạo</div>
          <div className="text-[22px] font-bold mt-0.5">{sum.active_playbooks ?? 0}</div>
          <div className="text-[11px] text-[var(--tov-text-muted)]">{sum.pending_proposals ?? 0} bài học chờ duyệt</div>
        </div>
        <div className="p-4 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Trí nhớ Người dùng</div>
          <div className="text-[22px] font-bold mt-0.5">{sum.user_memories_count ?? 0}</div>
          <div className="text-[11px] text-[var(--tov-text-muted)]">{sum.total_user_facts ?? 0} facts (lọc sạch PII)</div>
        </div>
        <div className="p-4 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Truy xuất / Lỗ hổng</div>
          <div className="text-[22px] font-bold mt-0.5">{sum.total_recalls ?? 0} / <span className="text-amber-600">{sum.knowledge_gaps_count ?? 0}</span></div>
          <div className="text-[11px] text-[var(--tov-text-muted)]">Recall hits · Câu hỏi thiếu</div>
        </div>
      </div>

      {/* 5 Sub-tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--tov-border-hairline)] pb-3">
        {([
          ['connector', '🔌 Kết nối MCP gbrain'],
          ['trainer', '📚 Đào tạo & Playground'],
          ['governance', `🛡️ Duyệt Trí nhớ (${sum.pending_proposals ?? 0})`],
          ['health', '🩺 Sức khỏe Não & Lỗ hổng'],
          ['growth', '📈 Tăng trưởng Tri thức'],
        ] as Array<[BrainTab, string]>).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-2 rounded-full text-[13px] font-semibold cursor-pointer transition-colors ${
              tab === k
                ? 'bg-[var(--tov-text-primary)] text-[var(--tov-bg-surface)]'
                : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* TAB 1: MCP gbrain Connector */}
      {tab === 'connector' && (
        <div className="space-y-4">
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-[16px]">Cấu hình kết nối MCP gbrain (Streamable-HTTP + OAuth2)</h3>
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">Khóa bí mật chỉ lưu phía máy chủ và tự động che sau khi lưu; OAuth2 tự làm mới token trước khi hết hạn.</p>
              </div>
              <label className="flex items-center gap-2 text-[13.5px] font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={mcpForm.enabled}
                  onChange={(e) => setMcpForm((s: any) => ({ ...s, enabled: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Kích hoạt kết nối MCP gbrain</span>
              </label>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <label className="space-y-1 text-[12.5px]">
                <span className="font-semibold text-[var(--tov-text-secondary)]">MCP Endpoint URL (streamable_http)</span>
                <input
                  value={mcpForm.endpoint}
                  onChange={(e) => setMcpForm((s: any) => ({ ...s, endpoint: e.target.value }))}
                  placeholder="https://.../mcp"
                  className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                />
              </label>
              <label className="space-y-1 text-[12.5px]">
                <span className="font-semibold text-[var(--tov-text-secondary)]">Phương thức xác thực</span>
                <select
                  value={mcpForm.auth_mode}
                  onChange={(e) => setMcpForm((s: any) => ({ ...s, auth_mode: e.target.value }))}
                  className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                >
                  <option value="oauth2_client_credentials">OAuth2 client_credentials (Khuyên dùng · Tự làm mới token)</option>
                  <option value="bearer">Bearer Token tĩnh</option>
                  <option value="none">Không xác thực</option>
                </select>
              </label>
            </div>

            {mcpForm.auth_mode === 'oauth2_client_credentials' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 p-4 rounded-[16px] bg-[var(--tov-bg-elevated)]/60 border border-[var(--tov-border-hairline)]">
                <label className="space-y-1 text-[12px]">
                  <span className="font-semibold">OAuth2 Token URL</span>
                  <input
                    value={mcpForm.token_url}
                    onChange={(e) => setMcpForm((s: any) => ({ ...s, token_url: e.target.value }))}
                    placeholder="https://.../token"
                    className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px]"
                  />
                </label>
                <label className="space-y-1 text-[12px]">
                  <span className="font-semibold">Client ID</span>
                  <input
                    value={mcpForm.client_id}
                    onChange={(e) => setMcpForm((s: any) => ({ ...s, client_id: e.target.value }))}
                    placeholder="gbrain_cl_..."
                    className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px]"
                  />
                </label>
                <label className="space-y-1 text-[12px]">
                  <span className="font-semibold">
                    Client Secret {mcpForm.client_secret_masked ? <span className="text-emerald-600">(Đã lưu: {mcpForm.client_secret_masked})</span> : ''}
                  </span>
                  <input
                    type="password"
                    value={mcpForm.client_secret}
                    onChange={(e) => setMcpForm((s: any) => ({ ...s, client_secret: e.target.value }))}
                    placeholder={mcpForm.client_secret_masked ? 'Để trống nếu giữ nguyên secret cũ' : 'gbrain_cs_...'}
                    className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px]"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <label className="space-y-1 text-[12px]">
                <span className="font-semibold">
                  Bearer Token dự phòng {mcpForm.bearer_token_masked ? <span className="text-emerald-600">(Đã lưu: {mcpForm.bearer_token_masked})</span> : ''}
                </span>
                <input
                  type="password"
                  value={mcpForm.bearer_token}
                  onChange={(e) => setMcpForm((s: any) => ({ ...s, bearer_token: e.target.value }))}
                  placeholder={mcpForm.bearer_token_masked ? 'Để trống nếu giữ nguyên' : 'gbrain_at_...'}
                  className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                />
              </label>
              <label className="space-y-1 text-[12px]">
                <span className="font-semibold">Write Source (Namespace ghi)</span>
                <input
                  value={mcpForm.write_source}
                  onChange={(e) => setMcpForm((s: any) => ({ ...s, write_source: e.target.value }))}
                  placeholder="tastevn-workspace"
                  className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                />
              </label>
              <label className="space-y-1 text-[12px]">
                <span className="font-semibold">Federated Read (Namespace đọc)</span>
                <input
                  value={mcpForm.federated_read}
                  onChange={(e) => setMcpForm((s: any) => ({ ...s, federated_read: e.target.value }))}
                  placeholder="tastevn-workspace, default"
                  className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                />
              </label>
            </div>

            {/* Runtime Brain Toggles */}
            <div className="flex flex-wrap gap-5 pt-2 border-t border-[var(--tov-border-hairline)] text-[13px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runtimeForm?.enable_runtime_recall !== false}
                  onChange={(e) => setRuntimeForm((r: any) => ({ ...r, enable_runtime_recall: e.target.checked }))}
                  className="w-4 h-4 accent-[var(--tov-brand-primary)]"
                />
                <span>Bật Măm AI đọc tri thức gbrain khi tư vấn (timeout {runtimeForm?.recall_timeout_ms || 1800}ms)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runtimeForm?.enable_chat_gap_tracking !== false}
                  onChange={(e) => setRuntimeForm((r: any) => ({ ...r, enable_chat_gap_tracking: e.target.checked }))}
                  className="w-4 h-4 accent-[var(--tov-brand-primary)]"
                />
                <span>Tự ghi nhận câu hỏi lỗ hổng tri thức từ chat thật</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <input
                value={cfgReason}
                onChange={(e) => setCfgReason(e.target.value)}
                placeholder="Lý do cập nhật cấu hình (ghi Nhật ký Kiểm toán)..."
                className="flex-1 min-w-[200px] h-10 px-3.5 rounded-[12px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
              />
              <button type="button" disabled={busy} onClick={() => saveConfig()} className="h-10 px-4 rounded-[12px] bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50">
                Lưu cấu hình Brain
              </button>
              <button type="button" disabled={busy} onClick={runMcpTest} className="h-10 px-4 rounded-[12px] bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50">
                ⚡ Test kết nối MCP
              </button>
              <button type="button" disabled={busy} onClick={syncPushToGbrain} className="h-10 px-4 rounded-[12px] bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer disabled:opacity-50">
                ☁️ Đẩy tri thức lên gbrain
              </button>
            </div>

            {testResult && (
              <div className={`p-4 rounded-[16px] border text-[13px] space-y-1.5 ${
                testResult.connected
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
              }`}>
                <div className="font-bold">
                  {testResult.connected
                    ? `✓ Kết nối MCP gbrain thành công · Độ trễ ${testResult.latency_ms}ms · ${testResult.tools_count} tools khả dụng`
                    : `✕ Kết nối thất bại: ${testResult.error}`}
                </div>
                {testResult.sample_tools?.length > 0 && (
                  <div className="text-[12px] opacity-85">Tools mẫu: {testResult.sample_tools.join(', ')}</div>
                )}
                {testResult.identity && (
                  <pre className="text-[11.5px] bg-black/10 p-2.5 rounded-[10px] overflow-x-auto max-h-36">{JSON.stringify(testResult.identity, null, 2)}</pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Knowledge Trainer, Procedural Playbooks & Live Brain Playground */}
      {tab === 'trainer' && (
        <div className="space-y-5">
          {/* Live Brain Playground */}
          <div className="p-5 rounded-[20px] bg-gradient-to-br from-[#1C1512] to-[#271E19] text-[#FAF5EE] space-y-3 border border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#F59E0B]">🧪 LIVE BRAIN PLAYGROUND · CHẤM ĐIỂM & DẠY MĂM AI</div>
                <h3 className="font-semibold text-[16px] mt-0.5">Kiểm thử truy xuất Bộ não (Playbooks + Tài liệu + gbrain) trực tiếp</h3>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={pgQuery}
                onChange={(e) => setPgQuery(e.target.value)}
                placeholder="Nhập câu hỏi test Măm AI..."
                className="flex-1 min-w-[220px] h-10 px-3.5 rounded-[12px] bg-white/10 border border-white/15 text-white placeholder:text-white/50 text-[13.5px]"
              />
              <button type="button" disabled={pgBusy} onClick={runPlayground} className="h-10 px-5 rounded-[12px] bg-[#E8452C] hover:bg-[#D93D26] text-white text-[13px] font-bold cursor-pointer disabled:opacity-50">
                {pgBusy ? 'Đang chạy...' : 'Chạy thử với Brain →'}
              </button>
            </div>
            {pgResult && (
              <div className="p-4 rounded-[16px] bg-white/8 border border-white/12 space-y-3 text-[13px]">
                <div className="flex flex-wrap gap-2 text-[11.5px]">
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/25 text-amber-200 font-semibold">
                    Playbooks khớp: {pgResult.recalled?.playbooks?.length || 0}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 font-semibold">
                    Tài liệu khớp: {pgResult.recalled?.docs?.length || 0}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-sky-500/25 text-sky-200 font-semibold">
                    gbrain hits: {pgResult.recalled?.gbrain_hits?.length || 0}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/12 text-white/80">Nguồn: {pgResult.ai_source}</span>
                </div>
                <div className="whitespace-pre-wrap text-white/95 leading-relaxed bg-black/25 p-3.5 rounded-[12px]">{pgResult.reply}</div>
                {pgResult.options?.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {pgResult.options.map((o: any) => (
                      <span key={o.dish_id} className="px-2.5 py-1 rounded-full bg-white/12 text-[12px]">
                        🍜 {o.dish_name}{o.place_name ? ` · ${o.place_name}` : ''}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                  <button type="button" disabled={pgBusy} onClick={() => submitPlaygroundFeedback('keep')} className="h-9 px-3.5 rounded-[10px] bg-emerald-600 text-white text-[12.5px] font-semibold cursor-pointer">
                    👍 Đạt chuẩn (Giữ bài học)
                  </button>
                  <input
                    value={pgFixText}
                    onChange={(e) => setPgFixText(e.target.value)}
                    placeholder="Nếu chưa ổn: nhập hướng dẫn trả lời chuẩn để dạy AI..."
                    className="flex-1 min-w-[200px] h-9 px-3 rounded-[10px] bg-white/10 border border-white/15 text-white placeholder:text-white/50 text-[12.5px]"
                  />
                  <button type="button" disabled={pgBusy} onClick={() => submitPlaygroundFeedback('fix')} className="h-9 px-3.5 rounded-[10px] bg-amber-500 text-[#18120F] text-[12.5px] font-bold cursor-pointer">
                    🎓 Sửa & Dạy bài học mới
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* Semantic Docs Trainer */}
            <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-semibold text-[16px]">1. Đào tạo Tri thức & Q&A ({data.docs?.length || 0})</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Tiêu đề kiến thức / Câu hỏi..." className="sm:col-span-2 h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" />
                <select value={docScope} onChange={(e) => setDocScope(e.target.value)} className="h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12.5px]">
                  {scopes.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>
              <textarea
                rows={3}
                value={docContent}
                onChange={(e) => setDocContent(e.target.value)}
                placeholder="Nội dung kiến thức, mẹo nấu bếp, hướng dẫn dinh dưỡng hoặc câu trả lời chuẩn..."
                className="w-full p-3 rounded-[12px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <select value={docKind} onChange={(e) => setDocKind(e.target.value as any)} className="h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12.5px]">
                  <option value="article">Bài kiến thức</option>
                  <option value="qa">Cặp Hỏi–Đáp (Q&A)</option>
                  <option value="tip">Mẹo bếp</option>
                </select>
                <input value={docTags} onChange={(e) => setDocTags(e.target.value)} placeholder="Thẻ (phẩy ngăn cách)" className="flex-1 min-w-[120px] h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12.5px]" />
                <input type="number" min={1} max={10} value={docSalience} onChange={(e) => setDocSalience(e.target.value)} className="w-16 h-9 px-2 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-center text-[12.5px]" title="Độ ưu tiên 1-10" />
                <label className="flex items-center gap-1.5 text-[12px] cursor-pointer">
                  <input type="checkbox" checked={docPush} onChange={(e) => setDocPush(e.target.checked)} className="accent-emerald-600" />
                  <span>Đẩy gbrain</span>
                </label>
                <button type="button" disabled={busy} onClick={createDoc} className="h-9 px-4 rounded-[10px] bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer">
                  + Lưu tri thức
                </button>
              </div>

              <div className="divide-y divide-[var(--tov-border-hairline)] pt-2">
                {(data.docs || []).map((d: any) => (
                  <div key={d.id} className="py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[13.5px]">{d.title}</span>
                        {d.gbrain_synced_at && <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 text-[10.5px] font-bold">✓ gbrain</span>}
                        {d.active === false && <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 text-[10.5px]">Tắt</span>}
                      </div>
                      <p className="text-[12px] text-[var(--tov-text-muted)] mt-0.5 line-clamp-2">{d.content}</p>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiPatch(`/admin/brain/docs/${encodeURIComponent(d.id)}`, { active: d.active === false, reason: 'Đổi trạng thái tài liệu tri thức' });
                          await load();
                        }}
                        className="h-7 px-2.5 rounded-[8px] bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {d.active === false ? 'Bật' : 'Tắt'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiDelete(`/admin/brain/docs/${encodeURIComponent(d.id)}`, { reason: `Xóa tài liệu tri thức ${d.title}` });
                          await load();
                        }}
                        className="h-7 px-2 rounded-[8px] bg-rose-500/12 text-rose-600 text-[11.5px] font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Procedural Playbooks Trainer */}
            <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-semibold text-[16px]">2. Playbook Quy tắc Ứng xử Măm AI ({data.playbooks?.length || 0})</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input value={pbName} onChange={(e) => setPbName(e.target.value)} placeholder="Tên Playbook (vd: Tư vấn ăn kiêng Keto)" className="sm:col-span-2 h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" />
                <select value={pbAudience} onChange={(e) => setPbAudience(e.target.value)} className="h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12.5px]">
                  {scopes.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>
              <input value={pbKeywords} onChange={(e) => setPbKeywords(e.target.value)} placeholder="Từ khóa kích hoạt (vd: keto, giảm cân, ít tinh bột)" className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" />
              <textarea
                rows={3}
                value={pbInstruction}
                onChange={(e) => setPbInstruction(e.target.value)}
                placeholder="Quy tắc hướng dẫn Măm AI trả lời khi khớp từ khóa..."
                className="w-full p-3 rounded-[12px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[12.5px]">
                  <span>Ưu tiên (1–10):</span>
                  <input type="number" min={1} max={10} value={pbPriority} onChange={(e) => setPbPriority(e.target.value)} className="w-16 h-8 px-2 rounded-[8px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-center font-bold" />
                </label>
                <button type="button" disabled={busy} onClick={createPlaybook} className="h-9 px-4 rounded-[10px] bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer">
                  + Thêm Playbook
                </button>
              </div>

              <div className="divide-y divide-[var(--tov-border-hairline)] pt-2">
                {(data.playbooks || []).map((pb: any) => (
                  <div key={pb.id} className="py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[13.5px]">{pb.name}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">P{pb.priority}</span>
                        {pb.active === false && <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 text-[10.5px]">Tắt</span>}
                      </div>
                      <div className="text-[11.5px] text-[var(--tov-brand-primary)] mt-0.5">Từ khóa: {(pb.trigger_keywords || []).join(', ')}</div>
                      <p className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">{pb.instruction}</p>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiPatch(`/admin/brain/playbooks/${encodeURIComponent(pb.id)}`, { active: pb.active === false, reason: 'Đổi trạng thái Playbook' });
                          await load();
                        }}
                        className="h-7 px-2.5 rounded-[8px] bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {pb.active === false ? 'Bật' : 'Tắt'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiDelete(`/admin/brain/playbooks/${encodeURIComponent(pb.id)}`, { reason: `Xóa Playbook ${pb.name}` });
                          await load();
                        }}
                        className="h-7 px-2 rounded-[8px] bg-rose-500/12 text-rose-600 text-[11.5px] font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: HITL Memory Governance & User Memory Privacy */}
      {tab === 'governance' && (
        <div className="space-y-5">
          {/* HITL Proposals */}
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-semibold text-[16px]">Hàng đợi Duyệt Kiến thức AI tự đề xuất (Human-in-the-Loop)</h3>
            {(data.proposals || []).length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)] py-4 text-center">Chưa có bài học chờ duyệt. Dùng Playground để sửa & dạy bài học mới cho AI!</p>
            ) : (
              <div className="space-y-2.5">
                {data.proposals.map((p: any) => (
                  <div key={p.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-elevated)]/60 border border-[var(--tov-border-hairline)] flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[14.5px]">{p.title}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          p.status === 'approved' ? 'bg-emerald-500/15 text-emerald-700' :
                          p.status === 'rejected' ? 'bg-rose-500/15 text-rose-700' :
                          'bg-amber-500/15 text-amber-700'
                        }`}>
                          {p.status}
                        </span>
                      </div>
                      <p className="text-[12.5px] text-[var(--tov-text-secondary)] mt-1 whitespace-pre-wrap">{p.content}</p>
                      <div className="text-[11px] text-[var(--tov-text-muted)] mt-1">Nguồn: {p.provenance || p.source}</div>
                    </div>
                    {p.status === 'pending_review' && (
                      <div className="flex gap-2 shrink-0">
                        <button type="button" disabled={busy} onClick={() => decideProposal(p.id, 'approve')} className="h-8 px-3.5 rounded-[10px] bg-emerald-600 text-white text-[12px] font-semibold cursor-pointer">
                          ✓ Duyệt nạp Brain
                        </button>
                        <button type="button" disabled={busy} onClick={() => decideProposal(p.id, 'reject')} className="h-8 px-3 rounded-[10px] bg-rose-500/15 text-rose-700 text-[12px] font-semibold cursor-pointer">
                          ✕ Loại
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* User Memory Policy */}
            <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-semibold text-[16px]">Chính sách Trí nhớ Người dùng (Episodic)</h3>
              <div className="space-y-2.5 text-[13px]">
                <label className="flex items-center justify-between gap-2">
                  <span>Số fact lưu tối đa mỗi người dùng</span>
                  <input type="number" min={10} max={100} value={policyForm?.max_facts ?? 40} onChange={(e) => setPolicyForm((s: any) => ({ ...s, max_facts: Number(e.target.value) }))} className="w-20 h-8 px-2 rounded-[8px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-right font-bold" />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span>Số giờ nghỉ tự tạo hội thoại mới</span>
                  <input type="number" min={1} max={168} value={policyForm?.idle_hours ?? 12} onChange={(e) => setPolicyForm((s: any) => ({ ...s, idle_hours: Number(e.target.value) }))} className="w-20 h-8 px-2 rounded-[8px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-right font-bold" />
                </label>
                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input type="checkbox" checked={policyForm?.auto_extract_memory !== false} onChange={(e) => setPolicyForm((s: any) => ({ ...s, auto_extract_memory: e.target.checked }))} className="w-4 h-4 accent-[var(--tov-brand-primary)]" />
                  <span>Cho phép Măm tự ghi nhớ sở thích dài hạn từ hội thoại (lọc sạch PII)</span>
                </label>
              </div>
              <button type="button" disabled={busy} onClick={() => saveConfig('Cập nhật chính sách trí nhớ người dùng')} className="h-9 px-4 rounded-[10px] bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer">
                Lưu chính sách trí nhớ
              </button>

              <div className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2">
                <div className="text-[12.5px] font-bold">Quyền được lãng quên (Xóa trí nhớ 1 tài khoản)</div>
                <div className="flex flex-wrap gap-2">
                  <input value={clearUid} onChange={(e) => setClearUid(e.target.value)} placeholder="User ID..." className="flex-1 min-w-[140px] h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12.5px]" />
                  <input value={clearReason} onChange={(e) => setClearReason(e.target.value)} placeholder="Lý do xóa..." className="flex-1 min-w-[140px] h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12.5px]" />
                  <button
                    type="button"
                    disabled={busy || !clearUid.trim()}
                    onClick={async () => {
                      try {
                        await apiPost(`/admin/brain/users/${encodeURIComponent(clearUid.trim())}/clear-memory`, { reason: clearReason.trim() || 'Xóa trí nhớ theo yêu cầu quyền riêng tư' });
                        setClearUid(''); setClearReason('');
                        toast('Đã xóa sạch trí nhớ Măm của tài khoản & ghi Audit!', 'herb');
                        await load();
                      } catch (e) { toast((e as Error).message || 'Xóa thất bại', 'danger'); }
                    }}
                    className="h-9 px-3.5 rounded-[10px] bg-rose-600 text-white text-[12px] font-semibold cursor-pointer disabled:opacity-45"
                  >
                    Xóa trí nhớ
                  </button>
                </div>
              </div>
            </div>

            {/* Anonymized User Taste Insights */}
            <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-semibold text-[16px]">Thống kê Khẩu vị Cộng đồng (Ẩn danh hóa · Zero PII)</h3>
              <div className="text-[12.5px] text-[var(--tov-text-muted)]">
                {data.user_memory_insights?.users_with_memory || 0} tài khoản có trí nhớ · Trung bình {data.user_memory_insights?.avg_facts_per_user || 0} facts/người.
              </div>
              {(data.user_memory_insights?.top_traits || []).length === 0 ? (
                <p className="text-[13px] text-[var(--tov-text-muted)] py-4">Chưa phát sinh thống kê khẩu vị dài hạn.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {data.user_memory_insights.top_traits.map((t: any) => (
                    <span key={t.label} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12.5px]">
                      <strong>{t.label}</strong> · {t.count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Brain Health, Contradictions & Knowledge Gaps */}
      {tab === 'health' && (
        <div className="space-y-5">
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-[16px]">Quét Sức khỏe Bộ não `gbrain` (Mâu thuẫn · Trang mồ côi · Trang còn thiếu)</h3>
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">Gọi trực tiếp `get_brain_health`, `find_contradictions`, `find_orphans`, `wanted_pages` từ MCP gbrain.</p>
              </div>
              <button type="button" disabled={busy} onClick={runHealthScan} className="h-9 px-4 rounded-[10px] bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
                {busy ? 'Đang quét...' : '🩺 Quét Sức khỏe Não ngay'}
              </button>
            </div>
            {healthScan && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-elevated)]/60 border border-[var(--tov-border-hairline)]">
                  <div className="font-bold text-[13px] text-rose-600">⚠️ Mâu thuẫn ({healthScan.contradictions?.length || 0})</div>
                  <div className="text-[12px] text-[var(--tov-text-secondary)] mt-1 space-y-1">
                    {(healthScan.contradictions || []).slice(0, 5).map((c: any, i: number) => <div key={i}>• {c.summary || c.title || JSON.stringify(c).slice(0, 120)}</div>)}
                    {!(healthScan.contradictions || []).length && <div className="text-emerald-600">Không phát hiện mâu thuẫn!</div>}
                  </div>
                </div>
                <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-elevated)]/60 border border-[var(--tov-border-hairline)]">
                  <div className="font-bold text-[13px] text-amber-600">🧩 Kiến thức mồ côi ({healthScan.orphans?.length || 0})</div>
                  <div className="text-[12px] text-[var(--tov-text-secondary)] mt-1 space-y-1">
                    {(healthScan.orphans || []).slice(0, 5).map((o: any, i: number) => <div key={i}>• {o.slug || o.title || o.summary || JSON.stringify(o).slice(0, 120)}</div>)}
                    {!(healthScan.orphans || []).length && <div className="text-emerald-600">Đồ thị liên kết tốt!</div>}
                  </div>
                </div>
                <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-elevated)]/60 border border-[var(--tov-border-hairline)]">
                  <div className="font-bold text-[13px] text-sky-600">📌 Trang còn thiếu ({healthScan.wanted_pages?.length || 0})</div>
                  <div className="text-[12px] text-[var(--tov-text-secondary)] mt-1 space-y-1">
                    {(healthScan.wanted_pages || []).slice(0, 5).map((w: any, i: number) => <div key={i}>• {w.slug || w.title || w.summary || JSON.stringify(w).slice(0, 120)}</div>)}
                    {!(healthScan.wanted_pages || []).length && <div>Chưa có trang trống cần tạo.</div>}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Unanswered Knowledge Gaps from Real Măm AI Chats */}
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-semibold text-[16px]">Lỗ hổng Tri thức từ Hội thoại Măm AI thật ({data.knowledge_gaps?.length || 0})</h3>
            {(data.knowledge_gaps || []).length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)] py-4 text-center">Chưa có câu hỏi nào bị thiếu dữ liệu trả lời!</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {data.knowledge_gaps.map((g: any) => (
                  <div key={g.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[13.5px]">“{g.query}”</div>
                      <div className="text-[11.5px] text-[var(--tov-text-muted)]">{g.detail} · {g.created_at ? new Date(g.created_at).toLocaleString('vi-VN') : ''}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDocTitle(`Giải đáp: ${g.query.slice(0, 80)}`);
                        setDocKind('qa');
                        setTab('trainer');
                      }}
                      className="h-8 px-3 rounded-[10px] bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold cursor-pointer"
                    >
                      + Tạo kiến thức lấp lỗ hổng →
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: 14-Day Knowledge Growth Dashboard & Chronicle */}
      {tab === 'growth' && (
        <div className="space-y-5">
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h3 className="font-semibold text-[16px]">Biểu đồ Tăng trưởng Tri thức AI (14 ngày gần nhất)</h3>
            <div className="grid grid-cols-14 gap-1.5 items-end h-40 pt-4">
              {(data.growth_14d || []).map((d: any) => {
                const total = (d.added || 0) + (d.synced || 0) + (d.recalls || 0);
                const pct = Math.max(6, Math.round((total / maxGrowth) * 100));
                return (
                  <div key={d.date} className="flex flex-col items-center gap-1 h-full justify-end" title={`${d.date}: +${d.added} mới · ${d.synced} gbrain · ${d.recalls} recall · ${d.gaps} lỗ hổng`}>
                    <span className="text-[10px] font-bold text-[var(--tov-text-muted)]">{total || ''}</span>
                    <div className="w-full rounded-t-[6px] bg-gradient-to-t from-[var(--tov-brand-primary)] to-amber-400 transition-all" style={{ height: `${pct}%` }} />
                    <span className="text-[9.5px] text-[var(--tov-text-muted)]">{d.date.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
            <h3 className="font-semibold text-[16px]">Nhật ký Tiến hóa Bộ não (Brain Chronicle)</h3>
            {(data.chronicle || []).length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)] py-3">Chưa có sự kiện tiến hóa nào được ghi nhận.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {data.chronicle.map((ev: any) => (
                  <div key={ev.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] font-bold mr-2">{ev.event_type}</span>
                      <strong>{ev.title}</strong>
                      {ev.detail && <span className="text-[var(--tov-text-muted)] ml-1.5">· {ev.detail}</span>}
                    </div>
                    <span className="text-[11.5px] text-[var(--tov-text-muted)]">{ev.created_at ? new Date(ev.created_at).toLocaleString('vi-VN') : ''}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
