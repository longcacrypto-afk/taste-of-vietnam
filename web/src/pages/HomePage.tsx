import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost, Dish, formatVnd, REGION_LABEL } from '../lib/api';
import { dishImageUrl } from '../lib/imageMap';
import { IconName, MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

const MEAL_SLOTS = [
  { id: 'all', label: 'Tất cả hôm nay', icon: 'sparkles' as IconName },
  { id: 'breakfast', label: 'Bữa sáng', icon: 'sun' as IconName },
  { id: 'lunch', label: 'Bữa trưa', icon: 'utensils' as IconName },
  { id: 'dinner', label: 'Bữa tối', icon: 'moon' as IconName },
];

const FEATURE_CARDS: Array<{ id: RouteId; label: string; sub: string; icon?: IconName; mascot?: boolean; tint: string }> = [
  { id: 'mam', label: 'Măm AI', sub: 'Gợi ý món ngon', mascot: true, tint: 'bg-[#ECF6F0] text-[#1B5E34]' },
  { id: 'spin', label: 'Vòng quay', sub: 'Chọn món ngẫu nhiên', icon: 'sparkles', tint: 'bg-[#FFF3EC] text-[#D9531E]' },
  { id: 'fridge', label: 'Tủ lạnh', sub: 'Nấu với nguyên liệu sẵn', icon: 'shield', tint: 'bg-[#EEF6F0] text-[#1B5E34]' },
  { id: 'weekly', label: 'Thực đơn tuần', sub: 'Mâm cơm 3 món', icon: 'calendar', tint: 'bg-[#FEF7E6] text-[#B4690E]' },
  { id: 'nearby', label: 'Quán ngon', sub: 'Xác minh gần bạn', icon: 'pin', tint: 'bg-[#FFF1EB] text-[#D9531E]' },
];

const REGIONS_3 = [
  { id: 'bac', title: 'Ẩm thực Miền Bắc', sub: 'Thanh tao, chuẩn vị truyền thống Hà Nội', imgKey: '298' },
  { id: 'trung', title: 'Ẩm thực Miền Trung', sub: 'Đậm đà mắm ruốc, cay ấm đất cố đô', imgKey: '304' },
  { id: 'nam', title: 'Ẩm thực Miền Nam', sub: 'Phóng khoáng, hài hòa vị ngọt béo', imgKey: '310' },
];

export function HomePage({
  onNavigate,
  userName,
  dark,
  onToggleTheme,
}: {
  onNavigate: (r: RouteId, extra?: { dishId?: string; prompt?: string }) => void;
  userName: string;
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const { toast } = useAppUi();
  const [todayList, setTodayList] = useState<Dish[]>([]);
  const [catalog, setCatalog] = useState<Dish[]>([]);
  const [slot, setSlot] = useState('all');
  const [heroSearch, setHeroSearch] = useState('');
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  async function loadSuggestions() {
    setLoading(true);
    try {
      const [todayRes, catRes] = await Promise.all([
        apiGet<{ items?: Dish[] }>('/suggestions/today'),
        apiGet<{ items?: Dish[] }>('/dishes?limit=24'),
      ]);
      setTodayList(todayRes.items || []);
      setCatalog(catRes.items || []);
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSuggestions();
  }, []);

  const pool = useMemo(() => {
    const seen = new Set<string>();
    const merged: Dish[] = [];
    for (const d of [...todayList, ...catalog]) {
      const id = d.dish_id || d.id;
      if (id && !seen.has(id)) {
        seen.add(id);
        merged.push(d);
      }
    }
    const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const q = norm(heroSearch.trim());
    return merged.filter((d) => {
      if (q && !norm(d.dish_name || d.name || '').includes(q)) return false;
      if (slot === 'all') return true;
      const slots = (d as unknown as { meal_slots?: string[] }).meal_slots;
      if (Array.isArray(slots) && slots.length > 0) return slots.includes(slot);
      return true;
    });
  }, [todayList, catalog, slot, heroSearch]);

  const featured4 = pool.slice(0, 4);
  const seasonalDish = pool[4] || catalog[4] || pool[0] || null;
  const trending3 = pool.slice(5, 8).length >= 3 ? pool.slice(5, 8) : catalog.slice(0, 3);

  async function toggleQuickSave(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    setSavedIds((prev) => ({ ...prev, [id]: !prev[id] }));
    try {
      await apiPost('/me/collections', { dish_id: id });
      toast('Đã lưu món vào Bộ sưu tập cá nhân', 'herb');
    } catch {
      // ignore if demo
    }
  }

  function handleHeroSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (heroSearch.trim()) {
      onNavigate('explore');
    }
  }

  return (
    <div className="max-w-[1380px] mx-auto px-4 pt-3 pb-10 lg:px-7 lg:py-6">
      {/* Mobile Compact Header Bar (Brand + Location + Theme + Profile) */}
      <div className="lg:hidden flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-[10px] bg-[var(--tov-brand-primary)] text-white flex items-center justify-center shrink-0">
            <VnIcon name="leaf" className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="font-editorial text-[16px] leading-tight text-[var(--tov-brand-primary)] truncate">
              Taste of Vietnam
            </div>
            <div className="text-[11px] text-[var(--tov-text-muted)]">Biên Hòa · 26°C · Lá Guard bật</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Đổi chế độ sáng tối"
            className="w-9 h-9 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-center justify-center"
          >
            <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            aria-label="Thông báo"
            className="w-9 h-9 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-center justify-center"
          >
            <VnIcon name="bell" className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            aria-label="Hồ sơ cá nhân"
            className="w-9 h-9 rounded-full bg-[var(--tov-brand-primary)] text-white text-[11px] font-bold flex items-center justify-center"
          >
            {(userName || 'VN').slice(0, 2).toUpperCase()}
          </button>
        </div>
      </div>

      {/* Figma Make 2-Column Bento Grid: Main Content + 296px Right Companion Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_296px] gap-6 items-start">
        {/* CENTER MAIN FLOW */}
        <div className="space-y-6 min-w-0">
          {/* 1. Signature Soft-Blend Botanical Hero Banner */}
          <section
            className="relative rounded-[24px] overflow-hidden bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] min-h-[250px] lg:min-h-[272px] flex items-center"
            style={{ boxShadow: 'var(--tov-shadow-card)' }}
          >
            {/* Right Soft-Blended Dish Photograph */}
            <div className="hidden sm:block absolute inset-y-0 right-0 w-[56%] pointer-events-none">
              <img
                src={dishImageUrl('298')}
                alt="Phở Việt nóng hổi"
                className="w-full h-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background: dark
                    ? 'linear-gradient(90deg, #151C18 0%, rgba(21,28,24,0.88) 28%, rgba(21,28,24,0.18) 72%, rgba(21,28,24,0.05) 100%)'
                    : 'linear-gradient(90deg, #FFFFFF 0%, rgba(255,255,255,0.92) 28%, rgba(255,255,255,0.22) 72%, rgba(255,255,255,0.04) 100%)',
                }}
              />
            </div>

            <div className="relative z-10 p-5 sm:p-7 lg:p-8 max-w-[540px] w-full space-y-4">
              <div>
                <h1 className="font-editorial text-[32px] sm:text-[40px] leading-[1.08] tracking-[-0.03em]">
                  <span className="text-[var(--tov-brand-primary)] block">Hôm nay</span>
                  <span className="text-[var(--tov-accent)] italic font-extrabold">ăn gì?</span>
                </h1>
                <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-2">
                  Khám phá hương vị Việt, gợi ý món ngon đã lọc cứng dị ứng cho bạn mỗi ngày.
                </p>
              </div>

              {/* Embedded Search Input */}
              <form
                onSubmit={handleHeroSearchSubmit}
                className="flex items-center gap-2 h-[44px] px-4 rounded-full bg-[var(--tov-bg-surface)]/95 border border-[var(--tov-border-strong)] focus-within:border-[var(--tov-brand-primary)] shadow-xs transition-colors"
              >
                <VnIcon name="search" className="w-4 h-4 text-[var(--tov-text-muted)] shrink-0" />
                <input
                  type="text"
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  placeholder="Tìm món, nguyên liệu (phở, bún bò, cơm tấm)..."
                  className="flex-1 min-w-0 bg-transparent text-[13.5px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] focus:outline-none"
                />
                {heroSearch && (
                  <button
                    type="button"
                    onClick={() => setHeroSearch('')}
                    className="text-[12px] text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)] cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </form>

              {/* 4 Meal-Slot Pills */}
              <div className="flex flex-wrap items-center gap-2">
                {MEAL_SLOTS.map((m) => {
                  const active = slot === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSlot(m.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] border transition-all cursor-pointer ${
                        active
                          ? 'bg-[var(--tov-brand-primary)] text-white border-transparent font-semibold shadow-xs'
                          : 'bg-[var(--tov-bg-surface)]/95 text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] font-medium'
                      }`}
                    >
                      <VnIcon name={m.icon} className="w-3.5 h-3.5" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 2. 5 Illustrated Feature Shortcut Cards (Swipe row on Mobile -> 5-col Grid on Desktop) */}
          <section className="flex overflow-x-auto no-scrollbar gap-2.5 pb-1 sm:grid sm:grid-cols-5 sm:overflow-visible sm:gap-3">
            {FEATURE_CARDS.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className="w-[122px] sm:w-auto shrink-0 p-3 sm:p-3.5 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]/50 hover:-translate-y-0.5 transition-all flex flex-col items-center text-center gap-2 cursor-pointer"
                style={{ boxShadow: 'var(--tov-shadow-card)' }}
              >
                {card.mascot ? (
                  <MascotAvatar who="mam" size="w-11 h-11" className="border-0" />
                ) : (
                  <span className={`w-11 h-11 rounded-[14px] flex items-center justify-center ${card.tint}`}>
                    <VnIcon name={card.icon || 'sparkles'} className="w-5 h-5" />
                  </span>
                )}
                <div className="min-w-0 w-full">
                  <div className="text-[13.5px] font-bold text-[var(--tov-text-primary)] truncate">
                    {card.label}
                  </div>
                  <div className="text-[11px] text-[var(--tov-text-muted)] truncate mt-0.5">
                    {card.sub}
                  </div>
                </div>
              </button>
            ))}
          </section>

          {/* 3. Gợi ý cho bạn hôm nay — 4 Rich Photo Overlay Cards */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="font-editorial text-[20px] lg:text-[22px] text-[var(--tov-text-primary)]">
                  Gợi ý cho bạn hôm nay
                </h2>
                <VnIcon name="leaf" className="w-4 h-4 text-[var(--tov-brand-primary)]" />
              </div>
              <div className="flex items-center gap-3 text-[13px]">
                <button
                  type="button"
                  onClick={loadSuggestions}
                  className="font-semibold text-[var(--tov-brand-primary)] hover:opacity-80 cursor-pointer"
                >
                  Đổi gợi ý
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('explore')}
                  className="font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] cursor-pointer"
                >
                  Xem tất cả →
                </button>
              </div>
            </div>

            {loading && featured4.length === 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="aspect-[4/3.6] rounded-[18px] bg-[var(--tov-bg-elevated)] animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                {featured4.map((d, i) => {
                  const id = d.dish_id || d.id;
                  const name = d.dish_name || d.name;
                  const price = formatVnd(d.ref_price ?? d.price_vnd);
                  const prep = d.recipe_time_min || d.prep_minutes || 25;
                  return (
                    <div
                      key={id || i}
                      onClick={() => onNavigate('dish', { dishId: id })}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter') onNavigate('dish', { dishId: id }); }}
                      className="group relative aspect-[4/3.7] rounded-[18px] overflow-hidden bg-[var(--tov-bg-elevated)] cursor-pointer border border-[var(--tov-border-hairline)]"
                    >
                      <img
                        src={dishImageUrl(d.img_key, id)}
                        alt={name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />

                      {d.is_sponsored && (
                        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md text-white text-[10px] font-semibold">
                          Tài trợ
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={(e) => toggleQuickSave(e, id)}
                        aria-label={`Lưu ${name}`}
                        className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/95 text-[#132219] flex items-center justify-center shadow-sm hover:scale-105 transition-transform cursor-pointer"
                      >
                        <VnIcon
                          name="heart"
                          className={`w-4 h-4 ${savedIds[id] ? 'text-[var(--tov-accent)]' : 'text-[#4B5B51]'}`}
                        />
                      </button>

                      <div className="absolute inset-x-3 bottom-3 text-white">
                        <div className="font-bold text-[14.5px] leading-snug line-clamp-1">{name}</div>
                        <div className="text-[11.5px] text-white/85 flex items-center gap-1.5 mt-0.5 tabular-nums">
                          <span className="text-[#FBBF24]">★</span>
                          <span>4.8</span>
                          <span>·</span>
                          <span>{prep} phút</span>
                          <span>·</span>
                          <span>{price}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. Khám phá ẩm thực ba miền */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-editorial text-[20px] lg:text-[22px] text-[var(--tov-text-primary)]">
                Khám phá ẩm thực ba miền
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('culture')}
                className="text-[13px] font-semibold text-[var(--tov-brand-primary)] hover:opacity-80 cursor-pointer"
              >
                Câu chuyện di sản →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {REGIONS_3.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onNavigate('explore')}
                  className="group relative h-[126px] rounded-[18px] overflow-hidden text-left border border-[var(--tov-border-hairline)] cursor-pointer"
                >
                  <img
                    src={dishImageUrl(r.imgKey)}
                    alt={r.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D2315]/88 via-[#0D2315]/35 to-transparent" />
                  <div className="absolute inset-x-4 bottom-3.5 text-white">
                    <div className="font-bold text-[15px]">{r.title}</div>
                    <div className="text-[11.5px] text-white/80 line-clamp-1 mt-0.5">{r.sub}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* RIGHT SMART COMPANION RAIL (296px on xl Desktop, stacked cleanly below on Mobile) */}
        <aside className="space-y-4">
          {/* Card 1: Botanical Măm AI Gradient Card */}
          <div
            className="rounded-[22px] p-5 text-white space-y-4 relative overflow-hidden"
            style={{
              background: 'linear-gradient(155deg, #2D7A47 0%, #1B5E34 58%, #134424 100%)',
              boxShadow: 'var(--tov-shadow-card)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold text-[#C5F0D6] inline-flex items-center gap-1">
                  <VnIcon name="sparkles" className="w-3.5 h-3.5" />
                  <span>Trợ lý cá nhân</span>
                </div>
                <div className="font-editorial text-[24px] leading-tight mt-0.5">Măm AI</div>
                <p className="text-[12px] text-white/85 mt-1 leading-snug">
                  Gợi ý từ kho món thật & tủ lạnh của bạn
                </p>
              </div>
              <MascotAvatar who="mam" size="w-14 h-14" className="border-2 border-white/30 shadow-md shrink-0" />
            </div>

            <div className="p-3.5 rounded-[14px] bg-white/95 text-[#132219] space-y-1">
              <div className="text-[12.5px] font-bold">Bạn muốn ăn gì hôm nay?</div>
              <p className="text-[11.5px] text-[#4B5B51] leading-relaxed">
                Mình gợi ý món ngon, định lượng công thức và lịch nấu phù hợp khẩu vị & dị ứng Lá Guard.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('mam')}
              className="w-full h-[40px] rounded-full bg-[#EAF4ED] hover:bg-white text-[#144A28] text-[13px] font-bold transition-colors cursor-pointer"
            >
              Hỏi Măm AI →
            </button>
          </div>

          {/* Card 2: Món theo mùa (Seasonal Photo Card) */}
          {seasonalDish && (
            <button
              type="button"
              onClick={() => onNavigate('dish', { dishId: seasonalDish.dish_id || seasonalDish.id })}
              className="group relative w-full h-[168px] rounded-[22px] overflow-hidden text-left border border-[var(--tov-border-hairline)] cursor-pointer block"
              style={{ boxShadow: 'var(--tov-shadow-card)' }}
            >
              <img
                src={dishImageUrl(seasonalDish.img_key, seasonalDish.dish_id || seasonalDish.id)}
                alt={seasonalDish.dish_name || seasonalDish.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/30 to-black/15" />
              <span className="absolute top-3.5 left-3.5 px-2.5 py-1 rounded-full bg-[var(--tov-accent)] text-white text-[10.5px] font-bold">
                Món theo mùa
              </span>
              <div className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-2 text-white">
                <div className="min-w-0">
                  <div className="font-editorial text-[19px] leading-tight line-clamp-1">
                    {seasonalDish.dish_name || seasonalDish.name}
                  </div>
                  <div className="text-[11.5px] text-white/80 line-clamp-1 mt-0.5">
                    {REGION_LABEL[seasonalDish.region || ''] || 'Thanh mát chuẩn vị Việt'} ·{' '}
                    {formatVnd(seasonalDish.ref_price ?? seasonalDish.price_vnd)}
                  </div>
                </div>
                <span className="w-8 h-8 rounded-full bg-white text-[#132219] flex items-center justify-center shrink-0">
                  <VnIcon name="arrowRight" className="w-4 h-4" />
                </span>
              </div>
            </button>
          )}

          {/* Card 3: Xu hướng hôm nay (Trending Top 3) */}
          <div
            className="p-4 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3"
            style={{ boxShadow: 'var(--tov-shadow-card)' }}
          >
            <div className="flex items-center gap-1.5 font-editorial text-[15.5px] text-[var(--tov-text-primary)]">
              <VnIcon name="flame" className="w-4 h-4 text-[var(--tov-accent)]" />
              <span>Xu hướng hôm nay</span>
            </div>
            <div className="space-y-2">
              {trending3.slice(0, 3).map((d, idx) => {
                const id = d.dish_id || d.id;
                const name = d.dish_name || d.name;
                return (
                  <button
                    key={id || idx}
                    type="button"
                    onClick={() => onNavigate('dish', { dishId: id })}
                    className="w-full flex items-center gap-2.5 p-2 rounded-[12px] bg-[var(--tov-bg-subtle)] hover:bg-[var(--tov-brand-soft)] transition-colors text-left cursor-pointer group"
                  >
                    <span className="w-5 text-center text-[12px] font-extrabold text-[var(--tov-accent)] tabular-nums">
                      {idx + 1}
                    </span>
                    <img
                      src={dishImageUrl(d.img_key, id)}
                      alt={name}
                      className="w-9 h-9 rounded-[9px] object-cover shrink-0"
                    />
                    <span className="flex-1 min-w-0 text-[12.5px] font-semibold text-[var(--tov-text-primary)] truncate group-hover:text-[var(--tov-brand-primary)]">
                      {name}
                    </span>
                    <VnIcon name="arrowRight" className="w-3.5 h-3.5 text-[var(--tov-text-muted)] shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
