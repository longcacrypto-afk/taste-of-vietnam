import React, { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut, formatVnd } from '../../../lib/api';

type ToastFn = (msg: string, tone?: 'herb' | 'espresso' | 'danger') => void;

/* ============================================================================
 * 1. HOLIDAY / SPECIAL DATE CLOSURES & CUSTOM HOURS (opening_hours.overrides)
 * ============================================================================ */
export function MerchantHolidayClosuresCard({
  placeId,
  overrides,
  disabled,
  onSaved,
  toast,
}: {
  placeId: string;
  overrides: Record<string, Array<[string, string]>>;
  disabled?: boolean;
  onSaved: () => Promise<void>;
  toast: ToastFn;
}) {
  const [date, setDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [mode, setMode] = useState<'closed' | 'custom'>('closed');
  const [openTime, setOpenTime] = useState('08:00');
  const [closeTime, setCloseTime] = useState('14:00');
  const [saving, setSaving] = useState(false);

  const entries = Object.entries(overrides || {}).sort(([a], [b]) => a.localeCompare(b));

  const saveOverrides = async (nextOv: Record<string, Array<[string, string]>>, msg: string) => {
    setSaving(true);
    try {
      await apiPut(`/merchant/places/${encodeURIComponent(placeId)}/holidays`, { overrides: nextOv });
      toast(msg, 'herb');
      await onSaved();
    } catch (e) {
      toast((e as Error).message || 'Không lưu được lịch nghỉ lễ', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) return;
    const next = { ...(overrides || {}) };
    next[date] = mode === 'closed' ? [] : [[openTime, closeTime]];
    await saveOverrides(next, mode === 'closed' ? `Đã thêm lịch nghỉ cả ngày ${date}` : `Đã cài giờ đặc biệt ngày ${date} (${openTime}–${closeTime})`);
  };

  return (
    <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
          🗓 LỊCH NGHỈ LỄ, TẾT & GIỜ ĐẶC BIỆT THEO NGÀY
        </div>
        <h3 className="font-editorial font-semibold text-[21px] mt-0.5">
          Ghi đè lịch mở cửa cho các ngày nghỉ đột xuất / Lễ Tết
        </h3>
        <p className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
          Áp dụng trực tiếp lên Bản đồ Quán & Hệ thống Đặt bàn để khách không đến khi quán nghỉ lễ hoặc bảo trì.
        </p>
      </div>

      {!disabled && (
        <form onSubmit={handleAdd} className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-end gap-2.5 text-[12.5px]">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Chọn ngày</span>
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Chế độ ngày này</span>
            <select value={mode} onChange={(e) => setMode(e.target.value as 'closed' | 'custom')} className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
              <option value="closed">Nghỉ cả ngày</option>
              <option value="custom">Mở giờ đặc biệt</option>
            </select>
          </label>
          {mode === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input type="time" value={openTime} onChange={(e) => setOpenTime(e.target.value)} className="px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
              <span>–</span>
              <input type="time" value={closeTime} onChange={(e) => setCloseTime(e.target.value)} className="px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
            </div>
          )}
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50">
            + Lưu ngày lễ
          </button>
        </form>
      )}

      {entries.length === 0 ? (
        <p className="text-[12.5px] text-[var(--tov-text-muted)]">Chưa cài đặt ngày nghỉ lễ hoặc giờ đặc biệt nào.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {entries.map(([dt, pairs]) => (
            <div key={dt} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center gap-2 text-[12px]">
              <strong className="tabular-nums">{dt}</strong>
              <span className={pairs.length === 0 ? 'text-[var(--tov-danger)] font-semibold' : 'text-[var(--tov-herb)] font-semibold'}>
                {pairs.length === 0 ? 'Nghỉ cả ngày' : pairs.map((p) => `${p[0]}–${p[1]}`).join(', ')}
              </span>
              {!disabled && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const next = { ...(overrides || {}) };
                    delete next[dt];
                    saveOverrides(next, `Đã xóa lịch đặc biệt ngày ${dt}`);
                  }}
                  className="text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] font-bold cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. REAL-TIME SHIFT HANDOVER SUMMARY CARD (BÁO CÁO CHỐT CA)
 * ============================================================================ */
export function MerchantShiftHandoverCard({
  placeId,
  onClose,
  toast,
}: {
  placeId: string;
  onClose: () => void;
  toast: ToastFn;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<any>(`/merchant/shift-summary?place_id=${encodeURIComponent(placeId)}`);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [placeId]);

  useEffect(() => {
    load();
  }, [load]);

  const copySummary = () => {
    if (!data) return;
    const text = [
      `BIÊN BẢN CHỐT CA — ${data.place_name} (${data.today})`,
      `- Đặt bàn hôm nay: ${data.bookings.total_today} lượt (${data.bookings.guests_today} khách) · Chờ duyệt: ${data.bookings.pending} · Đã đến: ${data.bookings.checked_in} · Hoàn tất: ${data.bookings.completed} · Không đến: ${data.bookings.no_show}`,
      `- Voucher gạch sổ hôm nay: ${data.vouchers.redeemed_today} lượt · Tổng giảm: ${data.vouchers.discount_today_vnd > 0 ? formatVnd(data.vouchers.discount_today_vnd) : '0đ'}`,
      `- Món đang báo hết (${data.menu.out_of_stock_count}): ${data.menu.out_of_stock_names.length ? data.menu.out_of_stock_names.join(', ') : 'Không có'}`,
      `- Đánh giá chưa trả lời: ${data.reviews.unanswered}`,
    ].join('\n');
    navigator.clipboard?.writeText(text).catch(() => {});
    toast('Đã sao chép Biên bản Chốt ca (dán gửi nhóm Zalo quán ngay)!', 'herb');
  };

  return (
    <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border-2 border-[var(--tov-brand-primary)]/35 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
            📋 BÁO CÁO CHỐT CA TRỰC TIẾP ({data?.today || 'Hôm nay'})
          </div>
          <h3 className="font-editorial font-semibold text-[20px] mt-0.5">{data?.place_name || 'Đang tổng hợp số liệu ca...'}</h3>
        </div>
        <div className="flex items-center gap-2">
          {data && (
            <button type="button" onClick={copySummary} className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer">
              📋 Chép gửi Zalo nhóm
            </button>
          )}
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer">
            Đóng
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="text-[13px] text-[var(--tov-text-muted)] py-3">Đang tổng hợp đặt bàn, voucher & thực đơn trong ngày...</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12.5px]">
          <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
            <div className="text-[10.5px] font-bold uppercase text-[var(--tov-text-muted)]">Đặt bàn hôm nay</div>
            <div className="font-editorial font-bold text-[22px] mt-0.5 tabular-nums">{data.bookings.total_today} lượt</div>
            <div className="text-[11px] text-[var(--tov-herb)]">{data.bookings.guests_today} khách · {data.bookings.no_show} no-show</div>
          </div>
          <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
            <div className="text-[10.5px] font-bold uppercase text-[var(--tov-text-muted)]">Voucher đã gạch sổ</div>
            <div className="font-editorial font-bold text-[22px] mt-0.5 tabular-nums">{data.vouchers.redeemed_today} lượt</div>
            <div className="text-[11px] text-[var(--tov-brand-primary)]">
              Giảm {data.vouchers.discount_today_vnd > 0 ? formatVnd(data.vouchers.discount_today_vnd) : '0đ'}
            </div>
          </div>
          <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
            <div className="text-[10.5px] font-bold uppercase text-[var(--tov-text-muted)]">Món đang báo hết</div>
            <div className="font-editorial font-bold text-[22px] mt-0.5 tabular-nums">{data.menu.out_of_stock_count} món</div>
            <div className="text-[11px] text-[var(--tov-text-muted)] truncate">
              {data.menu.out_of_stock_names.length ? data.menu.out_of_stock_names.join(', ') : 'Đủ thực đơn'}
            </div>
          </div>
          <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
            <div className="text-[10.5px] font-bold uppercase text-[var(--tov-text-muted)]">Đánh giá chưa trả lời</div>
            <div className="font-editorial font-bold text-[22px] mt-0.5 tabular-nums">{data.reviews.unanswered}</div>
            <div className="text-[11px] text-[var(--tov-text-muted)]">Tổng {data.reviews.total} đánh giá</div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 3. ACTIVITY AUDIT LOG & PARTNER SUPPORT TICKETS PANEL
 * ============================================================================ */
export function MerchantActivityAndTicketsPanel({
  placeId,
  toast,
}: {
  placeId: string;
  toast: ToastFn;
}) {
  const [activities, setActivities] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState('');
  const [detail, setDetail] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [sending, setSending] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [act, tkt] = await Promise.all([
        placeId ? apiGet<{ items?: any[] }>(`/merchant/activity?place_id=${encodeURIComponent(placeId)}`).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
        apiGet<{ items?: any[] }>('/merchant/tickets').catch(() => ({ items: [] })),
      ]);
      setActivities(act.items || []);
      setTickets(tkt.items || []);
    } finally {
      setLoading(false);
    }
  }, [placeId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (subject.trim().length < 4 || detail.trim().length < 8) {
      toast('Nhập tiêu đề (≥4 ký tự) và nội dung chi tiết (≥8 ký tự)', 'danger');
      return;
    }
    setSending(true);
    try {
      const res = await apiPost<any>('/merchant/tickets', {
        place_id: placeId || undefined,
        subject: subject.trim(),
        detail: detail.trim(),
        priority,
      });
      toast(`Đã gửi phiếu hỗ trợ ${res.id} tới đội ngũ vận hành!`, 'herb');
      setSubject('');
      setDetail('');
      await loadAll();
    } catch (err) {
      toast((err as Error).message || 'Không gửi được yêu cầu hỗ trợ', 'danger');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Support Ticket Composer & Tracker */}
      <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
            🎫 HỖ TRỢ ĐỐI TÁC TRỰC TIẾP
          </div>
          <h2 className="font-editorial font-semibold text-[23px] mt-0.5">Gửi yêu cầu hỗ trợ & Theo dõi xử lý</h2>
          <p className="text-[12.5px] text-[var(--tov-text-muted)]">
            Cần chỉnh ghim GPS quán, hỏi về duyệt ảnh/quảng cáo hay hóa đơn VietQR? Gửi phiếu thẳng tới bộ phận vận hành.
          </p>
        </div>

        <form onSubmit={handleSubmitTicket} className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-3 text-[13px]">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_204px] gap-2.5">
            <input
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Tiêu đề yêu cầu (vd: Nhờ chỉnh lại tọa độ GPS mặt tiền quán)..."
              className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
            />
            <select value={priority} onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
              <option value="low">Mức độ: Thấp</option>
              <option value="medium">Mức độ: Bình thường</option>
              <option value="high">Mức độ: Khẩn cấp</option>
            </select>
          </div>
          <textarea
            required
            rows={3}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="Mô tả chi tiết vấn đề quán đang gặp..."
            className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
          />
          <button type="submit" disabled={sending} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50">
            {sending ? 'Đang gửi...' : '+ Gửi phiếu hỗ trợ'}
          </button>
        </form>

        {tickets.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
              Phiếu hỗ trợ của bạn ({tickets.length})
            </div>
            {tickets.map((t) => (
              <div key={t.id} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1.5 text-[12.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold">
                    <span className="font-mono text-[11px] text-[var(--tov-text-muted)] mr-1.5">{t.id}</span>
                    {t.subject}
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                      t.status === 'resolved' || t.status === 'closed'
                        ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                        : t.status === 'in_progress'
                          ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200'
                          : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                    }`}
                  >
                    {t.status === 'resolved' || t.status === 'closed' ? 'Đã xử lý' : t.status === 'in_progress' ? 'Đang xử lý' : 'Đang mở'}
                  </span>
                </div>
                <div className="text-[12px] text-[var(--tov-text-secondary)]">{t.detail}</div>
                {t.resolution_note && (
                  <div className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px]">
                    <strong>Phản hồi vận hành:</strong> {t.resolution_note}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Operational Activity Log */}
      <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
              📜 NHẬT KÝ VẬN HÀNH QUÁN
            </div>
            <h3 className="font-editorial font-semibold text-[19px] sm:text-[21px] mt-0.5">Lịch sử thao tác nhân sự & thông báo kiểm duyệt</h3>
          </div>
          <button type="button" onClick={loadAll} className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer">
            ↻ Làm mới
          </button>
        </div>

        {loading ? (
          <p className="text-[13px] text-[var(--tov-text-muted)]">Đang tải nhật ký...</p>
        ) : activities.length === 0 ? (
          <p className="text-[13px] text-[var(--tov-text-muted)]">
            Chưa có hoạt động nào được ghi nhận. Mọi thao tác báo hết món, đổi giá, bật quá tải, đặt bàn và duyệt ảnh sẽ tự động lưu tại đây.
          </p>
        ) : (
          <div className="divide-y divide-[var(--tov-border-hairline)] rounded-[14px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)] max-h-[340px] overflow-y-auto">
            {activities.map((a) => (
              <div key={a.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                <div className="min-w-0">
                  <span className="font-semibold text-[var(--tov-text-primary)]">{a.summary}</span>
                  <span className="text-[var(--tov-text-muted)] ml-2 text-[11.5px]">· bởi {a.actor}</span>
                </div>
                <span className="text-[11px] text-[var(--tov-text-muted)] tabular-nums shrink-0">
                  {a.at ? new Date(a.at).toLocaleString('vi-VN') : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
