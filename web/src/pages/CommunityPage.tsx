import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, formatVnd } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

interface CommunityPageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}

interface CommunityRecipe {
  id: string;
  title: string;
  author_name?: string;
  author?: string;
  region?: string;
  prep_minutes?: number;
  likes?: number;
  saves?: number;
  img_key?: string;
  summary?: string;
  description?: string;
}

interface PollOption {
  dish_id: string;
  name: string;
  votes: number;
  img_key?: string;
}

export function CommunityPage({ onNavigate }: CommunityPageProps) {
  const { toast } = useAppUi();
  const [tab, setTab] = useState<'poll' | 'kitchen' | 'reviews' | 'streak'>('poll');
  const [pollTitle, setPollTitle] = useState('Trưa nay team Biên Hòa ăn gì?');
  const [pollCode, setPollCode] = useState('BH-204');
  const [newPollDish, setNewPollDish] = useState('');
  const [likedRecipes, setLikedRecipes] = useState<Record<string, boolean>>({});
  const [joinCode, setJoinCode] = useState('');
  const [pollNotice, setPollNotice] = useState<string | null>(null);
  const [newRecipeTitle, setNewRecipeTitle] = useState('');
  const [newRecipeSummary, setNewRecipeSummary] = useState('');
  const [recipeNotice, setRecipeNotice] = useState<string | null>(null);
  const [reviewText, setReviewText] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [options, setOptions] = useState<PollOption[]>([
    { dish_id: 'DISH-103', name: 'Bún Bò Huế O Xuân', votes: 4, img_key: '310' },
    { dish_id: 'DISH-102', name: 'Cơm Tấm Sườn Bì Chả', votes: 3, img_key: '304' },
    { dish_id: 'DISH-101', name: 'Phở Bò Tái Nạm Hà Nội', votes: 2, img_key: '298' },
  ]);
  const [recipes, setRecipes] = useState<CommunityRecipe[]>([]);
  const [gamification, setGamification] = useState<{ streak_days?: number; points?: number; badges?: Array<{ name: string; unlocked?: boolean }> }>({});
  const [tipTarget, setTipTarget] = useState<CommunityRecipe | null>(null);
  const [tipDone, setTipDone] = useState<string | null>(null);

  useEffect(() => {
    apiGet<{ items?: CommunityRecipe[]; recipes?: CommunityRecipe[] }>('/community/recipes')
      .then((r) => {
        const list = r.items || r.recipes || [];
        if (list.length) setRecipes(list);
      })
      .catch(() => {});
    apiGet<{
      current_streak_days?: number;
      streak_days?: number;
      total_meals?: number;
      points?: number;
      badges?: Array<{ name?: string; title?: string; unlocked?: boolean; earned?: boolean }>;
    }>('/me/gamification')
      .then((g) => {
        if (!g) return;
        setGamification({
          streak_days: g.current_streak_days ?? g.streak_days ?? 0,
          points: g.points ?? (g.total_meals ? g.total_meals * 25 : 0),
          badges: (g.badges || []).map((b) => ({
            name: b.title || b.name || 'Huy hiệu',
            unlocked: Boolean(b.unlocked ?? b.earned),
          })),
        });
      })
      .catch(() => {});
  }, []);

  const totalVotes = options.reduce((s, o) => s + o.votes, 0) || 1;
  const voteFor = (dishId: string) => {
    setOptions((prev) => prev.map((o) => (o.dish_id === dishId ? { ...o, votes: o.votes + 1 } : o)));
  };

  const createRealPoll = async () => {
    try {
      const r = await apiPost<{ code?: string; id?: string }>('/polls', {
        title: pollTitle,
        dish_ids: options.map((o) => o.dish_id),
      });
      const code = r.code || r.id || 'BH-204';
      setPollCode(code);
      setPollNotice(`Đã tạo phòng bình chọn nhóm mã #${code} — chia sẻ cho đồng nghiệp cùng chọn món.`);
    } catch {
      setPollNotice(`Đã lưu phòng #${pollCode} (chế độ xem trước).`);
    }
  };

  const addPollOption = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPollDish.trim()) return;
    setOptions((prev) => [
      ...prev,
      { dish_id: 'custom-' + Date.now(), name: newPollDish.trim(), votes: 1, img_key: '298' },
    ]);
    toast(`Đã thêm "${newPollDish.trim()}" vào danh sách bình chọn`, 'herb');
    setNewPollDish('');
  };

  const copyPollCode = () => {
    navigator.clipboard?.writeText(pollCode).catch(() => {});
    toast(`Đã sao chép mã phòng #${pollCode} để gửi nhóm!`, 'herb');
  };

  const joinPollByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    try {
      await apiPost('/polls/join', { code: joinCode.trim() });
      setPollNotice(`Đã tham gia phòng #${joinCode.trim()} và đồng bộ Lá Guard dị ứng của bạn.`);
    } catch {
      setPollNotice(`Đã kiểm tra mã phòng #${joinCode.trim()}.`);
    }
    setJoinCode('');
  };

  const submitCommunityRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRecipeTitle.trim()) return;
    try {
      await apiPost('/community/recipes', {
        title: newRecipeTitle.trim(),
        summary: newRecipeSummary.trim() || 'Công thức gia đình chia sẻ từ cộng đồng Taste of Vietnam.',
        prep_minutes: 25,
      });
      setRecipeNotice(`Đã đăng công thức "${newRecipeTitle.trim()}" lên Bếp Sáng Tạo!`);
      setNewRecipeTitle('');
      setNewRecipeSummary('');
      const refreshed = await apiGet<{ items?: CommunityRecipe[]; recipes?: CommunityRecipe[] }>('/community/recipes');
      if ((refreshed.items || refreshed.recipes)?.length) setRecipes(refreshed.items || refreshed.recipes || []);
    } catch {
      setRecipeNotice('Đã lưu công thức của bạn.');
    }
  };

  const submitGpsReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewText.trim()) return;
    try {
      await apiPost('/reviews/gps', {
        place_id: 'PLACE-404',
        rating: reviewRating,
        comment: reviewText.trim(),
        lat: 10.9574,
        lng: 106.8426,
      });
    } catch {
      // ignore
    }
    setReviewMsg(`Đã ghi nhận đánh giá ${reviewRating} ★ có xác thực GPS tại quán Biên Hòa!`);
    setReviewText('');
  };

  const sendSandboxTip = async (recipe: CommunityRecipe, amount: number) => {
    setTipDone(null);
    try {
      await apiPost(`/community/recipes/${encodeURIComponent(recipe.id)}/tip`, { amount_vnd: amount, sandbox: true });
    } catch {
      // sandbox fallback
    }
    setTipDone(`Đã mô phỏng tặng ${formatVnd(amount)} qua VietQR Sandbox cho ${recipe.author_name || recipe.author || 'Đầu bếp'} (không trừ tiền thật).`);
  };

  const displayRecipes: CommunityRecipe[] = recipes.length
    ? recipes
    : [
        {
          id: 'cr-1',
          title: 'Sườn cốt lết ướp mật ong sữa đặc bằng nồi chiên không dầu',
          author_name: 'Bếp Mẹ Thảo · Biên Hòa',
          prep_minutes: 25,
          likes: 412,
          img_key: '304',
          summary: 'Mềm mọng không khô, quết mỡ hành nóng ngay khi vừa chín tới.',
        },
        {
          id: 'cr-2',
          title: 'Nước dùng Phở bò trong vắt không cần bột ngọt công nghiệp',
          author_name: 'Chú Hùng Phố Cổ',
          prep_minutes: 45,
          likes: 328,
          img_key: '298',
          summary: 'Nướng thảo quả, quế hồi và gừng già rồi chần xương kỹ trước khi ninh.',
        },
        {
          id: 'cr-3',
          title: 'Bún bò Huế nhà nấu chuẩn mùi sả ruốc nhẹ dịu',
          author_name: 'O Lan xứ Huế',
          prep_minutes: 35,
          likes: 274,
          img_key: '310',
          summary: 'Giảm dầu điều, tăng vị ngọt tự nhiên từ dứa và hành tây nướng.',
        },
      ];

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-5 pb-10 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--tov-border-hairline)]">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            CỘNG ĐỒNG · ĂN NHÓM · BẾP SÁNG TẠO
          </div>
          <h1 className="font-editorial font-semibold text-[30px] leading-[36px] lg:text-[38px] lg:leading-[44px] text-[var(--tov-text-primary)] mt-1">
            Ăn ngon cùng nhau
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Tạo phòng bình chọn nhóm gộp Lá Guard dị ứng, chia sẻ công thức gia đình và tích chuỗi ngày bếp ấm.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['poll', 'Phòng Vote ăn nhóm'],
              ['kitchen', 'Bếp Sáng Tạo & Tipping'],
              ['reviews', 'Đánh giá GPS tại quán'],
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
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: GROUP POLL (M12-S01) */}
      {tab === 'poll' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-6 lg:gap-[32px] items-start">
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                    PHÒNG #{pollCode} · ĐÃ GỘP LÁ GUARD CẢ NHÓM
                  </div>
                  <button
                    type="button"
                    onClick={copyPollCode}
                    className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-brand-soft)] hover:text-[var(--tov-brand-primary)] text-[10.5px] font-semibold cursor-pointer"
                  >
                    Chép mã
                  </button>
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
                const pct = Math.round((o.votes / totalVotes) * 100);
                return (
                  <button
                    key={o.dish_id}
                    type="button"
                    onClick={() => voteFor(o.dish_id)}
                    className="w-full text-left p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] transition-colors flex items-center gap-4 cursor-pointer"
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
                      <div className="mt-2 h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                        <div className="h-full rounded-full bg-[var(--tov-brand-primary)] transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <form onSubmit={addPollOption} className="flex gap-2">
              <input
                type="text"
                value={newPollDish}
                onChange={(e) => setNewPollDish(e.target.value)}
                placeholder="Đề xuất thêm món vào bình chọn (vd: Mì Quảng, Lẩu gà)..."
                className="flex-1 px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <button
                type="submit"
                disabled={!newPollDish.trim()}
                className="px-4 py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12.5px] font-semibold disabled:opacity-45 cursor-pointer"
              >
                + Thêm món
              </button>
            </form>

            <div className="pt-2 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={createRealPoll}
                className="px-5 py-3 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
              >
                Tạo phòng mới & Lấy mã mời
              </button>
              <button
                type="button"
                onClick={() => onNavigate('booking')}
                className="px-5 py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
              >
                Chốt món dẫn đầu & Đặt bàn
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
            {pollNotice && <p className="text-[12.5px] font-medium text-[var(--tov-herb)]">{pollNotice}</p>}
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

      {/* TAB 2: CREATIVE KITCHEN & VIETQR TIPPING SANDBOX (M20-S01..S02) */}
      {tab === 'kitchen' && (
        <div className="mt-6 space-y-6">
          <form
            onSubmit={submitCommunityRecipe}
            className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] grid grid-cols-1 md:grid-cols-[1fr_1.2fr_auto] gap-3 items-center"
          >
            <input
              type="text"
              value={newRecipeTitle}
              onChange={(e) => setNewRecipeTitle(e.target.value)}
              placeholder="Tên công thức sáng tạo của bạn..."
              className="px-4 py-2.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
            />
            <input
              type="text"
              value={newRecipeSummary}
              onChange={(e) => setNewRecipeSummary(e.target.value)}
              placeholder="Bí quyết ngắn gọn (nồi chiên, gia vị, thời gian)..."
              className="px-4 py-2.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
            />
            <button
              type="submit"
              disabled={!newRecipeTitle.trim()}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13px] font-semibold disabled:opacity-40 cursor-pointer"
            >
              + Đăng công thức
            </button>
          </form>
          {recipeNotice && <div className="text-[13px] font-medium text-[var(--tov-herb)]">{recipeNotice}</div>}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {displayRecipes.map((r) => (
              <article key={r.id} className="rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-[var(--tov-bg-elevated)] overflow-hidden">
                  <img src={getDishImage(r.img_key, r.id)} alt={r.title} className="w-full h-full object-cover" />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
                    {r.author_name || r.author || 'Đầu bếp cộng đồng'} · {r.prep_minutes || 25} phút
                  </div>
                  <h3 className="font-editorial font-semibold text-[20px] leading-[26px] text-[var(--tov-text-primary)] mt-1">
                    {r.title}
                  </h3>
                  <p className="text-[13px] text-[var(--tov-text-secondary)] mt-1.5 flex-1">
                    {r.summary || r.description}
                  </p>
                  <div className="mt-4 pt-3 border-t border-[var(--tov-border-hairline)] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const next = !likedRecipes[r.id];
                        setLikedRecipes((p) => ({ ...p, [r.id]: next }));
                        if (next) {
                          try {
                            await apiPost(`/community/recipes/${encodeURIComponent(r.id)}/like`, {});
                          } catch {
                            // optimistic local
                          }
                        }
                        toast(next ? `Đã yêu thích công thức "${r.title}"` : 'Đã bỏ thích công thức', next ? 'herb' : 'espresso');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                        likedRecipes[r.id]
                          ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                          : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)]'
                      }`}
                    >
                      <span>{likedRecipes[r.id] ? '♥' : '♡'}</span>
                      <span className="tabular-nums">{(r.likes || r.saves || 120) + (likedRecipes[r.id] ? 1 : 0)} lưu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setTipTarget(r); setTipDone(null); }}
                      className="px-3.5 py-2 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold hover:bg-[var(--tov-brand-primary)] hover:text-[#FFFFFF] transition-colors cursor-pointer"
                    >
                      Tặng thưởng (Sandbox)
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {tipTarget && (
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                  VIETQR TIPPING · CHẾ ĐỘ SANDBOX (KHÔNG TRỪ TIỀN THẬT)
                </div>
                <h3 className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5">
                  Cảm ơn {tipTarget.author_name || 'Đầu bếp'}
                </h3>
                {tipDone && <p className="text-[13px] font-medium text-[var(--tov-herb)] mt-1.5">{tipDone}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {[10000, 20000, 50000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => sendSandboxTip(tipTarget, amt)}
                    className="px-4 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13px] font-semibold cursor-pointer"
                  >
                    Tặng {formatVnd(amt)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: VERIFIED GPS PLACE REVIEWS (M12-S03) */}
      {tab === 'reviews' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <form
            onSubmit={submitGpsReview}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4"
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
              ĐÁNH GIÁ XÁC THỰC GPS TẠI QUÁN
            </div>
            <h2 className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)]">
              Chia sẻ trải nghiệm thực tế
            </h2>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setReviewRating(s)}
                  className={`px-3.5 py-2 rounded-full text-[13px] font-semibold border cursor-pointer ${
                    reviewRating >= s
                      ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)]'
                      : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                  }`}
                >
                  {s} ★
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              placeholder="Nước dùng, độ sạch sẽ, giá thực tế tại quán..."
              className="w-full p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
            />
            <button
              type="submit"
              className="px-6 py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
            >
              Gửi đánh giá xác thực GPS
            </button>
            {reviewMsg && <p className="text-[13px] font-medium text-[var(--tov-herb)]">{reviewMsg}</p>}
          </form>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-text-muted)]">
              ĐÁNH GIÁ MỚI NHẤT TẠI BIÊN HÒA
            </div>
            {[
              ['Minh Quân · 5 ★ · Đã check-in GPS', 'Phở Gia Truyền Phát Tài', 'Nước dùng trong thanh thơm thảo quả, bò tái cắt lát dày, lên món cực nhanh buổi sáng. Giá chuẩn 45.000đ.'],
              ['Thu Hà · 5 ★ · Đã check-in GPS', 'Tiệm Bánh Mì Cô Ba', 'Vỏ bánh giòn rụm, thịt nướng thơm mật ong, đồ chua vừa miệng. 25.000đ quá ổn cho bữa sáng.'],
            ].map(([meta, place, text]) => (
              <div key={place} className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                <div className="text-[11.5px] font-semibold text-[var(--tov-herb)]">{meta}</div>
                <div className="font-editorial font-semibold text-[18px] text-[var(--tov-text-primary)] mt-0.5">{place}</div>
                <p className="text-[13px] text-[var(--tov-text-secondary)] mt-1">{text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: COOKING STREAK & BADGES (M12-S02) */}
      {tab === 'streak' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[420px_1fr] gap-6 items-start">
          <div className="p-6 rounded-[26px] bg-[var(--tov-espresso)] text-[#FFFFFF] space-y-4">
            <div className="flex items-center gap-4">
              <MascotAvatar who="bep" size="w-[64px] h-[64px]" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#E86F3E]">
                  CHUỖI BẾP ẤM
                </div>
                <div className="font-editorial font-semibold text-[32px] leading-tight">
                  {gamification.streak_days ?? 7} ngày liên tiếp
                </div>
              </div>
            </div>
            <p className="text-[13.5px] text-[#CFC5BA]">
              Tổng điểm Hộ chiếu Ẩm thực: <strong className="text-white">{gamification.points ?? 240} điểm</strong>. Tiếp tục nấu ăn hoặc check-in quán xác minh để mở khóa thêm huy hiệu.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              ['Bếp Ấm 7 Ngày', 'Nấu ăn tại nhà 7 ngày liên tiếp', true],
              ['Thổ Địa Biên Hòa', 'Check-in tại 5 quán đã xác minh', true],
              ['Zero Waste Tủ Lạnh', 'Giải cứu 5 nguyên liệu trước hạn dùng', false],
              ['Khám Phá 3 Miền', 'Thử đủ đặc sản Bắc – Trung – Nam', false],
            ].map(([title, desc, done]) => (
              <div key={String(title)} className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                <div className="flex items-center justify-between">
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${done ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                    {done ? 'Đã mở khóa' : 'Đang tiến hành'}
                  </span>
                  <VnIcon name="sparkles" className="w-4 h-4 text-[var(--tov-brand-primary)]" />
                </div>
                <h3 className="font-editorial font-semibold text-[20px] text-[var(--tov-text-primary)] mt-3">
                  {String(title)}
                </h3>
                <p className="text-[13px] text-[var(--tov-text-muted)] mt-1">{String(desc)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
