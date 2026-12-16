import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, Dish, formatVnd, REGION_LABEL } from '../lib/api';
import { dishImageUrl } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { RouteId } from '../components/Shell';

const REGIONS = [
  { id: '', label: 'Tất cả' },
  { id: 'bac', label: 'Miền Bắc' },
  { id: 'trung', label: 'Miền Trung' },
  { id: 'nam', label: 'Miền Nam' },
  { id: 'toan_quoc', label: 'Toàn quốc' },
];

const BUDGETS = [
  { id: 'all', label: 'Mọi mức giá', min: 0, max: Infinity },
  { id: 'low', label: 'Dưới 35.000đ', min: 0, max: 35000 },
  { id: 'mid', label: '35.000đ – 60.000đ', min: 35000, max: 60000 },
  { id: 'high', label: 'Trên 60.000đ', min: 60000, max: Infinity },
];

export function ExplorePage({
  onNavigate,
}: {
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}) {
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [region, setRegion] = useState('');
  const [budget, setBudget] = useState('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(18);

  useEffect(() => {
    setLoading(true);
    apiGet<{ items?: Dish[] }>('/dishes?limit=100')
      .then((res) => setDishes(res.items || []))
      .catch(() => setDishes([]))
      .finally(() => setLoading(false));
  }, []);

  const regionCounts = useMemo(() => {
    const counts: Record<string, number> = { '': dishes.length };
    for (const d of dishes) {
      const r = d.region || 'toan_quoc';
      counts[r] = (counts[r] || 0) + 1;
    }
    return counts;
  }, [dishes]);

  const filtered = useMemo(() => {
    const b = BUDGETS.find((x) => x.id === budget) || BUDGETS[0];
    const norm = (s: string) =>
      s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const q = norm(query.trim());
    return dishes.filter((d) => {
      if (region && d.region !== region) return false;
      const p = d.ref_price ?? d.price_vnd ?? 45000;
      if (p < b.min || p > b.max) return false;
      if (q && !norm(d.name || d.dish_name || '').includes(q)) return false;
      return true;
    });
  }, [dishes, region, budget, query]);

  const featured = filtered[0];

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-4 pb-8 lg:px-[64px] lg:py-[40px] lg:flex lg:items-start lg:gap-[48px]">
      {/* Desktop Left Smart Filter Rail — Exact 1:1 figma_desktop_explore.png (264px) */}
      <aside className="hidden lg:flex flex-col gap-[24px] w-[264px] shrink-0 sticky top-[104px]">
        <div className="space-y-1">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-brand-primary)]">
            BỘ LỌC THÔNG MINH
          </div>
          <h2 className="font-editorial font-medium text-[24px] leading-[28px] text-[var(--tov-text-primary)]">
            Thu hẹp lựa chọn
          </h2>
        </div>

        {/* Region Radio Group */}
        <div className="pb-4 border-b border-[var(--tov-border-hairline)] space-y-2">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
            VÙNG MIỀN
          </div>
          {REGIONS.map((r) => {
            const on = region === r.id;
            return (
              <button
                key={r.id || 'all'}
                type="button"
                onClick={() => setRegion(r.id)}
                className="w-full flex items-center gap-2.5 py-1 text-left cursor-pointer"
              >
                <span
                  className={`w-[14px] h-[14px] rounded-full border flex items-center justify-center shrink-0 ${
                    on
                      ? 'border-[var(--tov-brand-primary)] bg-[var(--tov-brand-primary)]'
                      : 'border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)]'
                  }`}
                >
                  {on && <span className="w-[5px] h-[5px] rounded-full bg-white" />}
                </span>
                <span
                  className={`text-[13.5px] ${
                    on ? 'font-semibold text-[var(--tov-text-primary)]' : 'text-[var(--tov-text-secondary)]'
                  }`}
                >
                  {r.label} ({regionCounts[r.id] || 0})
                </span>
              </button>
            );
          })}
        </div>

        {/* Budget Radio Group */}
        <div className="pb-4 border-b border-[var(--tov-border-hairline)] space-y-2">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
            NGÂN SÁCH MỖI BỮA
          </div>
          {BUDGETS.map((b) => {
            const on = budget === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setBudget(b.id)}
                className="w-full flex items-center gap-2.5 py-1 text-left cursor-pointer"
              >
                <span
                  className={`w-[14px] h-[14px] rounded-full border flex items-center justify-center shrink-0 ${
                    on
                      ? 'border-[var(--tov-brand-primary)] bg-[var(--tov-brand-primary)]'
                      : 'border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)]'
                  }`}
                >
                  {on && <span className="w-[5px] h-[5px] rounded-full bg-white" />}
                </span>
                <span
                  className={`text-[13.5px] ${
                    on ? 'font-semibold text-[var(--tov-text-primary)]' : 'text-[var(--tov-text-secondary)]'
                  }`}
                >
                  {b.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Lá Guard Allergy Card — Exact 1:1 Figma */}
        <div className="p-4 rounded-[18px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb-border)] flex items-center gap-3">
          <MascotAvatar who="la" size="w-12 h-12" className="border-[var(--tov-herb-border)]" />
          <div className="min-w-0">
            <div className="text-[12px] font-semibold text-[var(--tov-herb)]">Lá Guard đang bảo vệ</div>
            <div className="text-[11px] text-[var(--tov-text-secondary)] leading-snug mt-0.5">
              Ẩn 100% món chứa dị ứng đã khai báo
            </div>
          </div>
        </div>
      </aside>

      {/* Right Main Catalog Column */}
      <div className="flex-1 min-w-0 space-y-5 lg:space-y-6">
        {/* Mobile Editorial Header */}
        <div className="lg:hidden space-y-1">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
            THƯ VIỆN {dishes.length || 158} MÓN VIỆT · ĐÃ LỌC DỊ ỨNG
          </div>
          <h1 className="font-editorial font-medium text-[30px] leading-tight text-[var(--tov-text-primary)]">
            Khám phá món ngon
          </h1>
        </div>

        {/* Search Pill & Desktop Counter */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] w-full lg:max-w-[520px] focus-within:border-[var(--tov-brand-primary)] transition-colors">
            <VnIcon name="search" className="w-4 h-4 text-[var(--tov-text-muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm món ăn có dấu hoặc không dấu (VD: bun bo hue, pho)..."
              className="flex-1 min-w-0 bg-transparent border-0 text-[13.5px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)] cursor-pointer"
              >
                <VnIcon name="x" className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="hidden lg:block text-[12.5px] text-[var(--tov-text-muted)] shrink-0">
            Hiển thị <b className="text-[var(--tov-text-primary)]">{filtered.length}</b> món an toàn · Sắp xếp: Phù hợp nhất
          </div>
        </div>

        {/* Mobile Monochrome Region Pills */}
        <div className="lg:hidden flex items-center gap-2 overflow-x-auto no-scrollbar">
          {REGIONS.map((r) => {
            const on = region === r.id;
            return (
              <button
                key={r.id || 'all'}
                type="button"
                onClick={() => setRegion(r.id)}
                className={`shrink-0 px-4 py-2 rounded-full text-[12px] font-semibold transition-colors ${
                  on
                    ? 'bg-[var(--tov-text-primary)] text-[var(--tov-bg-canvas)]'
                    : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>

        {/* Mobile Full-Bleed Overlay Featured Card — Exact 1:1 figma_mobile_explore.png */}
        {featured && (
          <button
            type="button"
            onClick={() => onNavigate('dish', { dishId: featured.id })}
            className="lg:hidden relative w-full h-[210px] rounded-[20px] overflow-hidden text-left shadow-sm block"
          >
            <img
              src={dishImageUrl(featured.img_key, featured.id)}
              alt={featured.name}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#161311]/90 via-[#161311]/20 to-transparent" />
            <div className="absolute inset-x-4 bottom-4 text-[#FDFBF7] space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-[0.09em] text-[#F6C8A8]">
                {(REGION_LABEL[featured.region || ''] || 'ĐẶC SẢN VIỆT').toUpperCase()} · {featured.calories || 480} KCAL
              </div>
              <div className="font-editorial font-medium text-[24px] leading-tight">
                {featured.name} · {formatVnd(featured.ref_price)}
              </div>
            </div>
          </button>
        )}

        {/* Borderless Photo Grid — 3 Cols Desktop / 2 Cols Mobile */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-[28px]">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-[220px] rounded-[18px] bg-[var(--tov-bg-elevated)] animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center space-y-3">
            <MascotAvatar who="la" size="w-[64px] h-[64px] mx-auto" />
            <div className="font-editorial font-semibold text-[22px] text-[var(--tov-herb)]">
              Lá Guard đang bảo vệ 100%
            </div>
            <p className="text-[13.5px] text-[var(--tov-text-secondary)] max-w-[420px] mx-auto">
              Không tìm thấy món khớp đồng thời bộ lọc vùng miền, ngân sách và từ khóa hiện tại. Bạn có thể nới bộ lọc — dị ứng Lá Guard luôn được giữ nguyên!
            </p>
            <button
              type="button"
              onClick={() => { setRegion(''); setBudget('all'); setQuery(''); }}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
            >
              Đặt lại bộ lọc (Giữ Lá Guard)
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-[28px]">
              {filtered.slice(0, visibleCount).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: d.id })}
                  className="group text-left flex flex-col gap-2.5 cursor-pointer"
                >
                  <div className="relative w-full h-[136px] lg:h-[200px] rounded-[18px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                    <img
                      src={dishImageUrl(d.img_key, d.id)}
                      alt={d.name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    {d.is_demo && (
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#161311]/70 backdrop-blur text-white text-[10px] font-medium">
                        Dữ liệu demo
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-[14px] lg:text-[15px] text-[var(--tov-text-primary)] truncate">
                        {d.name}
                      </span>
                      <span className="font-semibold text-[13px] lg:text-[14px] text-[var(--tov-brand-primary)] tabular-nums shrink-0">
                        {formatVnd(d.ref_price)}
                      </span>
                    </div>
                    <div className="text-[11.5px] lg:text-[12px] text-[var(--tov-text-muted)] truncate">
                      {REGION_LABEL[d.region || ''] || 'Món Việt'} · {d.prep_minutes || 25} phút · {d.calories || 480} kcal
                    </div>
                  </div>
                </button>
              ))}
            </div>
            {visibleCount < filtered.length ? (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((n) => n + 18)}
                  className="px-6 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[13.5px] font-semibold cursor-pointer"
                >
                  Xem thêm món ({Math.min(visibleCount, filtered.length)} / {filtered.length})
                </button>
              </div>
            ) : (
              <div className="text-center text-[12px] text-[var(--tov-text-muted)]">
                Đã hiển thị đầy đủ {filtered.length} món an toàn.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
