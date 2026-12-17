import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, apiPut, formatVnd, Place } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

export type CommunityTab = 'poll' | 'kitchen' | 'reviews' | 'streak';

interface CommunityPageProps {
  initialTab?: CommunityTab;
  onNavigate: (r: RouteId, extra?: { dishId?: string; tab?: string }) => void;
}

interface CommunityRecipe {
  id: string;
  title: string;
  author?: string;
  author_name?: string;
  author_id?: string | null;
  prep_time_minutes?: number;
  prep_minutes?: number;
  difficulty?: string;
  calories?: number | null;
  likes_count?: number;
  likes?: number;
  tips_received_vnd?: number;
  zero_waste_tag?: string | null;
  ingredients?: string[];
  allergen_tags?: string[];
  img_key?: string;
  is_demo?: boolean;
  liked_by_me?: boolean;
  is_mine?: boolean;
  payout_ready?: boolean;
}

interface GpsReview {
  id: string;
  place_id: string;
  place_name: string;
  author_name: string;
  rating: number;
  text: string;
  dish_id?: string | null;
  distance_m?: number;
  verified?: boolean;
  badge?: string;
  visited_at?: string;
  is_mine?: boolean;
  is_demo?: boolean;
  reply?: { text: string; at?: string; label?: string } | null;
}

interface PlaceOption extends Place {
  menu?: Array<{ dish_id: string; name: string; price?: number }>;
}

interface PollOption {
  dish_id: string;
  name: string;
  votes: number;
  img_key?: string;
  blocked?: boolean;
  blocked_reason?: string;
}

interface PollCandidate {
  id: string;
  dish_id?: string;
  name: string;
  img_key?: string;
}

interface GamificationBadge {
  id?: string;
  name: string;
  rule?: string;
  progress?: number;
  goal?: number;
  unlocked: boolean;
}

const DIFFICULTIES = ['Rất dễ', 'Dễ', 'Trung bình', 'Khó'] as const;

