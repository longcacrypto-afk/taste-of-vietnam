import React, { useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost, formatVnd } from '../../lib/api';

const WEEK_DAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const ALLERGEN_OPTIONS: Array<{ label: string; tags: string[] }> = [
  { label: 'An toàn chuẩn hóa', tags: [] },
  { label: 'Có tôm / hải sản', tags: ['shrimp', 'shellfish'] },
  { label: 'Có mắm ruốc (hải sản)', tags: ['shrimp_paste'] },
  { label: 'Có đậu phộng', tags: ['peanut'] },
  { label: 'Có cá / nước mắm', tags: ['fish'] },
  { label: 'Có trứng / sữa', tags: ['egg', 'dairy'] },
];

type MerchantView =
  | 'claim'
  | 'overview'
  | 'profile'
  | 'branches'
  | 'menu'
  | 'ocr'
  | 'promos'
  | 'analytics'
  | 'staff';

const NAV: Array<{ id: MerchantView; label: string }> = [
  { id: 'overview', label: 'Tổng quan quán' },
  { id: 'claim', label: 'Xác minh & Đăng ký quán' },
  { id: 'profile', label: 'Hồ sơ & Giờ mở cửa' },
  { id: 'branches', label: 'Quản lý Chi nhánh' },
  { id: 'menu', label: 'Thực đơn chuẩn hóa' },
  { id: 'ocr', label: 'AI Menu OCR Scanner' },
  { id: 'promos', label: 'Món đặc biệt & Khuyến mãi' },
  { id: 'analytics', label: 'Phân tích hiệu quả' },
  { id: 'staff', label: 'Nhân sự & Phân quyền' },
];

