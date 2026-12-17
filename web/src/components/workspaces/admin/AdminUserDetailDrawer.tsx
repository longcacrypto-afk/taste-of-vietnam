import React, { useCallback, useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiGet, apiPost } from '../../../lib/api';
import { useAppUi } from '../../../lib/i18n';

export function AdminUserDetailDrawer({
  userId,
  onClose,
  onMutated,
}: {
  userId: string | null;
  onClose: () => void;
  onMutated?: () => void;
}) {
  const { toast } = useAppUi();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const res = await apiGet<any>(`/admin/users/${encodeURIComponent(userId)}/detail`);
      setData(res);
    } catch (err) {
      toast((err as Error).message || 'Không tải được hồ sơ 360° người dùng', 'danger');
    } finally {
      setLoading(false);
    }
  }, [userId, toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (!userId) return null;

  return (
    <div
      className="fixed inset-0 z-[125] bg-black/50 backdrop-blur-xs flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] h-full bg-[var(--tov-bg-surface)] border-l border-[var(--tov-border-hairline)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-[var(--tov-border-hairline)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
              HỒ SƠ NGƯỜI DÙNG 360° · DỮ LIỆU THẬT
            </div>
            <h3 className="font-editorial font-semibold text-[21px] truncate mt-0.5">
              {data?.user?.name || data?.user?.email || userId}
            </h3>
            <div className="text-[12px] text-[var(--tov-text-muted)]">
              {data?.user?.email || data?.user?.phone_masked || userId} · Vai trò: <strong>{data?.user?.role || '...'}</strong>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[var(--tov-bg-elevated)] text-[13px] font-bold cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 pb-[max(24px,env(safe-area-inset-bottom))] sm:p-5 space-y-4 text-[13px]">
          {loading || !data ? (
            <div className="py-10 text-center text-[var(--tov-text-muted)]">Đang tổng hợp dữ liệu tài khoản...</div>
          ) : (
            <>
              {/* Account Status & Security Actions */}
              <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${data.user.locked ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'}`}>
                    {data.user.locked ? 'Đã khóa' : 'Đang hoạt động'}
                  </span>
                  {data.user.created_at && (
                    <span className="text-[11.5px] text-[var(--tov-text-muted)]">
                      Tạo: {new Date(data.user.created_at).toLocaleString('vi-VN')}
                    </span>
                  )}
                </div>
                {data.user.locked && data.user.locked_reason && (
                  <div className="text-[12px] text-[var(--tov-danger)]">Lý do khóa: {data.user.locked_reason}</div>
                )}
                {data.deletion && (
                  <div className="p-3 rounded-[12px] bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] space-y-1.5">
                    <div className="font-semibold text-[12px]">
                      ⏳ Tài khoản đang chờ xóa (PDPD 14 ngày){data.deletion.delete_after ? ` · Hạn: ${new Date(data.deletion.delete_after).toLocaleDateString('vi-VN')}` : ''}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await apiPost(`/admin/deletions/${encodeURIComponent(userId)}/cancel`, {
                            reason: 'Hủy yêu cầu xóa tài khoản theo xác nhận hỗ trợ từ Admin',
                          });
                          toast('Đã hủy lịch xóa tài khoản!', 'herb');
                          await load();
                          onMutated?.();
                        } catch (err) {
                          toast((err as Error).message, 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                    >
                      Hủy yêu cầu xóa
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await apiPost<{ revoked_count?: number }>(`/admin/users/${encodeURIComponent(userId)}/revoke-sessions`, {
                          reason: 'Đăng xuất toàn bộ thiết bị từ Hồ sơ 360° Admin',
                        });
                        toast(`Đã đăng xuất ${res.revoked_count ?? 0} phiên thiết bị & làm mới token!`, 'herb');
                        await load();
                        onMutated?.();
                      } catch (err) {
                        toast((err as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    🔒 Đăng xuất mọi thiết bị ({data.counts?.active_sessions ?? 0})
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await apiPost(`/admin/mam/users/${encodeURIComponent(userId)}/reset-quota`, {
                          reason: 'Đặt lại hạn mức ảnh Măm Vision hôm nay',
                        });
                        toast('Đã đặt lại hạn mức ảnh Măm Vision hôm nay về 0!', 'herb');
                        await load();
                      } catch (err) {
                        toast((err as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer"
                  >
                    ↺ Reset ảnh Măm ({data.mam_vision?.images_today ?? 0} hôm nay)
                  </button>
                </div>
              </div>

              {/* 6 Activity Counters */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  ['Lịch sử ăn', data.counts?.history ?? 0],
                  ['Đặt bàn', data.counts?.bookings ?? 0],
                  ['Đánh giá GPS', data.counts?.reviews ?? 0],
                  ['Đánh giá món', data.counts?.dish_ratings ?? 0],
                  ['Hội thoại Măm', data.counts?.conversations ?? 0],
                  ['Token LLM', data.mam_vision?.tokens_total ?? 0],
                ].map(([k, v]) => (
                  <div key={String(k)} className="p-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] min-w-0">
                    <div className="text-[10.5px] text-[var(--tov-text-muted)] truncate">{k}</div>
                    <div className="font-editorial font-semibold text-[16px] sm:text-[18px] tabular-nums truncate">{v}</div>
                  </div>
                ))}
              </div>

              {/* Lá Guard Allergies & Diet */}
              <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                <div className="text-[11.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-herb)]">
                  🛡 Hồ sơ Khẩu vị & Dị ứng cứng Lá Guard
                </div>
                <div className="text-[12px] text-[var(--tov-text-secondary)]">
                  Chế độ ăn: <strong>{data.profile?.diet_mode || 'normal'}</strong> · Độ cay tối đa: <strong>{data.profile?.spice_max ?? 2}/3</strong>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(data.profile?.hard_allergies || []).length === 0 ? (
                    <span className="text-[12px] text-[var(--tov-text-muted)]">Không khai báo dị ứng cứng.</span>
                  ) : (
                    (data.profile.hard_allergies as string[]).map((a) => (
                      <span key={a} className="px-2.5 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11px] font-semibold">
                        🛡 {ALLERGY_LABEL[a] || a}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* Active Devices / Sessions */}
              {Array.isArray(data.sessions) && data.sessions.length > 0 && (
                <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                  <div className="text-[11.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                    Thiết bị đang đăng nhập ({data.sessions.length})
                  </div>
                  <div className="space-y-1.5">
                    {data.sessions.map((s: any) => (
                      <div key={s.id} className="text-[12px] flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{s.device}</span>
                        <span className="text-[11px] text-[var(--tov-text-muted)] shrink-0">
                          {s.last_seen ? new Date(s.last_seen).toLocaleDateString('vi-VN') : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Merchant Memberships */}
              {Array.isArray(data.memberships) && data.memberships.length > 0 && (
                <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1.5">
                  <div className="text-[11.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-herb)]">
                    Quyền Chủ quán / Nhân sự M6
                  </div>
                  {data.memberships.map((m: any) => (
                    <div key={m.id} className="text-[12px]">
                      <strong>{m.role}</strong> · {(m.place_names || []).join(', ')}
                    </div>
                  ))}
                </div>
              )}

              {/* Recent Bookings */}
              {Array.isArray(data.recent_bookings) && data.recent_bookings.length > 0 && (
                <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                  <div className="text-[11.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                    Đặt bàn gần đây ({data.recent_bookings.length})
                  </div>
                  {data.recent_bookings.map((b: any) => (
                    <div key={b.id} className="text-[12px] flex items-center justify-between gap-2">
                      <span className="truncate">
                        <strong className="font-mono">{b.code || b.id}</strong> · {b.place_name} ({b.party_size} khách)
                      </span>
                      <span className="text-[11px] text-[var(--tov-text-muted)] shrink-0">{b.date} {b.time}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Recent Eating History */}
              {Array.isArray(data.recent_history) && data.recent_history.length > 0 && (
                <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                  <div className="text-[11.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                    Món ăn gần đây ({data.recent_history.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.recent_history.map((h: any, idx: number) => (
                      <span key={h.id || idx} className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11.5px]">
                        {h.dish_name || h.dish_id}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
