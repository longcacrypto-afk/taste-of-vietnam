import React, { useEffect, useRef, useState } from 'react';
import { apiGet, apiPost, Dish, formatDistance, formatVnd, Place, REGION_LABEL } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

interface SpinPageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string; placeId?: string; prompt?: string }) => void;
}

const SLICE_COLORS = [
  '#E8452C',
  '#1F563C',
  '#1E1A17',
  '#D98A3C',
  '#B6461E',
  '#2D6A4F',
  '#3A312A',
  '#E07A48',
];

const DEFAULT_SLICES = [
  'Phở Bò',
  'Cơm Tấm',
  'Bún Bò Huế',
  'Mì Quảng',
  'Bánh Mì',
  'Bún Chả',
  'Canh Chua',
  'Bánh Xèo',
];

interface SpinRes {
  picked_dish?: Dish | null;
  dish?: Dish | null;
  item?: Dish | null;
  items?: Dish[];
  nearest_place?: Place | null;
  candidates?: Array<{ dish_id: string; name: string }>;
  reasons?: unknown[];
  fortune?: unknown;
  message?: unknown;
  quote?: unknown;
}

export function SpinPage({ onNavigate }: SpinPageProps) {
  const { toast } = useAppUi();
  const [mode, setMode] = useState<'wheel' | 'duel' | 'blindbox' | 'fortune'>('wheel');
  const [spinFilter, setSpinFilter] = useState<'all' | 'budget' | 'fast' | 'bac' | 'trung' | 'nam'>('all');
  const [duelQueue, setDuelQueue] = useState<Dish[]>([]);
  const [duelLeft, setDuelLeft] = useState<Dish | null>(null);
  const [duelRight, setDuelRight] = useState<Dish | null>(null);
  const [duelRound, setDuelRound] = useState<number>(1);
  const [duelWinner, setDuelWinner] = useState<Dish | null>(null);
  const [allDishes, setAllDishes] = useState<Dish[]>([]);
  const [serverCandidates, setServerCandidates] = useState<Array<{ dish_id: string; name: string }>>([]);
  const [noRepeat, setNoRepeat] = useState<boolean>(true);
  const [wheelItems, setWheelItems] = useState<Array<{ dish_id: string; name: string }>>(
    DEFAULT_SLICES.map((name, i) => ({ dish_id: `init-${i}`, name }))
  );
  const [picked, setPicked] = useState<Dish | null>(null);
  const [nearestPlace, setNearestPlace] = useState<Place | null>(null);
  const [recentPicked, setRecentPicked] = useState<Array<{ dish: Dish; place: Place | null }>>([]);
  const [fortuneLine, setFortuneLine] = useState<string>('Bấm nút bên dưới để Măm rút ngẫu nhiên một món ăn an toàn dị ứng từ thực đơn thật.');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loggedEatenId, setLoggedEatenId] = useState<string | null>(null);
  const spinTimerRef = useRef<number | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
    };
  }, []);

  const shortSliceName = (name: string) => (name || 'Món Việt').split(' ').slice(0, 3).join(' ');

  const recordPick = (d: Dish | null, place?: Place | null) => {
    if (!d) return;
    setPicked(d);
    setNearestPlace(place ?? null);
    const id = d.id || d.dish_id;
    setRecentPicked((prev) => [{ dish: d, place: place ?? null }, ...prev.filter((x) => (x.dish.id || x.dish.dish_id) !== id)].slice(0, 6));
  };

  const pickFortuneText = (res: SpinRes, d: Dish | null) => {
    for (const v of [res.fortune, res.quote, res.message]) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    if (Array.isArray(res.reasons)) {
      const firstStr = res.reasons.find((r) => typeof r === 'string' && r.trim());
      if (typeof firstStr === 'string') return firstStr.trim();
    }
    if (d?.description) return d.description;
    if (d?.name || d?.dish_name) {
      return `Măm chọn món ${d.name || d.dish_name} — hợp khẩu vị và đã lọc cứng dị ứng Lá Guard 100%!`;
    }
    return 'Chưa tìm thấy món phù hợp bộ lọc hiện tại — thử nới bộ lọc hoặc hỏi Măm AI.';
  };

  const openFortune = async () => {
    setSpinning(true);
    try {
      const qs = spinFilter === 'budget' ? '?budget_max=40000' : '';
      const res = await apiGet<SpinRes>(`/suggestions/fortune${qs}`);
      let d = res.picked_dish || res.dish || res.item || null;
      let place = res.nearest_place ?? null;
      if (d && spinFilter !== 'all' && spinFilter !== 'budget' && !matchesFilter(d)) {
        const pool = safeFilteredPool(noRepeat);
        if (pool.length) {
          d = pool[Math.floor(Math.random() * pool.length)];
          place = null;
        }
      }
      if (d) recordPick(d, place);
      setFortuneLine(pickFortuneText(res, d));
    } catch (e) {
      toast((e as Error).message || 'Không thể gieo quẻ lúc này', 'danger');
    } finally {
      setSpinning(false);
    }
  };

  const openBlindBox = async () => {
    setSpinning(true);
    try {
      const qs = spinFilter === 'budget' ? '?budget_max=40000' : '';
      const res = await apiGet<SpinRes>(`/suggestions/blind-box${qs}`);
      let d = res.picked_dish || res.dish || res.item || null;
      let place = res.nearest_place ?? null;
      if (d && spinFilter !== 'all' && spinFilter !== 'budget' && !matchesFilter(d)) {
        const pool = safeFilteredPool(noRepeat);
        if (pool.length) {
          d = pool[Math.floor(Math.random() * pool.length)];
          place = null;
        }
      }
      if (d) recordPick(d, place);
      setFortuneLine(pickFortuneText(res, d));
    } catch (e) {
      toast((e as Error).message || 'Không thể mở Hộp Mù lúc này', 'danger');
    } finally {
      setSpinning(false);
    }
  };

  useEffect(() => {
    Promise.all([
      apiGet<{ items?: Dish[]; dishes?: Dish[] }>('/dishes?limit=80').catch(() => ({ items: [] as Dish[], dishes: [] as Dish[] })),
      apiGet<SpinRes>('/suggestions/spin').catch(() => ({} as SpinRes)),
    ]).then(([dishRes, spinRes]) => {
      // Rule 4: never allow drinks in meal spin wheel or fallback pool
      const list = (dishRes.items || dishRes.dishes || []).filter((d) => {
      const ext = d as Dish & { category?: string; recipe_meta?: { group_type?: string } };
      const idStr = String(d.id || d.dish_id || '');
      const isBase = idStr.startsWith('MCP-B') || ext.recipe_meta?.group_type === 'ingredient_base';
      return ext.category !== 'drink' && !isBase;
    });
      setAllDishes(list);
      const serverCands = (spinRes.candidates || []).slice(0, 16);
      setServerCandidates(serverCands);
      if (serverCands.length >= 2) {
        setWheelItems(serverCands.slice(0, 8).map((c) => ({ dish_id: c.dish_id, name: shortSliceName(c.name) })));
      } else if (list.length >= 4) {
        setWheelItems(list.slice(0, 8).map((d) => ({ dish_id: d.id || d.dish_id || '', name: shortSliceName(d.name || d.dish_name || 'Món Việt') })));
      }
      if (spinRes.picked_dish) {
        setPicked(spinRes.picked_dish);
        setNearestPlace(spinRes.nearest_place || null);
      } else if (list[0]) {
        setPicked(list[0]);
      }
    }).finally(() => setInitialLoading(false));
  }, []);

  const dishById = new Map(allDishes.map((d) => [d.id || d.dish_id || '', d]));

  const matchesFilter = (d: Dish | undefined) => {
    if (!d) return spinFilter === 'all';
    if ((d as Dish & { category?: string }).category === 'drink') return false;
    const price = d.ref_price ?? d.price_vnd ?? 45000;
    const prep = d.recipe_time_min || d.prep_minutes || 25;
    if (spinFilter === 'budget') return price <= 40000;
    if (spinFilter === 'fast') return prep <= 25;
    if (spinFilter === 'bac' || spinFilter === 'trung' || spinFilter === 'nam') return d.region === spinFilter;
    return true;
  };

  const safeBaseDishes = (() => {
    const fromServer = serverCandidates.map((c) => dishById.get(c.dish_id)).filter((d): d is Dish => Boolean(d));
    return fromServer.length >= 2 ? fromServer : allDishes;
  })();

  const filteredPool = safeBaseDishes.filter(matchesFilter);

  const safeFilteredPool = (avoidRecent: boolean) => {
    const recentIds = new Set(recentPicked.map((r) => r.dish.id || r.dish.dish_id));
    const base = filteredPool.length > 0 ? filteredPool : allDishes.filter(matchesFilter);
    if (!avoidRecent) return base;
    const fresh = base.filter((d) => !recentIds.has(d.id || d.dish_id));
    return fresh.length > 0 ? fresh : base;
  };

  useEffect(() => {
    const src = spinFilter === 'all' ? safeBaseDishes : filteredPool;
    if (src.length >= 2) {
      setWheelItems(
        src.slice(0, 8).map((d) => ({
          dish_id: d.id || d.dish_id || '',
          name: shortSliceName(d.name || d.dish_name || 'Món Việt'),
        }))
      );
    }
  }, [spinFilter, allDishes, serverCandidates]);

  const startDuel = (overridePool?: Dish[]) => {
    const base = overridePool || safeFilteredPool(noRepeat);
    const pool = base.length >= 2 ? base : allDishes;
    if (pool.length < 2) {
      toast('Chưa đủ món an toàn trong bộ lọc này để đấu cặp — thử chọn "Tất cả món".', 'espresso');
      return;
    }
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(4, pool.length));
    setDuelLeft(shuffled[0]);
    setDuelRight(shuffled[1]);
    setDuelQueue(shuffled.slice(2));
    setDuelRound(1);
    setDuelWinner(null);
  };

  useEffect(() => {
    if (mode === 'duel' && allDishes.length >= 2) {
      startDuel();
    }
  }, [mode, spinFilter, allDishes.length]);

  const pickDuelSide = (chosen: Dish) => {
    if (duelQueue.length === 0) {
      setDuelWinner(chosen);
      recordPick(chosen, null);
      toast(`Chốt món quán quân: ${chosen.name || chosen.dish_name}!`, 'herb');
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 120);
      }
      return;
    }
    const [nextChallenger, ...rest] = duelQueue;
    setDuelLeft(chosen);
    setDuelRight(nextChallenger);
    setDuelQueue(rest);
    setDuelRound((r) => r + 1);
  };

  const handleSpin = async () => {
    if (spinning) return;
    setSpinning(true);
    try {
      const qs = spinFilter === 'budget' ? '?budget_max=40000' : '';
      const res = await apiGet<SpinRes>(`/suggestions/spin${qs}`);
      const serverCands = res.candidates || [];
      if (serverCands.length >= 2) setServerCandidates(serverCands.slice(0, 16));
      let chosen: Dish | null = res.picked_dish || res.dish || res.item || res.items?.[0] || null;
      let place: Place | null = res.nearest_place || null;

      let activeWheel: Array<{ dish_id: string; name: string }> = serverCands.slice(0, 8);
      const recentIds = new Set(recentPicked.map((r) => r.dish.id || r.dish.dish_id));
      if (spinFilter !== 'all' && spinFilter !== 'budget') {
        const filteredSafe = serverCands.filter((c) => matchesFilter(dishById.get(c.dish_id)));
        const freshSafe = noRepeat ? filteredSafe.filter((c) => !recentIds.has(c.dish_id)) : filteredSafe;
        const useSafe = freshSafe.length > 0 ? freshSafe : filteredSafe;
        if (useSafe.length > 0) {
          activeWheel = filteredSafe.slice(0, 8);
          if (!chosen || !useSafe.some((c) => c.dish_id === (chosen!.dish_id || chosen!.id))) {
            const pickMeta = useSafe[Math.floor(Math.random() * useSafe.length)];
            chosen = dishById.get(pickMeta.dish_id) || chosen;
            place = null;
          }
        } else {
          const fallbackPool = safeFilteredPool(noRepeat);
          if (fallbackPool.length > 0) {
            activeWheel = fallbackPool.slice(0, 8).map((d) => ({ dish_id: d.id || d.dish_id || '', name: d.name || d.dish_name || 'Món Việt' }));
            chosen = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
            place = null;
          }
        }
      } else if (noRepeat && chosen && recentIds.has(chosen.dish_id || chosen.id || '')) {
        const freshCands = serverCands.filter((c) => !recentIds.has(c.dish_id));
        if (freshCands.length > 0) {
          const pickMeta = freshCands[Math.floor(Math.random() * freshCands.length)];
          const altDish = dishById.get(pickMeta.dish_id);
          if (altDish) {
            chosen = altDish;
            place = null;
          }
        }
      }

      if (!chosen) {
        setSpinning(false);
        toast('Không còn món an toàn phù hợp bộ lọc này.', 'espresso');
        return;
      }

      const chosenId = chosen.dish_id || chosen.id || '';
      const chosenShort = shortSliceName(chosen.name || chosen.dish_name || 'Món Việt');
      let nextSlices = activeWheel.map((c) => ({ dish_id: c.dish_id, name: shortSliceName(c.name) }));
      if (nextSlices.length < 2) {
        nextSlices = wheelItems.slice();
      }
      let targetIdx = nextSlices.findIndex((s) => s.dish_id === chosenId);
      if (targetIdx < 0) {
        nextSlices = [{ dish_id: chosenId, name: chosenShort }, ...nextSlices.slice(0, 7)];
        targetIdx = 0;
      }
      setWheelItems(nextSlices);

      const stepDeg = 360 / nextSlices.length;
      const targetMidDeg = targetIdx * stepDeg + stepDeg / 2;
      const desiredMod = (360 - (targetMidDeg % 360)) % 360;
      setRotation((prev) => {
        const curMod = ((prev % 360) + 360) % 360;
        const delta = (desiredMod - curMod + 360) % 360;
        return prev + 5 * 360 + delta;
      });

      const finalDish = chosen;
      const finalPlace = place;
      if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
      spinTimerRef.current = window.setTimeout(() => {
        recordPick(finalDish, finalPlace);
        setSpinning(false);
        spinTimerRef.current = null;
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
          window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 120);
        }
      }, 1750);
    } catch (e) {
      setSpinning(false);
      toast((e as Error).message || 'Không thể quay món lúc này — thử lại sau.', 'danger');
    }
  };

  const markPickedEaten = async () => {
    if (!picked) return;
    const id = picked.dish_id || picked.id;
    try {
      const pid = nearestPlace?.place_id || nearestPlace?.id;
      await apiPost('/suggestions/feedback', {
        dish_id: id,
        action: 'eaten',
        ...(pid ? { place_id: pid } : {}),
      });
      setLoggedEatenId(id);
      toast(`Đã ghi nhận "${picked.name || picked.dish_name}" vào lịch sử ăn uống!`, 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không ghi nhận được món đã ăn', 'danger');
    }
  };

  const slices = wheelItems.map((w) => w.name);

  const count = slices.length;
  const angleStep = 360 / count;

  const describeArc = (idx: number) => {
    const startAngle = (idx * angleStep - 90) * (Math.PI / 180);
    const endAngle = ((idx + 1) * angleStep - 90) * (Math.PI / 180);
    const r = 180;
    const cx = 200;
    const cy = 200;
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`;
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-8 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      {/* Header — Desktop Editorial + Mobile 3-Col Mode Segmented Switch */}
      <div className="pb-3.5 lg:pb-6 border-b border-[var(--tov-border-hairline)] flex flex-col sm:flex-row sm:items-end justify-between gap-3 lg:gap-4">
        <div className="hidden lg:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            VÒNG QUAY & HỘP MÙ KHẨU VỊ · LỌC CỨNG DỊ ỨNG 100%
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] tracking-[-0.6px] text-[var(--tov-text-primary)] mt-1">
            Phân vân quá? Để Măm chọn giúp bạn
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1.5">
            Chỉ chọn từ món chính an toàn quanh bạn, không bao giờ gợi ý đồ uống hay món chứa chất dị ứng.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 sm:gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setMode('wheel')}
            className={`px-2.5 sm:px-4 py-2 rounded-full text-[12px] sm:text-[13px] border cursor-pointer text-center truncate ${mode === 'wheel' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
          >
            🎡 Vòng quay
          </button>
          <button
            type="button"
            onClick={() => { setMode('duel'); startDuel(); }}
            className={`px-2.5 sm:px-4 py-2 rounded-full text-[12px] sm:text-[13px] border cursor-pointer text-center truncate ${mode === 'duel' ? 'bg-[var(--tov-brand-primary)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
          >
            ⚡ Đấu cặp 3 giây
          </button>
          <button
            type="button"
            onClick={() => { setMode('blindbox'); openBlindBox(); }}
            className={`px-2.5 sm:px-4 py-2 rounded-full text-[12px] sm:text-[13px] border cursor-pointer text-center truncate ${mode === 'blindbox' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
          >
            🎁 Hộp mù
          </button>
          <button
            type="button"
            onClick={() => { setMode('fortune'); openFortune(); }}
            className={`px-2.5 sm:px-4 py-2 rounded-full text-[12px] sm:text-[13px] border cursor-pointer text-center truncate ${mode === 'fortune' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
          >
            🎋 Quẻ bói
          </button>
        </div>
      </div>

      {/* Filter Strip before Spinning (applies to Wheel, Blind Box & Fortune) */}
      <div className="mt-5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ['all', 'Tất cả món'],
            ['budget', 'Dưới 40k'],
            ['fast', 'Nhanh ≤ 25p'],
            ['bac', 'Miền Bắc'],
            ['trung', 'Miền Trung'],
            ['nam', 'Miền Nam'],
          ] as const
        ).map(([fid, lbl]) => (
          <button
            key={fid}
            type="button"
            onClick={() => setSpinFilter(fid)}
            className={`shrink-0 px-3.5 py-1.5 rounded-full text-[12.5px] border transition-colors cursor-pointer ${
              spinFilter === fid
                ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] border-[var(--tov-brand-primary)]/35 font-semibold'
                : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
            }`}
          >
            {lbl}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setNoRepeat((v) => !v)}
          className={`shrink-0 ml-auto px-3.5 py-1.5 rounded-full text-[12px] border transition-colors cursor-pointer ${
            noRepeat
              ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/35 font-semibold'
              : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-muted)] border-[var(--tov-border-hairline)]'
          }`}
        >
          {noRepeat ? '✓ Né món vừa quay' : 'Cho phép quay lặp'}
        </button>
      </div>

      {/* Desktop 2-Col (Left Interactive Wheel + Right Picked Dish Showcase) */}
      <div className="mt-4 lg:mt-8 grid grid-cols-1 lg:grid-cols-[1fr_480px] gap-6 lg:gap-[48px] items-center">
        {/* Interactive Editorial Wheel OR 3-Second Pairwise Duel OR Blind Box / Fortune */}
        {mode === 'duel' ? (
          <div className="p-5 sm:p-6 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                  ⚡ ĐẤU CẶP 3 GIÂY · CHỌN MÓN KHÔNG PHÂN VÂN
                </div>
                <h2 className="font-editorial font-semibold text-[22px] sm:text-[25px] text-[var(--tov-text-primary)] mt-0.5">
                  {duelWinner ? 'Đã chốt món quán quân!' : 'Giữa 2 món này, bạn thèm món nào hơn?'}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {!duelWinner && (
                  <span className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-bold tabular-nums">
                    Lượt {duelRound} / {duelRound + duelQueue.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => startDuel()}
                  className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                >
                  ↺ Đổi cặp mới
                </button>
              </div>
            </div>

            {duelWinner ? (
              <div className="p-5 rounded-[20px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 flex flex-col sm:flex-row items-center gap-4">
                <img
                  src={getDishImage(duelWinner.img_key, duelWinner.id || duelWinner.dish_id, duelWinner.name)}
                  alt={duelWinner.name}
                  className="w-24 h-24 rounded-[16px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                />
                <div className="min-w-0 flex-1 text-center sm:text-left space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
                    🏆 QUÁN QUÂN HÔM NAY · LÁ GUARD AN TOÀN
                  </div>
                  <div className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)]">
                    {duelWinner.name || duelWinner.dish_name}
                  </div>
                  <div className="text-[12.5px] text-[var(--tov-text-secondary)]">
                    Kết quả đã hiển thị chi tiết bên cạnh — bạn có thể xem công thức hoặc tìm quán ngay!
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => startDuel()}
                  className="px-5 py-2.5 rounded-full bg-[var(--tov-espresso)] text-white text-[13px] font-semibold cursor-pointer shrink-0"
                >
                  Đấu ván mới
                </button>
              </div>
            ) : duelLeft && duelRight ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 relative">
                {[duelLeft, duelRight].map((cand, idx) => {
                  const cid = cand.id || cand.dish_id || String(idx);
                  return (
                    <button
                      key={cid + '-' + duelRound}
                      type="button"
                      onClick={() => pickDuelSide(cand)}
                      className="group p-3.5 rounded-[20px] bg-[var(--tov-bg-canvas)] border-2 border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-left transition-all cursor-pointer flex flex-col gap-2.5"
                    >
                      <div className="relative aspect-[16/10] w-full rounded-[14px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                        <img
                          src={getDishImage(cand.img_key, cid, cand.name)}
                          alt={cand.name}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#0F0F12]/75 text-white text-[11px] font-bold">
                          {idx === 0 ? 'Phương án A' : 'Phương án B'}
                        </span>
                      </div>
                      <div className="space-y-1 flex-1">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--tov-brand-primary)]">
                          {REGION_LABEL[cand.region || ''] || 'Ẩm thực Việt'}
                          {(cand.recipe_time_min || cand.prep_minutes) ? ` · ${cand.recipe_time_min || cand.prep_minutes}p` : ''}
                        </div>
                        <div className="font-editorial font-semibold text-[19px] leading-snug text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] transition-colors">
                          {cand.name || cand.dish_name}
                        </div>
                        <div className="text-[12px] text-[var(--tov-text-muted)] line-clamp-2">
                          {cand.description || 'Món Việt chuẩn vị, đã lọc cứng dị ứng Lá Guard.'}
                        </div>
                      </div>
                      <div className="pt-1 flex items-center justify-between text-[12px] font-semibold">
                        <span className="text-[var(--tov-text-secondary)] tabular-nums">
                          {formatVnd(cand.ref_price || cand.price_vnd)}
                        </span>
                        <span className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] group-hover:bg-[var(--tov-brand-primary)] group-hover:text-white transition-colors">
                          Chọn món này →
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 text-center text-[13.5px] text-[var(--tov-text-muted)]">
                Đang chuẩn bị cặp món an toàn...
              </div>
            )}
          </div>
        ) : mode === 'blindbox' || mode === 'fortune' ? (
          <div className="p-6 sm:p-8 rounded-[28px] bg-[var(--tov-espresso)] text-[#FFFFFF] text-center space-y-4 sm:space-y-5">
            <MascotAvatar who="mam" size="w-[84px] h-[84px] sm:w-[100px] sm:h-[100px] mx-auto" />
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E86F3E]">
              {mode === 'fortune' ? 'QUẺ BÓI ẨM THỰC HÔM NAY · LỌC CỨNG DỊ ỨNG' : 'HỘP MÙ KHẨU VỊ · AN TOÀN DỊ ỨNG'}
            </div>
            <div className="font-editorial font-semibold text-[22px] sm:text-[26px] leading-[30px] sm:leading-[34px] max-w-[420px] mx-auto">
              “{fortuneLine}”
            </div>
            <button
              type="button"
              disabled={spinning}
              onClick={mode === 'fortune' ? openFortune : openBlindBox}
              className="w-full sm:w-auto px-8 py-3.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[14px] font-semibold cursor-pointer"
            >
              {spinning
                ? mode === 'fortune'
                  ? 'Đang gieo quẻ...'
                  : 'Đang mở Hộp Mù...'
                : mode === 'fortune'
                  ? 'Gieo quẻ món khác'
                  : 'Mở Hộp Mù món khác'}
            </button>
          </div>
        ) : (
        <div className="flex flex-col items-center">
          <div className="relative w-[268px] h-[268px] sm:w-[376px] sm:h-[376px] flex items-center justify-center">
            {/* Pointer Triangle */}
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[22px] border-t-[var(--tov-brand-primary)] drop-shadow" />

            <svg
              viewBox="0 0 400 400"
              className="w-full h-full drop-shadow-xl"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: 'transform 1.7s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <circle cx="200" cy="200" r="192" fill="var(--tov-bg-surface)" stroke="var(--tov-border-hairline)" strokeWidth="4" />
              {slices.map((label, i) => {
                const midAngle = i * angleStep + angleStep / 2;
                return (
                  <g key={label + i}>
                    <path d={describeArc(i)} fill={SLICE_COLORS[i % SLICE_COLORS.length]} stroke="#FFFFFF" strokeWidth="2" />
                    <text
                      x="200"
                      y="200"
                      fill="#FFFFFF"
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="Be Vietnam Pro, sans-serif"
                      textAnchor="middle"
                      transform={`rotate(${midAngle - 90}, 200, 200) translate(112, 4)`}
                    >
                      {label.length > 14 ? label.slice(0, 13) + '…' : label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Center Ceramic Măm Hub */}
            <button
              type="button"
              onClick={handleSpin}
              disabled={spinning}
              aria-label="Quay chọn món"
              className="absolute z-10 w-[82px] h-[82px] rounded-full bg-[var(--tov-bg-surface)] border-4 border-[var(--tov-bg-canvas)] shadow-lg flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
            >
              <MascotAvatar who="mam" size="w-[68px] h-[68px]" className="border-0" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleSpin}
            disabled={spinning}
            className="mt-4 sm:mt-6 px-8 py-3.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[14.5px] font-semibold shadow-sm hover:opacity-95 disabled:opacity-60 transition-opacity inline-flex items-center gap-2 cursor-pointer"
          >
            <VnIcon name="sparkles" className="w-4 h-4" />
            <span>{spinning ? 'Đang quay chọn món...' : 'Quay chọn món ngay'}</span>
          </button>
        </div>
        )}

        {/* Right Picked Dish Editorial Card */}
        <div ref={resultRef} className="p-5 sm:p-6 lg:p-7 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-herb)]">
            {mode === 'duel'
              ? 'KẾT QUẢ ĐẤU CẶP 3 GIÂY'
              : mode === 'blindbox'
                ? 'KẾT QUẢ HỘP MÙ'
                : mode === 'fortune'
                  ? 'QUẺ ẨM THỰC HÔM NAY'
                  : 'KẾT QUẢ VÒNG QUAY'}
          </div>

          {initialLoading ? (
            <div className="mt-3 space-y-3 animate-pulse">
              <div className="aspect-[16/10] rounded-[18px] bg-[var(--tov-bg-elevated)]" />
              <div className="h-6 w-2/3 rounded-full bg-[var(--tov-bg-elevated)]" />
              <div className="h-4 w-full rounded-full bg-[var(--tov-bg-elevated)]" />
            </div>
          ) : picked ? (
            <div className="mt-3">
              <div className="aspect-[16/10] rounded-[18px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                <img
                  src={getDishImage(picked.img_key, picked.id || picked.dish_id, picked.name)}
                  alt={picked.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="mt-4 flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-brand-primary)]">
                <span>{REGION_LABEL[picked.region || ''] || 'Ẩm thực Việt'}</span>
                {(picked.recipe_time_min || picked.prep_minutes) ? (
                  <>
                    <span>·</span>
                    <span>{picked.recipe_time_min || picked.prep_minutes} phút</span>
                  </>
                ) : null}
                <span>·</span>
                <span>{formatVnd(picked.ref_price || picked.price_vnd)}</span>
              </div>

              <h2 className="font-editorial font-semibold text-[28px] leading-[34px] text-[var(--tov-text-primary)] mt-1.5">
                {picked.name || picked.dish_name}
              </h2>

              <p className="text-[14px] leading-[22px] text-[var(--tov-text-secondary)] mt-2">
                {picked.reason || picked.description || 'Món ăn hài hòa hương vị truyền thống, phù hợp khẩu vị và ngân sách hôm nay.'}
              </p>

              {nearestPlace && (
                <div className="mt-3 p-3 rounded-[14px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 flex items-center justify-between gap-2 text-[12.5px]">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--tov-herb)] truncate">
                      📍 {nearestPlace.name || nearestPlace.place_name}
                    </div>
                    <div className="text-[11.5px] text-[var(--tov-text-secondary)] truncate">
                      {nearestPlace.address || 'Quán xác minh đang mở'}
                      {nearestPlace.distance_m ? ` · ${formatDistance(nearestPlace.distance_m)}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('nearby', { placeId: nearestPlace.place_id || nearestPlace.id })}
                    className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-herb)] text-[11.5px] font-semibold shrink-0 cursor-pointer"
                  >
                    Xem quán
                  </button>
                </div>
              )}

              <div className="mt-5 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: picked.id || picked.dish_id })}
                  className="col-span-2 sm:flex-1 py-3 px-5 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[13.5px] font-semibold hover:opacity-95 transition-opacity cursor-pointer text-center"
                >
                  Xem công thức & cách nấu
                </button>
                <button
                  type="button"
                  onClick={markPickedEaten}
                  className={`py-3 px-3.5 sm:px-4 rounded-full text-[12.5px] sm:text-[13px] font-semibold border cursor-pointer transition-colors text-center ${
                    loggedEatenId === (picked.dish_id || picked.id)
                      ? 'bg-[var(--tov-herb)] text-white border-transparent'
                      : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/25'
                  }`}
                >
                  {loggedEatenId === (picked.dish_id || picked.id) ? '✓ Đã ăn' : 'Đã ăn món này'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('nearby')}
                  className="py-3 px-3.5 sm:px-4 rounded-full border border-[var(--tov-border-hairline)] text-[12.5px] sm:text-[13px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer text-center"
                >
                  Tìm quán gần
                </button>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-[14px] text-[var(--tov-text-muted)]">
              Nhấn nút Quay để Măm chọn giúp bạn một món ngon!
            </div>
          )}

          {recentPicked.length > 1 && (
            <div className="mt-5 pt-4 border-t border-[var(--tov-border-hairline)] space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                Vừa quay ra gần đây
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentPicked.map((entry) => {
                  const d = entry.dish;
                  const id = d.id || d.dish_id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setPicked(d);
                        setNearestPlace(entry.place);
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-brand-soft)] hover:text-[var(--tov-brand-primary)] text-[12px] font-medium text-[var(--tov-text-secondary)] cursor-pointer transition-colors"
                    >
                      {d.name || d.dish_name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
