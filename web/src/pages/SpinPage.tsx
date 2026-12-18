import React, { useEffect, useRef, useState } from 'react';
import { apiGet, apiPost, Dish, formatDistance, formatVnd, Place, REGION_LABEL } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { playSound } from '../lib/soundFx';
import { exportOrShareStoryCard } from '../lib/storyCard';
import { TasteMatchPanel } from '../components/TasteMatchPanel';
import { RouteId } from '../components/Shell';

const BLIND_BOX_THEMES = [
  { id: 0, name: 'Hộp Đỏ Son', tag: 'Đậm đà', bg: 'from-[#D94326] to-[#9E2A16]', ribbon: '#FDE68A', emoji: '🧧' },
  { id: 1, name: 'Hộp Lá Dứa', tag: 'Thanh mát', bg: 'from-[#1F563C] to-[#123826]', ribbon: '#BBF7D0', emoji: '🌿' },
  { id: 2, name: 'Hộp Hoàng Kim', tag: 'Bất ngờ', bg: 'from-[#D98A3C] to-[#9A5816]', ribbon: '#FEF3C7', emoji: '✨' },
  { id: 3, name: 'Hộp Gốm Sứ', tag: 'Truyền thống', bg: 'from-[#2D2621] to-[#14110F]', ribbon: '#FDBA74', emoji: '🏺' },
];

