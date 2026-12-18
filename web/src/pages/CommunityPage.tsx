import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, apiPut, formatVnd, Place } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { compressImageToDataUrl } from '../lib/imageUpload';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';
import { MobileSheet, useBodyScrollLock } from '../components/MobileSheet';
import { GamificationHubWidget } from '../components/GamificationHubWidget';
import { exportOrShareStoryCard } from '../lib/storyCard';

export type CommunityTab = 'poll' | 'kitchen' | 'reviews' | 'streak';

interface CommunityPageProps {
  initialTab?: CommunityTab;
  initialPlaceId?: string;
  initialPollCode?: string;
  onNavigate: (r: RouteId, extra?: { dishId?: string; placeId?: string; tab?: string }) => void;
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
  comments_count?: number;
  tips_received_vnd?: number;
  zero_waste_tag?: string | null;
  ingredients?: string[];
  steps?: string[];
  photo_url?: string | null;
  allergen_tags?: string[];
  img_key?: string;
  is_demo?: boolean;
  liked_by_me?: boolean;
  is_mine?: boolean;
  payout_ready?: boolean;
  confirmed_tip_count?: number;
  profile_warning?: string;
}

interface TipIntentRes {
  tip_id: string;
  recipe_id: string;
  recipe_title?: string;
  author?: string;
  amount_vnd: number;
  status: string;
  sandbox?: boolean;
  note?: string;
  created_at?: string;
  confirmed_at?: string | null;
  vietqr?: {
    sandbox?: boolean;
    qr_image_url?: string | null;
    qr_emvco_raw?: string | null;
    amount_vnd?: number;
    transfer_memo?: string;
    bank_name?: string | null;
    account_name?: string | null;
    account_number?: string | null;
    label?: string;
  } | null;
}

interface PlaceSuggestionItem {
  id: string;
  name: string;
  address: string;
  status: string;
  note?: string;
  review_reason?: string | null;
  created_at?: string;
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
  id?: string;
  dish_id: string;
  name: string;
  votes: number;
  img_key?: string;
  place_id?: string | null;
  place_name?: string | null;
  is_my_vote?: boolean;
  blocked?: boolean;
  blocked_reason?: string;
}

interface PollRoom {
  id?: string;
  code?: string;
  title?: string;
  meal_slot?: string;
  status?: string;
  is_open?: boolean;
  deadline_at?: string | null;
  created_by_me?: boolean;
  is_member?: boolean;
  members_count?: number;
  voted_count?: number;
  members?: Array<{ name: string; voted: boolean; is_me?: boolean }>;
  combined_allergies?: Array<{ tag: string; label: string }>;
  options?: Array<{ id?: string; dish_id?: string; dish_name?: string; name?: string; votes?: number; img_key?: string; place_id?: string | null; place_name?: string | null; is_my_vote?: boolean; blocked?: boolean; blocked_reason?: string }>;
  total_votes?: number;
  leader?: { dish_id?: string; name?: string; votes?: number; place_id?: string | null; place_name?: string | null } | null;
  tie?: boolean;
  my_vote?: string | null;
  share_text?: string;
  is_demo?: boolean;
}

interface PollCandidate {
  id: string;
  dish_id?: string;
  name: string;
  img_key?: string;
}

interface GamificationBadge {
  id?: string;
  icon?: string;
  name: string;
  rule?: string;
  progress?: number;
  goal?: number;
  earned_at?: string | null;
  unlocked: boolean;
}

const DIFFICULTIES = ['Rất dễ', 'Dễ', 'Trung bình', 'Khó'] as const;
const ZERO_WASTE_PRESETS = ['Tận dụng tủ lạnh', 'Cơm nguội', 'Rau củ còn dư', 'Nước hầm xương'];

