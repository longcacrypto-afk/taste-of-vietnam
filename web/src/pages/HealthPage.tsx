import React, { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../lib/api';
import { RouteId } from '../components/Shell';

interface HealthPageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}

interface HistoryEntry {
  dish_id?: string;
  dish_name?: string;
  name?: string;
  eaten_at?: string;
  calories?: number;
  slot?: string;
}

export function HealthPage({ onNavigate }: HealthPageProps) {
  const [targetKcal, setTargetKcal] = useState(1850);
  const [lowGi, setLowGi] = useState(true);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    apiGet<{ daily_calorie_target?: number; low_gi?: boolean }>('/health/nutrition-profile')
      .then((h) => {
        if (h.daily_calorie_target) setTargetKcal(h.daily_calorie_target);
        if (typeof h.low_gi === 'boolean') setLowGi(h.low_gi);
      })
      .catch(() => {});
    apiGet<{ items?: HistoryEntry[]; history?: HistoryEntry[] }>('/me/eating-history')
      .then((r) => setHistory(r.items || r.history || []))
      .catch(() => {});
  }, []);

  const handleSync = async () => {
    try {
      await apiPost('/health/sync', { provider: 'apple_health_sandbox', steps: 6420 });
    } catch {
      // sandbox fallback
    }
    setSyncMsg('Đã đồng bộ 6.420 bước chân & tiêu hao 280 kcal từ Apple Health / Health Connect (Chế độ Sandbox).');
  };

  const consumed = 1420;
  const pct = Math.min(100, Math.round((consumed / targetKcal) * 100));

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-5 pb-10 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--tov-border-hairline)]">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-herb)]">
            SỨC KHỎE · MACRO RING · CHẾ ĐỘ LOW-GI
          </div>
          <h1 className="font-editorial font-semibold text-[30px] leading-[36px] lg:text-[38px] lg:leading-[44px] text-[var(--tov-text-primary)] mt-1">
            Dinh dưỡng & Lịch sử bữa ăn
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Cân bằng Đạm / Tinh bột chậm / Chất béo tốt cho mâm cơm Việt — đồng bộ Apple Health ở chế độ Sandbox.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSync}
          className="self-start sm:self-auto px-5 py-2.5 rounded-full bg-[var(--tov-herb)] text-[#FDFBF7] text-[13px] font-semibold cursor-pointer"
        >
          Đồng bộ Apple Health (Sandbox)
        </button>
      </div>

      {syncMsg && (
        <div className="mt-4 p-4 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] font-medium">
          {syncMsg}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-6 lg:gap-[32px] items-start">
        {/* Macro Ring & Low-GI Controls (M19-S01..S02) */}
        <section className="space-y-5">
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-6 items-center">
            <div className="relative w-[160px] h-[160px] mx-auto flex items-center justify-center">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                <circle cx="60" cy="60" r="50" fill="none" stroke="var(--tov-bg-elevated)" strokeWidth="10" />
                <circle
                  cx="60"
                  cy="60"
                  r="50"
                  fill="none"
                  stroke="var(--tov-herb)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={`${Math.round(3.14 * pct)} 314`}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-editorial font-semibold text-[28px] leading-none text-[var(--tov-text-primary)]">
                  {consumed}
                </span>
                <span className="text-[11px] text-[var(--tov-text-muted)] mt-1">/ {targetKcal} kcal</span>
              </div>
            </div>

            <div className="space-y-3.5">
              {[
                ['Đạm (Protein) · 30%', '86g / 110g', 78, 'bg-[var(--tov-herb)]'],
                ['Tinh bột chậm (Low-GI) · 45%', '154g / 190g', 81, 'bg-[var(--tov-brand-primary)]'],
                ['Chất béo lành mạnh · 25%', '42g / 55g', 76, 'bg-[var(--tov-espresso)]'],
              ].map(([lbl, val, w, bar]) => (
                <div key={String(lbl)}>
                  <div className="flex justify-between text-[13px]">
                    <span className="font-semibold text-[var(--tov-text-primary)]">{String(lbl)}</span>
                    <span className="text-[var(--tov-text-muted)]">{String(val)}</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                    <div className={`h-full rounded-full ${String(bar)}`} style={{ width: `${w}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-6 rounded-[24px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 flex items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                CHẾ ĐỘ LOW-GI THÔNG MINH
              </div>
              <h2 className="font-editorial font-semibold text-[21px] text-[var(--tov-text-primary)] mt-0.5">
                Ưu tiên gạo lứt, cá đồng, đậu hũ & rau luộc
              </h2>
              <p className="text-[13px] text-[var(--tov-text-secondary)] mt-1">
                Tự động gợi ý thay cơm trắng bằng bún gạo lứt / khoai lang trong Thực đơn tuần.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLowGi((v) => !v)}
              className={`px-4 py-2 rounded-full text-[12.5px] font-semibold shrink-0 cursor-pointer ${
                lowGi ? 'bg-[var(--tov-herb)] text-white' : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)]'
              }`}
            >
              {lowGi ? 'Đang bật' : 'Đã tắt'}
            </button>
          </div>
        </section>

        {/* Right: Eating History & Anti-Repeat Log (M3-S07) */}
        <section className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
            LỊCH SỬ ĂN UỐNG · CHỐNG LẶP MÓN 3 NGÀY
          </div>
          <h2 className="font-editorial font-semibold text-[23px] text-[var(--tov-text-primary)] mt-0.5 mb-4">
            Món bạn đã dùng gần đây
          </h2>

          <div className="divide-y divide-[var(--tov-border-hairline)]">
            {(history.length
              ? history.slice(0, 6)
              : [
                  { dish_id: 'DISH-101', dish_name: 'Phở Bò Tái Nạm Hà Nội', slot: 'Sáng hôm nay', calories: 480 },
                  { dish_id: 'DISH-102', dish_name: 'Cơm Tấm Sườn Bì Chả', slot: 'Trưa hôm qua', calories: 620 },
                  { dish_id: 'DISH-105', dish_name: 'Canh Chua Cá Lóc Miền Tây', slot: 'Tối hôm qua', calories: 340 },
                ]
            ).map((h, i) => (
              <div key={i} className="py-3.5 flex items-center justify-between gap-3">
                <div>
                  <button
                    type="button"
                    onClick={() => h.dish_id && onNavigate('dish', { dishId: h.dish_id })}
                    className="text-left font-semibold text-[14.5px] text-[var(--tov-text-primary)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                  >
                    {h.dish_name || h.name}
                  </button>
                  <div className="text-[12px] text-[var(--tov-text-muted)]">
                    {h.slot || (h.eaten_at ? new Date(h.eaten_at).toLocaleDateString('vi-VN') : 'Gần đây')}
                  </div>
                </div>
                <span className="text-[13px] font-semibold text-[var(--tov-herb)] shrink-0">
                  {h.calories || 420} kcal
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