const FORTUNE_STICKS = [
  { id: 1, num: '01', rot: '-16deg', rank: 'ĐẠI CÁT' },
  { id: 2, num: '06', rot: '-10deg', rank: 'THƯỢNG CÁT' },
  { id: 3, num: '12', rot: '-5deg', rank: 'ĐẠI CÁT' },
  { id: 4, num: '18', rot: '0deg', rank: 'AN LÀNH' },
  { id: 5, num: '24', rot: '5deg', rank: 'THƯỢNG CÁT' },
  { id: 6, num: '36', rot: '11deg', rank: 'ĐẠI CÁT' },
  { id: 7, num: '68', rot: '16deg', rank: 'PHÚC LỘC' },
];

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
  const { toast, soundEnabled, toggleSound } = useAppUi();
  const initialMatchCode = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('match') : null;
  const [mode, setMode] = useState<'wheel' | 'duel' | 'blindbox' | 'fortune' | 'match'>(initialMatchCode ? 'match' : 'wheel');
  // Interactive Blind Box state (4 mystery boxes)
  const [shakingBoxIdx, setShakingBoxIdx] = useState<number | null>(null);
  const [openedBoxIdx, setOpenedBoxIdx] = useState<number | null>(null);
  const [boxDishes, setBoxDishes] = useState<Array<Dish | null>>([null, null, null, null]);
  // Interactive Bamboo Fortune Tube state
  const [fortuneShaking, setFortuneShaking] = useState(false);
  const [drawnStickIdx, setDrawnStickIdx] = useState<number | null>(null);
  const [fortuneRank, setFortuneRank] = useState<string>('ĐẠI CÁT');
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
  const [fortuneLine, setFortuneLine] = useState<string>('Bấm nút bên dưới để Măm rút ngẫu nhiên một món ăn đã lọc theo dị ứng khai báo từ thực đơn thật.');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loggedEatenId, setLoggedEatenId] = useState<string | null>(null);
  const [mgConfig, setMgConfig] = useState<any>(null);
  const [lastPlayId, setLastPlayId] = useState<string | null>(null);
  const [remainingRewards, setRemainingRewards] = useState<number | null>(null);
  const spinTimerRef = useRef<number | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const activeBlindBoxes = (Array.isArray(mgConfig?.blind_boxes) && mgConfig.blind_boxes.length === 4 ? mgConfig.blind_boxes : BLIND_BOX_THEMES);
  const activeFortuneSticks = (Array.isArray(mgConfig?.fortune_sticks) && mgConfig.fortune_sticks.length >= 3 ? mgConfig.fortune_sticks : FORTUNE_STICKS);
  const modeEnabled = (k: 'wheel' | 'duel' | 'blindbox' | 'fortune') => mgConfig?.modes?.[k]?.enabled !== false;

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
    };
  }, []);

  const shortSliceName = (name: string) => (name || 'Món Việt').split(' ').slice(0, 3).join(' ');

  const recordPick = (d: Dish | null, place?: Place | null, playMode?: 'wheel' | 'duel' | 'blindbox' | 'fortune') => {
    if (!d) return;
    setPicked(d);
    setNearestPlace(place ?? null);
    const id = d.id || d.dish_id;
    setRecentPicked((prev) => [{ dish: d, place: place ?? null }, ...prev.filter((x) => (x.dish.id || x.dish.dish_id) !== id)].slice(0, 6));
    if (playMode) {
      apiPost<{ play_id?: string }>('/minigames/play', {
        mode: playMode,
        dish_id: id,
        dish_name: d.name || d.dish_name,
        place_id: place?.place_id || place?.id || null,
      }).then((r) => {
        if (r?.play_id) setLastPlayId(r.play_id);
      }).catch(() => {});
    }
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
      return `Măm chọn món ${d.name || d.dish_name} — hợp khẩu vị và đã lọc theo dị ứng khai báo (nhớ hỏi lại quán nếu dị ứng nặng)!`;
    }
    return 'Chưa tìm thấy món phù hợp bộ lọc hiện tại — thử nới bộ lọc hoặc hỏi Măm AI.';
  };

  const resetBlindBoxes = () => {
    playSound('tap');
    setShakingBoxIdx(null);
    setOpenedBoxIdx(null);
    setBoxDishes([null, null, null, null]);
  };

  const pickBlindBox = async (boxIdx: number) => {
    if (spinning || shakingBoxIdx !== null) return;
    if (openedBoxIdx !== null) {
      resetBlindBoxes();
      return;
    }
    setSpinning(true);
    setShakingBoxIdx(boxIdx);
    playSound('shake');
    const shakeTimer = window.setTimeout(() => playSound('shake'), 240);
    try {
      const qs = spinFilter === 'budget' ? '?budget_max=40000' : '';
      const [res] = await Promise.all([
        apiGet<SpinRes>(`/suggestions/blind-box${qs}`),
        new Promise((r) => window.setTimeout(r, 620)),
      ]);
      window.clearTimeout(shakeTimer);
      let d = res.picked_dish || res.dish || res.item || null;
      let place = res.nearest_place ?? null;
      if (d && spinFilter !== 'all' && spinFilter !== 'budget' && !matchesFilter(d)) {
        const pool = safeFilteredPool(noRepeat);
        if (pool.length) {
          d = pool[Math.floor(Math.random() * pool.length)];
          place = null;
        }
      }
      // Fill the 3 other boxes with other real safe dishes from the pool so user can peek what they missed!
      const chosenId = d ? d.id || d.dish_id : null;
      const others = safeFilteredPool(false)
        .filter((x) => (x.id || x.dish_id) !== chosenId)
        .sort(() => Math.random() - 0.5);
      const nextBoxes: Array<Dish | null> = [null, null, null, null];
      let oIdx = 0;
      for (let i = 0; i < 4; i++) {
        nextBoxes[i] = i === boxIdx ? d : others[oIdx++] || null;
      }
      setBoxDishes(nextBoxes);
      setOpenedBoxIdx(boxIdx);
      setShakingBoxIdx(null);
      playSound('boxPop');
      window.setTimeout(() => playSound('reveal'), 180);
      if (d) recordPick(d, place, 'blindbox');
      setFortuneLine(pickFortuneText(res, d));
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 180);
      }
    } catch (e) {
      window.clearTimeout(shakeTimer);
      setShakingBoxIdx(null);
      toast((e as Error).message || 'Không thể mở Hộp Mù lúc này', 'danger');
    } finally {
      setSpinning(false);
    }
  };

  const openFortune = async () => {
    if (spinning || fortuneShaking) return;
    setSpinning(true);
    setFortuneShaking(true);
    setDrawnStickIdx(null);
    playSound('shake');
    const t1 = window.setTimeout(() => playSound('shake'), 320);
    const t2 = window.setTimeout(() => playSound('shake'), 650);
    try {
      const qs = spinFilter === 'budget' ? '?budget_max=40000' : '';
      const [res] = await Promise.all([
        apiGet<SpinRes>(`/suggestions/fortune${qs}`),
        new Promise((r) => window.setTimeout(r, 1080)),
      ]);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      let d = res.picked_dish || res.dish || res.item || null;
      let place = res.nearest_place ?? null;
      if (d && spinFilter !== 'all' && spinFilter !== 'budget' && !matchesFilter(d)) {
        const pool = safeFilteredPool(noRepeat);
        if (pool.length) {
          d = pool[Math.floor(Math.random() * pool.length)];
          place = null;
        }
      }
      const luckyIdx = Math.floor(Math.random() * activeFortuneSticks.length);
      const stick = activeFortuneSticks[luckyIdx];
      setFortuneShaking(false);
      setDrawnStickIdx(luckyIdx);
      setFortuneRank(stick.rank || 'ĐẠI CÁT');
      playSound('reveal');
      if (d) recordPick(d, place, 'fortune');
      setFortuneLine(stick.quote ? `${stick.quote} — Măm gợi ý: ${d?.name || d?.dish_name || 'Món ngon hôm nay'}.` : pickFortuneText(res, d));
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 240);
      }
    } catch (e) {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setFortuneShaking(false);
      toast((e as Error).message || 'Không thể gieo quẻ lúc này', 'danger');
    } finally {
      setSpinning(false);
    }
  };

  useEffect(() => {
    Promise.all([
      apiGet<{ items?: Dish[]; dishes?: Dish[] }>('/dishes?limit=80').catch(() => ({ items: [] as Dish[], dishes: [] as Dish[] })),
      apiGet<SpinRes>('/suggestions/spin').catch(() => ({} as SpinRes)),
      apiGet<any>('/minigames/config').catch(() => null),
    ]).then(([dishRes, spinRes, mgRes]) => {
      if (mgRes) {
        setMgConfig(mgRes);
        if (typeof mgRes.remaining_daily_rewards === 'number') setRemainingRewards(mgRes.remaining_daily_rewards);
        if (mgRes.modes) {
          const order: Array<'wheel' | 'duel' | 'blindbox' | 'fortune'> = ['wheel', 'duel', 'blindbox', 'fortune'];
          if (mgRes.modes.wheel?.enabled === false) {
            const firstOn = order.find((k) => mgRes.modes[k]?.enabled !== false);
            if (firstOn) setMode(firstOn);
          }
        }
        if (mgRes.campaign?.active && ['bac', 'trung', 'nam'].includes(mgRes.campaign.region)) {
          setSpinFilter(mgRes.campaign.region);
        }
      }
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
      playSound('reveal');
      setDuelWinner(chosen);
      recordPick(chosen, null, 'duel');
      toast(`Chốt món quán quân: ${chosen.name || chosen.dish_name}!`, 'herb');
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 120);
      }
      return;
    }
    playSound('tap');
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
      // Play decelerating wheel tick sounds
      [80, 190, 320, 470, 650, 860, 1100, 1380].forEach((ms) => {
        window.setTimeout(() => playSound('wheelTick'), ms);
      });
      if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
      spinTimerRef.current = window.setTimeout(() => {
        recordPick(finalDish, finalPlace, 'wheel');
        playSound('reveal');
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
      const commitRes = await apiPost<any>('/minigames/commit', {
        mode,
        play_id: lastPlayId,
        dish_id: id,
        dish_name: picked.name || picked.dish_name,
        place_id: pid || null,
      }).catch(() => null);
      if (commitRes && typeof commitRes.remaining_daily_rewards === 'number') {
        setRemainingRewards(commitRes.remaining_daily_rewards);
      }
      if (commitRes?.message) {
        toast(commitRes.message, 'herb');
      } else {
        toast(`Đã ghi nhận "${picked.name || picked.dish_name}" vào lịch sử ăn uống!`, 'herb');
      }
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
            VÒNG QUAY & HỘP MÙ KHẨU VỊ · LÁ GUARD LỌC DỊ ỨNG
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] tracking-[-0.6px] text-[var(--tov-text-primary)] mt-1">
            Phân vân quá? Để Măm chọn giúp bạn
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1.5">
            Chỉ chọn từ món chính an toàn quanh bạn, không bao giờ gợi ý đồ uống hay món chứa chất dị ứng.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 sm:gap-2 w-full sm:w-auto">
          {modeEnabled('wheel') && (
            <button
              type="button"
              onClick={() => setMode('wheel')}
              className={`px-2.5 sm:px-4 py-2 rounded-full text-[12px] sm:text-[13px] border cursor-pointer text-center truncate ${mode === 'wheel' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
            >
              🎡 {mgConfig?.modes?.wheel?.label || 'Vòng quay'}
            </button>
          )}
          {modeEnabled('duel') && (
            <button
              type="button"
              onClick={() => { setMode('duel'); startDuel(); }}
              className={`px-2.5 sm:px-4 py-2 rounded-full text-[12px] sm:text-[13px] border cursor-pointer text-center truncate ${mode === 'duel' ? 'bg-[var(--tov-brand-primary)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
            >
              ⚡ {mgConfig?.modes?.duel?.label || 'Đấu cặp 3 giây'}
            </button>
          )}
          {modeEnabled('blindbox') && (
            <button
              type="button"
              onClick={() => { setMode('blindbox'); resetBlindBoxes(); }}
              className={`px-2.5 sm:px-4 py-2 rounded-full text-[12px] sm:text-[13px] border cursor-pointer text-center truncate ${mode === 'blindbox' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
            >
              🎁 {mgConfig?.modes?.blindbox?.label || 'Hộp mù'}
            </button>
          )}
          {modeEnabled('fortune') && (
            <button
              type="button"
              onClick={() => { setMode('fortune'); setDrawnStickIdx(null); }}
              className={`px-2.5 sm:px-4 py-2 rounded-full text-[12px] sm:text-[13px] border cursor-pointer text-center truncate ${mode === 'fortune' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
            >
              🎋 {mgConfig?.modes?.fortune?.label || 'Quẻ bói'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode('match')}
            className={`px-2.5 sm:px-4 py-2 rounded-full text-[12px] sm:text-[13px] border cursor-pointer text-center truncate ${mode === 'match' ? 'bg-[var(--tov-brand-primary)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
          >
            💘 Hợp gu
          </button>
          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? 'Đang bật âm thanh hiệu ứng' : 'Đang tắt âm thanh'}
            className={`col-span-2 sm:col-span-1 px-3 py-2 rounded-full text-[12px] border cursor-pointer text-center font-semibold ${
              soundEnabled
                ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/30'
                : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-muted)] border-[var(--tov-border-hairline)]'
            }`}
          >
            {soundEnabled ? '🔊 Âm thanh' : '🔇 Tắt tiếng'}
          </button>
        </div>
      </div>

      {/* Active Seasonal Mini-game Campaign Banner + Daily Reward Status */}
      {(mgConfig?.campaign?.active && mgConfig?.campaign?.title) || remainingRewards !== null ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 rounded-[16px] bg-[var(--tov-brand-soft)] border border-[var(--tov-brand-primary)]/20">
          <div className="text-[13px] text-[var(--tov-text-primary)]">
            {mgConfig?.campaign?.active && mgConfig?.campaign?.title ? (
              <span>
                <strong className="text-[var(--tov-brand-primary)]">✨ {mgConfig.campaign.title}</strong>
                {mgConfig.campaign.subtitle ? ` — ${mgConfig.campaign.subtitle}` : ''}
              </span>
            ) : (
              <span>🎲 Chốt món sau khi quay để nhận <strong>+{mgConfig?.modes?.[mode]?.reward_points ?? 8} điểm</strong> cộng đồng!</span>
            )}
          </div>
          {remainingRewards !== null && (
            <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] text-[11.5px] font-bold text-[var(--tov-herb)]">
              Còn {remainingRewards} lượt thưởng hôm nay
            </span>
          )}
        </div>
      ) : null}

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

      {/* Desktop 2-Col (Left Interactive Wheel + Right Picked Dish Showcase) OR Full-Width Taste Match */}
      {mode === 'match' ? (
        <div className="mt-5 max-w-[820px] mx-auto">
          <TasteMatchPanel initialMatchCode={initialMatchCode} onNavigate={onNavigate} />
        </div>
      ) : (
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
                          {cand.description || 'Món Việt chuẩn vị, đã lọc theo dị ứng khai báo Lá Guard.'}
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
        ) : mode === 'blindbox' ? (
          <div className="p-5 sm:p-7 rounded-[28px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
                  🎁 HỘP MÙ KHẨU VỊ · LÁ GUARD LỌC DỊ ỨNG
                </div>
                <h2 className="font-editorial font-semibold text-[22px] sm:text-[26px] text-[var(--tov-text-primary)] mt-0.5">
                  {openedBoxIdx !== null ? 'Chúc mừng! Bạn đã khui hộp bí ẩn' : 'Chọn 1 trong 4 hộp mù dưới đây để mở món'}
                </h2>
              </div>
              {openedBoxIdx !== null && (
                <button
                  type="button"
                  onClick={resetBlindBoxes}
                  className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer hover:opacity-90"
                >
                  🔄 Đổi bộ 4 hộp mới
                </button>
              )}
            </div>

            {/* 4 Interactive Mystery Blind Boxes */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              {activeBlindBoxes.map((box: any, idx: number) => {
                const isShaking = shakingBoxIdx === idx;
                const isChosen = openedBoxIdx === idx;
                const isRevealed = openedBoxIdx !== null;
                const boxDish = boxDishes[idx];
                const bid = boxDish?.id || boxDish?.dish_id || '';
                return (
                  <button
                    key={box.id}
                    type="button"
                    disabled={spinning}
                    onClick={() => (isRevealed ? (isChosen && bid ? onNavigate('dish', { dishId: bid }) : resetBlindBoxes()) : pickBlindBox(idx))}
                    className={`relative rounded-[22px] text-left transition-all cursor-pointer overflow-hidden border-2 ${
                      isShaking ? 'tov-box-wobble border-[var(--tov-brand-primary)] shadow-xl' : ''
                    } ${
                      isChosen
                        ? 'border-[var(--tov-brand-primary)] ring-4 ring-[var(--tov-brand-primary)]/20 bg-[var(--tov-bg-canvas)] shadow-lg scale-[1.01]'
                        : isRevealed
                          ? 'border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)] opacity-75 hover:opacity-95'
                          : 'border-transparent hover:scale-[1.03] active:scale-[0.98] shadow-md'
                    }`}
                  >
                    {!isRevealed ? (
                      <div className={`p-4 sm:p-5 bg-gradient-to-br ${box.bg} text-white min-h-[168px] sm:min-h-[188px] flex flex-col justify-between relative`}>
                        {/* Decorative gift box ribbon cross */}
                        <div
                          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-5 opacity-25"
                          style={{ background: box.ribbon }}
                        />
                        <div
                          className="pointer-events-none absolute inset-x-0 top-[46%] h-4 opacity-25"
                          style={{ background: box.ribbon }}
                        />
                        <div className="relative z-10 flex items-center justify-between">
                          <span className="px-2.5 py-0.5 rounded-full bg-white/18 backdrop-blur-xs text-[10.5px] font-bold uppercase tracking-[0.08em]">
                            #{idx + 1} · {box.tag}
                          </span>
                          <span className="text-[22px]">{box.emoji}</span>
                        </div>
                        <div className="relative z-10 my-auto text-center py-2">
                          <div className="text-[36px] sm:text-[42px] drop-shadow">{isShaking ? '✨🎁✨' : '🎁'}</div>
                          <div className="font-editorial font-semibold text-[17px] sm:text-[19px] mt-1">{box.name}</div>
                        </div>
                        <div className="relative z-10 text-center text-[11.5px] font-semibold text-white/90">
                          {isShaking ? 'Đang khui hộp...' : 'Chạm để mở hộp →'}
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 sm:p-3.5 space-y-2 min-h-[168px] sm:min-h-[188px] flex flex-col">
                        <div className="relative h-[92px] sm:h-[108px] rounded-[14px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                          {boxDish && (
                            <img
                              src={getDishImage(boxDish.img_key, bid, boxDish.name)}
                              alt={boxDish.name}
                              className="w-full h-full object-cover"
                            />
                          )}
                          <span
                            className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isChosen ? 'bg-[var(--tov-brand-primary)] text-white' : 'bg-[#0F0F12]/70 text-white'
                            }`}
                          >
                            {isChosen ? '🎉 Bạn chọn hộp này' : `Hộp #${idx + 1} (bỏ lỡ)`}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-editorial font-semibold text-[15px] sm:text-[16px] leading-snug text-[var(--tov-text-primary)] line-clamp-2">
                            {boxDish?.name || boxDish?.dish_name || 'Món Việt bí ẩn'}
                          </div>
                          {boxDish && (
                            <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-0.5">
                              {REGION_LABEL[boxDish.region || ''] || 'Ẩm thực Việt'}
                              {(boxDish.ref_price || boxDish.price_vnd) ? ` · ${formatVnd(boxDish.ref_price || boxDish.price_vnd)}` : ''}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {openedBoxIdx !== null && (
              <div className="p-3.5 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] font-medium flex flex-wrap items-center justify-between gap-2.5">
                <span>✨ “{fortuneLine}”</span>
                {boxDishes[openedBoxIdx] && (
                  <button
                    type="button"
                    onClick={async () => {
                      const bd = boxDishes[openedBoxIdx]!;
                      const box = activeBlindBoxes[openedBoxIdx];
                      const res = await exportOrShareStoryCard({
                        eyebrow: 'HỘP MÙ KHẨU VỊ HÔM NAY',
                        badgeText: `${box?.emoji || '🎁'} ${box?.name || 'Hộp mù bí ẩn'}`,
                        emoji: box?.emoji || '🎁',
                        headline: bd.name || bd.dish_name || 'Món ngon bất ngờ',
                        subline: `${REGION_LABEL[bd.region || ''] || 'Ẩm thực Việt'}${(bd.ref_price || bd.price_vnd) ? ` · ${formatVnd(bd.ref_price || bd.price_vnd)}` : ''}`,
                        quote: fortuneLine,
                        ctaLine: 'Mở Hộp Mù xem hôm nay bạn trúng món gì!',
                        filename: `hop-mu-${bd.id || 'mon'}.png`,
                      });
                      toast(res === 'shared' ? 'Đã mở chia sẻ ảnh Story!' : 'Đã tải ảnh Story 9:16 Hộp Mù!', 'herb');
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-bold cursor-pointer shrink-0"
                  >
                    📸 Xuất ảnh Story 9:16
                  </button>
                )}
              </div>
            )}
          </div>
        ) : mode === 'fortune' ? (
          <div className="p-6 sm:p-8 rounded-[28px] bg-gradient-to-b from-[#251A14] via-[#1C1410] to-[#140E0B] text-[#FFFFFF] text-center space-y-5 relative overflow-hidden border border-[#D98A3C]/30">
            <div className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#F59E0B]">
              🎋 ỐNG XĂM ẨM THỰC VIỆT · LÁ GUARD LỌC DỊ ỨNG
            </div>

            {/* Interactive Bamboo Fortune Cylinder with 7 Shaking Wooden Sticks */}
            <div className="pt-8 pb-2 flex flex-col items-center justify-center">
              <button
                type="button"
                disabled={spinning}
                onClick={openFortune}
                aria-label="Lắc ống xăm tre gieo quẻ ẩm thực"
                className={`relative w-[196px] h-[220px] flex flex-col items-center justify-end cursor-pointer select-none focus:outline-none ${
                  fortuneShaking ? 'tov-tube-shake' : 'hover:scale-[1.03] transition-transform'
                }`}
              >
                {/* 7 Protruding Wooden Fortune Sticks */}
                <div className="absolute bottom-[98px] inset-x-0 flex items-end justify-center h-[120px] pointer-events-none">
                  {activeFortuneSticks.slice(0, 7).map((st: any, idx: number) => {
                    const isDrawn = drawnStickIdx === idx && !fortuneShaking;
                    return (
                      <div
                        key={st.id}
                        style={{ ['--stick-rot' as string]: st.rot, transform: `rotate(${st.rot})` }}
                        className={`relative w-[17px] h-[112px] -mx-[1.5px] rounded-t-[6px] border border-[#92400E]/60 flex flex-col items-center pt-1.5 shadow-md transition-all ${
                          isDrawn
                            ? 'tov-stick-pop z-30 bg-gradient-to-b from-[#FDE68A] via-[#F59E0B] to-[#B45309] ring-2 ring-[#FEF08A] shadow-[0_0_24px_rgba(251,191,36,0.75)]'
                            : fortuneShaking
                              ? 'tov-stick-jiggle z-10 bg-gradient-to-b from-[#FDE68A] to-[#D97706]'
                              : 'z-10 bg-gradient-to-b from-[#FDE68A] to-[#B45309]/90'
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] mb-1 shrink-0" />
                        <span className="text-[8.5px] font-black text-[#451A03] leading-none tracking-tighter">
                          {st.num}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Bamboo Cylinder Body */}
                <div className="relative z-20 w-[136px] h-[126px] rounded-b-[26px] rounded-t-[14px] bg-gradient-to-r from-[#78350F] via-[#B45309] to-[#78350F] border-2 border-[#F59E0B]/50 shadow-[0_18px_36px_rgba(0,0,0,0.45)] flex flex-col items-center justify-center">
                  {/* Top bamboo rim */}
                  <div className="absolute -top-2 inset-x-[-4px] h-4 rounded-full bg-gradient-to-r from-[#451A03] via-[#92400E] to-[#451A03] border border-[#F59E0B]/60" />
                  {/* Bamboo joint rings */}
                  <div className="w-full h-[2px] bg-[#451A03]/55 absolute top-8" />
                  <div className="w-full h-[2px] bg-[#451A03]/55 absolute bottom-8" />
                  {/* Crimson Fortune Medallion */}
                  <div className="w-[62px] h-[62px] rounded-full bg-[#B91C1C] border-2 border-[#FDE68A] shadow-inner flex flex-col items-center justify-center">
                    <span className="font-editorial font-bold text-[15px] text-[#FEF3C7] leading-none">XĂM</span>
                    <span className="text-[9px] font-bold tracking-[0.12em] text-[#FDE68A] mt-0.5">ẨM THỰC</span>
                  </div>
                </div>
              </button>
            </div>

            {/* Drawn Fortune Plaque or Prompt */}
            {drawnStickIdx !== null && !fortuneShaking ? (
              <div className="max-w-[440px] mx-auto p-4 rounded-[20px] bg-white/10 border border-[#F59E0B]/40 backdrop-blur-xs space-y-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F59E0B]/20 text-[#FDE68A] text-[11px] font-bold tracking-[0.1em]">
                  <span>🌟 QUẺ SỐ {(activeFortuneSticks[drawnStickIdx] || activeFortuneSticks[0])?.num}</span>
                  <span>·</span>
                  <span>{fortuneRank}</span>
                </div>
                <div className="font-editorial font-semibold text-[21px] sm:text-[24px] leading-snug text-white">
                  “{fortuneLine}”
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const st = activeFortuneSticks[drawnStickIdx] || activeFortuneSticks[0];
                      const res = await exportOrShareStoryCard({
                        eyebrow: 'QUẺ BÓI ẨM THỰC VIỆT',
                        badgeText: `QUẺ SỐ ${st?.num || '01'} · ${fortuneRank}`,
                        emoji: '🎋',
                        headline: picked?.name || picked?.dish_name || 'Món ngon hợp duyên hôm nay',
                        subline: picked ? `${REGION_LABEL[picked.region || ''] || 'Ẩm thực Việt'}${(picked.ref_price || picked.price_vnd) ? ` · ${formatVnd(picked.ref_price || picked.price_vnd)}` : ''}` : undefined,
                        quote: fortuneLine,
                        ctaLine: 'Rút quẻ ẩm thực hôm nay cùng Măm AI!',
                        filename: `que-am-thuc-${st?.num || '01'}.png`,
                      });
                      toast(res === 'shared' ? 'Đã mở chia sẻ ảnh Story!' : 'Đã tải ảnh Story 9:16 Quẻ Ẩm Thực!', 'herb');
                    }}
                    className="px-4 py-2 rounded-full bg-[#FAF5EE] text-[#18120F] text-[12.5px] font-bold cursor-pointer hover:bg-white"
                  >
                    📸 Tải ảnh Story 9:16 khoe Quẻ
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[14px] text-white/80 max-w-[380px] mx-auto leading-relaxed">
                {fortuneShaking
                  ? 'Lách cách... Lách cách... Đang rung ống xăm tre tìm quẻ món ngon hợp duyên nhất!'
                  : 'Chạm vào ống xăm tre hoặc bấm nút bên dưới để lắc các thẻ quẻ rung lắc và rút 1 món ăn thật đã lọc theo dị ứng khai báo!'}
              </p>
            )}

            <button
              type="button"
              disabled={spinning}
              onClick={openFortune}
              className="w-full sm:w-auto px-8 py-3.5 rounded-full bg-gradient-to-r from-[#E8452C] to-[#D97706] hover:opacity-95 text-white text-[14px] font-bold shadow-lg cursor-pointer disabled:opacity-60"
            >
              {fortuneShaking
                ? '🎋 Đang lắc ống xăm...'
                : drawnStickIdx !== null
                  ? '🎋 Lắc lại gieo quẻ mới'
                  : '🎋 Lắc ống xăm gieo quẻ'}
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
      )}
    </div>
  );
}
