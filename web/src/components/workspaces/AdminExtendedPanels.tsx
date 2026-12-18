import React, { useCallback, useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, apiPut, formatVnd } from '../../lib/api';
import { dishImageUrl } from '../../lib/imageMap';
import { useAppUi } from '../../lib/i18n';

interface SimpleDish {
  id: string;
  name: string;
}

interface SimplePlace {
  id: string;
  name: string;
}

export function AdminExtendedPanels({
  mode,
  dishes,
  places,
  onMutated,
}: {
  mode: 'community' | 'vouchers' | 'heritage';
  dishes: SimpleDish[];
  places: SimplePlace[];
  onMutated?: () => void;
}) {
  const { toast, confirm } = useAppUi();
  const [busy, setBusy] = useState(false);

  // Community Moderation (M20 Recipes + M12 GPS Reviews + M12 Dish Ratings + M12 Polls + M20 Tips)
  const [subComm, setSubComm] = useState<'recipes' | 'reviews' | 'dish_ratings' | 'polls' | 'tips'>('recipes');
  const [recipes, setRecipes] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [dishRatings, setDishRatings] = useState<any[]>([]);
  const [polls, setPolls] = useState<any[]>([]);
  const [tipsData, setTipsData] = useState<{ total_tips: number; total_vnd: number; payout_accounts_count: number; tips: any[]; payouts: any[] }>({
    total_tips: 0,
    total_vnd: 0,
    payout_accounts_count: 0,
    tips: [],
    payouts: [],
  });
  const [broadcastHistory, setBroadcastHistory] = useState<any[]>([]);
  const [dishStarFilter, setDishStarFilter] = useState<string>('');
  const [commQuery, setCommQuery] = useState('');
  const [modReason, setModReason] = useState('');

  // Inline Voucher Editor
  const [editVoucherId, setEditVoucherId] = useState<string | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evDiscount, setEvDiscount] = useState('');
  const [evPercent, setEvPercent] = useState('');
  const [evMinBill, setEvMinBill] = useState('');

  // Inline Trail Editor
  const [editTrailId, setEditTrailId] = useState<string | null>(null);
  const [etTitle, setEtTitle] = useState('');
  const [etSubtitle, setEtSubtitle] = useState('');
  const [etCity, setEtCity] = useState('');
  const [etBadge, setEtBadge] = useState('');

  // Bookings & Vouchers (M13)
  const [subM13, setSubM13] = useState<'vouchers' | 'bookings' | 'configs'>('vouchers');
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [bookingConfigs, setBookingConfigs] = useState<any[]>([]);
  const [cfgEdits, setCfgEdits] = useState<Record<string, { tables_per_slot: string; max_party: string; lead_minutes: string }>>({});
  const [bookingStatus, setBookingStatus] = useState('all');
  const [bookingQuery, setBookingQuery] = useState('');
  const [vCode, setVCode] = useState('');
  const [vTitle, setVTitle] = useState('');
  const [vType, setVType] = useState<'amount' | 'percent' | 'gift'>('amount');
  const [vDiscount, setVDiscount] = useState('25000');
  const [vPercent, setVPercent] = useState('15');
  const [vGift, setVGift] = useState('');
  const [vMinBill, setVMinBill] = useState('100000');
  const [vDays, setVDays] = useState('30');
  const [vPlaceIds, setVPlaceIds] = useState<string[]>([]);

  // Heritage Stories (M14), Food Trails (M15), Broadcast & Templates (M8)
  const [subM14, setSubM14] = useState<'stories' | 'trails' | 'broadcast' | 'templates'>('stories');
  const [notifTemplates, setNotifTemplates] = useState<any[]>([]);
  const [tplSlot, setTplSlot] = useState('lunch');
  const [tplTitle, setTplTitle] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [stories, setStories] = useState<any[]>([]);
  const [trails, setTrails] = useState<any[]>([]);
  const [stTitle, setStTitle] = useState('');
  const [stRegion, setStRegion] = useState('Miền Nam');
  const [stTag, setStTag] = useState('Di sản Ẩm thực');
  const [stDishId, setStDishId] = useState('');
  const [stSummary, setStSummary] = useState('');
  const [stBody, setStBody] = useState('');
  const [editStoryId, setEditStoryId] = useState<string | null>(null);

  // Trail builder
  const [trTitle, setTrTitle] = useState('');
  const [trCity, setTrCity] = useState('Biên Hòa — Đồng Nai');
  const [trBadge, setTrBadge] = useState('Nhà Thám Hiểm Biên Hòa');
  const [trSubtitle, setTrSubtitle] = useState('');
  const [trStops, setTrStops] = useState<Array<{ slot: string; time: string; place_id: string; dish_id: string; note: string }>>([
    { slot: 'sang', time: '07:30', place_id: '', dish_id: '', note: '' },
  ]);

  // M8 Broadcast
  const [bcTitle, setBcTitle] = useState('');
  const [bcBody, setBcBody] = useState('');
  const [bcRole, setBcRole] = useState<'all' | 'user' | 'owner' | 'admin'>('all');
  const [bcResult, setBcResult] = useState<string | null>(null);

  const loadCurrent = useCallback(async () => {
    try {
      if (mode === 'community') {
        const [rRes, revRes, drRes, pRes, tRes] = await Promise.all([
          apiGet<{ recipes?: any[] }>(`/admin/community/recipes?q=${encodeURIComponent(commQuery)}&limit=80`).catch(() => ({ recipes: [] })),
          apiGet<{ reviews?: any[] }>(`/admin/reviews?q=${encodeURIComponent(commQuery)}&limit=80`).catch(() => ({ reviews: [] })),
          apiGet<{ ratings?: any[] }>(
            `/admin/dish-ratings?q=${encodeURIComponent(commQuery)}${dishStarFilter ? `&rating=${encodeURIComponent(dishStarFilter)}` : ''}&limit=80`
          ).catch(() => ({ ratings: [] })),
          apiGet<{ items?: any[] }>('/admin/polls').catch(() => ({ items: [] })),
          apiGet<any>('/admin/community/tips').catch(() => null),
        ]);
        setRecipes(rRes.recipes || []);
        setReviews(revRes.reviews || []);
        setDishRatings(drRes.ratings || []);
        setPolls(pRes.items || []);
        if (tRes) setTipsData(tRes);
      } else if (mode === 'vouchers') {
        const [vRes, bRes, cRes] = await Promise.all([
          apiGet<{ vouchers?: any[]; items?: any[] }>('/admin/vouchers').catch(() => ({ vouchers: [] as any[], items: [] as any[] })),
          apiGet<{ bookings?: any[] }>(
            `/admin/bookings?status=${encodeURIComponent(bookingStatus)}&q=${encodeURIComponent(bookingQuery)}&limit=80`
          ).catch(() => ({ bookings: [] as any[] })),
          apiGet<{ items?: any[] }>('/admin/bookings/configs').catch(() => ({ items: [] as any[] })),
        ]);
        setVouchers(vRes.vouchers || vRes.items || []);
        setBookings(bRes.bookings || []);
        setBookingConfigs(cRes.items || []);
      } else if (mode === 'heritage') {
        const [sRes, tRes, bcRes, tpRes] = await Promise.all([
          apiGet<{ stories?: any[]; items?: any[] }>('/admin/stories').catch(() => ({ stories: [] as any[], items: [] as any[] })),
          apiGet<{ trails?: any[]; items?: any[] }>('/admin/trails').catch(() => ({ trails: [] as any[], items: [] as any[] })),
          apiGet<{ items?: any[] }>('/admin/notifications/broadcasts').catch(() => ({ items: [] as any[] })),
          apiGet<{ items?: any[] }>('/admin/notification-templates').catch(() => ({ items: [] as any[] })),
        ]);
        setStories(sRes.stories || sRes.items || []);
        setTrails(tRes.trails || tRes.items || []);
        setBroadcastHistory(bcRes.items || []);
        setNotifTemplates(tpRes.items || []);
      }
    } catch {
      // keep existing state
    }
  }, [mode, commQuery, dishStarFilter, bookingStatus, bookingQuery]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      loadCurrent();
    }, 180);
    return () => window.clearTimeout(t);
  }, [loadCurrent]);

  // ── MODE 1: COMMUNITY MODERATION (M20 + M12) ─────────────────────────────────
  if (mode === 'community') {
    return (
      <div className="space-y-5">
        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                KIỂM DUYỆT NỘI DUNG CỘNG ĐỒNG
              </div>
              <h2 className="font-editorial font-semibold text-[24px] mt-0.5">
                Công thức Cộng đồng & Đánh giá Quán GPS
              </h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSubComm('recipes')}
                className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${
                  subComm === 'recipes'
                    ? 'bg-[var(--tov-espresso)] text-white'
                    : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                }`}
              >
                Công thức cộng đồng ({recipes.length})
              </button>
              <button
                type="button"
                onClick={() => setSubComm('reviews')}
                className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${
                  subComm === 'reviews'
                    ? 'bg-[var(--tov-espresso)] text-white'
                    : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                }`}
              >
                Đánh giá Quán GPS ({reviews.length})
              </button>
              <button
                type="button"
                onClick={() => setSubComm('dish_ratings')}
                className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${
                  subComm === 'dish_ratings'
                    ? 'bg-[var(--tov-espresso)] text-white'
                    : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                }`}
              >
                ⭐ Đánh giá Món ăn ({dishRatings.length})
              </button>
              <button
                type="button"
                onClick={() => setSubComm('polls')}
                className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${
                  subComm === 'polls'
                    ? 'bg-[var(--tov-espresso)] text-white'
                    : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                }`}
              >
                🗳 Phòng Ăn nhóm ({polls.length})
              </button>
              <button
                type="button"
                onClick={() => setSubComm('tips')}
                className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${
                  subComm === 'tips'
                    ? 'bg-[var(--tov-espresso)] text-white'
                    : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                }`}
              >
                💸 Tip & Tác giả ({tipsData.total_tips})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              value={commQuery}
              onChange={(e) => setCommQuery(e.target.value)}
              placeholder={
                subComm === 'recipes'
                  ? 'Tìm tên công thức, tác giả, nhãn Zero-Waste...'
                  : subComm === 'dish_ratings'
                    ? 'Tìm tên món, nhận xét, nhãn cảm nhận, tác giả...'
                    : 'Tìm nội dung đánh giá, tên quán, người gửi...'
              }
              className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <input
              value={modReason}
              onChange={(e) => setModReason(e.target.value)}
              placeholder="Lý do gỡ nội dung (ghi vào Audit Log nếu xóa)..."
              className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            {subComm === 'dish_ratings' && (
              <select
                value={dishStarFilter}
                onChange={(e) => setDishStarFilter(e.target.value)}
                className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              >
                <option value="">Tất cả số sao</option>
                <option value="5">5 sao ★</option>
                <option value="4">4 sao ★</option>
                <option value="3">3 sao ★</option>
                <option value="2">2 sao ★</option>
                <option value="1">1 sao ★</option>
              </select>
            )}
          </div>

          {subComm === 'recipes' ? (
            recipes.length === 0 ? (
              <p className="text-[13.5px] text-[var(--tov-text-muted)]">Không có công thức cộng đồng nào khớp bộ lọc.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {recipes.map((r) => (
                  <div key={r.id} className="py-3.5 flex flex-wrap items-start justify-between gap-3 text-[13px]">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <img
                        src={dishImageUrl(r.photo_url, r.id, r.title)}
                        alt={r.title}
                        className="w-14 h-14 rounded-[12px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="font-semibold flex flex-wrap items-center gap-2">
                          <span>{r.title}</span>
                          {r.zero_waste_tag && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
                              {r.zero_waste_tag}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[var(--tov-text-muted)]">
                          Tác giả: <strong>{r.author || 'Cộng đồng'}</strong> · {r.prep_time_minutes || 20}p · ♥ {r.likes_count ?? r.likes ?? 0} thích · 💬 {r.comments_count ?? 0} bình luận · Tip {(r.tips_received_vnd ?? r.tips_vnd) ? formatVnd(r.tips_received_vnd ?? r.tips_vnd) : '0đ'}
                        </div>
                        <div className="text-[11.5px] text-[var(--tov-text-secondary)]">
                          Nguyên liệu: {(r.ingredients || []).slice(0, 5).join(', ') || 'Chưa liệt kê'}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {(r.inferred_allergens || []).length > 0 ? (
                            (r.inferred_allergens || []).map((a: string) => (
                              <span key={a} className="px-2 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[10px] font-semibold">
                                🛡 {ALLERGY_LABEL[a] || a}
                              </span>
                            ))
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-semibold">
                              ✓ Không có 9 dị nguyên phổ biến
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPost(`/admin/community/recipes/${encodeURIComponent(r.id)}/promote`, {
                              reason: `Thăng hạng công thức cộng đồng "${r.title}" lên hàng đợi danh mục chính`,
                            });
                            toast(`Đã đưa "${r.title}" vào hàng đợi AI/Đề xuất để duyệt lên Danh mục chính!`, 'herb');
                            onMutated?.();
                          } catch (err) {
                            toast((err as Error).message || 'Không thể thăng hạng công thức', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer"
                      >
                        ⬆ Lên danh mục
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Gỡ công thức "${r.title}"?`,
                            message: 'Công thức cộng đồng cùng toàn bộ bình luận sẽ bị xóa và ghi vào Audit Log.',
                            confirmLabel: 'Gỡ bài',
                          });
                          if (!ok) return;
                          setBusy(true);
                          try {
                            await apiDelete(`/admin/community/recipes/${encodeURIComponent(r.id)}`, {
                              reason: modReason.trim() || 'Gỡ công thức cộng đồng vi phạm quy chuẩn từ Admin CMS',
                            });
                            toast(`Đã gỡ công thức "${r.title}" và ghi Audit Log`, 'espresso');
                            await loadCurrent();
                            onMutated?.();
                          } catch (err) {
                            toast((err as Error).message || 'Không thể gỡ công thức', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                      >
                        Gỡ bài
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : subComm === 'reviews' ? (
            reviews.length === 0 ? (
              <p className="text-[13.5px] text-[var(--tov-text-muted)]">Không có đánh giá GPS nào khớp bộ lọc.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {reviews.map((rv) => (
                  <div key={rv.id} className="py-3.5 flex flex-wrap items-start justify-between gap-3 text-[13px]">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-semibold flex flex-wrap items-center gap-2">
                        <span>{rv.place_name || rv.place_id}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px] font-bold">
                          ★ {rv.rating}/5
                        </span>
                        {typeof rv.distance_m === 'number' && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
                            GPS {rv.distance_m}m
                          </span>
                        )}
                        {rv.is_demo && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px]">Dữ liệu demo</span>}
                      </div>
                      <p className="text-[13px] text-[var(--tov-text-primary)]">{rv.text}</p>
                      <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                        Người viết: <strong>{rv.author_name || 'Người dùng'}</strong>
                        {rv.visited_at ? ` · ${new Date(rv.visited_at).toLocaleString('vi-VN')}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const ok = await confirm({
                          title: 'Gỡ đánh giá quán này?',
                          message: 'Đánh giá GPS sẽ bị xóa, điểm quán sẽ được tính lại và hành động được ghi vào Audit Log.',
                          confirmLabel: 'Gỡ đánh giá',
                        });
                        if (!ok) return;
                        setBusy(true);
                        try {
                          await apiDelete(`/admin/reviews/${encodeURIComponent(rv.id)}`, {
                            reason: modReason.trim() || 'Gỡ đánh giá vi phạm tiêu chuẩn cộng đồng từ Admin CMS',
                          });
                          toast('Đã gỡ đánh giá quán và ghi Audit Log', 'espresso');
                          await loadCurrent();
                          onMutated?.();
                        } catch (err) {
                          toast((err as Error).message || 'Không thể gỡ đánh giá', 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer shrink-0"
                    >
                      Gỡ đánh giá
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : subComm === 'dish_ratings' ? (
            dishRatings.length === 0 ? (
              <p className="text-[13.5px] text-[var(--tov-text-muted)]">Chưa có đánh giá món ăn nào khớp bộ lọc.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {dishRatings.map((dr) => (
                  <div key={dr.id} className="py-3.5 flex flex-wrap items-start justify-between gap-3 text-[13px]">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-semibold flex flex-wrap items-center gap-2">
                        <span>{dr.dish_name || dr.dish_id}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px] font-bold">
                          ★ {dr.rating}/5
                        </span>
                        {(dr.tags || []).map((tg: string) => (
                          <span key={tg} className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-medium">
                            {tg}
                          </span>
                        ))}
                      </div>
                      {dr.comment && <p className="text-[13px] text-[var(--tov-text-primary)]">{dr.comment}</p>}
                      <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                        Thực khách: <strong>{dr.author_name || 'Thực khách'}</strong>
                        {dr.updated_at ? ` · ${new Date(dr.updated_at).toLocaleString('vi-VN')}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await apiDelete(`/admin/dish-ratings/${encodeURIComponent(dr.id)}`, {
                            reason: modReason.trim() || 'Gỡ đánh giá món ăn vi phạm tiêu chuẩn từ Admin CMS',
                          });
                          toast('Đã gỡ đánh giá món ăn và ghi Audit Log', 'espresso');
                          await loadCurrent();
                          onMutated?.();
                        } catch (err) {
                          toast((err as Error).message || 'Không thể gỡ đánh giá món', 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer shrink-0"
                    >
                      Gỡ đánh giá
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : subComm === 'polls' ? (
            polls.length === 0 ? (
              <p className="text-[13.5px] text-[var(--tov-text-muted)]">Chưa có phòng ăn nhóm nào trên hệ thống.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
                {polls.map((pl) => (
                  <div key={pl.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold flex flex-wrap items-center gap-2">
                        <span>{pl.title}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${pl.status === 'open' ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                          {pl.status === 'open' ? 'Đang mở vote' : 'Đã chốt'}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">
                        {pl.member_count} thành viên · {pl.candidate_count} món ứng viên
                        {pl.winner_dish_name ? ` · Món thắng: ${pl.winner_dish_name}` : ''}
                        {(pl.combined_allergies || []).length > 0 ? ` · Chặn dị ứng: ${pl.combined_allergies.join(', ')}` : ''}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      {pl.status === 'open' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiPost(`/admin/polls/${encodeURIComponent(pl.id)}/close`, { reason: modReason.trim() || 'Đóng phòng ăn nhóm từ Admin CMS' });
                              toast('Đã đóng phòng ăn nhóm', 'espresso');
                              await loadCurrent();
                            } catch (err) {
                              toast((err as Error).message, 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                        >
                          Đóng phòng
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Xóa phòng ăn nhóm "${pl.title || pl.id}"?`,
                            message: 'Phòng bình chọn nhóm này sẽ bị xóa vĩnh viễn và ghi vào Audit Log.',
                            confirmLabel: 'Xóa phòng',
                          });
                          if (!ok) return;
                          setBusy(true);
                          try {
                            await apiDelete(`/admin/polls/${encodeURIComponent(pl.id)}`, { reason: modReason.trim() || 'Xóa phòng ăn nhóm vi phạm' });
                            toast('Đã xóa phòng ăn nhóm & ghi Audit Log', 'espresso');
                            await loadCurrent();
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12.5px]">
                <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[11px] text-[var(--tov-text-muted)]">TỔNG LƯỢT ỦNG HỘ TÁC GIẢ</div>
                  <div className="font-editorial font-semibold text-[22px] mt-0.5">{tipsData.total_tips}</div>
                </div>
                <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[11px] text-[var(--tov-text-muted)]">GIÁ TRỊ XÁC NHẬN (GỒM SANDBOX)</div>
                  <div className="font-editorial font-semibold text-[22px] mt-0.5">{formatVnd(tipsData.total_vnd)}</div>
                </div>
                <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[11px] text-[var(--tov-text-muted)]">TÀI KHOẢN NHẬN TIP TÁC GIẢ</div>
                  <div className="font-editorial font-semibold text-[22px] mt-0.5">{tipsData.payout_accounts_count}</div>
                </div>
              </div>
              {tipsData.tips.length === 0 ? (
                <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có giao dịch ủng hộ tác giả nào.</p>
              ) : (
                <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
                  {tipsData.tips.map((tp: any) => (
                    <div key={tp.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold flex items-center gap-2">
                          <span>{tp.recipe_title || tp.recipe_id}</span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">{tp.status}</span>
                        </div>
                        <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                          {tp.created_at ? new Date(tp.created_at).toLocaleString('vi-VN') : ''}
                        </div>
                      </div>
                      <div className="font-bold tabular-nums">{formatVnd(tp.amount_vnd || 0)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── MODE 2: BOOKINGS & VOUCHERS (M13) ────────────────────────────────────────
  if (mode === 'vouchers') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubM13('vouchers')}
            className={`px-4 py-2 rounded-full text-[13px] font-semibold cursor-pointer ${
              subM13 === 'vouchers'
                ? 'bg-[var(--tov-espresso)] text-white'
                : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
            }`}
          >
            🎟 Quản lý Voucher ưu đãi ({vouchers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubM13('bookings')}
            className={`px-4 py-2 rounded-full text-[13px] font-semibold cursor-pointer ${
              subM13 === 'bookings'
                ? 'bg-[var(--tov-espresso)] text-white'
                : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
            }`}
          >
            📅 Lịch Đặt bàn toàn hệ thống ({bookings.length})
          </button>
          <button
            type="button"
            onClick={() => setSubM13('configs')}
            className={`px-4 py-2 rounded-full text-[13px] font-semibold cursor-pointer ${
              subM13 === 'configs'
                ? 'bg-[var(--tov-espresso)] text-white'
                : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
            }`}
          >
            ⚙ Cấu hình Quán đặt bàn ({bookingConfigs.filter((c) => c.enabled).length}/{bookingConfigs.length})
          </button>
        </div>

        {subM13 === 'vouchers' ? (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await apiPost('/admin/vouchers', {
                    code: vCode.trim().toUpperCase(),
                    title: vTitle.trim(),
                    discount_type: vType,
                    discount_vnd: vType === 'amount' ? Number(vDiscount) : 0,
                    percent: vType === 'percent' ? Number(vPercent) : undefined,
                    gift: vType === 'gift' ? vGift.trim() : undefined,
                    min_bill_vnd: Number(vMinBill) || 100000,
                    days_valid: Number(vDays) || 30,
                    place_ids: vPlaceIds,
                  });
                  toast(`Đã tạo mã ưu đãi ${vCode.trim().toUpperCase()}!`, 'herb');
                  setVCode('');
                  setVTitle('');
                  setVGift('');
                  setVPlaceIds([]);
                  await loadCurrent();
                  onMutated?.();
                } catch (err) {
                  toast((err as Error).message || 'Không tạo được voucher', 'danger');
                } finally {
                  setBusy(false);
                }
              }}
              className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4"
            >
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                  TẠO MÃ ƯU ĐÃI MỚI
                </div>
                <h2 className="font-editorial font-semibold text-[22px] mt-0.5">Phát hành Voucher mới cho người dùng</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  required
                  value={vCode}
                  onChange={(e) => setVCode(e.target.value.toUpperCase())}
                  placeholder="Mã code (vd: BIENHOA30K)"
                  className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] font-mono"
                />
                <input
                  required
                  value={vTitle}
                  onChange={(e) => setVTitle(e.target.value)}
                  placeholder="Tiêu đề (vd: Giảm 30k hóa đơn từ 150k)"
                  className="sm:col-span-2 px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <select
                  value={vType}
                  onChange={(e) => setVType(e.target.value as 'amount' | 'percent' | 'gift')}
                  className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                >
                  <option value="amount">Giảm tiền cố định (đ)</option>
                  <option value="percent">Giảm phần trăm (%)</option>
                  <option value="gift">Quà tặng kèm</option>
                </select>
                {vType === 'amount' && (
                  <input
                    type="number"
                    value={vDiscount}
                    onChange={(e) => setVDiscount(e.target.value)}
                    placeholder="Số tiền giảm (đ)"
                    className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                  />
                )}
                {vType === 'percent' && (
                  <input
                    type="number"
                    min={1}
                    max={80}
                    value={vPercent}
                    onChange={(e) => setVPercent(e.target.value)}
                    placeholder="Phần trăm giảm (%)"
                    className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                  />
                )}
                {vType === 'gift' && (
                  <input
                    value={vGift}
                    onChange={(e) => setVGift(e.target.value)}
                    placeholder="Tên quà tặng (vd: 1 ly trà tắc)"
                    className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                  />
                )}
                <input
                  type="number"
                  value={vMinBill}
                  onChange={(e) => setVMinBill(e.target.value)}
                  placeholder="Hóa đơn tối thiểu (đ)"
                  className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={vDays}
                  onChange={(e) => setVDays(e.target.value)}
                  placeholder="Hạn dùng (ngày)"
                  className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
              </div>
              {places.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">
                    Áp dụng tại quán (để trống = áp dụng toàn hệ thống):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {places.slice(0, 12).map((p) => {
                      const active = vPlaceIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            setVPlaceIds((prev) => (active ? prev.filter((x) => x !== p.id) : [...prev, p.id]))
                          }
                          className={`px-2.5 py-1 rounded-full text-[11.5px] border cursor-pointer ${
                            active
                              ? 'bg-[var(--tov-herb)] text-white border-transparent font-semibold'
                              : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                          }`}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
              >
                + Phát hành Voucher
              </button>
            </form>

            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-editorial font-semibold text-[20px]">Danh sách Voucher hiện hành ({vouchers.length})</h3>
              {vouchers.length === 0 ? (
                <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có mã ưu đãi nào.</p>
              ) : (
                <div className="divide-y divide-[var(--tov-border-hairline)]">
                  {vouchers.map((v) => {
                    const isActive = v.active !== false;
                    const isEditing = editVoucherId === v.id;
                    return (
                      <div key={v.id} className="py-3 space-y-2 text-[13px]">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-semibold flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[var(--tov-brand-primary)]">{v.code}</span>
                              <span>{v.title}</span>
                              <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${isActive ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                                {isActive ? 'Đang chạy' : 'Tạm dừng'}
                              </span>
                              {v.is_demo && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px]">Dữ liệu demo</span>}
                            </div>
                            <div className="text-[12px] text-[var(--tov-text-muted)] flex flex-wrap gap-x-2 gap-y-0.5">
                              <span>Đơn tối thiểu {formatVnd(v.min_bill_vnd || 0)}</span>
                              <span>· HSD: {v.expires_at ? new Date(v.expires_at).toLocaleDateString('vi-VN') : 'Không giới hạn'}</span>
                              <span className="text-[var(--tov-herb)] font-medium">
                                · Đã lưu: {v.saved_count ?? 0} · Đã dùng: {v.redeemed_count ?? 0}
                                {(v.total_discount_vnd || 0) > 0 ? ` (Tổng giảm ${formatVnd(v.total_discount_vnd)})` : ''}
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                if (isEditing) {
                                  setEditVoucherId(null);
                                } else {
                                  setEditVoucherId(v.id);
                                  setEvTitle(v.title || '');
                                  setEvDiscount(String(v.discount_vnd || 0));
                                  setEvPercent(String(v.percent || 10));
                                  setEvMinBill(String(v.min_bill_vnd || 0));
                                }
                              }}
                              className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                            >
                              {isEditing ? 'Đóng' : 'Sửa'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await apiPatch(`/admin/vouchers/${encodeURIComponent(v.id)}`, { active: !isActive });
                                  toast(isActive ? `Đã tạm dừng mã ${v.code}` : `Đã kích hoạt lại mã ${v.code}`, 'herb');
                                  await loadCurrent();
                                } catch (err) {
                                  toast((err as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
                            >
                              {isActive ? 'Tạm dừng' : 'Kích hoạt'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await apiDelete(`/admin/vouchers/${encodeURIComponent(v.id)}`, { reason: `Xóa voucher ${v.code}` });
                                  toast(`Đã xóa voucher ${v.code}`, 'espresso');
                                  await loadCurrent();
                                  onMutated?.();
                                } catch (err) {
                                  toast((err as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                            >
                              Xóa
                            </button>
                          </div>
                        </div>
                        {isEditing && (
                          <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 grid grid-cols-1 sm:grid-cols-4 gap-2">
                            <input
                              value={evTitle}
                              onChange={(e) => setEvTitle(e.target.value)}
                              placeholder="Tiêu đề ưu đãi"
                              className="sm:col-span-2 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                            />
                            {v.discount_type === 'percent' ? (
                              <input
                                type="number"
                                min={1}
                                max={80}
                                value={evPercent}
                                onChange={(e) => setEvPercent(e.target.value)}
                                placeholder="% giảm"
                                className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                              />
                            ) : (
                              <input
                                type="number"
                                min={0}
                                value={evDiscount}
                                onChange={(e) => setEvDiscount(e.target.value)}
                                placeholder="Giảm (đ)"
                                className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                              />
                            )}
                            <div className="flex gap-1.5">
                              <input
                                type="number"
                                min={0}
                                value={evMinBill}
                                onChange={(e) => setEvMinBill(e.target.value)}
                                placeholder="Đơn tối thiểu"
                                className="w-full px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await apiPatch(`/admin/vouchers/${encodeURIComponent(v.id)}`, {
                                      title: evTitle.trim(),
                                      ...(v.discount_type === 'percent'
                                        ? { percent: Number(evPercent) || 10 }
                                        : { discount_vnd: Number(evDiscount) || 0 }),
                                      min_bill_vnd: Number(evMinBill) || 0,
                                      reason: `Chỉnh sửa thông số voucher ${v.code}`,
                                    });
                                    toast(`Đã lưu cập nhật mã ${v.code}`, 'herb');
                                    setEditVoucherId(null);
                                    await loadCurrent();
                                  } catch (err) {
                                    toast((err as Error).message || 'Không cập nhật được voucher', 'danger');
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold shrink-0 cursor-pointer"
                              >
                                Lưu
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : subM13 === 'bookings' ? (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[22px]">Giám sát Đặt bàn toàn hệ thống ({bookings.length})</h2>
              <div className="flex flex-wrap gap-2">
                <input
                  value={bookingQuery}
                  onChange={(e) => setBookingQuery(e.target.value)}
                  placeholder="Tìm mã đặt bàn, tên quán, tên khách..."
                  className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] w-full sm:w-[220px]"
                />
                {([
                  ['all', 'Tất cả'],
                  ['active', 'Đang giữ'],
                  ['checked_in', 'Đã đến'],
                  ['completed', 'Hoàn tất'],
                  ['no_show', 'Không đến'],
                  ['cancelled', 'Đã hủy'],
                ] as const).map(([st, lbl]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setBookingStatus(st)}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                      bookingStatus === st
                        ? 'bg-[var(--tov-espresso)] text-white'
                        : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const esc = (v: unknown) => {
                      const s = String(v ?? '');
                      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
                    };
                    const header = 'code,place_name,customer_name,date,time,party_size,status,place_status,note';
                    const rows = bookings.map((b) =>
                      [b.code || b.id, b.place_name || b.place_id, b.customer_name || '', b.date || '', b.time || '', b.party_size || 2, b.status || '', b.place_status || '', b.note || '']
                        .map(esc)
                        .join(',')
                    );
                    const blob = new Blob(['\uFEFF' + [header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'taste-of-vietnam-bookings.csv';
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                    toast(`Đã xuất ${bookings.length} lượt đặt bàn (CSV)`, 'herb');
                  }}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer"
                >
                  ⬇ Xuất CSV
                </button>
              </div>
            </div>
            {bookings.length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có lượt đặt bàn nào khớp bộ lọc.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
                {bookings.map((b) => {
                  const statusBadge =
                    b.status === 'cancelled'
                      ? { label: 'Đã hủy', cls: 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]' }
                      : b.status === 'no_show'
                        ? { label: '⚠ Không đến', cls: 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' }
                        : b.status === 'rejected_by_place'
                          ? { label: 'Quán từ chối', cls: 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' }
                          : b.status === 'completed'
                            ? { label: '✔ Hoàn tất', cls: 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' }
                            : b.status === 'checked_in'
                              ? { label: '🪑 Đã check-in', cls: 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]' }
                              : b.place_status === 'confirmed'
                                ? { label: '✓ Quán đã duyệt', cls: 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' }
                                : { label: '⏳ Chờ quán duyệt', cls: 'bg-[#FEF3C7] text-[#92400E]' };
                  const canAdminCancel = !['cancelled', 'completed', 'no_show', 'rejected_by_place'].includes(b.status || '');
                  return (
                    <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[var(--tov-brand-primary)]">{b.code || b.id}</span>
                          <span>{b.place_name || b.place_id}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${statusBadge.cls}`}>
                            {statusBadge.label}
                          </span>
                        </div>
                        <div className="text-[12px] text-[var(--tov-text-muted)]">
                          {b.customer_name ? `Khách: ${b.customer_name}${b.customer_phone_masked ? ` (${b.customer_phone_masked})` : ''} · ` : ''}
                          {b.party_size || 2} khách · {b.time} ngày {b.date} {b.note ? `· Ghi chú: ${b.note}` : ''}
                        </div>
                      </div>
                      {canAdminCancel && (
                        <div className="flex flex-wrap gap-1.5 shrink-0">
                          {b.place_status !== 'confirmed' && b.status !== 'checked_in' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await apiPost(`/admin/bookings/${encodeURIComponent(b.id)}/status`, { action: 'confirm' });
                                  toast(`Đã xác nhận giữ bàn ${b.code || b.id}`, 'herb');
                                  await loadCurrent();
                                } catch (err) {
                                  toast((err as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-2.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                            >
                              ✓ Xác nhận
                            </button>
                          )}
                          {b.status !== 'checked_in' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await apiPost(`/admin/bookings/${encodeURIComponent(b.id)}/status`, { action: 'check_in' });
                                  toast(`Đã Check-in bàn ${b.code || b.id}`, 'herb');
                                  await loadCurrent();
                                } catch (err) {
                                  toast((err as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-2.5 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-semibold cursor-pointer"
                            >
                              🪑 Check-in
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await apiPost(`/admin/bookings/${encodeURIComponent(b.id)}/status`, { action: 'complete' });
                                  toast(`Đã hoàn tất bàn ${b.code || b.id}`, 'herb');
                                  await loadCurrent();
                                } catch (err) {
                                  toast((err as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-2.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                            >
                              ✔ Hoàn tất
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/admin/bookings/${encodeURIComponent(b.id)}/status`, { action: 'no_show' });
                                toast(`Đã đánh dấu Không đến & nhả bàn ${b.code || b.id}`, 'espresso');
                                await loadCurrent();
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                          >
                            Không đến
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/admin/bookings/${encodeURIComponent(b.id)}/status`, {
                                  action: 'cancel',
                                  reason: 'Quản trị viên hủy bàn & giải phóng khung giờ',
                                });
                                toast(`Đã hủy mã đặt bàn ${b.code || b.id} và trả lại slot bàn`, 'espresso');
                                await loadCurrent();
                                onMutated?.();
                              } catch (err) {
                                toast((err as Error).message || 'Không hủy được đặt bàn', 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-2.5 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                          >
                            Hủy bàn
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                CẤU HÌNH ĐẶT BÀN THEO QUÁN
              </div>
              <h2 className="font-editorial font-semibold text-[22px] mt-0.5">
                Bật / Tắt & Giới hạn Số bàn theo Khung giờ
              </h2>
            </div>
            {bookingConfigs.length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có quán nào trong hệ thống.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
                {bookingConfigs.map((c) => {
                  const draft = cfgEdits[c.place_id] || {
                    tables_per_slot: String(c.tables_per_slot ?? 5),
                    max_party: String(c.max_party ?? 10),
                    lead_minutes: String(c.lead_minutes ?? 30),
                  };
                  return (
                    <div key={c.place_id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold flex flex-wrap items-center gap-2">
                          <span>{c.place_name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                              c.enabled
                                ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                                : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                            }`}
                          >
                            {c.enabled ? '✓ Đang mở đặt bàn' : 'Chưa bật đặt bàn'}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">{c.address || c.place_id}</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-[11px] text-[var(--tov-text-muted)] flex items-center gap-1">
                          <span>Bàn/khung:</span>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={draft.tables_per_slot}
                            onChange={(e) =>
                              setCfgEdits((m) => ({ ...m, [c.place_id]: { ...draft, tables_per_slot: e.target.value } }))
                            }
                            className="w-[56px] px-2 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-primary)]"
                          />
                        </label>
                        <label className="text-[11px] text-[var(--tov-text-muted)] flex items-center gap-1">
                          <span>Khách tối đa:</span>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={draft.max_party}
                            onChange={(e) =>
                              setCfgEdits((m) => ({ ...m, [c.place_id]: { ...draft, max_party: e.target.value } }))
                            }
                            className="w-[56px] px-2 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-primary)]"
                          />
                        </label>
                        <label className="text-[11px] text-[var(--tov-text-muted)] flex items-center gap-1">
                          <span>Đặt trước (p):</span>
                          <input
                            type="number"
                            min={0}
                            max={240}
                            value={draft.lead_minutes}
                            onChange={(e) =>
                              setCfgEdits((m) => ({ ...m, [c.place_id]: { ...draft, lead_minutes: e.target.value } }))
                            }
                            className="w-[58px] px-2 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-primary)]"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiPut(`/admin/bookings/configs/${encodeURIComponent(c.place_id)}`, {
                                tables_per_slot: Number(draft.tables_per_slot) || 5,
                                max_party: Number(draft.max_party) || 10,
                                lead_minutes: Number(draft.lead_minutes) || 30,
                                reason: `Cập nhật cấu hình đặt bàn cho ${c.place_name}`,
                              });
                              toast(`Đã lưu cấu hình đặt bàn cho "${c.place_name}"`, 'herb');
                              await loadCurrent();
                              onMutated?.();
                            } catch (err) {
                              toast((err as Error).message || 'Không lưu được cấu hình', 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                        >
                          {c.enabled ? 'Lưu' : 'Bật đặt bàn'}
                        </button>
                        {c.enabled && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiDelete(`/admin/bookings/configs/${encodeURIComponent(c.place_id)}`, {
                                  reason: `Tắt đặt bàn cho ${c.place_name}`,
                                });
                                toast(`Đã tắt đặt bàn cho "${c.place_name}"`, 'espresso');
                                await loadCurrent();
                                onMutated?.();
                              } catch (err) {
                                toast((err as Error).message || 'Không tắt được đặt bàn', 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                          >
                            Tắt
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ── MODE 3: HERITAGE STORIES (M14), FOOD TRAILS (M15) & BROADCAST (M8) ───────
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['stories', `📜 Câu chuyện Di sản (${stories.length})`],
            ['trails', `🗺 Hành trình Food Trail & QR (${trails.length})`],
            ['broadcast', '📣 Gửi Thông báo Hệ thống'],
            ['templates', `🔔 Mẫu Nhắc bữa (${notifTemplates.length})`],
          ] as const
        ).map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubM14(id)}
            className={`px-4 py-2 rounded-full text-[13px] font-semibold cursor-pointer ${
              subM14 === id
                ? 'bg-[var(--tov-espresso)] text-white'
                : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {subM14 === 'stories' && (
        <>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const payload = {
                  title: stTitle.trim(),
                  region: stRegion,
                  tag: stTag.trim() || 'Di sản Ẩm thực',
                  dish_id: stDishId || null,
                  summary: stSummary.trim(),
                  body: stBody.trim(),
                };
                if (editStoryId) {
                  await apiPatch(`/admin/stories/${encodeURIComponent(editStoryId)}`, payload);
                  toast('Đã cập nhật bài viết di sản!', 'herb');
                } else {
                  await apiPost('/admin/stories', payload);
                  toast('Đã xuất bản bài viết di sản mới!', 'herb');
                }
                setEditStoryId(null);
                setStTitle('');
                setStSummary('');
                setStBody('');
                setStDishId('');
                await loadCurrent();
                onMutated?.();
              } catch (err) {
                toast((err as Error).message || 'Không lưu được câu chuyện', 'danger');
              } finally {
                setBusy(false);
              }
            }}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[22px]">
                {editStoryId ? 'Chỉnh sửa bài viết Di sản' : '+ Soạn Câu chuyện Di sản Ẩm thực'}
              </h2>
              {editStoryId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditStoryId(null);
                    setStTitle('');
                    setStSummary('');
                    setStBody('');
                  }}
                  className="text-[12px] font-semibold text-[var(--tov-text-muted)] cursor-pointer"
                >
                  Hủy sửa
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                required
                value={stTitle}
                onChange={(e) => setStTitle(e.target.value)}
                placeholder="Tiêu đề bài viết (vd: Gỏi Cá Tân Mai Biên Hòa)"
                className="sm:col-span-2 px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <select
                value={stRegion}
                onChange={(e) => setStRegion(e.target.value)}
                className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              >
                <option value="Miền Bắc">Miền Bắc</option>
                <option value="Miền Trung">Miền Trung</option>
                <option value="Miền Nam">Miền Nam</option>
                <option value="Toàn quốc">Toàn quốc</option>
              </select>
              <select
                value={stDishId}
                onChange={(e) => setStDishId(e.target.value)}
                className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              >
                <option value="">Liên kết món (tùy chọn)</option>
                {dishes.slice(0, 60).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              value={stSummary}
              onChange={(e) => setStSummary(e.target.value)}
              placeholder="Tóm tắt ngắn hiển thị ngoài thẻ (1–2 câu)..."
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <textarea
              rows={3}
              value={stBody}
              onChange={(e) => setStBody(e.target.value)}
              placeholder="Nội dung chi tiết (mỗi dòng là 1 đoạn văn)..."
              className="w-full p-3.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {editStoryId ? 'Lưu cập nhật bài viết' : 'Xuất bản bài Di sản'}
            </button>
          </form>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-editorial font-semibold text-[20px]">Kho Câu chuyện Di sản ({stories.length})</h3>
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
              {stories.map((s) => (
                <div key={s.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5 max-w-[700px]">
                    <div className="font-semibold flex flex-wrap items-center gap-2">
                      <span>{s.title}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
                        {s.region || 'Việt Nam'}
                      </span>
                      {s.is_demo && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px]">Dữ liệu demo</span>}
                    </div>
                    <p className="text-[12.5px] text-[var(--tov-text-muted)] line-clamp-2">{s.summary}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditStoryId(s.id);
                        setStTitle(s.title || '');
                        setStRegion(s.region || 'Miền Nam');
                        setStTag(s.tag || 'Di sản Ẩm thực');
                        setStDishId(s.dish_id || '');
                        setStSummary(s.summary || '');
                        setStBody(Array.isArray(s.body) ? s.body.join('\n') : String(s.body || ''));
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await apiDelete(`/admin/stories/${encodeURIComponent(s.id)}`, { reason: `Xóa bài viết di sản ${s.title}` });
                          toast('Đã xóa bài viết di sản', 'espresso');
                          await loadCurrent();
                          onMutated?.();
                        } catch (err) {
                          toast((err as Error).message, 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {subM14 === 'trails' && (
        <>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiPost('/admin/trails', {
                  title: trTitle.trim(),
                  city: trCity.trim(),
                  badge: trBadge.trim(),
                  subtitle: trSubtitle.trim(),
                  stops: trStops.filter((s) => s.place_id && s.dish_id),
                });
                toast('Đã tạo hành trình Food Trail mới kèm mã QR trạm dừng!', 'herb');
                setTrTitle('');
                setTrSubtitle('');
                setTrStops([{ slot: 'sang', time: '07:30', place_id: '', dish_id: '', note: '' }]);
                await loadCurrent();
                onMutated?.();
              } catch (err) {
                toast((err as Error).message || 'Không tạo được Food Trail', 'danger');
              } finally {
                setBusy(false);
              }
            }}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3.5"
          >
            <h2 className="font-editorial font-semibold text-[22px]">+ Tạo Hành trình Food Trail & Mã QR</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                required
                value={trTitle}
                onChange={(e) => setTrTitle(e.target.value)}
                placeholder="Tên hành trình (vd: Food Tour Bửu Long 1 ngày)"
                className="sm:col-span-2 px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <input
                value={trCity}
                onChange={(e) => setTrCity(e.target.value)}
                placeholder="Thành phố / Khu vực"
                className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <input
                value={trSubtitle}
                onChange={(e) => setTrSubtitle(e.target.value)}
                placeholder="Mô tả ngắn hành trình..."
                className="sm:col-span-2 px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <input
                value={trBadge}
                onChange={(e) => setTrBadge(e.target.value)}
                placeholder="Tên huy hiệu hoàn thành"
                className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Các trạm dừng ({trStops.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setTrStops((prev) => [
                      ...prev,
                      { slot: ['sang', 'trua', 'xe', 'toi'][prev.length % 4], time: '12:00', place_id: '', dish_id: '', note: '' },
                    ])
                  }
                  className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer"
                >
                  + Thêm trạm
                </button>
              </div>
              {trStops.map((st, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-5 gap-2 p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <select
                    value={st.slot}
                    onChange={(e) => setTrStops((arr) => arr.map((x, i) => (i === idx ? { ...x, slot: e.target.value } : x)))}
                    className="w-full min-w-0 px-2.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    <option value="sang">Sáng</option>
                    <option value="trua">Trưa</option>
                    <option value="xe">Xế</option>
                    <option value="toi">Tối</option>
                  </select>
                  <select
                    required
                    value={st.place_id}
                    onChange={(e) => setTrStops((arr) => arr.map((x, i) => (i === idx ? { ...x, place_id: e.target.value } : x)))}
                    className="w-full min-w-0 px-2.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    <option value="">Chọn quán...</option>
                    {places.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  <select
                    required
                    value={st.dish_id}
                    onChange={(e) => setTrStops((arr) => arr.map((x, i) => (i === idx ? { ...x, dish_id: e.target.value } : x)))}
                    className="w-full min-w-0 px-2.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    <option value="">Chọn món...</option>
                    {dishes.slice(0, 60).map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                  <input
                    value={st.note}
                    onChange={(e) => setTrStops((arr) => arr.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x)))}
                    placeholder="Ghi chú trải nghiệm..."
                    className="w-full min-w-0 px-2.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                  />
                  <div className="flex items-center gap-1.5">
                    <input
                      value={st.time}
                      onChange={(e) => setTrStops((arr) => arr.map((x, i) => (i === idx ? { ...x, time: e.target.value } : x)))}
                      placeholder="07:30"
                      className="flex-1 sm:flex-none sm:w-20 min-w-0 px-2 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                    />
                    {trStops.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setTrStops((arr) => arr.filter((_, i) => i !== idx))}
                        className="px-2 py-1 rounded-full text-[var(--tov-danger)] text-[12px] font-bold cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            >
              Tạo Food Trail
            </button>
          </form>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-editorial font-semibold text-[20px]">Danh sách Hành trình Food Trail ({trails.length})</h3>
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
              {trails.map((tr) => {
                const isEditingTr = editTrailId === tr.id;
                return (
                <div key={tr.id} className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold flex flex-wrap items-center gap-2">
                      <span>{tr.title}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
                        {(tr.stops || []).length} trạm · {tr.city}
                      </span>
                      {tr.is_demo && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px]">Dữ liệu demo</span>}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          try {
                            const qrRes = await apiGet<{ stops?: Array<{ place_name?: string; dish_name?: string; slot_label?: string; qr_token?: string; qr_svg_data_url?: string }> }>(`/tourism/trails/${encodeURIComponent(tr.id)}/qr-codes`);
                            const stops = qrRes.stops || [];
                            const w = window.open('', '_blank', 'width=820,height=920');
                            if (!w) { toast('Trình duyệt đang chặn cửa sổ in Standee', 'danger'); return; }
                            const esc = (s: string) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                            const cards = stops.map((st, idx) => `
                              <div class="card">
                                <div class="eyebrow">HỘ CHIẾU ẨM THỰC · ${esc(tr.city || 'BIÊN HÒA')}</div>
                                <h2>${esc(st.place_name || `Trạm #${idx + 1}`)}</h2>
                                <div class="dish">Món gợi ý: <strong>${esc(st.dish_name || 'Đặc sản tại quán')}</strong> (${esc(st.slot_label || '')})</div>
                                ${st.qr_svg_data_url ? `<img class="qr" src="${st.qr_svg_data_url}" alt="QR" />` : `<div class="code">${esc(st.qr_token || '')}</div>`}
                                <div class="token">Mã check-in: <strong>${esc(st.qr_token || '')}</strong></div>
                                <div class="cta">Quét mã hoặc nhập trên <strong>Taste of Vietnam</strong> để đóng dấu Hộ chiếu & nhận huy hiệu <strong>${esc(tr.badge || 'Thổ địa')}</strong>!</div>
                              </div>
                            `).join('');
                            w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"/><title>Standee QR · ${esc(tr.title)}</title><style>
                              body{font-family:system-ui,-apple-system,sans-serif;background:#faf5ee;color:#18120f;padding:24px;margin:0}
                              .top{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}
                              .btn{background:#e8452c;color:#fff;border:0;padding:10px 20px;border-radius:999px;font-weight:700;cursor:pointer}
                              .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:20px}
                              .card{background:#fff;border:2px solid #e8452c;border-radius:20px;padding:22px;text-align:center;page-break-inside:avoid}
                              .eyebrow{font-size:11px;font-weight:800;letter-spacing:.12em;color:#e8452c}
                              h2{margin:8px 0 4px;font-size:20px}
                              .dish{font-size:13px;color:#5a4d45;margin-bottom:14px}
                              .qr{width:170px;height:170px;margin:0 auto 10px;display:block}
                              .token{font-size:13px;background:#faf5ee;display:inline-block;padding:4px 12px;border-radius:99px;margin-bottom:10px}
                              .cta{font-size:12px;color:#5a4d45;line-height:1.45}
                              @media print{.top{display:none}body{background:#fff;padding:0}}
                            </style></head><body><div class="top"><strong>Standee QR đặt bàn · ${esc(tr.title)}</strong><button class="btn" onclick="window.print()">🖨 In A5 / Lưu PDF</button></div><div class="grid">${cards}</div></body></html>`);
                            w.document.close();
                          } catch (err) {
                            toast((err as Error).message || 'Không tải được mã QR Food Trail', 'danger');
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold cursor-pointer"
                      >
                        🖨 In Standee QR quán
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (isEditingTr) {
                            setEditTrailId(null);
                          } else {
                            setEditTrailId(tr.id);
                            setEtTitle(tr.title || '');
                            setEtSubtitle(tr.subtitle || '');
                            setEtCity(tr.city || '');
                            setEtBadge(tr.badge || '');
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                      >
                        {isEditingTr ? 'Đóng' : 'Sửa'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Xóa hành trình Food Trail "${tr.title}"?`,
                            message: 'Hành trình Food Trail này sẽ bị xóa vĩnh viễn khỏi hệ thống.',
                            confirmLabel: 'Xóa hành trình',
                          });
                          if (!ok) return;
                          setBusy(true);
                          try {
                            await apiDelete(`/admin/trails/${encodeURIComponent(tr.id)}`, { reason: `Xóa Food Trail ${tr.title}` });
                            toast('Đã xóa hành trình Food Trail', 'espresso');
                            await loadCurrent();
                            onMutated?.();
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                  {isEditingTr && (
                    <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        value={etTitle}
                        onChange={(e) => setEtTitle(e.target.value)}
                        placeholder="Tên hành trình"
                        className="sm:col-span-2 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                      />
                      <input
                        value={etCity}
                        onChange={(e) => setEtCity(e.target.value)}
                        placeholder="Khu vực"
                        className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                      />
                      <input
                        value={etBadge}
                        onChange={(e) => setEtBadge(e.target.value)}
                        placeholder="Tên huy hiệu"
                        className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                      />
                      <input
                        value={etSubtitle}
                        onChange={(e) => setEtSubtitle(e.target.value)}
                        placeholder="Mô tả ngắn hành trình..."
                        className="sm:col-span-3 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPatch(`/admin/trails/${encodeURIComponent(tr.id)}`, {
                              title: etTitle.trim(),
                              subtitle: etSubtitle.trim(),
                              city: etCity.trim(),
                              badge: etBadge.trim(),
                              reason: `Cập nhật thông tin Food Trail ${etTitle.trim()}`,
                            });
                            toast('Đã cập nhật hành trình Food Trail!', 'herb');
                            setEditTrailId(null);
                            await loadCurrent();
                          } catch (err) {
                            toast((err as Error).message || 'Không cập nhật được Food Trail', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer"
                      >
                        Lưu thay đổi
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 text-[11.5px]">
                    {(tr.stops || []).map((st: any, i: number) => (
                      <span key={st.id || i} className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                        {st.time} · {st.place_id} · QR: <strong className="font-mono text-[var(--tov-brand-primary)]">{st.qr_token}</strong>
                      </span>
                    ))}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {subM14 === 'broadcast' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setBcResult(null);
            try {
              const res = await apiPost<{ sent?: number; note?: string }>('/admin/notifications/broadcast', {
                title: bcTitle.trim(),
                body: bcBody.trim(),
                target_role: bcRole,
              });
              setBcResult(`Đã gửi thành công tới ${res.sent ?? 0} tài khoản (${res.note || 'Hộp thư trong ứng dụng'}).`);
              toast(`Đã gửi thông báo tới ${res.sent ?? 0} người dùng!`, 'herb');
              setBcTitle('');
              setBcBody('');
              onMutated?.();
            } catch (err) {
              toast((err as Error).message || 'Không gửi được thông báo', 'danger');
            } finally {
              setBusy(false);
            }
          }}
          className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4"
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
              THÔNG BÁO HỆ THỐNG
            </div>
            <h2 className="font-editorial font-semibold text-[22px] mt-0.5">
              Gửi thông báo tới hộp thư người dùng
            </h2>
            <p className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
              Gửi trực tiếp vào Trung tâm Thông báo trong ứng dụng và ghi Audit Log (kênh đẩy Push thiết bị chạy chế độ Sandbox).
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              required
              value={bcTitle}
              onChange={(e) => setBcTitle(e.target.value)}
              placeholder="Tiêu đề thông báo (vd: Cập nhật 30 món mới Biên Hòa)"
              className="sm:col-span-2 px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <select
              value={bcRole}
              onChange={(e) => setBcRole(e.target.value as 'all' | 'user' | 'owner' | 'admin')}
              className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            >
              <option value="all">Tất cả tài khoản thật</option>
              <option value="user">Chỉ Khách hàng (Consumer)</option>
              <option value="owner">Chỉ Chủ quán (Merchant)</option>
              <option value="admin">Chỉ Đội ngũ Admin</option>
            </select>
          </div>
          <textarea
            required
            rows={3}
            value={bcBody}
            onChange={(e) => setBcBody(e.target.value)}
            placeholder="Nội dung chi tiết gửi tới hộp thư thông báo..."
            className="w-full p-3.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            📣 Gửi thông báo hệ thống
          </button>
          {bcResult && (
            <div className="p-3.5 rounded-[14px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] font-medium">
              {bcResult}
            </div>
          )}
          <div className="pt-4 border-t border-[var(--tov-border-hairline)] space-y-2.5">
            <h3 className="font-editorial font-semibold text-[18px]">📜 Lịch sử Broadcast đã gửi ({broadcastHistory.length})</h3>
            {broadcastHistory.length === 0 ? (
              <p className="text-[12.5px] text-[var(--tov-text-muted)]">Chưa có chiến dịch thông báo nào được gửi.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)] text-[12.5px]">
                {broadcastHistory.map((bc) => (
                  <div key={bc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold flex flex-wrap items-center gap-2">
                        <span>{bc.title}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">{bc.target_role || 'all'}</span>
                      </div>
                      <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                        Gửi: <strong>{bc.sent ?? 0}</strong> · Đã đọc: <strong>{bc.read_count ?? 0}</strong> ({bc.read_rate_pct ?? 0}%)
                        {bc.sent_at ? ` · ${new Date(bc.sent_at).toLocaleString('vi-VN')}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      )}

      {subM14 === 'templates' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiPost('/admin/notification-templates', {
                  slot: tplSlot,
                  title: tplTitle.trim(),
                  body: tplBody.trim(),
                });
                toast('Đã thêm mẫu thông báo tự động!', 'herb');
                setTplTitle('');
                setTplBody('');
                await loadCurrent();
              } catch (err) {
                toast((err as Error).message, 'danger');
              } finally {
                setBusy(false);
              }
            }}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3"
          >
            <h2 className="font-editorial font-semibold text-[21px]">+ Thêm Mẫu Nhắc bữa & Thời tiết tự động</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select value={tplSlot} onChange={(e) => setTplSlot(e.target.value)} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                <option value="breakfast">🌅 Nhắc bữa sáng</option>
                <option value="lunch">☀️ Nhắc bữa trưa</option>
                <option value="dinner">🌙 Nhắc bữa tối</option>
                <option value="weather_rain">🌧 Gợi ý trời mưa</option>
                <option value="weather_hot">☀ Gợi ý trời nóng</option>
                <option value="general">📣 Chung</option>
              </select>
              <input required value={tplTitle} onChange={(e) => setTplTitle(e.target.value)} placeholder="Tiêu đề mẫu thông báo *" className="sm:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
            </div>
            <input required value={tplBody} onChange={(e) => setTplBody(e.target.value)} placeholder="Nội dung nhắc bữa ngắn gọn..." className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
              Lưu mẫu thông báo
            </button>
          </form>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] divide-y divide-[var(--tov-border-hairline)] text-[13px]">
            {notifTemplates.length === 0 ? (
              <p className="text-[var(--tov-text-muted)]">Chưa có mẫu thông báo tự động nào.</p>
            ) : (
              notifTemplates.map((tp) => (
                <div key={tp.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] font-bold">{tp.slot}</span>
                      <span>{tp.title}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${tp.active !== false ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)]'}`}>
                        {tp.active !== false ? 'Đang bật' : 'Tạm tắt'}
                      </span>
                    </div>
                    <div className="text-[12px] text-[var(--tov-text-muted)]">{tp.body}</div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await apiPatch(`/admin/notification-templates/${encodeURIComponent(tp.id)}`, { active: tp.active === false });
                          toast('Đã đổi trạng thái mẫu thông báo', 'herb');
                          await loadCurrent();
                        } catch (err) {
                          toast((err as Error).message, 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                    >
                      {tp.active !== false ? 'Tắt' : 'Bật'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await apiDelete(`/admin/notification-templates/${encodeURIComponent(tp.id)}`, { reason: `Xóa mẫu ${tp.id}` });
                          toast('Đã xóa mẫu thông báo', 'espresso');
                          await loadCurrent();
                        } catch (err) {
                          toast((err as Error).message, 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
