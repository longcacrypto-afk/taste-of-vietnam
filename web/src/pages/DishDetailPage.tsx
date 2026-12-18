import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPost, apiPut, Dish, formatDistance, formatVnd, Place, REGION_LABEL, trackEvent } from '../lib/api';
import { dishImageUrl, handleFoodImgError } from '../lib/imageMap';
import { shareOrCopy } from '../lib/share';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';
import { MobileSheet } from '../components/MobileSheet';
import { BaseSubRecipeRef, buildCleanStepTitle, formatIngredientQty, groupIngredients, hasDistinctStepTitle, matchAllBaseSubRecipes, matchBaseSubRecipe, pickCoreSummaryIngredients } from '../lib/recipeFormat';

let cachedBaseSubRecipes: BaseSubRecipeRef[] | null = null;

interface DishRatingItem {
  id: string;
  author_name: string;
  rating: number;
  tags?: string[];
  comment?: string;
  photo_url?: string | null;
  helpful_count?: number;
  helpful_by_me?: boolean;
  is_mine?: boolean;
  source?: 'dish_rating' | 'place_review';
  place_name?: string | null;
  verified_gps?: boolean;
  is_demo?: boolean;
  created_at?: string;
  updated_at?: string;
}

interface CooksnapItem {
  id: string;
  photo_url: string;
  author_name: string;
  rating: number;
  comment?: string;
  helpful_count?: number;
  created_at?: string;
}

interface DishRatingSummary {
  total_ratings: number;
  avg_rating: number | null;
  breakdown: Record<string, number>;
  top_tags: Array<{ tag: string; count: number }>;
  cooksnaps_count?: number;
  cooksnaps?: CooksnapItem[];
  my_rating: DishRatingItem | null;
  items: DishRatingItem[];
}

