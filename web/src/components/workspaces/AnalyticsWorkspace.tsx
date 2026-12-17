import React, { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPatch, apiPost, formatVnd, setAuthToken } from '../../lib/api';
import { useAppUi } from '../../lib/i18n';
import { AuthConfig, AuthPanel } from '../AuthModal';

type AnalyticsView = 'overview' | 'funnel' | 'ai' | 'partners' | 'slotcap' | 'events' | 'b2g' | 'fmcg';

const TOURISM_KPI_LABELS: Record<string, string> = {
  local_specialty_queries: 'Lượt tìm đặc sản địa phương',
  international_visitors: 'Du khách quốc tế',
  menu_translations: 'Lượt dịch thực đơn',
  trail_checkins: 'Lượt check-in cung đường ẩm thực',
  total_interactions: 'Tổng tương tác du lịch',
  unique_visitors: 'Khách tham quan duy nhất',
  places_visited: 'Quán được ghé thăm',
  avg_spend_vnd: 'Chi tiêu TB / lượt',
};

const NAV: Array<{ id: AnalyticsView; label: string }> = [
  { id: 'overview', label: 'Tổng quan Analytics' },
  { id: 'funnel', label: 'Phễu & A/B Testing' },
  { id: 'ai', label: 'Độ chính xác Măm AI' },
  { id: 'partners', label: 'Chuyển đổi Đối tác' },
  { id: 'slotcap', label: 'Giám sát Trần 1/3 Tài trợ' },
  { id: 'events', label: 'Luồng Sự kiện Trực tiếp' },
  { id: 'b2g', label: 'Bản đồ nhiệt Du lịch' },
  { id: 'fmcg', label: 'Tài trợ Công thức FMCG' },
];

