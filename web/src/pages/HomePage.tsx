import React, { useEffect, useState } from 'react';
import { apiGet, Dish, formatVnd, REGION_LABEL } from '../lib/api';
import { dishImageUrl } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { RouteId } from '../components/Shell';

const MOBILE_TABS = [
  { id: 'all', label: 'Gợi ý' },
  { id: 'breakfast', label: 'Bữa sáng' },
  { id: 'lunch', label: 'Bữa trưa' },
  { id: 'dinner', label: 'Bữa tối' },
  { id: 'snack', label: 'Ăn vặt' },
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
  const [heroDish, setHeroDish] = useState<Dish | null>(null);
  const [trio, setTrio] = useState<Dish[]>([]);
  const [totalDishes, setTotalDishes] = useState<number>(158);
  const [activeTab, setActiveTab] = useState('all');
  const [conciergePrompt, setConciergePrompt] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadSuggestions() {
    setLoading(true);
    try {
      const [todayRes, catRes] = await Promise.all([
        apiGet<{ items?: Dish[] }>('/suggestions/today'),
        apiGet<{ items?: Dish[]; total?: number }>('/dishes?limit=12'),
      ]);
      const todayItems = todayRes.items || [];
      const catItems = catRes.items || [];
      setTotalDishes(catRes.total || catItems.length || 158);

      const first = todayItems[0] || catItems[0] || null;
      setHeroDish(first);

      const usedIds = new Set(first ? [first.dish_id || first.id] : []);
      const nextCards: Dish[] = [];
      for (const item of [...todayItems.slice(1), ...catItems]) {
        const key = item.dish_id || item.id;
        if (key && !usedIds.has(key)) {
          usedIds.add(key);
          nextCards.push(item);
        }
        if (nextCards.length === 3) break;
      }
      setTrio(nextCards);
    } catch {
      // keep existing state on transient error
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSuggestions();
  }, []);

  const heroName = heroDish?.dish_name || heroDish?.name || 'Phở Bò Tái Nạm Hà Nội';
  const heroId = heroDish?.dish_id || heroDish?.id || 'DISH-101';
  const heroPrice = formatVnd(heroDish?.ref_price ?? heroDish?.price_vnd);
  const heroKcal = heroDish?.calories || 480;
  const heroPrep = heroDish?.recipe_time_min || heroDish?.prep_minutes || 25;

  function submitConcierge(e: React.FormEvent) {
    e.preventDefault();
    const q = conciergePrompt.trim() || 'Tối nay 4 người, 300k, có bé nhỏ, gần nhà';
    onNavigate('mam', { prompt: q });
  }

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-4 pb-8 lg:px-[64px] lg:pt-[44px] lg:pb-[56px] space-y-6 lg:space-y-[52px]">
      {/* Mobile Editorial Header — Exact 1:1 figma_mobile_home.png */}
      <div className="lg:hidden space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
              BIÊN HÒA · 26°C DỊU MÁT
            </div>
            <h1 className="font-editorial font-medium text-[30px] leading-[1.12] text-[var(--tov-text-primary)] mt-0.5">
              Hôm nay ăn gì?
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              aria-label="Tìm kiếm món ăn"
              className="w-9 h-9 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-center justify-center text-[var(--tov-text-primary)]"
            >
              <VnIcon name="search" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Đổi chế độ sáng tối"
              className="w-9 h-9 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-center justify-center text-[var(--tov-text-primary)]"
            >
              <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              aria-label="Hồ sơ cá nhân"
              className="w-9 h-9 rounded-full bg-[#161311] text-[#FDFBF7] text-[11px] font-semibold flex items-center justify-center overflow-hidden border border-[var(--tov-border-hairline)]"
            >
              {(userName || 'AL').slice(0, 2).toUpperCase()}
            </button>
          </div>
        </div>

        {/* Mobile Clean Underline Tabs */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--tov-border-hairline)] overflow-x-auto no-scrollbar">
          {MOBILE_TABS.map((t) => {
            const on = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  if (t.id !== 'all') onNavigate('explore');
                }}
                className={`shrink-0 pb-2.5 text-[13px] border-b-2 transition-colors ${
                  on
                    ? 'border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)] font-semibold'
                    : 'border-transparent text-[var(--tov-text-muted)] font-medium'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Magazine Hero — Mobile Full-Bleed Overlay · Desktop 1440px Exact 736px + 520px Split */}
      {loading && !heroDish ? (
        <div className="h-[360px] lg:h-[460px] rounded-[24px] bg-[var(--tov-bg-elevated)] animate-pulse" />
      ) : (
        <section className="relative lg:grid lg:grid-cols-[minmax(0,736fr)_minmax(0,520fr)] lg:gap-[56px] lg:items-center">
          {/* Editorial Dish Photograph */}
          <div className="relative h-[360px] lg:h-[460px] rounded-[24px] overflow-hidden shadow-md bg-[var(--tov-bg-elevated)]">
            <img
              src={dishImageUrl(heroDish?.img_key)}
              alt={heroName}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#161311]/90 via-[#161311]/20 to-[#161311]/15 lg:bg-gradient-to-b lg:from-[#161311]/20 lg:via-transparent lg:to-transparent pointer-events-none" />
            <span className="absolute top-[18px] left-[18px] lg:top-[22px] lg:left-[22px] px-[14px] py-[7px] rounded-full bg-[#161311]/60 backdrop-blur-md text-[#FDFBF7] text-[10.5px] font-semibold uppercase tracking-[0.08em]">
              LỰA CHỌN HÔM NAY · ĐÃ LỌC DỊ ỨNG
            </span>

            {/* Mobile Overlay Story */}
            <div className="lg:hidden absolute inset-x-0 bottom-0 p-5 text-[#FDFBF7] space-y-2.5">
              <h2 className="font-editorial font-medium text-[28px] leading-[1.15]">{heroName}</h2>
              <p className="text-[12.5px] text-[#FDFBF7]/85 leading-relaxed">
                {heroPrice} · {heroKcal} kcal · {heroDish?.reason || 'Phù hợp khẩu vị & ngân sách hôm nay'}
              </p>
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('nearby')}
                  className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FDFBF7] text-[12.5px] font-semibold shadow-sm"
                >
                  Đi ăn · Quán gần
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: heroId })}
                  className="px-5 py-2.5 rounded-full bg-[#161311]/45 backdrop-blur-md border border-white/25 text-[#FDFBF7] text-[12.5px] font-semibold"
                >
                  Tự nấu · {heroPrep} phút
                </button>
              </div>
            </div>
          </div>

          {/* Desktop Editorial Story Column — Exact 1:1 figma_desktop_home.png */}
          <div className="hidden lg:flex flex-col items-start gap-[22px]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
              GỢI Ý HÔM NAY · {heroName.toUpperCase()}
            </div>
            <h1 className="font-editorial font-medium text-[46px] leading-[52px] tracking-[-0.92px] text-[var(--tov-text-primary)]">
              {heroName} cho bữa ngon chuẩn vị
            </h1>
            <p className="text-[15.5px] leading-[25px] text-[var(--tov-text-secondary)] max-w-[500px]">
              {heroDish?.description ||
                heroDish?.reason ||
                'Hương vị truyền thống hài hòa, phù hợp hoàn hảo với khẩu vị, thời tiết hôm nay và ngân sách mỗi bữa của bạn.'}
            </p>

            <div className="w-full py-[14px] border-y border-[var(--tov-border-hairline)] flex items-start gap-[32px]">
              <div>
                <div className="text-[11.5px] text-[var(--tov-text-muted)]">Giá tham khảo</div>
                <div className="text-[14px] font-semibold text-[var(--tov-text-primary)] tabular-nums mt-0.5">
                  {heroPrice}
                </div>
              </div>
              <div>
                <div className="text-[11.5px] text-[var(--tov-text-muted)]">Vùng miền</div>
                <div className="text-[14px] font-semibold text-[var(--tov-text-primary)] mt-0.5">
                  {heroDish?.region ? (REGION_LABEL[heroDish.region] || 'Ẩm thực Việt') : 'Ẩm thực Việt'}
                </div>
              </div>
              <div>
                <div className="text-[11.5px] text-[var(--tov-text-muted)]">Tự nấu tại nhà</div>
                <div className="text-[14px] font-semibold text-[var(--tov-text-primary)] tabular-nums mt-0.5">
                  {heroPrep} phút · {heroKcal} kcal
                </div>
              </div>
            </div>

            <div className="flex items-center gap-[12px]">
              <button
                type="button"
                onClick={() => onNavigate('nearby')}
                className="px-[26px] py-[14px] rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-[#FDFBF7] text-[14px] font-semibold transition-colors cursor-pointer"
              >
                Đi ăn · Quán đang mở
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dish', { dishId: heroId })}
                className="px-[26px] py-[14px] rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)] text-[14px] font-semibold transition-colors cursor-pointer"
              >
                Xem công thức {heroPrep} phút
              </button>
            </div>

            <p className="text-[12px] font-medium text-[var(--tov-herb)]">
              Đã lọc cứng dị ứng thực phẩm theo hồ sơ khẩu vị cá nhân.
            </p>
          </div>
        </section>
      )}

      {/* Curated Trio Section — Exact 1:1 Figma 3-Col Desktop / 2-Col Mobile Borderless Grid */}
      <section className="space-y-4 lg:space-y-[22px]">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-editorial font-medium text-[22px] lg:text-[28px] leading-tight text-[var(--tov-text-primary)]">
            Gợi ý tiếp theo cho hôm nay
          </h2>
          <div className="flex items-center gap-6 text-[13px] lg:text-[13.5px]">
            <button
              type="button"
              onClick={loadSuggestions}
              className="font-semibold text-[var(--tov-brand-primary)] hover:opacity-80 cursor-pointer"
            >
              Đổi 3 món khác
            </button>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="hidden sm:inline font-medium text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] cursor-pointer"
            >
              Xem toàn bộ {totalDishes} món →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-[32px]">
          {trio.map((d, i) => {
            const id = d.dish_id || d.id;
            const name = d.dish_name || d.name;
            const price = formatVnd(d.ref_price ?? d.price_vnd);
            const region = REGION_LABEL[d.region || ''] || 'Món Việt';
            return (
              <button
                key={id || i}
                type="button"
                onClick={() => onNavigate('dish', { dishId: id })}
                className={`group text-left flex flex-col gap-2.5 cursor-pointer ${
                  i === 2 ? 'col-span-2 lg:col-span-1' : ''
                }`}
              >
                <div className="relative w-full h-[140px] lg:h-[224px] rounded-[18px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                  <img
                    src={dishImageUrl(d.img_key)}
                    alt={name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  {d.is_sponsored && (
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#161311]/70 backdrop-blur-md text-[#FDFBF7] text-[10px] font-semibold">
                      Tài trợ
                    </span>
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-[14.5px] lg:text-[16px] text-[var(--tov-text-primary)] truncate">
                      {name}
                    </span>
                    <span className="font-semibold text-[13.5px] lg:text-[15px] text-[var(--tov-brand-primary)] tabular-nums shrink-0">
                      {price}
                    </span>
                  </div>
                  <div className="text-[12px] lg:text-[12.5px] text-[var(--tov-text-muted)] truncate">
                    {region} · {d.calories || 480} kcal · {d.reason || 'Phù hợp khẩu vị hôm nay'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Espresso Măm AI Concierge Bar — Exact 1:1 figma_desktop_home.png */}
      <form
        onSubmit={submitConcierge}
        className="rounded-[20px] bg-[#161311] border border-white/10 px-5 py-5 lg:px-[36px] lg:py-[24px] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 shadow-lg"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <MascotAvatar who="mam" size="w-12 h-12" className="border-white/15" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.11em] text-[#E88253]">
              MĂM AI CONCIERGE · GỢI Ý THEO NGỮ CẢNH THỰC TẾ
            </div>
            <div className="font-editorial font-medium text-[20px] lg:text-[26px] text-[#FDFBF7] leading-snug">
              Chưa biết tối nay cả nhà ăn gì?
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-full pl-5 pr-1.5 py-1.5 w-full lg:w-[540px] shrink-0">
          <input
            type="text"
            value={conciergePrompt}
            onChange={(e) => setConciergePrompt(e.target.value)}
            placeholder='Thử hỏi: "Tối nay 4 người, 300k, có bé nhỏ, gần nhà..."'
            className="flex-1 min-w-0 bg-transparent border-0 text-[13px] text-[#FDFBF7] placeholder:text-[#FDFBF7]/55 focus:outline-none"
          />
          <button
            type="submit"
            className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-[#FDFBF7] text-[13px] font-semibold shrink-0 transition-colors cursor-pointer"
          >
            Hỏi Măm
          </button>
        </div>
      </form>
    </div>
  );
}
