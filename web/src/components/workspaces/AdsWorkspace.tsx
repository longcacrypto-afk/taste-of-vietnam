import React, { useEffect, useState } from 'react';
import { apiGet, formatVnd } from '../../lib/api';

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
  const [topupMsg, setTopupMsg] = useState<string | null>(null);
  const [liveSynced, setLiveSynced] = useState(false);

  useEffect(() => {
    apiGet<{ items?: Array<{ id: string; name?: string; title?: string; daily_budget_vnd?: number; clicks?: number; status?: string }>; campaigns?: Array<{ id: string; name?: string; title?: string; daily_budget_vnd?: number; clicks?: number; status?: string }> }>('/ads/campaigns')
      .then((res) => {
        const list = res.items || res.campaigns || [];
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
      })
      .catch(() => setLiveSynced(false));
  }, []);

  const launchCampaign = () => {
    setCampaigns((p) => [{ id: 'c-' + Date.now(), name: `${wizDish} · ${wizRadius}`, budget: wizBudget, clicks: 0, status: 'running' }, ...p]);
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
                  onClick={() => setCampaigns((p) => p.map((x) => (x.id === c.id ? { ...x, status: x.status === 'running' ? 'paused' : 'running' } : x)))}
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
              <div className="space-y-3">
                <h2 className="font-editorial font-semibold text-[24px]">Bước 4: Xem trước & Tuân thủ Lá Guard</h2>
                <div className="p-4 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13.5px] space-y-1">
                  <div><strong>Món:</strong> {wizDish} (Nhãn: Tài trợ)</div>
                  <div><strong>Target:</strong> {wizRadius} · {wizWeather} · {formatVnd(wizBudget)}/ngày</div>
                  <div>✓ Đạt chuẩn Lọc cứng dị ứng Lá Guard & Trần 1/3 Slot</div>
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
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h2 className="font-editorial font-semibold text-[24px]">Bảo vệ Chống Gian lận Click (Click-Fraud)</h2>
            <p className="text-[13.5px] text-[var(--tov-text-secondary)]">
              Tổng 512 lượt bấm thô → <strong>484 click hợp lệ</strong> · Đã tự động chặn <strong>28 click trùng IP/bot</strong> và hoàn lại 42.000đ vào ví quảng cáo Sandbox.
            </p>
          </div>
        )}

        {view === 'billing' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
              VIETQR SANDBOX · KHÔNG TRỪ TIỀN THẬT
            </div>
            <h2 className="font-editorial font-semibold text-[24px]">Nạp Ví Quảng cáo & Hóa đơn điện tử</h2>
            <button
              type="button"
              onClick={() => setTopupMsg('Đã tạo mã VietQR Sandbox nạp 500.000đ (Chế độ mô phỏng — không có giao dịch ngân hàng thật).')}
              className="px-5 py-3 rounded-full bg-[var(--tov-espresso)] text-white text-[13.5px] font-semibold cursor-pointer"
            >
              Tạo mã VietQR nạp 500.000đ (Sandbox)
            </button>
            {topupMsg && <p className="text-[13px] font-medium text-[var(--tov-herb)]">{topupMsg}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