export function CommunityPage({ initialTab, onNavigate }: CommunityPageProps) {
  const { toast } = useAppUi();
  const [tab, setTab] = useState<CommunityTab>(initialTab || 'kitchen');

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  // --- TAB 1: GROUP POLL STATE (M12 REAL API) ---
  const [activePollId, setActivePollId] = useState<string | null>(null);
  const [pollTitle, setPollTitle] = useState('Trưa nay team Biên Hòa ăn gì?');
  const [pollCode, setPollCode] = useState('');
  const [pollClosed, setPollClosed] = useState(false);
  const [newPollDish, setNewPollDish] = useState('');
  const [pollCandidates, setPollCandidates] = useState<PollCandidate[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [pollNotice, setPollNotice] = useState<string | null>(null);
  const [options, setOptions] = useState<PollOption[]>([
    { dish_id: 'DISH-103', name: 'Bún Bò Huế O Xuân', votes: 0, img_key: '310' },
    { dish_id: 'DISH-102', name: 'Cơm Tấm Sườn Bì Chả', votes: 0, img_key: '304' },
    { dish_id: 'DISH-101', name: 'Phở Bò Tái Nạm Hà Nội', votes: 0, img_key: '298' },
  ]);

  // --- TAB 2: CONTRIBUTE RECIPE / CREATIVE KITCHEN STATE (M20) ---
  const [recipes, setRecipes] = useState<CommunityRecipe[]>([]);
  const [recipesLoading, setRecipesLoading] = useState(true);
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipeFilter, setRecipeFilter] = useState<'all' | 'fast' | 'zero_waste'>('all');
  const [hiddenByProfile, setHiddenByProfile] = useState(0);
  const [appliedAllergies, setAppliedAllergies] = useState<string[]>([]);
  const [expandedRecipeId, setExpandedRecipeId] = useState<string | null>(null);

  const [newRecipeTitle, setNewRecipeTitle] = useState('');
  const [newRecipePrep, setNewRecipePrep] = useState('25');
  const [newRecipeDiff, setNewRecipeDiff] = useState<(typeof DIFFICULTIES)[number]>('Dễ');
  const [newRecipeCalories, setNewRecipeCalories] = useState('');
  const [newRecipeTag, setNewRecipeTag] = useState('');
  const [newRecipeIngredients, setNewRecipeIngredients] = useState('');
  const [recipeBusy, setRecipeBusy] = useState(false);
  const [recipeNotice, setRecipeNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [tipTarget, setTipTarget] = useState<CommunityRecipe | null>(null);
  const [tipDone, setTipDone] = useState<string | null>(null);
  const [editingRecipe, setEditingRecipe] = useState<{ id: string; title: string; prep: string; difficulty: string; ingredients: string } | null>(null);

  // Author VietQR Payout Account (M20)
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutBanks, setPayoutBanks] = useState<Record<string, string>>({});
  const [payoutCurrent, setPayoutCurrent] = useState<{ bank_name?: string; account_number_masked?: string; account_name?: string } | null>(null);
  const [payoutBin, setPayoutBin] = useState('970436');
  const [payoutAcc, setPayoutAcc] = useState('');
  const [payoutName, setPayoutName] = useState('');
  const [payoutMsg, setPayoutMsg] = useState<string | null>(null);

  // --- TAB 3: GPS-VERIFIED PLACE REVIEWS STATE (M12) ---
  const [places, setPlaces] = useState<PlaceOption[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>('');
  const [placeReviews, setPlaceReviews] = useState<GpsReview[]>([]);
  const [placeAvgRating, setPlaceAvgRating] = useState<number | null>(null);
  const [maxDistanceM, setMaxDistanceM] = useState<number>(300);
  const [myReviews, setMyReviews] = useState<GpsReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewDishId, setReviewDishId] = useState('');
  const [gpsMode, setGpsMode] = useState<'sandbox' | 'real'>('sandbox');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // --- TAB 4: STREAK & BADGES STATE (M12) ---
  const [gamification, setGamification] = useState<{
    streak_days: number;
    longest_streak: number;
    total_meals: number;
    level_title: string;
    badges: GamificationBadge[];
  }>({
    streak_days: 0,
    longest_streak: 0,
    total_meals: 0,
    level_title: 'Thực khách mới cấp 1',
    badges: [],
  });

  const loadRecipes = useCallback(async (q = '', filter: 'all' | 'fast' | 'zero_waste' = 'all') => {
    setRecipesLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (filter === 'fast') qs.set('max_minutes', '20');
      if (filter === 'zero_waste') qs.set('tag', 'zero_waste');
      const queryStr = qs.toString() ? `?${qs.toString()}` : '';
      const r = await apiGet<{
        recipes?: CommunityRecipe[];
        items?: CommunityRecipe[];
        hidden_by_profile?: number;
        applied_allergies?: string[];
      }>(`/community/recipes${queryStr}`);
      setRecipes(r.recipes || r.items || []);
      setHiddenByProfile(r.hidden_by_profile || 0);
      setAppliedAllergies(r.applied_allergies || []);
    } catch {
      // keep existing list
    } finally {
      setRecipesLoading(false);
    }
  }, []);

  const loadPlaceReviews = useCallback(async (placeId: string) => {
    if (!placeId) return;
    setReviewsLoading(true);
    try {
      const [res, mine] = await Promise.all([
        apiGet<{
          items?: GpsReview[];
          avg_rating?: number | null;
          max_distance_m?: number;
        }>(`/places/${encodeURIComponent(placeId)}/reviews`),
        apiGet<{ items?: GpsReview[] }>('/reviews/mine').catch(() => ({ items: [] })),
      ]);
      setPlaceReviews(res.items || []);
      setPlaceAvgRating(res.avg_rating ?? null);
      if (res.max_distance_m) setMaxDistanceM(res.max_distance_m);
      setMyReviews(mine.items || []);
    } catch {
      setPlaceReviews([]);
    } finally {
      setReviewsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecipes(recipeSearch, recipeFilter);
  }, [loadRecipes, recipeSearch, recipeFilter]);

  useEffect(() => {
    apiGet<{ payout?: { bank_name?: string; account_number_masked?: string; account_name?: string } | null; banks?: Record<string, string> }>('/community/payout-account')
      .then((res) => {
        if (res.banks) {
          setPayoutBanks(res.banks);
          const firstBin = Object.keys(res.banks)[0];
          if (firstBin) setPayoutBin((cur) => (res.banks?.[cur] ? cur : firstBin));
        }
        setPayoutCurrent(res.payout || null);
      })
      .catch(() => {});

    apiGet<{ items?: PlaceOption[]; places?: PlaceOption[] }>('/places?limit=24')
      .then((res) => {
        const list = res.items || res.places || [];
        setPlaces(list);
        if (list[0]) {
          const firstId = list[0].id || list[0].place_id || '';
          setSelectedPlaceId((cur) => cur || firstId);
        }
      })
      .catch(() => {});

    apiGet<{
      current_streak_days?: number;
      longest_streak_days?: number;
      total_meals?: number;
      level_title?: string;
      badges?: Array<{
        id?: string;
        name?: string;
        title?: string;
        rule?: string;
        progress?: number;
        goal?: number;
        earned?: boolean;
        unlocked?: boolean;
      }>;
    }>('/me/gamification')
      .then((g) => {
        if (!g) return;
        setGamification({
          streak_days: g.current_streak_days ?? 0,
          longest_streak: g.longest_streak_days ?? 0,
          total_meals: g.total_meals ?? 0,
          level_title: g.level_title || 'Thực khách mới cấp 1',
          badges: (g.badges || []).map((b) => ({
            id: b.id,
            name: b.title || b.name || 'Huy hiệu',
            rule: b.rule,
            progress: b.progress,
            goal: b.goal,
            unlocked: Boolean(b.unlocked ?? b.earned),
          })),
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedPlaceId) {
      setReviewDishId('');
      loadPlaceReviews(selectedPlaceId);
    }
  }, [selectedPlaceId, loadPlaceReviews]);

  const selectedPlace = useMemo(
    () => places.find((p) => (p.id || p.place_id) === selectedPlaceId) || places[0] || null,
    [places, selectedPlaceId]
  );

  const hydratePoll = useCallback(
    (p: {
      id?: string;
      code?: string;
      title?: string;
      status?: string;
      options?: Array<{ id?: string; dish_id?: string; dish_name?: string; name?: string; votes?: number; img_key?: string; blocked?: boolean; blocked_reason?: string }>;
    }) => {
      if (!p) return;
      if (p.id) setActivePollId(p.id);
      if (p.code) setPollCode(p.code);
      if (p.title) setPollTitle(p.title);
      setPollClosed(p.status === 'closed');
      if (Array.isArray(p.options) && p.options.length) {
        setOptions(
          p.options.map((o) => ({
            dish_id: o.dish_id || o.id || '',
            name: o.dish_name || o.name || 'Món Việt',
            votes: Number(o.votes || 0),
            img_key: o.img_key,
            blocked: Boolean(o.blocked),
            blocked_reason: o.blocked_reason,
          }))
        );
      }
    },
    []
  );

  useEffect(() => {
    apiGet<{ items?: Array<{ id?: string; code?: string; title?: string; status?: string; options?: Array<{ id?: string; dish_id?: string; dish_name?: string; name?: string; votes?: number; img_key?: string; blocked?: boolean; blocked_reason?: string }> }> }>('/polls')
      .then((r) => {
        if (r.items?.[0]) hydratePoll(r.items[0]);
      })
      .catch(() => {});
    apiGet<{ items?: PollCandidate[]; candidates?: PollCandidate[] }>('/polls/candidates?meal_slot=lunch')
      .then((r) => {
        const list = r.items || r.candidates || [];
        if (list.length) {
          setPollCandidates(list);
          return;
        }
        return apiGet<{ items?: PollCandidate[]; dishes?: PollCandidate[] }>('/dishes?limit=40').then((d) => {
          setPollCandidates(d.items || d.dishes || []);
        });
      })
      .catch(() => {
        apiGet<{ items?: PollCandidate[]; dishes?: PollCandidate[] }>('/dishes?limit=40')
          .then((d) => setPollCandidates(d.items || d.dishes || []))
          .catch(() => {});
      });
  }, [hydratePoll]);

  // --- POLL HANDLERS (M12 REAL API) ---
  const totalVotes = options.reduce((s, o) => s + o.votes, 0);
  const voteFor = async (dishId: string) => {
    if (pollClosed) {
      setPollNotice('Phòng bình chọn này đã chốt món.');
      return;
    }
    if (!activePollId) {
      setPollNotice('Hãy bấm "Tạo phòng mới & Lấy mã mời" trước khi bình chọn cùng nhóm.');
      return;
    }
    try {
      const updated = await apiPost<{
        id?: string;
        code?: string;
        title?: string;
        status?: string;
        options?: Array<{ id?: string; dish_id?: string; dish_name?: string; name?: string; votes?: number; img_key?: string }>;
      }>(`/polls/${encodeURIComponent(activePollId)}/vote`, { dish_id: dishId });
      hydratePoll(updated);
      toast('Đã ghi nhận phiếu bình chọn thật vào phòng nhóm!', 'herb');
    } catch (err) {
      setPollNotice((err as Error).message || 'Không ghi nhận được phiếu bình chọn lúc này.');
    }
  };

  const createRealPoll = async () => {
    try {
      const validIds = options.map((o) => o.dish_id).filter((id) => /^DISH-/.test(id));
      const r = await apiPost<{
        id?: string;
        code?: string;
        title?: string;
        status?: string;
        options?: Array<{ id?: string; dish_id?: string; dish_name?: string; name?: string; votes?: number; img_key?: string }>;
      }>('/polls', {
        title: pollTitle,
        dish_ids: validIds.length >= 2 ? validIds : ['DISH-101', 'DISH-102', 'DISH-103'],
      });
      hydratePoll(r);
      setPollNotice(`Đã tạo phòng bình chọn nhóm thật mã #${r.code || r.id} — chia sẻ cho đồng nghiệp cùng chọn món.`);
      toast(`Đã tạo phòng #${r.code || r.id}`, 'herb');
    } catch (err) {
      setPollNotice((err as Error).message || `Không thể tạo phòng lúc này.`);
    }
  };

  const closeRealPoll = async () => {
    if (!activePollId) return;
    try {
      const r = await apiPost<{ id?: string; code?: string; title?: string; status?: string; options?: Array<{ id?: string; dish_id?: string; dish_name?: string; name?: string; votes?: number; img_key?: string }> }>(
        `/polls/${encodeURIComponent(activePollId)}/close`,
        {}
      );
      hydratePoll(r);
      setPollNotice('Đã chốt kết quả phòng bình chọn! Bạn có thể đặt bàn ngay cho món dẫn đầu.');
      toast('Đã chốt món dẫn đầu cho cả nhóm!', 'herb');
    } catch (err) {
      setPollNotice((err as Error).message || 'Chỉ người tạo phòng mới có quyền chốt.');
    }
  };

  const addCandidateToPoll = (cand: PollCandidate) => {
    const cid = cand.dish_id || cand.id;
    if (!cid) return;
    if (options.some((o) => o.dish_id === cid)) {
      toast(`"${cand.name}" đã có trong danh sách bình chọn`, 'espresso');
      return;
    }
    if (options.length >= 6) {
      toast('Mỗi phòng bình chọn tối đa 6 món để nhóm dễ chốt', 'espresso');
      return;
    }
    setOptions((prev) => [
      ...prev,
      { dish_id: cid, name: cand.name, votes: 0, img_key: cand.img_key },
    ]);
    toast(`Đã thêm "${cand.name}" vào danh sách chọn món`, 'herb');
    setNewPollDish('');
  };

  const filteredPollCandidates = useMemo(() => {
    const norm = (s: string) =>
      s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    const q = norm(newPollDish.trim());
    const existing = new Set(options.map((o) => o.dish_id));
    return pollCandidates
      .filter((c) => {
        const cid = c.dish_id || c.id;
        if (!cid || existing.has(cid)) return false;
        return !q || norm(c.name || '').includes(q);
      })
      .slice(0, 6);
  }, [pollCandidates, newPollDish, options]);

  const copyPollCode = () => {
    navigator.clipboard?.writeText(pollCode).catch(() => {});
    toast(`Đã sao chép mã phòng #${pollCode} để gửi nhóm!`, 'herb');
  };

  const joinPollByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    try {
      const joined = await apiPost<{
        id?: string;
        code?: string;
        title?: string;
        status?: string;
        options?: Array<{ id?: string; dish_id?: string; dish_name?: string; name?: string; votes?: number; img_key?: string }>;
      }>('/polls/join', { code: joinCode.trim() });
      hydratePoll(joined);
      setPollNotice(`Đã tham gia phòng #${joined.code || joinCode.trim()} và tự động gộp Lá Guard dị ứng của bạn.`);
      toast(`Đã vào phòng #${joined.code || joinCode.trim()}`, 'herb');
    } catch (err) {
      setPollNotice((err as Error).message || `Không tìm thấy mã phòng #${joinCode.trim()}.`);
    }
    setJoinCode('');
  };

  // --- CONTRIBUTE RECIPE HANDLERS (M20 REAL API) ---
  const submitCommunityRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecipeNotice(null);
    const title = newRecipeTitle.trim();
    const lines = newRecipeIngredients
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const prep = Math.round(Number(newRecipePrep));

    if (title.length < 2) {
      setRecipeNotice({ type: 'err', text: 'Tên công thức cần từ 2 đến 120 ký tự.' });
      return;
    }
    if (!lines.length) {
      setRecipeNotice({
        type: 'err',
        text: 'Hãy ghi ít nhất 1 nguyên liệu (mỗi dòng một nguyên liệu) để Lá Guard kiểm tra dị ứng tự động.',
      });
      return;
    }
    if (!Number.isInteger(prep) || prep < 1 || prep > 1440) {
      setRecipeNotice({ type: 'err', text: 'Thời gian nấu phải từ 1 đến 1440 phút.' });
      return;
    }

    const payload: Record<string, unknown> = {
      title,
      ingredients: lines,
      prep_time_minutes: prep,
      difficulty: newRecipeDiff,
    };
    if (newRecipeCalories.trim() !== '') {
      const cal = Math.round(Number(newRecipeCalories));
      if (!Number.isInteger(cal) || cal < 0 || cal > 10000) {
        setRecipeNotice({ type: 'err', text: 'Calo mỗi phần từ 0 đến 10000 kcal (hoặc để trống).' });
        return;
      }
      payload.calories = cal;
    }
    if (newRecipeTag.trim()) {
      payload.zero_waste_tag = newRecipeTag.trim();
    }

    setRecipeBusy(true);
    try {
      const created = await apiPost<CommunityRecipe>('/community/recipes', payload);
      setRecipes((prev) => [created, ...prev.filter((x) => x.id !== created.id)]);
      setNewRecipeTitle('');
      setNewRecipeIngredients('');
      setNewRecipeCalories('');
      setNewRecipeTag('');
      setRecipeNotice({
        type: 'ok',
        text: `Đã đăng công thức "${created.title}" lên Bếp Sáng Tạo! Lá Guard đã tự động kiểm tra ${created.allergen_tags?.length ? created.allergen_tags.length + ' nhóm dị ứng' : 'không phát hiện nhóm dị ứng phổ biến'}.`,
      });
      toast(`Đã đóng góp công thức "${created.title}"!`, 'herb');
    } catch (err) {
      setRecipeNotice({ type: 'err', text: (err as Error).message || 'Không thể đăng công thức lúc này.' });
    } finally {
      setRecipeBusy(false);
    }
  };

  const likeRecipe = async (recipe: CommunityRecipe) => {
    if (recipe.liked_by_me) {
      toast('Bạn đã yêu thích công thức này rồi', 'espresso');
      return;
    }
    try {
      const res = await apiPost<{ likes_count: number; liked_by_me: boolean }>(
        `/community/recipes/${encodeURIComponent(recipe.id)}/like`,
        {}
      );
      setRecipes((prev) =>
        prev.map((item) =>
          item.id === recipe.id
            ? { ...item, likes_count: res.likes_count, liked_by_me: res.liked_by_me }
            : item
        )
      );
      toast(`Đã yêu thích "${recipe.title}"`, 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không thể lưu lượt thích', 'espresso');
    }
  };

  const sendSandboxTip = async (recipe: CommunityRecipe, amount: number) => {
    setTipDone(null);
    try {
      const intent = await apiPost<{ tip_id?: string; sandbox?: boolean; note?: string }>(
        `/community/recipes/${encodeURIComponent(recipe.id)}/tip-intent`,
        { amount_vnd: amount }
      );
      if (intent.tip_id && !intent.sandbox) {
        await apiPost(`/community/tips/${encodeURIComponent(intent.tip_id)}/confirm`, {});
        setRecipes((prev) =>
          prev.map((item) =>
            item.id === recipe.id
              ? { ...item, tips_received_vnd: (item.tips_received_vnd || 0) + amount }
              : item
          )
        );
      }
      setTipDone(
        intent.note ||
          `Đã mô phỏng tặng ${formatVnd(amount)} qua VietQR Sandbox cho ${recipe.author || 'Tác giả'} (không trừ tiền thật).`
      );
      toast(`Đã ghi nhận ủng hộ VietQR Sandbox ${formatVnd(amount)}`, 'herb');
    } catch (err) {
      setTipDone((err as Error).message || 'Không thể mô phỏng tip lúc này.');
    }
  };

  // --- GPS REVIEW HANDLERS (M12 REAL API) ---
  const resolveCoordinates = async (): Promise<{ lat: number; lng: number }> => {
    if (gpsMode === 'sandbox' && selectedPlace?.lat != null && selectedPlace?.lng != null) {
      return { lat: Number(selectedPlace.lat), lng: Number(selectedPlace.lng) };
    }
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => reject(new Error('Trình duyệt chưa cấp quyền vị trí GPS. Bạn có thể chuyển sang chế độ Check-in mô phỏng (Sandbox) để thử nghiệm.')),
          { enableHighAccuracy: true, timeout: 6000 }
        );
      });
    }
    throw new Error('Thiết bị không hỗ trợ GPS trình duyệt — hãy dùng chế độ Check-in mô phỏng (Sandbox).');
  };

  const submitGpsReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewMsg(null);
    if (!selectedPlace) {
      setReviewMsg({ type: 'err', text: 'Hãy chọn quán muốn đánh giá trước.' });
      return;
    }
    if (reviewText.trim().length < 3) {
      setReviewMsg({ type: 'err', text: 'Nội dung đánh giá cần tối thiểu 3 ký tự.' });
      return;
    }

    setReviewBusy(true);
    try {
      const coords = await resolveCoordinates();
      const pid = selectedPlace.id || selectedPlace.place_id || '';
      const payload: Record<string, unknown> = {
        lat: coords.lat,
        lng: coords.lng,
        rating: reviewRating,
        text: reviewText.trim(),
      };
      if (reviewDishId) payload.dish_id = reviewDishId;

      await apiPost<GpsReview & { place_avg_rating?: number }>(`/places/${encodeURIComponent(pid)}/reviews`, payload);
      setReviewText('');
      setReviewDishId('');
      setReviewMsg({
        type: 'ok',
        text: `Đã đăng đánh giá ${reviewRating} ★ có huy hiệu "✔ Đã ghé quán (GPS)" cho ${selectedPlace.name}!`,
      });
      toast(`Đã gửi đánh giá ${reviewRating} ★ cho ${selectedPlace.name}`, 'herb');
      await loadPlaceReviews(pid);
    } catch (err) {
      setReviewMsg({ type: 'err', text: (err as Error).message || 'Không thể gửi đánh giá lúc này.' });
    } finally {
      setReviewBusy(false);
    }
  };

  const deleteMyReview = async (reviewId: string) => {
    try {
      await apiDelete(`/reviews/${encodeURIComponent(reviewId)}`);
      toast('Đã xóa đánh giá của bạn', 'espresso');
      if (selectedPlaceId) await loadPlaceReviews(selectedPlaceId);
    } catch (err) {
      toast((err as Error).message || 'Không thể xóa đánh giá', 'espresso');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-5 pb-10 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--tov-border-hairline)]">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            CỘNG ĐỒNG · ĐÓNG GÓP CÔNG THỨC · ĐÁNH GIÁ XÁC THỰC
          </div>
          <h1 className="font-editorial font-semibold text-[30px] leading-[36px] lg:text-[38px] lg:leading-[44px] text-[var(--tov-text-primary)] mt-1">
            Bếp Cộng Đồng & Đánh Giá
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Đóng góp công thức gia đình có lọc dị ứng Lá Guard, đánh giá quán xác thực GPS, bình chọn ăn nhóm và tích chuỗi ngày bếp ấm.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['kitchen', 'Đóng góp công thức'],
              ['reviews', 'Đánh giá quán (GPS)'],
              ['poll', 'Ăn nhóm & Vote'],
              ['streak', 'Chuỗi ngày & Huy hiệu'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-4 py-2.5 rounded-full text-[13px] border cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-transparent font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: CONTRIBUTE RECIPE & CREATIVE KITCHEN (M20 REAL API) */}
      {tab === 'kitchen' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[410px_1fr] gap-6 lg:gap-8 items-start">
          {/* Left Sticky Form: Contribute New Recipe */}
          <form
            onSubmit={submitCommunityRecipe}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4 lg:sticky lg:top-[84px]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                  BẾP SÁNG TẠO · ĐÓNG GÓP MÓN MỚI
                </div>
                <h2 className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5">
                  Chia sẻ công thức của bạn
                </h2>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-bold shrink-0">
                Lá Guard
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                Tên món / công thức *
              </label>
              <input
                type="text"
                required
                value={newRecipeTitle}
                onChange={(e) => setNewRecipeTitle(e.target.value)}
                placeholder="Vd: Canh chua cá lóc nấu nhanh 20 phút..."
                className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] focus:border-[var(--tov-brand-primary)] focus:outline-none text-[13.5px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                  Thời gian (phút) *
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  required
                  value={newRecipePrep}
                  onChange={(e) => setNewRecipePrep(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                  Độ khó
                </label>
                <select
                  value={newRecipeDiff}
                  onChange={(e) => setNewRecipeDiff(e.target.value as (typeof DIFFICULTIES)[number])}
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                  Calo / phần (tùy chọn)
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={newRecipeCalories}
                  onChange={(e) => setNewRecipeCalories(e.target.value)}
                  placeholder="Để trống nếu chưa rõ"
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                  Nhãn mẹo bếp (tùy chọn)
                </label>
                <input
                  type="text"
                  value={newRecipeTag}
                  onChange={(e) => setNewRecipeTag(e.target.value)}
                  placeholder="Vd: Tận dụng tủ lạnh"
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                  Danh sách nguyên liệu (mỗi dòng 1 món) *
                </label>
                <span className="text-[11px] text-[var(--tov-herb)] font-medium">Tự động quét dị ứng</span>
              </div>
              <textarea
                rows={4}
                required
                value={newRecipeIngredients}
                onChange={(e) => setNewRecipeIngredients(e.target.value)}
                placeholder={'300g cá lóc cắt khoanh\n2 quả cà chua chín\n1/4 quả thơm, bạc hà, giá đỗ\nNước mắm, me chua, rau om ngò gai'}
                className="w-full p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] focus:border-[var(--tov-brand-primary)] focus:outline-none text-[13px] leading-relaxed"
              />
            </div>

            <button
              type="submit"
              disabled={recipeBusy}
              className="w-full py-3 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white text-[13.5px] font-semibold disabled:opacity-45 cursor-pointer transition-colors"
            >
              {recipeBusy ? 'Đang kiểm tra dị ứng & đăng...' : '+ Đăng công thức lên Bếp Cộng Đồng'}
            </button>

            {recipeNotice && (
              <div
                className={`p-3.5 rounded-[14px] text-[12.5px] leading-relaxed font-medium ${
                  recipeNotice.type === 'ok'
                    ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                    : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                }`}
              >
                {recipeNotice.text}
              </div>
            )}

            {/* M20 Author VietQR Payout Account Settings */}
            <div className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                  Tài khoản nhận thưởng VietQR (Tác giả)
                </span>
                <button
                  type="button"
                  onClick={() => setPayoutOpen((v) => !v)}
                  className="text-[12px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
                >
                  {payoutOpen ? 'Ẩn' : payoutCurrent ? 'Chỉnh sửa' : 'Cài đặt'}
                </button>
              </div>
              {payoutCurrent && (
                <div className="p-2.5 rounded-[12px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] flex items-center justify-between gap-2">
                  <span className="truncate">
                    ✓ {payoutCurrent.bank_name} · {payoutCurrent.account_number_masked} ({payoutCurrent.account_name})
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiDelete('/community/payout-account').catch(() => {});
                      setPayoutCurrent(null);
                      setPayoutMsg('Đã gỡ tài khoản nhận thưởng.');
                    }}
                    className="font-bold hover:underline shrink-0 cursor-pointer"
                  >
                    Gỡ
                  </button>
                </div>
              )}
              {payoutOpen && (
                <div className="space-y-2 p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <select
                    value={payoutBin}
                    onChange={(e) => setPayoutBin(e.target.value)}
                    className="w-full px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                  >
                    {Object.entries(payoutBanks).map(([bin, label]) => (
                      <option key={bin} value={bin}>
                        {label} ({bin})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={payoutAcc}
                    onChange={(e) => setPayoutAcc(e.target.value)}
                    placeholder="Số tài khoản (6–19 chữ số)"
                    className="w-full px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                  />
                  <input
                    type="text"
                    value={payoutName}
                    onChange={(e) => setPayoutName(e.target.value)}
                    placeholder="Tên chủ tài khoản không dấu (vd: NGUYEN VAN A)"
                    className="w-full px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setPayoutMsg(null);
                      try {
                        const res = await apiPut<{ payout?: { bank_name?: string; account_number_masked?: string; account_name?: string } }>('/community/payout-account', {
                          bank_bin: payoutBin,
                          account_number: payoutAcc,
                          account_name: payoutName,
                        });
                        setPayoutCurrent(res.payout || null);
                        setPayoutOpen(false);
                        setPayoutMsg('Đã lưu tài khoản nhận thưởng VietQR (chuyển thẳng tác giả, không qua ứng dụng).');
                        toast('Đã lưu tài khoản nhận thưởng VietQR!', 'herb');
                      } catch (err) {
                        setPayoutMsg((err as Error).message || 'Thông tin tài khoản chưa hợp lệ.');
                      }
                    }}
                    className="w-full py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Lưu tài khoản nhận VietQR
                  </button>
                </div>
              )}
              {payoutMsg && (
                <div className={`text-[11.5px] font-medium ${/không|chưa hợp lệ|lỗi/i.test(payoutMsg) ? 'text-[var(--tov-danger)]' : 'text-[var(--tov-herb)]'}`}>
                  {payoutMsg}
                </div>
              )}
            </div>
          </form>

          {/* Right Feed: Search + Filters + Real Community Recipes */}
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <VnIcon
                  name="search"
                  className="w-4 h-4 text-[var(--tov-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={recipeSearch}
                  onChange={(e) => setRecipeSearch(e.target.value)}
                  placeholder="Tìm công thức, nguyên liệu hoặc tác giả..."
                  className="w-full h-[40px] pl-10 pr-4 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13.5px] focus:border-[var(--tov-brand-primary)] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', `Tất cả (${recipes.length})`],
                    ['fast', 'Nhanh ≤ 20p'],
                    ['zero_waste', 'Zero-Waste'],
                  ] as const
                ).map(([fid, label]) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => setRecipeFilter(fid)}
                    className={`px-3.5 py-2 rounded-full text-[12px] font-semibold border cursor-pointer transition-colors ${
                      recipeFilter === fid
                        ? 'bg-[var(--tov-espresso)] text-white border-transparent'
                        : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {hiddenByProfile > 0 && (
              <div className="p-3.5 rounded-[16px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 text-[12.5px] text-[var(--tov-herb)] font-medium">
                Lá Guard đã tự động ẩn <strong>{hiddenByProfile}</strong> công thức có thành phần trùng dị ứng/chế độ ăn của bạn
                {appliedAllergies.length > 0
                  ? ` (${appliedAllergies.map((a) => ALLERGY_LABEL[a] || a).join(', ')})`
                  : ''}.
              </div>
            )}

            {recipesLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-[260px] rounded-[22px] bg-[var(--tov-bg-elevated)] animate-pulse" />
                ))}
              </div>
            ) : recipes.length === 0 ? (
              <div className="p-10 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center space-y-2">
                <div className="font-editorial text-[20px] text-[var(--tov-text-primary)]">
                  Chưa có công thức phù hợp bộ lọc này
                </div>
                <p className="text-[13px] text-[var(--tov-text-muted)]">
                  Hãy trở thành người đầu tiên đóng góp công thức của bạn ở biểu mẫu bên cạnh!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {recipes.map((r) => {
                  const expanded = expandedRecipeId === r.id;
                  const prepMin = r.prep_time_minutes ?? r.prep_minutes;
                  const likeCount = r.likes_count ?? r.likes ?? 0;
                  const ingredients = Array.isArray(r.ingredients) ? r.ingredients : [];
                  return (
                    <article
                      key={r.id}
                      className="rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] overflow-hidden flex flex-col"
                    >
                      <div className="p-5 flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--tov-brand-primary)]">
                            {r.author || r.author_name || 'Đầu bếp cộng đồng'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {r.is_mine && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-bold">
                                Của bạn
                              </span>
                            )}
                            {r.is_demo && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[10px] font-semibold">
                                Dữ liệu demo
                              </span>
                            )}
                            {r.zero_waste_tag && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-semibold">
                                {r.zero_waste_tag}
                              </span>
                            )}
                          </div>
                        </div>

                        <h3 className="font-editorial font-semibold text-[19px] leading-[25px] text-[var(--tov-text-primary)] mt-1.5">
                          {r.title}
                        </h3>

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[var(--tov-text-muted)]">
                          {prepMin != null && <span>⏱ {prepMin} phút</span>}
                          {r.difficulty && <span>· {r.difficulty}</span>}
                          {r.calories != null && <span>· {r.calories} kcal</span>}
                        </div>

                        {r.allergen_tags && r.allergen_tags.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1">
                            {r.allergen_tags.map((tag) => (
                              <span
                                key={tag}
                                className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10.5px] font-semibold"
                              >
                                Có {ALLERGY_LABEL[tag] || tag}
                              </span>
                            ))}
                          </div>
                        )}

                        {ingredients.length > 0 && (
                          <div className="mt-3 flex-1">
                            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--tov-text-muted)] mb-1">
                              Nguyên liệu ({ingredients.length})
                            </div>
                            <ul className="space-y-0.5 text-[12.5px] text-[var(--tov-text-secondary)]">
                              {(expanded ? ingredients : ingredients.slice(0, 3)).map((ing, i) => (
                                <li key={i} className="truncate">
                                  • {ing}
                                </li>
                              ))}
                            </ul>
                            {ingredients.length > 3 && (
                              <button
                                type="button"
                                onClick={() => setExpandedRecipeId(expanded ? null : r.id)}
                                className="mt-1 text-[11.5px] font-semibold text-[var(--tov-brand-primary)] cursor-pointer"
                              >
                                {expanded ? 'Thu gọn' : `Xem thêm ${ingredients.length - 3} nguyên liệu →`}
                              </button>
                            )}
                          </div>
                        )}

                        <div className="mt-4 pt-3 border-t border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => likeRecipe(r)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                                r.liked_by_me
                                  ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                                  : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)]'
                              }`}
                            >
                              <span>{r.liked_by_me ? '♥' : '♡'}</span>
                              <span className="tabular-nums">{likeCount} thích</span>
                            </button>
                            {r.is_mine && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingRecipe({
                                      id: r.id,
                                      title: r.title,
                                      prep: String(prepMin ?? 20),
                                      difficulty: r.difficulty || 'Dễ',
                                      ingredients: ingredients.join('\n'),
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                                >
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiDelete(`/community/recipes/${encodeURIComponent(r.id)}`);
                                      toast('Đã xóa công thức của bạn', 'espresso');
                                      await loadRecipes(recipeSearch, recipeFilter);
                                    } catch (e) {
                                      toast((e as Error).message || 'Không xóa được công thức', 'danger');
                                    }
                                  }}
                                  className="px-2.5 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[11.5px] font-semibold text-[var(--tov-danger)] cursor-pointer"
                                >
                                  Xóa
                                </button>
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setTipTarget(r);
                              setTipDone(null);
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold hover:bg-[var(--tov-brand-primary)] hover:text-white transition-colors cursor-pointer"
                          >
                            Tặng thưởng (Sandbox)
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {editingRecipe && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const ings = editingRecipe.ingredients.split('\n').map((s) => s.trim()).filter(Boolean);
                    await apiPatch(`/community/recipes/${encodeURIComponent(editingRecipe.id)}`, {
                      title: editingRecipe.title.trim(),
                      prep_time_minutes: Math.max(1, Number(editingRecipe.prep) || 20),
                      difficulty: editingRecipe.difficulty,
                      ingredients: ings,
                    });
                    toast('Đã cập nhật công thức cộng đồng!', 'herb');
                    setEditingRecipe(null);
                    await loadRecipes(recipeSearch, recipeFilter);
                  } catch (err) {
                    toast((err as Error).message || 'Không cập nhật được công thức', 'danger');
                  }
                }}
                className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/40 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                    CHỈNH SỬA CÔNG THỨC CỦA BẠN
                  </div>
                  <button type="button" onClick={() => setEditingRecipe(null)} className="text-[12px] text-[var(--tov-text-muted)] cursor-pointer">
                    Đóng ✕
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    required
                    value={editingRecipe.title}
                    onChange={(e) => setEditingRecipe({ ...editingRecipe, title: e.target.value })}
                    placeholder="Tên công thức"
                    className="sm:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                  />
                  <input
                    type="number"
                    min={1}
                    value={editingRecipe.prep}
                    onChange={(e) => setEditingRecipe({ ...editingRecipe, prep: e.target.value })}
                    placeholder="Phút"
                    className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                  />
                </div>
                <textarea
                  rows={3}
                  value={editingRecipe.ingredients}
                  onChange={(e) => setEditingRecipe({ ...editingRecipe, ingredients: e.target.value })}
                  placeholder="Nguyên liệu (mỗi dòng 1 mục)"
                  className="w-full p-3 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <button type="submit" className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer">
                  Lưu chỉnh sửa công thức
                </button>
              </form>
            )}

            {tipTarget && (
              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                    VIETQR TIPPING · CHẾ ĐỘ SANDBOX (KHÔNG TRỪ TIỀN THẬT)
                  </div>
                  <h3 className="font-editorial font-semibold text-[20px] text-[var(--tov-text-primary)] mt-0.5">
                    Cảm ơn {tipTarget.author || 'Tác giả'} — {tipTarget.title}
                  </h3>
                  {tipDone && <p className="text-[13px] font-medium text-[var(--tov-herb)] mt-1.5">{tipDone}</p>}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {[10000, 20000, 50000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => sendSandboxTip(tipTarget, amt)}
                      className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer"
                    >
                      Tặng {formatVnd(amt)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setTipTarget(null)}
                    className="px-3 py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-muted)] cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: VERIFIED GPS PLACE REVIEWS (M12 REAL API) */}
      {tab === 'reviews' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[430px_1fr] gap-6 lg:gap-8 items-start">
          {/* Left Sticky Form: Write GPS-Verified Review */}
          <form
            onSubmit={submitGpsReview}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4 lg:sticky lg:top-[84px]"
          >
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                ĐÁNH GIÁ XÁC THỰC GPS TẠI QUÁN · BÁN KÍNH ≤ {maxDistanceM}M
              </div>
              <h2 className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5">
                Chia sẻ trải nghiệm thực tế
              </h2>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                Chọn quán đã xác minh *
              </label>
              <select
                value={selectedPlaceId}
                onChange={(e) => setSelectedPlaceId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
              >
                {places.map((p) => {
                  const pid = p.id || p.place_id || '';
                  return (
                    <option key={pid} value={pid}>
                      {p.name} — {p.address || 'Biên Hòa'}
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedPlace?.menu && selectedPlace.menu.length > 0 && (
              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                  Món bạn đã gọi (tùy chọn)
                </label>
                <select
                  value={reviewDishId}
                  onChange={(e) => setReviewDishId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                >
                  <option value="">Đánh giá chung cả quán</option>
                  {selectedPlace.menu.map((m) => (
                    <option key={m.dish_id} value={m.dish_id}>
                      {m.name} {m.price ? `(${formatVnd(m.price)})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                Số sao trải nghiệm *
              </label>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setReviewRating(s)}
                    className={`flex-1 py-2 rounded-full text-[13px] font-semibold border cursor-pointer transition-colors ${
                      reviewRating >= s
                        ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)]'
                        : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                    }`}
                  >
                    {s} ★
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                Phương thức xác thực GPS
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGpsMode('sandbox')}
                  className={`p-2.5 rounded-[12px] text-left border text-[12px] cursor-pointer ${
                    gpsMode === 'sandbox'
                      ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)] font-semibold'
                      : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                  }`}
                >
                  <div>Check-in tại quán</div>
                  <div className="text-[10.5px] opacity-80">Mô phỏng Sandbox</div>
                </button>
                <button
                  type="button"
                  onClick={() => setGpsMode('real')}
                  className={`p-2.5 rounded-[12px] text-left border text-[12px] cursor-pointer ${
                    gpsMode === 'real'
                      ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)] font-semibold'
                      : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                  }`}
                >
                  <div>GPS trình duyệt</div>
                  <div className="text-[10.5px] opacity-80">Vị trí thực tế ≤ {maxDistanceM}m</div>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                Nhận xét chi tiết *
              </label>
              <textarea
                rows={3}
                required
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder="Hương vị món ăn, độ sạch sẽ, thái độ phục vụ và giá thực tế tại quán..."
                className="w-full p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] focus:border-[var(--tov-brand-primary)] focus:outline-none text-[13.5px]"
              />
            </div>

            <button
              type="submit"
              disabled={reviewBusy || !selectedPlace}
              className="w-full py-3 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white text-[13.5px] font-semibold disabled:opacity-45 cursor-pointer transition-colors"
            >
              {reviewBusy ? 'Đang xác thực tọa độ GPS...' : 'Gửi đánh giá xác thực GPS'}
            </button>

            {reviewMsg && (
              <div
                className={`p-3.5 rounded-[14px] text-[12.5px] leading-relaxed font-medium ${
                  reviewMsg.type === 'ok'
                    ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                    : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                }`}
              >
                {reviewMsg.text}
              </div>
            )}
          </form>

          {/* Right Feed: Selected Place Live Reviews + My Reviews */}
          <div className="space-y-5">
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[var(--tov-border-hairline)]">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-text-muted)]">
                    ĐÁNH GIÁ TẠI QUÁN ĐANG CHỌN
                  </div>
                  <h3 className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5">
                    {selectedPlace?.name || 'Đang tải danh sách quán...'}
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {placeAvgRating != null && (
                    <span className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[13px] font-bold tabular-nums">
                      ★ {placeAvgRating.toFixed(1)} ({placeReviews.length})
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('nearby')}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                  >
                    Xem bản đồ →
                  </button>
                </div>
              </div>

              {reviewsLoading ? (
                <div className="space-y-3">
                  {[0, 1].map((i) => (
                    <div key={i} className="h-[104px] rounded-[16px] bg-[var(--tov-bg-elevated)] animate-pulse" />
                  ))}
                </div>
              ) : placeReviews.length === 0 ? (
                <div className="p-6 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-center text-[13.5px] text-[var(--tov-text-muted)]">
                  Chưa có đánh giá nào cho quán này — hãy viết đánh giá xác thực GPS đầu tiên!
                </div>
              ) : (
                <div className="space-y-3">
                  {placeReviews.map((rv) => (
                    <div
                      key={rv.id}
                      className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[13.5px] text-[var(--tov-text-primary)]">
                            {rv.author_name}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px] font-bold">
                            {rv.rating} ★
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
                            {rv.badge || '✔ Đã ghé quán (GPS)'}
                          </span>
                          {rv.is_demo && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[10px] font-semibold">
                              Dữ liệu demo
                            </span>
                          )}
                        </div>
                        {rv.is_mine && (
                          <button
                            type="button"
                            onClick={() => deleteMyReview(rv.id)}
                            className="text-[11.5px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                      <p className="text-[13.5px] text-[var(--tov-text-secondary)] leading-relaxed">{rv.text}</p>
                      {rv.reply && (
                        <div className="p-3 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]">
                          <span className="font-semibold text-[var(--tov-herb)]">{rv.reply.label || 'Phản hồi của quán'}: </span>
                          <span className="text-[var(--tov-text-secondary)]">{rv.reply.text}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {myReviews.length > 0 && (
              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                  ĐÁNH GIÁ CỦA BẠN ({myReviews.length})
                </div>
                <div className="space-y-2">
                  {myReviews.map((mr) => (
                    <div
                      key={mr.id}
                      className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--tov-text-primary)]">
                          {mr.place_name} · <span className="text-[var(--tov-brand-primary)]">{mr.rating} ★</span>
                        </div>
                        <div className="text-[12.5px] text-[var(--tov-text-secondary)] mt-0.5">{mr.text}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteMyReview(mr.id)}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold text-[var(--tov-text-muted)] hover:text-[var(--tov-brand-primary)] shrink-0 cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: GROUP POLL (M12-S01) */}
      {tab === 'poll' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-6 lg:gap-[32px] items-start">
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                    {activePollId && pollCode ? `PHÒNG #${pollCode} · ĐÃ GỘP LÁ GUARD CẢ NHÓM` : 'BẢN NHÁP PHÒNG BÌNH CHỌN · BẤM TẠO PHÒNG ĐỂ LẤY MÃ MỜI'}
                  </div>
                  {activePollId && pollCode && (
                    <button
                      type="button"
                      onClick={copyPollCode}
                      className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-brand-soft)] hover:text-[var(--tov-brand-primary)] text-[10.5px] font-semibold cursor-pointer"
                    >
                      Chép mã
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={pollTitle}
                  onChange={(e) => setPollTitle(e.target.value)}
                  className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)] bg-transparent focus:outline-none w-full mt-0.5"
                />
              </div>
              <span className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-secondary)] shrink-0">
                {totalVotes} phiếu
              </span>
            </div>

            <div className="space-y-3">
              {options.map((o) => {
                const pct = totalVotes > 0 ? Math.round((o.votes / totalVotes) * 100) : 0;
                return (
                  <div key={o.dish_id} className="relative flex items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(o.blocked)}
                      onClick={() => voteFor(o.dish_id)}
                      className={`flex-1 text-left p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] transition-colors flex items-center gap-4 ${
                        o.blocked ? 'opacity-55 cursor-not-allowed' : 'hover:border-[var(--tov-brand-primary)] cursor-pointer'
                      }`}
                    >
                      <img
                        src={getDishImage(o.img_key, o.dish_id)}
                        alt={o.name}
                        className="w-[64px] h-[64px] rounded-[12px] object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-editorial font-semibold text-[18px] text-[var(--tov-text-primary)] truncate">
                            {o.name}
                          </span>
                          <span className="text-[13px] font-semibold text-[var(--tov-brand-primary)] shrink-0">
                            {o.votes} phiếu ({pct}%)
                          </span>
                        </div>
                        {o.blocked && (
                          <div className="mt-1 text-[11.5px] font-semibold text-[var(--tov-danger)]">
                            Lá Guard chặn: {o.blocked_reason || 'Trùng dị ứng thành viên nhóm'}
                          </div>
                        )}
                        <div className="mt-2 h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                          <div className="h-full rounded-full bg-[var(--tov-brand-primary)] transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </button>
                    {!activePollId && options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setOptions((prev) => prev.filter((x) => x.dish_id !== o.dish_id))}
                        title="Bỏ món khỏi nháp"
                        className="px-2.5 py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] text-[12px] font-bold cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {!activePollId && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={newPollDish}
                  onChange={(e) => setNewPollDish(e.target.value)}
                  placeholder="Tìm món thật từ kho để thêm vào phòng bình chọn (tối đa 6 món)..."
                  className="w-full px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                {filteredPollCandidates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {filteredPollCandidates.map((cand) => (
                      <button
                        key={cand.dish_id || cand.id}
                        type="button"
                        disabled={options.length >= 6}
                        onClick={() => addCandidateToPoll(cand)}
                        className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[12px] font-medium cursor-pointer disabled:opacity-45"
                      >
                        + {cand.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={createRealPoll}
                className="px-5 py-3 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
              >
                Tạo phòng mới & Lấy mã mời
              </button>
              {activePollId && !pollClosed && (
                <button
                  type="button"
                  onClick={closeRealPoll}
                  className="px-4 py-3 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] font-semibold cursor-pointer"
                >
                  Chốt kết quả phòng
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('booking')}
                className="px-5 py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
              >
                Đặt bàn cho món dẫn đầu
              </button>
            </div>

            <form onSubmit={joinPollByCode} className="pt-3 border-t border-[var(--tov-border-hairline)] flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Nhập mã phòng bạn bè chia sẻ (vd: BH-204)..."
                className="flex-1 px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-full border border-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer"
              >
                Tham gia
              </button>
            </form>
            {pollNotice && (
              <p className={`text-[12.5px] font-medium ${/không|lỗi|chỉ người tạo|hãy bấm|đã chốt/i.test(pollNotice) ? 'text-[var(--tov-danger)]' : 'text-[var(--tov-herb)]'}`}>
                {pollNotice}
              </p>
            )}
          </div>

          <div className="p-6 rounded-[24px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 space-y-4">
            <div className="flex items-center gap-3">
              <MascotAvatar who="la" size="w-[52px] h-[52px]" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                  BẢO VỆ DỊ ỨNG NHÓM
                </div>
                <h3 className="font-editorial font-semibold text-[21px] text-[var(--tov-text-primary)]">
                  Không ai bị bỏ quên trên bàn ăn
                </h3>
              </div>
            </div>
            <p className="text-[13.5px] text-[var(--tov-text-secondary)] leading-relaxed">
              Khi tạo phòng ăn nhóm, Taste of Vietnam tự động gộp danh sách dị ứng Lá Guard của mọi thành viên tham gia để ẩn toàn bộ món không an toàn trước khi bình chọn.
            </p>
          </div>
        </div>
      )}

      {/* TAB 4: COOKING STREAK & BADGES (M12 REAL API) */}
      {tab === 'streak' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[420px_1fr] gap-6 items-start">
          <div className="p-6 rounded-[26px] bg-[var(--tov-espresso)] text-[#FFFFFF] space-y-4">
            <div className="flex items-center gap-4">
              <MascotAvatar who="bep" size="w-[64px] h-[64px]" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#E86F3E]">
                  CHUỖI BẾP ẤM · {gamification.level_title.toUpperCase()}
                </div>
                <div className="font-editorial font-semibold text-[32px] leading-tight">
                  {gamification.streak_days} ngày liên tiếp
                </div>
              </div>
            </div>
            <p className="text-[13.5px] text-[#CFC5BA]">
              Tổng số bữa đã ghi nhận: <strong className="text-white">{gamification.total_meals} bữa</strong> (Kỷ lục chuỗi dài nhất: <strong className="text-white">{gamification.longest_streak} ngày</strong>). Tiếp tục nấu ăn hoặc check-in quán xác minh để mở khóa thêm huy hiệu.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(gamification.badges.length > 0
              ? gamification.badges
              : [
                  { name: 'Vua Phở Bắc', rule: 'Ăn 3 bữa phở miền Bắc', progress: 0, goal: 3, unlocked: false },
                  { name: 'Thổ Địa Biên Hòa', rule: 'Ăn tại 5 quán khác nhau ở Biên Hòa', progress: 0, goal: 5, unlocked: false },
                  { name: 'Chuỗi 7 ngày', rule: 'Ghi bữa ăn 7 ngày liên tiếp', progress: 0, goal: 7, unlocked: false },
                  { name: 'Đủ vị 3 miền', rule: 'Ăn món của cả 3 miền Bắc – Trung – Nam', progress: 0, goal: 3, unlocked: false },
                ]
            ).map((b) => (
              <div key={b.name} className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                <div className="flex items-center justify-between">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      b.unlocked
                        ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                        : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                    }`}
                  >
                    {b.unlocked ? 'Đã mở khóa' : `${b.progress ?? 0}/${b.goal ?? 1}`}
                  </span>
                  <VnIcon name="sparkles" className="w-4 h-4 text-[var(--tov-brand-primary)]" />
                </div>
                <h3 className="font-editorial font-semibold text-[20px] text-[var(--tov-text-primary)] mt-3">
                  {b.name}
                </h3>
                {b.rule && <p className="text-[13px] text-[var(--tov-text-muted)] mt-1">{b.rule}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
