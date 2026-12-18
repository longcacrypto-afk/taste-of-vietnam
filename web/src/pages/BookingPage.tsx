import React, { useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost, formatVnd, Place } from '../lib/api';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';
import { MobileSheet } from '../components/MobileSheet';

interface BookingPageProps {
  initialPlaceId?: string;
  initialTab?: 'book' | 'vouchers';
  initialVoucherCode?: string;
  onNavigate: (r: RouteId) => void;
}

interface VoucherItem {
  id: string;
  code?: string;
  title: string;
  place_name?: string;
  place_names?: string[];
  place_ids?: string[];
  discount_vnd?: number;
  discount_pct?: number;
  percent?: number | null;
  max_discount_vnd?: number | null;
  gift_label?: string;
  gift?: string | null;
  type?: string;
  discount_type?: string;
  min_order_vnd?: number;
  min_bill_vnd?: number;
  expires_label?: string;
  saved?: boolean;
  redeemed?: boolean;
  status?: string;
  wallet_status?: 'saved' | 'used' | null;
  qr_payload?: string | null;
  qr_svg_data_url?: string | null;
  is_demo?: boolean;
  wallet_id?: string | null;
}

function localDateOffset(days: number): string {
  const d = new Date(Date.now() + 7 * 3600000 + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function defaultBookingDate(): string {
  return localDateOffset(1);
}

export function BookingPage({ initialPlaceId, initialTab, initialVoucherCode, onNavigate }: BookingPageProps) {
  const { toast, confirm } = useAppUi();
  const [places, setPlaces] = useState<Place[]>([]);
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [placeId, setPlaceId] = useState('');
  const [guests, setGuests] = useState(4);
  const [bookingDate, setBookingDate] = useState(() => defaultBookingDate());
  const [timeSlot, setTimeSlot] = useState('12:00');
  const [availableSlots, setAvailableSlots] = useState<Array<{ time: string; remaining?: number; remaining_tables?: number; available?: boolean }>>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotMeta, setSlotMeta] = useState<{ max_party: number; has_ac: boolean; has_kids_seat: boolean; is_blackout: boolean; auto_confirm: boolean }>({
    max_party: 12,
    has_ac: false,
    has_kids_seat: false,
    is_blackout: false,
    auto_confirm: false,
  });
  const [hasBabyChair, setHasBabyChair] = useState(false);
  const [acRoom, setAcRoom] = useState(false);
  const [note, setNote] = useState('');
  const [bookingMsg, setBookingMsg] = useState<string | null>(null);
  const [myBookings, setMyBookings] = useState<
    Array<{ id: string; code?: string; place_id?: string; place_name: string; guests: number; time: string; date?: string; status?: string; place_status?: string; place_reason?: string; note?: string }>
  >([]);
  const [editingBk, setEditingBk] = useState<{ id: string; date: string; time: string; party_size: number; note: string } | null>(null);
  const [savingBkEdit, setSavingBkEdit] = useState(false);
  const [qrModalVoucher, setQrModalVoucher] = useState<VoucherItem | null>(null);
  const [bookingFilter, setBookingFilter] = useState<'active' | 'all'>('active');
  const [voucherCode, setVoucherCode] = useState(initialVoucherCode ? initialVoucherCode.toUpperCase() : '');
  const [voucherMsg, setVoucherMsg] = useState<string | null>(
    initialVoucherCode ? `Mã ưu đãi "${initialVoucherCode.toUpperCase()}" đã sẵn sàng — bấm Lưu vào Ví QR hoặc Áp dụng bên dưới.` : null
  );
  const [payChannel, setPayChannel] = useState<'vietqr' | 'momo' | 'zalopay'>('momo');
  const [payMsg, setPayMsg] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'book' | 'vouchers'>(initialTab || (initialVoucherCode ? 'vouchers' : 'book'));

  const redeemVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = voucherCode.trim().toUpperCase();
    if (!code) return;
    const match = vouchers.find((v) => (v.code || '').toUpperCase() === code);
    if (!match) {
      setVoucherMsg(`Mã ưu đãi "${code}" không tồn tại hoặc không có trong danh sách ưu đãi hiện hành.`);
      toast('Mã ưu đãi không hợp lệ', 'danger');
      return;
    }
    try {
      let walletId = match.wallet_id;
      if (!walletId) {
        const saved = await apiPost<{ wallet_id?: string }>(`/vouchers/${encodeURIComponent(match.id)}/save`, {});
        walletId = saved.wallet_id || null;
      }
      if (!walletId) {
        setVoucherMsg('Không thể lưu mã ưu đãi vào ví lúc này.');
        return;
      }
      const redeemed = await apiPost<{ discount_vnd?: number; payable_vnd?: number }>('/vouchers/redeem', {
        wallet_id: walletId,
        place_id: match.place_ids?.[0] || placeId,
        bill_vnd: Math.max(90000, match.min_bill_vnd || 90000),
        method: payChannel === 'vietqr' ? 'momo' : payChannel,
      });
      setVoucherMsg(
        `Đã đổi mã "${code}" (Sandbox): giảm ${formatVnd(redeemed.discount_vnd || match.discount_vnd || 0)} · còn phải trả ${formatVnd(redeemed.payable_vnd || 0)}.`
      );
      toast(`Áp dụng voucher ${code} thành công!`, 'herb');
      setVoucherCode('');
      apiGet<{ items?: VoucherItem[]; vouchers?: VoucherItem[] }>('/vouchers')
        .then((r) => setVouchers(r.items || r.vouchers || []))
        .catch(() => {});
    } catch (err) {
      const msg = (err as Error).message || `Không thể đổi mã "${code}" lúc này.`;
      setVoucherMsg(msg);
      toast(msg, 'danger');
    }
  };

  useEffect(() => {
    apiGet<{ items?: Place[]; places?: Place[] }>('/bookings/places')
      .then((r) => {
        const list = r.items || r.places || [];
        if (list.length) {
          setPlaces(list);
          const matched = initialPlaceId && list.find((x) => (x.id || x.place_id) === initialPlaceId);
          setPlaceId(matched ? (matched.id || matched.place_id || '') : (list[0].id || list[0].place_id || ''));
          return;
        }
        return apiGet<{ items?: Place[] }>('/places?limit=10').then((p) => {
          const fallback = p.items || [];
          setPlaces(fallback);
          if (fallback[0]) setPlaceId(fallback[0].id);
        });
      })
      .catch(() => {
        apiGet<{ items?: Place[] }>('/places?limit=10')
          .then((r) => {
            const list = r.items || [];
            setPlaces(list);
            if (list[0]) setPlaceId(list[0].id);
          })
          .catch(() => {});
      });
    apiGet<{ items?: Array<{ id: string; code?: string; place_name?: string; party_size?: number; time?: string; date?: string; status?: string; place_status?: string; place_reason?: string }> }>('/bookings')
      .then((r) => {
        setMyBookings(
          (r.items || []).map((b) => ({
            id: b.id,
            code: b.code,
            place_name: b.place_name || 'Quán xác minh',
            guests: b.party_size || 2,
            time: b.time || '12:00',
            date: b.date,
            status: b.status || 'confirmed',
            place_status: b.place_status,
            place_reason: b.place_reason,
          }))
        );
      })
      .catch(() => {});
    apiGet<{ items?: VoucherItem[]; vouchers?: VoucherItem[] }>('/vouchers')
      .then((r) => {
        const list = r.items || r.vouchers || [];
        if (list.length) setVouchers(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!placeId || !bookingDate) return;
    setSlotsLoading(true);
    apiGet<{
      slots?: Array<{ time: string; remaining?: number; remaining_tables?: number; available?: boolean }>;
      max_party?: number;
      has_ac?: boolean;
      has_kids_seat?: boolean;
      is_blackout?: boolean;
      auto_confirm?: boolean;
    }>(
      `/bookings/slots?place_id=${encodeURIComponent(placeId)}&date=${encodeURIComponent(bookingDate)}&party_size=${guests}`
    )
      .then((r) => {
        const slots = r.slots || [];
        setAvailableSlots(slots);
        const hasAc = Boolean(r.has_ac);
        const hasKids = Boolean(r.has_kids_seat);
        const maxP = Number(r.max_party) || 12;
        setSlotMeta({
          max_party: maxP,
          has_ac: hasAc,
          has_kids_seat: hasKids,
          is_blackout: Boolean(r.is_blackout),
          auto_confirm: Boolean(r.auto_confirm),
        });
        if (!hasAc) setAcRoom(false);
        if (!hasKids) setHasBabyChair(false);
        if (guests > maxP) setGuests(maxP);
        const firstOpen = slots.find((s) => s.available !== false);
        if (firstOpen && !slots.some((s) => s.time === timeSlot && s.available !== false)) {
          setTimeSlot(firstOpen.time);
        }
      })
      .catch(() => setAvailableSlots([]))
      .finally(() => setSlotsLoading(false));
  }, [placeId, bookingDate, guests]);

  const submitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    const pName = places.find((p) => (p.id || p.place_id) === placeId)?.name || 'quán đã chọn';
    try {
      const created = await apiPost<{ id?: string; code?: string; place_name?: string; time?: string; date?: string; place_status?: string }>('/bookings', {
        place_id: placeId,
        date: bookingDate,
        time: timeSlot,
        party_size: guests,
        has_baby_chair: hasBabyChair,
        ac_room: acRoom,
        note,
      });
      setMyBookings((prev) => [
        {
          id: created.id || 'bk-' + Date.now(),
          code: created.code,
          place_name: created.place_name || pName,
          guests,
          time: created.time || timeSlot,
          date: created.date || bookingDate,
        },
        ...prev,
      ]);
      setBookingMsg(`Đã giữ bàn mã ${created.code || 'BK'} cho ${guests} người lúc ${timeSlot} ngày ${bookingDate} tại ${created.place_name || pName}. Lưu ý: thông báo SMS hiện ở chế độ mô phỏng.`);
      toast('Đặt bàn giữ chỗ thành công!', 'herb');
    } catch (err) {
      setBookingMsg(`Lỗi: ${(err as Error).message || `Không thể tạo lượt đặt bàn lúc ${timeSlot}. Hãy thử khung giờ khác.`}`);
    }
  };

  const cancelBooking = async (id: string) => {
    const ok = await confirm({
      title: 'Hủy lượt đặt bàn này?',
      message: 'Chỗ ngồi đã giữ sẽ được trả lại cho quán.',
      confirmLabel: 'Hủy đặt bàn',
    });
    if (!ok) return;
    try {
      await apiDelete(`/bookings/${encodeURIComponent(id)}`);
      setMyBookings((prev) => prev.map((x) => (x.id === id ? { ...x, status: 'cancelled' } : x)));
      toast('Đã hủy lượt đặt bàn và trả lại chỗ cho quán', 'espresso');
    } catch (e) {
      toast((e as Error).message || 'Không thể hủy lượt đặt bàn lúc này', 'danger');
    }
  };

  const visibleBookings = bookingFilter === 'active'
    ? myBookings.filter((b) => b.status !== 'cancelled')
    : myBookings;

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-10 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="pb-3.5 lg:pb-6 border-b border-[var(--tov-border-hairline)] flex flex-col sm:flex-row sm:items-end justify-between gap-3 lg:gap-4">
        <div className="hidden lg:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            ĐẶT BÀN & VÍ VOUCHER
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] text-[var(--tov-text-primary)] mt-1">
            Đặt chỗ trước & Ưu đãi quán gần
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Đặt bàn được lưu trực tiếp tới quán xác minh. Cổng thanh toán trực tuyến và xác nhận SMS hiện chạy ở chế độ mô phỏng Sandbox (không trừ tiền thật).
          </p>
        </div>
        <div className="lg:hidden grid grid-cols-2 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] w-full">
          <button
            type="button"
            onClick={() => setMobileTab('book')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileTab === 'book' ? 'bg-[var(--tov-espresso)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            📅 Đặt bàn giữ chỗ
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('vouchers')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileTab === 'vouchers' ? 'bg-[var(--tov-brand-primary)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            🎟 Ví Voucher ({vouchers.length})
          </button>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('nearby')}
          className="hidden lg:inline-flex self-start sm:self-auto px-4 py-2.5 rounded-full border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px] font-semibold text-[var(--tov-text-primary)] cursor-pointer shrink-0"
        >
          Xem bản đồ quán gần
        </button>
      </div>

      <div className="mt-4 lg:mt-6 grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-[32px] items-start">
        {/* Left: Table Booking Form (M13-S01) */}
        <form
          onSubmit={submitBooking}
          className={`${mobileTab === 'book' ? 'block' : 'hidden lg:block'} p-4 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4`}
        >
          <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-herb)]">
            ĐẶT BÀN GIỮ CHỖ · MIỄN PHÍ
          </div>
          <h2 className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)]">
            Giữ chỗ tại quán đã xác minh
          </h2>

          <label className="block">
            <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Chọn quán</span>
            <select
              value={placeId}
              onChange={(e) => setPlaceId(e.target.value)}
              className="mt-1.5 w-full px-4 py-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px] text-[var(--tov-text-primary)]"
            >
              {places.map((p) => {
                const pid = p.place_id || p.id;
                return (
                  <option key={pid} value={pid}>
                    {p.name} — {p.address || 'Biên Hòa'}
                  </option>
                );
              })}
            </select>
          </label>

          <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-3">
            <label className="block min-w-0">
              <span className="text-[12px] font-semibold text-[var(--tov-text-muted)] block truncate">Ngày đến (14 ngày)</span>
              <input
                type="date"
                min={localDateOffset(0)}
                max={localDateOffset(14)}
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
                className="mt-1.5 w-full min-w-0 px-2.5 sm:px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] text-[var(--tov-text-primary)]"
              />
            </label>
            <label className="block min-w-0">
              <span className="text-[12px] font-semibold text-[var(--tov-text-muted)] block truncate">Số khách (tối đa {slotMeta.max_party})</span>
              <input
                type="number"
                min={1}
                max={slotMeta.max_party}
                value={guests}
                onChange={(e) => setGuests(Math.max(1, Math.min(slotMeta.max_party, Number(e.target.value) || 1)))}
                className="mt-1.5 w-full min-w-0 px-2.5 sm:px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] text-[var(--tov-text-primary)]"
              />
            </label>
          </div>

          {slotMeta.auto_confirm && (
            <div className="px-3 py-1.5 rounded-[12px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold">
              ⚡ Quán này hỗ trợ xác nhận giữ bàn tự động ngay lập tức
            </div>
          )}

          <div className="space-y-1.5">
            <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Chọn khung giờ đến</span>
            {slotsLoading ? (
              <div className="text-[12.5px] text-[var(--tov-text-muted)] py-2">Đang tải khung giờ trống...</div>
            ) : slotMeta.is_blackout ? (
              <div className="p-3 rounded-[12px] bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12.5px] font-medium">
                Quán tạm khóa nhận đặt bàn ngày {bookingDate} (ngày lễ / kín lịch). Vui lòng chọn ngày khác.
              </div>
            ) : availableSlots.length === 0 ? (
              <div className="text-[12.5px] text-[var(--tov-danger)] py-2">Quán nghỉ hoặc hết khung giờ ngày này</div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap">
                {availableSlots.map((s) => {
                  const rem = s.remaining_tables ?? s.remaining;
                  const disabled = s.available === false;
                  const active = timeSlot === s.time && !disabled;
                  return (
                    <button
                      key={s.time}
                      type="button"
                      disabled={disabled}
                      onClick={() => setTimeSlot(s.time)}
                      className={`shrink-0 px-3.5 py-2 rounded-[12px] border text-[12.5px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[var(--tov-brand-primary)] text-white border-transparent shadow-xs'
                          : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-primary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
                      }`}
                    >
                      <span>{s.time}</span>
                      {typeof rem === 'number' && !disabled && (
                        <span className={`ml-1 text-[10.5px] ${active ? 'text-white/85' : 'text-[var(--tov-text-muted)]'}`}>
                          ({rem} bàn)
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!slotMeta.has_ac}
              aria-pressed={acRoom}
              onClick={() => setAcRoom((v) => !v)}
              className={`min-h-[38px] px-3.5 py-2 rounded-full border text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                !slotMeta.has_ac
                  ? 'opacity-45 cursor-not-allowed bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                  : acRoom
                    ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)] cursor-pointer'
                    : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] hover:border-[var(--tov-herb)] cursor-pointer'
              }`}
            >
              <span>{acRoom ? '✓' : '❄'}</span>
              <span>Phòng máy lạnh{!slotMeta.has_ac ? ' (không có)' : ''}</span>
            </button>
            <button
              type="button"
              disabled={!slotMeta.has_kids_seat}
              aria-pressed={hasBabyChair}
              onClick={() => setHasBabyChair((v) => !v)}
              className={`min-h-[38px] px-3.5 py-2 rounded-full border text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                !slotMeta.has_kids_seat
                  ? 'opacity-45 cursor-not-allowed bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                  : hasBabyChair
                    ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)] cursor-pointer'
                    : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] hover:border-[var(--tov-herb)] cursor-pointer'
              }`}
            >
              <span>{hasBabyChair ? '✓' : '🪑'}</span>
              <span>Ghế trẻ em{!slotMeta.has_kids_seat ? ' (không có)' : ''}</span>
            </button>
          </div>

          <label className="block">
            <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Ghi chú & Dị ứng Lá Guard</span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Khu vực mát, không đậu phộng, có trẻ nhỏ..."
              className="mt-1.5 w-full px-4 py-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)]"
            />
          </label>

          <button
            type="submit"
            disabled={slotsLoading || availableSlots.filter((s) => s.available !== false).length === 0}
            className="w-full py-3.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[14px] font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {availableSlots.filter((s) => s.available !== false).length === 0 && !slotsLoading
              ? 'Không có khung giờ trống ngày này'
              : 'Xác nhận giữ bàn'}
          </button>

          {bookingMsg && (
            <div
              className={`p-3.5 rounded-[14px] text-[13px] font-medium ${
                bookingMsg.startsWith('Lỗi:')
                  ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                  : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
              }`}
            >
              {bookingMsg}
            </div>
          )}

          {myBookings.length > 0 && (
            <div className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">
                  LỊCH ĐẶT BÀN CỦA BẠN ({visibleBookings.length})
                </div>
                <div className="flex gap-1 text-[11px] font-semibold shrink-0">
                  <button
                    type="button"
                    onClick={() => setBookingFilter('active')}
                    className={`px-2.5 py-0.5 rounded-full cursor-pointer whitespace-nowrap ${bookingFilter === 'active' ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}
                  >
                    Đang giữ
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingFilter('all')}
                    className={`px-2.5 py-0.5 rounded-full cursor-pointer whitespace-nowrap ${bookingFilter === 'all' ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}
                  >
                    Tất cả ({myBookings.length})
                  </button>
                </div>
              </div>
              {visibleBookings.length === 0 ? (
                <div className="text-[12.5px] text-[var(--tov-text-muted)] py-2">Không có lượt đặt bàn đang giữ.</div>
              ) : (
                visibleBookings.map((b) => {
                  const isCancelled = b.status === 'cancelled';
                  const isRejected = b.status === 'rejected_by_place' || b.place_status === 'rejected';
                  const isCheckedIn = b.status === 'checked_in';
                  const isCompleted = b.status === 'completed';
                  const isNoShow = b.status === 'no_show';
                  const canModify = !isCancelled && !isRejected && !isCheckedIn && !isCompleted && !isNoShow;
                  const statusInfo = isCancelled
                    ? { cls: 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]', lbl: 'Đã hủy' }
                    : isRejected
                      ? { cls: 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]', lbl: 'Quán từ chối' }
                      : isCheckedIn
                        ? { cls: 'bg-[#DBEAFE] text-[#1D4ED8] dark:bg-[#1D4ED8]/20 dark:text-[#93C5FD]', lbl: '✓ Đã nhận bàn' }
                        : isCompleted
                          ? { cls: 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]', lbl: '✓ Đã hoàn tất' }
                          : isNoShow
                            ? { cls: 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]', lbl: 'Không đến' }
                            : b.place_status === 'confirmed'
                              ? { cls: 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]', lbl: '✓ Quán đã xác nhận' }
                              : { cls: 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]', lbl: 'Chờ quán xác nhận' };
                  const isEditingThis = editingBk?.id === b.id;
                  return (
                    <div key={b.id} className={`p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2 text-[13px] ${isCancelled ? 'opacity-65' : ''}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span>
                            <strong>{b.place_name}</strong> · {b.guests} khách · {b.time} {b.date ? `(${b.date})` : ''}
                          </span>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] flex-wrap">
                            <span className={`px-2 py-0.5 rounded-full font-semibold ${statusInfo.cls}`}>
                              {statusInfo.lbl}
                            </span>
                            {b.code && <span className="font-mono text-[11px] text-[var(--tov-text-muted)]">#{b.code}</span>}
                            {b.place_reason && <span className="text-[var(--tov-text-muted)]">· {b.place_reason}</span>}
                          </div>
                        </div>
                        {canModify && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingBk(
                                  isEditingThis
                                    ? null
                                    : { id: b.id, date: b.date || defaultBookingDate(), time: b.time || '12:00', party_size: b.guests || 2, note: b.note || '' }
                                )
                              }
                              className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] font-semibold text-[12px] cursor-pointer"
                            >
                              {isEditingThis ? 'Đóng' : '✏ Đổi giờ'}
                            </button>
                            <button
                              type="button"
                              onClick={() => cancelBooking(b.id)}
                              className="px-3 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] font-semibold text-[12px] cursor-pointer"
                            >
                              Hủy bàn
                            </button>
                          </div>
                        )}
                      </div>
                      {isEditingThis && editingBk && (
                        <div className="pt-2 border-t border-[var(--tov-border-hairline)] grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-4 gap-2 text-[12px]">
                          <input
                            type="date"
                            min={localDateOffset(0)}
                            max={localDateOffset(14)}
                            value={editingBk.date}
                            onChange={(e) => setEditingBk({ ...editingBk, date: e.target.value })}
                            className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                          />
                          <select
                            value={editingBk.time}
                            onChange={(e) => setEditingBk({ ...editingBk, time: e.target.value })}
                            className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                          >
                            {['10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00'].map((tm) => (
                              <option key={tm} value={tm}>{tm}</option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={editingBk.party_size}
                            onChange={(e) => setEditingBk({ ...editingBk, party_size: Math.max(1, Number(e.target.value) || 1) })}
                            className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                          />
                          <button
                            type="button"
                            disabled={savingBkEdit}
                            onClick={async () => {
                              setSavingBkEdit(true);
                              try {
                                const upd = await apiPatch<{ date?: string; time?: string; party_size?: number }>(`/bookings/${encodeURIComponent(b.id)}`, {
                                  date: editingBk.date,
                                  time: editingBk.time,
                                  party_size: editingBk.party_size,
                                });
                                setMyBookings((prev) =>
                                  prev.map((x) =>
                                    x.id === b.id
                                      ? { ...x, date: upd.date || editingBk.date, time: upd.time || editingBk.time, guests: upd.party_size || editingBk.party_size }
                                      : x
                                  )
                                );
                                setEditingBk(null);
                                toast('Đã đổi giờ đặt bàn thành công!', 'herb');
                              } catch (err) {
                                toast((err as Error).message || 'Không thể đổi khung giờ này', 'danger');
                              } finally {
                                setSavingBkEdit(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-herb)] text-white font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {savingBkEdit ? 'Đang lưu...' : '✓ Lưu đổi'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </form>

        {/* Right: Voucher Wallet & Sandbox Payment + Delivery Deep-links (M13-S02 + M5-S02) */}
        <div className={`${mobileTab === 'vouchers' ? 'block' : 'hidden lg:block'} space-y-5`}>
          <section className="p-4 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
              VÍ VOUCHER QUÁN
            </div>
            <h2 className="font-editorial font-semibold text-[21px] sm:text-[23px] text-[var(--tov-text-primary)]">
              Ưu đãi đang có hiệu lực
            </h2>
            <form onSubmit={redeemVoucher} className="flex gap-2">
              <input
                type="text"
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value)}
                placeholder="Nhập mã ưu đãi (vd: BIENHOA15)..."
                className="flex-1 min-w-0 px-3.5 sm:px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <button
                type="submit"
                className="shrink-0 whitespace-nowrap px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Đổi mã
              </button>
            </form>
            {voucherMsg && (
              <p className={`text-[12.5px] font-medium ${/không|lỗi|hết hạn|sai/i.test(voucherMsg) ? 'text-[var(--tov-danger)]' : 'text-[var(--tov-herb)]'}`}>
                {voucherMsg}
              </p>
            )}
            {vouchers.length === 0 ? (
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-muted)]">
                Hiện chưa có voucher ưu đãi nào đang mở từ các quán đối tác.
              </div>
            ) : (
              vouchers.map((v) => {
                const isRedeemed = v.wallet_status === 'used' || v.redeemed || v.status === 'redeemed';
                const isSaved = v.wallet_status === 'saved' || Boolean(v.saved && !isRedeemed);
                return (
                  <div key={v.id} className={`p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5 ${isRedeemed ? 'opacity-65' : ''}`}>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--tov-brand-primary)] flex flex-wrap items-center gap-1.5">
                          <span className="break-words">{v.code || 'VOUCHER'} · {v.place_name || (v.place_names || []).join(', ')}</span>
                          {isSaved && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[9.5px] font-semibold normal-case tracking-normal whitespace-nowrap">
                              ✓ Đã lưu ví
                            </span>
                          )}
                          {v.is_demo && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[9.5px] font-semibold normal-case tracking-normal whitespace-nowrap">
                              Dữ liệu demo
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-[14.5px] text-[var(--tov-text-primary)] mt-1 leading-snug">{v.title}</div>
                        {v.expires_label && <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">HSD: {v.expires_label}</div>}
                      </div>
                      <div className="flex flex-wrap sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--tov-border-hairline)] shrink-0">
                        {isRedeemed ? (
                          <span className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[11.5px] font-semibold whitespace-nowrap">
                            Đã dùng
                          </span>
                        ) : v.discount_vnd ? (
                          <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold whitespace-nowrap tabular-nums">
                            -{formatVnd(v.discount_vnd)}
                          </span>
                        ) : (v.percent || v.discount_pct) ? (
                          <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold whitespace-nowrap tabular-nums">
                            -{v.percent || v.discount_pct}%
                          </span>
                        ) : (v.gift || v.gift_label || v.discount_type === 'gift' || v.type === 'gift') ? (
                          <span className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-semibold whitespace-nowrap">
                            🎁 {v.gift || v.gift_label || 'Quà tặng'}
                          </span>
                        ) : null}
                        {!isRedeemed && (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {!isSaved && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiPost(`/vouchers/${encodeURIComponent(v.id)}/save`, {});
                                    const refreshed = await apiGet<{ vouchers?: VoucherItem[]; items?: VoucherItem[] }>('/vouchers').catch(() => null);
                                    if (refreshed) setVouchers(refreshed.vouchers || refreshed.items || []);
                                    toast(`Đã lưu mã "${v.code || v.title}" vào Ví Voucher kèm mã QR xác thực!`, 'herb');
                                  } catch (err) {
                                    toast((err as Error).message || 'Không lưu được voucher', 'danger');
                                  }
                                }}
                                className="px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[12px] font-semibold text-[var(--tov-herb)] cursor-pointer"
                              >
                                + Lưu vào ví
                              </button>
                            )}
                            {v.code && (
                              <button
                                type="button"
                                onClick={() => {
                                  const code = v.code || '';
                                  setVoucherCode(code);
                                  navigator.clipboard?.writeText(code).catch(() => {});
                                  toast(`Đã chép & điền mã "${code}" vào ô đổi ưu đãi`, 'herb');
                                }}
                                className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[12px] font-semibold text-[var(--tov-brand-primary)] cursor-pointer"
                              >
                                Dùng mã ngay
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    {isSaved && v.qr_payload && (
                      <div className="p-3 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-herb)]/30 flex items-center gap-3 text-[11.5px]">
                        {v.qr_svg_data_url && (
                          <button
                            type="button"
                            onClick={() => setQrModalVoucher(v)}
                            title="Phóng to mã QR cho thu ngân quét"
                            className="w-[68px] h-[68px] rounded-[10px] bg-white p-1 border border-[var(--tov-border-hairline)] shrink-0 cursor-pointer hover:scale-105 transition-transform"
                          >
                            <img src={v.qr_svg_data_url} alt={`QR ${v.code || v.title}`} className="w-full h-full object-contain" />
                          </button>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-[var(--tov-herb)]">🎟 Mã QR ký số HMAC đưa thu ngân quét tại quầy</div>
                          <code className="block truncate font-mono text-[11px] text-[var(--tov-text-secondary)] mt-0.5">{v.qr_payload}</code>
                          <div className="flex flex-wrap items-center gap-2 mt-1.5">
                            {v.qr_svg_data_url && (
                              <button
                                type="button"
                                onClick={() => setQrModalVoucher(v)}
                                className="px-2.5 py-1 rounded-full bg-[var(--tov-espresso)] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                🔍 Phóng to QR
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(v.qr_payload || '').catch(() => {});
                                toast('Đã chép chuỗi QR xác thực tại quầy!', 'herb');
                              }}
                              className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-semibold cursor-pointer"
                            >
                              Chép chuỗi QR
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>

          <details className="p-5 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] group">
            <summary className="cursor-pointer list-none flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-herb)]">
                  CỔNG THANH TOÁN (CHẾ ĐỘ MÔ PHỎNG SANDBOX)
                </div>
                <div className="text-[13px] text-[var(--tov-text-muted)] mt-0.5">
                  VietQR / MoMo / ZaloPay chưa kết nối ngân hàng thật — mở để kiểm thử luồng thanh toán.
                </div>
              </div>
              <span className="text-[12px] font-semibold text-[var(--tov-brand-primary)] shrink-0">Mở thử ▾</span>
            </summary>
            <div className="mt-4 pt-4 border-t border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['vietqr', 'VietQR (Sandbox)'],
                    ['momo', 'MoMo (Sandbox)'],
                    ['zalopay', 'ZaloPay (Sandbox)'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPayChannel(id)}
                    className={`px-4 py-2 rounded-full text-[13px] border cursor-pointer ${
                      payChannel === id
                        ? 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-transparent font-semibold'
                        : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  setPayMsg(
                    `Mô phỏng thanh toán ${formatVnd(90000)} qua ${payChannel.toUpperCase()} thành công ở chế độ Sandbox — không có tiền nào được chuyển.`
                  )
                }
                className="w-full py-3 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
              >
                Chạy thử thanh toán 90.000đ (Sandbox)
              </button>
              {payMsg && <p className="text-[12.5px] font-medium text-[var(--tov-herb)]">{payMsg}</p>}
            </div>
          </details>
        </div>
      </div>
      {/* High-Brightness QR Scan Bottom Sheet for Counter Staff */}
      <MobileSheet
        open={Boolean(qrModalVoucher && qrModalVoucher.qr_svg_data_url)}
        onClose={() => setQrModalVoucher(null)}
        eyebrow="ĐƯA MÀN HÌNH CHO THU NGÂN QUÉT"
        title={qrModalVoucher?.title || 'Mã QR Voucher'}
        maxWidthClass="sm:max-w-[380px]"
      >
        {qrModalVoucher && qrModalVoucher.qr_svg_data_url && (
          <div className="text-center space-y-4">
            <div className="mx-auto w-[228px] h-[228px] p-3.5 rounded-[22px] bg-white border-2 border-[#12100E]/10 shadow-inner">
              <img src={qrModalVoucher.qr_svg_data_url} alt={qrModalVoucher.code || 'QR'} className="w-full h-full object-contain" />
            </div>
            <div className="font-mono text-[11.5px] text-[var(--tov-text-secondary)] break-all bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] px-3 py-2 rounded-[12px]">
              {qrModalVoucher.qr_payload}
            </div>
            <button
              type="button"
              onClick={() => setQrModalVoucher(null)}
              className="w-full py-3 rounded-full bg-[var(--tov-espresso)] text-white text-[13.5px] font-semibold cursor-pointer"
            >
              Đóng mã QR
            </button>
          </div>
        )}
      </MobileSheet>
    </div>
  );
}