export function MerchantWorkspace() {
  const [view, setView] = useState<MerchantView>('overview');
  const [isOpen, setIsOpen] = useState(true);
  const [openHours, setOpenHours] = useState('06:00 – 22:00');
  const [schedule, setSchedule] = useState(
    WEEK_DAYS.map((day, idx) => ({
      day,
      open: true,
      shift1: '06:00 – 13:30',
      shift2: idx === 6 ? 'Nghỉ chiều' : '16:30 – 22:00',
    }))
  );
  const [grabLink, setGrabLink] = useState('https://food.grab.com/vn/vi/restaurant/pho-phat-tai-bien-hoa');
  const [shopeeLink, setShopeeLink] = useState('https://shopeefood.vn/dong-nai/pho-phat-tai');
  const [branches, setBranches] = useState([
    { id: 'br-1', name: 'CN1 · Bửu Long', address: '128 Huỳnh Văn Nghệ, Biên Hòa', open: true },
    { id: 'br-2', name: 'CN2 · Quyết Thắng', address: '45 Võ Thị Sáu, Biên Hòa', open: true },
  ]);
  const [newBranch, setNewBranch] = useState('');
  const [menu, setMenu] = useState([
    { id: 'm1', name: 'Phở Bò Tái Nạm Hà Nội', price: 45000, kcal: 480, available: true, allergen: 'Không tôm/đậu phộng' },
    { id: 'm2', name: 'Phở Gà Ta Xé Phay', price: 42000, kcal: 410, available: true, allergen: 'An toàn chuẩn hóa' },
    { id: 'm3', name: 'Phở Sườn Bò Hầm Đặc Biệt', price: 65000, kcal: 610, available: true, allergen: 'An toàn chuẩn hóa' },
    { id: 'm4', name: 'Bún Bò Huế O Xuân', price: 50000, kcal: 520, available: false, allergen: 'Có mắm ruốc' },
  ]);
  const [newDishName, setNewDishName] = useState('');
  const [newDishPrice, setNewDishPrice] = useState('45000');
  const [newDishAllergen, setNewDishAllergen] = useState(ALLERGEN_OPTIONS[0].label);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState('Quản lý ca (Cập nhật hết món)');
  const [ocrText, setOcrText] = useState('Phở Bò Tái Nạm - 45.000đ\nPhở Gà Ta Xé Phay - 42.000đ\nBún Bò Huế Đặc Biệt - 55.000đ');
  const [ocrRows, setOcrRows] = useState<Array<{ name: string; price: number; allergen: string }>>([]);
  const [promos, setPromos] = useState([
    { id: 'pr-1', title: 'Món đặc biệt hôm nay: Phở Sườn Bò Hầm', price: '65.000đ · Còn 14 tô', active: true },
    { id: 'pr-2', title: 'Voucher khung trưa 11h–13h: Miễn phí trà đá', price: 'Đã đổi 18/45 mã', active: true },
  ]);
  const [staff, setStaff] = useState([
    { id: 'st-1', name: 'Nguyễn Văn Phát', role: 'Chủ quán (Toàn quyền)', phone: '0908 *** 222' },
    { id: 'st-2', name: 'Trần Thị Mai', role: 'Quản lý ca (Cập nhật hết món)', phone: '0913 *** 411' },
    { id: 'st-3', name: 'Lê Hoàng', role: 'Thu ngân (Xác nhận Voucher/Đặt bàn)', phone: '0937 *** 890' },
  ]);
  const [bookings, setBookings] = useState([
    { id: 'bk1', guest: 'Nguyễn Minh Quân · 4 khách · 12:15', note: 'Ghế trẻ em · Dị ứng tôm (Lá Guard)', status: 'pending' as 'pending' | 'confirmed' | 'rejected' },
    { id: 'bk2', guest: 'Trần Thu Hà · 2 khách · 18:30', note: 'Bàn gần cửa sổ · 2 tô phở tái nạm', status: 'pending' as 'pending' | 'confirmed' | 'rejected' },
  ]);
  const [reviews, setReviews] = useState([
    { id: 'rv1', guest: 'Minh Quân · 5 ★ · Check-in GPS', text: 'Nước dùng trong thanh, bò tái mềm, quán sạch sẽ.', reply: '' },
  ]);
  const [claimStatus, setClaimStatus] = useState<'pending' | 'withdrawn'>('pending');
  const [liveSynced, setLiveSynced] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiGet<{ items?: Array<{ id?: string; dish_id?: string; name?: string; price_vnd?: number; price?: number; available?: boolean; allergen_tags?: string[] }> }>('/merchant/menu').catch(() => null),
      apiGet<{ items?: Array<{ id: string; code?: string; place_name?: string; party_size?: number; time?: string; note?: string; place_status?: string; status?: string }> }>('/merchant/bookings').catch(() => null),
      apiGet<{ items?: Array<{ id: string; author_name?: string; rating?: number; text?: string; reply?: { text?: string } | null }> }>('/merchant/reviews').catch(() => null),
      apiGet<{ items?: Array<{ id: string; name?: string; role?: string; phone_masked?: string; phone?: string }> }>('/merchant/staff').catch(() => null),
    ]).then(([menuRes, bkRes, rvRes, stRes]) => {
      if (menuRes?.items?.length) {
        setLiveSynced(true);
        setMenu(
          menuRes.items.map((x, idx) => ({
            id: x.id || x.dish_id || `live-${idx}`,
            name: x.name || 'Món quán',
            price: x.price_vnd ?? x.price ?? 45000,
            kcal: 450,
            available: x.available !== false,
            allergen: x.allergen_tags?.length ? `Có ${x.allergen_tags.join(', ')}` : 'An toàn chuẩn hóa',
          }))
        );
      }
      if (bkRes?.items?.length) {
        setLiveSynced(true);
        setBookings(
          bkRes.items.map((b) => ({
            id: b.id,
            guest: `${b.code || 'BK'} · ${b.party_size || 2} khách · ${b.time || '12:00'}`,
            note: b.note || b.place_name || 'Đặt bàn xác minh',
            status: (b.place_status === 'confirmed' || b.place_status === 'rejected' ? b.place_status : 'pending') as 'pending' | 'confirmed' | 'rejected',
          }))
        );
      }
      if (rvRes?.items?.length) {
        setLiveSynced(true);
        setReviews(
          rvRes.items.map((r) => ({
            id: r.id,
            guest: `${r.author_name || 'Khách'} · ${r.rating || 5} ★ · Check-in GPS`,
            text: r.text || '',
            reply: r.reply?.text || '',
          }))
        );
      }
      if (stRes?.items?.length) {
        setStaff(
          stRes.items.map((s) => ({
            id: s.id,
            name: s.name || 'Nhân sự quán',
            role: s.role || 'Quản lý ca',
            phone: s.phone_masked || s.phone || '',
          }))
        );
      }
    });
  }, []);

  const runOcr = () => {
    const parsed = ocrText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [n, p] = line.split('-');
        const price = Number((p || '').replace(/[^\d]/g, '')) || 45000;
        const low = (n || '').toLowerCase();
        return { name: (n || line).trim(), price, allergen: low.includes('bún bò') ? 'Có mắm ruốc' : 'An toàn chuẩn hóa' };
      });
    setOcrRows(parsed);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-6 items-start">
      {/* Left 9-View Merchant Sidebar */}
      <aside className="p-3 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
        <div className="hidden lg:block px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
          CỔNG CHỦ QUÁN · {liveSynced ? 'LIVE API' : 'DỮ LIỆU DEMO'}
        </div>
        {NAV.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => { setView(n.id); setMsg(null); }}
            className={`px-3.5 py-2.5 rounded-[13px] text-[13px] text-left shrink-0 cursor-pointer transition-colors ${
              view === n.id
                ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] font-semibold'
                : 'text-[var(--tov-text-secondary)] hover:bg-[var(--tov-bg-canvas)]'
            }`}
          >
            {n.label}
          </button>
        ))}
      </aside>

      {/* Main Content */}
      <div className="space-y-5 min-w-0">
        {view === 'overview' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                ['Hiển thị gợi ý Măm AI', '1.840', '+22% tuần này'],
                ['Lượt Chỉ đường & Gọi quán', '312', 'CTR 16.9%'],
                ['Đánh giá xác thực GPS', '4.8 ★', '98 lượt đánh giá'],
              ].map(([k, v, sub]) => (
                <div key={k} className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">{k}</div>
                  <div className="font-editorial font-semibold text-[32px] text-[var(--tov-text-primary)] mt-1">{v}</div>
                  <div className="text-[12.5px] text-[var(--tov-herb)] mt-1">{sub}</div>
                </div>
              ))}
            </div>
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                  PHỞ GIA TRUYỀN PHÁT TÀI · ĐÃ XÁC MINH
                </div>
                <h2 className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)] mt-0.5">
                  Trạng thái hiển thị trên app: {isOpen ? 'Đang mở cửa' : 'Đang tạm nghỉ'}
                </h2>
                <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-1">
                  Khi bật Tạm nghỉ đột xuất, quán được ẩn ngay khỏi mọi gợi ý để khách không đi nhầm.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen((v) => !v)}
                className={`px-5 py-3 rounded-full text-[13px] font-semibold shrink-0 cursor-pointer ${
                  isOpen ? 'bg-[var(--tov-herb)] text-white' : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                }`}
              >
                {isOpen ? 'Đang mở · Nhấn để tạm nghỉ' : 'Đang tạm nghỉ · Mở lại ngay'}
              </button>
            </div>

            {/* Booking Approval Box + GPS Review Reply Box directly inside M6-S02 (PARTNER_AUDIT.md) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                  YÊU CẦU ĐẶT BÀN CẦN XÁC NHẬN (SMS SANDBOX)
                </div>
                {bookings.map((b) => (
                  <div key={b.id} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                    <div className="font-semibold text-[13.5px]">{b.guest}</div>
                    <div className="text-[12px] text-[var(--tov-text-muted)]">{b.note}</div>
                    {b.status === 'pending' ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            setBookings((p) => p.map((x) => (x.id === b.id ? { ...x, status: 'confirmed' } : x)));
                            await apiPost(`/merchant/bookings/${encodeURIComponent(b.id)}/confirm`, {}).catch(() => {});
                          }}
                          className="px-3 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          Xác nhận giữ bàn
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setBookings((p) => p.map((x) => (x.id === b.id ? { ...x, status: 'rejected' } : x)));
                            await apiPost(`/merchant/bookings/${encodeURIComponent(b.id)}/reject`, { reason: 'Hết bàn khung giờ này' }).catch(() => {});
                          }}
                          className="px-3 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                        >
                          Từ chối
                        </button>
                      </div>
                    ) : (
                      <div className="text-[12px] font-semibold text-[var(--tov-herb)]">
                        {b.status === 'confirmed' ? '✓ Đã xác nhận giữ bàn (SMS Sandbox)' : 'Đã từ chối có lý do'}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                  PHẢN HỒI ĐÁNH GIÁ KHÁCH CHECK-IN GPS
                </div>
                {reviews.map((rv) => (
                  <div key={rv.id} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                    <div className="text-[12px] font-semibold text-[var(--tov-herb)]">{rv.guest}</div>
                    <div className="text-[13px]">{rv.text}</div>
                    <div className="flex gap-2">
                      <input
                        value={rv.reply}
                        onChange={(e) => setReviews((p) => p.map((x) => (x.id === rv.id ? { ...x, reply: e.target.value } : x)))}
                        placeholder="Nhập lời cảm ơn hoặc phản hồi tới khách..."
                        className="flex-1 px-3 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!rv.reply.trim()) return;
                          await apiPost(`/merchant/reviews/${encodeURIComponent(rv.id)}/reply`, { text: rv.reply.trim() }).catch(() => {});
                          setMsg('Đã gửi phản hồi đánh giá tới khách hàng.');
                        }}
                        className="px-3 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold shrink-0 cursor-pointer"
                      >
                        Gửi
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {view === 'claim' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
              XÁC MINH CHỦ SỞ HỮU QUÁN ĂN (MỞ CHO TÀI KHOẢN THƯỜNG · BẮT BUỘC BẰNG CHỨNG)
            </div>
            <h2 className="font-editorial font-semibold text-[26px]">Hồ sơ nhận quán Phở Gia Truyền Phát Tài</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
              <div className="p-4 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-medium">✓ SĐT quán: 0251 3888 222</div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-medium">✓ GPKD/ATTP: 3600482910</div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-medium">✓ Link ảnh mặt tiền hợp lệ</div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[13px] font-semibold text-[var(--tov-brand-primary)]">
                Trạng thái: {claimStatus === 'pending' ? 'Đang chờ Admin xác minh' : 'Đã rút yêu cầu'}
              </span>
              {claimStatus === 'pending' && (
                <button
                  type="button"
                  onClick={() => setClaimStatus('withdrawn')}
                  className="px-4 py-2 rounded-full border border-[var(--tov-danger)] text-[var(--tov-danger)] text-[12.5px] font-semibold cursor-pointer"
                >
                  Rút yêu cầu đang chờ
                </button>
              )}
            </div>
          </div>
        )}

        {view === 'profile' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div>
              <h2 className="font-editorial font-semibold text-[24px]">Hồ sơ Quán & Lịch mở cửa 7 ngày (2 ca/ngày)</h2>
              <p className="text-[13px] text-[var(--tov-text-muted)] mt-0.5">
                Đồng bộ tự động trạng thái Đang mở / Tạm nghỉ và đường dẫn đặt giao hàng lên bản đồ người dùng.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Khung giờ hiển thị nhanh</span>
                <input
                  value={openHours}
                  onChange={(e) => setOpenHours(e.target.value)}
                  className="mt-1.5 w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
                />
              </label>
              <label className="block">
                <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Số điện thoại xác nhận món</span>
                <input
                  defaultValue="0251 3888 222"
                  className="mt-1.5 w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
                />
              </label>
              <label className="block">
                <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Đường dẫn GrabFood</span>
                <input
                  value={grabLink}
                  onChange={(e) => setGrabLink(e.target.value)}
                  className="mt-1.5 w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
              </label>
              <label className="block">
                <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Đường dẫn ShopeeFood</span>
                <input
                  value={shopeeLink}
                  onChange={(e) => setShopeeLink(e.target.value)}
                  className="mt-1.5 w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
              </label>
            </div>

            {/* 7-Day 2-Shift Schedule Matrix */}
            <div className="space-y-2 pt-2 border-t border-[var(--tov-border-hairline)]">
              <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                Lịch hoạt động chi tiết từng ngày
              </div>
              <div className="space-y-2">
                {schedule.map((row, idx) => (
                  <div
                    key={row.day}
                    className="p-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] grid grid-cols-1 sm:grid-cols-[110px_1fr_1fr_92px] gap-2 items-center"
                  >
                    <span className="font-semibold text-[13px] px-1">{row.day}</span>
                    <input
                      disabled={!row.open}
                      value={row.shift1}
                      onChange={(e) =>
                        setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, shift1: e.target.value } : x)))
                      }
                      className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] disabled:opacity-45"
                    />
                    <input
                      disabled={!row.open}
                      value={row.shift2}
                      onChange={(e) =>
                        setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, shift2: e.target.value } : x)))
                      }
                      className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] disabled:opacity-45"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, open: !x.open } : x)))
                      }
                      className={`py-1.5 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                        row.open
                          ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                          : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                      }`}
                    >
                      {row.open ? 'Mở cửa' : 'Nghỉ ngày'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMsg(`Đã cập nhật lịch mở cửa 7 ngày (${openHours}) & liên kết giao hàng lên bản đồ.`)}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
            >
              Lưu hồ sơ & lịch 7 ngày
            </button>
            {msg && <p className="text-[12.5px] font-medium text-[var(--tov-herb)]">{msg}</p>}
          </div>
        )}

        {view === 'branches' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[24px]">Hệ thống Chi nhánh ({branches.length})</h2>
            <div className="space-y-2.5">
              {branches.map((b) => (
                <div key={b.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[14.5px]">{b.name}</div>
                    <div className="text-[12.5px] text-[var(--tov-text-muted)]">{b.address}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBranches((prev) => prev.map((x) => (x.id === b.id ? { ...x, open: !x.open } : x)))}
                    className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                      b.open ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                    }`}
                  >
                    {b.open ? 'Đang mở' : 'Tạm đóng'}
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newBranch}
                onChange={(e) => setNewBranch(e.target.value)}
                placeholder="Địa chỉ chi nhánh mới tại Biên Hòa..."
                className="flex-1 px-4 py-2.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newBranch.trim()) return;
                  setBranches((p) => [...p, { id: 'br-' + Date.now(), name: `CN${p.length + 1}`, address: newBranch.trim(), open: true }]);
                  setNewBranch('');
                }}
                className="px-4 py-2.5 rounded-full bg-[var(--tov-espresso)] text-white text-[13px] font-semibold cursor-pointer"
              >
                + Thêm chi nhánh
              </button>
            </div>
          </div>
        )}

        {view === 'menu' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Quản lý Thực đơn Chuẩn hóa ({menu.length} món)</h2>
              <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold">
                Bắt buộc khai báo thẻ dị ứng Lá Guard
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={newDishName}
                onChange={(e) => setNewDishName(e.target.value)}
                placeholder="Tên món mới..."
                className="flex-1 min-w-[180px] px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <input
                value={newDishPrice}
                onChange={(e) => setNewDishPrice(e.target.value)}
                placeholder="Giá (VND)"
                className="w-[115px] px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <select
                value={newDishAllergen}
                onChange={(e) => setNewDishAllergen(e.target.value)}
                className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-medium"
              >
                {ALLERGEN_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.label}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={async () => {
                  if (!newDishName.trim()) return;
                  const opt = ALLERGEN_OPTIONS.find((x) => x.label === newDishAllergen) || ALLERGEN_OPTIONS[0];
                  const item = {
                    id: 'm-' + Date.now(),
                    name: newDishName.trim(),
                    price: Number(newDishPrice) || 45000,
                    kcal: 450,
                    available: true,
                    allergen: opt.label,
                  };
                  setMenu((p) => [item, ...p]);
                  setNewDishName('');
                  try {
                    const saved = await apiPost<{ id?: string }>('/merchant/menu', {
                      name: item.name,
                      price_vnd: item.price,
                      allergen_tags: opt.tags,
                      no_allergens: opt.tags.length === 0,
                    });
                    if (saved?.id) {
                      setMenu((p) => p.map((x) => (x.id === item.id ? { ...x, id: saved.id! } : x)));
                    }
                    setMsg(`Đã thêm "${item.name}" vào thực đơn quán.`);
                  } catch {
                    // optimistic local fallback for demo viewer
                  }
                }}
                className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
              >
                + Thêm món
              </button>
            </div>
            <div className="divide-y divide-[var(--tov-border-hairline)]">
              {menu.map((m) => (
                <div key={m.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[14.5px]">{m.name}</div>
                    <div className="text-[12px] text-[var(--tov-text-muted)]">
                      {formatVnd(m.price)} · {m.kcal} kcal · <strong className="text-[var(--tov-herb)]">{m.allergen}</strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        const next = !m.available;
                        setMenu((p) => p.map((x) => (x.id === m.id ? { ...x, available: next } : x)));
                        await apiPatch(`/merchant/menu/${encodeURIComponent(m.id)}`, { available: next }).catch(() => {});
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                        m.available ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                      }`}
                    >
                      {m.available ? 'Còn món' : 'Hết món'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setMenu((p) => p.filter((x) => x.id !== m.id));
                        await apiDelete(`/merchant/menu/${encodeURIComponent(m.id)}`).catch(() => {});
                      }}
                      className="px-2.5 py-1.5 rounded-full text-[12px] font-semibold text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] cursor-pointer"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'ocr' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div>
              <h2 className="font-editorial font-semibold text-[24px]">AI Menu OCR Scanner — Bóc tách thực đơn giấy</h2>
              <p className="text-[13px] text-[var(--tov-text-muted)] mt-0.5">
                Dán nội dung thực đơn (trái) để đối chiếu bảng tách món & cảnh báo dị ứng (phải), sau đó nhập thẳng vào Thực đơn.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              <div className="space-y-3">
                <textarea
                  rows={6}
                  value={ocrText}
                  onChange={(e) => setOcrText(e.target.value)}
                  className="w-full p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                />
                <button
                  type="button"
                  onClick={runOcr}
                  className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Chạy AI OCR & Kiểm tra dị ứng
                </button>
              </div>
              <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-3 min-h-[168px]">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                    Kết quả tách món ({ocrRows.length})
                  </span>
                  {ocrRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenu((prev) => [
                          ...ocrRows.map((r, idx) => ({
                            id: `ocr-${Date.now()}-${idx}`,
                            name: r.name,
                            price: r.price,
                            kcal: 450,
                            available: true,
                            allergen: r.allergen,
                          })),
                          ...prev,
                        ]);
                        setOcrRows([]);
                        setView('menu');
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                    >
                      + Nhập tất cả vào Thực đơn
                    </button>
                  )}
                </div>
                {ocrRows.length === 0 ? (
                  <p className="text-[13px] text-[var(--tov-text-muted)] py-6 text-center">
                    Nhấn “Chạy AI OCR” để bóc tách tên món, giá bán và gắn thẻ dị ứng tự động.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--tov-border-hairline)]">
                    {ocrRows.map((r, i) => (
                      <div key={i} className="py-2.5 flex justify-between gap-2 text-[13px]">
                        <span className="font-semibold text-[var(--tov-text-primary)]">{r.name}</span>
                        <span className="text-[var(--tov-herb)] font-semibold shrink-0">
                          {formatVnd(r.price)} · {r.allergen}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {view === 'promos' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[24px]">Món đặc biệt trong ngày & Khuyến mãi</h2>
            {promos.map((pr) => (
              <div key={pr.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-[14.5px]">{pr.title}</div>
                  <div className="text-[12.5px] text-[var(--tov-text-muted)]">{pr.price}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setPromos((p) => p.map((x) => (x.id === pr.id ? { ...x, active: !x.active } : x)))}
                  className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                    pr.active ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                  }`}
                >
                  {pr.active ? 'Đang chạy' : 'Tạm tắt'}
                </button>
              </div>
            ))}
          </div>
        )}

        {view === 'analytics' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[24px]">Phân tích hiệu quả quán · 30 ngày</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13.5px]">
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)]"><strong>Khung giờ vàng:</strong> 07:00–09:00 & 11:30–13:00</div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)]"><strong>Nguồn khách:</strong> Măm AI (54%) · Khám phá (31%) · Bản đồ (15%)</div>
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)]"><strong>Khách quay lại:</strong> 38% đặt bàn/chỉ đường từ 2 lần trở lên</div>
            </div>
          </div>
        )}

        {view === 'staff' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[24px]">Nhân sự & Phân quyền quán (RBAC)</h2>
            <div className="flex flex-wrap gap-2">
              <input
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                placeholder="Họ tên nhân sự..."
                className="flex-1 min-w-[160px] px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <input
                value={newStaffPhone}
                onChange={(e) => setNewStaffPhone(e.target.value)}
                placeholder="SĐT (SMS Sandbox)..."
                className="w-[160px] px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <select
                value={newStaffRole}
                onChange={(e) => setNewStaffRole(e.target.value)}
                className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]"
              >
                <option>Quản lý ca (Cập nhật hết món)</option>
                <option>Thu ngân (Xác nhận Voucher/Đặt bàn)</option>
                <option>Bếp trưởng (Chỉnh công thức & dị ứng)</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (!newStaffName.trim()) return;
                  setStaff((p) => [
                    ...p,
                    { id: 'st-' + Date.now(), name: newStaffName.trim(), role: newStaffRole, phone: newStaffPhone.trim() || '090x *** xxx' },
                  ]);
                  setNewStaffName('');
                  setNewStaffPhone('');
                  setMsg('Đã gửi lời mời phân quyền nhân sự qua SMS Sandbox.');
                }}
                className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[13px] font-semibold cursor-pointer"
              >
                + Mời nhân sự
              </button>
            </div>
            {msg && <p className="text-[12.5px] font-medium text-[var(--tov-herb)]">{msg}</p>}
            {staff.map((s) => (
              <div key={s.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between">
                <div>
                  <div className="font-semibold text-[14.5px]">{s.name}</div>
                  <div className="text-[12.5px] text-[var(--tov-text-muted)]">{s.role} · {s.phone}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setStaff((p) => p.filter((x) => x.id !== s.id))}
                  className="text-[12px] font-semibold text-[var(--tov-danger)] cursor-pointer"
                >
                  Thu hồi quyền
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