export function AnalyticsWorkspace() {
  const { toast } = useAppUi();
  const [view, setView] = useState<AnalyticsView>('overview');
  const [days, setDays] = useState<7 | 30>(7);
  const [authMe, setAuthMe] = useState<{ id?: string; role?: string; guest?: boolean } | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiOnlyFail, setAiOnlyFail] = useState(false);

  // Real M10 + M17 states
  const [liveDishes, setLiveDishes] = useState(0);
  const [livePlaces, setLivePlaces] = useState(0);
  const [overview, setOverview] = useState<any>(null);
  const [funnel, setFunnel] = useState<any>(null);
  const [abData, setAbData] = useState<any>(null);
  const [aiPerf, setAiPerf] = useState<any>(null);
  const [conversions, setConversions] = useState<any>(null);
  const [adsHealth, setAdsHealth] = useState<any>(null);
  const [eventsData, setEventsData] = useState<any>(null);
  const [eventFilter, setEventFilter] = useState('');
  const [tourism, setTourism] = useState<any>(null);
  const [fmcgData, setFmcgData] = useState<any>(null);

  const isSuperAdmin = authMe?.role === 'super_admin';

  const loadAll = useCallback(async (winDays: 7 | 30, evName: string, isInitial = false) => {
    if (isInitial) setAuthLoading(true);
    else setRefreshing(true);
    try {
      const [me, cfg, ds, pl] = await Promise.all([
        apiGet<{ id?: string; role?: string; guest?: boolean }>('/auth/me').catch(() => null),
        apiGet<AuthConfig>('/auth/config').catch(() => null),
        apiGet<{ total?: number; items?: unknown[] }>('/dishes?limit=1').catch(() => ({ total: 0 })),
        apiGet<{ total?: number; items?: unknown[] }>('/places?limit=1').catch(() => ({ total: 0 })),
      ]);
      setAuthMe(me);
      if (cfg) setAuthConfig(cfg);
      setLiveDishes(ds.total || 0);
      setLivePlaces(pl.total || 0);

      if (me?.role === 'super_admin') {
        const evQs = `days=${winDays}&limit=20${evName ? `&name=${encodeURIComponent(evName)}` : ''}`;
        const [ov, fn, ab, ai, cv, ah, ev, tr, fm] = await Promise.all([
          apiGet<any>(`/analytics/overview?days=${winDays}`).catch(() => null),
          apiGet<any>(`/analytics/funnel?days=${winDays}`).catch(() => null),
          apiGet<any>(`/analytics/ab-test?days=30`).catch(() => null),
          apiGet<any>('/analytics/ai-performance').catch(() => null),
          apiGet<any>(`/analytics/conversions?days=${winDays}`).catch(() => null),
          apiGet<any>(`/analytics/ads-health?days=${winDays}`).catch(() => null),
          apiGet<any>(`/analytics/events?${evQs}`).catch(() => null),
          apiGet<any>('/enterprise/tourism-insights').catch(() => null),
          apiGet<any>('/enterprise/brand-campaigns').catch(() => null),
        ]);
        if (ov) setOverview(ov);
        if (fn) setFunnel(fn);
        if (ab) setAbData(ab);
        if (ai) setAiPerf(ai);
        if (cv) setConversions(cv);
        if (ah) setAdsHealth(ah);
        if (ev) setEventsData(ev);
        if (tr) setTourism(tr);
        if (fm) setFmcgData(fm);
      }
    } finally {
      setAuthLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll(days, '', !authMe);
  }, [days, loadAll]);

  // Isolated event filter fetch so switching event pills does NOT re-fetch all 9 heavy analytics endpoints
  useEffect(() => {
    if (!isSuperAdmin) return;
    const evQs = `days=${days}&limit=20${eventFilter ? `&name=${encodeURIComponent(eventFilter)}` : ''}`;
    apiGet<any>(`/analytics/events?${evQs}`)
      .then((ev) => { if (ev) setEventsData(ev); })
      .catch(() => {});
  }, [isSuperAdmin, days, eventFilter]);

  const handleQuickAdminLogin = async () => {
    setBusy(true);
    try {
      const r = await apiPost<{ dev_code?: string }>('/auth/otp/request', { phone: '0900000001' });
      if (!r.dev_code) {
        toast('Không ở chế độ OTP Sandbox', 'danger');
        return;
      }
      const v = await apiPost<{ access_token?: string }>('/auth/otp/verify', { phone: '0900000001', code: r.dev_code });
      if (v.access_token) setAuthToken(v.access_token);
      await loadAll(days, eventFilter);
      toast('Đã đăng nhập Super Admin Sandbox (0900000001) mở khóa Phân tích & Du lịch!', 'herb');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleRunAiBenchmark = async () => {
    setBusy(true);
    try {
      const run = await apiPost<any>('/analytics/ai-performance/run', {});
      setAiPerf((prev: any) => ({ ...(prev || {}), ...run, accuracy_pct: run.nlu?.accuracy_pct, benchmark_size: run.nlu?.cases, details: run.nlu?.details }));
      const vios = run.safety?.allergy_violations ?? 0;
      toast(`Đã chạy lại Benchmark NLU (${run.nlu?.accuracy_pct}%) & Safety Audit (${vios} vi phạm dị ứng)`, vios > 0 ? 'danger' : 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không thể chạy benchmark', 'danger');
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div className="p-8 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center text-[14px] text-[var(--tov-text-muted)]">
        Đang tải dữ liệu Phân tích & Du lịch...
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="max-w-[580px] mx-auto p-7 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
        <AuthPanel
          defaultTab={authConfig && !authConfig.has_super_admin ? 'register' : 'login'}
          defaultAccountType="admin"
          title="Đăng nhập Quản trị cấp cao để xem Phân tích"
          subtitle={`Khu vực Phân tích & Du lịch chỉ mở cho tài khoản Quản trị cấp cao (phiên hiện tại: ${authMe?.role && authMe.role !== 'guest' ? authMe.role : 'khách chưa đăng nhập'}).`}
          onSuccess={() => loadAll(days, eventFilter)}
        />
        {authConfig?.otp_sandbox && (
          <div className="pt-3 border-t border-[var(--tov-border-hairline)]">
            <button
              type="button"
              disabled={busy}
              onClick={handleQuickAdminLogin}
              className="w-full py-2.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            >
              ⚡ Đăng nhập nhanh Super Admin Sandbox (0900000001)
            </button>
          </div>
        )}
      </div>
    );
  }

  const capPct = adsHealth?.sponsored_ratio_pct ?? 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-6 items-start">
      <aside className="p-3 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
        <div className="hidden lg:flex items-center justify-between px-3 py-2 gap-1.5">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
            ANALYTICS & B2G
          </span>
          <div className="flex items-center gap-1">
            <div className="inline-flex rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] p-0.5 text-[10.5px]">
              {([7, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`px-2 py-0.5 rounded-full font-semibold cursor-pointer ${days === d ? 'bg-[var(--tov-espresso)] text-white' : ''}`}
                >
                  {d}d
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadAll(days, eventFilter)}
              title="Làm mới dữ liệu"
              className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11px] font-semibold cursor-pointer disabled:opacity-45"
            >
              {refreshing ? '…' : '↻'}
            </button>
          </div>
        </div>
        {NAV.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => setView(n.id)}
            className={`px-3.5 py-2.5 rounded-[13px] text-[13px] text-left shrink-0 cursor-pointer ${
              view === n.id
                ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] font-semibold'
                : 'text-[var(--tov-text-secondary)] hover:bg-[var(--tov-bg-canvas)]'
            }`}
          >
            {n.label}
          </button>
        ))}
      </aside>

      <div className="space-y-5 min-w-0">
        <div className="flex lg:hidden items-center justify-between px-3 py-2 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
            Khung thời gian {refreshing ? '· đang tải...' : ''}
          </span>
          <div className="inline-flex rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] p-0.5 text-[11px]">
            {([7, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-2.5 py-0.5 rounded-full font-semibold cursor-pointer ${days === d ? 'bg-[var(--tov-espresso)] text-white' : ''}`}
              >
                {d} ngày
              </button>
            ))}
          </div>
        </div>
        {view === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {[
                ['WAMD (7 ngày)', String(overview?.wamd?.current ?? 0), `Trước đó: ${overview?.wamd?.previous ?? 0} quyết định`],
                ['DAU / MAU', `${overview?.dau_mau?.pct ?? 0}%`, `DAU ${overview?.dau_mau?.dau ?? 0} · MAU ${overview?.dau_mau?.mau ?? 0}`],
                ['Quyết định TB', `${overview?.decision_time_s?.median ?? '—'} giây`, `${overview?.decision_time_s?.under_60s_pct ?? 0}% dưới 60 giây`],
                ['Độ trễ gợi ý P95', `${overview?.suggestion_latency?.p95_ms ?? '—'} ms`, `SLA < ${overview?.suggestion_latency?.sla_ms ?? 1500} ms`],
              ].map(([k, v, sub]) => (
                <div key={String(k)} className="p-3.5 sm:p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] min-w-0">
                  <div className="text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">{k}</div>
                  <div className="font-editorial font-semibold text-[21px] sm:text-[28px] mt-1 tabular-nums truncate">{v}</div>
                  <div className="text-[11.5px] sm:text-[12px] text-[var(--tov-herb)] mt-1 leading-snug">{sub}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {[
                ['Retention D1 / D7', `${overview?.retention?.d1?.pct ?? '—'}% / ${overview?.retention?.d7?.pct ?? '—'}%`, `D30: ${overview?.retention?.d30?.pct ?? '—'}%`],
                ['Top-3 không đổi gợi ý', `${overview?.top3_no_refresh?.pct ?? 0}%`, `${overview?.top3_no_refresh?.picked ?? 0}/${overview?.top3_no_refresh?.sessions ?? 0} phiên`],
                ['Kho món & Quán thật', `${liveDishes} / ${livePlaces}`, 'Đang hoạt động công khai'],
                ['Sự kiện ghi nhận', String(overview?.events_counted ?? 0), `Thật: ${overview?.real_events ?? 0} · Demo: ${overview?.demo_events ?? 0}`],
              ].map(([k, v, sub]) => (
                <div key={String(k)} className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">{k}</div>
                  <div className="font-editorial font-semibold text-[22px] mt-1 tabular-nums">{v}</div>
                  <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-0.5">{sub}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'funnel' && (
          <div className="space-y-5">
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial font-semibold text-[24px]">Phễu chuyển đổi ({days} ngày · {funnel?.base_sessions ?? 0} phiên mở app)</h2>
                {funnel?.is_demo && <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-muted)]">Gồm dữ liệu demo</span>}
              </div>
              {(funnel?.stages || []).map((st: any) => (
                <div key={st.key}>
                  <div className="flex justify-between text-[13.5px]">
                    <span className="font-medium">{st.label}</span>
                    <span className="font-semibold text-[var(--tov-brand-primary)] tabular-nums">{st.count} ({st.pct}%)</span>
                  </div>
                  <div className="mt-1.5 h-2.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                    <div className="h-full rounded-full bg-[var(--tov-brand-primary)]" style={{ width: `${st.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>

            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-editorial font-semibold text-[20px]">Thử nghiệm A/B Testing (30 ngày)</h3>
              {(abData?.experiments || []).map((ex: any) => (
                <div key={ex.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-3 text-[13px]">
                  <div className="min-w-0">
                    <div className="font-semibold">{ex.name}</div>
                    <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">
                      Nhánh A ({ex.variants?.A}): {ex.variant_a?.rate != null ? `${(ex.variant_a.rate * 100).toFixed(1)}%` : '—'} ({ex.variant_a?.sessions} phiên) ·
                      Nhánh B ({ex.variants?.B}): {ex.variant_b?.rate != null ? `${(ex.variant_b.rate * 100).toFixed(1)}%` : '—'} ({ex.variant_b?.sessions} phiên) ·
                      p = {ex.p_value ?? '—'} · <strong>{ex.winner}</strong>
                    </div>
                  </div>
                  <select
                    value={ex.status}
                    disabled={busy}
                    onChange={async (e) => {
                      setBusy(true);
                      try {
                        await apiPatch(`/analytics/ab-test/${encodeURIComponent(ex.id)}`, { status: e.target.value });
                        toast(`Đã chuyển trạng thái thử nghiệm ${ex.id} sang ${e.target.value}`, 'herb');
                        await loadAll(days, eventFilter);
                      } catch (err) {
                        toast((err as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold"
                  >
                    <option value="running">Đang chạy</option>
                    <option value="paused">Tạm dừng</option>
                    <option value="completed">Hoàn tất</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'ai' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-editorial font-semibold text-[24px]">Kiểm thử NLU & Safety Audit Măm AI</h2>
                <div className="text-[12px] text-[var(--tov-text-muted)]">
                  Lần chạy gần nhất: {aiPerf?.ran_at ? new Date(aiPerf.ran_at).toLocaleString('vi-VN') : '—'}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleRunAiBenchmark}
                className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Đang chạy...' : '▶ Chạy lại Benchmark NLU'}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px]">
              {[
                ['NLU Accuracy', `${aiPerf?.nlu?.accuracy_pct ?? aiPerf?.accuracy_pct ?? 0}%`, `${aiPerf?.nlu?.passed ?? 0}/${aiPerf?.nlu?.cases ?? 0} câu (Mục tiêu ≥ ${aiPerf?.nlu?.target_pct ?? 90}%)`],
                ['Vi phạm dị ứng', `${aiPerf?.safety?.allergy_violations ?? 0}`, `${Number(aiPerf?.safety?.allergy_violation_pct ?? 0).toFixed(1)}% · ${aiPerf?.safety?.items ?? 0} món kiểm thử`],
                ['Quán đóng cửa bị lọt', `${aiPerf?.safety?.closed_place_violations ?? 0}`, `${aiPerf?.safety?.lists ?? 0} danh sách kiểm thử`],
                ['Vượt trần 1/3 Tài trợ', `${aiPerf?.safety?.lists_over_sponsor_cap ?? 0}`, `P95: ${aiPerf?.safety?.latency_p95_ms ?? '—'} ms`],
              ].map(([k, v, sub]) => (
                <div key={String(k)} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[11px] font-semibold uppercase text-[var(--tov-text-muted)]">{k}</div>
                  <div className="font-editorial font-bold text-[24px] mt-1 tabular-nums">{v}</div>
                  <div className="text-[11.5px] text-[var(--tov-herb)] mt-0.5">{sub}</div>
                </div>
              ))}
            </div>
            {(aiPerf?.details || []).length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="font-semibold text-[var(--tov-text-muted)]">Chi tiết câu kiểm thử NLU ({aiPerf.details.length})</span>
                  <button
                    type="button"
                    onClick={() => setAiOnlyFail((v) => !v)}
                    className={`shrink-0 whitespace-nowrap px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${aiOnlyFail ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'}`}
                  >
                    {aiOnlyFail ? 'Đang lọc câu FAIL' : 'Chỉ xem câu FAIL'}
                  </button>
                </div>
                <div className="divide-y divide-[var(--tov-border-hairline)] text-[12.5px] max-h-[300px] overflow-y-auto">
                  {(aiPerf.details || []).filter((d: any) => !aiOnlyFail || !d.passed).map((d: any, i: number) => (
                    <div key={d.id || i} className="py-2 flex items-center justify-between gap-2">
                      <span className="truncate">{d.query}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${d.passed ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'}`}>
                        {d.passed ? 'PASS' : `FAIL (${(d.failed_fields || []).join(',')})`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {view === 'partners' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Chuyển đổi Quán ăn & Đối tác ({conversions?.total ?? 0} lượt / {days} ngày)</h2>
              {conversions?.direction_peak && (
                <span className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold">
                  Giờ cao điểm chỉ đường: {conversions.direction_peak.from}–{conversions.direction_peak.to}
                </span>
              )}
            </div>
            <div className="space-y-3">
              {[
                ['Chỉ đường Bản đồ (Maps)', 'maps', 'bg-[var(--tov-brand-primary)]'],
                ['GrabFood Deep-link', 'grabfood', 'bg-[var(--tov-herb)]'],
                ['ShopeeFood Deep-link', 'shopeefood', 'bg-[#EA580C]'],
                ['BeFood / Xanh SM / Khác', 'other', 'bg-[var(--tov-espresso)]'],
                ['Gọi điện đặt quán', 'phone', 'bg-[#6366F1]'],
              ].map(([name, key, bar]) => {
                const count = conversions?.buckets?.[key] ?? 0;
                const pct = conversions?.share?.[key] ?? 0;
                return (
                  <div key={String(key)} className="space-y-1">
                    <div className="flex justify-between text-[13px]">
                      <span className="font-semibold">{name}</span>
                      <strong className="tabular-nums">{count} lượt ({pct}%)</strong>
                    </div>
                    <div className="h-2.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                      <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {view === 'slotcap' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Giám sát Trần 1/3 Slot Tài trợ ({days} ngày)</h2>
              <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-bold">
                {capPct.toFixed(1)}% / {adsHealth?.cap_pct ?? 33.3}% · Vượt trần: {adsHealth?.lists_over_cap ?? 0}
              </span>
            </div>
            <div className="space-y-2">
              <div className="relative h-4 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                <div className="h-full bg-[var(--tov-herb)] rounded-full" style={{ width: `${Math.min(100, (capPct / 33.3) * 100).toFixed(1)}%` }} />
              </div>
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-[11.5px] sm:text-[12px] text-[var(--tov-text-muted)]">
                <span>0%</span>
                <span className="font-semibold text-[var(--tov-herb)]">Hiện tại: {capPct.toFixed(1)}% ({adsHealth?.sponsored_slots ?? 0}/{adsHealth?.slots ?? 0} slot)</span>
                <span className="font-semibold text-[var(--tov-brand-primary)]">Trần cứng: 33.3% (1/3)</span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px]">
              <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] min-w-0">
                <div className="text-[11px] text-[var(--tov-text-muted)]">CTR Tự nhiên</div>
                <div className="font-bold text-[18px] sm:text-[20px] tabular-nums truncate">{adsHealth?.organic_ctr_pct ?? 0}%</div>
              </div>
              <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] min-w-0">
                <div className="text-[11px] text-[var(--tov-text-muted)]">CTR Tài trợ</div>
                <div className="font-bold text-[18px] sm:text-[20px] tabular-nums truncate">{adsHealth?.sponsored_ctr_pct ?? 0}%</div>
              </div>
              <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] min-w-0">
                <div className="text-[11px] text-[var(--tov-text-muted)]">Chiến dịch Active</div>
                <div className="font-bold text-[18px] sm:text-[20px] tabular-nums truncate">{adsHealth?.active_campaigns ?? 0}</div>
              </div>
              <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] min-w-0">
                <div className="text-[11px] text-[var(--tov-text-muted)]">Doanh thu PayOS tháng</div>
                <div className="font-bold text-[16px] sm:text-[18px] tabular-nums truncate">{formatVnd(adsHealth?.revenue?.this_month_vnd || 0)}</div>
              </div>
            </div>
          </div>
        )}

        {view === 'events' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Live Event Explorer — 14 Standard Events ({eventsData?.total_stored ?? 0} tổng)</h2>
              <div className="flex items-center gap-2">
                {eventFilter && (
                  <button type="button" onClick={() => setEventFilter('')} className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer">
                    Bỏ lọc: {eventFilter} ✕
                  </button>
                )}
                {(eventsData?.recent || []).length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const header = 'id,name,platform,actor,ts';
                      const lines = (eventsData.recent || []).map((r: any) => [r.id || '', r.name || '', r.platform || '', r.actor || '', r.ts || ''].join(','));
                      const blob = new Blob(['\uFEFF' + [header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `analytics-events-${days}d.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                      toast('Đã xuất CSV danh sách sự kiện', 'herb');
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer"
                  >
                    ⬇ Xuất CSV
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-[12px]">
              {(eventsData?.catalog || []).map((ev: any) => (
                <button
                  key={ev.name}
                  type="button"
                  onClick={() => setEventFilter((prev) => (prev === ev.name ? '' : ev.name))}
                  className={`px-3 py-1.5 rounded-full border font-mono cursor-pointer ${
                    eventFilter === ev.name ? 'bg-[var(--tov-espresso)] text-white border-transparent' : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)]'
                  }`}
                >
                  {ev.name} · <strong>{ev.count}</strong>
                </button>
              ))}
            </div>
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[12px] max-h-[260px] overflow-y-auto">
              {(eventsData?.recent || []).map((r: any) => (
                <div key={r.id} className="py-2 flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[var(--tov-brand-primary)]">{r.name}</span>{' '}
                    <span className="text-[var(--tov-text-muted)]">({r.platform} · {r.actor})</span>
                  </div>
                  <span className="text-[var(--tov-text-muted)]">{r.ts ? new Date(r.ts).toLocaleString('vi-VN') : ''}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'b2g' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-editorial font-semibold text-[24px]">Du lịch & Bản đồ nhiệt Biên Hòa ({tourism?.period_days ?? 28} ngày)</h2>
                <p className="text-[12.5px] text-[var(--tov-herb)] font-medium mt-0.5">
                  ✓ Bảo mật ẩn danh nhóm (K = {tourism?.k_anonymity?.k ?? 50}): {tourism?.k_anonymity?.suppressed_cells ?? 0}/{tourism?.k_anonymity?.cells ?? 0} ô dưới ngưỡng đã bị ẩn.
                </p>
              </div>
              {tourism?.is_demo && <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-muted)]">Dữ liệu demo</span>}
            </div>
            {tourism?.kpis && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12.5px]">
                {Object.entries(tourism.kpis).slice(0, 4).map(([k, v]: [string, any]) => (
                  <div key={k} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                    <div className="text-[11px] font-semibold uppercase text-[var(--tov-text-muted)]">
                      {v?.label || TOURISM_KPI_LABELS[k] || k.replace(/_/g, ' ')}
                    </div>
                    <div className="font-editorial font-bold text-[22px] mt-0.5 tabular-nums">
                      {typeof v === 'object' ? (v?.value ?? 0).toLocaleString('vi-VN') : Number.isFinite(Number(v)) ? Number(v).toLocaleString('vi-VN') : String(v)}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {(tourism?.areas || []).map((a: any) => (
                <div
                  key={a.key}
                  className={`p-4 rounded-[16px] ${
                    a.suppressed
                      ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] border border-dashed border-[var(--tov-border-strong)]'
                      : (a.value || 0) > 20000
                        ? 'bg-[var(--tov-brand-primary)] text-white'
                        : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                  }`}
                >
                  <div className="font-editorial font-semibold text-[18px]">{a.label}</div>
                  <div className="text-[12.5px] opacity-90 mt-0.5">
                    {a.suppressed ? 'Ẩn theo k-anonymity (< 50 người)' : `${Number(a.value).toLocaleString('vi-VN')} tương tác · ${Number(a.contributors).toLocaleString('vi-VN')} người`}
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                <div className="text-[11px] font-bold uppercase text-[var(--tov-text-muted)]">Top Đặc sản thu hút du khách</div>
                {(tourism?.top_dishes || []).map((d: any) => (
                  <div key={d.key} className="flex justify-between">
                    <span className="font-medium">{d.label}</span>
                    <span className="font-semibold tabular-nums">{d.suppressed ? 'Ẩn (< 50)' : Number(d.value).toLocaleString('vi-VN')}</span>
                  </div>
                ))}
              </div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                <div className="text-[11px] font-bold uppercase text-[var(--tov-text-muted)]">Ngôn ngữ khách quốc tế (Dịch thực đơn)</div>
                {(tourism?.languages || []).map((l: any) => (
                  <div key={l.key} className="flex justify-between">
                    <span className="font-medium">{l.label}</span>
                    <span className="font-semibold tabular-nums">{l.suppressed ? 'Ẩn (< 50)' : `${l.pct}% (${Number(l.value).toLocaleString('vi-VN')} phiên)`}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {view === 'fmcg' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Tài trợ Công thức Nhãn hàng FMCG ({fmcgData?.total ?? 0})</h2>
              <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-muted)]">
                CTR TB: {fmcgData?.summary?.ctr_pct ?? 0}%{fmcgData?.is_demo ? ' · Dữ liệu demo' : ''}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {(fmcgData?.items || []).map((c: any) => (
                <div key={c.id} className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10.5px] font-semibold">
                        Tài trợ · {c.status === 'active' ? 'Đang chạy' : 'Tạm dừng'}
                      </span>
                      <span className="text-[11px] text-[var(--tov-text-muted)]">{c.id}</span>
                    </div>
                    <div className="font-semibold text-[14px]">{c.title}</div>
                    <div className="text-[12px] text-[var(--tov-text-muted)]">{c.placements}</div>
                    <div className="text-[12px] text-[var(--tov-herb)] font-medium">
                      {Number(c.impressions || 0).toLocaleString('vi-VN')} hiển thị · CTR {c.ctr_pct ?? 0}% · {Number(c.add_to_cart || 0).toLocaleString('vi-VN')} thêm giỏ chợ
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const next = c.status === 'active' ? 'paused' : 'active';
                        await apiPost(`/enterprise/brand-campaigns/${encodeURIComponent(c.id)}/status`, { status: next });
                        toast(`Đã ${next === 'active' ? 'kích hoạt' : 'tạm dừng'} chiến dịch ${c.brand}`, 'herb');
                        await loadAll(days, eventFilter);
                      } catch (e) {
                        toast((e as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className={`w-full py-2 rounded-full text-[12px] font-semibold cursor-pointer ${
                      c.status === 'active' ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)]' : 'bg-[var(--tov-herb)] text-white'
                    }`}
                  >
                    {c.status === 'active' ? 'Tạm dừng chiến dịch' : 'Kích hoạt lại'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
