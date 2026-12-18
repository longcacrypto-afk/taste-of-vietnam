import React, { useEffect, useState } from 'react';
import { apiGet } from '../lib/api';
import type { RouteId } from './Shell';

interface ContributionsData {
  counts: {
    place_suggestions: number;
    dish_suggestions: number;
    reviews: number;
    cooksnaps: number;
    dish_ratings: number;
    recipes: number;
    reports: number;
  };
  place_suggestions: Array<{ id: string; name: string; address: string; status: string; review_reason?: string | null; created_at?: string }>;
  dish_suggestions: Array<{ id: string; dish_id: string; dish_name: string; note: string; status: string; review_reason?: string | null; created_at?: string }>;
  reviews: Array<{ id: string; place_name: string; rating: number; text: string; badge?: string; helpful_count?: number; visited_at?: string }>;
  cooksnaps: Array<{ id: string; dish_id: string; dish_name?: string; photo_url: string; rating: number; comment?: string; helpful_count?: number }>;
  recipes: Array<{ id: string; title: string; likes_count: number; tips_received_vnd: number; prep_time_minutes?: number }>;
  reports: Array<{ id: string; place_name: string; reason: string; evidence?: string; status: string; resolution_reason?: string | null; created_at?: string }>;
}

interface GamificationSnippet {
  contributor_points?: number;
  contributor_rank?: { tier: number; title: string; icon: string };
  next_rank?: { title: string; icon: string; points_needed: number } | null;
  contributor_badges?: Array<{ id: string; icon: string; name: string; goal: number; progress: number; earned: boolean; rule: string }>;
}

const STATUS_BADGE: Record<string, { cls: string; label: string }> = {
  approved: { cls: 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]', label: 'Đã duyệt' },
  resolved: { cls: 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]', label: 'Đã xử lý' },
  auto_paused: { cls: 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]', label: 'Đã tạm ẩn quán' },
  rejected: { cls: 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]', label: 'Chưa đạt' },
  pending_review: { cls: 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]', label: 'Chờ Admin duyệt' },
};