export function DishDetailPage({
  dishId,
  onNavigate,
  onBack,
}: {
  dishId: string;
  onNavigate: (r: RouteId, extra?: { dishId?: string; placeId?: string; tab?: string }) => void;
  onBack?: () => void;
}) {
  const { toast, confirm } = useAppUi();
  const [dish, setDish] = useState<Dish | null>(null);
  const [servings, setServings] = useState(2);
  const [saved, setSaved] = useState(false);
  const [loggedMeal, setLoggedMeal] = useState(false);
  const [dishRating, setDishRating] = useState<number>(5);
  const [dishFeedbackTags, setDishFeedbackTags] = useState<string[]>(['Chuẩn vị']);
  const [dishComment, setDishComment] = useState('');
  const [dishPhotoUrl, setDishPhotoUrl] = useState<string | null>(null);
  const [cooksnapUploading, setCooksnapUploading] = useState(false);
  const [suggestEditOpen, setSuggestEditOpen] = useState(false);
  const [suggestEditNote, setSuggestEditNote] = useState('');
  const [suggestEditAllergens, setSuggestEditAllergens] = useState<string[]>([]);
  const [suggestEditType, setSuggestEditType] = useState<'recipe_improve' | 'wrong_image' | 'price_update' | 'allergy_note'>('recipe_improve');
  const [suggestEditBusy, setSuggestEditBusy] = useState(false);
  const [dishRated, setDishRated] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingSummary, setRatingSummary] = useState<DishRatingSummary>({
    total_ratings: 0,
    avg_rating: null,
    breakdown: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 },
    top_tags: [],
    cooksnaps_count: 0,
    cooksnaps: [],
    my_rating: null,
    items: [],
  });
  const ratingsSectionRef = useRef<HTMLDivElement | null>(null);

  const applyRatingSummary = useCallback((res: Partial<DishRatingSummary>) => {
    setRatingSummary({
      total_ratings: Number(res.total_ratings) || 0,
      avg_rating: typeof res.avg_rating === 'number' ? res.avg_rating : null,
      breakdown: res.breakdown || { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 },
      top_tags: Array.isArray(res.top_tags) ? res.top_tags : [],
      cooksnaps_count: Number(res.cooksnaps_count) || 0,
      cooksnaps: Array.isArray(res.cooksnaps) ? res.cooksnaps : [],
      my_rating: res.my_rating || null,
      items: Array.isArray(res.items) ? res.items : [],
    });
    if (res.my_rating) {
      setDishRating(res.my_rating.rating || 5);
      setDishFeedbackTags(res.my_rating.tags?.length ? res.my_rating.tags : []);
      setDishComment(res.my_rating.comment || '');
      setDishPhotoUrl(res.my_rating.photo_url || null);
      setDishRated(true);
    } else {
      setDishRated(false);
    }
  }, []);

  async function handleCooksnapFile(file: File) {
    setCooksnapUploading(true);
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được ảnh'));
        reader.readAsDataURL(file);
      });
      const uploaded = await apiPost<{ url: string }>('/community/media', { data_url: dataUrl, filename: file.name });
      setDishPhotoUrl(uploaded.url);
      toast('Đã tải ảnh thành phẩm Cooksnap!', 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không tải được ảnh (chỉ hỗ trợ JPG/PNG/WebP ≤ 1.5MB)', 'danger');
    } finally {
      setCooksnapUploading(false);
    }
  }

  async function toggleDishRatingHelpful(ratingId: string) {
    const id = dish?.id || dishId;
    try {
      const res = await apiPost<{ id: string; helpful_count: number; helpful_by_me: boolean }>(
        `/dishes/${encodeURIComponent(id)}/ratings/${encodeURIComponent(ratingId)}/helpful`,
        {}
      );
      setRatingSummary((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.id === ratingId ? { ...it, helpful_count: res.helpful_count, helpful_by_me: res.helpful_by_me } : it
        ),
      }));
    } catch (err) {
      toast((err as Error).message || 'Không ghi nhận được lượt hữu ích', 'danger');
    }
  }

  async function submitSuggestDishEdit() {
    if (suggestEditBusy) return;
    if (suggestEditNote.trim().length < 4 && suggestEditAllergens.length === 0 && suggestEditType !== 'wrong_image') {
      toast('Hãy nhập góp ý hoặc chọn cảnh báo dị ứng / báo ảnh sai', 'danger');
      return;
    }
    setSuggestEditBusy(true);
    const id = dish?.id || dishId;
    try {
      const res = await apiPost<{ message?: string }>(`/dishes/${encodeURIComponent(id)}/suggest-edit`, {
        note: suggestEditNote.trim() || (suggestEditType === 'wrong_image' ? 'Báo ảnh minh họa món chưa đúng với tên món' : ''),
        feedback_type: suggestEditType,
        wrong_image: suggestEditType === 'wrong_image',
        extra_allergens: suggestEditAllergens,
      });
      setSuggestEditNote('');
      setSuggestEditAllergens([]);
      setSuggestEditType('recipe_improve');
      setSuggestEditOpen(false);
      toast(res.message || 'Đã gửi góp ý món ăn tới Admin kiểm duyệt!', 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không gửi được góp ý lúc này', 'danger');
    } finally {
      setSuggestEditBusy(false);
    }
  }

  async function submitDishRating() {
    if (ratingBusy) return;
    setRatingBusy(true);
    const id = dish?.id || dishId;
    try {
      const res = await apiPost<DishRatingSummary>(`/dishes/${encodeURIComponent(id)}/ratings`, {
        rating: dishRating,
        tags: dishFeedbackTags,
        comment: dishComment.trim(),
        ...(dishPhotoUrl !== null ? { photo_url: dishPhotoUrl } : {}),
      });
      applyRatingSummary(res);
      setDishRated(true);
      // Also inform personalization signal asynchronously
      const action = dishRating >= 4 ? 'liked' : 'skipped';
      apiPost('/suggestions/feedback', {
        dish_id: id,
        action,
        ...(action === 'skipped' ? { skip_reason: dishFeedbackTags.join(', ') || `Đánh giá ${dishRating} sao` } : {}),
      }).catch(() => {});
      toast(`Đã lưu đánh giá ${dishRating} ★ cho ${dish?.name || 'món ăn này'}!`, 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không thể gửi đánh giá lúc này', 'danger');
    } finally {
      setRatingBusy(false);
    }
  }

  async function deleteMyDishRating() {
    if (ratingBusy) return;
    const ok = await confirm({
      title: 'Xóa đánh giá món này?',
      message: 'Đánh giá và ảnh Cooksnap (nếu có) của bạn cho món này sẽ bị gỡ bỏ.',
      confirmLabel: 'Xóa đánh giá',
    });
    if (!ok) return;
    setRatingBusy(true);
    const id = dish?.id || dishId;
    try {
      const res = await apiDelete<DishRatingSummary>(`/dishes/${encodeURIComponent(id)}/ratings/mine`);
      applyRatingSummary(res);
      setDishComment('');
      setDishFeedbackTags(['Chuẩn vị']);
      setDishRating(5);
      setDishRated(false);
      toast('Đã xóa đánh giá của bạn cho món này', 'espresso');
    } catch (e) {
      toast((e as Error).message || 'Không thể xóa đánh giá lúc này', 'danger');
    } finally {
      setRatingBusy(false);
    }
  }

  const [deductingFridge, setDeductingFridge] = useState(false);
  const [fridgeDeducted, setFridgeDeducted] = useState(false);

  async function deductDishFromFridge() {
    if (deductingFridge) return;
    setDeductingFridge(true);
    try {
      const id = dish?.id || dishId;
      const ingNames = ingredients.map((i) => i.name).filter(Boolean);
      const res = await apiPost<{ deducted_count?: number; removed_count?: number; items?: Array<{ name?: string }> }>('/fridge/deduct', {
        dish_id: id,
        ingredients: ingNames,
      });
      const count = Number(res.deducted_count ?? res.removed_count ?? res.items?.length ?? 0);
      setFridgeDeducted(true);
      toast(
        count > 0
          ? `Đã trừ ${count} nguyên liệu đã dùng khỏi Tủ lạnh AI!`
          : 'Không có nguyên liệu trùng khớp trong Tủ lạnh AI để trừ.',
        count > 0 ? 'herb' : 'espresso'
      );
    } catch (e) {
      toast((e as Error).message || 'Không trừ được đồ tủ lạnh lúc này', 'danger');
    } finally {
      setDeductingFridge(false);
    }
  }

  async function logEatenOrCooked() {
    setLoggedMeal(true);
    const id = dish?.id || dishId;
    try {
      // M2 /cooked already creates the 'eaten' eating_history entry + cook_log (avoid double-logging).
      await apiPost(`/dishes/${encodeURIComponent(id)}/cooked`, { servings });
      toast('Đã ghi nhận món đã nấu vào lịch sử ăn uống & chỉ số hôm nay!', 'herb');
    } catch {
      try {
        await apiPost('/suggestions/feedback', { dish_id: id, action: 'eaten' });
        toast('Đã ghi nhận món vào lịch sử ăn uống hôm nay!', 'herb');
      } catch (e) {
        setLoggedMeal(false);
        toast((e as Error).message || 'Không thể ghi nhận bữa ăn lúc này', 'danger');
      }
    }
  }
  const [cookingStep, setCookingStep] = useState<number | null>(null);
  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>({});
  const [checkedIngredients, setCheckedIngredients] = useState<Record<number, boolean>>({});
  const [activeIngGroup, setActiveIngGroup] = useState<string>('all');
  const [expandedIngGroups, setExpandedIngGroups] = useState<Record<string, boolean>>({});
  const [summaryStepsExpanded, setSummaryStepsExpanded] = useState(false);
  const [tipsOpen, setTipsOpen] = useState(false);
  const [baseSubRecipes, setBaseSubRecipes] = useState<BaseSubRecipeRef[]>(cachedBaseSubRecipes || []);
  const [subRecipeOpen, setSubRecipeOpen] = useState(false);
  const [subRecipeLoading, setSubRecipeLoading] = useState(false);
  const [subRecipeDish, setSubRecipeDish] = useState<Dish | null>(null);
  const [personalNote, setPersonalNote] = useState('');
  const [savedPersonalNote, setSavedPersonalNote] = useState('');
  const [noteUpdatedAt, setNoteUpdatedAt] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [stepTimers, setStepTimers] = useState<Record<number, { remainingSec: number; running: boolean }>>({});
  const [customMin, setCustomMin] = useState<string>('5');
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [askInput, setAskInput] = useState('');
  const [askReply, setAskReply] = useState<string | null>(null);
  const [askBusy, setAskBusy] = useState(false);

  const unlockAudio = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
      if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume().catch(() => {});
    } catch {
      // ignore
    }
  }, []);

  const playTimerBeep = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const ctx = audioCtxRef.current || (AudioCtx ? new AudioCtx() : null);
      if (!ctx) return;
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    } catch {
      // ignore audio restriction
    }
  }, []);
  const [similarDishes, setSimilarDishes] = useState<Dish[]>([]);
  const [pairingDishes, setPairingDishes] = useState<Array<Dish & { pairing_role?: string }>>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [dishMode, setDishMode] = useState<'cook' | 'dine'>('cook');
  const [dishPlaces, setDishPlaces] = useState<Place[]>([]);
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [weeklyDays, setWeeklyDays] = useState<Array<{ date: string; label?: string }>>([]);
  const [weeklyDate, setWeeklyDate] = useState('');
  const [weeklySlot, setWeeklySlot] = useState<'breakfast' | 'lunch' | 'dinner'>('lunch');
  const [weeklyBusy, setWeeklyBusy] = useState(false);
  const [addingGroceries, setAddingGroceries] = useState(false);
  const [recipeTimeline, setRecipeTimeline] = useState<
    Array<{ step?: number; start_min?: number; end_min?: number; type?: string; duration_min?: number }>
  >([]);
  const [scaledMarketCost, setScaledMarketCost] = useState<number | null>(null);
  const [recipeTiming, setRecipeTiming] = useState<{
    total_min?: number;
    active_min?: number;
    passive_min?: number;
    ready_at?: string | { time?: string; day_offset?: number } | null;
    start_by?: string | { time?: string; day_offset?: number } | null;
    saved_by_parallel_min?: number;
  } | null>(null);
  const [eatAtTime, setEatAtTime] = useState('');
  const [wakeLockOn, setWakeLockOn] = useState(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const toggleWakeLock = useCallback(async () => {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }) : null;
    if (wakeLockOn) {
      try {
        await wakeLockRef.current?.release();
      } catch {
        // ignore
      }
      wakeLockRef.current = null;
      setWakeLockOn(false);
      return;
    }
    if (!nav?.wakeLock?.request) {
      toast('Trình duyệt hiện tại chưa hỗ trợ khóa sáng màn hình (Wake Lock).', 'espresso');
      return;
    }
    try {
      wakeLockRef.current = await nav.wakeLock.request('screen');
      setWakeLockOn(true);
      toast('Đã bật giữ sáng màn hình khi đang nấu!', 'herb');
    } catch {
      toast('Không thể bật giữ sáng màn hình lúc này.', 'espresso');
    }
  }, [wakeLockOn, toast]);

  useEffect(() => {
    if (cookingStep === null && wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockOn(false);
    }
  }, [cookingStep]);

  useEffect(() => {
    return () => {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, []);

  // Voice narration + 30s lazy-reader summary state
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [voiceStepIdx, setVoiceStepIdx] = useState<number | null>(null);
  const [voiceRate, setVoiceRate] = useState<0.9 | 1 | 1.25>(1);
  const [autoVoiceCook, setAutoVoiceCook] = useState(false);
  const voiceRunIdRef = useRef(0);

  const stopVoice = useCallback(() => {
    voiceRunIdRef.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setVoicePlaying(false);
    setVoiceStatus(null);
    setVoiceStepIdx(null);
  }, []);

  useEffect(() => () => stopVoice(), [stopVoice]);

  useEffect(() => {
    stopVoice();
  }, [dishId, stopVoice]);

  const [weeklySlotsAvail, setWeeklySlotsAvail] = useState<Array<'breakfast' | 'lunch' | 'dinner'>>(['lunch', 'dinner']);

  async function openWeeklyScheduler() {
    if (weeklyOpen) {
      setWeeklyOpen(false);
      return;
    }
    setWeeklyOpen(true);
    if (weeklyDays.length > 0) return;
    try {
      const p = await apiGet<{ meals_per_day?: number; days?: Array<{ date: string; day?: string; date_label?: string; weekday?: string; slots?: Array<{ slot?: string }> }> }>('/meal-plans/weekly');
      const list = (p.days || []).map((d, i) => ({
        date: d.date,
        label: i === 0 ? `Hôm nay (${d.date_label || d.date.slice(5)})` : i === 1 ? `Ngày mai (${d.date_label || d.date.slice(5)})` : `${d.day || d.weekday || 'Ngày'} (${d.date_label || d.date.slice(5)})`,
      }));
      const slots: Array<'breakfast' | 'lunch' | 'dinner'> = p.meals_per_day === 3 || (p.days?.[0]?.slots || []).some((s) => s.slot === 'breakfast')
        ? ['breakfast', 'lunch', 'dinner']
        : ['lunch', 'dinner'];
      setWeeklySlotsAvail(slots);
      if (!slots.includes(weeklySlot)) setWeeklySlot(slots[0]);
      setWeeklyDays(list);
      if (list[0]?.date) setWeeklyDate(list[0].date);
    } catch {
      const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
      setWeeklyDays([{ date: today, label: `Hôm nay (${today.slice(5)})` }]);
      setWeeklyDate(today);
    }
  }

  async function addDishToWeeklyPlan() {
    if (!weeklyDate) return;
    setWeeklyBusy(true);
    try {
      const id = dish?.id || dishId;
      // Auto-enable 3 meals/day when user schedules a Breakfast dish on a 2-meal plan
      if (weeklySlot === 'breakfast' && !weeklySlotsAvail.includes('breakfast')) {
        await apiPost('/meal-plans/weekly', { meals_per_day: 3 });
        setWeeklySlotsAvail(['breakfast', 'lunch', 'dinner']);
      }
      await apiPut('/meal-plans/weekly', {
        days: [{ date: weeklyDate, meals: { [weeklySlot]: id } }],
      });
      const slotVi = weeklySlot === 'breakfast' ? 'Bữa sáng' : weeklySlot === 'lunch' ? 'Bữa trưa' : 'Bữa tối';
      toast(`Đã thêm "${dish?.name || 'món này'}" vào ${slotVi} ngày ${weeklyDate} & cập nhật giỏ đi chợ!`, 'herb');
      setWeeklyOpen(false);
    } catch (e) {
      toast((e as Error).message || 'Không thể thêm vào thực đơn tuần', 'danger');
    } finally {
      setWeeklyBusy(false);
    }
  }

  async function askMamCooking(q: string) {
    const clean = q.trim();
    if (!clean || askBusy) return;
    setAskBusy(true);
    setAskInput('');
    try {
      const res = await apiPost<{ answer?: string; reply?: string }>(
        `/dishes/${encodeURIComponent(dish?.id || dishId)}/recipe/ask`,
        { question: clean, servings, ...(cookingStep !== null ? { step: cookingStep + 1 } : {}) }
      );
      setAskReply(res.answer || res.reply || 'Bạn có thể điều chỉnh gia vị nhẹ tay và nếm lại trước khi tắt bếp.');
    } catch {
      setAskReply('Chế độ offline từ công thức: giữ lửa vừa, nêm nhạt cho trẻ nhỏ và giữ nguyên các quy tắc dị ứng Lá Guard.');
    } finally {
      setAskBusy(false);
    }
  }

  // Concurrent per-step timer ticker (supports multiple simmering/steaming steps at once)
  const hasRunningTimer = Object.values(stepTimers).some((t) => t.running);
  useEffect(() => {
    if (!hasRunningTimer) return;
    const t = window.setInterval(() => {
      const finished: number[] = [];
      setStepTimers((prev) => {
        const next: Record<number, { remainingSec: number; running: boolean }> = { ...prev };
        for (const [k, st] of Object.entries(prev)) {
          if (!st.running) continue;
          const idx = Number(k);
          const rem = Math.max(0, st.remainingSec - 1);
          if (rem === 0) {
            next[idx] = { remainingSec: 0, running: false };
            finished.push(idx);
          } else {
            next[idx] = { remainingSec: rem, running: true };
          }
        }
        return next;
      });
      if (finished.length > 0) {
        playTimerBeep();
        toast(`⏰ Hết giờ bước ${finished.map((i) => i + 1).join(', ')}! Kiểm tra bếp ngay nhé.`, 'herb');
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [hasRunningTimer, playTimerBeep, toast]);

  useEffect(() => {
    const id = dishId || 'DISH-101';
    // Reset dish-specific cooking & prep state whenever switching to another dish
    setCookingStep(null);
    setCompletedSteps({});
    setCheckedIngredients({});
    setActiveIngGroup('all');
    setExpandedIngGroups({});
    setSummaryStepsExpanded(false);
    setTipsOpen(false);
    setSubRecipeOpen(false);
    setSubRecipeDish(null);
    setPersonalNote('');
    setSavedPersonalNote('');
    setNoteUpdatedAt(null);
    setNoteOpen(false);
    setStepTimers({});
    setEatAtTime('');
    setAskReply(null);
    setLoggedMeal(false);
    trackEvent('dish_view', { dish_id: id, source: 'detail' });
    apiGet<{ items?: Place[]; places?: Place[] }>(
      `/places?dish_id=${encodeURIComponent(id)}&limit=8`
    )
      .then((r) => setDishPlaces(r.items || r.places || []))
      .catch(() => setDishPlaces([]));
    apiGet<{ collections?: Array<{ dish_ids?: string[] }> }>('/me/collections')
      .then((res) => {
        const allIds = new Set<string>();
        (res.collections || []).forEach((c) => (c.dish_ids || []).forEach((x) => allIds.add(x)));
        setSaved(allIds.has(id));
      })
      .catch(() => undefined);
    apiGet<DishRatingSummary>(`/dishes/${encodeURIComponent(id)}/ratings`)
      .then((res) => applyRatingSummary(res))
      .catch(() => undefined);
    apiGet<{ note?: string; updated_at?: string | null }>(`/dishes/${encodeURIComponent(id)}/note`)
      .then((res) => {
        const n = typeof res.note === 'string' ? res.note : '';
        setPersonalNote(n);
        setSavedPersonalNote(n);
        setNoteUpdatedAt(res.updated_at || null);
      })
      .catch(() => undefined);
    if (!cachedBaseSubRecipes) {
      apiGet<{ items?: Dish[]; dishes?: Dish[] }>('/dishes?q=nguyen%20lieu%20co%20ban&limit=50')
        .then((res) => {
          const all = res.items || res.dishes || [];
          const bases: BaseSubRecipeRef[] = all
            .filter((d) => {
              const idStr = String(d.id || d.dish_id || '');
              const meta = (d as Dish & { recipe_meta?: { group_type?: string } }).recipe_meta;
              const tags = Array.isArray(d.tags) ? d.tags : [];
              return idStr.startsWith('MCP-B') || meta?.group_type === 'ingredient_base' || tags.includes('Nguyên liệu cơ bản');
            })
            .map((d) => ({ id: String(d.id || d.dish_id || ''), name: String(d.name || d.dish_name || '') }))
            .filter((x) => x.id && x.name);
          if (bases.length > 0) cachedBaseSubRecipes = bases;
          setBaseSubRecipes(bases);
        })
        .catch(() => undefined);
    }
  }, [dishId, applyRatingSummary]);

  useEffect(() => {
    const id = dishId || 'DISH-101';
    const now = new Date();
    const startClock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setLoadError(null);
    apiGet<Dish & { scaled_market_cost_vnd?: number }>(`/dishes/${encodeURIComponent(id)}?servings=${servings}`)
      .then((res) => {
        setDish(res);
        setLoadError(null);
        if (res?.name) document.title = `${res.name} · Taste of Vietnam`;
        if (typeof res.scaled_market_cost_vnd === 'number' && res.scaled_market_cost_vnd > 0) {
          setScaledMarketCost(res.scaled_market_cost_vnd);
        }
      })
      .catch((err) => {
        setLoadError((err as Error).message || 'Không tải được chi tiết món ăn lúc này.');
      });
    const qs = eatAtTime
      ? `servings=${servings}&eat_at=${encodeURIComponent(eatAtTime)}`
      : `servings=${servings}&start=${encodeURIComponent(startClock)}`;
    apiGet<{
      steps?: Array<{ step?: number; start_min?: number; end_min?: number; type?: string; duration_min?: number }>;
      scaled_market_cost_vnd?: number | null;
      timing?: {
        total_min?: number;
        active_min?: number;
        passive_min?: number;
        ready_at?: string | { time?: string; day_offset?: number } | null;
        start_by?: string | { time?: string; day_offset?: number } | null;
        saved_by_parallel_min?: number;
      };
    }>(
      `/dishes/${encodeURIComponent(id)}/recipe?${qs}`
    )
      .then((rec) => {
        setRecipeTimeline(rec.steps || []);
        if (typeof rec.scaled_market_cost_vnd === 'number' && rec.scaled_market_cost_vnd > 0) {
          setScaledMarketCost(rec.scaled_market_cost_vnd);
        }
        setRecipeTiming(rec.timing || null);
      })
      .catch(() => {
        setRecipeTimeline([]);
        setRecipeTiming(null);
      });
    apiGet<{ items?: Dish[]; similar?: Dish[]; pairings?: Array<Dish & { pairing_role?: string }> }>(`/dishes/${encodeURIComponent(id)}/similar`)
      .then((r) => {
        setSimilarDishes((r.items || r.similar || []).slice(0, 4));
        setPairingDishes((r.pairings || []).slice(0, 3));
      })
      .catch(() => {
        setSimilarDishes([]);
        setPairingDishes([]);
      });
  }, [dishId, servings, eatAtTime, reloadTick]);

  async function toggleSave() {
    const id = dish?.id || dishId;
    const next = !saved;
    setSaved(next);
    if (next) trackEvent('save_dish', { dish_id: id });
    try {
      if (next) {
        await apiPost('/me/collections', { dish_id: id });
        toast('Đã lưu món vào Bộ sưu tập cá nhân', 'herb');
      } else {
        await apiDelete(`/me/collections/${encodeURIComponent(id)}`);
        toast('Đã bỏ lưu món khỏi Bộ sưu tập', 'espresso');
      }
    } catch (e) {
      setSaved(!next);
      toast((e as Error).message || 'Không cập nhật được bộ sưu tập', 'danger');
    }
  }

  const ingredients = useMemo(() => dish?.scaled_ingredients || [], [dish]);
  const steps = useMemo(() => dish?.steps || [], [dish]);
  const ingredientGroups = useMemo(() => groupIngredients(ingredients), [ingredients]);
  const coreSummaryIngs = useMemo(() => pickCoreSummaryIngredients(ingredients, 5), [ingredients]);
  const recipeTips = useMemo(() => {
    const meta = (dish as (Dish & { recipe_meta?: { tips?: string[] } }) | null)?.recipe_meta;
    return Array.isArray(meta?.tips) ? meta.tips.filter(Boolean) : [];
  }, [dish]);

  const relatedSubRecipes = useMemo(() => {
    const curId = dish?.id || dishId;
    const found = new Map<string, BaseSubRecipeRef>();
    const meta = (dish as (Dish & { recipe_meta?: { accompaniments?: string[] } }) | null)?.recipe_meta;
    const candidates = [
      ...ingredients.map((i) => i.name),
      ...(Array.isArray(meta?.accompaniments) ? meta.accompaniments : []),
      ...steps.map((s) => s.text || ''),
    ];
    for (const txt of candidates) {
      for (const m of matchAllBaseSubRecipes(txt, baseSubRecipes, curId)) {
        if (!found.has(m.id)) found.set(m.id, m);
      }
    }
    return [...found.values()].slice(0, 6);
  }, [dish, dishId, ingredients, steps, baseSubRecipes]);

  const openSubRecipe = useCallback(
    async (ref: BaseSubRecipeRef) => {
      setSubRecipeOpen(true);
      setSubRecipeLoading(true);
      setSubRecipeDish(null);
      try {
        const res = await apiGet<Dish>(`/dishes/${encodeURIComponent(ref.id)}?servings=2`);
        setSubRecipeDish(res);
      } catch (e) {
        toast((e as Error).message || `Không tải được công thức nền ${ref.name}`, 'danger');
        setSubRecipeOpen(false);
      } finally {
        setSubRecipeLoading(false);
      }
    },
    [toast]
  );

  const savePersonalNote = async (nextText: string) => {
    if (noteSaving) return;
    setNoteSaving(true);
    const id = dish?.id || dishId;
    try {
      const res = await apiPut<{ note?: string; updated_at?: string | null; deleted?: boolean }>(
        `/dishes/${encodeURIComponent(id)}/note`,
        { note: nextText }
      );
      const savedTxt = typeof res.note === 'string' ? res.note : '';
      setPersonalNote(savedTxt);
      setSavedPersonalNote(savedTxt);
      setNoteUpdatedAt(res.updated_at || null);
      toast(res.deleted ? 'Đã xóa ghi chú bếp riêng' : 'Đã lưu ghi chú bếp riêng cho món này!', 'herb');
      if (!savedTxt) setNoteOpen(false);
    } catch (e) {
      toast((e as Error).message || 'Vui lòng đăng nhập hoặc vào chế độ khách để lưu ghi chú', 'danger');
    } finally {
      setNoteSaving(false);
    }
  };
  const prep = dish?.recipe_time_min || dish?.prep_minutes || 0;
  const kcal = dish?.calories ? Math.round(dish.calories) : 0;

  const formatIngQty = formatIngredientQty;

  const shortenText = (raw: string, maxLen = 96) => {
    const clean = (raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    const firstSentence = clean.split(/(?<=[.!?;])\s+/)[0] || clean;
    if (firstSentence.length <= maxLen) return firstSentence;
    return firstSentence.slice(0, maxLen - 1).trimEnd() + '…';
  };

  const speakQueue = useCallback(
    (segments: Array<{ label: string; text: string; stepIdx?: number | null }>) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        toast('Trình duyệt này chưa hỗ trợ đọc giọng nói (Web Speech).', 'espresso');
        return;
      }
      if (!segments.length) return;
      stopVoice();
      const runId = ++voiceRunIdRef.current;
      setVoicePlaying(true);

      const voices = window.speechSynthesis.getVoices?.() || [];
      const viVoice = voices.find((v) => /^vi/i.test(v.lang)) || null;

      const playIdx = (idx: number) => {
        if (voiceRunIdRef.current !== runId) return;
        if (idx >= segments.length) {
          setVoicePlaying(false);
          setVoiceStatus(null);
          setVoiceStepIdx(null);
          return;
        }
        const seg = segments[idx];
        setVoiceStatus(seg.label);
        setVoiceStepIdx(seg.stepIdx ?? null);
        const u = new SpeechSynthesisUtterance(seg.text);
        u.lang = 'vi-VN';
        if (viVoice) u.voice = viVoice;
        u.rate = voiceRate;
        u.onend = () => playIdx(idx + 1);
        u.onerror = () => {
          if (voiceRunIdRef.current === runId) {
            setVoicePlaying(false);
            setVoiceStatus(null);
            setVoiceStepIdx(null);
          }
        };
        try {
          window.speechSynthesis.speak(u);
        } catch {
          setVoicePlaying(false);
          setVoiceStatus(null);
          setVoiceStepIdx(null);
        }
      };

      playIdx(0);
    },
    [stopVoice, toast, voiceRate]
  );

  const speakFullSummary = () => {
    if (voicePlaying) {
      stopVoice();
      return;
    }
    const dishName = dish?.name || 'món ăn này';
    const ingNames = coreSummaryIngs.core.join(', ');
    const prepClause = prep > 0 ? `, nấu khoảng ${prep} phút` : '';
    const extraClause = coreSummaryIngs.extraCount > 0 ? ` cùng ${coreSummaryIngs.extraCount} gia vị và nguyên liệu phụ` : '';
    const segments: Array<{ label: string; text: string; stepIdx?: number | null }> = [
      {
        label: 'Đang đọc tóm tắt nguyên liệu...',
        text: `Tóm tắt nhanh món ${dishName}${prepClause}. Nguyên liệu chính gồm: ${ingNames}${extraClause}.`,
        stepIdx: -1,
      },
      ...steps.map((st, idx) => {
        const cleanTitle = buildCleanStepTitle(st, idx, 52);
        const minText = st.duration_min && st.duration_min > 0 ? `, khoảng ${st.duration_min} phút` : '';
        return {
          label: `Tóm tắt Bước ${idx + 1}/${steps.length}...`,
          text: `Bước ${idx + 1}: ${cleanTitle}${minText}.`,
          stepIdx: idx,
        };
      }),
      {
        label: 'Hoàn tất tóm tắt',
        text: `Tổng ${steps.length} bước${prep > 0 ? ` trong khoảng ${prep} phút` : ''} là xong!`,
        stepIdx: null,
      },
    ];
    speakQueue(segments);
  };

  const speakDetailedGuide = () => {
    if (voicePlaying) {
      stopVoice();
      return;
    }
    const dishName = dish?.name || 'món ăn này';
    const detailedIngs = ingredients
      .map((ing) => `${formatIngQty(ing as { name: string; quantity?: number; unit?: string; note?: string; display?: string; amount?: number })} ${ing.name}`)
      .join(', ');
    const segments: Array<{ label: string; text: string; stepIdx?: number | null }> = [
      {
        label: `Đang đọc chi tiết định lượng (${servings} người)...`,
        text: `Hướng dẫn chi tiết món ${dishName} cho ${servings} người. Nguyên liệu gồm: ${detailedIngs}.`,
        stepIdx: -1,
      },
      ...steps.map((st, idx) => {
        const distinct = hasDistinctStepTitle(st);
        const durPart = st.duration_min && st.duration_min > 0 ? `, thời gian ${st.duration_min} phút` : '';
        const spoken = distinct ? `${st.title}${durPart}. ${st.text}` : `${st.text || st.title}`;
        return {
          label: `Đang đọc chi tiết Bước ${idx + 1}/${steps.length}...`,
          text: `Bước ${idx + 1}: ${spoken}`,
          stepIdx: idx,
        };
      }),
      {
        label: 'Hoàn tất hướng dẫn chi tiết',
        text: `Chúc bạn nấu món ${dishName} thật chuẩn vị!`,
        stepIdx: null,
      },
    ];
    speakQueue(segments);
  };

  const speakSingleStep = useCallback(
    (idx: number) => {
      const st = steps[idx];
      if (!st) return;
      const distinct = hasDistinctStepTitle(st);
      const durPart = st.duration_min && st.duration_min > 0 ? `, khoảng ${st.duration_min} phút` : '';
      const spoken = distinct ? `${st.title}${durPart}. ${st.text}` : `${st.text || st.title}`;
      speakQueue([
        {
          label: `Đang đọc Bước ${idx + 1}/${steps.length}...`,
          text: `Bước ${idx + 1}: ${spoken}`,
          stepIdx: idx,
        },
      ]);
    },
    [speakQueue, steps]
  );

  useEffect(() => {
    if (cookingStep !== null && autoVoiceCook) {
      speakSingleStep(cookingStep);
    }
  }, [cookingStep, autoVoiceCook, speakSingleStep]);

  // Keyboard shortcuts in Focused Cooking Mode: ← prev step, → next step, Space toggle timer
  useEffect(() => {
    if (cookingStep === null) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCookingStep((cur) => (cur !== null ? Math.max(0, cur - 1) : cur));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCookingStep((cur) => (cur !== null ? Math.min(Math.max(0, steps.length - 1), cur + 1) : cur));
      } else if (e.key === ' ') {
        e.preventDefault();
        const defaultSec = (Number(recipeTimeline[cookingStep]?.duration_min) || Number(steps[cookingStep]?.duration_min) || 5) * 60;
        setStepTimers((prev) => {
          const existing = prev[cookingStep] || { remainingSec: defaultSec, running: false };
          const sec = existing.remainingSec <= 0 ? defaultSec : existing.remainingSec;
          return { ...prev, [cookingStep]: { remainingSec: sec, running: !existing.running } };
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cookingStep, steps, recipeTimeline]);

  if (cookingStep !== null) {
    const cur = steps[cookingStep] || steps[0];
    const scaledDurationMin = (idx: number) =>
      Number(recipeTimeline[idx]?.duration_min) || Number(steps[idx]?.duration_min) || 5;
    const curDefaultMin = scaledDurationMin(cookingStep);
    const curTimer = stepTimers[cookingStep] || { remainingSec: curDefaultMin * 60, running: false };
    const otherRunningTimers = Object.entries(stepTimers)
      .filter(([k, st]) => Number(k) !== cookingStep && st.running && st.remainingSec > 0)
      .map(([k, st]) => ({ idx: Number(k), remainingSec: st.remainingSec }));
    const doneCount = Object.values(completedSteps).filter(Boolean).length;
    const pct = Math.round((doneCount / Math.max(1, steps.length)) * 100);
    const goToStep = (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(steps.length - 1, nextIdx));
      setCookingStep(clamped);
      const mins = scaledDurationMin(clamped);
      setCustomMin(String(mins));
    };
    const markStepDone = () => {
      setCompletedSteps((prev) => ({ ...prev, [cookingStep]: true }));
      if (cookingStep < steps.length - 1) {
        goToStep(cookingStep + 1);
      } else {
        toast('Bạn đã hoàn thành tất cả các bước nấu!', 'herb');
      }
    };

    return (
      <div className="max-w-[1280px] mx-auto px-4 pt-5 pb-[calc(132px+env(safe-area-inset-bottom,0px))] lg:px-10 lg:py-8 space-y-5">
        {/* Top Focused Cooking Header (Figma Make 2-col pattern in Mobbin v3 crisp style) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
              CĂN BẾP VIỆT · CHẾ ĐỘ NẤU TẬP TRUNG
            </div>
            <h1 className="font-editorial text-[26px] lg:text-[32px] leading-tight text-[var(--tov-text-primary)] mt-0.5">
              Nấu {dish?.name || 'món ăn'}
            </h1>
            <p className="text-[13px] text-[var(--tov-text-muted)] mt-0.5">
              Đã hoàn thành {doneCount}/{steps.length} bước · {servings} khẩu phần
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleWakeLock}
              className={`px-3.5 py-2 rounded-full border text-[12.5px] font-semibold cursor-pointer transition-colors ${
                wakeLockOn
                  ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)]'
                  : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
              }`}
            >
              {wakeLockOn ? '☀ Giữ sáng: Bật' : '☀ Giữ sáng màn hình'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCompletedSteps({});
                setCheckedIngredients({});
                goToStep(0);
              }}
              className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] cursor-pointer"
            >
              ↺ Nấu lại
            </button>
            <button
              type="button"
              onClick={() => setCookingStep(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
            >
              <VnIcon name="arrowLeft" className="w-3.5 h-3.5" />
              <span>Chuẩn bị</span>
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--tov-herb)] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="text-[12.5px] font-bold text-[var(--tov-text-primary)] tabular-nums w-10 text-right">
            {pct}%
          </span>
        </div>

        {/* 2-Column Cooking Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-5 items-start">
          {/* Left: Step Photo + Instruction + Live Timer + Ask Măm */}
          <div className="p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="relative h-[200px] lg:h-[250px] rounded-[18px] overflow-hidden bg-[var(--tov-bg-elevated)]">
              <img
                src={dishImageUrl(dish?.img_key, dish?.id || dishId, dish?.name)}
                alt={cur.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 text-white">
                <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-white/80">
                  BƯỚC {cookingStep + 1} / {steps.length}{cur.duration_min && cur.duration_min > 0 ? ` · ${cur.duration_min} PHÚT` : ''}
                </div>
                <h2 className="font-editorial text-[22px] lg:text-[26px] leading-snug mt-0.5">
                  {hasDistinctStepTitle(cur) ? cur.title : `Bước ${cookingStep + 1} · ${dish?.name || 'Thực hiện'}`}
                </h2>
              </div>
            </div>

            <p className="text-[15.5px] leading-[26px] text-[var(--tov-text-secondary)]">
              {cur.text}
            </p>

            {savedPersonalNote && (
              <div className="p-3 rounded-[14px] bg-[#FFFBEB] dark:bg-[#2E2513] border border-[#F59E0B]/35 text-[12.5px] text-[var(--tov-text-primary)] flex items-start gap-2">
                <span className="shrink-0">📝</span>
                <div className="min-w-0">
                  <span className="font-bold text-[#B45309] dark:text-[#FBBF24]">Ghi chú bếp của bạn: </span>
                  <span>{savedPersonalNote}</span>
                </div>
              </div>
            )}

            {/* Hands-free Voice Bar inside Focused Cooking Mode */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-[14px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => (voicePlaying ? stopVoice() : speakSingleStep(cookingStep))}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
                    voicePlaying
                      ? 'bg-[var(--tov-espresso)] text-white'
                      : 'bg-[var(--tov-brand-primary)] text-white hover:bg-[var(--tov-brand-hover)]'
                  }`}
                >
                  <span>{voicePlaying ? '⏹ Dừng đọc' : '🔊 Đọc bước này'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAutoVoiceCook((v) => !v)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border cursor-pointer transition-colors ${
                    autoVoiceCook
                      ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)]'
                      : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                  }`}
                >
                  {autoVoiceCook ? '✓ Tự đọc khi chuyển bước' : 'Tự đọc khi chuyển bước: Tắt'}
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {([0.9, 1, 1.25] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setVoiceRate(r)}
                    className={`min-h-[34px] min-w-[38px] px-2.5 py-1.5 rounded-full text-[11.5px] font-bold cursor-pointer ${
                      voiceRate === r
                        ? 'bg-[var(--tov-espresso)] text-white'
                        : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-muted)]'
                    }`}
                  >
                    {r}×
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Concurrent Per-Step Timer Box */}
            <div className="p-4 lg:p-5 rounded-[18px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
                    ĐỒNG HỒ BƯỚC {cookingStep + 1} · {curDefaultMin} PHÚT ({servings} NGƯỜI)
                  </div>
                  <div className="font-editorial font-bold text-[36px] leading-none text-[var(--tov-text-primary)] tabular-nums mt-1">
                    {String(Math.floor(curTimer.remainingSec / 60)).padStart(2, '0')}:{String(curTimer.remainingSec % 60).padStart(2, '0')}
                  </div>
                  <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-1">
                    Chuyển bước vẫn giữ đồng hồ đang chạy song song; kiểm tra độ chín thực tế khi nấu.
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudio();
                        setStepTimers((prev) => {
                          const existing = prev[cookingStep] || { remainingSec: curDefaultMin * 60, running: false };
                          const sec = existing.remainingSec <= 0 ? curDefaultMin * 60 : existing.remainingSec;
                          return { ...prev, [cookingStep]: { remainingSec: sec, running: !existing.running } };
                        });
                      }}
                      className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer"
                    >
                      {curTimer.running ? '⏸ Tạm dừng' : '▶ Bắt đầu'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudio();
                        setStepTimers((prev) => {
                          const existing = prev[cookingStep] || { remainingSec: curDefaultMin * 60, running: false };
                          return { ...prev, [cookingStep]: { ...existing, remainingSec: existing.remainingSec + 60 } };
                        });
                      }}
                      className="px-3 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold text-[var(--tov-herb)] cursor-pointer"
                    >
                      +1 phút
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStepTimers((prev) => ({
                          ...prev,
                          [cookingStep]: { remainingSec: curDefaultMin * 60, running: false },
                        }));
                      }}
                      className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                    >
                      ↺ Đặt lại
                    </button>
                  </div>
                </div>

                <div className="flex items-end gap-2 self-start sm:self-center">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">
                      Phút
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={customMin}
                      onChange={(e) => setCustomMin(e.target.value)}
                      className="w-16 h-[36px] px-2.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px] font-bold text-[var(--tov-text-primary)] tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const m = Math.max(1, Math.min(180, Number(customMin) || curDefaultMin));
                      setStepTimers((prev) => ({
                        ...prev,
                        [cookingStep]: { remainingSec: m * 60, running: false },
                      }));
                    }}
                    className="h-[36px] px-3.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                  >
                    Đặt
                  </button>
                </div>
              </div>
              {otherRunningTimers.length > 0 && (
                <div className="pt-2 border-t border-[var(--tov-herb)]/15 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                  <span className="font-semibold text-[var(--tov-herb)]">Đang chạy song song:</span>
                  {otherRunningTimers.map((ot) => (
                    <button
                      key={ot.idx}
                      type="button"
                      onClick={() => goToStep(ot.idx)}
                      className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] font-semibold tabular-nums cursor-pointer"
                    >
                      ⏱ Bước {ot.idx + 1}: {String(Math.floor(ot.remainingSec / 60)).padStart(2, '0')}:{String(ot.remainingSec % 60).padStart(2, '0')}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Step Navigation (Desktop inline; Mobile gets sticky bottom bar below) */}
            <div className="hidden lg:flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={cookingStep === 0}
                onClick={() => goToStep(cookingStep - 1)}
                className="px-5 py-2.5 rounded-[12px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] text-[13px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                ← Bước trước
              </button>
              <button
                type="button"
                onClick={markStepDone}
                className="flex-1 max-w-[260px] py-2.5 px-5 rounded-[12px] bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white text-[13.5px] font-semibold cursor-pointer"
              >
                {cookingStep < steps.length - 1 ? '✓ Xong bước & Tiếp tục' : '✓ Xong bước cuối'}
              </button>
            </div>

            {/* Mobile Sticky Hands-Free Step Bar (Always reachable while cooking) */}
            <div
              className="lg:hidden fixed inset-x-0 z-30 px-3.5 py-2.5 bg-[var(--tov-glass-nav)] backdrop-blur-xl border-t border-[var(--tov-border-hairline)] flex items-center gap-2"
              style={{ bottom: 'var(--tov-mob-nav-h)' }}
            >
              <button
                type="button"
                disabled={cookingStep === 0}
                onClick={() => goToStep(cookingStep - 1)}
                className="h-[44px] px-4 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[13px] font-semibold disabled:opacity-40 cursor-pointer shrink-0"
              >
                ← Trước
              </button>
              <button
                type="button"
                onClick={markStepDone}
                className="flex-1 h-[44px] px-4 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold active:scale-[0.98] transition-transform cursor-pointer truncate"
              >
                {cookingStep < steps.length - 1 ? `✓ Xong bước ${cookingStep + 1} → Tiếp` : '✓ Hoàn tất món ăn'}
              </button>
            </div>

            {/* Quick Ask Măm About Current Step */}
            <div className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={askBusy}
                  onClick={() => askMamCooking(`Mẹo làm bước ${cookingStep + 1} (${cur.title}) để ngon hơn và không bị lỗi?`)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[12.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                >
                  <MascotAvatar who="mam" size="w-5 h-5" />
                  <span>{askBusy ? 'Măm đang xem công thức...' : 'Hỏi Măm về bước này'}</span>
                </button>
              </div>
              {askReply && (
                <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] text-[13px] leading-relaxed text-[var(--tov-text-secondary)]">
                  <strong className="text-[var(--tov-brand-primary)]">Măm AI: </strong>
                  {askReply}
                </div>
              )}
            </div>
          </div>

          {/* Right: Progress Checklist + Interactive Ingredients Checklist + Finish & Log */}
          <div className="p-5 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5 lg:sticky lg:top-[84px]">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-editorial text-[18px] text-[var(--tov-text-primary)]">Tiến độ</h3>
                <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">
                  {servings} khẩu phần
                </span>
              </div>
              <div className="space-y-2">
                {steps.map((st, idx) => {
                  const isCurrent = idx === cookingStep;
                  const isDone = Boolean(completedSteps[idx]);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => goToStep(idx)}
                      className={`w-full text-left p-3 rounded-[14px] border flex items-center gap-3 transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)]/40'
                          : 'bg-[var(--tov-bg-subtle)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-border-strong)]'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full text-[11.5px] font-bold flex items-center justify-center shrink-0 ${
                          isDone
                            ? 'bg-[var(--tov-herb)] text-white'
                            : isCurrent
                              ? 'bg-[var(--tov-brand-primary)] text-white'
                              : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'
                        }`}
                      >
                        {isDone ? '✓' : idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-[var(--tov-text-primary)] truncate">
                          Bước {idx + 1}
                        </div>
                        <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">
                          {buildCleanStepTitle(st, idx, 42)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--tov-border-hairline)]">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-editorial text-[17px] text-[var(--tov-text-primary)]">
                  Nguyên liệu <span className="text-[12px] font-sans font-semibold text-[var(--tov-text-muted)]">({ingredients.length})</span>
                </h3>
                <span className="text-[11.5px] text-[var(--tov-text-muted)] tabular-nums">
                  {Object.values(checkedIngredients).filter(Boolean).length}/{ingredients.length} đã chuẩn bị
                </span>
              </div>
              <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                {ingredientGroups.map((grp) => (
                  <div key={grp.id} className="space-y-1">
                    {ingredientGroups.length > 1 && (
                      <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-herb)] sticky top-0 bg-[var(--tov-bg-surface)] py-0.5">
                        {grp.label} ({grp.items.length})
                      </div>
                    )}
                    <div className="divide-y divide-[var(--tov-border-hairline)]">
                      {grp.items.map((item) => {
                        const checked = Boolean(checkedIngredients[item.idx]);
                        return (
                          <label
                            key={item.idx}
                            className="py-1.5 flex items-center justify-between gap-2 text-[12.5px] cursor-pointer"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setCheckedIngredients((prev) => ({ ...prev, [item.idx]: !prev[item.idx] }))
                                }
                                className="w-3.5 h-3.5 rounded accent-[var(--tov-herb)] shrink-0"
                              />
                              <span
                                className={`truncate ${
                                  checked ? 'line-through text-[var(--tov-text-muted)]' : 'text-[var(--tov-text-primary)]'
                                }`}
                              >
                                {item.displayName}
                              </span>
                            </span>
                            <span className="font-semibold text-[var(--tov-text-secondary)] tabular-nums shrink-0 text-[12px]">
                              {item.qtyText}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={async () => {
                  await logEatenOrCooked();
                  setCookingStep(null);
                }}
                className="w-full py-3 rounded-[14px] bg-[var(--tov-herb)] hover:opacity-92 text-white text-[13.5px] font-semibold cursor-pointer transition-opacity"
              >
                ✓ Hoàn thành & lưu nhật ký ({kcal} kcal)
              </button>
              <button
                type="button"
                disabled={deductingFridge || fridgeDeducted}
                onClick={deductDishFromFridge}
                className="w-full py-2.5 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)] text-[var(--tov-herb)] text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {fridgeDeducted
                  ? '✓ Đã trừ nguyên liệu trong Tủ lạnh AI'
                  : deductingFridge
                    ? 'Đang trừ đồ tủ lạnh...'
                    : '🧊 Trừ nguyên liệu đã nấu khỏi Tủ lạnh AI'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const detailedStepsSection = (
    <div className="p-5 lg:p-6 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
            HƯỚNG DẪN CHI TIẾT TỪNG BƯỚC · {steps.length} BƯỚC{prep > 0 ? ` · ${prep} PHÚT` : ''}
          </div>
          <h3 className="font-editorial font-medium text-[22px] text-[var(--tov-text-primary)] mt-0.5">
            Cách làm chi tiết
          </h3>
        </div>
        <button
          type="button"
          onClick={speakDetailedGuide}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
            voicePlaying
              ? 'bg-[var(--tov-espresso)] text-white'
              : 'bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)]'
          }`}
        >
          <span>{voicePlaying ? '⏹ Dừng đọc' : '🔊 Đọc toàn bộ chi tiết'}</span>
        </button>
      </div>
      <div className="divide-y divide-[var(--tov-border-hairline)]">
        {steps.length === 0 ? (
          <div className="py-4 text-[13px] text-[var(--tov-text-muted)]">
            {dish ? 'Món này chưa có các bước chế biến chi tiết. Bạn có thể hỏi Măm AI cách nấu ngay bên dưới.' : 'Đang tải các bước thực hiện...'}
          </div>
        ) : (
          steps.map((st, idx) => {
            const tl = recipeTimeline[idx];
            const speakingThis = voiceStepIdx === idx && voicePlaying;
            const phaseLabel =
              tl?.type === 'prep' ? 'Sơ chế' : tl?.type === 'wait' ? 'Ủ / Ninh' : 'Nấu chính';
            const hasValidRange = tl?.start_min != null && tl?.end_min != null && tl.end_min > tl.start_min;
            const rangeLabel = hasValidRange
              ? `Phút ${tl.start_min}–${tl.end_min}`
              : st.duration_min && st.duration_min > 0
                ? `${st.duration_min} phút`
                : null;
            const distinctTitle = hasDistinctStepTitle(st);
            const headingLabel = distinctTitle
              ? (st.title || `Bước ${st.step_no || idx + 1}`).trim()
              : `Bước ${st.step_no || idx + 1}`;
            const cleanText = (st.text || '').replace(/\s+/g, ' ').trim();
            return (
              <div
                key={idx}
                className={`py-3.5 flex items-start gap-3 transition-colors ${
                  speakingThis ? 'bg-[var(--tov-brand-soft)]/50 -mx-3 px-3 rounded-[14px]' : ''
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-full text-[12px] font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                    speakingThis
                      ? 'bg-[var(--tov-brand-primary)] text-white'
                      : 'bg-[var(--tov-text-primary)] text-[var(--tov-bg-canvas)]'
                  }`}
                >
                  {st.step_no || idx + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="font-semibold text-[14px] text-[var(--tov-text-primary)] leading-snug">
                        {headingLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold shrink-0">
                        {phaseLabel}
                      </span>
                      {rangeLabel && (
                        <span className="text-[11.5px] font-medium text-[var(--tov-text-muted)] tabular-nums shrink-0">
                          {rangeLabel}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => (speakingThis ? stopVoice() : speakSingleStep(idx))}
                      aria-label={`Đọc chi tiết bước ${idx + 1}`}
                      title={`Nghe chi tiết Bước ${idx + 1}`}
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-[12.5px] shrink-0 cursor-pointer transition-colors ${
                        speakingThis
                          ? 'bg-[var(--tov-brand-primary)] text-white'
                          : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)]'
                      }`}
                    >
                      {speakingThis ? '⏹' : '🔊'}
                    </button>
                  </div>
                  {cleanText && (
                    <p className="text-[14px] leading-[22px] text-[var(--tov-text-secondary)]">{cleanText}</p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      {recipeTips.length > 0 && (
        <div className="pt-2 border-t border-[var(--tov-border-hairline)]">
          <button
            type="button"
            onClick={() => setTipsOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 py-1.5 text-left cursor-pointer"
          >
            <span className="text-[12px] font-bold uppercase tracking-[0.07em] text-[var(--tov-brand-primary)]">
              💡 Mẹo nấu ngon ({recipeTips.length} bí quyết)
            </span>
            <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">
              {tipsOpen ? 'Thu gọn ▴' : 'Xem mẹo ▾'}
            </span>
          </button>
          {tipsOpen && (
            <ul className="mt-2 space-y-1.5 pl-4 list-disc text-[13px] leading-[20px] text-[var(--tov-text-secondary)]">
              {recipeTips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );

  const PAIRING_ROLE_VI: Record<string, string> = {
    man: 'Món mặn kèm',
    canh: 'Món canh kèm',
    rau: 'Món rau kèm',
    trang_mieng: 'Tráng miệng',
    don: 'Món ăn kèm',
  };

  const similarDishesSection =
    pairingDishes.length > 0 || similarDishes.length > 0 ? (
      <div className="space-y-4">
        {pairingDishes.length > 0 && (
          <div className="p-5 rounded-[22px] bg-[var(--tov-herb-soft)]/55 border border-[var(--tov-herb)]/20 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
              🍽 Món ăn kèm chuẩn mâm (Lá Guard an toàn)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {pairingDishes.map((pd) => {
                const pid = pd.id || pd.dish_id || '';
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => onNavigate('dish', { dishId: pid })}
                    className="p-2.5 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)] flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <img
                      src={dishImageUrl(pd.img_key, pid, pd.name || pd.dish_name)}
                      alt={pd.name}
                      onError={(e) => handleFoodImgError(e, pid, pd.name || pd.dish_name)}
                      className="w-11 h-11 rounded-[10px] object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--tov-herb)]">
                        {PAIRING_ROLE_VI[pd.pairing_role || ''] || 'Ăn kèm'}
                      </div>
                      <div className="text-[12.5px] font-semibold text-[var(--tov-text-primary)] truncate">
                        {pd.name || pd.dish_name}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {similarDishes.length > 0 && (
          <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
              Món tương tự an toàn dị ứng
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {similarDishes.map((sd) => {
                const sid = sd.id || sd.dish_id || '';
                return (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => onNavigate('dish', { dishId: sid })}
                    className="p-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <img
                      src={dishImageUrl(sd.img_key, sid, sd.name || sd.dish_name)}
                      alt={sd.name}
                      onError={(e) => handleFoodImgError(e, sid, sd.name || sd.dish_name)}
                      className="w-11 h-11 rounded-[10px] object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-[var(--tov-text-primary)] truncate">
                        {sd.name || sd.dish_name}
                      </div>
                      <div className="text-[11px] text-[var(--tov-text-muted)]">
                        {formatVnd(sd.ref_price ?? sd.price_vnd)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    ) : null;

  if (!dish) {
    if (loadError) {
      return (
        <div className="max-w-[720px] mx-auto px-4 py-14 text-center space-y-4">
          <div className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)]">
            Không tải được công thức món ăn
          </div>
          <p className="text-[13.5px] text-[var(--tov-text-muted)]">{loadError}</p>
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
            >
              ↻ Thử lại
            </button>
            <button
              type="button"
              onClick={() => (onBack ? onBack() : onNavigate('explore'))}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[13px] font-semibold cursor-pointer"
            >
              ← Về Khám phá
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-24 lg:px-12 lg:py-8 space-y-5 animate-pulse">
        <div className="h-[240px] lg:h-[400px] rounded-[20px] bg-[var(--tov-bg-elevated)]" />
        <div className="h-7 w-2/3 rounded-full bg-[var(--tov-bg-elevated)]" />
        <div className="h-4 w-full rounded-full bg-[var(--tov-bg-elevated)]" />
        <div className="grid grid-cols-3 gap-3">
          <div className="h-14 rounded-[14px] bg-[var(--tov-bg-elevated)]" />
          <div className="h-14 rounded-[14px] bg-[var(--tov-bg-elevated)]" />
          <div className="h-14 rounded-[14px] bg-[var(--tov-bg-elevated)]" />
        </div>
      </div>
    );
  }

  const handleShareDish = async () => {
    const url = window.location.href;
    const title = `${dish?.name || 'Món Việt'} · Taste of Vietnam`;
    const res = await shareOrCopy({ title, url });
    if (res === 'copied') toast('Đã sao chép liên kết công thức để chia sẻ!', 'herb');
    else if (res === 'shared') toast('Đã chia sẻ công thức món ăn!', 'herb');
    else if (res === 'failed') toast('Không thể sao chép liên kết lúc này', 'danger');
  };

  const handlePrintRecipe = () => {
    const prevTitle = document.title;
    if (dish?.name) {
      document.title = `${dish.name} (${servings} người) - Taste of Vietnam`;
    }
    try {
      window.print();
    } finally {
      setTimeout(() => {
        document.title = prevTitle;
      }, 600);
    }
  };

  const printAllergens = ((dish as (Dish & { allergen_tags?: string[] }) | null)?.allergen_tags || []).filter(Boolean);
  const printCookCost = Number((dish as (Dish & { market_cost_base?: number }) | null)?.market_cost_base || 0);
  const printPrice = Number(dish?.ref_price || 0);

  return (
    <>
    {/* Dedicated Magazine-Grade A4 Print Sheet (100% uncollapsed ingredients, full steps, Lá Guard box, Dark-mode safe) */}
    <article className="print-recipe-sheet hidden text-[#111827] bg-white space-y-5">
      <div className="flex items-start justify-between gap-5 pb-4 border-b-2 border-[#111827]">
        <div className="space-y-1.5 flex-1">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#C2410C]">
            TASTE OF VIETNAM · {(REGION_LABEL[dish?.region || 'bac'] || 'ẨM THỰC VIỆT').toUpperCase()}
          </div>
          <h1 className="font-editorial font-bold text-[28px] leading-[1.15] text-[#111827]">
            {dish?.name}
          </h1>
          {dish?.description && (
            <p className="text-[12.5px] leading-[1.5] text-[#374151]">{dish.description}</p>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11.5px] font-semibold text-[#111827]">
            <span>👥 Khẩu phần: {servings} người</span>
            {dish?.prep_minutes ? <span>⏱ Thời gian: {dish.prep_minutes} phút</span> : null}
            {dish?.calories ? <span>🔥 {dish.calories} kcal/phần</span> : null}
            {printCookCost > 0 ? (
              <span>🥬 Chi phí nấu ước tính: {formatVnd(Math.round((printCookCost * servings) / (Number((dish as Dish & { base_servings?: number })?.base_servings) || 2)))}</span>
            ) : printPrice > 0 ? (
              <span>💰 Giá tham khảo: {formatVnd(printPrice)}</span>
            ) : null}
          </div>
        </div>
        <img
          src={dishImageUrl(dish?.img_key, dish?.id || dishId, dish?.name)}
          alt={dish?.name || 'Món Việt'}
          className="w-[120px] h-[96px] rounded-[10px] object-cover border border-[#D1D5DB] shrink-0"
        />
      </div>

      {/* Lá Guard Allergen Safety Box */}
      <div className="print-avoid-break px-3.5 py-2.5 rounded-[10px] border border-[#D1D5DB] bg-[#F9FAFB] text-[11.5px]">
        <strong className="text-[#111827]">🛡 Cảnh báo dị ứng Lá Guard: </strong>
        {printAllergens.length > 0 ? (
          <span className="font-semibold text-[#B91C1C]">
            Có chứa {printAllergens.map((a) => ALLERGY_LABEL[a] || a).join(', ')}.
          </span>
        ) : (
          <span className="font-semibold text-[#15803D]">
            Không phát hiện 9 nhóm dị nguyên phổ biến.
          </span>
        )}
      </div>

      {/* Full Uncollapsed Ingredients Checklist (Grouped) */}
      <section className="space-y-2.5">
        <h2 className="font-editorial font-bold text-[17px] text-[#111827] pb-1 border-b border-[#D1D5DB]">
          Nguyên liệu chuẩn bị ({ingredients.length} mục · {servings} người)
        </h2>
        <div className="space-y-3">
          {ingredientGroups.map((grp) => (
            <div key={grp.id} className="print-avoid-break space-y-1.5">
              {ingredientGroups.length > 1 && (
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#4B5563]">
                  {grp.label}
                </div>
              )}
              <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-[12px]">
                {grp.items.map((ing) => (
                  <li key={`${grp.id}-${ing.idx}`} className="flex items-baseline justify-between gap-2 py-0.5 border-b border-dotted border-[#D1D5DB]">
                    <span className="text-[#111827]">☐ {ing.displayName}</span>
                    <span className="font-semibold text-[#374151] shrink-0 tabular-nums">
                      {ing.qtyText}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Full Numbered Cooking Steps */}
      <section className="space-y-2.5">
        <h2 className="font-editorial font-bold text-[17px] text-[#111827] pb-1 border-b border-[#D1D5DB]">
          Các bước thực hiện ({steps.length} bước)
        </h2>
        <ol className="space-y-2.5">
          {steps.map((st, idx) => {
            const distinct = hasDistinctStepTitle(st);
            const cleanTitle = buildCleanStepTitle(st, idx);
            return (
              <li key={idx} className="print-avoid-break flex items-start gap-3 text-[12.5px] leading-[1.55]">
                <span className="w-6 h-6 rounded-full border border-[#111827] text-[#111827] font-bold text-[11.5px] flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <div className="flex-1 space-y-0.5">
                  {distinct && (
                    <div className="font-bold text-[#111827]">
                      {cleanTitle}
                      {st.duration_min ? <span className="font-normal text-[#4B5563]"> · {st.duration_min} phút</span> : null}
                    </div>
                  )}
                  <div className="text-[#1F2937]">
                    {st.text}
                    {!distinct && st.duration_min ? <span className="text-[#4B5563]"> ({st.duration_min} phút)</span> : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Chef Tips & Personal Kitchen Note */}
      {recipeTips.length > 0 && (
        <section className="print-avoid-break p-3 rounded-[10px] border border-[#D1D5DB] space-y-1">
          <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#C2410C]">
            💡 Mẹo nấu ngon
          </div>
          <ul className="list-disc pl-5 text-[12px] text-[#374151] space-y-0.5">
            {recipeTips.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        </section>
      )}

      {savedPersonalNote && (
        <section className="print-avoid-break p-3 rounded-[10px] border border-[#D1D5DB] space-y-1">
          <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#15803D]">
            📝 Ghi chú bếp riêng của bạn
          </div>
          <p className="text-[12px] text-[#1F2937] whitespace-pre-line">{savedPersonalNote}</p>
        </section>
      )}

      <footer className="pt-3 border-t border-[#D1D5DB] flex items-center justify-between text-[10.5px] text-[#6B7280]">
        <span>Taste of Vietnam · Hôm nay ăn gì (Công thức chuẩn vị)</span>
        <span>In ngày {new Date().toLocaleDateString('vi-VN')}</span>
      </footer>
    </article>

    <div className="print-screen-only max-w-[1440px] mx-auto pb-[calc(132px+env(safe-area-inset-bottom,0px))] lg:px-12 lg:py-8 space-y-0 lg:space-y-4">
      <div className="no-print hidden lg:flex items-center justify-between">
        <button
          type="button"
          onClick={() => (onBack ? onBack() : onNavigate('explore'))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[13px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
        >
          <VnIcon name="arrowLeft" className="w-4 h-4" />
          <span>Quay lại</span>
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrintRecipe}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
          >
            <span>🖨 In công thức</span>
          </button>
          <button
            type="button"
            onClick={handleShareDish}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
          >
            <span>🔗 Chia sẻ món</span>
          </button>
        </div>
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,640fr)_minmax(0,560fr)] lg:gap-[48px] lg:items-start">
        {/* Left Column: Dish Photo (Mobile top + Desktop left) + Desktop-only Steps & Similar */}
        <div className="space-y-5">
          <div className="relative w-full h-[240px] sm:h-[290px] lg:h-[420px] lg:rounded-[22px] overflow-hidden bg-[var(--tov-bg-elevated)]">
            <img
              src={dishImageUrl(dish?.img_key, dish?.id || dishId, dish?.name)}
              alt={dish?.name || 'Món Việt'}
              onError={(e) => handleFoodImgError(e, dish?.id || dishId, dish?.name)}
              className="w-full h-full object-cover"
            />
            <div className="no-print lg:hidden absolute top-3.5 right-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintRecipe}
                aria-label="In công thức"
                title="In công thức"
                className="w-9 h-9 rounded-full bg-[#0F0F12]/65 backdrop-blur-md text-white text-[13px] font-semibold inline-flex items-center justify-center"
              >
                🖨
              </button>
              <button
                type="button"
                onClick={handleShareDish}
                aria-label="Chia sẻ món"
                className="w-9 h-9 rounded-full bg-[#0F0F12]/65 backdrop-blur-md text-white text-[13px] font-semibold inline-flex items-center justify-center"
              >
                🔗
              </button>
              <button
                type="button"
                onClick={toggleSave}
                className="px-4 h-9 rounded-full bg-[#0F0F12]/65 backdrop-blur-md text-white text-[12px] font-semibold inline-flex items-center gap-1.5"
              >
                <VnIcon name="bookmark" className="w-3.5 h-3.5" />
                <span>{saved ? 'Đã lưu' : 'Lưu món'}</span>
              </button>
            </div>
          </div>

          {/* On Desktop (≥1024px): Detailed Steps & Similar stay neatly in left column */}
          <div className="hidden lg:block space-y-5">
            {detailedStepsSection}
            {similarDishesSection}
          </div>
        </div>

        {/* Right Column (Desktop) / Primary Top-to-Bottom Flow (Mobile: Title -> Meta -> Summary -> Ingredients -> Steps -> Ask -> Rating -> Similar) */}
        <div className="px-4 py-5 sm:px-5 lg:p-0 space-y-5 lg:space-y-6">
          <div className="space-y-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
              {(REGION_LABEL[dish?.region || 'bac'] || 'MÓN VIỆT').toUpperCase()} · CÔNG THỨC CHUẨN VỊ
            </div>
            <div className="flex items-start justify-between gap-3">
              <h1 className="font-editorial font-bold lg:font-medium text-[26px] sm:text-[30px] lg:text-[40px] leading-[1.14] text-[var(--tov-text-primary)]">
                {dish?.name || 'Đang tải món ăn...'}
              </h1>
              <button
                type="button"
                onClick={toggleSave}
                className="hidden lg:inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold hover:border-[var(--tov-brand-primary)] cursor-pointer shrink-0"
              >
                <VnIcon name="bookmark" className="w-4 h-4" />
                <span>{saved ? 'Đã lưu' : 'Lưu món'}</span>
              </button>
            </div>
            <p className="text-[14px] leading-[22px] text-[var(--tov-text-secondary)]">
              {dish?.description || (dish ? 'Công thức đã qua kiểm lọc dị ứng Lá Guard.' : 'Đang tải mô tả món ăn...')}
            </p>
            {/* Aggregated Dish Rating Jump Pill */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {dish?.verified_badge && (
                <span
                  title={dish.image_verified ? 'Công thức & ảnh minh họa đã được kiểm duyệt' : 'Món ăn đã được kiểm duyệt an toàn'}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-bold"
                >
                  ✓ Đã kiểm duyệt
                </span>
              )}
              <button
                type="button"
                onClick={() => ratingsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:border-[var(--tov-brand-primary)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
              >
                <span className="text-[var(--tov-brand-primary)]">★</span>
                {ratingSummary.avg_rating != null ? (
                  <>
                    <span className="tabular-nums font-bold">{ratingSummary.avg_rating.toFixed(1)}</span>
                    <span className="text-[var(--tov-text-muted)] font-normal">
                      ({ratingSummary.total_ratings} đánh giá)
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--tov-text-secondary)]">Chưa có đánh giá · Đánh giá đầu tiên</span>
                )}
              </button>
              {ratingSummary.top_tags.slice(0, 2).map((t) => (
                <span
                  key={t.tag}
                  className="px-2.5 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px] font-semibold"
                >
                  {t.tag} ({t.count})
                </span>
              ))}
            </div>
            {/* Real Lá Guard Personal Allergy Conflict Banner (Rule 4) + Allergen Safety Pill */}
            {(() => {
              const dExt = dish as (Dish & { allergen_tags?: string[]; allergy_conflict?: string[]; allergy_unknown?: boolean }) | null;
              const conflicts = (dExt?.allergy_conflict || []).filter(Boolean);
              const unknownAllergy = Boolean(dExt?.allergy_unknown);
              const allergens = (dExt?.allergen_tags || []).filter(Boolean);
              return (
                <div className="space-y-2 pt-1">
                  {(conflicts.length > 0 || unknownAllergy) && (
                    <div className="p-3.5 rounded-[14px] bg-[var(--tov-danger-soft)] border border-[var(--tov-danger)]/40 text-[var(--tov-danger)] text-[13px] font-semibold flex items-start gap-2.5">
                      <VnIcon name="shield" className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        {conflicts.length > 0 ? (
                          <>
                            Cảnh báo Lá Guard: Món này chứa dị nguyên bạn đã khai báo ({conflicts.map((a) => ALLERGY_LABEL[a] || a).join(', ')}). Măm không khuyến nghị ăn hoặc nấu món này.
                          </>
                        ) : (
                          <>
                            Cảnh báo Lá Guard: Món này chưa xác minh đầy đủ dị nguyên với hồ sơ dị ứng của bạn — vui lòng kiểm tra kỹ nguyên liệu trước khi dùng.
                          </>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {allergens.length > 0 ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold">
                        <span>🛡 Lá Guard · Chứa dị nguyên:</span>
                        <span>{allergens.map((a) => ALLERGY_LABEL[a] || a).join(', ')}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold">
                        <span>🛡 Lá Guard · Không chứa 9 dị nguyên phổ biến</span>
                      </span>
                    )}
                    {(() => {
                      const readyText =
                        typeof recipeTiming?.ready_at === 'string'
                          ? recipeTiming.ready_at
                          : recipeTiming?.ready_at?.time || null;
                      const startByText =
                        typeof recipeTiming?.start_by === 'string'
                          ? recipeTiming.start_by
                          : recipeTiming?.start_by?.time || null;
                      return (
                        <>
                          {eatAtTime && startByText ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-semibold tabular-nums">
                              <span>🔥 Bắt đầu nấu lúc {startByText} để ăn lúc {eatAtTime}</span>
                            </span>
                          ) : readyText ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] text-[11.5px] font-semibold tabular-nums">
                              <span>⏱ Nấu ngay xong lúc {readyText}</span>
                              {recipeTiming?.saved_by_parallel_min ? ` (tiết kiệm ${recipeTiming.saved_by_parallel_min}p song song)` : ''}
                            </span>
                          ) : null}
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11px] text-[var(--tov-text-muted)]">
                            <span>⏰ Hẹn giờ ăn:</span>
                            <input
                              type="time"
                              value={eatAtTime}
                              onChange={(e) => setEatAtTime(e.target.value)}
                              aria-label="Hẹn giờ muốn ăn để tính giờ bắt đầu nấu"
                              className="bg-transparent text-[var(--tov-text-primary)] font-semibold focus:outline-none cursor-pointer"
                            />
                            {eatAtTime && (
                              <button
                                type="button"
                                onClick={() => setEatAtTime('')}
                                className="text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] cursor-pointer"
                              >
                                ✕
                              </button>
                            )}
                          </label>
                        </>
                      );
                    })()}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 3-Column Hairline Metadata Strip — Exact 1:1 figma_mobile_recipe.png */}
          <div className="grid grid-cols-3 gap-2.5 py-3.5 border-y border-[var(--tov-border-hairline)]">
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--tov-text-muted)] truncate">Thời gian nấu</div>
              <div className="text-[13.5px] sm:text-[14px] font-semibold text-[var(--tov-text-primary)] mt-0.5 truncate">{prep ? `${prep} phút` : 'Đang cập nhật'}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--tov-text-muted)] truncate">Năng lượng</div>
              <div className="text-[13.5px] sm:text-[14px] font-semibold text-[var(--tov-text-primary)] tabular-nums mt-0.5 truncate">
                {kcal ? (<>{kcal} kcal<span className="hidden sm:inline">/phần</span></>) : 'Đang cập nhật'}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--tov-text-muted)] truncate">Chi phí ước tính</div>
              <div className="text-[13.5px] sm:text-[14px] font-semibold text-[var(--tov-brand-primary)] tabular-nums mt-0.5 truncate">
                {formatVnd(dish?.ref_price)}
              </div>
            </div>
          </div>

          {/* Real Nutrition Macro Breakdown Bar (strictly rendered ONLY when real DB dish.macros exists) */}
          {(() => {
            const m = dish?.macros;
            if (!m) return null;
            const carbs = Number(m.carbs ?? m.carbs_g ?? 0);
            const protein = Number(m.protein ?? m.protein_g ?? 0);
            const fat = Number(m.fat ?? m.fat_g ?? 0);
            const total = carbs + protein + fat;
            if (total <= 0) return null;
            const pCarbs = Math.round((carbs / total) * 100);
            const pProtein = Math.round((protein / total) * 100);
            const pFat = Math.max(0, 100 - pCarbs - pProtein);
            return (
              <div className="p-3.5 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--tov-text-muted)]">
                  <span className="truncate">Dinh dưỡng / 1 phần</span>
                  <span className="tabular-nums text-[var(--tov-text-secondary)] shrink-0">{total}g dưỡng chất</span>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden flex bg-[var(--tov-bg-elevated)]">
                  {pCarbs > 0 && <div style={{ width: `${pCarbs}%` }} className="bg-[#F59E0B]" title={`Tinh bột: ${carbs}g`} />}
                  {pProtein > 0 && <div style={{ width: `${pProtein}%` }} className="bg-[var(--tov-herb)]" title={`Chất đạm: ${protein}g`} />}
                  {pFat > 0 && <div style={{ width: `${pFat}%` }} className="bg-[var(--tov-brand-primary)]" title={`Chất béo: ${fat}g`} />}
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-[11.5px] sm:text-[12px]">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 text-[var(--tov-text-muted)] truncate">
                      <span className="w-2 h-2 rounded-full bg-[#F59E0B] shrink-0" />
                      <span>Tinh bột</span>
                    </span>
                    <strong className="tabular-nums text-[var(--tov-text-primary)]">{carbs}g</strong>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 text-[var(--tov-text-muted)] truncate">
                      <span className="w-2 h-2 rounded-full bg-[var(--tov-herb)] shrink-0" />
                      <span>Đạm</span>
                    </span>
                    <strong className="tabular-nums text-[var(--tov-text-primary)]">{protein}g</strong>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 text-[var(--tov-text-muted)] truncate">
                      <span className="w-2 h-2 rounded-full bg-[var(--tov-brand-primary)] shrink-0" />
                      <span>Béo</span>
                    </span>
                    <strong className="tabular-nums text-[var(--tov-text-primary)]">{fat}g</strong>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Ultra-Compact 1-Glance TL;DR Summary + Voice Card (Zero duplication with detailed guide) */}
          <div className="p-4 rounded-[20px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
                  ⚡ Tóm tắt nhanh · Cho người lười đọc
                </div>
                <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">
                  Lướt 5 giây là hiểu · Rảnh tay nghe giọng đọc tiếng Việt
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={speakFullSummary}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                    voicePlaying
                      ? 'bg-[var(--tov-espresso)] text-white'
                      : 'bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white'
                  }`}
                >
                  <span>{voicePlaying ? '⏹ Dừng đọc' : '🔊 Nghe tóm tắt'}</span>
                </button>
                <div className="inline-flex items-center p-0.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                  {([0.9, 1, 1.25] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setVoiceRate(r)}
                      title={`Tốc độ đọc ${r}x`}
                      className={`min-h-[32px] min-w-[36px] px-2.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer ${
                        voiceRate === r
                          ? 'bg-[var(--tov-espresso)] text-white'
                          : 'text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)]'
                      }`}
                    >
                      {r}×
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {voiceStatus && (
              <div className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold flex items-center justify-between gap-2">
                <span>● {voiceStatus}</span>
                <button type="button" onClick={stopVoice} className="underline cursor-pointer">
                  Tắt
                </button>
              </div>
            )}

            {/* 1-Line Core Ingredient Essence (Hero items only + compact count for seasonings/sauces) */}
            <div
              className={`text-[12.5px] leading-relaxed px-3 py-2 rounded-[12px] border transition-colors flex flex-wrap items-center gap-x-1.5 gap-y-1 ${
                voiceStepIdx === -1 && voicePlaying
                  ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)]/40 text-[var(--tov-herb)]'
                  : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
              }`}
            >
              <strong className="text-[var(--tov-text-primary)] shrink-0">🛒 Nguyên liệu chính:</strong>
              <span>{coreSummaryIngs.core.join(' · ') || 'Đang cập nhật'}</span>
              {coreSummaryIngs.extraCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[11px] font-semibold">
                  +{coreSummaryIngs.extraCount} gia vị &amp; phụ
                </span>
              )}
            </div>

            {/* Ultra-Compact Action Summary Grid (Max 4 steps by default, clean short action labels, zero mid-word cuts) */}
            {steps.length > 0 && (() => {
              const visibleSteps = summaryStepsExpanded || steps.length <= 4 ? steps : steps.slice(0, 4);
              return (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {visibleSteps.map((st, idx) => {
                      const speakingThis = voiceStepIdx === idx && voicePlaying;
                      const shortTitle = buildCleanStepTitle(st, idx, 36);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => (speakingThis ? stopVoice() : speakSingleStep(idx))}
                          title={`Bấm để nghe Bước ${idx + 1}: ${shortenText(st.text)}`}
                          className={`px-2.5 py-2 rounded-[12px] text-[12px] font-medium border cursor-pointer transition-colors flex items-center gap-2 text-left min-w-0 ${
                            speakingThis
                              ? 'bg-[var(--tov-brand-primary)] text-white border-transparent'
                              : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)]'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full text-[10.5px] font-bold flex items-center justify-center shrink-0 ${
                              speakingThis
                                ? 'bg-white/20 text-white'
                                : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span className="truncate flex-1">{shortTitle}</span>
                          {st.duration_min && st.duration_min > 0 ? (
                            <span
                              className={`text-[10.5px] tabular-nums shrink-0 ${
                                speakingThis ? 'text-white/85' : 'text-[var(--tov-text-muted)]'
                              }`}
                            >
                              {st.duration_min}p
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    {steps.length > 4 ? (
                      <button
                        type="button"
                        onClick={() => setSummaryStepsExpanded((v) => !v)}
                        className="text-[11.5px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
                      >
                        {summaryStepsExpanded
                          ? 'Thu gọn tóm tắt ▴'
                          : `+ Xem thêm ${steps.length - 4} bước tóm tắt (tổng ${steps.length} bước) ▾`}
                      </button>
                    ) : (
                      <span className="text-[11.5px] text-[var(--tov-text-muted)]">
                        Bấm từng bước để nghe đọc nhanh
                      </span>
                    )}
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-bold">
                      ✓ {steps.length} bước{prep > 0 ? ` · ~${prep}p` : ''}
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Segmented Mode Switch — Real Interactive Dine-Out vs Self-Cook */}
          <div className="grid grid-cols-2 p-1 rounded-full bg-[var(--tov-bg-elevated)]">
            <button
              type="button"
              onClick={() => setDishMode('dine')}
              className={`py-2.5 rounded-full text-[13px] cursor-pointer transition-all ${
                dishMode === 'dine'
                  ? 'bg-[var(--tov-bg-surface)] font-semibold text-[var(--tov-text-primary)] shadow-xs'
                  : 'font-medium text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
              }`}
            >
              Đi ăn · Quán gần ({dishPlaces.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setDishMode('cook');
                trackEvent('recipe_view', { dish_id: dish?.id || dishId });
              }}
              className={`py-2.5 rounded-full text-[13px] cursor-pointer transition-all ${
                dishMode === 'cook'
                  ? 'bg-[var(--tov-bg-surface)] font-semibold text-[var(--tov-text-primary)] shadow-xs'
                  : 'font-medium text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
              }`}
            >
              Tự nấu tại nhà
            </button>
          </div>

          {dishMode === 'dine' ? (
            <div className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
                    QUÁN XÁC MINH ĐANG BÁN MÓN NÀY
                  </div>
                  <div className="text-[13px] text-[var(--tov-text-muted)]">
                    Hiển thị quán đã kiểm chứng, không tạm nghỉ gần khu vực Biên Hòa.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('nearby')}
                  className="text-[12px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer shrink-0"
                >
                  Mở bản đồ →
                </button>
              </div>
              {dishPlaces.length === 0 ? (
                <div className="p-4 rounded-[14px] bg-[var(--tov-bg-canvas)] text-[13px] text-[var(--tov-text-muted)] space-y-2">
                  <div>Hiện chưa có quán xác minh gần bạn mở bán trực tiếp món này. Bạn có thể tự nấu theo công thức bên cạnh hoặc khám phá tất cả quán gần.</div>
                  <button
                    type="button"
                    onClick={() => onNavigate('nearby')}
                    className="px-4 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Xem toàn bộ Quán gần →
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {dishPlaces.map((pl) => {
                    const pid = pl.id || pl.place_id || '';
                    return (
                      <div key={pid} className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-[14px] text-[var(--tov-text-primary)] truncate">
                              {pl.name || pl.place_name}
                            </div>
                            <div className="text-[12px] text-[var(--tov-text-muted)] truncate">
                              {pl.address || 'Biên Hòa, Đồng Nai'} · {formatDistance(pl.distance_m)}
                            </div>
                          </div>
                          <span className="font-bold text-[13.5px] text-[var(--tov-brand-primary)] tabular-nums shrink-0">
                            {formatVnd(pl.dish_price_vnd || pl.ref_price || dish?.ref_price)}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              trackEvent('direction_click', { place_id: pid, dish_id: dish?.id || dishId, partner: 'maps' });
                              try {
                                const r = await apiPost<{ deep_link?: string; redirect_url?: string }>('/orders/redirect', {
                                  place_id: pid,
                                  dish_id: dish?.id || dishId,
                                  partner: 'maps',
                                });
                                window.open(r.deep_link || r.redirect_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pl.name || '')}`, '_blank', 'noopener');
                              } catch {
                                window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pl.name || '')}`, '_blank', 'noopener');
                              }
                            }}
                            className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer"
                          >
                            Chỉ đường Maps
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              trackEvent('order_click', { place_id: pid, dish_id: dish?.id || dishId, partner: 'grabfood' });
                              try {
                                const r = await apiPost<{ deep_link?: string; redirect_url?: string }>('/orders/redirect', {
                                  place_id: pid,
                                  dish_id: dish?.id || dishId,
                                  partner: 'grabfood',
                                });
                                if (r.deep_link || r.redirect_url) window.open(r.deep_link || r.redirect_url, '_blank', 'noopener');
                                else toast('Đã ghi nhận chuyển hướng GrabFood', 'herb');
                              } catch {
                                toast('Quán này ưu tiên ăn tại chỗ hoặc chưa gắn link giao hàng', 'espresso');
                              }
                            }}
                            className="px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer"
                          >
                            Đặt GrabFood
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate('booking', { placeId: pid })}
                            className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
                          >
                            Đặt bàn
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Smart Grouped & Collapsible Compact Ingredient List (Zero endless vertical scroll!) */
            (() => {
              const hasMultiGroups = ingredientGroups.length > 1;
              const shouldAutoCollapseSecondary = hasMultiGroups && ingredients.length > 10;
              const allSecondaryExpanded = ingredientGroups.every((g) => g.isPrimary || expandedIngGroups[g.id]);
              const checkedTotal = Object.values(checkedIngredients).filter(Boolean).length;
              const visibleGroups =
                activeIngGroup === 'all'
                  ? ingredientGroups
                  : ingredientGroups.filter((g) => g.id === activeIngGroup);

              const toggleAllSecondary = () => {
                const nextState: Record<string, boolean> = {};
                ingredientGroups.forEach((g) => {
                  if (!g.isPrimary) nextState[g.id] = !allSecondaryExpanded;
                });
                setExpandedIngGroups(nextState);
              };

              return (
                <div className="p-4 sm:p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <h2 className="font-editorial font-medium text-[21px] text-[var(--tov-text-primary)]">
                        Nguyên liệu
                      </h2>
                      <span className="text-[12px] font-semibold text-[var(--tov-text-muted)] tabular-nums">
                        {checkedTotal > 0 ? `${checkedTotal}/${ingredients.length} đã tích` : `${ingredients.length} mục`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ingredients.length > 0 && (
                        <button
                          type="button"
                          disabled={addingGroceries}
                          onClick={async () => {
                            setAddingGroceries(true);
                            const targets = ingredients.filter((_, idx) => !checkedIngredients[idx]).slice(0, 25);
                            const listToAdd = targets.length > 0 ? targets : ingredients.slice(0, 25);
                            const results = await Promise.allSettled(
                              listToAdd.map((ing) => {
                                const rawAmt = (ing as { amount?: number }).amount ?? ing.quantity ?? 1;
                                return apiPost('/groceries/items', {
                                  name: ing.name,
                                  amount: Number(rawAmt) > 0 ? Number(rawAmt) : 1,
                                  unit: (ing.unit || 'g').trim() || 'g',
                                });
                              })
                            );
                            const added = results.filter((r) => r.status === 'fulfilled').length;
                            setAddingGroceries(false);
                            if (added > 0) {
                              toast(`Đã thêm ${added} nguyên liệu (${servings} người) vào Giỏ đi chợ tuần!`, 'herb');
                            } else {
                              toast('Không thể thêm vào Giỏ đi chợ lúc này', 'danger');
                            }
                          }}
                          className="px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] hover:opacity-90 text-[12px] font-semibold cursor-pointer transition-opacity disabled:opacity-50"
                        >
                          {addingGroceries ? 'Đang thêm...' : '🛒 + Giỏ đi chợ'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const lines = [
                            `Nguyên liệu nấu ${dish?.name || 'món ăn'} (${servings} người):`,
                            ...ingredientGroups.flatMap((g) => [
                              ...(ingredientGroups.length > 1 ? [`[${g.label}]`] : []),
                              ...g.items.map((it) => `- ${it.displayName}: ${it.qtyText}`),
                            ]),
                          ].join('\n');
                          try {
                            await navigator.clipboard.writeText(lines);
                            toast(`Đã chép danh sách ${ingredients.length} nguyên liệu (${servings} người)!`, 'herb');
                          } catch {
                            toast('Không thể truy cập clipboard trình duyệt', 'danger');
                          }
                        }}
                        className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
                      >
                        📋 Chép
                      </button>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setServings((s) => Math.max(1, s - 1))}
                          aria-label="Giảm khẩu phần"
                          className="w-7 h-7 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer"
                        >
                          −
                        </button>
                        <span className="tabular-nums px-1.5">{servings} người</span>
                        <button
                          type="button"
                          onClick={() => setServings((s) => Math.min(10, s + 1))}
                          aria-label="Tăng khẩu phần"
                          className="w-7 h-7 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] flex items-center justify-center cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Linked Base Sub-Recipes Strip (MCP-B001..B024 Quick-View) */}
                  {relatedSubRecipes.length > 0 && (
                    <div className="p-2.5 rounded-[14px] bg-[var(--tov-herb-soft)]/60 border border-[var(--tov-herb)]/20 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--tov-herb)] mr-1">
                        🧪 Công thức nền:
                      </span>
                      {relatedSubRecipes.map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => openSubRecipe(sub)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-herb)]/30 hover:border-[var(--tov-herb)] text-[11.5px] font-semibold text-[var(--tov-herb)] cursor-pointer transition-colors"
                        >
                          <span>{sub.name}</span>
                          <span className="text-[10px]">↗</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Quick Group Filter Chips + Expand/Collapse All */}
                  {hasMultiGroups && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveIngGroup('all')}
                          className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition-colors ${
                            activeIngGroup === 'all'
                              ? 'bg-[var(--tov-text-primary)] text-[var(--tov-bg-canvas)]'
                              : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
                          }`}
                        >
                          Tất cả ({ingredients.length})
                        </button>
                        {ingredientGroups.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => setActiveIngGroup(g.id)}
                            className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition-colors ${
                              activeIngGroup === g.id
                                ? 'bg-[var(--tov-brand-primary)] text-white'
                                : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
                            }`}
                          >
                            {g.label} ({g.items.length})
                          </button>
                        ))}
                      </div>
                      {activeIngGroup === 'all' && shouldAutoCollapseSecondary && (
                        <button
                          type="button"
                          onClick={toggleAllSecondary}
                          className="text-[11.5px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer shrink-0"
                        >
                          {allSecondaryExpanded ? 'Thu gọn phụ ▴' : 'Mở tất cả ▾'}
                        </button>
                      )}
                    </div>
                  )}

                  {ingredients.length === 0 ? (
                    <div className="py-3 text-[13px] text-[var(--tov-text-muted)]">
                      {dish ? 'Chưa có danh sách nguyên liệu cho món này.' : 'Đang tải nguyên liệu...'}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {visibleGroups.map((grp) => {
                        const isFilteredSingle = activeIngGroup === grp.id;
                        const isOpen =
                          isFilteredSingle ||
                          grp.isPrimary ||
                          !shouldAutoCollapseSecondary ||
                          Boolean(expandedIngGroups[grp.id]);
                        const groupCheckedCount = grp.items.filter((it) => checkedIngredients[it.idx]).length;
                        const previewText = grp.items
                          .slice(0, 3)
                          .map((it) => it.displayName)
                          .join(', ');
                        const useTwoCols = grp.items.length >= 6;

                        return (
                          <div
                            key={grp.id}
                            className={`rounded-[14px] border overflow-hidden transition-colors ${
                              grp.isPrimary
                                ? 'border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)]/55'
                                : 'border-[var(--tov-border-hairline)] bg-[var(--tov-bg-subtle)]/70'
                            }`}
                          >
                            {hasMultiGroups && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isFilteredSingle) return;
                                  setExpandedIngGroups((prev) => ({
                                    ...prev,
                                    [grp.id]: !isOpen,
                                  }));
                                }}
                                className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left ${
                                  isFilteredSingle ? 'cursor-default' : 'cursor-pointer hover:bg-[var(--tov-bg-elevated)]/50'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-[var(--tov-text-primary)]">
                                      {grp.label}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[10.5px] font-bold text-[var(--tov-text-muted)] tabular-nums">
                                      {groupCheckedCount > 0 ? `${groupCheckedCount}/${grp.items.length}` : grp.items.length}
                                    </span>
                                  </div>
                                  {!isOpen && (
                                    <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate mt-0.5">
                                      {previewText}
                                      {grp.items.length > 3 ? ` và ${grp.items.length - 3} mục khác` : ''}
                                    </div>
                                  )}
                                </div>
                                {!isFilteredSingle && (
                                  <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] shrink-0">
                                    {isOpen ? 'Thu gọn ▴' : 'Xem ▾'}
                                  </span>
                                )}
                              </button>
                            )}

                            {isOpen && (
                              <div
                                className={`px-3 py-1.5 ${
                                  hasMultiGroups ? 'border-t border-[var(--tov-border-hairline)]/70' : ''
                                } ${
                                  useTwoCols
                                    ? 'grid grid-cols-1 sm:grid-cols-2 gap-x-4 divide-y sm:divide-y-0 divide-[var(--tov-border-hairline)]/60'
                                    : 'divide-y divide-[var(--tov-border-hairline)]/60'
                                }`}
                              >
                                {grp.items.map((item) => {
                                  const checked = Boolean(checkedIngredients[item.idx]);
                                  const subMatch = matchBaseSubRecipe(item.raw.name, baseSubRecipes, dish?.id || dishId);
                                  return (
                                    <div
                                      key={item.idx}
                                      className={`py-2 flex items-center justify-between gap-2 text-[13px] min-w-0 ${
                                        useTwoCols ? 'sm:border-b sm:border-[var(--tov-border-hairline)]/50' : ''
                                      }`}
                                    >
                                      <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() =>
                                            setCheckedIngredients((prev) => ({ ...prev, [item.idx]: !prev[item.idx] }))
                                          }
                                          className="w-3.5 h-3.5 rounded accent-[var(--tov-herb)] shrink-0"
                                        />
                                        <span
                                          className={`truncate ${
                                            checked ? 'line-through text-[var(--tov-text-muted)]' : 'text-[var(--tov-text-primary)]'
                                          }`}
                                          title={item.raw.name}
                                        >
                                          {item.displayName}
                                        </span>
                                      </label>
                                      <span className="flex items-center gap-1.5 shrink-0">
                                        {subMatch && (
                                          <button
                                            type="button"
                                            onClick={() => openSubRecipe(subMatch)}
                                            title={`Xem nhanh cách làm ${subMatch.name}`}
                                            className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] hover:bg-[var(--tov-herb)] hover:text-white text-[10.5px] font-semibold cursor-pointer transition-colors"
                                          >
                                            Cách pha ↗
                                          </button>
                                        )}
                                        <span className="text-[12.5px] font-medium text-[var(--tov-text-secondary)] tabular-nums">
                                          {item.qtyText}
                                        </span>
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()
          )}

          {/* Upgraded Self-Cook vs Dine-Out Comparison (Real DB market_cost_base — ZERO fabricated 0.7x) */}
          {(() => {
            const dineTotal = dish?.ref_price ? dish.ref_price * servings : null;
            const cookTotal = scaledMarketCost && scaledMarketCost > 0 ? scaledMarketCost : null;
            const savingsPct =
              cookTotal && dineTotal && cookTotal < dineTotal
                ? Math.round(((dineTotal - cookTotal) / dineTotal) * 100)
                : null;
            return (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-4 rounded-[18px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
                    TỰ NẤU ({servings} NGƯỜI)
                  </div>
                  <div className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5 tabular-nums">
                    {cookTotal ? formatVnd(cookTotal) : 'Tính theo chợ'}
                  </div>
                  <div className="text-[11.5px] text-[var(--tov-herb)] mt-0.5">
                    {savingsPct != null && savingsPct > 0
                      ? `Tiết kiệm ~${savingsPct}% · ${prep || recipeTiming?.total_min || 0} phút`
                      : cookTotal
                        ? `Giá nguyên liệu ước tính · ${prep || recipeTiming?.total_min || 0} phút`
                        : 'Cập nhật từ định lượng nguyên liệu'}
                  </div>
                </div>
                <div className="p-4 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
                    ĐI ĂN QUÁN ({servings} NGƯỜI)
                  </div>
                  <div className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5 tabular-nums">
                    {dineTotal ? formatVnd(dineTotal) : 'Chưa có giá'}
                  </div>
                  <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-0.5">
                    {dishPlaces.length > 0 ? `${dishPlaces.length} quán xác minh đang mở` : 'Giá tham khảo tại quán'}
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="space-y-2">
            <button
              type="button"
              disabled={steps.length === 0}
              onClick={() => {
                if (steps.length === 0) return;
                unlockAudio();
                const dMin = Number(recipeTimeline[0]?.duration_min) || Number(steps[0]?.duration_min) || 5;
                setCustomMin(String(dMin));
                setCookingStep(0);
              }}
              className="w-full py-3.5 rounded-full bg-[#0F0F12] dark:bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[14px] font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
            >
              Bắt đầu nấu từng bước
            </button>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={logEatenOrCooked}
                className={`px-2.5 py-2.5 rounded-full border text-[12.5px] font-semibold cursor-pointer text-center truncate ${
                  loggedMeal
                    ? 'bg-[var(--tov-herb)] text-white border-transparent'
                    : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/25'
                }`}
              >
                {loggedMeal ? '✓ Đã ăn' : 'Đã ăn / Nấu'}
              </button>
              <button
                type="button"
                onClick={openWeeklyScheduler}
                className={`px-2.5 py-2.5 rounded-full border text-[12.5px] font-semibold cursor-pointer text-center truncate transition-colors ${
                  weeklyOpen
                    ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)]'
                    : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)]'
                }`}
              >
                📅 + Lịch tuần
              </button>
              <button
                type="button"
                onClick={() => onNavigate('booking')}
                className="px-2.5 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)] text-[12.5px] font-semibold cursor-pointer text-center truncate"
              >
                Đặt bàn
              </button>
            </div>
          </div>

          {/* Personal Kitchen Notes Notebook (NYT Cooking pattern — persisted per user+dish in Postgres) */}
          <div className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setNoteOpen((v) => !v)}
                className="flex items-center gap-2 text-left cursor-pointer min-w-0"
              >
                <span className="w-7 h-7 rounded-full bg-[#FEF3C7] dark:bg-[#3B2E12] text-[#B45309] dark:text-[#FBBF24] flex items-center justify-center text-[13px] shrink-0">
                  📝
                </span>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-[var(--tov-text-primary)]">
                    Ghi chú bếp riêng của bạn
                  </div>
                  <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">
                    {savedPersonalNote
                      ? savedPersonalNote
                      : 'Lưu mẹo chỉnh gia vị, thời gian nấu riêng cho lần sau'}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setNoteOpen((v) => !v)}
                className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[11.5px] font-semibold text-[var(--tov-text-primary)] shrink-0 cursor-pointer"
              >
                {noteOpen ? 'Đóng' : savedPersonalNote ? 'Sửa' : '+ Ghi chú'}
              </button>
            </div>
            {noteOpen && (
              <div className="space-y-2.5 pt-1 border-t border-[var(--tov-border-hairline)]">
                <div className="flex flex-wrap gap-1.5">
                  {['Giảm 1/2 đường', 'Ít cay cho bé', 'Nêm nhạt hơn', 'Luộc thêm 3 phút'].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setPersonalNote((prev) => (prev.trim() ? `${prev.trim()}; ${chip}` : chip))
                      }
                      className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[11.5px] font-medium text-[var(--tov-text-secondary)] cursor-pointer"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={personalNote}
                  onChange={(e) => setPersonalNote(e.target.value)}
                  placeholder="Ví dụ: Nhà không ăn hành lá, lần sau giảm muối một nửa và chiên gà thêm 2 phút..."
                  className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)] focus:outline-none focus:border-[var(--tov-brand-primary)]"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--tov-text-muted)]">
                    {noteUpdatedAt
                      ? `Đã lưu · chỉ mình bạn thấy`
                      : 'Lưu riêng theo tài khoản, hiện lại ngay khi nấu'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {savedPersonalNote && (
                      <button
                        type="button"
                        disabled={noteSaving}
                        onClick={() => savePersonalNote('')}
                        className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-danger)] cursor-pointer disabled:opacity-50"
                      >
                        Xóa
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={noteSaving || personalNote.trim() === savedPersonalNote.trim()}
                      onClick={() => savePersonalNote(personalNote.trim())}
                      className="px-4 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {noteSaving ? 'Đang lưu...' : 'Lưu ghi chú'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Base Sub-Recipe Quick-View Drawer/Sheet */}
          <MobileSheet
            open={subRecipeOpen}
            onClose={() => setSubRecipeOpen(false)}
            eyebrow="CÔNG THỨC NỀN ĐI KÈM · KHÔNG RỜI MÓN ĐANG NẤU"
            title={subRecipeDish?.name || 'Đang tải công thức nền...'}
            subtitle={subRecipeDish?.description || 'Tỷ lệ pha chế & các bước làm nhanh'}
            maxWidthClass="sm:max-w-[520px]"
          >
            {subRecipeLoading || !subRecipeDish ? (
              <div className="py-6 text-center text-[13px] text-[var(--tov-text-muted)] animate-pulse">
                Đang tải công thức nền...
              </div>
            ) : (
              <div className="space-y-4">
                {(() => {
                  const subAllergens = ((subRecipeDish as Dish & { allergen_tags?: string[] }).allergen_tags || []).filter(Boolean);
                  const subIngs = subRecipeDish.scaled_ingredients || [];
                  const subSteps = subRecipeDish.steps || [];
                  return (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {subAllergens.length > 0 ? (
                          <span className="px-2.5 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11px] font-semibold">
                            🛡 Dị nguyên: {subAllergens.map((a) => ALLERGY_LABEL[a] || a).join(', ')}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-semibold">
                            🛡 Không chứa 9 dị nguyên phổ biến
                          </span>
                        )}
                        {subRecipeDish.prep_minutes ? (
                          <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] text-[11px] font-semibold">
                            ⏱ ~{subRecipeDish.prep_minutes} phút
                          </span>
                        ) : null}
                      </div>

                      {subIngs.length > 0 && (
                        <div className="p-3 rounded-[14px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] space-y-1.5">
                          <div className="text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--tov-herb)]">
                            Nguyên liệu ({subIngs.length} mục)
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[12.5px]">
                            {subIngs.map((ing, i) => (
                              <div key={i} className="flex items-center justify-between gap-2 py-0.5">
                                <span className="text-[var(--tov-text-primary)] truncate">{ing.name}</span>
                                <span className="font-semibold text-[var(--tov-text-secondary)] tabular-nums shrink-0">
                                  {formatIngredientQty(ing)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {subSteps.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--tov-brand-primary)]">
                            Cách làm nhanh ({subSteps.length} bước)
                          </div>
                          <ol className="space-y-2">
                            {subSteps.map((st, idx) => (
                              <li key={idx} className="flex items-start gap-2.5 text-[13px] leading-[20px]">
                                <span className="w-5 h-5 rounded-full bg-[var(--tov-text-primary)] text-[var(--tov-bg-canvas)] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                                  {idx + 1}
                                </span>
                                <span className="text-[var(--tov-text-secondary)]">{st.text || st.title}</span>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const targetId = subRecipeDish.id || subRecipeDish.dish_id;
                            setSubRecipeOpen(false);
                            if (targetId) onNavigate('dish', { dishId: targetId });
                          }}
                          className="flex-1 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
                        >
                          Mở trang công thức đầy đủ →
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubRecipeOpen(false)}
                          className="px-4 py-2.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[13px] font-semibold cursor-pointer"
                        >
                          Đóng
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </MobileSheet>

          <MobileSheet
            open={weeklyOpen}
            onClose={() => setWeeklyOpen(false)}
            eyebrow="THÊM VÀO THỰC ĐƠN 7 NGÀY"
            title={dish?.name || 'Lên lịch cho món ăn'}
            subtitle="Tự động đồng bộ nguyên liệu sang danh sách đi chợ tuần."
            maxWidthClass="sm:max-w-[460px]"
          >
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Chọn ngày trong tuần</span>
                <select
                  value={weeklyDate}
                  onChange={(e) => setWeeklyDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] font-medium"
                >
                  {weeklyDays.map((d) => (
                    <option key={d.date} value={d.date}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="space-y-1">
                <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Chọn bữa ăn</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['breakfast', '🌅 Sáng'],
                      ['lunch', '☀️ Trưa'],
                      ['dinner', '🌙 Tối'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setWeeklySlot(val)}
                      className={`py-2.5 rounded-[12px] text-[13px] font-semibold border cursor-pointer transition-colors ${
                        weeklySlot === val
                          ? 'bg-[var(--tov-brand-primary)] text-white border-transparent'
                          : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                disabled={weeklyBusy || !weeklyDate}
                onClick={addDishToWeeklyPlan}
                className="w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {weeklyBusy ? 'Đang lưu...' : 'Lưu vào thực đơn tuần'}
              </button>
            </div>
          </MobileSheet>

          {/* On Mobile (<1024px): Detailed Steps appear right after Ingredients & Primary Actions (never above dish title!) */}
          <div className="lg:hidden">{detailedStepsSection}</div>

          {/* Hỏi Măm khi nấu (M2-S06-ASK) */}
          <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="flex items-center gap-2.5">
              <MascotAvatar who="bep" size="w-9 h-9" />
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                  HỎI MĂM KHI NẤU · HẬU KIỂM DỊ ỨNG
                </div>
                <div className="text-[13.5px] font-semibold text-[var(--tov-text-primary)]">
                  Cần thay nguyên liệu hoặc chỉnh vị?
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Không có thảo quả thay bằng gì?',
                'Giảm mặn cho bé 3 tuổi thế nào?',
                'Nấu bằng nồi áp suất mất mấy phút?',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => askMamCooking(q)}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                askMamCooking(askInput);
              }}
              className="flex gap-2"
            >
              <input
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                placeholder="Hỏi nhanh về công thức này..."
                className="flex-1 min-w-0 px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <button
                type="submit"
                disabled={askBusy || !askInput.trim()}
                className="shrink-0 whitespace-nowrap px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                {askBusy ? 'Đang hỏi...' : 'Hỏi Măm'}
              </button>
            </form>
            {askReply && (
              <div className="p-3.5 rounded-[14px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] leading-relaxed">
                {askReply}
              </div>
            )}
          </div>

          {/* Tổng hợp đánh giá món ăn & Đóng góp cộng đồng (Dữ liệu thật từ DB) */}
          <div
            ref={ratingsSectionRef}
            className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4 scroll-mt-20"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                  TỔNG HỢP ĐÁNH GIÁ MÓN ĂN
                </div>
                <div className="font-editorial text-[19px] text-[var(--tov-text-primary)] mt-0.5">
                  Đánh giá từ cộng đồng thực khách
                </div>
              </div>
              {dishRated && (
                <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-bold shrink-0">
                  ✓ Bạn đã đánh giá {dishRating} ★
                </span>
              )}
            </div>

            {/* Rating Overview Card: Big Score + 5->1 Star Distribution Bars */}
            <div className="p-4 rounded-[18px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] grid grid-cols-1 sm:grid-cols-[132px_1fr] gap-4 items-center">
              <div className="text-center sm:border-r sm:border-[var(--tov-border-hairline)] sm:pr-4">
                <div className="font-editorial font-extrabold text-[36px] leading-none text-[var(--tov-text-primary)] tabular-nums">
                  {ratingSummary.avg_rating != null ? ratingSummary.avg_rating.toFixed(1) : '—'}
                </div>
                <div className="flex items-center justify-center gap-0.5 text-[14px] text-[var(--tov-brand-primary)] mt-1.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <span
                      key={s}
                      className={
                        ratingSummary.avg_rating != null && s <= Math.round(ratingSummary.avg_rating)
                          ? 'opacity-100'
                          : 'opacity-25'
                      }
                    >
                      ★
                    </span>
                  ))}
                </div>
                <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-1 tabular-nums">
                  {ratingSummary.total_ratings > 0
                    ? `${ratingSummary.total_ratings} lượt đánh giá`
                    : 'Chưa có lượt đánh giá'}
                </div>
              </div>

              <div className="space-y-1.5">
                {[5, 4, 3, 2, 1].map((star) => {
                  const cnt = Number(ratingSummary.breakdown?.[String(star)] || 0);
                  const pctBar =
                    ratingSummary.total_ratings > 0
                      ? Math.round((cnt / ratingSummary.total_ratings) * 100)
                      : 0;
                  return (
                    <div key={star} className="flex items-center gap-2 text-[11.5px]">
                      <span className="w-7 text-right font-semibold text-[var(--tov-text-secondary)] tabular-nums">
                        {star} ★
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--tov-brand-primary)] transition-all duration-300"
                          style={{ width: `${pctBar}%` }}
                        />
                      </div>
                      <span className="w-7 text-right text-[var(--tov-text-muted)] tabular-nums">{cnt}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Aggregated Popular Tags */}
            {ratingSummary.top_tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[var(--tov-text-muted)] mr-1">Cảm nhận nổi bật:</span>
                {ratingSummary.top_tags.map((t) => (
                  <span
                    key={t.tag}
                    className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold tabular-nums"
                  >
                    {t.tag} · {t.count}
                  </span>
                ))}
              </div>
            )}

            {/* Cooksnap Photo Gallery (Cookpad-style real home-cook proofs) */}
            {ratingSummary.cooksnaps && ratingSummary.cooksnaps.length > 0 && (
              <div className="pt-2 space-y-2">
                <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-herb)]">
                  📸 Ảnh thành phẩm nấu thử · Cooksnap ({ratingSummary.cooksnaps.length})
                </div>
                <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                  {ratingSummary.cooksnaps.map((snap) => (
                    <div
                      key={snap.id}
                      className="shrink-0 w-[144px] rounded-[14px] overflow-hidden border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)]"
                    >
                      <img src={snap.photo_url} alt={snap.author_name} className="w-full h-24 object-cover" />
                      <div className="p-2">
                        <div className="text-[11.5px] font-semibold truncate">{snap.author_name}</div>
                        <div className="text-[10.5px] text-[var(--tov-brand-primary)] font-bold">{snap.rating} ★</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* User Rating Form */}
            <div className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-3">
              <div className="text-[13px] font-semibold text-[var(--tov-text-primary)]">
                {ratingSummary.my_rating ? 'Chỉnh sửa đánh giá của bạn' : 'Bạn thấy món này thế nào?'}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => { setDishRating(s); setDishRated(false); }}
                    className={`px-3 py-1.5 rounded-full text-[12.5px] font-semibold border cursor-pointer transition-colors ${
                      dishRating >= s
                        ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)]'
                        : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                    }`}
                  >
                    {s} ★
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {['Chuẩn vị', 'Dễ nấu', 'Vừa túi tiền', 'Hợp gia đình', 'Cần chỉnh định lượng'].map((tag) => {
                  const active = dishFeedbackTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setDishRated(false);
                        setDishFeedbackTags((prev) =>
                          prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]
                        );
                      }}
                      className={`px-3 py-1 rounded-full text-[12px] border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold'
                          : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              <textarea
                rows={2}
                maxLength={400}
                value={dishComment}
                onChange={(e) => { setDishComment(e.target.value); setDishRated(false); }}
                placeholder="Chia sẻ ngắn cảm nhận, mẹo nêm nếm hoặc trải nghiệm khi ăn món này (tùy chọn)..."
                className="w-full px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] focus:outline-none focus:border-[var(--tov-brand-primary)]"
              />

              {/* Cooksnap Photo Upload */}
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] cursor-pointer">
                  <span>📸 {cooksnapUploading ? 'Đang tải ảnh...' : dishPhotoUrl ? 'Đổi ảnh Cooksnap' : 'Gửi ảnh Cooksnap (+15đ)'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={cooksnapUploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleCooksnapFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {dishPhotoUrl && (
                  <div className="inline-flex items-center gap-2">
                    <img src={dishPhotoUrl} alt="Cooksnap preview" className="w-10 h-10 rounded-[10px] object-cover border border-[var(--tov-border-hairline)]" />
                    <button
                      type="button"
                      onClick={() => setDishPhotoUrl(null)}
                      className="text-[11.5px] font-semibold text-[var(--tov-danger)] cursor-pointer"
                    >
                      Bỏ ảnh
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={ratingBusy}
                  onClick={submitDishRating}
                  className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white text-[12.5px] font-semibold cursor-pointer transition-colors disabled:opacity-50"
                >
                  {ratingBusy ? 'Đang lưu...' : ratingSummary.my_rating ? 'Cập nhật đánh giá' : 'Gửi đánh giá món'}
                </button>
                {ratingSummary.my_rating && (
                  <button
                    type="button"
                    disabled={ratingBusy}
                    onClick={deleteMyDishRating}
                    className="px-3.5 py-2 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                  >
                    Xóa đánh giá
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('community', { tab: 'kitchen' })}
                  className="px-3.5 py-2 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold hover:opacity-90 cursor-pointer transition-opacity"
                >
                  + Đóng góp biến tấu
                </button>
                <button
                  type="button"
                  onClick={() => setSuggestEditOpen((v) => !v)}
                  className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] text-[12px] font-semibold cursor-pointer"
                >
                  🛡 Góp ý món / Báo ảnh sai
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('community', { tab: 'reviews' })}
                  className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[12px] font-semibold cursor-pointer"
                >
                  Đánh giá quán →
                </button>
              </div>
              <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                ⭐ Điểm đánh giá của bạn giúp Măm AI ưu tiên gợi ý phiên bản ngon nhất khi có nhiều món trùng tên.
              </div>

              {suggestEditOpen && (
                <div className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                  <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-brand-primary)]">
                    GÓP Ý MÓN ĂN · BÁO ẢNH SAI HOẶC BỔ SUNG DỊ ỨNG (LÁ GUARD ADD-ONLY)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['recipe_improve', '📝 Sửa công thức'],
                        ['wrong_image', '🖼 Báo ảnh chưa đúng'],
                        ['price_update', '💰 Cập nhật giá / nguyên liệu'],
                        ['allergy_note', '🛡 Bổ sung dị ứng'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setSuggestEditType(k)}
                        className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold border cursor-pointer ${
                          suggestEditType === k
                            ? 'bg-[var(--tov-espresso)] text-white border-transparent'
                            : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['shrimp', 'shellfish', 'shrimp_paste', 'fish', 'egg', 'soy', 'peanut', 'gluten', 'dairy'] as const).map((ag) => {
                      const active = suggestEditAllergens.includes(ag);
                      return (
                        <button
                          key={ag}
                          type="button"
                          onClick={() =>
                            setSuggestEditAllergens((prev) => (prev.includes(ag) ? prev.filter((x) => x !== ag) : [...prev, ag]))
                          }
                          className={`px-2.5 py-1 rounded-full text-[11.5px] border cursor-pointer ${
                            active
                              ? 'bg-[var(--tov-danger-soft)] border-[var(--tov-danger)] text-[var(--tov-danger)] font-semibold'
                              : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                          }`}
                        >
                          + {ALLERGY_LABEL[ag] || ag}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={suggestEditNote}
                    onChange={(e) => setSuggestEditNote(e.target.value)}
                    placeholder="Ghi rõ điểm cần sửa (vd: thiếu bước chần xương, món này có mắm tôm ẩn trong nước chấm...)"
                    className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={suggestEditBusy}
                      onClick={submitSuggestDishEdit}
                      className="px-4 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {suggestEditBusy ? 'Đang gửi...' : 'Gửi Admin duyệt (+30đ khi duyệt)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSuggestEditOpen(false)}
                      className="px-3 py-1.5 rounded-full text-[12px] text-[var(--tov-text-muted)] cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Real Community Dish Reviews Feed */}
            {ratingSummary.items.length > 0 && (
              <div className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2.5">
                <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                  Nhận xét gần đây ({ratingSummary.items.length})
                </div>
                <div className="space-y-2.5">
                  {ratingSummary.items.slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-[13px] text-[var(--tov-text-primary)] truncate">
                            {item.author_name}
                          </span>
                          {item.is_mine && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10px] font-bold shrink-0">
                              Của bạn
                            </span>
                          )}
                          {item.verified_gps && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-semibold shrink-0">
                              ✔ Tại {item.place_name || 'quán (GPS)'}
                            </span>
                          )}
                        </div>
                        <span className="text-[12px] font-bold text-[var(--tov-brand-primary)] tabular-nums shrink-0">
                          {'★'.repeat(Math.max(1, Math.min(5, item.rating)))}
                        </span>
                      </div>
                      {item.tags && item.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {item.tags.map((tg) => (
                            <span
                              key={tg}
                              className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] font-medium text-[var(--tov-text-secondary)]"
                            >
                              {tg}
                            </span>
                          ))}
                        </div>
                      )}
                      {item.photo_url && (
                        <img
                          src={item.photo_url}
                          alt={`Cooksnap của ${item.author_name}`}
                          className="w-28 h-20 rounded-[10px] object-cover border border-[var(--tov-border-hairline)]"
                        />
                      )}
                      {item.comment && (
                        <p className="text-[13px] leading-relaxed text-[var(--tov-text-secondary)]">{item.comment}</p>
                      )}
                      {item.source === 'dish_rating' && (
                        <div className="pt-1 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleDishRatingHelpful(item.id)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                              item.helpful_by_me
                                ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)]'
                                : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                            }`}
                          >
                            👍 Hữu ích{item.helpful_count ? ` (${item.helpful_count})` : ''}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* On Mobile (<1024px): Similar Safe Dishes sit neatly at the very bottom */}
          {similarDishesSection && <div className="lg:hidden">{similarDishesSection}</div>}
        </div>
      </div>

      {/* Mobile Sticky Bottom Action Bar (1-Thumb Cook / Nearby / Eaten — sits flush on top of bottom nav) */}
      {cookingStep === null && dish && (
        <div
          className="lg:hidden fixed inset-x-0 z-30 px-3.5 py-2 bg-[var(--tov-glass-nav)] backdrop-blur-xl border-t border-[var(--tov-border-hairline)] flex items-center gap-2"
          style={{ bottom: 'var(--tov-mob-nav-h)' }}
        >
          <button
            type="button"
            disabled={steps.length === 0}
            onClick={() => {
              if (steps.length === 0) return;
              unlockAudio();
              const dMin = Number(recipeTimeline[0]?.duration_min) || Number(steps[0]?.duration_min) || 5;
              setCustomMin(String(dMin));
              setCookingStep(0);
              trackEvent('recipe_view', { dish_id: dish.id || dishId });
            }}
            className="flex-1 min-w-0 h-[42px] px-3 sm:px-4 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer active:scale-[0.98] transition-transform truncate disabled:opacity-45"
          >
            🍳 Bắt đầu nấu
          </button>
          <button
            type="button"
            onClick={() => onNavigate('nearby')}
            className="h-[42px] px-3.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[12.5px] font-semibold cursor-pointer shrink-0"
          >
            Quán gần
          </button>
          <button
            type="button"
            onClick={logEatenOrCooked}
            className={`h-[42px] px-3.5 rounded-full text-[12.5px] font-semibold cursor-pointer shrink-0 ${
              loggedMeal
                ? 'bg-[var(--tov-herb)] text-white'
                : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
            }`}
          >
            {loggedMeal ? '✓ Đã ăn' : 'Đã ăn'}
          </button>
        </div>
      )}
    </div>
    </>
  );
}
