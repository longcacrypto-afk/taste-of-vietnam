import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPost, Dish, formatDistance, formatVnd, REGION_LABEL, trackEvent } from '../lib/api';
import { dishImageUrl, handleFoodImgError } from '../lib/imageMap';
import { CATALOG_KIND_META, CatalogItemKind, classifyCatalogItem } from '../lib/recipeFormat';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';
import { useBodyScrollLock } from '../components/MobileSheet';

type ExploreCatalogTab = 'meals' | 'soup' | 'snack' | 'drink' | 'base';

interface SpotlightDish extends Dish {
  campaign_id?: string | null;
  place_name?: string | null;
  nearest_place?: { place_id?: string; place_name?: string; distance_m?: number; price_vnd?: number } | null;
  reason?: string;
  badge_label?: string;
}

const CATALOG_TABS: Array<{ id: ExploreCatalogTab; icon: string; label: string; shortLabel: string }> = [
  { id: 'meals', icon: '🍽', label: 'Món ăn', shortLabel: 'Món ăn' },
  { id: 'soup', icon: '🍜', label: 'Món nước', shortLabel: 'Món nước' },
  { id: 'snack', icon: '🍡', label: 'Ăn vặt', shortLabel: 'Ăn vặt' },
  { id: 'drink', icon: '🥤', label: 'Đồ uống', shortLabel: 'Đồ uống' },
  { id: 'base', icon: '🧪', label: 'Nguyên liệu nền', shortLabel: 'Nguyên liệu' },
];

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

const MEAL_SLOTS = [
  { id: '', label: 'Mọi bữa' },
  { id: 'breakfast', label: '🌅 Sáng' },
  { id: 'lunch', label: '☀️ Trưa' },
  { id: 'dinner', label: '🌙 Tối' },
  { id: 'snack', label: '🍡 Ăn vặt' },
];

type SortMode = 'default' | 'price_asc' | 'price_desc' | 'fast' | 'kcal_asc';

