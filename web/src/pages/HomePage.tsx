import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, Dish, formatVnd, REGION_LABEL, trackEvent } from '../lib/api';
import { dishImageUrl, handleFoodImgError } from '../lib/imageMap';
import { IconName, MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

const CATEGORIES: Array<{ id: string; label: string; imgKey: string }> = [
  { id: 'all', label: 'Gợi ý hôm nay', imgKey: 'pho' },
  { id: 'noodle', label: 'Phở & Bún', imgKey: 'bun_cha_thit_nuong' },
  { id: 'rice', label: 'Cơm nhà', imgKey: 'com_nha_kho' },
  { id: 'quick', label: 'Nhanh ≤ 20p', imgKey: 'banh_mi' },
  { id: 'budget', label: 'Dưới 40k', imgKey: 'goi_cuon_nom' },
  { id: 'veg', label: 'Thanh đạm', imgKey: 'canh_chua' },
];

const QUICK_TOOLS: Array<{ id: RouteId; label: string; sub: string; icon: IconName; accent: string; bg: string; extra?: { tab?: string } }> = [
  { id: 'mam', label: 'Măm AI', sub: 'Hỏi món & ảnh', icon: 'chefHat', accent: 'text-[#E8452C]', bg: 'bg-[#FFF0ED] dark:bg-[#E8452C]/15' },
  { id: 'nearby', label: 'Quán gần', sub: 'Bản đồ Biên Hòa', icon: 'pin', accent: 'text-[#108A4E]', bg: 'bg-[#E9F7F0] dark:bg-[#108A4E]/15' },
  { id: 'weekly', label: 'Thực đơn tuần', sub: 'Mâm cơm 3 món', icon: 'calendar', accent: 'text-[#D97706]', bg: 'bg-[#FEF3C7] dark:bg-[#D97706]/15' },
  { id: 'fridge', label: 'Tủ lạnh AI', sub: 'Cứu hạn dùng', icon: 'shield', accent: 'text-[#0284C7]', bg: 'bg-[#E0F2FE] dark:bg-[#0284C7]/15' },
  { id: 'spin', label: 'Vòng quay', sub: 'Hộp mù & quẻ', icon: 'sparkles', accent: 'text-[#7C3AED]', bg: 'bg-[#F3E8FF] dark:bg-[#7C3AED]/15' },
  { id: 'booking', label: 'Đặt bàn', sub: 'Giữ chỗ & ưu đãi', icon: 'utensils', accent: 'text-[#DB2777]', bg: 'bg-[#FCE7F3] dark:bg-[#DB2777]/15' },
  { id: 'community', label: 'Ăn nhóm', sub: 'Bình chọn & bếp', icon: 'users', accent: 'text-[#0D9488]', bg: 'bg-[#CCFBF1] dark:bg-[#0D9488]/15', extra: { tab: 'poll' } },
];

type MealSlotId = 'breakfast' | 'lunch' | 'snack' | 'dinner';

function detectDefaultMealSlot(): MealSlotId {
  const h = new Date().getHours();
  if (h < 10) return 'breakfast';
  if (h < 14) return 'lunch';
  if (h < 17) return 'snack';
  return 'dinner';
}

const MEAL_SLOTS: Array<{ id: MealSlotId; label: string }> = [
  { id: 'breakfast', label: 'Sáng' },
  { id: 'lunch', label: 'Trưa' },
  { id: 'snack', label: 'Chiều' },
  { id: 'dinner', label: 'Tối' },
];

const AI_CHIPS = [
  'Tối nay 4 người, 300k, có bé nhỏ',
  'Món nước ấm bụng dưới 50k',
  'Dùng đồ trong tủ lạnh nấu nhanh',
  'Gợi ý món chay thanh đạm',
];

const REGIONAL_DISCOVERY: Array<{
  id: string;
  title: string;
  sub: string;
  imgKey: string;
  tag: string;
}> = [
  {
    id: 'bac',
    title: 'Ẩm thực Miền Bắc',
    sub: 'Thanh tao, chuẩn vị nước dùng & gia vị truyền thống',
    imgKey: 'pho',
    tag: 'Hà Nội · Đồng bằng Bắc Bộ',
  },
  {
    id: 'trung',
    title: 'Ẩm thực Miền Trung',
    sub: 'Đậm đà, cay nồng sả ớt & tinh hoa cung đình Huế',
    imgKey: 'bun_bo_hue',
    tag: 'Huế · Đà Nẵng · Quảng Nam',
  },
  {
    id: 'nam',
    title: 'Ẩm thực Miền Nam',
    sub: 'Hào sảng, chua ngọt tự nhiên & phong phú miệt vườn',
    imgKey: 'canh_chua',
    tag: 'Sài Gòn · Biên Hòa · Miền Tây',
  },
  {
    id: 'toan_quoc',
    title: 'Món Ngon Toàn Quốc',
    sub: 'Cơm nhà, bánh mì, gỏi cuốn & món ăn quen thuộc khắp 3 miền',
    imgKey: 'com_tam',
    tag: 'Phổ biến · Cả nước',
  },
];

export function HomePage({
  onNavigate,
  userName,
  dark,
  onToggleTheme,
}: {
  onNavigate: (r: RouteId, extra?: { dishId?: string; placeId?: string; prompt?: string; region?: string; tab?: string }) => void;
  userName: string;
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const { toast, t, lang } = useAppUi();
  const [todayList, setTodayList] = useState<Dish[]>([]);
  const [weatherLabel, setWeatherLabel] = useState<string>('Khu vực của bạn');
  const [catalog, setCatalog] = useState<Dish[]>([]);
  const [totalDishes, setTotalDishes] = useState<number>(0);
  const [mode, setMode] = useState<'eat_out' | 'cook'>('eat_out');
  const [mealSlot, setMealSlot] = useState<MealSlotId>(() => detectDefaultMealSlot());
  const [cooldownNote, setCooldownNote] = useState<string>('');
  const [category, setCategory] = useState('all');
  const [conciergePrompt, setConciergePrompt] = useState('');
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshOffset, setRefreshOffset] = useState(0);
  const [pendingOrder, setPendingOrder] = useState<{ id: string; dish_name?: string; place_name?: string; partner?: string; created_at?: string } | null>(null);
  const [confirmingOrder, setConfirmingOrder] = useState(false);
  const impressedRef = React.useRef<Set<string>>(new Set());

  const [loadError, setLoadError] = useState<string | null>(null);

  // Load 24-item catalog once on mount instead of re-fetching on every mode/meal-slot toggle
  useEffect(() => {
    apiGet<{ items?: Dish[]; total?: number }>('/dishes?limit=24&page=1')
      .then((catRes) => {
        const safeMeals = (catRes.items || []).filter((d) => (d as Dish & { category?: string }).category !== 'drink');
        setCatalog(safeMeals);
        setTotalDishes(catRes.total || safeMeals.length || 0);
      })
      .catch(() => {});
  }, []);

  async function loadSuggestions(targetMode: 'eat_out' | 'cook' = mode, isRefresh = false, targetSlot: MealSlotId = mealSlot) {
    setLoading(true);
    setLoadError(null);
    try {
      const t0 = performance.now();
      const todayRes = await apiGet<{
        items?: Dish[];
        reasons?: string[];
        cooldown_skipped_count?: number;
        area_name?: string;
        location_name?: string;
        weather?: { temp_c?: number; temperature_c?: number; label?: string; summary?: string; area_name?: string };
        live_weather?: { temp_c?: number; temperature_c?: number; label?: string; area_name?: string };
      }>(`/suggestions/today?mode=${targetMode}&meal_slot=${targetSlot}`);
      const items = (todayRes.items || []).filter((d) => (d as Dish & { category?: string }).category !== 'drink');
      setTodayList(items);
      const cdCount = Number(todayRes.cooldown_skipped_count || 0);
      const cdReason = (todayRes.reasons || []).find((r) => /72h|vừa ăn|gần đây/i.test(String(r)));
      setCooldownNote(cdCount > 0 ? `Đã tự né ${cdCount} món vừa ăn 72h` : cdReason ? String(cdReason) : '');
      if (isRefresh) {
        setRefreshOffset((o) => o + 1);
        trackEvent('suggestion_swiped', { mode: targetMode, meal_slot: targetSlot, count: items.length });
      } else {
        setRefreshOffset(0);
      }
      if (items.length > 0) {
        trackEvent('suggestion_shown', {
          items: items.length,
          sponsored: items.filter((d) => d.is_sponsored).length,
          dish_ids: items.map((d) => d.id || d.dish_id).slice(0, 5),
          latency_ms: Math.round(performance.now() - t0),
        });
        items
          .filter((d) => d.is_sponsored)
          .forEach((d) => {
            const did = d.dish_id || d.id;
            const campId = (d as Dish & { campaign_id?: string }).campaign_id || did;
            if (campId && !impressedRef.current.has(campId)) {
              impressedRef.current.add(campId);
              trackEvent('ad_impression', { dish_id: did, campaign_id: campId });
            }
          });
      }
      const w = todayRes.live_weather || todayRes.weather;
      const areaPrefix = (w?.area_name || todayRes.area_name || todayRes.location_name || '').trim() || 'Biên Hòa';
      const temp = w?.temp_c ?? w?.temperature_c;
      if (typeof temp === 'number' && Number.isFinite(temp)) {
        const lbl = (w?.label || '').trim();
        setWeatherLabel(lbl && lbl.includes('°C') ? `${areaPrefix} · ${lbl}` : `${areaPrefix} · ${Math.round(temp)}°C${lbl ? ` · ${lbl}` : ''}`);
      } else if (areaPrefix) {
        setWeatherLabel(areaPrefix);
      }
    } catch (err) {
      setLoadError((err as Error).message || 'Không tải được gợi ý hôm nay — vui lòng kiểm tra mạng.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSuggestions(mode, false, mealSlot);
  }, [mode, mealSlot]);

  useEffect(() => {
    apiGet<{ collections?: Array<{ dish_ids?: string[] }> }>('/me/collections')
      .then((res) => {
        const map: Record<string, boolean> = {};
        (res.collections || []).forEach((c) => (c.dish_ids || []).forEach((id) => { map[id] = true; }));
        setSavedIds(map);
      })
      .catch(() => undefined);
    apiGet<{ items?: Array<{ id: string; dish_name?: string; place_name?: string; partner?: string; created_at?: string; loopback_confirmed_eaten?: boolean }>; redirects?: Array<{ id: string; dish_name?: string; place_name?: string; partner?: string; created_at?: string; loopback_confirmed_eaten?: boolean }> }>('/orders/redirects')
      .then((res) => {
        const list = res.items || res.redirects || [];
        const cutoff = Date.now() - 24 * 3600 * 1000;
        const recent = list.find((o) => !o.loopback_confirmed_eaten && (!o.created_at || Date.parse(o.created_at) >= cutoff));
        setPendingOrder(recent || null);
      })
      .catch(() => undefined);
  }, []);

  const pool = useMemo(() => {
    const seen = new Set<string>();
    const merged: Dish[] = [];
    // Prefer todayList (already filtered for 72h cooldown, open places, meal_slot, allergies & no drinks);
    // only pad with meal-only catalog items when todayList has < 9 dishes so hero/top picks never violate cooldown.
    const sourceList = todayList.length >= 9 ? todayList : [...todayList, ...catalog];
    for (const d of sourceList) {
      if ((d as Dish & { category?: string }).category === 'drink') continue;
      const id = d.dish_id || d.id;
      if (id && !seen.has(id)) {
        seen.add(id);
        merged.push(d);
      }
    }
    const norm = (s: string) =>
      s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    const filtered = merged.filter((d) => {
      const n = norm(d.dish_name || d.name || '');
      const price = d.ref_price ?? d.price_vnd ?? 45000;
      const prep = d.recipe_time_min || d.prep_minutes || 25;
      if (category === 'noodle') return /(pho|bun|mi|hu tieu|banh canh)/.test(n);
      if (category === 'rice') return /(com|thit kho|ca kho|canh)/.test(n);
      if (category === 'quick') return prep <= 20;
      if (category === 'budget') return price <= 40000;
      if (category === 'veg') return /(chay|canh|goi|dau hu|rau)/.test(n) || (d.calories ? d.calories <= 420 : false);
      return true;
    });
    if (refreshOffset > 0 && filtered.length > 1) {
      const shift = refreshOffset % filtered.length;
      return [...filtered.slice(shift), ...filtered.slice(0, shift)];
    }
    return filtered;
  }, [todayList, catalog, category, refreshOffset]);

  const heroDish = pool[0] || todayList[0] || catalog[0] || null;
  const gridDishes = pool.slice(1, 9);
  const heroIdForFilter = heroDish?.dish_id || heroDish?.id || '';
  const isWarmWeather = /nắng|3[0-9]°|2[89]°/i.test(weatherLabel);
  const seasonalDish =
    catalog.find(
      (d) =>
        (d.dish_id || d.id) !== heroIdForFilter &&
        (isWarmWeather
          ? /canh chua|gỏi cuốn|bún chả|bánh xèo|gỏi/i.test(d.name || d.dish_name || '')
          : /bò hầm|bún bò|phở|cá kho|mì quảng|canh chua/i.test(d.name || d.dish_name || ''))
    ) ||
    pool[4] ||
    catalog[2] ||
    heroDish;
  const trendingDishes = useMemo(() => {
    const exclude = new Set([heroIdForFilter, seasonalDish?.dish_id || seasonalDish?.id || '']);
    const candidates = [...catalog, ...pool].filter((d) => {
      const id = d.dish_id || d.id;
      return id && !exclude.has(id);
    });
    const seen = new Set<string>();
    const out: Dish[] = [];
    for (const d of candidates) {
      const id = d.dish_id || d.id;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(d);
      if (out.length === 3) break;
    }
    return out.length ? out : pool.slice(1, 4);
  }, [catalog, pool, heroIdForFilter, seasonalDish]);

  const heroName = heroDish?.dish_name || heroDish?.name || '';
  const heroId = heroDish?.dish_id || heroDish?.id || '';
  const heroPrice = formatVnd(heroDish?.ref_price ?? heroDish?.price_vnd);
  const heroKcal = heroDish?.calories || 0;
  const heroPrep = heroDish?.recipe_time_min || heroDish?.prep_minutes || null;
  const heroRegion = heroDish?.region ? REGION_LABEL[heroDish.region] || 'Ẩm thực Việt' : 'Ẩm thực Việt';

  function openDishWithTracking(d: Dish) {
    const id = d.dish_id || d.id;
    if (d.is_sponsored) {
      const campId = (d as Dish & { campaign_id?: string }).campaign_id;
      trackEvent('ad_click', { dish_id: id, ...(campId ? { campaign_id: campId } : {}) });
      if (campId) {
        apiPost(`/ads/campaigns/${encodeURIComponent(campId)}/click`, {}).catch(() => {});
      }
    }
    onNavigate('dish', { dishId: id });
  }

  async function toggleQuickSave(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    const nextSaved = !savedIds[id];
    setSavedIds((prev) => ({ ...prev, [id]: nextSaved }));
    try {
      if (nextSaved) {
        await apiPost('/me/collections', { dish_id: id });
        toast('Đã lưu vào Bộ sưu tập cá nhân', 'herb');
      } else {
        await apiDelete(`/me/collections/${encodeURIComponent(id)}`);
        toast('Đã bỏ lưu món khỏi Bộ sưu tập', 'espresso');
      }
    } catch (err) {
      setSavedIds((prev) => ({ ...prev, [id]: !nextSaved }));
      toast((err as Error).message || 'Không cập nhật được bộ sưu tập', 'danger');
    }
  }

  function submitConcierge(e: React.FormEvent) {
    e.preventDefault();
    const q = conciergePrompt.trim() || AI_CHIPS[0];
    onNavigate('mam', { prompt: q });
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-2.5 pb-10 lg:px-10 xl:px-12 lg:pt-6 lg:pb-14 space-y-4 lg:space-y-8">
      {/* Top Location + Mode Switch Bar (DoorDash / Grubhub / Wolt Pattern) */}
      {pendingOrder && (
        <div className="p-3.5 sm:p-4 rounded-[20px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/30 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
              🛵 XÁC NHẬN ĐƠN VỪA MỞ {pendingOrder.partner ? `(${pendingOrder.partner.toUpperCase()})` : ''}
            </div>
            <div className="text-[13.5px] font-semibold text-[var(--tov-text-primary)] mt-0.5">
              Bạn đã ăn <strong>{pendingOrder.dish_name || 'món vừa đặt'}</strong>
              {pendingOrder.place_name ? ` tại ${pendingOrder.place_name}` : ''} chưa?
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={confirmingOrder}
              onClick={async () => {
                setConfirmingOrder(true);
                try {
                  await apiPost(`/orders/${encodeURIComponent(pendingOrder.id)}/confirm-eaten`, {});
                  toast('Đã ghi nhận bữa ăn, cập nhật calo hôm nay & tránh gợi ý lặp 72 giờ!', 'herb');
                  setPendingOrder(null);
                } catch (err) {
                  toast((err as Error).message || 'Không thể xác nhận đơn lúc này', 'danger');
                } finally {
                  setConfirmingOrder(false);
                }
              }}
              className="px-4 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
            >
              ✓ Đã ăn rồi
            </button>
            <button
              type="button"
              onClick={() => setPendingOrder(null)}
              className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[12px] font-semibold text-[var(--tov-text-muted)] cursor-pointer"
            >
              Để sau
            </button>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('nearby')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] transition-colors cursor-pointer"
          >
            <VnIcon name="pin" className="w-4 h-4 text-[var(--tov-brand-primary)] shrink-0" />
            <span className="text-[13px] font-semibold text-[var(--tov-text-primary)] truncate">
              {weatherLabel}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] sm:text-[12px] font-semibold cursor-pointer shrink-0"
          >
            <VnIcon name="shield" className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Lá Guard</span>
            <span className="hidden sm:inline">{t('home.laGuard')}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          {cooldownNote && (
            <span className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-medium text-[var(--tov-text-secondary)]">
              🛡 {cooldownNote}
            </span>
          )}
          <div className="hidden md:inline-flex p-0.5 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
            {MEAL_SLOTS.map((ms) => (
              <button
                key={ms.id}
                type="button"
                onClick={() => setMealSlot(ms.id)}
                className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold transition-all cursor-pointer ${
                  mealSlot === ms.id
                    ? 'bg-[var(--tov-brand-primary)] text-white shadow-xs'
                    : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
                }`}
              >
                {ms.label}
              </button>
            ))}
          </div>
          {/* Desktop Segmented Mode Pill: Đi ăn quán | Tự nấu */}
          <div className="hidden sm:inline-flex p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
            <button
              type="button"
              onClick={() => setMode('eat_out')}
              className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold transition-all cursor-pointer ${
                mode === 'eat_out'
                  ? 'bg-[var(--tov-espresso)] text-white shadow-xs'
                  : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
              }`}
            >
              {t('home.dineOut')}
            </button>
            <button
              type="button"
              onClick={() => setMode('cook')}
              className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold transition-all cursor-pointer ${
                mode === 'cook'
                  ? 'bg-[var(--tov-espresso)] text-white shadow-xs'
                  : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
              }`}
            >
              {t('home.cookHome')}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Compact Greeting + Mode Toggle + Search Pill (DoorDash / Grubhub pattern) */}
      <div className="lg:hidden space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="font-editorial font-bold text-[22px] leading-tight text-[var(--tov-text-primary)]">
            {t('home.greeting')}
          </div>
          <div className="inline-flex sm:hidden p-0.5 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
            <button
              type="button"
              onClick={() => setMode('eat_out')}
              className={`px-3 py-1 rounded-full text-[11.5px] font-semibold ${
                mode === 'eat_out' ? 'bg-[var(--tov-espresso)] text-white' : 'text-[var(--tov-text-secondary)]'
              }`}
            >
              Đi ăn
            </button>
            <button
              type="button"
              onClick={() => setMode('cook')}
              className={`px-3 py-1 rounded-full text-[11.5px] font-semibold ${
                mode === 'cook' ? 'bg-[var(--tov-espresso)] text-white' : 'text-[var(--tov-text-secondary)]'
              }`}
            >
              Tự nấu
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:hidden">
          <div className="flex-1 grid grid-cols-4 p-0.5 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
            {MEAL_SLOTS.map((ms) => (
              <button
                key={ms.id}
                type="button"
                onClick={() => setMealSlot(ms.id)}
                className={`py-1.5 rounded-full text-[11.5px] font-semibold transition-all cursor-pointer ${
                  mealSlot === ms.id
                    ? 'bg-[var(--tov-brand-primary)] text-white shadow-xs'
                    : 'text-[var(--tov-text-secondary)]'
                }`}
              >
                {ms.label}
              </button>
            ))}
          </div>
        </div>
        {cooldownNote && (
          <div className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-medium text-[var(--tov-text-secondary)]">
            🛡 {cooldownNote}
          </div>
        )}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('tov:open-quick-search'))}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[13px] active:scale-[0.99] transition-transform cursor-pointer"
        >
          <VnIcon name="search" className="w-4 h-4 shrink-0" />
          <span>Tìm phở, cơm tấm, quán gần Biên Hòa...</span>
        </button>
      </div>

      {/* CREME + DoorDash Visual Category Story Strip */}
      <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
        {CATEGORIES.map((c) => {
          const active = category === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`shrink-0 inline-flex items-center gap-2 pl-1.5 pr-4 py-1.5 rounded-full border text-[13px] transition-all cursor-pointer ${
                active
                  ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold shadow-xs'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-border-strong)] font-medium'
              }`}
            >
              <img
                src={dishImageUrl(c.imgKey)}
                alt=""
                className="w-7 h-7 rounded-full object-cover shrink-0"
              />
              <span>{c.label}</span>
            </button>
          );
        })}
      </div>

      {/* Modern Crisp Hero Card (Zero Serif Wall-of-Text — Appetizing Photo + Clear CTA) */}
      {loading && !heroDish ? (
        <div className="h-[340px] lg:h-[380px] rounded-[24px] bg-[var(--tov-bg-elevated)] animate-pulse" />
      ) : !heroDish ? (
        <section className="p-8 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center space-y-3">
          <div className="inline-flex px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold">
            Lá Guard đang lọc theo dị ứng khai báo
          </div>
          <h2 className="font-editorial text-[22px] text-[var(--tov-text-primary)]">
            Không có món khớp bộ lọc hiện tại
          </h2>
          <p className="text-[13.5px] text-[var(--tov-text-muted)] max-w-[460px] mx-auto">
            Hãy chuyển sang "Gợi ý hôm nay" hoặc hỏi Măm AI để tìm phương án an toàn phù hợp khẩu vị và dị ứng của bạn.
          </p>
          <div className="flex justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[13px] font-semibold cursor-pointer"
            >
              Xem tất cả món an toàn
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mam')}
              className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
            >
              Hỏi Măm AI
            </button>
          </div>
        </section>
      ) : (
        <section
          className="rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] overflow-hidden lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"
          style={{ boxShadow: 'var(--tov-shadow-card)' }}
        >
          {loadError && (
        <div className="p-4 rounded-[18px] bg-[var(--tov-danger-soft)] border border-[var(--tov-danger)]/25 flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-[var(--tov-danger)]">{loadError}</span>
          <button
            type="button"
            onClick={() => loadSuggestions(mode, false, mealSlot)}
            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-danger)] text-white text-[12px] font-semibold shrink-0 cursor-pointer"
          >
            ↻ Thử lại
          </button>
        </div>
      )}

      {/* Full-Bleed Crisp Food Photo */}
          <div
            onClick={() => openDishWithTracking(heroDish)}
            className="relative h-[190px] sm:h-[290px] lg:h-[380px] bg-[var(--tov-bg-elevated)] overflow-hidden cursor-pointer group"
          >
            <img
              src={dishImageUrl(heroDish?.img_key, heroId, heroName)}
              alt={heroName}
              onError={(e) => handleFoodImgError(e, heroId, heroName)}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15 pointer-events-none" />
            <div className="absolute top-4 left-4 flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-black/65 backdrop-blur-md text-white text-[11.5px] font-semibold">
                {t('home.topPick')}
              </span>
              {heroDish?.is_sponsored && (
                <span className="px-2.5 py-1 rounded-full bg-[#0F0F12]/80 backdrop-blur-md text-white text-[11px] font-semibold">
                  Tài trợ
                </span>
              )}
              {heroDish?.verified_badge && (
                <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11px] font-bold">
                  ✓ Đã kiểm duyệt
                </span>
              )}
              <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb)]/90 text-white text-[11px] font-semibold">
                Đã lọc dị ứng
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => toggleQuickSave(e, heroId)}
              aria-label="Lưu món"
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/90 text-[#0F0F12] flex items-center justify-center shadow-sm hover:scale-105 transition-transform cursor-pointer"
            >
              <VnIcon
                name="bookmark"
                className={`w-4 h-4 ${savedIds[heroId] ? 'text-[var(--tov-brand-primary)]' : ''}`}
              />
            </button>
          </div>

          {/* Crisp App Action Panel */}
          <div className="p-4 lg:p-8 flex flex-col justify-between gap-3.5 lg:gap-5">
            <div className="space-y-2 lg:space-y-3">
              <div className="flex items-center gap-2 text-[11.5px] lg:text-[12px] font-semibold text-[var(--tov-brand-primary)]">
                <span>{heroRegion}</span>
                <span className="text-[var(--tov-text-muted)]">·</span>
                <span className="text-[var(--tov-text-muted)] font-medium">
                  {mode === 'eat_out' ? 'Quán xác minh đang mở' : 'Công thức chuẩn vị tại nhà'}
                </span>
              </div>

              <h1 className="font-editorial text-[22px] sm:text-[26px] lg:text-[34px] leading-[1.15] text-[var(--tov-text-primary)]">
                {heroName}
              </h1>

              <p className="text-[13px] lg:text-[14px] leading-relaxed text-[var(--tov-text-secondary)] line-clamp-2">
                {heroDish?.description ||
                  heroDish?.reason ||
                  'Hương vị đậm đà chuẩn vị Việt, đã lọc theo dị ứng khai báo và khớp ngân sách bữa ăn hôm nay.'}
              </p>

              {/* Crisp Stat Pills */}
              <div className="flex flex-wrap items-center gap-1.5 lg:gap-2 pt-0.5">
                <span className="px-2.5 lg:px-3 py-1 lg:py-1.5 rounded-[10px] bg-[var(--tov-bg-elevated)] text-[12.5px] lg:text-[13px] font-bold text-[var(--tov-text-primary)] tabular-nums">
                  {heroPrice}
                </span>
                {heroPrep ? (
                  <span className="px-2.5 lg:px-3 py-1 lg:py-1.5 rounded-[10px] bg-[var(--tov-bg-elevated)] text-[12.5px] lg:text-[13px] font-semibold text-[var(--tov-text-secondary)] tabular-nums">
                    {heroPrep} phút
                  </span>
                ) : null}
                {heroKcal > 0 && (
                  <span className="px-2.5 lg:px-3 py-1 lg:py-1.5 rounded-[10px] bg-[var(--tov-bg-elevated)] text-[12.5px] lg:text-[13px] font-semibold text-[var(--tov-text-secondary)] tabular-nums">
                    {Math.round(heroKcal)} kcal
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 lg:gap-2.5 pt-2.5 border-t border-[var(--tov-border-hairline)]">
              <button
                type="button"
                onClick={() =>
                  mode === 'eat_out'
                    ? onNavigate('nearby', { placeId: (heroDish as Dish & { nearest_place?: { place_id?: string } })?.nearest_place?.place_id })
                    : onNavigate('dish', { dishId: heroId })
                }
                className="flex-1 min-w-0 h-[42px] lg:h-[44px] px-3 sm:px-4 lg:px-5 rounded-[12px] bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white text-[13px] sm:text-[13.5px] lg:text-[14px] font-semibold transition-colors cursor-pointer truncate"
              >
                {mode === 'eat_out' ? (
                  <>
                    <span className="sm:hidden">{lang === 'en' ? 'Dine out · Open' : 'Đi ăn · Quán mở'}</span>
                    <span className="hidden sm:inline">{t('home.dineOutCta')}</span>
                  </>
                ) : lang === 'en' ? (
                  `Start cooking${heroPrep ? ` · ${heroPrep}m` : ''}`
                ) : (
                  `Bắt đầu nấu${heroPrep ? ` · ${heroPrep}p` : ''}`
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  mode === 'eat_out' ? onNavigate('dish', { dishId: heroId }) : onNavigate('nearby')
                }
                className="h-[42px] lg:h-[44px] px-3.5 sm:px-4 lg:px-5 rounded-[12px] bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] text-[12.5px] sm:text-[13px] lg:text-[13.5px] font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                {mode === 'eat_out' ? t('home.viewRecipe') : t('home.findPlaces')}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Quick Tools Row (Mobile Horizontal Swipe Rail -> Desktop 7-Col Grid) */}
      <section className="flex overflow-x-auto no-scrollbar gap-2.5 -mx-4 px-4 pb-0.5 sm:grid sm:grid-cols-4 lg:grid-cols-7 sm:mx-0 sm:px-0 sm:overflow-visible lg:gap-3">
        {QUICK_TOOLS.map((tool) => (
          <button
            key={tool.id + (tool.extra?.tab || '')}
            type="button"
            onClick={() => onNavigate(tool.id, tool.extra)}
            className="w-[106px] shrink-0 sm:w-auto p-3 sm:p-3.5 rounded-[18px] bg-[var(--tov-bg-surface)] hover:border-[var(--tov-brand-primary)]/50 hover:-translate-y-0.5 active:scale-[0.97] border border-[var(--tov-border-hairline)] text-left transition-all duration-200 cursor-pointer group shadow-2xs hover:shadow-md"
          >
            <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-[12px] ${tool.bg} ${tool.accent} flex items-center justify-center group-hover:scale-105 transition-transform mb-2`}>
              <VnIcon name={tool.icon} className="w-[18px] h-[18px]" />
            </div>
            <div className="text-[12.5px] sm:text-[13.5px] font-semibold text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] transition-colors truncate">
              {tool.label}
            </div>
            <div className="text-[11px] sm:text-[11.5px] text-[var(--tov-text-muted)] truncate mt-0.5">{tool.sub}</div>
          </button>
        ))}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('tov:open-mobile-utilities'))}
          className="sm:hidden w-[100px] shrink-0 p-3 rounded-[18px] bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] text-left active:scale-[0.97] transition-transform cursor-pointer"
        >
          <div className="w-9 h-9 rounded-[12px] bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] flex items-center justify-center mb-2">
            <VnIcon name="sliders" className="w-[18px] h-[18px]" />
          </div>
          <div className="text-[12.5px] font-semibold text-[var(--tov-text-primary)] truncate">Tất cả</div>
          <div className="text-[11px] text-[var(--tov-text-muted)] truncate mt-0.5">16 tiện ích</div>
        </button>
      </section>

      {/* Scannable 4-Col Desktop / 2-Col Mobile Dish Grid (Swiggy / Wolt / DoorDash Pattern) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <h2 className="font-editorial text-[20px] lg:text-[22px] text-[var(--tov-text-primary)]">
              {t('home.nextPicks')}
            </h2>
            <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold text-[var(--tov-text-muted)] tabular-nums">
              {totalDishes} {t('home.dishesCount')}
            </span>
          </div>
          <div className="flex items-center gap-3 text-[13px]">
            <button
              type="button"
              onClick={() => loadSuggestions(mode, true)}
              className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] font-semibold hover:opacity-85 cursor-pointer"
            >
              {t('home.refresh')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] cursor-pointer"
            >
              {t('home.viewAll')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 lg:gap-5">
          {gridDishes.map((d, i) => {
            const id = d.dish_id || d.id;
            const name = d.dish_name || d.name;
            const price = formatVnd(d.ref_price ?? d.price_vnd);
            const region = REGION_LABEL[d.region || ''] || 'Món Việt';
            const prep = d.recipe_time_min || d.prep_minutes || null;
            return (
              <div
                key={id || i}
                onClick={() => openDishWithTracking(d)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') openDishWithTracking(d);
                }}
                className="group text-left flex flex-col gap-2.5 cursor-pointer"
              >
                <div className="relative w-full aspect-[4/3] rounded-[16px] overflow-hidden bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
                  <img
                    src={dishImageUrl(d.img_key, id, name)}
                    alt={name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  {d.is_sponsored && (
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-[8px] bg-black/70 backdrop-blur-md text-white text-[10.5px] font-semibold">
                      Tài trợ
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => toggleQuickSave(e, id)}
                    aria-label={`Lưu ${name}`}
                    className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center shadow-xs cursor-pointer transition-colors ${
                      savedIds[id]
                        ? 'bg-[var(--tov-brand-primary)] text-white'
                        : 'bg-white/92 text-[#0F0F12] opacity-90 hover:opacity-100'
                    }`}
                  >
                    <VnIcon name="bookmark" className="w-3.5 h-3.5" />
                  </button>
                  {prep ? (
                    <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-[8px] bg-white/92 text-[#0F0F12] text-[11px] font-bold tabular-nums shadow-xs">
                      {prep} phút
                    </span>
                  ) : null}
                </div>

                <div className="space-y-0.5 px-0.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-[14.5px] text-[var(--tov-text-primary)] truncate group-hover:text-[var(--tov-brand-primary)] transition-colors">
                      {name}
                    </span>
                    <span className="font-bold text-[13.5px] text-[var(--tov-text-primary)] tabular-nums shrink-0">
                      {price}
                    </span>
                  </div>
                  <div className="text-[12px] text-[var(--tov-text-muted)] truncate">
                    {region}{d.calories ? ` · ${Math.round(d.calories)} kcal` : ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Missing UI from Figma Make: Món theo mùa & Xu hướng hôm nay (Mobbin v3 crisp styling) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5">
        {seasonalDish && (
          <div
            onClick={() => onNavigate('dish', { dishId: seasonalDish.dish_id || seasonalDish.id })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onNavigate('dish', { dishId: seasonalDish.dish_id || seasonalDish.id });
            }}
            className="lg:col-span-7 relative min-h-[230px] lg:min-h-[260px] rounded-[22px] overflow-hidden border border-[var(--tov-border-hairline)] cursor-pointer group"
          >
            <img
              src={dishImageUrl(seasonalDish.img_key, seasonalDish.dish_id || seasonalDish.id, seasonalDish.dish_name || seasonalDish.name)}
              alt={seasonalDish.dish_name || seasonalDish.name}
              loading="lazy"
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/10" />
            <div className="relative h-full p-5 lg:p-6 flex flex-col justify-between">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-[var(--tov-brand-primary)] text-white text-[11px] font-bold">
                  Món theo mùa
                </span>
                <span className="px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md text-white text-[11px] font-medium">
                  {REGION_LABEL[seasonalDish.region || ''] || 'Ẩm thực Việt'}
                </span>
              </div>
              <div className="flex items-end justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-editorial text-[22px] lg:text-[26px] leading-tight text-white">
                    {seasonalDish.dish_name || seasonalDish.name}
                  </h3>
                  <p className="text-[13px] text-white/85 mt-1 line-clamp-2 max-w-[460px]">
                    {seasonalDish.description ||
                      'Thanh mát, cân bằng dinh dưỡng và phù hợp thời tiết Biên Hòa hôm nay.'}
                  </p>
                </div>
                <span className="w-10 h-10 rounded-full bg-white text-[#0F0F12] flex items-center justify-center shrink-0 shadow-sm group-hover:translate-x-0.5 transition-transform">
                  <VnIcon name="chevronRight" className="w-4 h-4" />
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="lg:col-span-5 p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-[9px] bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] flex items-center justify-center">
                <VnIcon name="flame" className="w-4 h-4" />
              </span>
              <h3 className="font-editorial text-[18px] text-[var(--tov-text-primary)]">
                Xu hướng hôm nay
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="text-[12.5px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
            >
              Xem thêm →
            </button>
          </div>
          <div className="space-y-2">
            {trendingDishes.map((d, idx) => {
              const id = d.dish_id || d.id;
              const name = d.dish_name || d.name;
              return (
                <button
                  key={id || idx}
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: id })}
                  className="w-full flex items-center gap-3 p-2 rounded-[14px] hover:bg-[var(--tov-bg-subtle)] transition-colors text-left cursor-pointer group"
                >
                  <span
                    className={`w-6 text-center text-[13px] font-extrabold tabular-nums ${
                      idx === 0 ? 'text-[var(--tov-brand-primary)]' : 'text-[var(--tov-text-muted)]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <img
                    src={dishImageUrl(d.img_key, id, name)}
                    alt={name}
                    loading="lazy"
                    className="w-11 h-11 rounded-[10px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-[var(--tov-text-primary)] truncate group-hover:text-[var(--tov-brand-primary)] transition-colors">
                      {name}
                    </div>
                    <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">
                      {REGION_LABEL[d.region || ''] || 'Món Việt'} · {formatVnd(d.ref_price ?? d.price_vnd)}
                    </div>
                  </div>
                  <VnIcon name="chevronRight" className="w-4 h-4 text-[var(--tov-text-muted)] shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Missing UI from Figma Make: Khám phá ẩm thực ba miền */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-editorial text-[19px] sm:text-[20px] lg:text-[22px] text-[var(--tov-text-primary)] min-w-0">
            Khám phá ẩm thực ba miền
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('culture')}
            className="text-[12.5px] sm:text-[13px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] cursor-pointer shrink-0 whitespace-nowrap"
          >
            <span className="sm:hidden">Di sản →</span>
            <span className="hidden sm:inline">Câu chuyện di sản →</span>
          </button>
        </div>
        <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 -mx-4 px-4 pb-1 no-scrollbar sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-4 sm:mx-0 sm:px-0 sm:overflow-visible">
          {REGIONAL_DISCOVERY.map((reg) => (
            <button
              key={reg.id}
              type="button"
              onClick={() => onNavigate('explore', { region: reg.id })}
              className="w-[242px] shrink-0 snap-start sm:w-auto relative h-[156px] sm:h-[168px] rounded-[20px] overflow-hidden border border-[var(--tov-border-hairline)] text-left group cursor-pointer"
            >
              <img
                src={dishImageUrl(reg.imgKey)}
                alt={reg.title}
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/35 to-transparent" />
              <div className="relative h-full p-4 flex flex-col justify-between">
                <span className="self-start px-2.5 py-0.5 rounded-full bg-white/18 backdrop-blur-md text-white text-[10.5px] font-semibold">
                  {reg.tag}
                </span>
                <div>
                  <div className="font-editorial text-[18px] text-white leading-tight">{reg.title}</div>
                  <div className="text-[12px] text-white/80 mt-0.5 line-clamp-1">{reg.sub}</div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Google Gemini-Style Sleek Măm AI Prompt Card */}
      <form
        onSubmit={submitConcierge}
        className="p-5 lg:p-6 rounded-[22px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <MascotAvatar who="mam" size="w-11 h-11" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--tov-brand-primary)]">
                Măm AI · Trợ lý bữa ăn thông minh
              </div>
              <div className="font-editorial text-[19px] lg:text-[21px] text-[var(--tov-text-primary)]">
                Chưa biết tối nay ăn gì? Hỏi Măm ngay
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-[var(--tov-bg-surface)] border border-[var(--tov-border-strong)] focus-within:border-[var(--tov-brand-primary)] rounded-full pl-4 pr-1.5 py-1.5 w-full lg:w-[500px] shrink-0 transition-colors">
            <input
              type="text"
              value={conciergePrompt}
              onChange={(e) => setConciergePrompt(e.target.value)}
              placeholder='Hỏi Măm: "Tối nay 4 người, 300k, không cay..."'
              className="flex-1 min-w-0 bg-transparent border-0 text-[13.5px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white text-[13px] font-semibold shrink-0 transition-colors cursor-pointer"
            >
              Hỏi Măm
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {AI_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onNavigate('mam', { prompt: chip })}
              className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[12px] font-medium text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] transition-colors cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
      </form>

      {/* Community Actions: Contribute Recipe & GPS-Verified Place Reviews */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-5 lg:p-6 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--tov-brand-primary)]">
              Bếp Sáng Tạo · Cộng đồng
            </div>
            <h3 className="font-editorial text-[20px] text-[var(--tov-text-primary)] leading-snug">
              Đóng góp công thức gia đình
            </h3>
            <p className="text-[13px] text-[var(--tov-text-muted)]">
              Chia sẻ món ngon của bạn — Lá Guard tự động quét dị ứng từ nguyên liệu.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('community', { tab: 'kitchen' })}
            className="px-4 py-2.5 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white text-[13px] font-semibold shrink-0 cursor-pointer transition-colors"
          >
            + Đóng góp món
          </button>
        </div>

        <div className="p-5 lg:p-6 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--tov-herb)]">
              Xác thực GPS · Quán Biên Hòa
            </div>
            <h3 className="font-editorial text-[20px] text-[var(--tov-text-primary)] leading-snug">
              Đánh giá quán bạn vừa ghé
            </h3>
            <p className="text-[13px] text-[var(--tov-text-muted)]">
              Đọc và viết đánh giá thật có huy hiệu ✔ Đã ghé quán (GPS) và phản hồi chủ quán.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('community', { tab: 'reviews' })}
            className="px-4 py-2.5 rounded-full bg-[var(--tov-espresso)] text-white text-[13px] font-semibold shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
          >
            Viết đánh giá ★
          </button>
        </div>
      </section>
    </div>
  );
}
