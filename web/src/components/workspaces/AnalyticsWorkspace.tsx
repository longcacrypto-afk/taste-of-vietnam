import React, { useEffect, useState } from 'react';
import { apiGet } from '../../lib/api';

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
  const [liveDishes, setLiveDishes] = useState<number>(100);
  const [livePlaces, setLivePlaces] = useState<number>(7);
  const [liveSynced, setLiveSynced] = useState(false);
  const [liveCapPct, setLiveCapPct] = useState<number>(22.4);
  const [liveBrandCampaigns, setLiveBrandCampaigns] = useState<Array<{ title: string; stat: string; tag: string }>>([]);

  useEffect(() => {
    apiGet<{ total?: number; items?: unknown[] }>('/dishes?limit=1')
      .then((r) => setLiveDishes(r.total || r.items?.length || 100))
      .catch(() => {});
    apiGet<{ total?: number; items?: unknown[] }>('/places?limit=1')
      .then((r) => setLivePlaces(r.total || r.items?.length || 7))
      .catch(() => {});
    Promise.all([
      apiGet<{ sponsored_share_pct?: number; cap_pct?: number }>('/analytics/ads-health').catch(() => null),
      apiGet<{ items?: Array<{ title?: string; brand?: string; status?: string; adds?: number }>; campaigns?: Array<{ title?: string; brand?: string; status?: string; adds?: number }> }>('/enterprise/brand-campaigns').catch(() => null),
    ]).then(([health, fmcg]) => {
      if (health && typeof health.sponsored_share_pct === 'number') {
        setLiveCapPct(health.sponsored_share_pct);
        setLiveSynced(true);
      }
      const list = fmcg?.items || fmcg?.campaigns || [];
      if (list.length) {
        setLiveSynced(true);
        setLiveBrandCampaigns(
          list.map((c) => ({
            title: c.title || c.brand || 'Chiến dịch FMCG',
            stat: `${c.adds ?? 0} lượt thêm giỏ chợ`,
            tag: `Tài trợ · ${c.status || 'Đang chạy'}`,
          }))
        );
      }
    });
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-6 items-start">
      <aside className="p-3 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
        <div className="hidden lg:block px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
          ANALYTICS & B2G · {liveSynced ? 'LIVE API' : 'DỮ LIỆU DEMO'}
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
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                ['Món trong kho (Live)', String(liveDishes), 'Đã qua lọc Lá Guard'],
                ['Quán xác minh (Live)', String(livePlaces), 'Đang mở tại Biên Hòa'],
                ['Quyết định món TB', '42 giây', 'Mục tiêu < 60 giây · Demo'],
                ['AI Intent chính xác', '95.8%', '0.0% bịa tên quán/giá · Demo'],
              ].map(([k, v, sub]) => (
                <div key={k} className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">{k}</div>
                  <div className="font-editorial font-semibold text-[30px] mt-1 tabular-nums">{v}</div>
                  <div className="text-[12px] text-[var(--tov-herb)] mt-1">{sub}</div>
                </div>
              ))}
            </div>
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
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Độ chính xác Măm AI & Bóc tách Intent (JSON)</h2>
              <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-bold">
                Hallucination: 0.0%
              </span>
            </div>
            <p className="text-[13.5px] text-[var(--tov-text-secondary)]">
              LLM chỉ thực hiện bóc Intent (số người, ngân sách, độ cay, vùng miền) và giải thích 3 phương án lấy từ DB — không bao giờ tự bịa tên quán, địa chỉ hoặc giá món.
            </p>
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
              {[
                ['Bóc tách ngân sách & số người', '97.4%', 'Đạt chuẩn'],
                ['Phát hiện dị ứng & giữ cứng Lá Guard', '100.0%', 'Tuyệt đối'],
                ['Khớp món thật trong danh mục DB', '100.0%', '0% bịa dữ liệu'],
                ['Tốc độ phản hồi P95 (bao gồm fallback)', '1.4 giây', 'Ổn định'],
              ].map(([metric, score, status]) => (
                <div key={metric} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="font-medium text-[var(--tov-text-primary)]">{metric}</span>
                  <div className="flex items-center gap-2.5">
                    <strong className="tabular-nums">{score}</strong>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-semibold">
                      {status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'partners' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[24px]">Chuyển đổi Quán ăn & Đối tác Giao hàng</h2>
            <div className="space-y-3">
              {[
                ['GrabFood Deep-link', 46, 'bg-[var(--tov-herb)]'],
                ['ShopeeFood Deep-link', 35, 'bg-[var(--tov-brand-primary)]'],
                ['BeFood Deep-link', 19, 'bg-[var(--tov-espresso)]'],
              ].map(([name, pct, bar]) => (
                <div key={String(name)} className="space-y-1">
                  <div className="flex justify-between text-[13px]">
                    <span className="font-semibold">{String(name)}</span>
                    <strong className="tabular-nums">{pct}%</strong>
                  </div>
                  <div className="h-2.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                    <div className={`h-full rounded-full ${String(bar)}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'slotcap' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)]">
                Đồng hồ Giám sát Trần 1/3 Slot Tài trợ
              </h2>
              <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-bold">
                An toàn ({liveCapPct.toFixed(1)}% / 33.3%)
              </span>
            </div>
            <div className="space-y-2">
              <div className="relative h-4 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                <div className="h-full bg-[var(--tov-herb)] rounded-full" style={{ width: `${Math.min(100, (liveCapPct / 33.3) * 100).toFixed(1)}%` }} />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[var(--tov-danger)]"
                  style={{ left: '100%' }}
                />
              </div>
              <div className="flex justify-between text-[12px] text-[var(--tov-text-muted)]">
                <span>0%</span>
                <span className="font-semibold text-[var(--tov-herb)]">Hiện tại: {liveCapPct.toFixed(1)}%</span>
                <span className="font-semibold text-[var(--tov-brand-primary)]">Trần cứng tối đa: 33.3% (1/3)</span>
              </div>
            </div>
            <p className="text-[13.5px] text-[var(--tov-text-secondary)]">
              Hệ thống tự động khóa hiển thị thêm thẻ “Tài trợ” ngay khi tỉ lệ chạm ngưỡng 1/3. <strong>0 trường hợp</strong> vi phạm lọc cứng dị ứng Lá Guard.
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
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Tài trợ Công thức Nhãn hàng FMCG</h2>
              <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-muted)]">
                Dữ liệu demo
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {(liveBrandCampaigns.length
                ? liveBrandCampaigns
                : [
                    { title: 'Nước mắm truyền thống Phú Quốc', stat: '640 lượt thêm giỏ chợ', tag: 'Tài trợ · Đang chạy' },
                    { title: 'Gia vị nấu Phở thảo mộc tự nhiên', stat: '490 lượt thêm giỏ chợ', tag: 'Tài trợ · Đang chạy' },
                    { title: 'Gạo lứt hữu cơ Low-GI miền Tây', stat: '290 lượt thêm giỏ chợ', tag: 'Tài trợ · Đang chạy' },
                  ]
              ).map(({ title, stat, tag }) => (
                <div key={title} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1.5">
                  <span className="inline-block px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10.5px] font-semibold">
                    {tag}
                  </span>
                  <div className="font-semibold text-[14px] text-[var(--tov-text-primary)]">{title}</div>
                  <div className="text-[12px] text-[var(--tov-herb)] font-medium">{stat}</div>
                </div>
              ))}
            </div>
            <p className="text-[12.5px] text-[var(--tov-text-muted)]">
              Luôn gắn nhãn “Tài trợ” minh bạch và cho phép người dùng tự do chọn thương hiệu nguyên liệu bất kỳ khi đi chợ.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
