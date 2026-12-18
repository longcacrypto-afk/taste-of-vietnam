import React, { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost } from '../lib/api';
import { useAppUi } from '../lib/i18n';
import type { RouteId } from './Shell';

type HubTab = 'quests' | 'rewards' | 'referral' | 'leaderboard' | 'ledger';

export function GamificationHubWidget({
  onNavigate,
  compact = false,
}: {
  onNavigate?: (r: RouteId) => void;
  compact?: boolean;
}) {
  const { toast } = useAppUi();
  const [tab, setTab] = useState<HubTab>('quests');
  const [lbPeriod, setLbPeriod] = useState<'week' | 'month' | 'all'>('all');
  const [hub, setHub] = useState<any>(null);
  const [lb, setLb] = useState<any>(null);
  const [refInfo, setRefInfo] = useState<any>(null);
  const [refCodeInput, setRefCodeInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [hRes, lRes, rRes] = await Promise.all([
        apiGet<any>('/gamification/hub').catch(() => null),
        apiGet<any>(`/gamification/leaderboard?period=${encodeURIComponent(lbPeriod)}&limit=15`).catch(() => null),
        apiGet<any>('/gamification/referral').catch(() => null),
      ]);
      if (hRes) setHub(hRes);
      if (lRes) setLb(lRes);
      if (rRes) setRefInfo(rRes);
    } finally {
      setLoading(false);
    }
  }, [lbPeriod]);

  useEffect(() => { load(); }, [load]);

  const claimQuest = async (qId: string) => {
    setBusyId(qId);
    try {
      const res = await apiPost<any>(`/gamification/quests/${encodeURIComponent(qId)}/claim`, {});
      toast(res?.message || 'Đã nhận thưởng nhiệm vụ!', 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Chưa thể nhận thưởng nhiệm vụ này', 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const redeemReward = async (rId: string) => {
    setBusyId(rId);
    try {
      const res = await apiPost<any>(`/gamification/rewards/${encodeURIComponent(rId)}/redeem`, {});
      toast(res?.message || 'Đổi phần thưởng thành công!', 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Không thể đổi phần thưởng', 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const equipTitle = async (rewardId: string) => {
    setBusyId(rewardId || 'clear');
    try {
      await apiPost('/gamification/title/equip', { reward_id: rewardId });
      toast(rewardId ? 'Đã gắn danh hiệu lên hồ sơ!' : 'Đã gỡ danh hiệu', 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Không cập nhật được danh hiệu', 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const claimableCount = (hub?.quests || []).filter((q: any) => q.can_claim).length;

  return (
    <section className={`rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] ${compact ? 'p-5' : 'p-5 sm:p-6'} space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
            NHIỆM VỤ, ĐỔI ĐIỂM & BẢNG XẾP HẠNG
          </div>
          <h3 className="font-editorial font-semibold text-[20px] sm:text-[22px] text-[var(--tov-text-primary)] mt-0.5">
            {hub ? `${hub.contributor_rank?.icon || '🌱'} ${hub.contributor_rank?.title || 'Thực khách mới'}` : 'Hành trình Ẩm thực Việt'}
          </h3>
          {hub?.equipped_title && (
            <div className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11.5px] font-bold">
              <span>{hub.equipped_title.icon}</span>
              <span>{hub.equipped_title.title}</span>
            </div>
          )}
        </div>

        {hub && (
          <div className="flex items-center gap-2.5">
            <div className="px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-elevated)] text-right">
              <div className="text-[10.5px] font-semibold text-[var(--tov-text-muted)]">Điểm khả dụng</div>
              <div className="text-[18px] font-bold text-[var(--tov-brand-primary)] leading-tight tabular-nums">
                {hub.spendable_points ?? 0}đ
              </div>
            </div>
            <div className="px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-elevated)] text-right">
              <div className="text-[10.5px] font-semibold text-[var(--tov-text-muted)]">Tổng tích lũy</div>
              <div className="text-[18px] font-bold text-[var(--tov-text-primary)] leading-tight tabular-nums">
                {hub.lifetime_points ?? 0}đ
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sub-navigation pills */}
      <div className="flex flex-wrap gap-1.5">
        {([
          ['quests', `🎯 Nhiệm vụ${claimableCount > 0 ? ` (${claimableCount} sẵn sàng)` : ''}`],
          ['rewards', '🎁 Đổi thưởng'],
          ['referral', `🤝 Mời bạn (+${refInfo?.referral_bonus ?? 30}đ)`],
          ['leaderboard', '🏆 Bảng xếp hạng'],
          ['ledger', '📜 Lịch sử điểm'],
        ] as Array<[HubTab, string]>).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              tab === k
                ? 'bg-[var(--tov-espresso)] text-white'
                : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {loading && !hub && !lb ? (
        <div className="py-6 text-center text-[13px] text-[var(--tov-text-muted)]">Đang tải dữ liệu nhiệm vụ & xếp hạng...</div>
      ) : (
        <>
          {/* TAB 1: Daily / Weekly Quests */}
          {tab === 'quests' && (
            !hub ? (
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-elevated)] text-[13px] text-[var(--tov-text-secondary)]">
                Đăng nhập tài khoản để theo dõi tiến độ Nhiệm vụ Ngày/Tuần và nhận điểm đổi Voucher quán thật nhé!
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(hub.quests || []).map((q: any) => {
                  const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.goal)) * 100));
                  return (
                    <div key={q.id} className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[20px] shrink-0">{q.icon}</span>
                            <div className="min-w-0">
                              <div className="font-semibold text-[14px] leading-snug">{q.title}</div>
                              <div className="text-[11px] text-[var(--tov-text-muted)]">
                                {q.period === 'daily' ? 'Nhiệm vụ ngày' : q.period === 'weekly' ? 'Nhiệm vụ tuần' : 'Sự kiện'} · {q.progress}/{q.goal}
                              </div>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11.5px] font-bold shrink-0">
                            +{q.reward_points}đ
                          </span>
                        </div>
                        {q.description && <p className="text-[12px] text-[var(--tov-text-muted)] leading-relaxed">{q.description}</p>}
                        <div className="h-1.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                          <div className="h-full rounded-full bg-[var(--tov-brand-primary)] transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        {q.claimed ? (
                          <span className="text-[12px] font-semibold text-emerald-600">✓ Đã nhận thưởng kỳ này</span>
                        ) : q.can_claim ? (
                          <button
                            type="button"
                            disabled={busyId === q.id}
                            onClick={() => claimQuest(q.id)}
                            className="w-full h-9 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-primary-hover)] text-white text-[12.5px] font-semibold cursor-pointer"
                          >
                            {busyId === q.id ? 'Đang nhận...' : `Nhận ngay +${q.reward_points}đ`}
                          </button>
                        ) : (
                          <span className="text-[12px] text-[var(--tov-text-muted)]">Còn {Math.max(0, q.goal - q.progress)} bước nữa</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* TAB 2: Rewards Shop (Real M13 Vouchers + Community Titles) */}
          {tab === 'rewards' && (
            !hub ? (
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-elevated)] text-[13px] text-[var(--tov-text-secondary)]">
                Đăng nhập tài khoản để đổi điểm khả dụng lấy Voucher quán thật (Ví M13) và Danh hiệu cộng đồng.
              </div>
            ) : (
              <div className="space-y-4">
                {hub.unlocked_titles?.length > 0 && (
                  <div className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Danh hiệu đã mở khóa:</span>
                    {hub.unlocked_titles.map((t: any) => (
                      <button
                        key={t.id}
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => equipTitle(t.equipped ? '' : t.id)}
                        className={`px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer border ${
                          t.equipped
                            ? 'bg-amber-500 text-white border-transparent'
                            : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'
                        }`}
                      >
                        {t.icon} {t.title} {t.equipped ? '✓' : ''}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(hub.rewards || []).map((r: any) => {
                    const maxed = r.redeemed_count >= (r.limit_per_user || 1);
                    return (
                      <div key={r.id} className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <span className="text-[24px] shrink-0">{r.icon || '🎁'}</span>
                          <div className="min-w-0">
                            <div className="font-semibold text-[14px] leading-snug">{r.name}</div>
                            <p className="text-[12px] text-[var(--tov-text-muted)] mt-0.5 leading-relaxed">{r.description}</p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--tov-border-hairline)]">
                          <span className="text-[13px] font-bold text-[var(--tov-brand-primary)]">{r.cost_points} điểm</span>
                          {maxed ? (
                            <div className="flex items-center gap-2">
                              <span className="text-[12px] font-semibold text-emerald-600">✓ Đã đổi</span>
                              {r.type === 'voucher' && onNavigate && (
                                <button
                                  type="button"
                                  onClick={() => onNavigate('booking')}
                                  className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                                >
                                  Mở Ví Voucher →
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={!r.can_redeem || busyId === r.id}
                              onClick={() => redeemReward(r.id)}
                              className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] hover:opacity-90 text-white text-[12px] font-semibold cursor-pointer disabled:opacity-40"
                            >
                              {busyId === r.id ? 'Đang đổi...' : r.can_redeem ? 'Đổi ngay' : `Thiếu ${Math.max(0, r.cost_points - (hub.spendable_points || 0))}đ`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          )}

          {/* TAB: 2-Way Referral Program */}
          {tab === 'referral' && (
            !refInfo ? (
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-elevated)] text-[13px] text-[var(--tov-text-secondary)]">
                Đăng nhập tài khoản để lấy mã giới thiệu cá nhân — mời 1 bạn mới, cả 2 cùng nhận điểm đổi Voucher quán thật!
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 sm:p-5 rounded-[18px] bg-gradient-to-r from-[#1D1613] to-[#2B201A] text-white flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#F59E0B]">
                      MÃ GIỚI THIỆU 2 CHIỀU · CẢ 2 CÙNG NHẬN +{refInfo.referral_bonus} ĐIỂM
                    </div>
                    <div className="font-editorial font-bold text-[26px] tracking-wide text-[#FAF5EE]">{refInfo.code}</div>
                    <div className="text-[12.5px] text-white/75">
                      Đã mời thành công <strong className="text-white">{refInfo.referrals_count}</strong> bạn · Tổng thưởng <strong className="text-[#FDBA74]">+{refInfo.total_bonus_earned}đ</strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const url = `${window.location.origin}${refInfo.share_path}`;
                        const msg = `🍜 Hôm nay ăn gì đỡ đau đầu nữa nè! Vào Taste of VN qua link này (Mã ${refInfo.code}) để tụi mình cùng nhận +${refInfo.referral_bonus} điểm đổi Voucher quán ngon Biên Hòa nhé: ${url}`;
                        try { if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(msg); } catch {}
                        toast('Đã chép lời mời kèm link — dán gửi Zalo / Messenger ngay!', 'herb');
                      }}
                      className="px-4 py-2 rounded-full bg-[#E8452C] hover:bg-[#D93D26] text-white text-[12.5px] font-bold cursor-pointer"
                    >
                      🔗 Chép lời mời gửi Zalo
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try { if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(refInfo.code); } catch {}
                        toast(`Đã chép mã ${refInfo.code}!`, 'herb');
                      }}
                      className="px-3.5 py-2 rounded-full bg-white/15 text-white text-[12.5px] font-semibold cursor-pointer"
                    >
                      Chép mã
                    </button>
                  </div>
                </div>

                {refInfo.already_claimed_referrer ? (
                  <div className="p-3.5 rounded-[14px] bg-emerald-500/12 border border-emerald-500/25 text-[13px] text-emerald-700 dark:text-emerald-300 font-medium">
                    ✓ Tài khoản của bạn đã nhận thưởng chào mừng từ mã <strong>{refInfo.referred_by_code}</strong>.
                  </div>
                ) : (
                  <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center gap-2.5">
                    <input
                      value={refCodeInput}
                      onChange={(e) => setRefCodeInput(e.target.value.toUpperCase())}
                      placeholder="Bạn có mã giới thiệu của bạn bè? (vd: TOV-1A2B3C)"
                      className="flex-1 min-w-[200px] h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px] font-semibold uppercase"
                    />
                    <button
                      type="button"
                      disabled={busyId === 'ref-claim' || !refCodeInput.trim()}
                      onClick={async () => {
                        setBusyId('ref-claim');
                        try {
                          const r = await apiPost<any>('/gamification/referral/claim', { code: refCodeInput.trim() });
                          toast(r?.message || 'Đã nhận thưởng giới thiệu 2 chiều!', 'herb');
                          setRefCodeInput('');
                          await load();
                        } catch (e) {
                          toast((e as Error).message || 'Không áp dụng được mã giới thiệu', 'danger');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="h-9 px-4 rounded-[10px] bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-45"
                    >
                      Nhận +{refInfo.referral_bonus}đ
                    </button>
                  </div>
                )}
              </div>
            )
          )}

          {/* TAB 3: Public Community Leaderboard */}
          {tab === 'leaderboard' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] text-[var(--tov-text-muted)]">Xếp hạng từ dữ liệu thật (bữa ăn, Cooksnap, đánh giá GPS, Mini-game)</span>
                <div className="flex gap-1">
                  {(['week', 'month', 'all'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setLbPeriod(p)}
                      className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                        lbPeriod === p ? 'bg-[var(--tov-brand-primary)] text-white' : 'bg-[var(--tov-bg-elevated)]'
                      }`}
                    >
                      {p === 'week' ? 'Tuần' : p === 'month' ? 'Tháng' : 'Tất cả'}
                    </button>
                  ))}
                </div>
              </div>
              {(lb?.items || []).length === 0 ? (
                <div className="p-5 rounded-[16px] bg-[var(--tov-bg-canvas)] text-center text-[13px] text-[var(--tov-text-muted)]">
                  Chưa có thành viên nào ghi điểm trong kỳ này — hãy là người đầu tiên!
                </div>
              ) : (
                <div className="divide-y divide-[var(--tov-border-hairline)] rounded-[16px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)] overflow-hidden">
                  {lb.items.slice(0, 10).map((u: any) => (
                    <div key={u.user_id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold shrink-0 ${
                          u.position === 1 ? 'bg-amber-400 text-[#1A1411]' :
                          u.position === 2 ? 'bg-slate-300 text-[#1A1411]' :
                          u.position === 3 ? 'bg-amber-700 text-white' :
                          'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'
                        }`}>
                          {u.position}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[13.5px] truncate">{u.display_name}</div>
                          <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">
                            {u.rank?.icon} {u.rank?.title}
                            {u.equipped_title ? ` · ${u.equipped_title.icon} ${u.equipped_title.title}` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="font-bold text-[14px] text-[var(--tov-brand-primary)] tabular-nums shrink-0">{u.points}đ</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Personal Points Ledger */}
          {tab === 'ledger' && (
            !hub || (hub.recent_ledger || []).length === 0 ? (
              <div className="p-5 rounded-[16px] bg-[var(--tov-bg-canvas)] text-center text-[13px] text-[var(--tov-text-muted)]">
                Chưa có giao dịch cộng/đổi điểm nào. Chơi Mini-game, hoàn thành Nhiệm vụ hoặc đóng góp món/quán để tích điểm ngay!
              </div>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)] rounded-[16px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)] overflow-hidden">
                {hub.recent_ledger.slice(0, 15).map((l: any) => (
                  <div key={l.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{l.note || l.source}</div>
                      <div className="text-[11px] text-[var(--tov-text-muted)]">{l.created_at ? new Date(l.created_at).toLocaleString('vi-VN') : ''}</div>
                    </div>
                    <span className={`font-bold tabular-nums shrink-0 ${l.delta > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {l.delta > 0 ? `+${l.delta}đ` : `${l.delta}đ`}
                    </span>
                  </div>
                ))}
              </div>
            )
          )}
        </>
      )}
    </section>
  );
}
