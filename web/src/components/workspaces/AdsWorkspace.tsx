import React, { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPatch, apiPost, formatVnd, setAuthToken } from '../../lib/api';
import { dishImageUrl } from '../../lib/imageMap';
import { useAppUi } from '../../lib/i18n';
import { AuthConfig, AuthPanel } from '../AuthModal';

type AdsView = 'overview' | 'campaigns' | 'wizard' | 'fraud' | 'billing';

const NAV: Array<{ id: AdsView; label: string }> = [
  { id: 'overview', label: 'Tổng quan ROAS & Trần 1/3' },
  { id: 'campaigns', label: 'Danh sách Chiến dịch' },
  { id: 'wizard', label: 'Tạo Chiến dịch (4 bước)' },
  { id: 'fraud', label: 'Chống Gian lận Click' },
  { id: 'billing', label: 'Ví VietQR Sandbox & Hóa đơn' },
];

const ADS_ROLES = new Set(['merchant', 'merchant_owner', 'merchant_staff', 'admin', 'super_admin']);

export function AdsWorkspace() {
  const { toast } = useAppUi();
  const [view, setView] = useState<AdsView>('overview');
  const [authMe, setAuthMe] = useState<{ id?: string; role?: string; guest?: boolean } | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Real M7 data
  const [overview, setOverview] = useState<any>(null);
  const [account, setAccount] = useState<any>(null);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [builder, setBuilder] = useState<any>(null);
  const [invoicesData, setInvoicesData] = useState<any>(null);
  const [fraudCampaignId, setFraudCampaignId] = useState<string>('');
  const [fraudDetail, setFraudDetail] = useState<any>(null);
  const [fraudLogsData, setFraudLogsData] = useState<any>(null);

  // Wizard state (real M7 schema)
  const [wizStep, setWizStep] = useState(1);
  const [wizDishKey, setWizDishKey] = useState(''); // `${place_id}::${dish_id}`
  const [wizTitle, setWizTitle] = useState('');
  const [wizRadius, setWizRadius] = useState(3000);
  const [wizSlots, setWizSlots] = useState<string[]>(['lunch', 'dinner']);
  const [wizWeather, setWizWeather] = useState<string[]>(['rain_cool']);
  const [wizPlan, setWizPlan] = useState<'ctx30' | 'cpa_daily'>('ctx30');
  const [wizDays, setWizDays] = useState(30);
  const [wizDailyBudget, setWizDailyBudget] = useState(50000);
  const [livePreview, setLivePreview] = useState<any>(null);
  const [editingCmp, setEditingCmp] = useState<{ id: string; radius_m: number; budget_vnd: number } | null>(null);

  // Topup state
  const [topupCampaignId, setTopupCampaignId] = useState('');
  const [topupAmount, setTopupAmount] = useState(500000);
  const [activeQr, setActiveQr] = useState<any>(null);

  const canAccess = Boolean(authMe && !authMe.guest && authMe.role && ADS_ROLES.has(authMe.role));

  const loadAll = useCallback(async () => {
    setAuthLoading(true);
    try {
      const [me, cfg] = await Promise.all([
        apiGet<{ id?: string; role?: string; guest?: boolean }>('/auth/me').catch(() => null),
        apiGet<AuthConfig>('/auth/config').catch(() => null),
      ]);
      setAuthMe(me);
      if (cfg) setAuthConfig(cfg);
      if (me && !me.guest && me.role && ADS_ROLES.has(me.role)) {
        const [ov, acc, cmp, bld, inv] = await Promise.all([
          apiGet<any>('/ads/overview').catch(() => null),
          apiGet<any>('/ads/account').catch(() => null),
          apiGet<any>('/ads/campaigns').catch(() => null),
          apiGet<any>('/ads/campaigns/builder').catch(() => null),
          apiGet<any>('/ads/payments/invoices').catch(() => null),
        ]);
        if (ov) setOverview(ov);
        if (acc) setAccount(acc);
        const list = cmp?.items || [];
        setCampaigns(list);
        if (list[0]?.id) {
          setTopupCampaignId((prev) => prev || acc?.default_campaign_id || list[0].id);
          setFraudCampaignId((prev) => prev || list[0].id);
        }
        if (bld) {
          setBuilder(bld);
          const first = (bld.dishes || []).find((d: any) => d.eligible) || bld.dishes?.[0];
          if (first) setWizDishKey((prev) => prev || `${first.place_id}::${first.dish_id}`);
        }
        if (inv) setInvoicesData(inv);
      }
    } catch {
      setAuthMe(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!canAccess || !fraudCampaignId) return;
    apiGet<any>(`/ads/campaigns/${encodeURIComponent(fraudCampaignId)}/analytics`)
      .then((d) => setFraudDetail(d))
      .catch(() => setFraudDetail(null));
  }, [canAccess, fraudCampaignId]);

  useEffect(() => {
    if (!canAccess || view !== 'fraud') return;
    apiGet<any>('/ads/campaigns/fraud-logs')
      .then((d) => setFraudLogsData(d))
      .catch(() => setFraudLogsData(null));
  }, [canAccess, view, fraudCampaignId]);

  const handleQuickMerchantLogin = async () => {
    setBusy(true);
    try {
      const r = await apiPost<{ dev_code?: string }>('/auth/otp/request', { phone: '0900000002' });
      if (!r.dev_code) {
        toast('Không ở chế độ OTP Sandbox', 'danger');
        return;
      }
      const v = await apiPost<{ access_token?: string }>('/auth/otp/verify', { phone: '0900000002', code: r.dev_code });
      if (v.access_token) setAuthToken(v.access_token);
      await loadAll();
      toast('Đã đăng nhập Chủ quán Sandbox (0900000002) để quản lý Quảng bá', 'herb');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const eligibleDishes: any[] = builder?.dishes || [];
  const selectedDish = eligibleDishes.find((d) => `${d.place_id}::${d.dish_id}` === wizDishKey) || eligibleDishes.find((d) => d.eligible) || null;

  useEffect(() => {
    if (!canAccess || view !== 'wizard' || !selectedDish) return;
    let alive = true;
    apiPost<any>('/ads/campaigns/builder', {
      place_id: selectedDish.place_id,
      dish_id: selectedDish.dish_id,
      radius_m: wizRadius,
      meal_slots: wizSlots,
      weather: wizWeather,
      plan: wizPlan,
      days: wizDays,
      daily_budget_vnd: wizPlan === 'cpa_daily' ? wizDailyBudget : undefined,
    })
      .then((res) => { if (alive) setLivePreview(res); })
      .catch(() => {});
    return () => { alive = false; };
  }, [canAccess, view, selectedDish?.place_id, selectedDish?.dish_id, wizRadius, wizSlots, wizWeather, wizPlan, wizDays, wizDailyBudget]);

  const launchCampaign = async () => {
    if (!selectedDish) {
      toast('Chưa có món đủ điều kiện quảng bá', 'danger');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<any>('/ads/campaigns/builder/submit', {
        place_id: selectedDish.place_id,
        dish_id: selectedDish.dish_id,
        title: wizTitle.trim() || `${selectedDish.name} · ${(wizRadius / 1000).toFixed(1)}km`,
        radius_m: wizRadius,
        meal_slots: wizSlots,
        weather: wizWeather,
        plan: wizPlan,
        days: wizDays,
        daily_budget_vnd: wizPlan === 'cpa_daily' ? wizDailyBudget : undefined,
      });
      toast(res.review || 'Đã gửi chiến dịch chờ duyệt M9!', 'herb');
      setWizStep(1);
      setWizTitle('');
      setView('campaigns');
      await loadAll();
    } catch (e) {
      toast((e as Error).message || 'Không thể gửi chiến dịch', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTopup = async () => {
    const targetCmp = topupCampaignId || campaigns[0]?.id;
    if (!targetCmp) {
      toast('Cần có ít nhất 1 chiến dịch để nạp tiền', 'danger');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<any>('/ads/payments/topup', {
        campaign_id: targetCmp,
        amount_vnd: topupAmount,
      });
      setActiveQr(res);
      toast(`Đã tạo mã VietQR EMVCo ${res.invoice?.number || ''} (${formatVnd(topupAmount)}) — chưa có tiền thật chuyển`, 'herb');
      await loadAll();
    } catch (e) {
      toast((e as Error).message || 'Lỗi tạo hóa đơn VietQR', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleSandboxConfirm = async (invId: string) => {
    setBusy(true);
    try {
      const res = await apiPost<any>(`/ads/payments/invoices/${encodeURIComponent(invId)}/sandbox-confirm`, {});
      toast(res.message || 'Đã xác nhận Sandbox (money_moved: false)', 'herb');
      if (activeQr?.invoice?.id === invId) setActiveQr(null);
      await loadAll();
    } catch (e) {
      toast((e as Error).message || 'Không thể xác nhận Sandbox', 'danger');
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div className="p-8 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center text-[14px] text-[var(--tov-text-muted)]">
        Đang tải Cổng Quảng bá (M7)...
      </div>
    );
  }

  if (!canAccess) {
    return (
      <div className="max-w-[580px] mx-auto p-7 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
        <AuthPanel
          defaultTab="login"
          defaultAccountType="merchant"
          title="Đăng nhập Chủ quán / Quản trị để quản lý Quảng cáo"
          subtitle={`Phiên hiện tại là ${authMe?.role || 'guest'}. Chỉ tài khoản Chủ quán hoặc Quản trị viên mới được tạo chiến dịch và xem báo cáo ROAS.`}
          onSuccess={() => loadAll()}
        />
        {authConfig?.otp_sandbox && (
          <div className="pt-3 border-t border-[var(--tov-border-hairline)]">
            <button
              type="button"
              disabled={busy}
              onClick={handleQuickMerchantLogin}
              className="w-full py-2.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            >
              ⚡ Đăng nhập Chủ quán Sandbox (0900000002)
            </button>
          </div>
        )}
      </div>
    );
  }

  const invoices: any[] = invoicesData?.items || [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-6 items-start">
      <aside className="p-3 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
        <div className="hidden lg:flex items-center justify-between px-3 py-2">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
            QUẢNG BÁ · LIVE API
          </span>
          {overview?.is_demo && (
            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px] font-semibold text-[var(--tov-text-muted)]">
              Dữ liệu demo
            </span>
          )}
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
        {view === 'overview' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
              {[
                ['ROAS Ước tính', overview?.kpis?.roas ? `${overview.kpis.roas}x` : '—', `CTR ${overview?.kpis?.ctr_pct ?? 0}% · ${overview?.kpis?.clicks ?? 0} click`],
                ['Chiến dịch đang chạy', `${overview?.counts?.active ?? 0}/${overview?.counts?.total ?? 0}`, `${overview?.counts?.pending_review ?? 0} chờ duyệt M9`],
                ['Số dư thật', overview?.balance?.real_vnd ? formatVnd(overview.balance.real_vnd) : '0đ', 'Chỉ cộng qua PayOS webhook'],
                ['Tín dụng Sandbox', overview?.balance?.sandbox_vnd ? formatVnd(overview.balance.sandbox_vnd) : '0đ', 'Mô phỏng · không tiền thật'],
              ].map(([k, v, sub]) => (
                <div key={String(k)} className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">{k}</div>
                  <div className="font-editorial font-semibold text-[26px] mt-1 tabular-nums">{v}</div>
                  <div className="text-[12px] text-[var(--tov-herb)] mt-1">{sub}</div>
                </div>
              ))}
            </div>

            {overview?.performance?.length > 0 && (
              <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-editorial font-semibold text-[20px]">Hiệu suất CTR theo Khung giờ & Thời tiết</h3>
                  <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Tài khoản: {overview?.account?.name}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {overview.performance.map((p: any) => (
                    <div key={p.key} className="space-y-1">
                      <div className="flex justify-between text-[12.5px]">
                        <span className="font-medium">{p.label} ({p.impressions} hiển thị)</span>
                        <span className="font-semibold tabular-nums text-[var(--tov-brand-primary)]">CTR {p.ctr_pct}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                        <div className="h-full rounded-full bg-[var(--tov-brand-primary)]" style={{ width: `${p.index}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="p-5 rounded-[22px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 text-[13px] text-[var(--tov-herb)] space-y-1.5 font-medium">
              <div>✓ Mọi thẻ quảng bá bắt buộc mang nhãn “{overview?.policy?.badge_required || 'Tài trợ'}” rõ ràng.</div>
              <div>✓ Tuân thủ trần tối đa {overview?.policy?.max_sponsored_ratio || '1/3'} slot gợi ý tài trợ.</div>
              <div>✓ Lọc cứng dị ứng Lá Guard 100% — tự ẩn với người dùng dị ứng thành phần món.</div>
            </div>
          </div>
        )}

        {view === 'campaigns' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial font-semibold text-[24px]">Danh sách Chiến dịch ({campaigns.length})</h2>
              <button
                type="button"
                onClick={() => setView('wizard')}
                className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
              >
                + Tạo chiến dịch
              </button>
            </div>
            {campaigns.length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)]">
                Chưa có chiến dịch quảng bá nào. Bấm "+ Tạo chiến dịch" để khởi tạo chiến dịch tuân thủ trần 1/3 & Lá Guard.
              </p>
            ) : campaigns.map((c) => (
              <div key={c.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[14.5px] flex flex-wrap items-center gap-2">
                      <span>{c.title}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px]">{c.status_label}</span>
                    </div>
                    <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
                      {c.dish_name} · {c.place_name} · Bán kính {(c.radius_m / 1000).toFixed(1)}km · {c.impressions} hiển thị · {c.clicks} click (CTR {c.ctr_pct}%) · Số dư: {formatVnd(c.balance_vnd)} {c.sandbox_credit_vnd > 0 ? `+ ${formatVnd(c.sandbox_credit_vnd)} Sandbox` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setEditingCmp(
                          editingCmp?.id === c.id
                            ? null
                            : { id: c.id, radius_m: c.radius_m || 3000, budget_vnd: c.budget_vnd || 50000 }
                        )
                      }
                      className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                    >
                      {editingCmp?.id === c.id ? 'Đóng' : 'Sửa'}
                    </button>
                    {c.can_pause && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPost(`/ads/campaigns/${encodeURIComponent(c.id)}/pause`, {});
                            toast('Đã tạm dừng chiến dịch', 'espresso');
                            await loadAll();
                          } catch (e) {
                            toast((e as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                      >
                        Tạm dừng
                      </button>
                    )}
                    {c.can_resume && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPost(`/ads/campaigns/${encodeURIComponent(c.id)}/resume`, {});
                            toast('Đã chạy lại chiến dịch', 'herb');
                            await loadAll();
                          } catch (e) {
                            toast((e as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer"
                      >
                        Chạy lại
                      </button>
                    )}
                  </div>
                </div>
                {editingCmp && editingCmp.id === c.id && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setBusy(true);
                      try {
                        await apiPatch(`/ads/campaigns/${encodeURIComponent(c.id)}`, {
                          radius_m: editingCmp.radius_m,
                          budget_vnd: editingCmp.budget_vnd,
                        });
                        toast('Đã cập nhật bán kính & ngân sách chiến dịch', 'herb');
                        setEditingCmp(null);
                        await loadAll();
                      } catch (err) {
                        toast((err as Error).message || 'Không cập nhật được chiến dịch', 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="pt-2.5 border-t border-[var(--tov-border-hairline)] flex flex-wrap items-center gap-2 text-[12.5px]"
                  >
                    <label className="flex items-center gap-1.5">
                      <span className="text-[var(--tov-text-muted)]">Bán kính (m):</span>
                      <input type="number" min={1000} max={5000} step={500} value={editingCmp.radius_m} onChange={(e) => setEditingCmp({ ...editingCmp, radius_m: Number(e.target.value) })} className="w-24 px-2.5 py-1 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span className="text-[var(--tov-text-muted)]">Tổng ngân sách chiến dịch (đ):</span>
                      <input type="number" min={20000} max={100000000} step={10000} value={editingCmp.budget_vnd} onChange={(e) => setEditingCmp({ ...editingCmp, budget_vnd: Number(e.target.value) })} className="w-32 px-2.5 py-1 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                    </label>
                    <button type="submit" disabled={busy} className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white font-semibold cursor-pointer">
                      Lưu thay đổi
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}

        {view === 'wizard' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
              WIZARD TẠO CHIẾN DỊCH (LIVE BUILDER) · BƯỚC {wizStep}/4
            </div>
            {wizStep === 1 && (
              <div className="space-y-3">
                <h2 className="font-editorial font-semibold text-[24px]">Bước 1: Chọn món đủ điều kiện từ thực đơn quán ({eligibleDishes.length})</h2>
                <select
                  value={wizDishKey}
                  onChange={(e) => setWizDishKey(e.target.value)}
                  className="w-full px-4 py-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
                >
                  {eligibleDishes.map((d) => (
                    <option key={`${d.place_id}::${d.dish_id}`} value={`${d.place_id}::${d.dish_id}`} disabled={!d.eligible}>
                      {d.name} · {d.place_name} ({formatVnd(d.price_vnd)}) {d.eligible ? '✓' : `— ${d.reason}`}
                    </option>
                  ))}
                </select>
                <input
                  value={wizTitle}
                  onChange={(e) => setWizTitle(e.target.value)}
                  placeholder="Tên chiến dịch tùy chọn (vd: Phở nóng ngày mưa Biên Hòa)..."
                  className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                />
              </div>
            )}
            {wizStep === 2 && (
              <div className="space-y-4">
                <h2 className="font-editorial font-semibold text-[24px]">Bước 2: Bán kính, Khung giờ & Thời tiết</h2>
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">
                    Bán kính phục vụ: {(wizRadius / 1000).toFixed(1)} km
                  </label>
                  <input type="range" min={1000} max={5000} step={500} value={wizRadius} onChange={(e) => setWizRadius(Number(e.target.value))} className="w-full" />
                </div>
                <div>
                  <div className="text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1.5">Khung giờ bữa ăn</div>
                  <div className="flex flex-wrap gap-2">
                    {(builder?.options?.meal_slots || []).map((s: any) => {
                      const on = wizSlots.includes(s.key);
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => setWizSlots((p) => (p.includes(s.key) ? (p.length > 1 ? p.filter((x) => x !== s.key) : p) : [...p, s.key]))}
                          className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer ${on ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]'}`}
                        >
                          {s.label} ({s.hours})
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1.5">Ngữ cảnh thời tiết</div>
                  <div className="flex flex-wrap gap-2">
                    {(builder?.options?.weather || []).map((w: any) => {
                      const on = wizWeather.includes(w.key);
                      return (
                        <button
                          key={w.key}
                          type="button"
                          onClick={() => setWizWeather((p) => (p.includes(w.key) ? (p.length > 1 ? p.filter((x) => x !== w.key) : p) : [...p, w.key]))}
                          className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer ${on ? 'bg-[var(--tov-brand-primary)] text-white' : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]'}`}
                        >
                          {w.emoji} {w.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
            {wizStep === 3 && (
              <div className="space-y-4">
                <h2 className="font-editorial font-semibold text-[24px]">Bước 3: Chọn Gói Ngân sách</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(builder?.options?.plans || []).map((pl: any) => (
                    <button
                      key={pl.key}
                      type="button"
                      onClick={() => setWizPlan(pl.key)}
                      className={`p-4 rounded-[18px] text-left border cursor-pointer ${wizPlan === pl.key ? 'border-[var(--tov-brand-primary)] bg-[var(--tov-brand-soft)]/50' : 'border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)]'}`}
                    >
                      <div className="text-[11px] font-bold uppercase text-[var(--tov-brand-primary)]">{pl.tag}</div>
                      <div className="font-semibold text-[15px] mt-0.5">{pl.name}</div>
                      <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-1">{pl.note}</div>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {wizPlan === 'ctx30' ? (
                    <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                      <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Thời lượng gói cố định</div>
                      <div className="font-semibold mt-0.5">30 ngày liên tục (Gói ngữ cảnh trọn kỳ)</div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">Thời lượng chiến dịch (7 – 30 ngày)</label>
                      <input type="number" min={7} max={30} value={wizDays} onChange={(e) => setWizDays(Math.max(7, Math.min(30, Number(e.target.value) || 30)))} className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]" />
                    </div>
                  )}
                  {wizPlan === 'cpa_daily' && (
                    <div>
                      <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">Trần ngân sách ngày (20.000đ – 1.000.000đ)</label>
                      <input type="number" step={10000} min={20000} max={1000000} value={wizDailyBudget} onChange={(e) => setWizDailyBudget(Number(e.target.value))} className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]" />
                    </div>
                  )}
                </div>
                {livePreview?.quote && (
                  <div className="p-3.5 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12.5px] flex flex-wrap gap-x-4 gap-y-1 font-medium">
                    <span>Dự toán gói: <strong>{formatVnd(livePreview.quote.total_vnd)}</strong></span>
                    {livePreview.quote.ref_cpa_vnd ? <span>CPA tham chiếu: <strong>{formatVnd(livePreview.quote.ref_cpa_vnd)}</strong></span> : null}
                    {livePreview.quote.est_actions_per_day ? <span>Ước tính: <strong>~{livePreview.quote.est_actions_per_day} lượt/ngày</strong></span> : null}
                  </div>
                )}
              </div>
            )}
            {wizStep === 4 && (
              <div className="space-y-4">
                <h2 className="font-editorial font-semibold text-[24px]">Bước 4: Xem trước thẻ “Tài trợ” & Gửi duyệt M9</h2>
                <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-5 items-start">
                  <div className="p-3 rounded-[20px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                    <div className="relative aspect-[4/3] rounded-[14px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                      <img src={dishImageUrl(selectedDish?.img_key || '298')} alt={selectedDish?.name || 'Món ăn'} className="w-full h-full object-cover" />
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-[8px] bg-black/75 text-white text-[10.5px] font-semibold">Tài trợ</span>
                    </div>
                    <div className="px-0.5">
                      <div className="font-semibold text-[14px] truncate">{wizTitle.trim() || selectedDish?.name}</div>
                      <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                        {selectedDish?.place_name} · {(wizRadius / 1000).toFixed(1)}km · {formatVnd(selectedDish?.price_vnd)}
                      </div>
                    </div>
                  </div>
                  <div className="p-4 rounded-[18px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 text-[var(--tov-herb)] text-[13px] space-y-1.5 font-medium">
                    <div className="font-bold text-[11.5px] uppercase tracking-[0.08em]">Checklist tuân thủ từ Server M7 (trực tiếp cho món đã chọn)</div>
                    {(livePreview?.checks || builder?.checks || []).map((ck: any) => (
                      <div key={ck.key} className={ck.ok ? '' : 'text-[var(--tov-danger)] font-semibold'}>{ck.ok ? '✓' : '✕'} {ck.label}</div>
                    ))}
                    {livePreview?.quote?.total_vnd ? (
                      <div className="pt-2 mt-2 border-t border-[var(--tov-herb)]/20 text-[12.5px]">
                        Tổng dự toán ({wizDays} ngày): <strong>{formatVnd(livePreview.quote.total_vnd)}</strong>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
            <div className="flex justify-between pt-2">
              <button type="button" disabled={wizStep === 1} onClick={() => setWizStep((s) => s - 1)} className="px-4 py-2 rounded-full border border-[var(--tov-border-hairline)] text-[13px] disabled:opacity-40 cursor-pointer">← Quay lại</button>
              {wizStep < 4 ? (
                <button
                  type="button"
                  disabled={wizStep === 1 && !selectedDish?.eligible}
                  onClick={() => setWizStep((s) => s + 1)}
                  className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-40"
                >
                  Tiếp tục →
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy || !selectedDish?.eligible || (livePreview && livePreview.ready === false)}
                  onClick={launchCampaign}
                  className="px-5 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Gửi duyệt chiến dịch ✓
                </button>
              )}
            </div>
          </div>
        )}

        {view === 'fraud' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Chống Gian lận Click (60s Cooldown Guard)</h2>
              <select
                value={fraudCampaignId}
                onChange={(e) => setFraudCampaignId(e.target.value)}
                className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold"
              >
                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.id})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="p-4 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]">
                <div className="text-[11px] font-bold uppercase">Click hợp lệ chiến dịch</div>
                <div className="font-editorial font-bold text-[28px] mt-0.5 tabular-nums">{fraudDetail?.anti_fraud?.valid_clicks ?? 0}</div>
                <div className="text-[12px]">CTR {fraudDetail?.metrics?.ctr_pct ?? 0}% · {fraudDetail?.metrics?.conversions ?? 0} chuyển đổi</div>
              </div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]">
                <div className="text-[11px] font-bold uppercase">Click trùng lặp bị lọc</div>
                <div className="font-editorial font-bold text-[28px] mt-0.5 tabular-nums">{fraudDetail?.anti_fraud?.filtered_fraud_clicks ?? account?.anti_fraud?.filtered_fraud_clicks ?? 0}</div>
                <div className="text-[12px]">Cửa sổ chặn {fraudDetail?.anti_fraud?.cooldown_window_seconds ?? 60} giây / thiết bị</div>
              </div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                <div className="text-[11px] font-bold uppercase text-[var(--tov-text-muted)]">Tổng lọc toàn tài khoản</div>
                <div className="font-editorial font-bold text-[28px] mt-0.5 tabular-nums">{account?.anti_fraud?.filtered_fraud_clicks ?? 0}</div>
                <div className="text-[12px] text-[var(--tov-herb)]">Không tính phí click lặp lại</div>
              </div>
            </div>
            <p className="text-[13px] text-[var(--tov-text-secondary)]">
              {fraudDetail?.anti_fraud?.rule || 'Click lặp lại từ cùng thiết bị trong 60 giây tự động bị loại và không bị trừ ngân sách.'}
            </p>
            <div className="space-y-2.5 pt-2 border-t border-[var(--tov-border-hairline)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                  Nhật ký click bị chặn thực tế ({fraudLogsData?.logs?.length ?? 0})
                </div>
                {fraudLogsData?.summary && (
                  <span className="text-[12px] text-[var(--tov-text-secondary)] tabular-nums">
                    Đã sàng lọc {fraudLogsData.summary.total_clicks_screened ?? 0} lượt · Tỷ lệ chặn {fraudLogsData.summary.fraud_rate_pct ?? 0}%
                  </span>
                )}
              </div>
              {!fraudLogsData?.logs?.length ? (
                <p className="text-[13px] text-[var(--tov-text-muted)] py-2">
                  Chưa ghi nhận lượt click bất thường nào trong các chiến dịch của bạn.
                </p>
              ) : (
                <div className="divide-y divide-[var(--tov-border-hairline)] rounded-[14px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)]">
                  {fraudLogsData.logs.slice(0, 20).map((log: any, idx: number) => (
                    <div key={log.id || `${log.campaign_id}-${idx}`} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                      <div className="min-w-0">
                        <span className="font-semibold">{log.campaign_id}</span>
                        <span className="text-[var(--tov-text-muted)] ml-2">· {log.reason || 'Click trùng lặp trong cửa sổ 60s'}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[11.5px] text-[var(--tov-text-muted)] tabular-nums">
                        {log.device_id && <span>Thiết bị: {String(log.device_id).slice(0, 14)}</span>}
                        {log.timestamp && <span>{new Date(log.timestamp).toLocaleString('vi-VN')}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'billing' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                VIETQR EMVCO · {invoicesData?.payos_configured ? 'PAYOS LIVE' : 'SANDBOX — KHÔNG TRỪ TIỀN THẬT'}
              </div>
              <h2 className="font-editorial font-semibold text-[24px] mt-0.5">Nạp Ví Quảng bá & Hóa đơn điện tử</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[210px_1fr] gap-5 items-center p-4 rounded-[20px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
              <div className={`p-3 rounded-[16px] border flex flex-col items-center gap-2 mx-auto ${activeQr?.qr?.image ? 'bg-white border-[#EBEBED]' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}>
                {activeQr?.qr?.image ? (
                  <img src={activeQr.qr.image} alt="Mã VietQR EMVCo thật" className="w-[160px] h-[160px]" />
                ) : (
                  <div className="w-[160px] h-[160px] flex items-center justify-center text-center text-[12px] text-[var(--tov-text-muted)] px-3 bg-[var(--tov-bg-elevated)] rounded-[12px]">
                    Chọn chiến dịch & mệnh giá rồi bấm “Tạo mã VietQR” để sinh QR chuẩn EMVCo
                  </div>
                )}
                <span className="text-[10.5px] font-bold text-[#E8452C]">
                  {activeQr?.qr?.bank_name || 'VietQR NAPAS 247'} · {formatVnd(activeQr?.qr?.amount_vnd || topupAmount)}
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">Chiến dịch nhận nạp</label>
                  <select
                    value={topupCampaignId}
                    onChange={(e) => setTopupCampaignId(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                  >
                    {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.id})</option>)}
                  </select>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[200000, 500000, 1000000, 1500000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTopupAmount(amt)}
                      className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border cursor-pointer ${
                        topupAmount === amt ? 'bg-[var(--tov-espresso)] text-white border-transparent' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'
                      }`}
                    >
                      {formatVnd(amt)}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCreateTopup}
                    className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Tạo mã VietQR {formatVnd(topupAmount)}
                  </button>
                  {activeQr?.invoice?.id && activeQr?.sandbox_available && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSandboxConfirm(activeQr.invoice.id)}
                      className="px-5 py-2.5 rounded-full bg-[var(--tov-herb)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Xác nhận Sandbox (money_moved: false)
                    </button>
                  )}
                </div>
                {activeQr?.qr && (
                  <div className="text-[12px] text-[var(--tov-text-secondary)] space-y-0.5">
                    <div><strong>STK:</strong> {activeQr.qr.account_number} · {activeQr.qr.account_holder} ({activeQr.qr.bank_name})</div>
                    <div><strong>Nội dung CK:</strong> <code>{activeQr.qr.memo}</code></div>
                    <div className="text-[var(--tov-herb)]">{activeQr.note}</div>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                Lịch sử hóa đơn ({invoices.length})
              </div>
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {invoices.length === 0 ? (
                  <p className="py-4 text-[13px] text-[var(--tov-text-muted)]">Chưa có hóa đơn nạp tiền nào.</p>
                ) : invoices.map((inv) => (
                  <div key={inv.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div>
                      <span className="font-semibold">{inv.number || inv.id}</span>
                      <span className="text-[var(--tov-text-muted)] ml-2">· {inv.label}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold tabular-nums">{formatVnd(inv.amount_vnd)}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold">{inv.status_label}</span>
                      {inv.status === 'PENDING_PAYMENT' && inv.qr && (
                        <button
                          type="button"
                          onClick={() => setActiveQr({ invoice: inv, qr: inv.qr, sandbox_available: invoicesData?.sandbox_available, note: 'Mã VietQR của hóa đơn đang chờ thanh toán' })}
                          className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold cursor-pointer"
                        >
                          Xem QR
                        </button>
                      )}
                      {inv.status === 'PENDING_PAYMENT' && invoicesData?.sandbox_available && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSandboxConfirm(inv.id)}
                          className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Xác nhận Sandbox
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
