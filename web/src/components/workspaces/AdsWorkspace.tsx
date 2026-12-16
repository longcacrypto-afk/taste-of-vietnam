import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, formatVnd } from '../../lib/api';
import { dishImageUrl } from '../../lib/imageMap';

type AdsView = 'overview' | 'campaigns' | 'wizard' | 'fraud' | 'billing';

const NAV: Array<{ id: AdsView; label: string }> = [
  { id: 'overview', label: 'Tổng quan ROAS & Trần 1/3' },
  { id: 'campaigns', label: 'Danh sách Chiến dịch' },
  { id: 'wizard', label: 'Tạo Chiến dịch (4 bước)' },
  { id: 'fraud', label: 'Chống Gian lận Click' },
  { id: 'billing', label: 'Ví VietQR Sandbox & Hóa đơn' },
];

export function AdsWorkspace() {
  const [view, setView] = useState<AdsView>('overview');
  const [campaigns, setCampaigns] = useState([
    { id: 'c1', name: 'Phở nóng buổi sáng mát trời · 2.5km', budget: 100000, clicks: 264, status: 'running' },
    { id: 'c2', name: 'Cơm trưa văn phòng Biên Hòa', budget: 80000, clicks: 220, status: 'running' },
    { id: 'c3', name: 'Cuối tuần gia đình có máy lạnh', budget: 120000, clicks: 96, status: 'paused' },
  ]);
  const [wizStep, setWizStep] = useState(1);
  const [wizDish, setWizDish] = useState('Phở Bò Tái Nạm Hà Nội');
  const [wizWeather, setWizWeather] = useState('Trời mát < 28°C hoặc mưa');
  const [wizRadius, setWizRadius] = useState('2.5 km');
  const [wizBudget, setWizBudget] = useState(100000);
  const [topupAmount, setTopupAmount] = useState(500000);
  const [topupMsg, setTopupMsg] = useState<string | null>(null);
  const [invoices, setInvoices] = useState([
    { id: 'INV-2026-014', date: '15/12/2026', amount: 1000000, status: 'Sandbox (Mô phỏng)' },
    { id: 'INV-2026-009', date: '08/12/2026', amount: 1000000, status: 'Sandbox (Mô phỏng)' },
  ]);
  const [liveSynced, setLiveSynced] = useState(false);

  useEffect(() => {
    Promise.all([
      apiGet<{ items?: Array<{ id: string; name?: string; title?: string; daily_budget_vnd?: number; clicks?: number; status?: string }>; campaigns?: Array<{ id: string; name?: string; title?: string; daily_budget_vnd?: number; clicks?: number; status?: string }> }>('/ads/campaigns').catch(() => null),
      apiGet<{ items?: Array<{ id: string; created_at?: string; amount_vnd?: number; status?: string }>; invoices?: Array<{ id: string; created_at?: string; amount_vnd?: number; status?: string }> }>('/ads/payments/invoices').catch(() => null),
    ]).then(([campRes, invRes]) => {
      const list = campRes?.items || campRes?.campaigns || [];
      if (list.length) {
        setLiveSynced(true);
        setCampaigns(
          list.map((c) => ({
            id: c.id,
            name: c.name || c.title || 'Chiến dịch quảng bá',
            budget: c.daily_budget_vnd || 100000,
            clicks: c.clicks || 0,
            status: c.status === 'active' || c.status === 'running' ? 'running' : 'paused',
          }))
        );
      }
      const invs = invRes?.items || invRes?.invoices || [];
      if (invs.length) {
        setLiveSynced(true);
        setInvoices(
          invs.map((inv) => ({
            id: inv.id,
            date: inv.created_at ? new Date(inv.created_at).toLocaleDateString('vi-VN') : 'Hôm nay',
            amount: inv.amount_vnd || 500000,
            status: inv.status || 'Sandbox (Mô phỏng)',
          }))
        );
      }
    });
  }, []);

  const launchCampaign = async () => {
    const newItem = {
      id: 'c-' + Date.now(),
      name: `${wizDish} · ${wizRadius}`,
      budget: wizBudget,
      clicks: 0,
      status: 'running',
    };
    const radiusNum = Math.round((parseFloat(wizRadius) || 2.5) * 1000);
    setCampaigns((p) => [newItem, ...p]);
    try {
      const created = await apiPost<{ id?: string }>('/ads/campaigns', {
        title: newItem.name,
        dish_id: 'DISH-101',
        place_id: 'PLACE-401',
        daily_budget_vnd: wizBudget,
        radius_m: radiusNum,
        meal_slots: ['lunch', 'dinner'],
        weather: wizWeather.includes('mưa') ? 'rain' : 'any',
      });
      if (created?.id) {
        setCampaigns((p) => p.map((x) => (x.id === newItem.id ? { ...x, id: created.id! } : x)));
      }
    } catch {
      // optimistic local for demo viewer
    }
    setWizStep(1);
    setView('campaigns');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-6 items-start">
      <aside className="p-3 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
        <div className="hidden lg:block px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
          QUẢNG CÁO · {liveSynced ? 'LIVE API' : 'DỮ LIỆU DEMO'}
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                ['ROAS Ước tính', '4.2x', '484 click hợp lệ'],
                ['Tỉ lệ Slot Tài trợ', '22.4%', 'Luôn ≤ trần 33.3% (1/3)'],
                ['Số dư Sandbox', formatVnd(2000000), 'VietQR Sandbox'],
              ].map(([k, v, sub]) => (
                <div key={k} className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">{k}</div>
                  <div className="font-editorial font-semibold text-[32px] mt-1">{v}</div>
                  <div className="text-[12.5px] text-[var(--tov-herb)] mt-1">{sub}</div>
                </div>
              ))}
            </div>
            <div className="p-6 rounded-[24px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 text-[13.5px] text-[var(--tov-herb)] space-y-1.5 font-medium">
              <div>✓ Mọi thẻ quảng bá bắt buộc mang nhãn “Tài trợ” rõ ràng.</div>
              <div>✓ Lọc cứng dị ứng Lá Guard 100% — không bao giờ hiển thị cho người dùng dị ứng thành phần món.</div>
              <div>✓ Cấm quảng bá đồ uống thay thế bữa ăn chính.</div>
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
            {campaigns.map((c) => (
              <div key={c.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-[14.5px]">{c.name}</div>
                  <div className="text-[12.5px] text-[var(--tov-text-muted)]">
                    Ngân sách {formatVnd(c.budget)}/ngày · {c.clicks} lượt bấm hợp lệ
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const nextStatus = c.status === 'running' ? 'paused' : 'running';
                    setCampaigns((p) => p.map((x) => (x.id === c.id ? { ...x, status: nextStatus } : x)));
                    await apiPost(`/ads/campaigns/${encodeURIComponent(c.id)}/${nextStatus === 'paused' ? 'pause' : 'resume'}`, {}).catch(() => {});
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                    c.status === 'running' ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                  }`}
                >
                  {c.status === 'running' ? 'Đang chạy' : 'Tạm dừng'}
                </button>
              </div>
            ))}
          </div>
        )}

        {view === 'wizard' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
              WIZARD TẠO CHIẾN DỊCH · BƯỚC {wizStep}/4
            </div>
            {wizStep === 1 && (
              <div className="space-y-3">
                <h2 className="font-editorial font-semibold text-[24px]">Bước 1: Chọn món chính quảng bá</h2>
                <select value={wizDish} onChange={(e) => setWizDish(e.target.value)} className="w-full px-4 py-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]">
                  <option>Phở Bò Tái Nạm Hà Nội</option>
                  <option>Cơm Tấm Sườn Bì Chả</option>
                  <option>Bún Bò Huế O Xuân</option>
                </select>
              </div>
            )}
            {wizStep === 2 && (
              <div className="space-y-3">
                <h2 className="font-editorial font-semibold text-[24px]">Bước 2: Target Thời tiết, Vị trí & Bối cảnh</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input value={wizWeather} onChange={(e) => setWizWeather(e.target.value)} className="px-4 py-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]" />
                  <input value={wizRadius} onChange={(e) => setWizRadius(e.target.value)} className="px-4 py-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]" />
                </div>
              </div>
            )}
            {wizStep === 3 && (
              <div className="space-y-3">
                <h2 className="font-editorial font-semibold text-[24px]">Bước 3: Ngân sách & Lịch chạy</h2>
                <input type="number" step={10000} value={wizBudget} onChange={(e) => setWizBudget(Number(e.target.value))} className="w-full px-4 py-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]" />
              </div>
            )}
            {wizStep === 4 && (
              <div className="space-y-4">
                <h2 className="font-editorial font-semibold text-[24px]">Bước 4: Live Card Preview & Tuân thủ Lá Guard</h2>
                <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-5 items-start">
                  {/* Live Sponsored Card Preview (matches Mobbin v3 consumer card) */}
                  <div className="p-3 rounded-[20px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                    <div className="relative aspect-[4/3] rounded-[14px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                      <img
                        src={dishImageUrl(wizDish.includes('Cơm') ? '304' : wizDish.includes('Bún') ? '310' : '298')}
                        alt={wizDish}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-[8px] bg-black/75 text-white text-[10.5px] font-semibold">
                        Tài trợ
                      </span>
                      <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-[7px] bg-white/92 text-[#0F0F12] text-[10.5px] font-bold">
                        25 phút
                      </span>
                    </div>
                    <div className="px-0.5 space-y-0.5">
                      <div className="font-semibold text-[14px] text-[var(--tov-text-primary)] truncate">{wizDish}</div>
                      <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                        Phở Gia Truyền Phát Tài · {wizRadius}
                      </div>
                    </div>
                  </div>
                  <div className="p-4 rounded-[18px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 text-[var(--tov-herb)] text-[13.5px] space-y-2 font-medium">
                    <div className="font-bold text-[12px] uppercase tracking-[0.08em]">Checklist tuân thủ bắt buộc</div>
                    <div>✓ Nhãn “Tài trợ” hiển thị rõ trên góc thẻ món.</div>
                    <div>✓ Món chính hợp lệ (khóa đồ uống thay thế bữa ăn).</div>
                    <div>✓ Lọc cứng dị ứng Lá Guard 100% trước khi hiển thị.</div>
                    <div>✓ Tuân thủ trần tối đa 1/3 slot tài trợ trên mỗi màn hình.</div>
                    <div className="pt-2 border-t border-[var(--tov-herb)]/20 text-[12.5px]">
                      <strong>Target:</strong> {wizRadius} · {wizWeather} · {formatVnd(wizBudget)}/ngày
                    </div>
                  </div>
                </div>
              </div>
            )}
            <div className="flex justify-between pt-2">
              <button type="button" disabled={wizStep === 1} onClick={() => setWizStep((s) => s - 1)} className="px-4 py-2 rounded-full border border-[var(--tov-border-hairline)] text-[13px] disabled:opacity-40 cursor-pointer">← Quay lại</button>
              {wizStep < 4 ? (
                <button type="button" onClick={() => setWizStep((s) => s + 1)} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">Tiếp tục →</button>
              ) : (
                <button type="button" onClick={launchCampaign} className="px-5 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[13px] font-semibold cursor-pointer">Gửi duyệt chiến dịch ✓</button>
              )}
            </div>
          </div>
        )}

        {view === 'fraud' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Bảo vệ Chống Gian lận Click (Click-Fraud)</h2>
              <span className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold text-[var(--tov-text-muted)]">
                Dữ liệu demo
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="p-4 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]">
                <div className="text-[11px] font-bold uppercase">Click hợp lệ</div>
                <div className="font-editorial font-bold text-[28px] mt-0.5 tabular-nums">484</div>
                <div className="text-[12px]">94.5% tổng lưu lượng</div>
              </div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]">
                <div className="text-[11px] font-bold uppercase">Bot / Trùng IP bị chặn</div>
                <div className="font-editorial font-bold text-[28px] mt-0.5 tabular-nums">28</div>
                <div className="text-[12px]">5.5% bị loại tự động</div>
              </div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                <div className="text-[11px] font-bold uppercase text-[var(--tov-text-muted)]">Đã hoàn vào ví</div>
                <div className="font-editorial font-bold text-[28px] mt-0.5 tabular-nums">{formatVnd(42000)}</div>
                <div className="text-[12px] text-[var(--tov-herb)]">Hoàn tự động Sandbox</div>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-[12px] font-semibold">
                <span className="text-[var(--tov-herb)]">Click hợp lệ: 94.5%</span>
                <span className="text-[var(--tov-brand-primary)]">Bot bị chặn: 5.5%</span>
              </div>
              <div className="h-3 rounded-full overflow-hidden flex bg-[var(--tov-bg-elevated)]">
                <div className="bg-[var(--tov-herb)] h-full" style={{ width: '94.5%' }} />
                <div className="bg-[var(--tov-brand-primary)] h-full" style={{ width: '5.5%' }} />
              </div>
            </div>
          </div>
        )}

        {view === 'billing' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                  VIETQR SANDBOX · MÔ PHỎNG — KHÔNG TRỪ TIỀN THẬT
                </div>
                <h2 className="font-editorial font-semibold text-[24px] mt-0.5">Nạp Ví Quảng cáo & Hóa đơn điện tử</h2>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-5 items-center p-4 rounded-[20px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
              {/* Crisp Stylized VietQR Sandbox SVG */}
              <div className="p-3 rounded-[16px] bg-white border border-[#EBEBED] flex flex-col items-center gap-2 mx-auto">
                <svg viewBox="0 0 120 120" className="w-[140px] h-[140px]" aria-label="Mã VietQR Sandbox">
                  <rect width="120" height="120" fill="#FFFFFF" />
                  <rect x="8" y="8" width="30" height="30" fill="none" stroke="#111114" strokeWidth="5" />
                  <rect x="16" y="16" width="14" height="14" fill="#111114" />
                  <rect x="82" y="8" width="30" height="30" fill="none" stroke="#111114" strokeWidth="5" />
                  <rect x="90" y="16" width="14" height="14" fill="#111114" />
                  <rect x="8" y="82" width="30" height="30" fill="none" stroke="#111114" strokeWidth="5" />
                  <rect x="16" y="90" width="14" height="14" fill="#111114" />
                  <rect x="48" y="12" width="8" height="8" fill="#111114" />
                  <rect x="62" y="12" width="10" height="10" fill="#E8452C" />
                  <rect x="48" y="30" width="24" height="8" fill="#111114" />
                  <rect x="12" y="48" width="18" height="8" fill="#111114" />
                  <rect x="42" y="46" width="36" height="28" rx="6" fill="#E8452C" />
                  <text x="60" y="64" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="700">VietQR</text>
                  <rect x="86" y="48" width="22" height="10" fill="#111114" />
                  <rect x="48" y="84" width="12" height="24" fill="#111114" />
                  <rect x="68" y="84" width="40" height="8" fill="#111114" />
                  <rect x="68" y="98" width="18" height="12" fill="#111114" />
                  <rect x="94" y="98" width="14" height="12" fill="#108A4E" />
                </svg>
                <span className="text-[10.5px] font-bold text-[#E8452C]">SANDBOX · {formatVnd(topupAmount)}</span>
              </div>

              <div className="space-y-3">
                <div className="text-[12.5px] font-semibold text-[var(--tov-text-secondary)]">Chọn mệnh giá nạp mô phỏng</div>
                <div className="flex flex-wrap gap-2">
                  {[200000, 500000, 1000000, 2000000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTopupAmount(amt)}
                      className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border cursor-pointer ${
                        topupAmount === amt
                          ? 'bg-[var(--tov-espresso)] text-white border-transparent'
                          : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                      }`}
                    >
                      {formatVnd(amt)}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const top = await apiPost<{ invoice?: { id?: string }; id?: string }>('/ads/payments/topup', { amount_vnd: topupAmount });
                      const invId = top?.invoice?.id || top?.id || `INV-2026-${String(invoices.length + 15).padStart(3, '0')}`;
                      if (top?.invoice?.id || top?.id) {
                        await apiPost(`/ads/payments/invoices/${encodeURIComponent(invId)}/sandbox-confirm`, {}).catch(() => {});
                      }
                      setInvoices((prev) => [
                        { id: invId, date: 'Hôm nay', amount: topupAmount, status: 'Sandbox (Đã xác nhận mô phỏng)' },
                        ...prev,
                      ]);
                      setTopupMsg(
                        `Đã tạo & xác nhận hóa đơn ${invId} (${formatVnd(topupAmount)}) qua VietQR Sandbox (money_moved: false — không trừ tiền thật).`
                      );
                    } catch {
                      setInvoices((prev) => [
                        {
                          id: `INV-2026-${String(prev.length + 15).padStart(3, '0')}`,
                          date: 'Hôm nay',
                          amount: topupAmount,
                          status: 'Sandbox (Mô phỏng xem trước)',
                        },
                        ...prev,
                      ]);
                      setTopupMsg(
                        `Đã ghi nhận lệnh nạp mô phỏng ${formatVnd(topupAmount)} qua VietQR Sandbox (money_moved: false — không có giao dịch ngân hàng thật).`
                      );
                    }
                  }}
                  className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Xác nhận nạp {formatVnd(topupAmount)} (Sandbox)
                </button>
                {topupMsg && <p className="text-[12.5px] font-medium text-[var(--tov-herb)]">{topupMsg}</p>}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                Lịch sử hóa đơn Sandbox
              </div>
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {invoices.map((inv) => (
                  <div key={inv.id} className="py-2.5 flex items-center justify-between gap-2 text-[13px]">
                    <div>
                      <span className="font-semibold text-[var(--tov-text-primary)]">{inv.id}</span>
                      <span className="text-[var(--tov-text-muted)] ml-2">· {inv.date}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold tabular-nums">{formatVnd(inv.amount)}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-secondary)]">
                        {inv.status}
                      </span>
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