export function ExplorePage({
  onNavigate,
  initialRegion,
}: {
  onNavigate: (r: RouteId, extra?: { dishId?: string; tab?: string }) => void;
  initialRegion?: string;
}) {
  const { toast } = useAppUi();
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [spotlight, setSpotlight] = useState<SpotlightDish[]>([]);
  const [catalogTab, setCatalogTab] = useState<ExploreCatalogTab>('meals');
  const [region, setRegion] = useState(initialRegion || '');
  const trackedAdIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof initialRegion === 'string') {
      setRegion(initialRegion);
      setVisibleCount(20);
    }
  }, [initialRegion]);
  const [budget, setBudget] = useState('all');
  const [mealSlot, setMealSlot] = useState('');
  const [soupMode, setSoupMode] = useState<'all' | 'soup' | 'dry'>('all');
  const [noSeafood, setNoSeafood] = useState(false);
  const [semanticHits, setSemanticHits] = useState<Array<Dish & { similarity_pct?: number; match_reason?: string }>>([]);
  const [fastOnly, setFastOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [sortBy, setSortBy] = useState<SortMode>('default');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);

  const activeFilterCount =
    (region ? 1 : 0) +
    (mealSlot ? 1 : 0) +
    (soupMode !== 'all' ? 1 : 0) +
    (noSeafood ? 1 : 0) +
    (budget !== 'all' ? 1 : 0) +
    (fastOnly ? 1 : 0) +
    (savedOnly ? 1 : 0);

  function startVoiceSearch() {
    type SpeechRec = {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      start(): void;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
    };
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const SR = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!SR) {
      toast('Trình duyệt hiện tại chưa hỗ trợ tìm kiếm bằng giọng nói', 'espresso');
      return;
    }
    try {
      const rec = new SR();
      rec.lang = 'vi-VN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setVoiceListening(true);
      rec.onresult = (ev) => {
        const text = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        if (text) {
          setQuery(text);
          setVisibleCount(20);
          toast(`Đang tìm "${text}"`, 'herb');
        }
        setVoiceListening(false);
      };
      rec.onerror = () => {
        setVoiceListening(false);
        toast('Không nghe rõ hoặc chưa cấp quyền micro', 'danger');
      };
      rec.onend = () => setVoiceListening(false);
      rec.start();
    } catch {
      setVoiceListening(false);
      toast('Không khởi chạy được micro trên thiết bị này', 'danger');
    }
  }
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(20);
  const [quickViewDish, setQuickViewDish] = useState<Dish | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  useBodyScrollLock(Boolean(quickViewDish || compareOpen));
  const [publicCols, setPublicCols] = useState<Array<{ id: string; title: string; description?: string; dish_count?: number; hidden_by_allergy?: number; dishes?: Array<{ id: string }>; is_demo?: boolean }>>([]);
  const [activePubColId, setActivePubColId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiGet<{ items?: Dish[]; total?: number }>('/dishes?limit=100&page=1').catch(() => ({ items: [] })),
      apiGet<{ items?: Dish[]; total?: number }>('/dishes?limit=100&page=2').catch(() => ({ items: [] })),
      apiGet<{ items?: Array<{ id: string; title: string; description?: string; dish_count?: number; hidden_by_allergy?: number; dishes?: Array<{ id: string }>; is_demo?: boolean }> }>('/collections/public').catch(() => ({ items: [] })),
      apiGet<{ collections?: Array<{ dish_ids?: string[] }> }>('/me/collections').catch(() => ({ collections: [] })),
      apiGet<{ suggestions?: SpotlightDish[]; items?: SpotlightDish[] }>('/suggestions/today?mode=both').catch(() => ({ suggestions: [] as SpotlightDish[], items: [] as SpotlightDish[] })),
    ])
      .then(([p1, p2, pub, meCols, todayRes]) => {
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
        setPublicCols(pub.items || []);
        const savedMap: Record<string, boolean> = {};
        (meCols.collections || []).forEach((c) => (c.dish_ids || []).forEach((id) => { savedMap[id] = true; }));
        setSavedIds(savedMap);

        // Rule 4 & 5: Real Spotlight items (0 drinks, 0 base sauces, max 1/3 sponsored)
        const rawSpot = (todayRes.suggestions || todayRes.items || []).filter((d) => {
          const k = classifyCatalogItem(d as Dish & { category?: string; is_soup?: boolean; recipe_meta?: { group_type?: string } });
          return k !== 'drink' && k !== 'ingredient_base';
        });
        let spCount = 0;
        const cappedSpot: SpotlightDish[] = [];
        for (const item of rawSpot) {
          if (item.is_sponsored) {
            if (spCount >= 1) continue;
            spCount++;
          }
          cappedSpot.push(item);
          if (cappedSpot.length >= 3) break;
        }
        setSpotlight(cappedSpot);
        cappedSpot.forEach((s) => {
          const cid = s.campaign_id || (s.dish_id || s.id);
          if (s.is_sponsored && cid && !trackedAdIds.current.has(cid)) {
            trackedAdIds.current.add(cid);
            trackEvent('ad_impression', { campaign_id: s.campaign_id || undefined, dish_id: s.dish_id || s.id, source: 'explore_spotlight' });
          }
        });
      })
      .finally(() => setLoading(false));
  }, []);

  const kindById = useMemo(() => {
    const map = new Map<string, CatalogItemKind>();
    for (const d of dishes) {
      const id = d.dish_id || d.id;
      if (id) {
        map.set(
          id,
          classifyCatalogItem(d as Dish & { category?: string; is_soup?: boolean; recipe_meta?: { group_type?: string } })
        );
      }
    }
    return map;
  }, [dishes]);

  const tabCounts = useMemo(() => {
    const c: Record<ExploreCatalogTab, number> = { meals: 0, soup: 0, snack: 0, drink: 0, base: 0 };
    for (const d of dishes) {
      const k = kindById.get(d.dish_id || d.id) || 'main';
      if (k === 'main' || k === 'soup') c.meals++;
      if (k === 'soup') c.soup++;
      if (k === 'snack') c.snack++;
      if (k === 'drink') c.drink++;
      if (k === 'ingredient_base') c.base++;
    }
    return c;
  }, [dishes, kindById]);

  const baseRecipeShelf = useMemo(
    () => dishes.filter((d) => kindById.get(d.dish_id || d.id) === 'ingredient_base'),
    [dishes, kindById]
  );

  const tabScopedDishes = useMemo(() => {
    return dishes.filter((d) => {
      const k = kindById.get(d.dish_id || d.id) || 'main';
      if (catalogTab === 'meals') return k === 'main' || k === 'soup';
      if (catalogTab === 'soup') return k === 'soup';
      if (catalogTab === 'snack') return k === 'snack';
      if (catalogTab === 'drink') return k === 'drink';
      return k === 'ingredient_base';
    });
  }, [dishes, kindById, catalogTab]);

  const regionCounts = useMemo(() => {
    const counts: Record<string, number> = { '': tabScopedDishes.length };
    for (const d of tabScopedDishes) {
      const r = d.region || 'toan_quoc';
      counts[r] = (counts[r] || 0) + 1;
    }
    return counts;
  }, [tabScopedDishes]);

  const savedCount = useMemo(() => Object.values(savedIds).filter(Boolean).length, [savedIds]);

  const mealSlotCounts = useMemo(() => {
    const counts: Record<string, number> = { '': tabScopedDishes.length };
    for (const d of tabScopedDishes) {
      const slots = Array.isArray(d.meal_slots) ? d.meal_slots : [];
      for (const s of slots) counts[s] = (counts[s] || 0) + 1;
    }
    return counts;
  }, [tabScopedDishes]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setSemanticHits([]);
      return;
    }
    const t = window.setTimeout(() => {
      apiGet<{ results?: Array<Dish & { similarity_pct?: number; match_reason?: string }> }>(
        `/dishes/semantic-search?q=${encodeURIComponent(q)}`
      )
        .then((r) => setSemanticHits((r.results || []).slice(0, 12)))
        .catch(() => setSemanticHits([]));
    }, 280);
    return () => window.clearTimeout(t);
  }, [query]);

  const isCrossGroupSearch = query.trim().length >= 2 || Boolean(activePubColId);

  const filtered = useMemo(() => {
    const b = BUDGETS.find((x) => x.id === budget) || BUDGETS[0];
    const norm = (s: string) =>
      s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    const q = norm(query.trim());
    const activeColDishSet = activePubColId
      ? new Set((publicCols.find((c) => c.id === activePubColId)?.dishes || []).map((x) => x.id))
      : null;
    const isSoupDish = (d: Dish & { is_soup?: boolean }) =>
      kindById.get(d.dish_id || d.id) === 'soup' ||
      (typeof d.is_soup === 'boolean'
        ? d.is_soup
        : /(pho|bun|canh|sup|chao|lau|hu tieu|banh canh|mi quang)/i.test(norm(d.name || d.dish_name || '')));
    const hasSeafood = (d: Dish & { allergen_tags?: string[] }) => {
      const tags = d.allergen_tags || [];
      return (
        tags.some((t) => ['shrimp', 'shellfish', 'fish', 'shrimp_paste'].includes(t)) ||
        /(tom|cua|muc|ca |hai san|oc|so|ngheu)/i.test(norm(d.name || d.dish_name || ''))
      );
    };
    const matchesTab = (d: Dish) => {
      if (isCrossGroupSearch) return true;
      const k = kindById.get(d.dish_id || d.id) || classifyCatalogItem(d as Dish & { category?: string; is_soup?: boolean; recipe_meta?: { group_type?: string } });
      if (catalogTab === 'meals') return k === 'main' || k === 'soup';
      if (catalogTab === 'soup') return k === 'soup';
      if (catalogTab === 'snack') return k === 'snack';
      if (catalogTab === 'drink') return k === 'drink';
      return k === 'ingredient_base';
    };
    const matchesBudget = (d: Dish) => {
      if (budget === 'all') return true;
      const rawP = Number(d.ref_price ?? d.price_vnd ?? 0);
      if (rawP <= 0) return false;
      return rawP >= b.min && rawP <= b.max;
    };

    let list = dishes.filter((d) => {
      const id = d.dish_id || d.id;
      if (!matchesTab(d)) return false;
      if (activeColDishSet && !activeColDishSet.has(id)) return false;
      if (region && d.region !== region) return false;
      if (mealSlot && !(Array.isArray(d.meal_slots) && d.meal_slots.includes(mealSlot))) return false;
      if (soupMode === 'soup' && !isSoupDish(d)) return false;
      if (soupMode === 'dry' && isSoupDish(d)) return false;
      if (noSeafood && hasSeafood(d)) return false;
      if (!matchesBudget(d)) return false;
      const prep = d.recipe_time_min || d.prep_minutes || 0;
      if (fastOnly && (prep <= 0 || prep > 30)) return false;
      if (savedOnly && !savedIds[id]) return false;
      if (q && !norm(d.name || d.dish_name || '').includes(q)) return false;
      return true;
    });

    // If user typed a natural craving phrase (e.g. "trời mưa ấm bụng", "thanh mát") with < 2 substring matches, blend semantic results!
    if (q.length >= 3 && list.length < 2 && semanticHits.length > 0) {
      const seen = new Set(list.map((d) => d.dish_id || d.id));
      for (const hit of semanticHits) {
        const id = hit.dish_id || hit.id;
        if (seen.has(id)) continue;
        if (activeColDishSet && !activeColDishSet.has(id)) continue;
        if (region && hit.region !== region) continue;
        if (mealSlot && !(Array.isArray(hit.meal_slots) && hit.meal_slots.includes(mealSlot))) continue;
        if (soupMode === 'soup' && !isSoupDish(hit)) continue;
        if (soupMode === 'dry' && isSoupDish(hit)) continue;
        if (noSeafood && hasSeafood(hit)) continue;
        if (!matchesBudget(hit)) continue;
        const hprep = hit.recipe_time_min || hit.prep_minutes || 0;
        if (fastOnly && (hprep <= 0 || hprep > 30)) continue;
        if (savedOnly && !savedIds[id]) continue;
        seen.add(id);
        list = [...list, hit];
      }
    }

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b2) => {
        const pa = Number(a.ref_price ?? a.price_vnd ?? 0) || 9999999;
        const pb = Number(b2.ref_price ?? b2.price_vnd ?? 0) || 9999999;
        return pa - pb;
      });
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b2) => Number(b2.ref_price ?? b2.price_vnd ?? 0) - Number(a.ref_price ?? a.price_vnd ?? 0));
    }
    if (sortBy === 'fast') {
      return [...list].sort((a, b2) => (a.recipe_time_min || a.prep_minutes || 999) - (b2.recipe_time_min || b2.prep_minutes || 999));
    }
    if (sortBy === 'kcal_asc') {
      return [...list].sort((a, b2) => (a.calories || 9999) - (b2.calories || 9999));
    }
    return list;
  }, [dishes, semanticHits, catalogTab, isCrossGroupSearch, kindById, region, mealSlot, soupMode, noSeafood, budget, fastOnly, savedOnly, savedIds, query, sortBy, activePubColId, publicCols]);

  const compareDishes = useMemo(
    () => compareIds.map((id) => dishes.find((d) => (d.dish_id || d.id) === id)).filter(Boolean) as Dish[],
    [compareIds, dishes]
  );

  async function toggleSave(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    const next = !savedIds[id];
    setSavedIds((prev) => ({ ...prev, [id]: next }));
    try {
      if (next) {
        await apiPost('/me/collections', { dish_id: id });
        toast('Đã lưu món vào Bộ sưu tập', 'herb');
      } else {
        await apiDelete(`/me/collections/${encodeURIComponent(id)}`);
        toast('Đã bỏ lưu món khỏi Bộ sưu tập', 'espresso');
      }
    } catch (err) {
      setSavedIds((prev) => ({ ...prev, [id]: !next }));
      toast((err as Error).message || 'Không cập nhật được bộ sưu tập', 'danger');
    }
  }

  function toggleCompare(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) {
        toast('So sánh tối đa 3 món cùng lúc', 'espresso');
        return prev;
      }
      return [...prev, id];
    });
  }

  return (
    <div className={`max-w-[1440px] mx-auto px-4 pt-3 lg:px-10 xl:px-12 lg:py-8 space-y-4 lg:space-y-6 ${compareDishes.length > 0 ? 'pb-28' : 'pb-14'}`}>
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-2.5 lg:gap-4">
        <div className="flex items-center justify-between gap-2 md:block">
          <div>
            <h1 className="font-editorial text-[22px] lg:text-[32px] leading-tight text-[var(--tov-text-primary)]">
              Khám phá món ngon
            </h1>
            <p className="hidden sm:block text-[13.5px] text-[var(--tov-text-muted)] mt-1">
              Danh mục đã lọc theo dị ứng khai báo trong hồ sơ (luôn hỏi lại quán nếu dị ứng nặng).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('community', { tab: 'kitchen' })}
            className="md:hidden inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold shrink-0 cursor-pointer"
          >
            <span>+ Đóng góp</span>
          </button>
        </div>

        <div className="hidden md:flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold">
            <VnIcon name="shield" className="w-3.5 h-3.5" />
            Lá Guard · Lọc dị ứng
          </span>
          <button
            type="button"
            onClick={() => onNavigate('community', { tab: 'kitchen' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white hover:opacity-92 text-[12.5px] font-semibold cursor-pointer transition-opacity"
          >
            <span>+ Đóng góp công thức</span>
          </button>
        </div>
      </div>

      {/* 1. Featured & Sponsored Spotlight Strip (Real /suggestions/today · Max 1/3 Sponsored · Lá Guard 100%) */}
      {!isCrossGroupSearch && spotlight.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                🔥 NỔI BẬT HÔM NAY · LÁ GUARD LỌC DỊ ỨNG
              </div>
              <h2 className="font-editorial font-semibold text-[19px] sm:text-[21px] text-[var(--tov-text-primary)] leading-snug">
                Đề xuất đáng thử &amp; Quán xác minh đang mở
              </h2>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-muted)]">
              Tối đa 1/3 vị trí tài trợ
            </span>
          </div>
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 -mx-4 px-4 pb-1 no-scrollbar md:grid md:grid-cols-3 md:gap-4 md:mx-0 md:px-0 md:overflow-visible">
            {spotlight.map((sp) => {
              const sid = sp.dish_id || sp.id;
              const sname = sp.dish_name || sp.name;
              const spPrice = Number(sp.nearest_place?.price_vnd ?? sp.ref_price ?? sp.price_vnd ?? 0);
              const spPlace = sp.nearest_place?.place_name || sp.place_name || null;
              const spDist = sp.nearest_place?.distance_m ?? null;
              const spPrep = sp.recipe_time_min || sp.prep_minutes || 0;
              return (
                <div
                  key={sid}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (sp.is_sponsored) {
                      trackEvent('ad_click', { campaign_id: sp.campaign_id || undefined, dish_id: sid, source: 'explore_spotlight' });
                    }
                    onNavigate('dish', { dishId: sid });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onNavigate('dish', { dishId: sid });
                    }
                  }}
                  className={`w-[272px] shrink-0 snap-start md:w-auto p-3 rounded-[20px] border text-left transition-all cursor-pointer group flex items-center gap-3 ${
                    sp.is_sponsored
                      ? 'bg-[var(--tov-brand-soft)]/50 border-[var(--tov-brand-primary)]/30 hover:border-[var(--tov-brand-primary)]'
                      : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
                  }`}
                >
                  <div className="relative w-[84px] h-[84px] rounded-[14px] overflow-hidden shrink-0 bg-[var(--tov-bg-elevated)]">
                    <img
                      src={dishImageUrl(sp.img_key, sid, sname)}
                      alt={sname}
                      onError={(e) => handleFoodImgError(e, sid, sname)}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    {sp.is_sponsored ? (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-[6px] bg-[#0F0F12]/80 text-white text-[9.5px] font-bold">
                        Tài trợ
                      </span>
                    ) : (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-[6px] bg-[var(--tov-herb)] text-white text-[9.5px] font-bold">
                        Nổi bật
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--tov-brand-primary)] truncate">
                      {REGION_LABEL[sp.region || ''] || 'Ẩm thực Việt'}
                      {spPrep > 0 ? ` · ${spPrep}p` : ''}
                    </div>
                    <div className="font-semibold text-[14.5px] leading-snug text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] transition-colors line-clamp-1">
                      {sname}
                    </div>
                    <div className={`text-[12.5px] font-bold tabular-nums ${spPrice > 0 ? 'text-[var(--tov-brand-primary)]' : 'text-[var(--tov-herb)]'}`}>
                      {spPrice > 0 ? formatVnd(spPrice) : spPrep > 0 ? `Tự nấu · ${spPrep} phút` : 'Công thức chuẩn'}
                    </div>
                    <div className="text-[11px] text-[var(--tov-text-muted)] truncate">
                      {spPlace ? `📍 ${spPlace}${spDist ? ` · ${formatDistance(spDist)}` : ''}` : sp.reason || 'Đã lọc theo dị ứng khai báo'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Taxonomy Category Tabs (Cleanly separates Meals, Soups, Snacks, Drinks, and Base Ingredients) */}
      <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {CATALOG_TABS.map((t) => {
          const active = !isCrossGroupSearch && catalogTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setCatalogTab(t.id);
                setActivePubColId(null);
                setVisibleCount(20);
                if (t.id === 'drink' || t.id === 'base') {
                  setMealSlot('');
                  setSoupMode('all');
                }
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 sm:px-4 h-[38px] rounded-full text-[12.5px] sm:text-[13px] border transition-all cursor-pointer ${
                active
                  ? t.id === 'base'
                    ? 'bg-[var(--tov-herb)] text-white border-transparent font-semibold shadow-xs'
                    : 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold shadow-xs'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] font-medium'
              }`}
            >
              <span>{t.icon}</span>
              <span className="sm:hidden">{t.shortLabel}</span>
              <span className="hidden sm:inline">{t.label}</span>
              <span className={`text-[11px] tabular-nums ${active ? 'opacity-85' : 'text-[var(--tov-text-muted)]'}`}>
                ({tabCounts[t.id]})
              </span>
            </button>
          );
        })}
      </div>

      {/* Module W: Curated Public Collections (Horizontal snap carousel on mobile, 3-col grid on md+) */}
      {publicCols.length > 0 && (
        <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 -mx-4 px-4 pb-1 no-scrollbar md:grid md:grid-cols-3 md:gap-3 md:mx-0 md:px-0 md:overflow-visible">
          {publicCols.map((col) => {
            const active = activePubColId === col.id;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => setActivePubColId(active ? null : col.id)}
                className={`w-[255px] shrink-0 snap-start md:w-auto p-3.5 md:p-4 rounded-[18px] border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)]'
                    : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-brand-primary)]">
                    Bộ sưu tập · {col.dish_count ?? col.dishes?.length ?? 0} món
                  </span>
                  <div className="flex items-center gap-1">
                    {typeof col.hidden_by_allergy === 'number' && col.hidden_by_allergy > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[10px] font-semibold text-[var(--tov-herb)]">
                        Đã ẩn {col.hidden_by_allergy} món dị ứng
                      </span>
                    )}
                    {col.is_demo && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px] font-semibold text-[var(--tov-text-muted)]">
                        Dữ liệu demo
                      </span>
                    )}
                  </div>
                </div>
                <div className="font-editorial font-semibold text-[16px] text-[var(--tov-text-primary)] mt-1 truncate">
                  {col.title}
                </div>
                {col.description && (
                  <p className="text-[12px] text-[var(--tov-text-muted)] mt-0.5 line-clamp-1">{col.description}</p>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Horizontal Filter, Search & Sort Toolbar (Mobbin v3 + Figma Make power controls) */}
      <div className="p-3.5 rounded-[18px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] space-y-3">
        {/* Top Row: Full-Width Search + Sort + Grid/List Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <VnIcon
              name="search"
              className="w-4 h-4 text-[var(--tov-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleCount(20);
              }}
              placeholder="Tìm không dấu: phở bò, cơm tấm, bún bò, canh chua..."
              className="w-full h-[40px] pl-10 pr-11 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] focus:border-[var(--tov-brand-primary)] text-[13.5px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] focus:outline-none"
            />
            <button
              type="button"
              onClick={startVoiceSearch}
              title="Tìm bằng giọng nói tiếng Việt"
              aria-label="Tìm bằng giọng nói"
              className={`absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-[14px] cursor-pointer transition-colors ${
                voiceListening
                  ? 'bg-[var(--tov-brand-primary)] text-white animate-pulse'
                  : 'text-[var(--tov-text-muted)] hover:bg-[var(--tov-bg-elevated)] hover:text-[var(--tov-text-primary)]'
              }`}
            >
              🎤
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 sm:shrink-0">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              aria-label="Sắp xếp món ăn"
              className="flex-1 min-w-0 sm:flex-none h-[40px] px-2.5 sm:px-3.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] sm:text-[13px] font-semibold text-[var(--tov-text-primary)] focus:outline-none focus:border-[var(--tov-brand-primary)] cursor-pointer truncate"
            >
              <option value="default">Mặc định</option>
              <option value="price_asc">Giá: Thấp → Cao</option>
              <option value="price_desc">Giá: Cao → Thấp</option>
              <option value="fast">Nấu nhanh nhất</option>
              <option value="kcal_asc">Ít calo nhất</option>
            </select>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className={`md:hidden h-[40px] px-2.5 sm:px-3.5 rounded-full text-[12px] sm:text-[12.5px] font-semibold border cursor-pointer inline-flex items-center gap-1 shrink-0 whitespace-nowrap ${
                mobileFiltersOpen || activeFilterCount > 0
                  ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] border-[var(--tov-brand-primary)]/35'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] border-[var(--tov-border-hairline)]'
              }`}
            >
              <span>⚙ Lọc</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[10px] font-bold tabular-nums">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <div className="inline-flex p-0.5 sm:p-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title="Dạng lưới"
                className={`px-2 sm:px-3 h-[30px] rounded-full text-[11.5px] sm:text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'grid'
                    ? 'bg-[var(--tov-espresso)] text-white'
                    : 'text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)]'
                }`}
              >
                Lưới
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                title="Dạng danh sách"
                className={`px-2 sm:px-3 h-[30px] rounded-full text-[11.5px] sm:text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-[var(--tov-espresso)] text-white'
                    : 'text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)]'
                }`}
              >
                DS
              </button>
            </div>
          </div>
        </div>

        {/* Meal-Slot Row: Sáng / Trưa / Tối / Ăn vặt (Hidden on Drinks & Base Ingredients tabs) */}
        {(catalogTab === 'meals' || catalogTab === 'soup' || catalogTab === 'snack') && !isCrossGroupSearch && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {MEAL_SLOTS.map((ms) => {
              const on = mealSlot === ms.id;
              return (
                <button
                  key={ms.id || 'all-slots'}
                  type="button"
                  onClick={() => {
                    setMealSlot(ms.id);
                    setVisibleCount(20);
                  }}
                  className={`shrink-0 px-3.5 h-[36px] md:h-[32px] rounded-full text-[12px] border transition-colors cursor-pointer ${
                    on
                      ? 'bg-[var(--tov-brand-primary)] text-white border-transparent font-semibold'
                      : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] font-medium'
                  }`}
                >
                  {ms.label} <span className="opacity-75 ml-0.5 tabular-nums">({mealSlotCounts[ms.id] || 0})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom Row: Region Pills + Quick Filters + Budget Pills (Collapsible on mobile so dishes appear above the fold) */}
        <div className={`${mobileFiltersOpen ? 'flex' : 'hidden md:flex'} flex-wrap items-center justify-between gap-2`}>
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
                  className={`shrink-0 px-3.5 h-[33px] rounded-full text-[12.5px] border transition-colors cursor-pointer ${
                    on
                      ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold'
                      : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-border-strong)] font-medium'
                  }`}
                >
                  {r.label} <span className="opacity-70 ml-0.5 tabular-nums">({regionCounts[r.id] || 0})</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSoupMode((m) => (m === 'soup' ? 'all' : 'soup'))}
              className={`shrink-0 px-3 h-[33px] rounded-full text-[12px] border transition-colors cursor-pointer ${
                soupMode === 'soup'
                  ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/30 font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
              }`}
            >
              🍜 Món nước
            </button>
            <button
              type="button"
              onClick={() => setSoupMode((m) => (m === 'dry' ? 'all' : 'dry'))}
              className={`shrink-0 px-3 h-[33px] rounded-full text-[12px] border transition-colors cursor-pointer ${
                soupMode === 'dry'
                  ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/30 font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
              }`}
            >
              🍚 Món khô
            </button>
            <button
              type="button"
              onClick={() => setNoSeafood((v) => !v)}
              className={`shrink-0 px-3 h-[33px] rounded-full text-[12px] border transition-colors cursor-pointer ${
                noSeafood
                  ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] border-[var(--tov-danger)]/30 font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
              }`}
            >
              🚫 Ẩn hải sản
            </button>
            <button
              type="button"
              onClick={() => setFastOnly((v) => !v)}
              className={`shrink-0 px-3 h-[33px] rounded-full text-[12px] border transition-colors cursor-pointer ${
                fastOnly
                  ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/30 font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
              }`}
            >
              ≤ 30 phút
            </button>
            <button
              type="button"
              onClick={() => setSavedOnly((v) => !v)}
              className={`shrink-0 px-3 h-[33px] rounded-full text-[12px] border transition-colors cursor-pointer ${
                savedOnly
                  ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] border-[var(--tov-brand-primary)]/30 font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
              }`}
            >
              Đã lưu ({savedCount})
            </button>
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
                  className={`shrink-0 px-3 h-[33px] rounded-full text-[12px] border transition-colors cursor-pointer ${
                    on
                      ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] border-[var(--tov-brand-primary)]/30 font-semibold'
                      : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Count & Active Context Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--tov-text-muted)]">
        <span className="flex flex-wrap items-center gap-1.5">
          <span>
            Hiển thị <strong className="text-[var(--tov-text-primary)] tabular-nums">{filtered.length}</strong>{' '}
            {isCrossGroupSearch
              ? 'kết quả (xuyên cả 5 nhóm)'
              : catalogTab === 'base'
                ? 'nguyên liệu & công thức nền'
                : catalogTab === 'drink'
                  ? 'đồ uống'
                  : catalogTab === 'snack'
                    ? 'món ăn vặt'
                    : catalogTab === 'soup'
                      ? 'món nước & lẩu'
                      : 'món ăn phù hợp'}
          </span>
          {!isCrossGroupSearch && catalogTab === 'meals' && baseRecipeShelf.length > 0 && (
            <span className="hidden sm:inline text-[12px] text-[var(--tov-herb)] font-medium">
              · Đã tách riêng Đồ uống &amp; Nguyên liệu nền
            </span>
          )}
        </span>
        {compareIds.length > 0 && (
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            className="text-[12.5px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
          >
            Đang chọn so sánh ({compareIds.length}/3) →
          </button>
        )}
      </div>

      {/* Main Grid or List View */}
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
            Thử mở rộng mức giá, đổi vùng miền hoặc xóa từ khóa tìm kiếm. Các món có khai báo trùng dị ứng vẫn được Lá Guard ẩn khỏi danh sách.
          </p>
          <button
            type="button"
            onClick={() => {
              setRegion('');
              setMealSlot('');
              setSoupMode('all');
              setNoSeafood(false);
              setBudget('all');
              setFastOnly(false);
              setSavedOnly(false);
              setQuery('');
              setActivePubColId(null);
            }}
            className="mt-1 px-5 py-2.5 rounded-full bg-[var(--tov-espresso)] text-white text-[13px] font-semibold cursor-pointer"
          >
            Xóa bộ lọc
          </button>
        </div>
      ) : (
        <>
          <div
            className={
              catalogTab === 'base' && !isCrossGroupSearch
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'
                : viewMode === 'list'
                  ? 'grid grid-cols-1 md:grid-cols-2 gap-3.5'
                  : 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 lg:gap-5'
            }
          >
            {filtered.slice(0, visibleCount).map((d) => {
              const id = d.dish_id || d.id;
              const name = d.dish_name || d.name;
              const rawPrice = Number(d.ref_price ?? d.price_vnd ?? 0);
              const reg = REGION_LABEL[d.region || ''] || 'Món Việt';
              const prep = d.recipe_time_min || d.prep_minutes || null;
              const inCompare = compareIds.includes(id);
              const itemKind = kindById.get(id) || classifyCatalogItem(d as Dish & { category?: string; is_soup?: boolean; recipe_meta?: { group_type?: string } });
              const kindMeta = CATALOG_KIND_META[itemKind];
              const priceLabel = rawPrice > 0 ? formatVnd(rawPrice) : prep ? `Tự nấu · ${prep}p` : 'Công thức chuẩn';
              const isPriced = rawPrice > 0;

              // Dedicated Compact Component Card for Base Sauces / Stocks / Seasonings (NYT Cooking / Cookpad pattern)
              if (catalogTab === 'base' && !isCrossGroupSearch) {
                const ingCount = Array.isArray((d as Dish & { ingredients?: unknown[] }).ingredients)
                  ? (d as Dish & { ingredients?: unknown[] }).ingredients!.length
                  : 0;
                const stepCount = Array.isArray(d.steps) ? d.steps.length : 0;
                return (
                  <div
                    key={id}
                    onClick={() => onNavigate('dish', { dishId: id })}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') onNavigate('dish', { dishId: id });
                    }}
                    className="p-3.5 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)] flex items-center gap-3.5 transition-all cursor-pointer group"
                  >
                    <div className="relative w-[76px] h-[76px] rounded-[14px] overflow-hidden shrink-0 bg-[var(--tov-herb-soft)]">
                      <img
                        src={dishImageUrl(d.img_key, id, name)}
                        alt={name}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-bold">
                          🧪 Công thức nền
                        </span>
                        {prep ? <span className="text-[11px] text-[var(--tov-text-muted)] tabular-nums">{prep}p</span> : null}
                      </div>
                      <div className="font-semibold text-[15px] text-[var(--tov-text-primary)] group-hover:text-[var(--tov-herb)] truncate">
                        {name}
                      </div>
                      <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">
                        {[ingCount ? `${ingCount} nguyên liệu` : null, stepCount ? `${stepCount} bước` : null, reg].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => toggleSave(e, id)}
                      aria-label={`Lưu ${name}`}
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        savedIds[id]
                          ? 'bg-[var(--tov-herb)] text-white'
                          : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-herb)]'
                      }`}
                    >
                      <VnIcon name="bookmark" className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              }

              if (viewMode === 'list') {
                return (
                  <div
                    key={id}
                    onClick={() => onNavigate('dish', { dishId: id })}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') onNavigate('dish', { dishId: id });
                    }}
                    className="p-3 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-border-strong)] flex items-center gap-3.5 transition-all cursor-pointer group"
                  >
                    <img
                      src={dishImageUrl(d.img_key, id, name)}
                      alt={name}
                      loading="lazy"
                      className="w-24 h-20 rounded-[12px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-[15px] text-[var(--tov-text-primary)] truncate group-hover:text-[var(--tov-brand-primary)]">
                          {name}
                        </span>
                        <span className={`font-bold text-[12.5px] sm:text-[13.5px] tabular-nums shrink-0 ${isPriced ? 'text-[var(--tov-text-primary)]' : 'text-[var(--tov-herb)]'}`}>
                          {priceLabel}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--tov-text-muted)] truncate">
                        {kindMeta.icon} {kindMeta.shortLabel} · {reg}{prep && isPriced ? ` · ${prep}p` : ''}{d.calories ? ` · ${Math.round(d.calories)} kcal` : ''}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setQuickViewDish(d);
                          }}
                          className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold text-[var(--tov-text-primary)] hover:bg-[var(--tov-border-hairline)] cursor-pointer"
                        >
                          Xem nhanh
                        </button>
                        <button
                          type="button"
                          onClick={(e) => toggleCompare(e, id)}
                          className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold border cursor-pointer ${
                            inCompare
                              ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] border-[var(--tov-brand-primary)]/30'
                              : 'bg-transparent text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                          }`}
                        >
                          {inCompare ? '✓ Đã chọn' : '+ So sánh'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={id}
                  onClick={() => onNavigate('dish', { dishId: id })}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onNavigate('dish', { dishId: id });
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
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1 flex-wrap max-w-[78%]">
                      {d.verified_badge && (
                        <span className="px-2 py-0.5 rounded-[7px] bg-[var(--tov-herb)]/92 backdrop-blur-md text-white text-[10px] font-bold">
                          ✓ Đã kiểm duyệt
                        </span>
                      )}
                      {d.avg_rating && d.ratings_count ? (
                        <span className="px-2 py-0.5 rounded-[7px] bg-black/68 backdrop-blur-md text-[#FFD166] text-[10px] font-bold">
                          ★ {d.avg_rating}
                        </span>
                      ) : null}
                      {(isCrossGroupSearch || itemKind !== 'main') && (
                        <span
                          className={`px-2 py-0.5 rounded-[7px] backdrop-blur-md text-white text-[10px] font-semibold ${
                            itemKind === 'ingredient_base'
                              ? 'bg-[var(--tov-herb)]/90'
                              : 'bg-black/62'
                          }`}
                        >
                          {kindMeta.icon} {kindMeta.shortLabel}
                        </span>
                      )}
                      {d.is_demo && (
                        <span className="px-2 py-0.5 rounded-[7px] bg-black/60 backdrop-blur-md text-white text-[10px] font-semibold">
                          Dữ liệu demo
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => toggleSave(e, id)}
                      aria-label={`Lưu ${name}`}
                      className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center shadow-xs hover:scale-105 transition-all cursor-pointer ${
                        savedIds[id]
                          ? 'bg-[var(--tov-brand-primary)] text-white'
                          : 'bg-white/92 text-[#0F0F12]'
                      }`}
                    >
                      <VnIcon name="bookmark" className="w-3.5 h-3.5" />
                    </button>
                    {prep ? (
                      <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-[7px] bg-white/92 text-[#0F0F12] text-[11px] font-bold tabular-nums shadow-xs">
                        {prep}p
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-1 px-0.5 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 min-w-0">
                      <span className="font-semibold text-[13.5px] sm:text-[14.5px] text-[var(--tov-text-primary)] truncate group-hover:text-[var(--tov-brand-primary)] transition-colors">
                        {name}
                      </span>
                      <span
                        className={`font-bold text-[12px] sm:text-[13px] tabular-nums shrink-0 ${
                          isPriced
                            ? 'text-[var(--tov-brand-primary)] sm:text-[var(--tov-text-primary)]'
                            : 'text-[var(--tov-herb)]'
                        }`}
                      >
                        {priceLabel}
                      </span>
                    </div>
                    <div className="text-[11.5px] sm:text-[12px] text-[var(--tov-text-muted)] truncate">
                      {reg}{d.calories ? ` · ${Math.round(d.calories)} kcal` : ''}
                    </div>
                    <div className="flex items-center justify-between gap-1 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setQuickViewDish(d);
                        }}
                        className="px-2 sm:px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[10.5px] sm:text-[11px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <span className="sm:hidden">Xem</span>
                        <span className="hidden sm:inline">Xem nhanh</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => toggleCompare(e, id)}
                        className={`px-2 sm:px-2.5 py-1 rounded-full text-[10.5px] sm:text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          inCompare
                            ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] border-[var(--tov-brand-primary)]/35'
                            : 'bg-transparent text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-border-strong)]'
                        }`}
                      >
                        {inCompare ? '✓ Đã chọn' : '+ So sánh'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {visibleCount < filtered.length && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 20)}
                className="px-6 py-2.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[13.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
              >
                Xem thêm {Math.min(20, filtered.length - visibleCount)} mục ({filtered.length - visibleCount} còn lại)
              </button>
            </div>
          )}

          {/* 3. Dedicated Pantry & Base Sauce Shelf (Shown cleanly BELOW Meals so it never clutters full meals!) */}
          {!isCrossGroupSearch && catalogTab === 'meals' && baseRecipeShelf.length > 0 && (
            <section className="mt-6 pt-5 border-t border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                    🧪 TỦ GIA VỊ &amp; CÔNG THỨC NỀN
                  </div>
                  <h2 className="font-editorial font-semibold text-[19px] sm:text-[21px] text-[var(--tov-text-primary)]">
                    Nước chấm, nước dùng &amp; gia vị pha sẵn
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCatalogTab('base');
                    setMealSlot('');
                    setSoupMode('all');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-[12.5px] font-semibold text-[var(--tov-herb)] hover:underline shrink-0 cursor-pointer"
                >
                  Xem tất cả ({baseRecipeShelf.length}) →
                </button>
              </div>
              <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 -mx-4 px-4 pb-1 no-scrollbar lg:grid lg:grid-cols-5 lg:gap-3 lg:mx-0 lg:px-0 lg:overflow-visible">
                {baseRecipeShelf.slice(0, 5).map((bDish) => {
                  const bid = bDish.dish_id || bDish.id;
                  const bname = bDish.dish_name || bDish.name;
                  const bprep = bDish.recipe_time_min || bDish.prep_minutes || 0;
                  return (
                    <button
                      key={bid}
                      type="button"
                      onClick={() => onNavigate('dish', { dishId: bid })}
                      className="w-[186px] shrink-0 snap-start lg:w-auto p-2.5 rounded-[16px] bg-[var(--tov-herb-soft)]/45 border border-[var(--tov-herb)]/20 hover:border-[var(--tov-herb)] flex items-center gap-2.5 text-left transition-colors cursor-pointer group"
                    >
                      <img
                        src={dishImageUrl(bDish.img_key, bid, bname)}
                        alt={bname}
                        loading="lazy"
                        className="w-12 h-12 rounded-[10px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-[var(--tov-text-primary)] group-hover:text-[var(--tov-herb)] truncate">
                          {bname}
                        </div>
                        <div className="text-[11px] text-[var(--tov-herb)] font-medium truncate">
                          Công thức nền{bprep > 0 ? ` · ${bprep}p` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Floating Comparison Bar (when >= 1 dish selected) */}
      {compareDishes.length > 0 && (
        <div className="fixed bottom-[calc(64px+env(safe-area-inset-bottom,0px))] lg:bottom-6 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-[680px] p-3 rounded-[18px] bg-[var(--tov-espresso)] text-white shadow-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar">
            <span className="text-[12px] font-bold shrink-0 px-2 py-0.5 rounded-full bg-white/15">
              So sánh ({compareDishes.length}/3)
            </span>
            {compareDishes.map((d) => {
              const id = d.dish_id || d.id;
              return (
                <span
                  key={id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/12 text-[12px] shrink-0"
                >
                  <span className="max-w-[110px] truncate">{d.dish_name || d.name}</span>
                  <button
                    type="button"
                    onClick={(e) => toggleCompare(e, id)}
                    className="opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="px-2 sm:px-2.5 py-1.5 rounded-full text-[11.5px] sm:text-[12px] text-white/75 hover:text-white cursor-pointer whitespace-nowrap"
            >
              Xóa
            </button>
            <button
              type="button"
              disabled={compareDishes.length < 2}
              onClick={() => setCompareOpen(true)}
              className="px-3 sm:px-4 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] sm:text-[12.5px] font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <span className="sm:hidden">So sánh</span>
              <span className="hidden sm:inline">Đối chiếu ngay</span>
            </button>
          </div>
        </div>
      )}

      {/* Quick View Modal (Mobile Bottom Sheet + Desktop Centered Modal) */}
      {quickViewDish && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setQuickViewDish(null)}
        >
          <div
            className="tov-sheet-up w-full sm:max-w-[520px] max-h-[90dvh] overflow-y-auto rounded-t-[26px] sm:rounded-[24px] bg-[var(--tov-bg-surface)] border-t sm:border border-[var(--tov-border-hairline)] pb-[env(safe-area-inset-bottom,0px)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-[220px] bg-[var(--tov-bg-elevated)]">
              <img
                src={dishImageUrl(quickViewDish.img_key, quickViewDish.dish_id || quickViewDish.id, quickViewDish.dish_name || quickViewDish.name)}
                alt={quickViewDish.dish_name || quickViewDish.name}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setQuickViewDish(null)}
                aria-label="Đóng xem nhanh"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/60 text-white text-[16px] font-bold flex items-center justify-center cursor-pointer"
              >
                ×
              </button>
              {(() => {
                const tags = ((quickViewDish as Dish & { allergen_tags?: string[] }).allergen_tags || []).filter(Boolean);
                return tags.length > 0 ? (
                  <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/75 text-white text-[11px] font-semibold">
                    Chứa: {tags.map((t) => ALLERGY_LABEL[t] || t).join(', ')}
                  </span>
                ) : (
                  <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11px] font-semibold">
                    Không có 9 dị nguyên phổ biến ✓
                  </span>
                );
              })()}
            </div>
            <div className="p-5 space-y-4">
              <div>
                <div className="text-[11.5px] font-semibold text-[var(--tov-brand-primary)]">
                  {REGION_LABEL[quickViewDish.region || ''] || 'Ẩm thực Việt'}
                </div>
                <h2 className="font-editorial text-[24px] text-[var(--tov-text-primary)] leading-tight mt-0.5">
                  {quickViewDish.dish_name || quickViewDish.name}
                </h2>
                <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-1.5 leading-relaxed">
                  {quickViewDish.description ||
                    'Món Việt chuẩn vị đã qua kiểm tra dị ứng Lá Guard, sẵn sàng xem công thức định lượng hoặc tìm quán gần đang mở.'}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 sm:p-3 rounded-[12px] bg-[var(--tov-bg-subtle)] text-center min-w-0">
                  <div className="text-[10.5px] sm:text-[11px] text-[var(--tov-text-muted)]">Giá tham khảo</div>
                  <div className="text-[12.5px] sm:text-[14px] font-bold text-[var(--tov-text-primary)] tabular-nums mt-0.5 truncate">
                    {formatVnd(quickViewDish.ref_price ?? quickViewDish.price_vnd)}
                  </div>
                </div>
                <div className="p-2 sm:p-3 rounded-[12px] bg-[var(--tov-bg-subtle)] text-center min-w-0">
                  <div className="text-[10.5px] sm:text-[11px] text-[var(--tov-text-muted)]">Thời gian</div>
                  <div className="text-[12.5px] sm:text-[14px] font-bold text-[var(--tov-text-primary)] tabular-nums mt-0.5 truncate">
                    {(quickViewDish.recipe_time_min || quickViewDish.prep_minutes)
                      ? `${quickViewDish.recipe_time_min || quickViewDish.prep_minutes} phút`
                      : 'Chưa rõ'}
                  </div>
                </div>
                <div className="p-2 sm:p-3 rounded-[12px] bg-[var(--tov-bg-subtle)] text-center min-w-0">
                  <div className="text-[10.5px] sm:text-[11px] text-[var(--tov-text-muted)]">Năng lượng</div>
                  <div className="text-[12.5px] sm:text-[14px] font-bold text-[var(--tov-text-primary)] tabular-nums mt-0.5 truncate">
                    {quickViewDish.calories ? `${Math.round(quickViewDish.calories)} kcal` : 'Chưa rõ'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const id = quickViewDish.dish_id || quickViewDish.id;
                    setQuickViewDish(null);
                    onNavigate('dish', { dishId: id });
                  }}
                  className="flex-1 h-[44px] rounded-[12px] bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer"
                >
                  Mở chi tiết & công thức →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickViewDish(null);
                    onNavigate('nearby');
                  }}
                  className="h-[44px] px-4 rounded-[12px] bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[13px] font-semibold cursor-pointer"
                >
                  Tìm quán
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Modal */}
      {compareOpen && compareDishes.length >= 2 && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setCompareOpen(false)}
        >
          <div
            className="tov-sheet-up w-full sm:max-w-[760px] max-h-[88dvh] overflow-y-auto rounded-t-[26px] sm:rounded-[24px] bg-[var(--tov-bg-surface)] border-t sm:border border-[var(--tov-border-hairline)] px-5 pt-3 pb-[max(24px,env(safe-area-inset-bottom))] sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--tov-border-strong)] mx-auto" />
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-editorial text-[22px] text-[var(--tov-text-primary)]">
                  Đối chiếu món ăn
                </h2>
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                  So sánh nhanh giá tham khảo, thời gian nấu, calo và vùng miền
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                aria-label="Đóng bảng so sánh"
                className="w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[18px] font-bold flex items-center justify-center cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {compareDishes.map((d) => {
                const id = d.dish_id || d.id;
                const name = d.dish_name || d.name;
                return (
                  <div
                    key={id}
                    className="rounded-[18px] border border-[var(--tov-border-hairline)] overflow-hidden bg-[var(--tov-bg-subtle)] flex flex-col"
                  >
                    <img
                      src={dishImageUrl(d.img_key, id, name)}
                      alt={name}
                      className="w-full h-32 object-cover bg-[var(--tov-bg-elevated)]"
                    />
                    <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="font-semibold text-[14.5px] text-[var(--tov-text-primary)] leading-snug">
                          {name}
                        </div>
                        <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-0.5">
                          {REGION_LABEL[d.region || ''] || 'Món Việt'}
                        </div>
                      </div>
                      <div className="space-y-1.5 text-[12.5px] border-t border-[var(--tov-border-hairline)] pt-2.5">
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--tov-text-muted)] shrink-0">Giá</span>
                          <strong className="tabular-nums text-right">{formatVnd(d.ref_price ?? d.price_vnd)}</strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--tov-text-muted)] shrink-0">Thời gian</span>
                          <strong className="tabular-nums text-right">
                            {(d.recipe_time_min || d.prep_minutes) ? `${d.recipe_time_min || d.prep_minutes} phút` : 'Đang cập nhật'}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--tov-text-muted)] shrink-0">Calo</span>
                          <strong className="tabular-nums text-right">{d.calories ? `${Math.round(d.calories)} kcal` : 'Đang cập nhật'}</strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--tov-text-muted)] shrink-0">Dị nguyên</span>
                          {(() => {
                            const tags = ((d as Dish & { allergen_tags?: string[] }).allergen_tags || []).filter(Boolean);
                            return tags.length > 0 ? (
                              <strong className="text-[var(--tov-danger)] text-right truncate">
                                {tags.map((t) => ALLERGY_LABEL[t] || t).join(', ')}
                              </strong>
                            ) : (
                              <strong className="text-[var(--tov-herb)] text-right">An toàn 9 dị nguyên ✓</strong>
                            );
                          })()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCompareOpen(false);
                          onNavigate('dish', { dishId: id });
                        }}
                        className="w-full py-2 rounded-[10px] bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer"
                      >
                        Chọn món này
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