export const MyContributionsCard: React.FC<{ onNavigate: (r: RouteId, extra?: { dishId?: string; tab?: string }) => void }> = ({ onNavigate }) => {
  const [data, setData] = useState<ContributionsData | null>(null);
  const [gami, setGami] = useState<GamificationSnippet | null>(null);
  const [tab, setTab] = useState<'places' | 'dishes' | 'cooksnaps' | 'reports' | 'recipes'>('places');

  useEffect(() => {
    apiGet<ContributionsData>('/me/contributions').then(setData).catch(() => {});
    apiGet<GamificationSnippet>('/me/gamification').then(setGami).catch(() => {});
  }, []);

  const rank = gami?.contributor_rank || { tier: 1, title: 'Thực khách mới', icon: '🌱' };
  const pts = gami?.contributor_points ?? 0;
  const counts = data?.counts;

  return (
    <section className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-herb)]">
            THỔ ĐỊA & ĐÓNG GÓP CỘNG ĐỒNG
          </div>
          <h2 className="font-editorial font-semibold text-[20px] sm:text-[21px] mt-0.5 flex items-center gap-2">
            <span>{rank.icon}</span>
            <span>{rank.title}</span>
          </h2>
          <p className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
            <strong className="text-[var(--tov-text-primary)] tabular-nums">{pts} điểm</strong> đóng góp
            {gami?.next_rank ? ` · Còn ${gami.next_rank.points_needed} điểm lên ${gami.next_rank.icon} ${gami.next_rank.title}` : ' · Đạt cấp bậc cao nhất'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('community', { tab: 'reviews' })}
          className="px-3.5 py-2 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold cursor-pointer"
        >
          + Đóng góp quán / món
        </button>
      </div>

      {/* Contributor Badges */}
      {gami?.contributor_badges && gami.contributor_badges.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {gami.contributor_badges.map((b) => (
            <div
              key={b.id}
              title={b.rule}
              className={`p-2.5 rounded-[14px] border text-left ${
                b.earned
                  ? 'bg-[var(--tov-herb-soft)]/70 border-[var(--tov-herb)]/40'
                  : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] opacity-75'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[18px]">{b.icon}</span>
                <span className="text-[10.5px] font-bold tabular-nums text-[var(--tov-text-muted)]">
                  {b.progress}/{b.goal}
                </span>
              </div>
              <div className="text-[12px] font-semibold text-[var(--tov-text-primary)] mt-1 leading-tight">{b.name}</div>
            </div>
          ))}
        </div>
      )}

      {/* Contributions Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(
          [
            ['places', `Quán đề xuất (${counts?.place_suggestions ?? 0})`],
            ['dishes', `Góp ý món (${counts?.dish_suggestions ?? 0})`],
            ['cooksnaps', `Cooksnap (${counts?.cooksnaps ?? 0})`],
            ['reports', `Báo cáo quán (${counts?.reports ?? 0})`],
            ['recipes', `Công thức (${counts?.recipes ?? 0})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold shrink-0 cursor-pointer transition-colors ${
              tab === k
                ? 'bg-[var(--tov-espresso)] text-white'
                : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="space-y-2">
        {tab === 'places' &&
          (data?.place_suggestions?.length ? (
            data.place_suggestions.slice(0, 6).map((p) => {
              const st = STATUS_BADGE[p.status] || STATUS_BADGE.pending_review;
              return (
                <div key={p.id} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--tov-text-primary)] truncate">{p.name}</div>
                    <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">{p.address}</div>
                    {p.status === 'rejected' && p.review_reason && (
                      <div className="text-[11px] text-[var(--tov-danger)] mt-0.5">Lý do: {p.review_reason}</div>
                    )}
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${st.cls}`}>{st.label}</span>
                </div>
              );
            })
          ) : (
            <p className="text-[12.5px] text-[var(--tov-text-muted)]">Bạn chưa đề xuất quán mới nào.</p>
          ))}

        {tab === 'dishes' &&
          (data?.dish_suggestions?.length ? (
            data.dish_suggestions.slice(0, 6).map((d) => {
              const st = STATUS_BADGE[d.status] || STATUS_BADGE.pending_review;
              return (
                <div key={d.id} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--tov-text-primary)]">{d.dish_name}</div>
                    <div className="text-[11.5px] text-[var(--tov-text-muted)] line-clamp-1">{d.note}</div>
                    {d.status === 'rejected' && d.review_reason && (
                      <div className="text-[11px] text-[var(--tov-danger)] mt-0.5">Lý do: {d.review_reason}</div>
                    )}
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${st.cls}`}>{st.label}</span>
                </div>
              );
            })
          ) : (
            <p className="text-[12.5px] text-[var(--tov-text-muted)]">Chưa có góp ý sửa công thức / dị ứng món ăn nào.</p>
          ))}

        {tab === 'cooksnaps' &&
          (data?.cooksnaps?.length ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {data.cooksnaps.slice(0, 6).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: c.dish_id })}
                  className="rounded-[14px] overflow-hidden border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)] text-left cursor-pointer"
                >
                  <img src={c.photo_url} alt={c.dish_name || 'Cooksnap'} className="w-full h-24 object-cover" />
                  <div className="p-2">
                    <div className="text-[12px] font-semibold truncate">{c.dish_name || c.dish_id}</div>
                    <div className="text-[11px] text-[var(--tov-brand-primary)] font-semibold">{c.rating} ★ · 👍 {c.helpful_count || 0}</div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[12.5px] text-[var(--tov-text-muted)]">Chưa có ảnh thành phẩm Cooksnap nào. Hãy chụp ảnh món bạn nấu xong ở trang chi tiết món nhé!</p>
          ))}

        {tab === 'reports' &&
          (data?.reports?.length ? (
            data.reports.slice(0, 6).map((r) => {
              const st = STATUS_BADGE[r.status] || STATUS_BADGE.pending_review;
              return (
                <div key={r.id} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--tov-text-primary)]">{r.place_name} · {r.reason}</div>
                    {r.evidence && <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">{r.evidence}</div>}
                    {r.resolution_reason && <div className="text-[11px] text-[var(--tov-herb)] mt-0.5">Phản hồi Admin: {r.resolution_reason}</div>}
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${st.cls}`}>{st.label}</span>
                </div>
              );
            })
          ) : (
            <p className="text-[12.5px] text-[var(--tov-text-muted)]">Bạn chưa gửi báo cáo sai giờ/giá/đóng cửa quán nào.</p>
          ))}

        {tab === 'recipes' &&
          (data?.recipes?.length ? (
            data.recipes.slice(0, 6).map((r) => (
              <div key={r.id} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-2 text-[12.5px]">
                <span className="font-semibold truncate">{r.title}</span>
                <span className="text-[11.5px] text-[var(--tov-text-muted)] shrink-0">♥ {r.likes_count} · {r.prep_time_minutes || 25}p</span>
              </div>
            ))
          ) : (
            <p className="text-[12.5px] text-[var(--tov-text-muted)]">Chưa có công thức cộng đồng nào. Đăng bài ở mục Bếp Sáng Tạo để nhận điểm thưởng!</p>
          ))}
      </div>
    </section>
  );
};