export function CommunityPage({ initialTab, initialPlaceId, initialPollCode, onNavigate }: CommunityPageProps) {
  const { toast, confirm } = useAppUi();
  const [tab, setTab] = useState<CommunityTab>(initialTab || 'kitchen');

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  // --- TAB 1: GROUP POLL STATE (M12 REAL API) ---
  const [pollsList, setPollsList] = useState<PollRoom[]>([]);
  const [activePollMeta, setActivePollMeta] = useState<PollRoom | null>(null);
  const [activePollId, setActivePollId] = useState<string | null>(null);
  const [pollTitle, setPollTitle] = useState('');
  const [pollSlot, setPollSlot] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>('lunch');
  const [pollDeadlineMin, setPollDeadlineMin] = useState(180);
  const [pollCode, setPollCode] = useState('');
  const [pollClosed, setPollClosed] = useState(false);
  const [newPollDish, setNewPollDish] = useState('');
  const [pollCandidates, setPollCandidates] = useState<PollCandidate[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [pollNotice, setPollNotice] = useState<string | null>(null);
  const [options, setOptions] = useState<PollOption[]>([
    { dish_id: 'DISH-101', name: 'Phở Bò Tái Nạm Hà Nội', votes: 0, img_key: '298' },
    { dish_id: 'DISH-102', name: 'Cơm Tấm Sườn Bì Chả', votes: 0, img_key: '304' },
    { dish_id: 'DISH-103', name: 'Bún Bò Huế O Xuân', votes: 0, img_key: '310' },
  ]);

  // --- TAB 2: CONTRIBUTE RECIPE / CREATIVE KITCHEN STATE (M20) ---
  const [recipes, setRecipes] = useState<CommunityRecipe[]>([]);
  const [recipesLoading, setRecipesLoading] = useState(true);
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipeFilter, setRecipeFilter] = useState<'all' | 'fast' | 'zero_waste'>('all');
  const [recipeSort, setRecipeSort] = useState<'newest' | 'likes' | 'fast' | 'tips'>('newest');
  const [hiddenByProfile, setHiddenByProfile] = useState(0);
  const [appliedAllergies, setAppliedAllergies] = useState<string[]>([]);
  const [expandedRecipeId, setExpandedRecipeId] = useState<string | null>(null);
  const [detailRecipe, setDetailRecipe] = useState<CommunityRecipe | null>(null);
  const [recipeComments, setRecipeComments] = useState<Array<{ id: string; author: string; text: string; created_at?: string; is_mine?: boolean }>>([]);
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [speakingRecipe, setSpeakingRecipe] = useState(false);
  const [mobileFormOpen, setMobileFormOpen] = useState(false);
  const [mobileReviewFormOpen, setMobileReviewFormOpen] = useState(false);

  const [newRecipeTitle, setNewRecipeTitle] = useState('');
  const [newRecipePrep, setNewRecipePrep] = useState('25');
  const [newRecipeDiff, setNewRecipeDiff] = useState<(typeof DIFFICULTIES)[number]>('Dễ');
  const [newRecipeCalories, setNewRecipeCalories] = useState('');
  const [newRecipeTag, setNewRecipeTag] = useState('');
  const [newRecipeIngredients, setNewRecipeIngredients] = useState('');
  const [newRecipeSteps, setNewRecipeSteps] = useState('');
  const [newRecipePhoto, setNewRecipePhoto] = useState<string | null>(null);
  const [recipeBusy, setRecipeBusy] = useState(false);
  const [recipeNotice, setRecipeNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [tipTarget, setTipTarget] = useState<CommunityRecipe | null>(null);
  useBodyScrollLock(Boolean(tipTarget));
  const [activeTipIntent, setActiveTipIntent] = useState<TipIntentRes | null>(null);
  const [tipBusy, setTipBusy] = useState(false);
  const [tipDone, setTipDone] = useState<string | null>(null);
  const [myTipsOpen, setMyTipsOpen] = useState(false);
  const [myTips, setMyTips] = useState<TipIntentRes[]>([]);
  const [editingRecipe, setEditingRecipe] = useState<{
    id: string;
    title: string;
    prep: string;
    difficulty: string;
    calories: string;
    zero_waste_tag: string;
    ingredients: string;
    steps: string;
  } | null>(null);

  // Author VietQR Payout Account (M20)
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutBanks, setPayoutBanks] = useState<Record<string, string>>({});
  const [payoutCurrent, setPayoutCurrent] = useState<{ bank_name?: string; account_number_masked?: string; account_name?: string } | null>(null);
  const [payoutBin, setPayoutBin] = useState('970436');
  const [payoutAcc, setPayoutAcc] = useState('');
  const [payoutName, setPayoutName] = useState('');
  const [payoutMsg, setPayoutMsg] = useState<string | null>(null);

  // --- TAB 3: GPS-VERIFIED PLACE REVIEWS & PLACE SUGGESTION STATE (M12) ---
  const [places, setPlaces] = useState<PlaceOption[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>(initialPlaceId || '');
  const [placeReviews, setPlaceReviews] = useState<GpsReview[]>([]);
  const [placeAvgRating, setPlaceAvgRating] = useState<number | null>(null);
  const [maxDistanceM, setMaxDistanceM] = useState<number>(500);
  const [starFilter, setStarFilter] = useState<number>(0);
  const [myReviews, setMyReviews] = useState<GpsReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [editingReview, setEditingReview] = useState<{ id: string; rating: number; text: string } | null>(null);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewDishId, setReviewDishId] = useState('');
  const [gpsMode, setGpsMode] = useState<'sandbox' | 'real'>('real');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Consumer Place Contribution ("Đóng góp quán mới")
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [sugName, setSugName] = useState('');
  const [sugAddress, setSugAddress] = useState('');
  const [sugPhone, setSugPhone] = useState('');
  const [sugDishes, setSugDishes] = useState('');
  const [sugPrice, setSugPrice] = useState('');
  const [sugHours, setSugHours] = useState('');
  const [sugMapsUrl, setSugMapsUrl] = useState('');
  const [sugNote, setSugNote] = useState('');
  const [sugBusy, setSugBusy] = useState(false);
  const [sugMsg, setSugMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [mySuggestions, setMySuggestions] = useState<PlaceSuggestionItem[]>([]);

  // --- TAB 4: STREAK & BADGES STATE (M12) ---
  const [gamification, setGamification] = useState<{
    streak_days: number;
    longest_streak: number;
    streak_alive_today: boolean;
    total_meals: number;
    distinct_dishes: number;
    level: number;
    next_level_in: number;
    level_title: string;
    week: { meals: number; spent_vnd: number };
    earned_count: number;
    badges: GamificationBadge[];
  }>({
    streak_days: 0,
    longest_streak: 0,
    streak_alive_today: false,
    total_meals: 0,
    distinct_dishes: 0,
    level: 1,
    next_level_in: 5,
    level_title: 'Thực khách mới cấp 1',
    week: { meals: 0, spent_vnd: 0 },
    earned_count: 0,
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

    apiGet<{ items?: PlaceOption[]; places?: PlaceOption[] }>('/places?limit=40&open_only=false')
      .then((res) => {
        const list = res.items || res.places || [];
        setPlaces(list);
        if (list[0]) {
          const matched = initialPlaceId && list.find((p) => (p.id || p.place_id) === initialPlaceId);
          const firstId = matched ? (matched.id || matched.place_id || '') : (list[0].id || list[0].place_id || '');
          setSelectedPlaceId((cur) => cur || firstId);
        }
      })
      .catch(() => {});

    apiGet<{ items?: PlaceSuggestionItem[] }>('/community/place-suggestions/mine')
      .then((res) => setMySuggestions(res.items || []))
      .catch(() => {});

    apiGet<{ items?: TipIntentRes[] }>('/community/tips')
      .then((res) => setMyTips(res.items || []))
      .catch(() => {});

    apiGet<{
      current_streak_days?: number;
      longest_streak_days?: number;
      streak_alive_today?: boolean;
      total_meals?: number;
      distinct_dishes?: number;
      level?: number;
      next_level_in?: number;
      level_title?: string;
      week?: { meals?: number; spent_vnd?: number };
      earned_count?: number;
      badges?: Array<{
        id?: string;
        icon?: string;
        name?: string;
        title?: string;
        rule?: string;
        progress?: number;
        goal?: number;
        earned?: boolean;
        earned_at?: string | null;
        unlocked?: boolean;
      }>;
    }>('/me/gamification')
      .then((g) => {
        if (!g) return;
        setGamification({
          streak_days: g.current_streak_days ?? 0,
          longest_streak: g.longest_streak_days ?? 0,
          streak_alive_today: Boolean(g.streak_alive_today),
          total_meals: g.total_meals ?? 0,
          distinct_dishes: g.distinct_dishes ?? 0,
          level: g.level ?? 1,
          next_level_in: g.next_level_in ?? 5,
          level_title: g.level_title || 'Thực khách mới cấp 1',
          week: { meals: g.week?.meals ?? 0, spent_vnd: g.week?.spent_vnd ?? 0 },
          earned_count: g.earned_count ?? 0,
          badges: (g.badges || []).map((b) => ({
            id: b.id,
            icon: b.icon,
            name: b.title || b.name || 'Huy hiệu',
            rule: b.rule,
            progress: b.progress,
            goal: b.goal,
            earned_at: b.earned_at || null,
            unlocked: Boolean(b.unlocked ?? b.earned),
          })),
        });
      })
      .catch(() => {});
  }, [initialPlaceId]);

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

  const hydratePoll = useCallback((p: PollRoom) => {
    if (!p) return;
    setActivePollMeta(p);
    if (p.id) setActivePollId(p.id);
    if (p.code) setPollCode(p.code);
    if (p.title) setPollTitle(p.title);
    setPollClosed(p.status === 'closed' || p.is_open === false);
    if (Array.isArray(p.options) && p.options.length) {
      setOptions(
        p.options.map((o) => ({
          id: o.id,
          dish_id: o.dish_id || o.id || '',
          name: o.dish_name || o.name || 'Món Việt',
          votes: Number(o.votes || 0),
          img_key: o.img_key,
          place_id: o.place_id || null,
          place_name: o.place_name || null,
          is_my_vote: Boolean(o.is_my_vote),
          blocked: Boolean(o.blocked),
          blocked_reason: o.blocked_reason,
        }))
      );
    }
  }, []);

  const refreshPolls = useCallback(async (selectId?: string) => {
    try {
      const r = await apiGet<{ items?: PollRoom[] }>('/polls');
      const items = r.items || [];
      setPollsList(items);
      if (selectId) {
        const picked = items.find((x) => x.id === selectId);
        if (picked) hydratePoll(picked);
      } else if (items[0]) {
        hydratePoll(items[0]);
      }
    } catch {
      // ignore
    }
  }, [hydratePoll]);

  useEffect(() => {
    refreshPolls();
  }, [refreshPolls]);

  useEffect(() => {
    apiGet<{ items?: PollCandidate[]; candidates?: PollCandidate[] }>(`/polls/candidates?meal_slot=${encodeURIComponent(pollSlot)}`)
      .then((r) => {
        const list = r.items || r.candidates || [];
        const applyCandidates = (cands: PollCandidate[]) => {
          setPollCandidates(cands);
          // Refresh draft options when user changes meal_slot before creating a room
          if (!activePollId && cands.length >= 2) {
            setOptions(
              cands.slice(0, 3).map((c) => ({
                dish_id: c.dish_id || c.id,
                name: c.name,
                votes: 0,
                img_key: c.img_key,
              }))
            );
          }
        };
        if (list.length) {
          applyCandidates(list);
          return;
        }
        return apiGet<{ items?: PollCandidate[]; dishes?: PollCandidate[] }>('/dishes?limit=40').then((d) => {
          applyCandidates(d.items || d.dishes || []);
        });
      })
      .catch(() => {
        apiGet<{ items?: PollCandidate[]; dishes?: PollCandidate[] }>('/dishes?limit=40')
          .then((d) => setPollCandidates(d.items || d.dishes || []))
          .catch(() => {});
      });
  }, [pollSlot, activePollId]);

  // Auto-join shared poll invite URL (/v2/community?tab=poll&code=XXXXXX)
  const autoJoinedCodeRef = React.useRef<string | null>(null);
  useEffect(() => {
    const code = (initialPollCode || '').trim().toUpperCase();
    if (!code || autoJoinedCodeRef.current === code) return;
    autoJoinedCodeRef.current = code;
    setTab('poll');
    apiPost<{
      id?: string;
      code?: string;
      title?: string;
      status?: string;
      options?: Array<{ id?: string; dish_id?: string; dish_name?: string; name?: string; votes?: number; img_key?: string }>;
    }>('/polls/join', { code })
      .then((joined) => {
        hydratePoll(joined);
        setPollNotice(`Đã tự động tham gia phòng mời #${joined.code || code} và gộp Lá Guard dị ứng của bạn.`);
        toast(`Đã tham gia phòng nhóm #${joined.code || code}!`, 'herb');
      })
      .catch(() => {
        setJoinCode(code);
        setPollNotice(`Sẵn sàng tham gia mã phòng #${code} — bấm "Vào phòng" bên dưới.`);
      });
  }, [initialPollCode]);

  const startNewPollDraft = () => {
    setActivePollId(null);
    setActivePollMeta(null);
    setPollCode('');
    setPollClosed(false);
    setPollTitle('Trưa nay nhóm mình ăn gì?');
    setPollNotice(null);
    const seedOpts = pollCandidates.slice(0, 3).map((c) => ({
      dish_id: c.dish_id || c.id,
      name: c.name,
      votes: 0,
      img_key: c.img_key,
    }));
    if (seedOpts.length >= 2) setOptions(seedOpts);
  };

  const joinCurrentPoll = async () => {
    if (!pollCode) return;
    try {
      const joined = await apiPost<PollRoom>('/polls/join', { code: pollCode });
      hydratePoll(joined);
      refreshPolls(joined.id);
      setPollNotice(`Đã tham gia phòng #${joined.code || pollCode} và tự động gộp Lá Guard dị ứng của bạn!`);
      toast(`Đã vào phòng #${joined.code || pollCode}`, 'herb');
    } catch (err) {
      setPollNotice((err as Error).message || 'Không thể tham gia phòng lúc này.');
    }
  };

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
      const candidateIdSet = new Set(pollCandidates.map((c) => c.dish_id || c.id));
      const safePicked = options
        .filter((o) => !o.blocked)
        .map((o) => o.dish_id)
        .filter((id) => /^DISH-/.test(id) && (candidateIdSet.size === 0 || candidateIdSet.has(id)));
      const payload: Record<string, unknown> = {
        title: pollTitle.trim() || 'Hôm nay nhóm ăn gì?',
        meal_slot: pollSlot,
        deadline_minutes: pollDeadlineMin,
      };
      if (safePicked.length >= 2) payload.dish_ids = safePicked.slice(0, 6);
      const r = await apiPost<PollRoom>('/polls', payload);
      hydratePoll(r);
      refreshPolls(r.id);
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

  const copyPollCode = async () => {
    const base = typeof window !== 'undefined' ? window.location.origin : '';
    const inviteUrl = `${base}/v2/community?tab=poll&code=${encodeURIComponent(pollCode)}`;
    const shareText = `Mời bạn bình chọn món ăn nhóm "${pollTitle || 'Hôm nay ăn gì?'}" (Mã #${pollCode}):\n${inviteUrl}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && window.innerWidth < 768) {
        await navigator.share({ title: `Bình chọn ăn nhóm #${pollCode}`, text: shareText, url: inviteUrl });
        return;
      }
      await navigator.clipboard.writeText(inviteUrl);
      toast(`Đã chép link mời phòng #${pollCode} — dán vào Zalo cho cả nhóm bấm vào là bình chọn ngay!`, 'herb');
    } catch {
      toast(`Mã phòng #${pollCode} — gửi cho bạn bè để cùng bình chọn!`, 'espresso');
    }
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

    const stepLines = newRecipeSteps
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const payload: Record<string, unknown> = {
      title,
      ingredients: lines,
      steps: stepLines,
      prep_time_minutes: prep,
      difficulty: newRecipeDiff,
    };
    if (newRecipePhoto) {
      payload.photo_url = newRecipePhoto;
    }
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
      setNewRecipeSteps('');
      setNewRecipePhoto(null);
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
    try {
      const res = recipe.liked_by_me
        ? await apiDelete<{ likes_count: number; liked_by_me: boolean }>(`/community/recipes/${encodeURIComponent(recipe.id)}/like`)
        : await apiPost<{ likes_count: number; liked_by_me: boolean }>(`/community/recipes/${encodeURIComponent(recipe.id)}/like`, {});
      setRecipes((prev) =>
        prev.map((item) =>
          item.id === recipe.id
            ? { ...item, likes_count: res.likes_count, liked_by_me: res.liked_by_me }
            : item
        )
      );
      toast(res.liked_by_me ? `Đã yêu thích "${recipe.title}"` : `Đã bỏ thích "${recipe.title}"`, res.liked_by_me ? 'herb' : 'espresso');
    } catch (err) {
      toast((err as Error).message || 'Không thể cập nhật lượt thích', 'espresso');
    }
  };

  const createTipIntent = async (recipe: CommunityRecipe, amount: number) => {
    setTipBusy(true);
    setTipDone(null);
    setActiveTipIntent(null);
    try {
      const intent = await apiPost<TipIntentRes>(
        `/community/recipes/${encodeURIComponent(recipe.id)}/tip-intent`,
        { amount_vnd: amount }
      );
      setActiveTipIntent(intent);
      setTipDone(intent.note || null);
      apiGet<{ items?: TipIntentRes[] }>('/community/tips')
        .then((res) => setMyTips(res.items || []))
        .catch(() => {});
      toast(
        intent.sandbox
          ? `Đã tạo mã VietQR Sandbox ${formatVnd(amount)} (chưa chuyển tiền thật)`
          : `Đã sinh mã VietQR ${formatVnd(amount)} chuyển thẳng cho ${recipe.author || 'tác giả'}`,
        'herb'
      );
    } catch (err) {
      setTipDone((err as Error).message || 'Không thể tạo mã ủng hộ VietQR lúc này.');
    } finally {
      setTipBusy(false);
    }
  };

  const confirmRealTip = async () => {
    if (!activeTipIntent?.tip_id || activeTipIntent.sandbox) return;
    setTipBusy(true);
    try {
      const confirmed = await apiPost<TipIntentRes & { total_tips_vnd?: number }>(
        `/community/tips/${encodeURIComponent(activeTipIntent.tip_id)}/confirm`,
        {}
      );
      setActiveTipIntent(confirmed);
      setTipDone(confirmed.note || 'Đã ghi nhận bạn tự xác nhận chuyển khoản VietQR tới tác giả.');
      setRecipes((prev) =>
        prev.map((item) =>
          item.id === activeTipIntent.recipe_id
            ? { ...item, tips_received_vnd: confirmed.total_tips_vnd ?? (item.tips_received_vnd || 0) + activeTipIntent.amount_vnd }
            : item
        )
      );
      apiGet<{ items?: TipIntentRes[] }>('/community/tips')
        .then((res) => setMyTips(res.items || []))
        .catch(() => {});
      toast('Đã xác nhận ủng hộ tác giả!', 'herb');
    } catch (err) {
      setTipDone((err as Error).message || 'Không thể xác nhận lượt ủng hộ lúc này.');
    } finally {
      setTipBusy(false);
    }
  };

  const openRecipeDetail = async (recipe: CommunityRecipe) => {
    setDetailRecipe(recipe);
    setRecipeComments([]);
    setCommentText('');
    try {
      const [full, cRes] = await Promise.all([
        apiGet<CommunityRecipe>(`/community/recipes/${encodeURIComponent(recipe.id)}`).catch(() => null),
        apiGet<{ items?: Array<{ id: string; author: string; text: string; created_at?: string; is_mine?: boolean }> }>(
          `/community/recipes/${encodeURIComponent(recipe.id)}/comments`
        ).catch(() => ({ items: [] })),
      ]);
      if (full?.id) setDetailRecipe({ ...recipe, ...full });
      setRecipeComments(cRes.items || []);
    } catch {
      // keep card snapshot
    }
  };

  const submitRecipeComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailRecipe || commentText.trim().length < 2 || commentBusy) return;
    setCommentBusy(true);
    try {
      const created = await apiPost<{ id: string; author: string; text: string; created_at?: string; is_mine?: boolean }>(
        `/community/recipes/${encodeURIComponent(detailRecipe.id)}/comments`,
        { text: commentText.trim() }
      );
      setRecipeComments((prev) => [created, ...prev]);
      setRecipes((prev) =>
        prev.map((x) => (x.id === detailRecipe.id ? { ...x, comments_count: (x.comments_count || 0) + 1 } : x))
      );
      setCommentText('');
      toast('Đã đăng bình luận chia sẻ kinh nghiệm nấu!', 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không gửi được bình luận lúc này', 'danger');
    } finally {
      setCommentBusy(false);
    }
  };

  const toggleSpeakCommunityRecipe = (r: CommunityRecipe) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      toast('Trình duyệt không hỗ trợ đọc giọng nói', 'espresso');
      return;
    }
    if (speakingRecipe) {
      window.speechSynthesis.cancel();
      setSpeakingRecipe(false);
      return;
    }
    const ingList = (r.ingredients || []).slice(0, 8).join(', ');
    const stepList = (r.steps || []).map((s, i) => `Bước ${i + 1}: ${s}`).join('. ');
    const script = `Tóm tắt nhanh món ${r.title}, thời gian ${r.prep_time_minutes ?? 20} phút. Nguyên liệu gồm: ${ingList}. ${stepList || 'Chuẩn bị đầy đủ nguyên liệu và nêm nếm vừa ăn.'}`;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(script);
    u.lang = 'vi-VN';
    u.rate = 1.0;
    u.onend = () => setSpeakingRecipe(false);
    u.onerror = () => setSpeakingRecipe(false);
    setSpeakingRecipe(true);
    window.speechSynthesis.speak(u);
  };

  const submitPlaceSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSugMsg(null);
    if (sugName.trim().length < 2 || sugAddress.trim().length < 5) {
      setSugMsg({ type: 'err', text: 'Vui lòng nhập tên quán (≥2 ký tự) và địa chỉ rõ ràng (≥5 ký tự).' });
      return;
    }
    setSugBusy(true);
    try {
      const res = await apiPost<{
        id: string;
        message?: string;
        duplicate_warning?: string | { id?: string; name?: string; similarity?: number } | null;
      }>(
        '/community/place-suggestions',
        {
          name: sugName.trim(),
          address: sugAddress.trim(),
          phone: sugPhone.trim() || undefined,
          signature_dishes: sugDishes.trim() || undefined,
          price_range: sugPrice.trim() || undefined,
          hours: sugHours.trim() || undefined,
          maps_url: sugMapsUrl.trim() || undefined,
          note: sugNote.trim() || undefined,
        }
      );
      setSugName('');
      setSugAddress('');
      setSugPhone('');
      setSugDishes('');
      setSugPrice('');
      setSugHours('');
      setSugMapsUrl('');
      setSugNote('');
      const dupNote =
        res.duplicate_warning && typeof res.duplicate_warning === 'object'
          ? ` (Lưu ý: có thể trùng với "${res.duplicate_warning.name || res.duplicate_warning.id}")`
          : typeof res.duplicate_warning === 'string' && res.duplicate_warning
            ? ` (${res.duplicate_warning})`
            : '';
      setSugMsg({
        type: 'ok',
        text: `${res.message || 'Đã gửi đóng góp quán mới lên Admin CMS duyệt!'}${dupNote}`,
      });
      toast('Đã gửi đề xuất quán ngon tới Admin kiểm duyệt!', 'herb');
      apiGet<{ items?: PlaceSuggestionItem[] }>('/community/place-suggestions/mine')
        .then((r) => setMySuggestions(r.items || []))
        .catch(() => {});
    } catch (err) {
      setSugMsg({ type: 'err', text: (err as Error).message || 'Không gửi được đề xuất quán lúc này.' });
    } finally {
      setSugBusy(false);
    }
  };

  const saveEditedReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReview || editingReview.text.trim().length < 3) return;
    try {
      await apiPatch(`/reviews/${encodeURIComponent(editingReview.id)}`, {
        rating: editingReview.rating,
        text: editingReview.text.trim(),
      });
      toast('Đã cập nhật đánh giá của bạn!', 'herb');
      setEditingReview(null);
      if (selectedPlaceId) await loadPlaceReviews(selectedPlaceId);
    } catch (err) {
      toast((err as Error).message || 'Không cập nhật được đánh giá', 'danger');
    }
  };

  const sortedRecipes = useMemo(() => {
    const list = [...recipes];
    if (recipeSort === 'likes') return list.sort((a, b) => (b.likes_count ?? b.likes ?? 0) - (a.likes_count ?? a.likes ?? 0));
    if (recipeSort === 'fast') return list.sort((a, b) => (a.prep_time_minutes ?? a.prep_minutes ?? 999) - (b.prep_time_minutes ?? b.prep_minutes ?? 999));
    if (recipeSort === 'tips') return list.sort((a, b) => (b.tips_received_vnd ?? 0) - (a.tips_received_vnd ?? 0));
    return list;
  }, [recipes, recipeSort]);

  const ratingDistribution = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0];
    placeReviews.forEach((rv) => {
      const r = Math.max(1, Math.min(5, Math.round(rv.rating || 5)));
      counts[r] += 1;
    });
    return [5, 4, 3, 2, 1].map((star) => ({
      star,
      count: counts[star],
      pct: placeReviews.length ? Math.round((counts[star] / placeReviews.length) * 100) : 0,
    }));
  }, [placeReviews]);

  const filteredPlaceReviews = useMemo(() => {
    if (starFilter === 0) return placeReviews;
    if (starFilter === 3) return placeReviews.filter((r) => r.rating <= 3);
    return placeReviews.filter((r) => r.rating === starFilter);
  }, [placeReviews, starFilter]);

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
        ...(gpsMode === 'sandbox' ? { sandbox_checkin: true } : {}),
      };
      if (reviewDishId) payload.dish_id = reviewDishId;

      const created = await apiPost<GpsReview & { place_avg_rating?: number; badge?: string }>(`/places/${encodeURIComponent(pid)}/reviews`, payload);
      setReviewText('');
      setReviewDishId('');
      setReviewMsg({
        type: 'ok',
        text: `Đã đăng đánh giá ${reviewRating} ★ (${created.badge || (gpsMode === 'sandbox' ? 'Chế độ thử nghiệm Sandbox' : '✔ Đã ghé quán (GPS)')}) cho ${selectedPlace.name}!`,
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
    const ok = await confirm({
      title: 'Xóa đánh giá quán này?',
      message: 'Đánh giá của bạn sẽ bị gỡ khỏi quán và điểm trung bình quán sẽ được tính lại.',
      confirmLabel: 'Xóa đánh giá',
    });
    if (!ok) return;
    try {
      await apiDelete(`/reviews/${encodeURIComponent(reviewId)}`);
      toast('Đã xóa đánh giá của bạn', 'espresso');
      if (selectedPlaceId) await loadPlaceReviews(selectedPlaceId);
    } catch (err) {
      toast((err as Error).message || 'Không thể xóa đánh giá', 'espresso');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-10 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 lg:gap-4 pb-3.5 lg:pb-6 border-b border-[var(--tov-border-hairline)]">
        <div className="hidden lg:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            CỘNG ĐỒNG · ĐÓNG GÓP CÔNG THỨC · ĐÁNH GIÁ XÁC THỰC
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] text-[var(--tov-text-primary)] mt-1">
            Bếp Cộng Đồng & Đánh Giá
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Đóng góp công thức gia đình có lọc dị ứng Lá Guard, đánh giá quán xác thực GPS, bình chọn ăn nhóm và tích chuỗi ngày bếp ấm.
          </p>
        </div>

        <div className="grid grid-cols-4 sm:flex sm:flex-wrap gap-1.5 sm:gap-2 w-full sm:w-auto">
          {(
            [
              ['kitchen', '🍳 Bếp', '🍳 Công thức'],
              ['reviews', '⭐ Quán', '⭐ Đánh giá GPS'],
              ['poll', '🗳 Nhóm', '🗳 Ăn nhóm'],
              ['streak', '🔥 Chuỗi', '🔥 Chuỗi & Huy hiệu'],
            ] as const
          ).map(([id, mobLbl, deskLbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-1.5 sm:px-4 py-2 sm:py-2.5 rounded-full text-[11.5px] sm:text-[13px] border cursor-pointer transition-colors text-center truncate ${
                tab === id
                  ? 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-transparent font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
              }`}
            >
              <span className="sm:hidden">{mobLbl}</span>
              <span className="hidden sm:inline">{deskLbl}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: CONTRIBUTE RECIPE & CREATIVE KITCHEN (M20 REAL API) */}
      {tab === 'kitchen' && (
        <div className="mt-4 lg:mt-6 grid grid-cols-1 lg:grid-cols-[410px_1fr] gap-5 lg:gap-8 items-start">
          {/* Mobile Feed-First Toggle Button so recipes appear immediately above the fold */}
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobileFormOpen((v) => !v)}
              className={`w-full py-3 px-4 rounded-[16px] text-[13.5px] font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                mobileFormOpen
                  ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] border border-[var(--tov-border-hairline)]'
                  : 'bg-[var(--tov-brand-primary)] text-white shadow-xs'
              }`}
            >
              <span>{mobileFormOpen ? 'Thu gọn biểu mẫu đăng công thức' : '+ Đóng góp công thức gia đình mới'}</span>
              <span>{mobileFormOpen ? '✕' : '→'}</span>
            </button>
          </div>

          {/* Left Sticky Form: Contribute New Recipe */}
          <form
            onSubmit={submitCommunityRecipe}
            className={`${mobileFormOpen ? 'block' : 'hidden lg:block'} p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4 lg:sticky lg:top-[84px]`}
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

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                Các bước thực hiện (mỗi dòng 1 bước — tùy chọn)
              </label>
              <textarea
                rows={3}
                value={newRecipeSteps}
                onChange={(e) => setNewRecipeSteps(e.target.value)}
                placeholder={'1. Rửa sạch cá với muối, cắt lát vừa ăn\n2. Phi thơm tỏi, cho cà chua và thơm vào xào\n3. Đổ 1 lít nước sôi, thả cá và rau, nêm vừa miệng'}
                className="w-full p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] focus:border-[var(--tov-brand-primary)] focus:outline-none text-[13px] leading-relaxed"
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Chọn nhanh nhãn Zero-Waste:</div>
              <div className="flex flex-wrap gap-1.5">
                {ZERO_WASTE_PRESETS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setNewRecipeTag((prev) => (prev === tag ? '' : tag))}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                      newRecipeTag === tag
                        ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]'
                        : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    {newRecipeTag === tag ? '✓ ' : '+ '}{tag}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer">
                📷 {newRecipePhoto ? 'Đổi ảnh thành phẩm' : 'Thêm ảnh thành phẩm (tùy chọn)'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    try {
                      const dataUrl = await compressImageToDataUrl(f, { maxDim: 900, quality: 0.8, maxBytes: 420_000 });
                      setNewRecipePhoto(dataUrl);
                      toast('Đã đính kèm ảnh thành phẩm!', 'herb');
                    } catch (err) {
                      toast((err as Error).message || 'Không nén được ảnh', 'danger');
                    }
                  }}
                />
              </label>
              {newRecipePhoto && (
                <div className="flex items-center gap-2">
                  <img src={newRecipePhoto} alt="Xem trước món" className="w-10 h-10 rounded-[10px] object-cover border border-[var(--tov-border-hairline)]" />
                  <button type="button" onClick={() => setNewRecipePhoto(null)} className="text-[11.5px] font-semibold text-[var(--tov-danger)] cursor-pointer">
                    Gỡ ảnh
                  </button>
                </div>
              )}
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
              <div className="flex flex-wrap items-center gap-1.5">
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
                <select
                  value={recipeSort}
                  onChange={(e) => setRecipeSort(e.target.value as 'newest' | 'likes' | 'fast' | 'tips')}
                  aria-label="Sắp xếp công thức"
                  className="px-3 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-text-secondary)]"
                >
                  <option value="newest">Sắp xếp: Mới nhất</option>
                  <option value="likes">Nhiều lượt thích nhất</option>
                  <option value="fast">Nấu nhanh nhất</option>
                  <option value="tips">Ủng hộ nhiều nhất</option>
                </select>
                {myTips.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMyTipsOpen((v) => !v)}
                    className="px-3 py-2 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer"
                  >
                    Lịch sử ủng hộ ({myTips.length})
                  </button>
                )}
              </div>
            </div>

            {myTipsOpen && (
              <div className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-[11.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-herb)]">
                    LỊCH SỬ ỦNG HỘ VIETQR CỦA BẠN ({myTips.length})
                  </div>
                  <button type="button" onClick={() => setMyTipsOpen(false)} className="text-[12px] text-[var(--tov-text-muted)] cursor-pointer">
                    Đóng ✕
                  </button>
                </div>
                <div className="divide-y divide-[var(--tov-border-hairline)] text-[12.5px]">
                  {myTips.slice(0, 10).map((tp) => (
                    <div key={tp.tip_id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold">{tp.recipe_title || tp.recipe_id}</span>
                        <span className="text-[var(--tov-text-muted)] ml-1.5">· {tp.author}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <strong className="tabular-nums text-[var(--tov-brand-primary)]">{formatVnd(tp.amount_vnd)}</strong>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] font-semibold">
                          {tp.sandbox ? 'Sandbox' : tp.status === 'CONFIRMED_BY_TIPPER' ? 'Đã tự xác nhận' : 'Chờ chuyển'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
                {sortedRecipes.map((r) => {
                  const expanded = expandedRecipeId === r.id;
                  const prepMin = r.prep_time_minutes ?? r.prep_minutes;
                  const likeCount = r.likes_count ?? r.likes ?? 0;
                  const ingredients = Array.isArray(r.ingredients) ? r.ingredients : [];
                  const steps = Array.isArray(r.steps) ? r.steps : [];
                  return (
                    <article
                      key={r.id}
                      className="rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] overflow-hidden flex flex-col"
                    >
                      {r.photo_url && (
                        <img
                          src={r.photo_url}
                          alt={r.title}
                          className="w-full h-40 object-cover bg-[var(--tov-bg-elevated)]"
                        />
                      )}
                      <div className="p-5 flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--tov-brand-primary)]">
                            {r.author || r.author_name || 'Đầu bếp cộng đồng'}
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {r.is_mine && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-bold">
                                Của bạn
                              </span>
                            )}
                            {r.payout_ready && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-semibold">
                                VietQR trực tiếp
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

                        <button
                          type="button"
                          onClick={() => openRecipeDetail(r)}
                          className="text-left font-editorial font-semibold text-[19px] leading-[25px] text-[var(--tov-text-primary)] hover:text-[var(--tov-brand-primary)] transition-colors mt-1.5 cursor-pointer"
                        >
                          {r.title}
                        </button>

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[var(--tov-text-muted)]">
                          {prepMin != null && <span>⏱ {prepMin} phút</span>}
                          {r.difficulty && <span>· {r.difficulty}</span>}
                          {r.calories != null && <span>· {r.calories} kcal</span>}
                          {steps.length > 0 && <span>· {steps.length} bước</span>}
                          {(r.tips_received_vnd ?? 0) > 0 && (
                            <span className="text-[var(--tov-herb)] font-semibold">· Ủng hộ {formatVnd(r.tips_received_vnd)}</span>
                          )}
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

                        <div className="mt-4 pt-3 border-t border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => likeRecipe(r)}
                              className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                                r.liked_by_me
                                  ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                                  : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)]'
                              }`}
                            >
                              <span>{r.liked_by_me ? '♥' : '♡'}</span>
                              <span className="tabular-nums">{likeCount}</span>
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
                                      calories: r.calories != null ? String(r.calories) : '',
                                      zero_waste_tag: r.zero_waste_tag || '',
                                      ingredients: ingredients.join('\n'),
                                      steps: steps.join('\n'),
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                                >
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ok = await confirm({
                                      title: `Xóa công thức "${r.title}"?`,
                                      message: 'Công thức cùng toàn bộ bình luận và lượt thích sẽ bị xóa vĩnh viễn.',
                                      confirmLabel: 'Xóa công thức',
                                    });
                                    if (!ok) return;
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

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openRecipeDetail(r)}
                              className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                            >
                              Chi tiết{typeof r.comments_count === 'number' && r.comments_count > 0 ? ` · 💬 ${r.comments_count}` : ''}
                            </button>
                            {!r.is_mine && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTipTarget(r);
                                  setActiveTipIntent(null);
                                  setTipDone(null);
                                }}
                                className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] sm:text-[12px] font-semibold hover:bg-[var(--tov-brand-primary)] hover:text-white transition-colors cursor-pointer"
                              >
                                {r.payout_ready ? 'Ủng hộ VietQR' : 'Tặng thưởng'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <MobileSheet
              open={Boolean(detailRecipe)}
              onClose={() => {
                window.speechSynthesis?.cancel();
                setSpeakingRecipe(false);
                setDetailRecipe(null);
              }}
              eyebrow={`CÔNG THỨC CỘNG ĐỒNG · ${detailRecipe?.author || detailRecipe?.author_name || 'Đầu bếp cộng đồng'}`}
              title={detailRecipe?.title || 'Chi tiết công thức'}
              maxWidthClass="sm:max-w-[620px]"
            >
              {detailRecipe && (
                <div className="space-y-4">
                  <div className="text-[12.5px] text-[var(--tov-text-muted)] -mt-2 flex flex-wrap gap-2">
                    {detailRecipe.prep_time_minutes != null && <span>⏱ {detailRecipe.prep_time_minutes} phút</span>}
                    {detailRecipe.difficulty && <span>· {detailRecipe.difficulty}</span>}
                    {detailRecipe.calories != null && <span>· {detailRecipe.calories} kcal</span>}
                    {(detailRecipe.confirmed_tip_count ?? 0) > 0 && <span>· {detailRecipe.confirmed_tip_count} lượt ủng hộ</span>}
                  </div>

                  {detailRecipe.photo_url && (
                    <img src={detailRecipe.photo_url} alt={detailRecipe.title} className="w-full max-h-[240px] object-cover rounded-[16px]" />
                  )}

                  {detailRecipe.profile_warning && (
                    <div className="p-3.5 rounded-[14px] bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12.5px] font-semibold">
                      ⚠ {detailRecipe.profile_warning}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => toggleSpeakCommunityRecipe(detailRecipe)}
                      className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer"
                    >
                      {speakingRecipe ? '⏹ Dừng đọc tóm tắt' : '🔊 Nghe tóm tắt giọng đọc Việt'}
                    </button>
                    {!detailRecipe.is_mine && (
                      <button
                        type="button"
                        onClick={() => {
                          setTipTarget(detailRecipe);
                          setActiveTipIntent(null);
                          setTipDone(null);
                          setDetailRecipe(null);
                        }}
                        className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer"
                      >
                        {detailRecipe.payout_ready ? 'Ủng hộ tác giả (VietQR)' : 'Tặng thưởng (Sandbox)'}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                      Nguyên liệu ({(detailRecipe.ingredients || []).length})
                    </div>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[13px] text-[var(--tov-text-secondary)]">
                      {(detailRecipe.ingredients || []).map((ing, i) => (
                        <li key={i} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                          • {ing}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {Array.isArray(detailRecipe.steps) && detailRecipe.steps.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                        Các bước thực hiện ({detailRecipe.steps.length})
                      </div>
                      <ol className="space-y-2 text-[13.5px] text-[var(--tov-text-secondary)]">
                        {detailRecipe.steps.map((st, idx) => (
                          <li key={idx} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex gap-2.5">
                            <span className="w-6 h-6 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span>{st}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Community Recipe Comments / Cooking Notes */}
                  <div className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-3">
                    <div className="text-[11.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                      💬 Ghi chú & Bình luận nấu thử ({recipeComments.length})
                    </div>
                    <form onSubmit={submitRecipeComment} className="flex gap-2">
                      <input
                        type="text"
                        maxLength={400}
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Chia sẻ mẹo nêm nếm hoặc thành quả nấu thử của bạn..."
                        className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                      />
                      <button
                        type="submit"
                        disabled={commentBusy || commentText.trim().length < 2}
                        className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-45 shrink-0"
                      >
                        {commentBusy ? '...' : 'Gửi'}
                      </button>
                    </form>
                    {recipeComments.length === 0 ? (
                      <div className="text-[12.5px] text-[var(--tov-text-muted)]">
                        Chưa có bình luận nào — hãy là người đầu tiên chia sẻ cảm nhận!
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
                        {recipeComments.map((cm) => (
                          <div key={cm.id} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                            <div className="flex items-center justify-between gap-2 text-[11.5px]">
                              <strong className="text-[var(--tov-text-primary)]">{cm.author}</strong>
                              {cm.created_at && (
                                <span className="text-[var(--tov-text-muted)] tabular-nums">
                                  {new Date(cm.created_at).toLocaleDateString('vi-VN')}
                                </span>
                              )}
                            </div>
                            <p className="text-[var(--tov-text-secondary)] mt-1 leading-relaxed">{cm.text}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </MobileSheet>

            <MobileSheet
              open={Boolean(editingRecipe)}
              onClose={() => setEditingRecipe(null)}
              eyebrow="BẾP CỘNG ĐỒNG"
              title="Chỉnh sửa công thức của bạn"
              maxWidthClass="sm:max-w-[560px]"
            >
              {editingRecipe && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const ings = editingRecipe.ingredients.split('\n').map((s) => s.trim()).filter(Boolean);
                      const stepsList = editingRecipe.steps.split('\n').map((s) => s.trim()).filter(Boolean);
                      await apiPatch(`/community/recipes/${encodeURIComponent(editingRecipe.id)}`, {
                        title: editingRecipe.title.trim(),
                        prep_time_minutes: Math.max(1, Number(editingRecipe.prep) || 20),
                        difficulty: editingRecipe.difficulty,
                        calories: editingRecipe.calories.trim() === '' ? null : Math.max(0, Math.round(Number(editingRecipe.calories) || 0)),
                        zero_waste_tag: editingRecipe.zero_waste_tag.trim() || null,
                        ingredients: ings,
                        steps: stepsList,
                      });
                      toast('Đã cập nhật công thức cộng đồng!', 'herb');
                      setEditingRecipe(null);
                      await loadRecipes(recipeSearch, recipeFilter);
                    } catch (err) {
                      toast((err as Error).message || 'Không cập nhật được công thức', 'danger');
                    }
                  }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      required
                      value={editingRecipe.title}
                      onChange={(e) => setEditingRecipe({ ...editingRecipe, title: e.target.value })}
                      placeholder="Tên công thức"
                      className="sm:col-span-2 px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                    />
                    <input
                      type="number"
                      min={1}
                      value={editingRecipe.prep}
                      onChange={(e) => setEditingRecipe({ ...editingRecipe, prep: e.target.value })}
                      placeholder="Phút"
                      className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={editingRecipe.difficulty}
                      onChange={(e) => setEditingRecipe({ ...editingRecipe, difficulty: e.target.value })}
                      className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                    >
                      {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={editingRecipe.calories}
                      onChange={(e) => setEditingRecipe({ ...editingRecipe, calories: e.target.value })}
                      placeholder="Calo / phần (tùy chọn)"
                      className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                    />
                    <input
                      value={editingRecipe.zero_waste_tag}
                      onChange={(e) => setEditingRecipe({ ...editingRecipe, zero_waste_tag: e.target.value })}
                      placeholder="Nhãn mẹo bếp"
                      className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={editingRecipe.ingredients}
                    onChange={(e) => setEditingRecipe({ ...editingRecipe, ingredients: e.target.value })}
                    placeholder="Nguyên liệu (mỗi dòng 1 mục)"
                    className="w-full p-3 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                  />
                  <textarea
                    rows={3}
                    value={editingRecipe.steps}
                    onChange={(e) => setEditingRecipe({ ...editingRecipe, steps: e.target.value })}
                    placeholder="Các bước thực hiện (mỗi dòng 1 bước)"
                    className="w-full p-3 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                  />
                  <button type="submit" className="w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer">
                    Lưu chỉnh sửa công thức
                  </button>
                </form>
              )}
            </MobileSheet>

            {tipTarget && (
              <div
                className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                onClick={() => {
                  setTipTarget(null);
                  setActiveTipIntent(null);
                  setTipDone(null);
                }}
              >
              <div
                className="w-full sm:max-w-[540px] max-h-[88dvh] overflow-y-auto px-5 pt-3 pb-[max(24px,env(safe-area-inset-bottom))] sm:p-6 rounded-t-[26px] sm:rounded-[26px] bg-[var(--tov-bg-surface)] border-t sm:border border-[var(--tov-brand-primary)]/40 shadow-2xl space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--tov-border-strong)] mx-auto" />
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                      {tipTarget.payout_ready ? 'VIETQR CHUYỂN THẲNG TÁC GIẢ · KHÔNG QUA ỨNG DỤNG' : 'VIETQR TIPPING · CHẾ ĐỘ SANDBOX (KHÔNG TRỪ TIỀN THẬT)'}
                    </div>
                    <h3 className="font-editorial font-semibold text-[20px] text-[var(--tov-text-primary)] mt-0.5">
                      Cảm ơn {tipTarget.author || 'Tác giả'} — {tipTarget.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTipTarget(null);
                      setActiveTipIntent(null);
                      setTipDone(null);
                    }}
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-muted)] cursor-pointer"
                  >
                    Đóng ✕
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[10000, 20000, 50000, 100000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={tipBusy}
                      onClick={() => createTipIntent(tipTarget, amt)}
                      className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer disabled:opacity-50 ${
                        activeTipIntent?.amount_vnd === amt
                          ? 'bg-[var(--tov-espresso)] text-white'
                          : 'bg-[var(--tov-brand-primary)] text-white'
                      }`}
                    >
                      Tạo QR {formatVnd(amt)}
                    </button>
                  ))}
                </div>

                {activeTipIntent && (
                  <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] grid grid-cols-1 sm:grid-cols-[170px_1fr] gap-4 items-center">
                    <div className={`p-2.5 rounded-[14px] border flex flex-col items-center gap-1.5 mx-auto ${activeTipIntent.vietqr?.qr_image_url ? 'bg-white border-[#EBEBED]' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}>
                      {activeTipIntent.vietqr?.qr_image_url ? (
                        <img src={activeTipIntent.vietqr.qr_image_url} alt="Mã VietQR ủng hộ tác giả" className="w-[146px] h-[146px] object-contain" />
                      ) : (
                        <div className="w-[146px] h-[146px] rounded-[10px] bg-[var(--tov-bg-elevated)] flex items-center justify-center text-center text-[11.5px] text-[var(--tov-text-muted)] px-2">
                          Mã mô phỏng Sandbox (tác giả chưa gắn STK nhận thưởng)
                        </div>
                      )}
                      <span className="text-[10.5px] font-bold text-[#E8452C]">{formatVnd(activeTipIntent.amount_vnd)}</span>
                    </div>
                    <div className="space-y-2 text-[12.5px]">
                      {activeTipIntent.vietqr?.bank_name && (
                        <div><strong>Ngân hàng:</strong> {activeTipIntent.vietqr.bank_name} · {activeTipIntent.vietqr.account_name}</div>
                      )}
                      {activeTipIntent.vietqr?.transfer_memo && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span><strong>Nội dung CK:</strong> <code>{activeTipIntent.vietqr.transfer_memo}</code></span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(activeTipIntent.vietqr?.transfer_memo || '').catch(() => {});
                              toast('Đã chép nội dung chuyển khoản!', 'herb');
                            }}
                            className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold cursor-pointer"
                          >
                            Chép
                          </button>
                        </div>
                      )}
                      {tipDone && <p className="text-[var(--tov-herb)] font-medium">{tipDone}</p>}
                      {!activeTipIntent.sandbox && activeTipIntent.status !== 'CONFIRMED_BY_TIPPER' && (
                        <button
                          type="button"
                          disabled={tipBusy}
                          onClick={confirmRealTip}
                          className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          ✓ Tôi đã chuyển khoản (Tự xác nhận)
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: VERIFIED GPS PLACE REVIEWS (M12 REAL API) */}
      {tab === 'reviews' && (
        <div className="mt-4 lg:mt-6 grid grid-cols-1 lg:grid-cols-[430px_1fr] gap-5 lg:gap-8 items-start">
          {/* Mobile Feed-First Toggle Button so live verified reviews appear first */}
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobileReviewFormOpen((v) => !v)}
              className={`w-full py-3 px-4 rounded-[16px] text-[13.5px] font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                mobileReviewFormOpen
                  ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] border border-[var(--tov-border-hairline)]'
                  : 'bg-[var(--tov-herb)] text-white shadow-xs'
              }`}
            >
              <span>{mobileReviewFormOpen ? 'Thu gọn biểu mẫu đánh giá quán' : '★ Viết đánh giá quán (Xác thực GPS)'}</span>
              <span>{mobileReviewFormOpen ? '✕' : '→'}</span>
            </button>
          </div>

          {/* Left Sticky Form: Write GPS-Verified Review */}
          <form
            onSubmit={submitGpsReview}
            className={`${mobileReviewFormOpen ? 'block' : 'hidden lg:block'} p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4 lg:sticky lg:top-[84px]`}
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

          {/* Right Feed: Selected Place Live Reviews + Place Contribution + My Reviews */}
          <div className="space-y-5">
            {/* Consumer Place Contribution Drawer ("Đóng góp quán mới" -> M9 Admin Queue) */}
            <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                    ĐÓNG GÓP ĐỊA ĐIỂM ẨM THỰC MỚI
                  </div>
                  <div className="text-[13.5px] font-semibold text-[var(--tov-text-primary)]">
                    Biết quán ngon chưa có trên bản đồ? Đề xuất để Admin xác minh!
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSuggestOpen((v) => !v)}
                  className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer"
                >
                  {suggestOpen ? 'Thu gọn' : '+ Đóng góp quán mới'}
                </button>
              </div>
              {suggestOpen && (
                <form onSubmit={submitPlaceSuggestion} className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      required
                      value={sugName}
                      onChange={(e) => setSugName(e.target.value)}
                      placeholder="Tên quán ăn *"
                      className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                    />
                    <input
                      required
                      value={sugAddress}
                      onChange={(e) => setSugAddress(e.target.value)}
                      placeholder="Địa chỉ cụ thể (Số nhà, Đường, Phường...) *"
                      className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                    />
                    <input
                      value={sugDishes}
                      onChange={(e) => setSugDishes(e.target.value)}
                      placeholder="Món ngon đặc trưng (vd: Bún bò gân, chả cua)"
                      className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={sugPrice}
                        onChange={(e) => setSugPrice(e.target.value)}
                        placeholder="Giá (vd: 35k-50k)"
                        className="w-full min-w-0 px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                      />
                      <input
                        value={sugHours}
                        onChange={(e) => setSugHours(e.target.value)}
                        placeholder="Giờ (vd: 06:00-21:00)"
                        className="w-full min-w-0 px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-2.5">
                    <input
                      value={sugPhone}
                      onChange={(e) => setSugPhone(e.target.value)}
                      placeholder="SĐT quán (nếu biết)"
                      className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                    />
                    <input
                      value={sugMapsUrl}
                      onChange={(e) => setSugMapsUrl(e.target.value)}
                      placeholder="Link Google Maps (tự tách tọa độ chuẩn GPS)"
                      className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                    />
                  </div>
                  <input
                    value={sugNote}
                    onChange={(e) => setSugNote(e.target.value)}
                    placeholder="Ghi chú thêm (chỗ đậu xe, máy lạnh, trải nghiệm thực tế...)"
                    className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                  />
                  <button
                    type="submit"
                    disabled={sugBusy}
                    className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {sugBusy ? 'Đang gửi đề xuất...' : 'Gửi Admin xác minh & xuất bản'}
                  </button>
                  {sugMsg && (
                    <div className={`text-[12.5px] font-medium ${sugMsg.type === 'ok' ? 'text-[var(--tov-herb)]' : 'text-[var(--tov-danger)]'}`}>
                      {sugMsg.text}
                    </div>
                  )}
                </form>
              )}
              {mySuggestions.length > 0 && (
                <div className="pt-2 border-t border-[var(--tov-border-hairline)] space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase text-[var(--tov-text-muted)]">
                    Đóng góp quán của bạn ({mySuggestions.length})
                  </div>
                  {mySuggestions.slice(0, 5).map((s) => (
                    <div key={s.id} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                      <div className="min-w-0">
                        <span className="font-semibold">{s.name}</span>
                        <span className="text-[var(--tov-text-muted)]"> · {s.address}</span>
                        {s.status === 'rejected' && (s as { review_reason?: string | null }).review_reason && (
                          <div className="text-[11px] text-[var(--tov-danger)] mt-0.5">
                            Lý do: {(s as { review_reason?: string | null }).review_reason}
                          </div>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                          s.status === 'approved'
                            ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                            : s.status === 'rejected'
                              ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                              : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                        }`}
                      >
                        {s.status === 'approved' ? 'Đã duyệt lên bản đồ' : s.status === 'rejected' ? 'Chưa đạt xác minh' : 'Chờ Admin duyệt'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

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
                    onClick={() => onNavigate('nearby', { placeId: selectedPlaceId || undefined })}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                  >
                    Xem bản đồ →
                  </button>
                </div>
              </div>

              {/* Star Rating Distribution + Filter Pills */}
              {placeReviews.length > 0 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-5 gap-2">
                    {ratingDistribution.map((row) => (
                      <div key={row.star} className="space-y-1 text-center">
                        <div className="text-[11px] font-semibold text-[var(--tov-text-secondary)]">{row.star} ★</div>
                        <div className="h-1.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                          <div className="h-full rounded-full bg-[var(--tov-brand-primary)]" style={{ width: `${row.pct}%` }} />
                        </div>
                        <div className="text-[10.5px] text-[var(--tov-text-muted)] tabular-nums">{row.count}</div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11.5px] font-semibold">
                    {([
                      [0, `Tất cả (${placeReviews.length})`],
                      [5, '5 ★'],
                      [4, '4 ★'],
                      [3, '≤ 3 ★'],
                    ] as const).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setStarFilter(val)}
                        className={`px-3 py-1 rounded-full border cursor-pointer ${
                          starFilter === val
                            ? 'bg-[var(--tov-espresso)] text-white border-transparent'
                            : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {reviewsLoading ? (
                <div className="space-y-3">
                  {[0, 1].map((i) => (
                    <div key={i} className="h-[104px] rounded-[16px] bg-[var(--tov-bg-elevated)] animate-pulse" />
                  ))}
                </div>
              ) : filteredPlaceReviews.length === 0 ? (
                <div className="p-6 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-center text-[13.5px] text-[var(--tov-text-muted)]">
                  {placeReviews.length === 0
                    ? 'Chưa có đánh giá nào cho quán này — hãy viết đánh giá xác thực GPS đầu tiên!'
                    : 'Không có đánh giá khớp bộ lọc số sao này.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredPlaceReviews.map((rv) => {
                    const dishName = rv.dish_id
                      ? selectedPlace?.menu?.find((m) => m.dish_id === rv.dish_id)?.name || rv.dish_id
                      : null;
                    return (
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
                            {rv.badge || '✔ Đã ghé quán (GPS)'}{typeof rv.distance_m === 'number' ? ` · ${Math.round(rv.distance_m)}m` : ''}
                          </span>
                          {dishName && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] text-[10.5px] font-semibold">
                              🍜 {dishName}
                            </span>
                          )}
                          {rv.visited_at && (
                            <span className="text-[11px] text-[var(--tov-text-muted)]">
                              {new Date(rv.visited_at).toLocaleDateString('vi-VN')}
                            </span>
                          )}
                          {rv.is_demo && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[10px] font-semibold">
                              Dữ liệu demo
                            </span>
                          )}
                        </div>
                        {rv.is_mine && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingReview({ id: rv.id, rating: rv.rating, text: rv.text })}
                              className="text-[11.5px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteMyReview(rv.id)}
                              className="text-[11.5px] font-semibold text-[var(--tov-danger)] hover:underline cursor-pointer"
                            >
                              Xóa
                            </button>
                          </div>
                        )}
                      </div>
                      {editingReview && editingReview.id === rv.id ? (
                        <form onSubmit={saveEditedReview} className="space-y-2 pt-1">
                          <div className="flex gap-1.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => setEditingReview({ ...editingReview, rating: s })}
                                className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                                  editingReview.rating === s ? 'bg-[var(--tov-brand-primary)] text-white' : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]'
                                }`}
                              >
                                {s} ★
                              </button>
                            ))}
                          </div>
                          <textarea
                            rows={2}
                            value={editingReview.text}
                            onChange={(e) => setEditingReview({ ...editingReview, text: e.target.value })}
                            className="w-full p-2.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                          />
                          <div className="flex gap-2">
                            <button type="submit" className="px-3.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer">
                              Lưu sửa
                            </button>
                            <button type="button" onClick={() => setEditingReview(null)} className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] cursor-pointer">
                              Hủy
                            </button>
                          </div>
                        </form>
                      ) : (
                        <p className="text-[13.5px] text-[var(--tov-text-secondary)] leading-relaxed">{rv.text}</p>
                      )}
                      {rv.reply && (
                        <div className="p-3 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]">
                          <span className="font-semibold text-[var(--tov-herb)]">{rv.reply.label || 'Phản hồi của quán'}: </span>
                          <span className="text-[var(--tov-text-secondary)]">{rv.reply.text}</span>
                        </div>
                      )}
                      <div className="pt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const r = await apiPost<{ helpful_count: number; helpful_by_me: boolean }>(`/reviews/${encodeURIComponent(rv.id)}/helpful`, {});
                              setPlaceReviews((prev) =>
                                prev.map((x) => (x.id === rv.id ? ({ ...x, helpful_count: r.helpful_count, helpful_by_me: r.helpful_by_me } as GpsReview) : x))
                              );
                            } catch (err) {
                              toast((err as Error).message || 'Không ghi nhận được lượt hữu ích', 'danger');
                            }
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                            (rv as GpsReview & { helpful_by_me?: boolean }).helpful_by_me
                              ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)]'
                              : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                          }`}
                        >
                          👍 Hữu ích{(rv as GpsReview & { helpful_count?: number }).helpful_count ? ` (${(rv as GpsReview & { helpful_count?: number }).helpful_count})` : ''}
                        </button>
                        {!rv.is_mine && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const r = await apiPost<{ message?: string }>('/community/flag', {
                                  target_type: 'review',
                                  target_id: rv.id,
                                  reason: 'Nội dung đánh giá nghi ngờ spam hoặc không phù hợp',
                                });
                                toast(r.message || 'Đã gửi báo cáo vi phạm tới Admin', 'espresso');
                              } catch (err) {
                                toast((err as Error).message || 'Không gửi được báo cáo', 'danger');
                              }
                            }}
                            className="px-2.5 py-1 rounded-full text-[11px] text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] cursor-pointer"
                          >
                            🚩 Báo cáo
                          </button>
                        )}
                      </div>
                    </div>
                    );
                  })}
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
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 lg:gap-[32px] items-start">
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            {/* Multi-poll room switcher + New Draft button */}
            <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-[var(--tov-border-hairline)]">
              <button
                type="button"
                onClick={startNewPollDraft}
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                  !activePollId
                    ? 'bg-[var(--tov-brand-primary)] text-white'
                    : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)]'
                }`}
              >
                + Soạn phòng mới
              </button>
              {pollsList.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => hydratePoll(room)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border cursor-pointer ${
                    activePollId === room.id
                      ? 'bg-[var(--tov-espresso)] text-white border-transparent'
                      : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                  }`}
                >
                  #{room.code} · {(room.title || '').slice(0, 18)}
                </button>
              ))}
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                    {activePollId && pollCode ? `PHÒNG #${pollCode} · ĐÃ GỘP LÁ GUARD CẢ NHÓM` : 'SOẠN PHÒNG BÌNH CHỌN MỚI · CHỌN 2–6 MÓN'}
                  </div>
                  {activePollMeta?.is_demo && (
                    <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[10px] font-semibold">
                      Dữ liệu demo
                    </span>
                  )}
                  {activePollId && pollCode && (
                    <>
                      <button
                        type="button"
                        onClick={copyPollCode}
                        className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-brand-soft)] hover:text-[var(--tov-brand-primary)] text-[10.5px] font-semibold cursor-pointer"
                      >
                        Chép mã
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const link = `${window.location.origin}/community?tab=poll&code=${encodeURIComponent(pollCode)}`;
                          const msg = `🗳️ Kèo ăn nhóm "${pollTitle || 'Hôm nay ăn gì'}": bấm link vote ngay trong 30 giây (tự lọc dị ứng cả nhóm): ${link}`;
                          try { if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(msg); } catch {}
                          toast('Đã chép link Kèo Trưa gửi Zalo / Messenger!', 'herb');
                        }}
                        className="px-2.5 py-0.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[10.5px] font-semibold cursor-pointer"
                      >
                        🔗 Chép link Kèo Zalo
                      </button>
                    </>
                  )}
                </div>
                <input
                  type="text"
                  value={pollTitle}
                  disabled={Boolean(activePollId)}
                  onChange={(e) => setPollTitle(e.target.value)}
                  className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)] bg-transparent focus:outline-none w-full mt-0.5"
                />
                {activePollMeta?.deadline_at && (
                  <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-0.5">
                    Hạn chốt: {new Date(activePollMeta.deadline_at).toLocaleString('vi-VN')} · {activePollMeta.voted_count ?? totalVotes}/{activePollMeta.members_count ?? 0} thành viên đã vote
                  </div>
                )}
              </div>
              <span className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-secondary)] shrink-0">
                {totalVotes} phiếu
              </span>
            </div>

            {/* Draft controls: meal_slot & deadline when composing a new room */}
            {!activePollId && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Khung bữa ăn</span>
                  <select
                    value={pollSlot}
                    onChange={(e) => setPollSlot(e.target.value as 'breakfast' | 'lunch' | 'dinner' | 'snack')}
                    className="w-full px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                  >
                    <option value="breakfast">Bữa sáng</option>
                    <option value="lunch">Bữa trưa</option>
                    <option value="dinner">Bữa tối</option>
                    <option value="snack">Ăn vặt / xế chiều</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Thời hạn bình chọn</span>
                  <select
                    value={pollDeadlineMin}
                    onChange={(e) => setPollDeadlineMin(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                  >
                    <option value={30}>30 phút</option>
                    <option value={60}>1 giờ</option>
                    <option value={180}>3 giờ</option>
                    <option value={720}>12 giờ</option>
                    <option value={1440}>24 giờ</option>
                  </select>
                </label>
              </div>
            )}

            {/* 1-click Join Banner when viewing a room the user hasn't joined yet */}
            {activePollId && activePollMeta && activePollMeta.is_member === false && !pollClosed && (
              <div className="p-3.5 rounded-[16px] bg-[var(--tov-brand-soft)] border border-[var(--tov-brand-primary)]/30 flex flex-wrap items-center justify-between gap-2.5">
                <div className="text-[12.5px] font-medium text-[var(--tov-text-primary)]">
                  Bạn đang xem phòng <strong>#{pollCode}</strong>. Tham gia phòng để gộp dị ứng Lá Guard của bạn và bỏ phiếu!
                </div>
                <button
                  type="button"
                  onClick={joinCurrentPoll}
                  className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold shrink-0 cursor-pointer"
                >
                  Tham gia phòng #{pollCode}
                </button>
              </div>
            )}

            {/* Leader / Tie Winner Banner */}
            {activePollMeta?.leader && (
              <div className="p-3.5 rounded-[16px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                <div className="text-[var(--tov-herb)] font-semibold">
                  🏆 Đang dẫn đầu: <strong>{activePollMeta.leader.name}</strong> ({activePollMeta.leader.votes} phiếu)
                  {activePollMeta.leader.place_name ? ` · ${activePollMeta.leader.place_name}` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('booking', { placeId: activePollMeta.leader?.place_id || undefined })}
                  className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                >
                  Đặt bàn quán này →
                </button>
              </div>
            )}
            {activePollMeta?.tie && (
              <div className="p-3 rounded-[14px] bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                ⚖ Hiện đang hòa phiếu — mời thêm thành viên bình chọn để phân thắng bại!
              </div>
            )}

            <div className="space-y-3">
              {options.map((o) => {
                const pct = totalVotes > 0 ? Math.round((o.votes / totalVotes) * 100) : 0;
                const cantVote = Boolean(o.blocked) || (Boolean(activePollId) && activePollMeta?.is_member === false);
                return (
                  <div key={o.dish_id} className="relative flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      disabled={cantVote}
                      onClick={() => voteFor(o.dish_id)}
                      className={`min-w-0 flex-1 text-left p-3 sm:p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border transition-colors flex items-center gap-3 sm:gap-4 overflow-hidden ${
                        o.is_my_vote
                          ? 'border-[var(--tov-herb)] ring-1 ring-[var(--tov-herb)]/30'
                          : 'border-[var(--tov-border-hairline)]'
                      } ${cantVote ? 'opacity-60 cursor-not-allowed' : 'hover:border-[var(--tov-brand-primary)] cursor-pointer'}`}
                    >
                      <img
                        src={getDishImage(o.img_key, o.dish_id, o.name)}
                        alt={o.name}
                        className="w-[54px] h-[54px] sm:w-[64px] sm:h-[64px] rounded-[12px] object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-2 min-w-0">
                          <span className="font-editorial font-semibold text-[16px] sm:text-[18px] leading-snug text-[var(--tov-text-primary)] line-clamp-2 sm:truncate">
                            {o.name}
                          </span>
                          <span className="text-[12px] sm:text-[13px] font-semibold text-[var(--tov-brand-primary)] shrink-0 tabular-nums">
                            {o.votes} phiếu ({pct}%)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11.5px]">
                          {o.place_name && <span className="text-[var(--tov-text-muted)]">📍 {o.place_name}</span>}
                          {o.is_my_vote && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-semibold">
                              ✓ Phiếu của bạn
                            </span>
                          )}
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
              {!activePollId ? (
                <button
                  type="button"
                  onClick={createRealPoll}
                  className="px-5 py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
                >
                  Tạo phòng bình chọn & Lấy mã mời
                </button>
              ) : (
                <>
                  {activePollMeta?.created_by_me && !pollClosed && (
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
                    onClick={() => onNavigate('booking', { placeId: activePollMeta?.leader?.place_id || undefined })}
                    className="px-5 py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
                  >
                    Đặt bàn cho món dẫn đầu
                  </button>
                </>
              )}
            </div>

            <form onSubmit={joinPollByCode} className="pt-3 border-t border-[var(--tov-border-hairline)] flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Nhập mã phòng bạn bè chia sẻ (vd: BH2611)..."
                className="flex-1 min-w-0 px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <button
                type="submit"
                className="shrink-0 whitespace-nowrap px-4 py-2 rounded-full border border-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer"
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

          <div className="space-y-5">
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
                Khi tạo hoặc tham gia phòng ăn nhóm, Taste of Vietnam tự động gộp danh sách dị ứng Lá Guard của mọi thành viên để chặn món không an toàn trước khi bình chọn.
              </p>
              {activePollMeta?.combined_allergies && activePollMeta.combined_allergies.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-[var(--tov-herb)]/20">
                  <div className="text-[11px] font-bold uppercase text-[var(--tov-herb)]">
                    Lá Guard đang lọc cho cả nhóm ({activePollMeta.combined_allergies.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activePollMeta.combined_allergies.map((a) => (
                      <span key={a.tag} className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-danger)] text-[11.5px] font-semibold">
                        🛡 {a.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {activePollMeta?.members && activePollMeta.members.length > 0 && (
              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">
                  THÀNH VIÊN PHÒNG ({activePollMeta.members.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {activePollMeta.members.map((m, idx) => (
                    <span
                      key={`${m.name}-${idx}`}
                      className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border ${
                        m.voted
                          ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/30'
                          : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                      }`}
                    >
                      {m.name}{m.is_me ? ' (Bạn)' : ''} {m.voted ? '✓' : '· chờ vote'}
                    </span>
                  ))}
                </div>
              </div>
            )}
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
                <div className="text-[11.5px] mt-1.5 flex flex-wrap items-center gap-2">
                  {gamification.streak_alive_today ? (
                    <span className="inline-block px-2.5 py-1 rounded-xl bg-emerald-500/20 text-emerald-300 font-semibold leading-snug">✓ Đã giữ chuỗi hôm nay</span>
                  ) : (
                    <span className="inline-block px-2.5 py-1 rounded-xl bg-amber-500/20 text-amber-200 font-semibold leading-snug">Ghi nhận 1 bữa hôm nay để giữ chuỗi</span>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await exportOrShareStoryCard({
                        eyebrow: 'CHUỖI BẾP ẤM · TASTE OF VIETNAM',
                        badgeText: gamification.level_title,
                        emoji: '🔥',
                        bigNumber: `${gamification.streak_days} ngày`,
                        headline: `Chuỗi ăn ngon ${gamification.streak_days} ngày liên tiếp!`,
                        subline: `${gamification.total_meals} bữa đã ghi · ${gamification.distinct_dishes} món Việt khác nhau · ${gamification.badges.filter((b) => b.unlocked).length} huy hiệu`,
                        ctaLine: 'Giữ chuỗi ăn ngon & đổi Voucher quán thật!',
                        filename: `streak-${gamification.streak_days}-ngay.png`,
                      });
                      toast(res === 'shared' ? 'Đã mở chia sẻ ảnh Story!' : 'Đã tải ảnh Story 9:16 khoe Chuỗi Streak!', 'herb');
                    }}
                    className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer"
                  >
                    📸 Ảnh Story 9:16
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11.5px] text-[#CFC5BA]">
                <span>Cấp {gamification.level} · {gamification.distinct_dishes} món khác nhau</span>
                <span>Còn {gamification.next_level_in} bữa lên cấp</span>
              </div>
              <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#E86F3E]"
                  style={{ width: `${Math.min(100, Math.round(((5 - gamification.next_level_in) / 5) * 100))}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/10 text-[12px]">
              <div className="p-3 rounded-[14px] bg-white/8">
                <div className="text-[#CFC5BA]">7 ngày qua</div>
                <div className="font-editorial font-bold text-[18px] mt-0.5 tabular-nums">{gamification.week.meals} bữa</div>
              </div>
              <div className="p-3 rounded-[14px] bg-white/8">
                <div className="text-[#CFC5BA]">Chi tiêu 7 ngày</div>
                <div className="font-editorial font-bold text-[18px] mt-0.5 tabular-nums">
                  {gamification.week.spent_vnd > 0 ? formatVnd(gamification.week.spent_vnd) : '0đ'}
                </div>
              </div>
            </div>

            <p className="text-[13px] text-[#CFC5BA]">
              Tổng số bữa đã ghi nhận: <strong className="text-white">{gamification.total_meals} bữa</strong> (Kỷ lục dài nhất: <strong className="text-white">{gamification.longest_streak} ngày</strong> · Đạt <strong className="text-white">{gamification.earned_count}/{gamification.badges.length || 5}</strong> huy hiệu).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(gamification.badges.length > 0
              ? gamification.badges
              : [
                  { icon: '🏆', name: 'Vua Phở Bắc', rule: 'Ăn 3 bữa phở miền Bắc', progress: 0, goal: 3, unlocked: false },
                  { icon: '🗺️', name: 'Thổ Địa Biên Hòa', rule: 'Ăn tại 5 quán khác nhau ở Biên Hòa', progress: 0, goal: 5, unlocked: false },
                  { icon: '🔥', name: 'Chuỗi 7 ngày', rule: 'Ghi bữa ăn 7 ngày liên tiếp', progress: 0, goal: 7, unlocked: false },
                  { icon: '🍲', name: 'Đủ vị 3 miền', rule: 'Ăn món của cả 3 miền Bắc – Trung – Nam', progress: 0, goal: 3, unlocked: false },
                ]
            ).map((b) => {
              const goal = Math.max(1, b.goal ?? 1);
              const prog = Math.min(goal, b.progress ?? 0);
              const barPct = b.unlocked ? 100 : Math.round((prog / goal) * 100);
              return (
                <div key={b.name} className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                        b.unlocked
                          ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                          : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                      }`}
                    >
                      {b.unlocked ? '✓ Đã mở khóa' : `${prog}/${goal}`}
                    </span>
                    <span className="text-[20px]">{b.icon || '🏅'}</span>
                  </div>
                  <h3 className="font-editorial font-semibold text-[20px] text-[var(--tov-text-primary)]">
                    {b.name}
                  </h3>
                  {b.rule && <p className="text-[13px] text-[var(--tov-text-muted)]">{b.rule}</p>}
                  <div className="h-1.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${b.unlocked ? 'bg-[var(--tov-herb)]' : 'bg-[var(--tov-brand-primary)]'}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  {b.earned_at && (
                    <div className="text-[11px] text-[var(--tov-herb)] font-medium">
                      Đạt ngày {new Date(b.earned_at).toLocaleDateString('vi-VN')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="lg:col-span-2">
            <GamificationHubWidget onNavigate={(r) => onNavigate(r)} />
          </div>
        </div>
      )}
    </div>
  );
}
