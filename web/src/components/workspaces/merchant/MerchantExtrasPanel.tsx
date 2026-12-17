import React, { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost, formatVnd } from '../../../lib/api';

type ToastFn = (msg: string, tone?: 'herb' | 'espresso' | 'danger') => void;

/* ============================================================================
 * 1. BUSY MODE & TIMED PAUSE HERO BAR (GrabMerchant / ShopeeFood Partner style)
 * ============================================================================ */
export function MerchantBusyModeCard({
  place,
  busy,
  onReload,
  toast,
}: {
  place: any;
  busy: boolean;
  onReload: () => Promise<void>;
  toast: ToastFn;
}) {
  const [saving, setSaving] = useState(false);
  if (!place) return null;

  const isLockedByAdmin = place.is_open === false && place.paused_by_merchant === false;
  const isPaused = place.is_open === false;
  const crowd: string = place.crowd_level || 'normal';
  const prepWait: number = Number(place.prep_wait_minutes) || (crowd === 'very_busy' ? 35 : crowd === 'busy' ? 20 : 12);
  const pausedUntilStr = place.paused_until
    ? new Date(place.paused_until).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    : null;

  const applyBusyMode = async (payload: Record<string, unknown>, successMsg: string) => {
    setSaving(true);
    try {
      await apiPost(`/merchant/places/${encodeURIComponent(place.id)}/busy-mode`, payload);
      toast(successMsg, 'herb');
      await onReload();
    } catch (e) {
      toast((e as Error).message || 'Không thể cập nhật trạng thái quán', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const disabled = busy || saving;

  return (
    <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.09em]">
            <span className="text-[var(--tov-herb)]">{place.name}</span>
            <span className="text-[var(--tov-text-muted)]">·</span>
            <span className={place.is_verified ? 'text-[var(--tov-herb)]' : 'text-amber-600 dark:text-amber-300'}>
              {place.is_verified ? '✓ Đã xác minh' : '⏳ Chờ xác minh'}
            </span>
            <span className="text-[var(--tov-text-muted)]">·</span>
            <span className="text-[var(--tov-text-muted)]">{place.role_label || 'Chủ quán'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-editorial font-semibold text-[21px] sm:text-[23px] text-[var(--tov-text-primary)] leading-snug">
              {isPaused
                ? 'Đang tạm ngưng nhận khách'
                : place.open_status?.label && place.open_status.label !== 'Chưa rõ'
                  ? place.open_status.label
                  : 'Đang mở cửa đón khách'}
            </h2>
            {!isPaused && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  crowd === 'very_busy'
                    ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                    : crowd === 'busy'
                      ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200'
                      : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                }`}
              >
                {crowd === 'very_busy' ? `🔴 Rất đông · chờ ~${prepWait}p` : crowd === 'busy' ? `🟡 Hơi đông · chờ ~${prepWait}p` : `🟢 Nhanh · chờ ~${prepWait}p`}
              </span>
            )}
            {isPaused && pausedUntilStr && (
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11px] font-semibold">
                Hẹn mở lại lúc {pausedUntilStr}
              </span>
            )}
          </div>
          <p className="text-[12.5px] text-[var(--tov-text-secondary)]">
            {place.address} · Giờ mở: {place.hours_text || 'Chưa cài giờ'}
          </p>
        </div>

        {/* Primary Pause / Resume CTA */}
        {isLockedByAdmin ? (
          <div className="px-4 py-2.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12.5px] font-semibold shrink-0">
            🔒 Đang tạm khóa bởi đội kiểm duyệt
          </div>
        ) : isPaused ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => applyBusyMode({ pause_preset: 'resume' }, 'Đã mở bán lại quán trên bản đồ & gợi ý!')}
            className="px-5 py-2.5 rounded-full bg-[var(--tov-herb)] text-white text-[13px] font-semibold shrink-0 cursor-pointer disabled:opacity-50 shadow-xs"
          >
            ✓ Mở bán lại ngay
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-semibold text-[var(--tov-text-muted)] mr-1">Tạm ngưng:</span>
            {(
              [
                ['30m', '30 phút'],
                ['60m', '1 giờ'],
                ['today', 'Hết hôm nay'],
                ['indefinite', 'Tạm đóng'],
              ] as const
            ).map(([preset, lbl]) => (
              <button
                key={preset}
                type="button"
                disabled={disabled}
                onClick={() => applyBusyMode({ pause_preset: preset }, `Đã bật Tạm ngưng nhận khách (${lbl})`)}
                className="px-3 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] hover:opacity-90 text-[12px] font-semibold cursor-pointer disabled:opacity-45"
              >
                {lbl}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Live Kitchen Pace / Crowd Level 1-tap switcher */}
      {!isPaused && (
        <div className="pt-3 border-t border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">
            Tốc độ bếp hiện tại (hiển thị cho khách trước khi đến):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['normal', 12, '🟢 Nhanh (~12p)'],
                ['busy', 20, '🟡 Hơi đông (~20p)'],
                ['very_busy', 35, '🔴 Quá tải (~35p)'],
              ] as const
            ).map(([lvl, wait, lbl]) => (
              <button
                key={lvl}
                type="button"
                disabled={disabled}
                onClick={() =>
                  applyBusyMode(
                    { crowd_level: lvl, prep_wait_minutes: wait },
                    `Đã cập nhật nhịp bếp: ${lbl}`
                  )
                }
                className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors disabled:opacity-45 ${
                  crowd === lvl
                    ? 'bg-[var(--tov-espresso)] text-white'
                    : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. TODAY SLOT OCCUPANCY STRIP + WALK-IN / PHONE BOOKING FORM
 * ============================================================================ */
export function MerchantWalkInAndSlots({
  placeId,
  slotsSummary,
  todayStr,
  onCreated,
  toast,
}: {
  placeId: string;
  slotsSummary: Array<{ time: string; used: number; capacity: number }>;
  todayStr?: string;
  onCreated: () => Promise<void>;
  toast: ToastFn;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [partySize, setPartySize] = useState('4');
  const [date, setDate] = useState(() => todayStr || new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10));
  const [time, setTime] = useState('12:00');
  const [tableLabel, setTableLabel] = useState('');
  const [note, setNote] = useState('');
  const [checkInNow, setCheckInNow] = useState(false);

  useEffect(() => {
    if (todayStr) setDate(todayStr);
  }, [todayStr]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName.trim()) {
      toast('Nhập tên khách hàng', 'danger');
      return;
    }
    setSaving(true);
    try {
      const res = await apiPost<any>('/merchant/bookings/walk-in', {
        place_id: placeId,
        guest_name: guestName.trim(),
        guest_phone: guestPhone.trim(),
        party_size: Number(partySize) || 2,
        date,
        time,
        table_label: tableLabel.trim(),
        note: note.trim(),
        check_in_now: checkInNow,
      });
      toast(`Đã ghi nhận khách ${res.customer?.name || guestName} (${res.code}) & khóa khung giờ ${time}!`, 'herb');
      setGuestName('');
      setGuestPhone('');
      setTableLabel('');
      setNote('');
      setCheckInNow(false);
      setOpen(false);
      await onCreated();
    } catch (err) {
      toast((err as Error).message || 'Không thể thêm lượt đặt khách gọi điện', 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Today Slot Capacity Strip */}
      {slotsSummary.length > 0 && (
        <div className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
              Sức chứa khung giờ hôm nay ({todayStr || 'Hôm nay'})
            </span>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer"
            >
              {open ? 'Đóng form' : '+ Thêm khách gọi điện / Walk-in'}
            </button>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {slotsSummary.map((sl) => {
              const ratio = sl.capacity > 0 ? sl.used / sl.capacity : 0;
              const tone =
                ratio >= 1
                  ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] border-[var(--tov-danger)]/35'
                  : ratio >= 0.7
                    ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 border-amber-500/30'
                    : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] border-[var(--tov-border-hairline)]';
              return (
                <button
                  key={sl.time}
                  type="button"
                  onClick={() => {
                    setTime(sl.time);
                    setOpen(true);
                  }}
                  title="Bấm để thêm khách vào khung giờ này"
                  className={`shrink-0 px-3 py-1.5 rounded-[12px] border text-left cursor-pointer transition-all ${tone}`}
                >
                  <div className="text-[12px] font-bold tabular-nums">{sl.time}</div>
                  <div className="text-[10.5px] opacity-85 tabular-nums">
                    {sl.used}/{sl.capacity} bàn
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {slotsSummary.length === 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer"
          >
            {open ? 'Đóng form' : '+ Thêm khách gọi điện / Walk-in'}
          </button>
        </div>
      )}

      {open && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 space-y-3 text-[12.5px]"
        >
          <div className="text-[12px] font-bold text-[var(--tov-brand-primary)]">
            Ghi sổ khách gọi điện / vãng lai (đồng bộ sức chứa chung để tránh trùng bàn)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              required
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Tên khách *"
              className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
            />
            <input
              value={guestPhone}
              onChange={(e) => setGuestPhone(e.target.value)}
              placeholder="SĐT khách (tùy chọn)"
              className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
            />
            <input
              value={tableLabel}
              onChange={(e) => setTableLabel(e.target.value)}
              placeholder="Số bàn (vd: Bàn 4 / Phòng lạnh)"
              className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-w-0 px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
            />
            <select
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full min-w-0 px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
            >
              {['11:00', '11:30', '12:00', '12:30', '13:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30'].map((tm) => (
                <option key={tm} value={tm}>{tm}</option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={50}
              value={partySize}
              onChange={(e) => setPartySize(e.target.value)}
              placeholder="Số khách"
              className="w-full min-w-0 px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
            />
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú (ghế bé, sinh nhật...)"
              className="w-full min-w-0 px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-[12px] font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={checkInNow}
                onChange={(e) => setCheckInNow(e.target.checked)}
              />
              <span>Khách đang ngồi tại quán (Check-in ngay lập tức)</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : '✓ Lưu & Khóa bàn'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/* ============================================================================
 * 3. VOUCHER SHIFT CLOSING REDEMPTION LEDGER
 * ============================================================================ */
export function MerchantVoucherLedger({
  placeId,
  refreshKey,
  toast,
}: {
  placeId: string;
  refreshKey: number;
  toast: ToastFn;
}) {
  const [ledger, setLedger] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const loadLedger = useCallback(async () => {
    if (!placeId) return;
    setLoading(true);
    try {
      const data = await apiGet<any>(`/merchant/vouchers/redemptions?place_id=${encodeURIComponent(placeId)}`);
      setLedger(data);
    } catch {
      setLedger(null);
    } finally {
      setLoading(false);
    }
  }, [placeId]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger, refreshKey]);

  const exportCsv = () => {
    const rows = ledger?.items || [];
    if (!rows.length) return;
    const header = 'wallet_id,code,title,bill_vnd,discount_vnd,redeemed_by,used_at';
    const lines = rows.map((r: any) =>
      [r.wallet_id, r.code, `"${String(r.title || '').replace(/"/g, '""')}"`, r.bill_vnd || 0, r.discount_vnd || 0, `"${String(r.redeemed_by || '').replace(/"/g, '""')}"`, r.used_at || ''].join(',')
    );
    const blob = new Blob(['\uFEFF' + [header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `so-doi-soat-voucher-${ledger?.today || 'today'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Đã xuất Sổ đối soát Voucher CSV cho kế toán/chốt ca!', 'herb');
  };

  return (
    <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.09em] text-[var(--tov-brand-primary)]">
            🧾 SỔ ĐỐI SOÁT CHỐT CA VOUCHER
          </div>
          <h3 className="font-editorial font-semibold text-[19px] mt-0.5">
            Tổng hợp lượt gạch sổ & chi phí khuyến mãi tại quầy
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadLedger}
            className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
          >
            {loading ? '...' : '↻ Làm mới'}
          </button>
          {(ledger?.items || []).length > 0 && (
            <button
              type="button"
              onClick={exportCsv}
              className="px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer"
            >
              ⬇ Xuất CSV Chốt ca
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
          <div className="text-[10.5px] font-semibold uppercase text-[var(--tov-text-muted)]">Hôm nay (lượt)</div>
          <div className="font-editorial font-bold text-[22px] mt-0.5 tabular-nums">{ledger?.today_count ?? 0}</div>
        </div>
        <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
          <div className="text-[10.5px] font-semibold uppercase text-[var(--tov-text-muted)]">Giảm giá hôm nay</div>
          <div className="font-editorial font-bold text-[20px] mt-0.5 tabular-nums text-[var(--tov-brand-primary)]">
            {(ledger?.today_discount_vnd || 0) > 0 ? formatVnd(ledger.today_discount_vnd) : '0đ'}
          </div>
        </div>
        <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
          <div className="text-[10.5px] font-semibold uppercase text-[var(--tov-text-muted)]">Tổng lượt đã dùng</div>
          <div className="font-editorial font-bold text-[22px] mt-0.5 tabular-nums">{ledger?.total_count ?? 0}</div>
        </div>
        <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
          <div className="text-[10.5px] font-semibold uppercase text-[var(--tov-text-muted)]">Tổng giảm tích lũy</div>
          <div className="font-editorial font-bold text-[20px] mt-0.5 tabular-nums text-[var(--tov-herb)]">
            {(ledger?.total_discount_vnd || 0) > 0 ? formatVnd(ledger.total_discount_vnd) : '0đ'}
          </div>
        </div>
      </div>

      {(ledger?.items || []).length === 0 ? (
        <p className="text-[12.5px] text-[var(--tov-text-muted)]">
          Chưa có giao dịch gạch sổ voucher nào được ghi nhận cho quán này.
        </p>
      ) : (
        <div className="divide-y divide-[var(--tov-border-hairline)] rounded-[14px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)] max-h-[260px] overflow-y-auto">
          {ledger.items.slice(0, 30).map((it: any) => (
            <div key={it.wallet_id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <div className="min-w-0">
                <span className="font-mono font-bold text-[var(--tov-brand-primary)]">{it.code}</span>
                <span className="ml-2 font-medium">{it.title}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11.5px] tabular-nums">
                {it.bill_vnd > 0 && <span className="text-[var(--tov-text-muted)]">Bill {formatVnd(it.bill_vnd)}</span>}
                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-bold">
                  -{formatVnd(it.discount_vnd || 0)}
                </span>
                {it.used_at && <span className="text-[var(--tov-text-muted)]">{new Date(it.used_at).toLocaleString('vi-VN')}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 4. PRINTABLE COUNTER / TABLE QR STANDEE KIT
 * ============================================================================ */
export function MerchantQrStandeeKit({
  placeId,
  toast,
}: {
  placeId: string;
  toast: ToastFn;
}) {
  const [kit, setKit] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!placeId) return;
    setLoading(true);
    apiGet<any>(`/merchant/places/${encodeURIComponent(placeId)}/qr-kit`)
      .then((d) => setKit(d))
      .catch(() => setKit(null))
      .finally(() => setLoading(false));
  }, [placeId]);

  const downloadSvg = (card: any) => {
    const a = document.createElement('a');
    a.href = card.qr_svg_data_url;
    a.download = `qr-${card.id}-${placeId}.svg`;
    a.click();
    toast(`Đã tải file QR "${card.title}"`, 'herb');
  };

  const printStandee = (card: any) => {
    const w = window.open('', '_blank', 'width=520,height=720');
    if (!w) {
      toast('Trình duyệt chặn cửa sổ in — hãy dùng nút Tải ảnh QR', 'danger');
      return;
    }
    w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${card.title} - ${kit?.place_name || ''}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; background:#FBF8F3; color:#1C1917; }
        .card { width:360px; background:#fff; border:2px solid #E8452C; border-radius:24px; padding:28px 24px; text-align:center; box-shadow:0 12px 32px rgba(0,0,0,.08); }
        .brand { font-size:12px; font-weight:800; letter-spacing:.12em; color:#E8452C; text-transform:uppercase; }
        h1 { font-size:22px; margin:8px 0 4px; }
        .sub { font-size:13px; color:#57534E; margin-bottom:18px; }
        img { width:220px; height:220px; border:1px solid #E7E5E4; border-radius:16px; padding:10px; background:#fff; }
        .place { font-size:15px; font-weight:700; margin-top:16px; }
        .addr { font-size:11.5px; color:#78716C; margin-top:4px; }
      </style></head><body>
      <div class="card">
        <div class="brand">Taste of Vietnam · Quét mã tại bàn</div>
        <h1>${card.title}</h1>
        <div class="sub">${card.subtitle || ''}</div>
        <img src="${card.qr_svg_data_url}" alt="QR" />
        <div class="place">${kit?.place_name || ''}</div>
        <div class="addr">${kit?.place_address || ''}</div>
      </div>
      <script>window.onload=function(){setTimeout(function(){window.print();},250);};</script>
      </body></html>`);
    w.document.close();
  };

  return (
    <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
          🖨 BỘ QR ĐỂ BÀN & QUẦY THU NGÂN
        </div>
        <h2 className="font-editorial font-semibold text-[23px] mt-0.5">
          In Standee QR Thực đơn, Đặt bàn, Đánh giá GPS & Voucher
        </h2>
        <p className="text-[13px] text-[var(--tov-text-muted)] mt-0.5">
          Đặt QR trên bàn hoặc quầy tính tiền giúp khách xem thực đơn chuẩn hóa, chấm sao xác thực GPS ngay tại quán và lưu ưu đãi quay lại lần sau.
        </p>
      </div>

      {loading ? (
        <div className="py-8 text-center text-[13px] text-[var(--tov-text-muted)]">Đang tạo bộ mã QR sắc nét cho quán...</div>
      ) : !(kit?.cards || []).length ? (
        <div className="py-6 text-center text-[13px] text-[var(--tov-text-muted)]">Không tải được bộ QR cho quán này.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {kit.cards.map((card: any) => (
            <div
              key={card.id}
              className="p-4 rounded-[20px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-col items-center text-center gap-3"
            >
              <div className="bg-white p-3 rounded-[16px] border border-[#E7E5E4]">
                <img src={card.qr_svg_data_url} alt={card.title} className="w-[152px] h-[152px]" />
              </div>
              <div className="space-y-0.5">
                <div className="font-semibold text-[14px] text-[var(--tov-text-primary)]">{card.title}</div>
                <div className="text-[12px] text-[var(--tov-text-muted)] line-clamp-2">{card.subtitle}</div>
              </div>
              <div className="flex flex-wrap justify-center gap-1.5 mt-auto pt-1">
                <button
                  type="button"
                  onClick={() => printStandee(card)}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[11.5px] font-semibold cursor-pointer"
                >
                  🖨 In Standee
                </button>
                <button
                  type="button"
                  onClick={() => downloadSvg(card)}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[11.5px] font-semibold cursor-pointer"
                >
                  ⬇ Tải SVG
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(card.url).catch(() => {});
                    toast('Đã sao chép đường dẫn QR!', 'herb');
                  }}
                  className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                >
                  📋 Chép link
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 5. SELF-SERVE REGISTER NEW RESTAURANT + SUBMISSIONS TRACKER
 * ============================================================================ */
export function MerchantRegisterPlaceCard({ toast }: { toast: ToastFn }) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [contactName, setContactName] = useState('');
  const [licenseNo, setLicenseNo] = useState('');
  const [sampleMenu, setSampleMenu] = useState('');
  const [hasAc, setHasAc] = useState(false);
  const [hasKidsSeat, setHasKidsSeat] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submissions, setSubmissions] = useState<any[]>([]);

  const loadSubmissions = useCallback(async () => {
    try {
      const res = await apiGet<{ items?: any[] }>('/merchant/places/submissions');
      setSubmissions(res.items || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3 || address.trim().length < 8) {
      toast('Nhập tên quán (≥ 3 ký tự) và địa chỉ đầy đủ (≥ 8 ký tự)', 'danger');
      return;
    }
    setSaving(true);
    try {
      const res = await apiPost<any>('/merchant/places/register-new', {
        name: name.trim(),
        address: address.trim(),
        phone: phone.trim(),
        contact_name: contactName.trim(),
        license_no: licenseNo.trim(),
        sample_menu: sampleMenu.trim(),
        has_ac: hasAc,
        has_kids_seat: hasKidsSeat,
      });
      toast(res.note || 'Đã gửi hồ sơ đăng ký quán mới chờ duyệt!', 'herb');
      setName('');
      setAddress('');
      setPhone('');
      setLicenseNo('');
      setSampleMenu('');
      await loadSubmissions();
    } catch (err) {
      toast((err as Error).message || 'Không thể đăng ký quán mới', 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4"
      >
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
            CHƯA TÌM THẤY QUÁN TRÊN HỆ THỐNG?
          </div>
          <h3 className="font-editorial font-semibold text-[22px] mt-0.5">Đăng ký thêm quán mới lên Taste of Vietnam</h3>
          <p className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
            Hồ sơ sẽ chuyển thẳng vào hàng đợi kiểm duyệt để xác minh vị trí & cấp quyền Chủ quán chính thức (chỉ quán đã xác minh mới lên bản đồ gợi ý).
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tên quán ăn *"
            className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
          />
          <input
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Địa chỉ đầy đủ (Số nhà, Đường, Phường/Xã, Thành phố) *"
            className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
          />
          <input
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Họ tên Chủ quán / Quản lý"
            className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Số điện thoại quán"
            className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
          />
          <input
            value={licenseNo}
            onChange={(e) => setLicenseNo(e.target.value)}
            placeholder="Số GPKD / Giấy ATTP (nếu có)"
            className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
          />
          <input
            value={sampleMenu}
            onChange={(e) => setSampleMenu(e.target.value)}
            placeholder="Các món chủ lực & giá (vd: Phở bò 45k, Cơm tấm 40k)"
            className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-4 text-[12.5px]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={hasAc} onChange={(e) => setHasAc(e.target.checked)} />
              <span>Có máy lạnh</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={hasKidsSeat} onChange={(e) => setHasKidsSeat(e.target.checked)} />
              <span>Có ghế trẻ em</span>
            </label>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-full bg-[var(--tov-herb)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Đang gửi...' : '+ Gửi hồ sơ đăng ký quán mới'}
          </button>
        </div>
      </form>

      {submissions.length > 0 && (
        <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
          <h4 className="font-editorial font-semibold text-[18px]">Hồ sơ quán mới bạn đã gửi ({submissions.length})</h4>
          <div className="space-y-2">
            {submissions.map((s) => (
              <div
                key={s.id}
                className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[13px]"
              >
                <div>
                  <div className="font-semibold">{s.name}</div>
                  <div className="text-[12px] text-[var(--tov-text-muted)]">
                    {s.address} {s.phone ? `· ${s.phone}` : ''}
                  </div>
                  {s.reject_reason && (
                    <div className="text-[11.5px] text-[var(--tov-danger)] mt-0.5">Lý do: {s.reject_reason}</div>
                  )}
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    s.status === 'approved'
                      ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                      : s.status === 'rejected'
                        ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                        : 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200'
                  }`}
                >
                  {s.status === 'approved' ? 'Đã duyệt' : s.status === 'rejected' ? 'Từ chối' : 'Chờ Admin duyệt'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
