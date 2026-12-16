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
  { id: 'low', label: 'Dưới 35k', min: 0, max: 35000 },
  { id: 'mid', label: '35k – 60k', min: 35000, max: 60000 },
  { id: 'high', label: 'Trên 60k', min: 60000, max: Infinity },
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
  const [visibleCount, setVisibleCount] = useState(20);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiGet<{ items?: Dish[] }>('/dishes?limit=100&offset=0').catch(() => ({ items: [] })),
      apiGet<{ items?: Dish[] }>('/dishes?limit=100&offset=100').catch(() => ({ items: [] })),
    ])
      .then(([p1, p2]) => {
        const seen = new Set<string>();
        const merged: Dish[] = [];
        for (const d of [...(p1.items || []), ...(p2.items || [])]) {
          const id = d.dish_id || d.id;
          if (id && !seen.has(id)) {
            seen.add(id);
            merged.push(d);
          }
        }
        setDishes(merged);
      })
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

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-4 pb-12 lg:px-10 xl:px-12 lg:py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-[26px] lg:text-[32px] leading-tight text-[var(--tov-text-primary)]">
            Khám phá món ngon
          </h1>
          <p className="text-[13.5px] text-[var(--tov-text-muted)] mt-1">
            Toàn bộ danh mục đã qua lọc cứng dị ứng Lá Guard theo hồ sơ cá nhân.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold">
            <VnIcon name="shield" className="w-3.5 h-3.5" />
            Lá Guard 100%
          </span>
          {dishes.some((d) => d.is_demo) && (
            <span className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] text-[12px] font-semibold">
              Dữ liệu demo
            </span>
          )}
          <span className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[12.5px] font-bold tabular-nums">
            {filtered.length} món
          </span>
        </div>
      </div>

      {/* Full-Width Search + Filter Pills (Matches Figma Make M2-S01) */}
      <div className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3" style={{ boxShadow: 'var(--tov-shadow-card)' }}>
        <div className="relative w-full">
          <VnIcon
            name="search"
            className="w-4 h-4 text-[var(--tov-text-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(20);
            }}
            placeholder="Tìm không dấu: phở bò, cơm tấm, bún bò, canh chua..."
            className="w-full h-[42px] pl-11 pr-4 rounded-full bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] focus:border-[var(--tov-brand-primary)] text-[13.5px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {REGIONS.map((r) => {
              const on = region === r.id;
              return (
                <button
                  key={r.id || 'all'}
                  type="button"
                  onClick={() => {
                    setRegion(r.id);
                    setVisibleCount(20);
                  }}
                  className={`shrink-0 px-3.5 h-[34px] rounded-full text-[12.5px] border transition-colors cursor-pointer ${
                    on
                      ? 'bg-[var(--tov-brand-primary)] text-white border-transparent font-semibold'
                      : 'bg-[var(--tov-bg-subtle)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] font-medium'
                  }`}
                >
                  {r.label} <span className="opacity-75 ml-0.5 tabular-nums">({regionCounts[r.id] || 0})</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {BUDGETS.map((b) => {
              const on = budget === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setBudget(b.id);
                    setVisibleCount(20);
                  }}
                  className={`shrink-0 px-3 h-[34px] rounded-full text-[12px] border transition-colors cursor-pointer ${
                    on
                      ? 'bg-[var(--tov-accent-soft)] text-[var(--tov-accent)] border-[var(--tov-accent)]/30 font-semibold'
                      : 'bg-[var(--tov-bg-subtle)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main 4-Col Desktop / 2-Col Mobile Dish Grid */}
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 lg:gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-2.5">
              <div className="aspect-[4/3] rounded-[16px] bg-[var(--tov-bg-elevated)] animate-pulse" />
              <div className="h-4 w-3/4 rounded bg-[var(--tov-bg-elevated)] animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-[var(--tov-bg-elevated)] animate-pulse" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-[22px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] flex flex-col items-center text-center gap-3">
          <MascotAvatar who="la" size="w-16 h-16" />
          <div className="font-editorial text-[20px]">Không tìm thấy món phù hợp bộ lọc</div>
          <p className="text-[13.5px] text-[var(--tov-text-muted)] max-w-[420px]">
            Thử mở rộng mức giá, đổi vùng miền hoặc xóa từ khóa tìm kiếm. Các món vi phạm dị ứng vẫn luôn bị Lá Guard lọc cứng.
          </p>
          <button
            type="button"
            onClick={() => {
              setRegion('');
              setBudget('all');
              setQuery('');
            }}
            className="mt-1 px-5 py-2.5 rounded-full bg-[var(--tov-espresso)] text-white text-[13px] font-semibold cursor-pointer"
          >
            Xóa bộ lọc
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.slice(0, visibleCount).map((d) => {
              const id = d.dish_id || d.id;
              const name = d.dish_name || d.name;
              const price = formatVnd(d.ref_price ?? d.price_vnd);
              const reg = REGION_LABEL[d.region || ''] || 'Món Việt';
              const prep = d.recipe_time_min || d.prep_minutes || 25;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: id })}
                  className="group text-left flex flex-col rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]/50 overflow-hidden transition-all cursor-pointer"
                  style={{ boxShadow: 'var(--tov-shadow-card)' }}
                >
                  <div className="relative w-full aspect-[4/3] overflow-hidden bg-[var(--tov-bg-elevated)]">
                    <img
                      src={dishImageUrl(d.img_key, id)}
                      alt={name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    {d.is_demo && (
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-white/92 text-[#132219] text-[10.5px] font-semibold shadow-xs">
                        Dữ liệu demo
                      </span>
                    )}
                    <span className="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-white/95 text-[#132219] text-[11px] font-bold tabular-nums shadow-xs">
                      ⏱ {prep} phút
                    </span>
                  </div>
                  <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-bold text-[14.5px] text-[var(--tov-text-primary)] truncate group-hover:text-[var(--tov-brand-primary)] transition-colors">
                          {name}
                        </span>
                        <span className="font-bold text-[13px] text-[var(--tov-accent)] tabular-nums shrink-0">
                          {price}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--tov-text-muted)] truncate mt-0.5">
                        {reg} · {d.calories || 450} kcal
                      </div>
                    </div>
                    <div className="pt-2 border-t border-[var(--tov-border-hairline)] flex items-center justify-between text-[12px] font-semibold text-[var(--tov-brand-primary)]">
                      <span>Chi tiết →</span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[11px]">Công thức</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {visibleCount < filtered.length && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 20)}
                className="px-6 py-2.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[13.5px] font-semibold text-[var(--tov-text-primary)] transition-colors cursor-pointer"
              >
                Xem thêm {Math.min(20, filtered.length - visibleCount)} món ({filtered.length - visibleCount} còn lại)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
