import React, { useState } from 'react';

type AnalyticsView = 'overview' | 'funnel' | 'ai' | 'partners' | 'slotcap' | 'events' | 'b2g' | 'fmcg';

const NAV: Array<{ id: AnalyticsView; label: string }> = [
  { id: 'overview', label: 'Tổng quan Analytics' },
  { id: 'funnel', label: 'Phễu chuyển đổi (Funnel)' },
  { id: 'ai', label: 'Độ chính xác Măm AI' },
  { id: 'partners', label: 'Chuyển đổi Đối tác' },
  { id: 'slotcap', label: 'Giám sát Trần 1/3 Tài trợ' },
  { id: 'events', label: 'Live 14 Standard Events' },
  { id: 'b2g', label: 'B2G Bản đồ nhiệt Du lịch' },
  { id: 'fmcg', label: 'Tài trợ Công thức FMCG' },
];

export function AnalyticsWorkspace() {
  const [view, setView] = useState<AnalyticsView>('overview');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-6 items-start">
      <aside className="p-3 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
        <div className="hidden lg:block px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
          ANALYTICS & B2G (8 MÀN)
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
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            {[
              ['Quyết định món TB', '42 giây', 'Mục tiêu < 60 giây'],
              ['D7 Retention', '44.2%', 'Tăng +6.1% tháng này'],
              ['AI Intent chính xác', '95.8%', '0.0% bịa tên quán/giá'],
              ['Sự kiện / ngày', '18.4k', '14 Standard Events'],
            ].map(([k, v, sub]) => (
              <div key={k} className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">{k}</div>
                <div className="font-editorial font-semibold text-[30px] mt-1">{v}</div>
                <div className="text-[12px] text-[var(--tov-herb)] mt-1">{sub}</div>
              </div>
            ))}
          </div>
        )}

        {view === 'funnel' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[24px]">Phễu chuyển đổi người dùng (Conversion Funnel)</h2>
            {[
              ['1. Mở ứng dụng & Xem Hôm nay ăn gì', 100],
              ['2. Tương tác gợi ý / Măm AI / Vòng quay', 89],
              ['3. Mở chi tiết Món hoặc Quán xác minh', 61],
              ['4. Chốt hành động (Tự nấu 34% · Chỉ đường 48% · Giao hàng 18%)', 48],
            ].map(([lbl, pct]) => (
              <div key={String(lbl)}>
                <div className="flex justify-between text-[13.5px]">
                  <span className="font-medium">{String(lbl)}</span>
                  <span className="font-semibold text-[var(--tov-brand-primary)]">{pct}%</span>
                </div>
                <div className="mt-1.5 h-2.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                  <div className="h-full rounded-full bg-[var(--tov-brand-primary)]" style={{ width: `${pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {view === 'ai' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h2 className="font-editorial font-semibold text-[24px]">Độ chính xác Măm AI & Bóc tách Intent (JSON)</h2>
            <p className="text-[13.5px] text-[var(--tov-text-secondary)]">
              LLM chỉ thực hiện bóc Intent (số người, ngân sách, độ cay, vùng miền) và giải thích 3 phương án lấy từ DB — tỉ lệ bịa tên quán/địa chỉ/giá: <strong>0.0%</strong>. Điểm hài lòng: <strong>4.7 / 5.0</strong>.
            </p>
          </div>
        )}

        {view === 'partners' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h2 className="font-editorial font-semibold text-[24px]">Chuyển đổi Quán ăn & Đối tác Giao hàng</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13.5px]">
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)]"><strong>GrabFood Deep-link:</strong> 46%</div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)]"><strong>ShopeeFood Deep-link:</strong> 35%</div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)]"><strong>BeFood Deep-link:</strong> 19%</div>
            </div>
          </div>
        )}

        {view === 'slotcap' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 space-y-2">
            <h2 className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)]">
              Giám sát Trần 1/3 Slot Tài trợ (Live)
            </h2>
            <p className="text-[13.5px] text-[var(--tov-herb)] font-medium">
              Tỉ lệ hiển thị Tài trợ thực tế: <strong>22.4%</strong> (an toàn dưới ngưỡng trần 33.3%). 0 trường hợp vi phạm lọc cứng dị ứng Lá Guard.
            </p>
          </div>
        )}

        {view === 'events' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h2 className="font-editorial font-semibold text-[24px]">Live Event Explorer — 14 Standard Events</h2>
            <div className="flex flex-wrap gap-2 text-[12px]">
              {[
                'app_opened', 'onboarding_completed', 'allergy_filter_updated', 'suggestion_viewed', 'dish_opened',
                'recipe_scaled', 'cook_started', 'mam_chat_sent', 'spin_completed', 'place_directions_clicked',
                'delivery_deeplink_clicked', 'booking_created', 'fridge_item_rescued', 'weekly_plan_generated',
              ].map((ev) => (
                <span key={ev} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] font-mono text-[var(--tov-text-primary)]">
                  {ev}
                </span>
              ))}
            </div>
          </div>
        )}

        {view === 'b2g' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[24px]">B2G Du lịch & Bản đồ nhiệt Ẩm thực Đồng Nai</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                ['P. Quyết Thắng', 'Cao · 28%', 'bg-[var(--tov-brand-primary)] text-white'],
                ['P. Bửu Long', 'Cao · 22%', 'bg-[var(--tov-brand-primary)] text-white'],
                ['P. Tân Phong', 'Khá · 18%', 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'],
                ['P. Tân Tiến', 'Khá · 14%', 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'],
                ['P. Thống Nhất', 'Ổn định · 10%', 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'],
                ['P. Trung Dũng', 'Ổn định · 8%', 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'],
              ].map(([ward, stat, cls]) => (
                <div key={ward} className={`p-4 rounded-[16px] ${cls}`}>
                  <div className="font-editorial font-semibold text-[18px]">{ward}</div>
                  <div className="text-[12.5px] opacity-90 mt-0.5">Mật độ đặc sản: {stat}</div>
                </div>
              ))}
            </div>
            <p className="text-[13px] text-[var(--tov-text-secondary)]">
              Top 5 đặc sản thu hút khách nhất tuần: Phở Bò (28%), Cơm Tấm (24%), Bún Bò Huế (19%), Bánh Mì (16%), Canh Chua Cá Lóc (13%). Dữ liệu tổng hợp ẩn danh 100%.
            </p>
          </div>
        )}

        {view === 'fmcg' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h2 className="font-editorial font-semibold text-[24px]">Tài trợ Công thức Nhãn hàng FMCG</h2>
            <p className="text-[13.5px] text-[var(--tov-text-secondary)]">
              3 chiến dịch gia vị Việt đang chạy · 1.420 lượt thêm vào Danh sách đi chợ gộp. Luôn gắn nhãn “Tài trợ” và cho phép người dùng chọn thương hiệu bất kỳ.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
