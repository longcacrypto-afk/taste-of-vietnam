import React, { useCallback, useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, apiPut, formatVnd, getAuthToken, setAuthToken } from '../../lib/api';
import { compressImageToDataUrl } from '../../lib/imageUpload';
import { useAppUi } from '../../lib/i18n';
import { AuthConfig, AuthPanel } from '../AuthModal';

type MerchantView =
  | 'overview'
  | 'claim'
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

const WEEK_DAYS: Array<{ key: number; label: string }> = [
  { key: 1, label: 'Thứ 2' },
  { key: 2, label: 'Thứ 3' },
  { key: 3, label: 'Thứ 4' },
  { key: 4, label: 'Thứ 5' },
  { key: 5, label: 'Thứ 6' },
  { key: 6, label: 'Thứ 7' },
  { key: 0, label: 'Chủ nhật' },
];

const ALLERGEN_CODES = Object.keys(ALLERGY_LABEL);

function isoPlusDays(days: number) {
  const d = new Date(Date.now() + days * 86400000 + 7 * 3600000);
  return d.toISOString().slice(0, 10);
}

function parseShiftStr(s: string): [string, string] | null {
  const m = String(s || '').match(/(\d{1,2})[:h](\d{2})\s*[–—-]\s*(\d{1,2})[:h](\d{2})/);
  if (!m) return null;
  const a = `${String(m[1]).padStart(2, '0')}:${m[2]}`;
  const b = `${String(m[3]).padStart(2, '0')}:${m[4]}`;
  return [a, b];
}

export function MerchantWorkspace() {
  const { toast } = useAppUi();
  const [view, setView] = useState<MerchantView>('overview');

  // Auth & Merchant identity
  const [authMe, setAuthMe] = useState<{ id?: string; role?: string; phone?: string; email?: string; guest?: boolean } | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginPhone, setLoginPhone] = useState('0900000002');
  const [loginCode, setLoginCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpHint, setOtpHint] = useState<string | null>(null);

  // Merchant context
  const [merchantMe, setMerchantMe] = useState<any>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>('');
  const [overview, setOverview] = useState<any>(null);
  const [placeDetail, setPlaceDetail] = useState<any>(null);
  const [photos, setPhotos] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [menu, setMenu] = useState<any[]>([]);
  const [catalogueDishes, setCatalogueDishes] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [bookingMeta, setBookingMeta] = useState<{ bookable: boolean; counts?: any; booking_config?: any }>({ bookable: false });
  const [bookingCfgOpen, setBookingCfgOpen] = useState(false);
  const [bookingCfgForm, setBookingCfgForm] = useState({ enabled: true, tables_per_slot: '6', max_party: '10', lead_minutes: '30' });
  const [reviews, setReviews] = useState<any[]>([]);
  const [reviewMeta, setReviewMeta] = useState<{ unanswered: number; avg_rating: number | null; can_reply: boolean }>({ unanswered: 0, avg_rating: null, can_reply: false });
  const [reviewFilter, setReviewFilter] = useState<'all' | 'unanswered' | 'low'>('all');
  const [placeVouchers, setPlaceVouchers] = useState<any[]>([]);
  const [canManageVouchers, setCanManageVouchers] = useState(false);
  const [vcFormOpen, setVcFormOpen] = useState(false);
  const [vcCode, setVcCode] = useState('');
  const [vcTitle, setVcTitle] = useState('');
  const [vcType, setVcType] = useState<'amount' | 'percent'>('amount');
  const [vcValue, setVcValue] = useState('20000');
  const [vcMinBill, setVcMinBill] = useState('100000');
  const [vcDays, setVcDays] = useState('30');
  const [ocrData, setOcrData] = useState<any>(null);
  const [promoData, setPromoData] = useState<any>(null);
  const [analyticsDays, setAnalyticsDays] = useState<7 | 30>(7);
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [realStats, setRealStats] = useState<any>(null);
  const [staffData, setStaffData] = useState<any>(null);
  const [claimable, setClaimable] = useState<any[]>([]);
  const [qrInput, setQrInput] = useState('');
  const [qrBillVnd, setQrBillVnd] = useState('150000');
  const [qrResult, setQrResult] = useState<{ valid: boolean; status?: string; code?: string; title?: string; min_bill_vnd?: number; discount_type?: string; discount_vnd?: number; percent?: number | null; applicable_at_place?: boolean; reason?: string; error?: string; redeemed?: boolean; payable_vnd?: number } | null>(null);
  const [qrBusy, setQrBusy] = useState(false);
  const [claimSearch, setClaimSearch] = useState('');
  const [claims, setClaims] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  // Profile editor state
  const [profName, setProfName] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [grabLink, setGrabLink] = useState('');
  const [shopeeLink, setShopeeLink] = useState('');
  const [xanhsmLink, setXanhsmLink] = useState('');
  const [befoodLink, setBefoodLink] = useState('');
  const [photoRightsConfirmed, setPhotoRightsConfirmed] = useState(false);
  const [hasAc, setHasAc] = useState(false);
  const [hasKidsSeat, setHasKidsSeat] = useState(false);
  const [hasParking, setHasParking] = useState(false);
  const [schedule, setSchedule] = useState(
    WEEK_DAYS.map((d) => ({ key: d.key, day: d.label, open: true, shift1: '06:30 – 21:30', shift2: '' }))
  );

  // Claim form state
  const [claimPlaceId, setClaimPlaceId] = useState('');
  const [claimContact, setClaimContact] = useState('');
  const [claimRole, setClaimRole] = useState<'owner' | 'manager' | 'family'>('owner');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimLicense, setClaimLicense] = useState('');
  const [claimLink, setClaimLink] = useState('');
  const [claimNote, setClaimNote] = useState('');

  // Menu form state
  const [addMode, setAddMode] = useState<'catalogue' | 'new'>('catalogue');
  const [catDishSearch, setCatDishSearch] = useState('');
  const [catDishId, setCatDishId] = useState('');
  const [menuSearch, setMenuSearch] = useState('');
  const [menuAvailFilter, setMenuAvailFilter] = useState<'all' | 'available' | 'out'>('all');
  const [newDishName, setNewDishName] = useState('');
  const [newDishPrice, setNewDishPrice] = useState('45000');
  const [newDishCategory, setNewDishCategory] = useState('Món nước');
  const [newDishAllergens, setNewDishAllergens] = useState<string[]>([]);
  const [newDishNoAllergens, setNewDishNoAllergens] = useState(false);
  const [newDishIngredients, setNewDishIngredients] = useState('');
  const [editingMenu, setEditingMenu] = useState<{ id: string; name: string; price_vnd: string; category: string } | null>(null);

  // OCR state
  const [ocrText, setOcrText] = useState('1. Phở bò tái nạm 45k\n2. Phở gà ta lá chanh 42.000đ\n3. Bún bò Huế đặc biệt 55k');

  // Promo form state
  const [promoType, setPromoType] = useState<'promotion' | 'daily_special'>('promotion');
  const [promoMenuItemId, setPromoMenuItemId] = useState('');
  const [promoTitle, setPromoTitle] = useState('');
  const [promoDetail, setPromoDetail] = useState('');
  const [promoDiscount, setPromoDiscount] = useState('15');
  const [promoFrom, setPromoFrom] = useState(() => isoPlusDays(0));
  const [promoUntil, setPromoUntil] = useState(() => isoPlusDays(14));
  const [promoStartTime, setPromoStartTime] = useState('10:30');
  const [promoEndTime, setPromoEndTime] = useState('21:00');
  const [extendingPromo, setExtendingPromo] = useState<{ id: string; valid_until: string } | null>(null);

  // Staff form state
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'manager' | 'staff'>('staff');
  const [newStaffTitle, setNewStaffTitle] = useState('');
  const [staffTitleDrafts, setStaffTitleDrafts] = useState<Record<string, string>>({});

  // Reply drafts & reject drafts
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});
  const [bookingFilter, setBookingFilter] = useState<'pending' | 'confirmed' | 'checked_in' | 'all'>('pending');
  const [showAllBookings, setShowAllBookings] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);

  // Real-time WebSocket /ws/merchant live telemetry
  const [wsLive, setWsLive] = useState<{ connected: boolean; impressions: number; clicks: number; updatedAt: string | null }>({
    connected: false,
    impressions: 0,
    clicks: 0,
    updatedAt: null,
  });

  useEffect(() => {
    if (!authMe || authMe.guest || view !== 'overview') return;
    const token = getAuthToken();
    if (!token) return;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/ws/merchant?token=${encodeURIComponent(token)}`);
        ws.onopen = () => {
          attempts = 0;
          setWsLive((p) => ({ ...p, connected: true }));
        };
        ws.onclose = () => {
          setWsLive((p) => ({ ...p, connected: false }));
          if (!disposed && attempts < 3) {
            attempts += 1;
            retryTimer = setTimeout(connect, attempts * 3000);
          }
        };
        ws.onerror = () => setWsLive((p) => ({ ...p, connected: false }));
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === 'live_tick' && msg.data) {
              setWsLive({
                connected: true,
                impressions: Number(msg.data.session_impressions || 0),
                clicks: Number(msg.data.session_clicks || 0),
                updatedAt: msg.data.timestamp || new Date().toISOString(),
              });
            } else if (msg.type === 'kpi_snapshot') {
              setWsLive((p) => ({ ...p, connected: true, updatedAt: msg.data?.connected_at || p.updatedAt }));
            }
          } catch {
            // ignore malformed frames
          }
        };
      } catch {
        // ignore ws errors
      }
    };

    connect();
    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [authMe, view]);

  const isSignedIn = Boolean(authMe && !authMe.guest);
  const hasPlaceAccess = Boolean(merchantMe?.places?.length > 0);

  const loadIdentity = useCallback(async () => {
    setAuthLoading(true);
    try {
      const [me, cfg] = await Promise.all([
        apiGet<{ id?: string; role?: string; phone?: string; email?: string; guest?: boolean }>('/auth/me').catch(() => null),
        apiGet<AuthConfig>('/auth/config').catch(() => null),
      ]);
      setAuthMe(me);
      if (cfg) setAuthConfig(cfg);
      if (me && !me.guest) {
        const m = await apiGet<any>('/merchant/me').catch(() => null);
        setMerchantMe(m);
        if (m?.places?.length) {
          setSelectedPlaceId((prev) => (prev && m.places.some((p: any) => p.id === prev) ? prev : m.places[0].id));
        }
        if (m?.claims) setClaims(m.claims);
        if (m?.claimable) {
          setClaimable(m.claimable);
          if (m.claimable[0]?.id) setClaimPlaceId((prev) => prev || m.claimable[0].id);
        }
      } else {
        setMerchantMe(null);
      }
    } catch {
      setAuthMe(null);
      setMerchantMe(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const loadPlaceData = useCallback(async (pid: string, days: 7 | 30) => {
    if (!pid) return;
    const qp = `?place_id=${encodeURIComponent(pid)}`;
    const [ov, pl, ph, br, mn, cat, bk, rv, oc, pr, an, st, sf, vc] = await Promise.all([
      apiGet<any>(`/merchant/overview${qp}`).catch(() => null),
      apiGet<any>(`/merchant/places/${encodeURIComponent(pid)}`).catch(() => null),
      apiGet<any>(`/merchant/places/${encodeURIComponent(pid)}/photos`).catch(() => null),
      apiGet<any>('/merchant/branches').catch(() => null),
      apiGet<any>(`/merchant/menu${qp}`).catch(() => null),
      apiGet<any>('/merchant/dishes').catch(() => null),
      apiGet<any>(`/merchant/bookings${qp}&when=all`).catch(() => null),
      apiGet<any>(`/merchant/reviews${qp}`).catch(() => null),
      apiGet<any>(`/merchant/menu/ocr${qp}`).catch(() => null),
      apiGet<any>(`/merchant/promotions${qp}`).catch(() => null),
      apiGet<any>(`/merchant/analytics${qp}&days=${days}`).catch(() => null),
      apiGet<any>(`/merchant/stats${qp}&days=${days}`).catch(() => null),
      apiGet<any>(`/merchant/staff${qp}`).catch(() => null),
      apiGet<any>(`/merchant/vouchers${qp}`).catch(() => null),
    ]);
    if (ov) setOverview(ov);
    if (pl) {
      setPlaceDetail(pl);
      setProfName(pl.name || '');
      setProfAddress(pl.address || '');
      setProfPhone(pl.phone || '');
      setGrabLink(pl.links?.grabfood || '');
      setShopeeLink(pl.links?.shopeefood || '');
      setXanhsmLink(pl.links?.xanhsm || '');
      setBefoodLink(pl.links?.befood || '');
      setHasAc(Boolean(pl.amenities?.has_ac));
      setHasKidsSeat(Boolean(pl.amenities?.has_kids_seat));
      setHasParking(Boolean(pl.amenities?.has_parking));
      if (pl.hours_weekly) {
        setSchedule(
          WEEK_DAYS.map((d) => {
            const pairs = pl.hours_weekly[d.key] || pl.hours_weekly[String(d.key)] || [];
            return {
              key: d.key,
              day: d.label,
              open: Array.isArray(pairs) && pairs.length > 0,
              shift1: pairs?.[0] ? `${pairs[0][0]} – ${pairs[0][1]}` : '06:30 – 21:30',
              shift2: pairs?.[1] ? `${pairs[1][0]} – ${pairs[1][1]}` : '',
            };
          })
        );
      } else {
        setSchedule(
          WEEK_DAYS.map((d) => ({ key: d.key, day: d.label, open: true, shift1: '06:30 – 21:30', shift2: '' }))
        );
      }
    }
    setPhotos(ph?.items || []);
    setBranches(br?.branches || []);
    setMenu(mn?.items || []);
    setPromoMenuItemId((prev) =>
      prev && (mn?.items || []).some((x: any) => x.id === prev) ? prev : mn?.items?.[0]?.id || ''
    );
    setCatalogueDishes(cat?.items || []);
    if (cat?.items?.[0]?.id) setCatDishId((prev) => prev || cat.items[0].id);
    setBookings(bk?.items || []);
    setBookingMeta({ bookable: Boolean(bk?.bookable), counts: bk?.counts, booking_config: bk?.booking_config });
    if (bk?.booking_config) {
      setBookingCfgForm({
        enabled: Boolean(bk.booking_config.enabled),
        tables_per_slot: String(bk.booking_config.tables_per_slot ?? 5),
        max_party: String(bk.booking_config.max_party ?? 10),
        lead_minutes: String(bk.booking_config.lead_minutes ?? 30),
      });
    }
    setReviews(rv?.items || []);
    setReviewMeta({
      unanswered: Number(rv?.unanswered) || 0,
      avg_rating: typeof rv?.avg_rating === 'number' ? rv.avg_rating : null,
      can_reply: Boolean(rv?.can_reply),
    });
    setPlaceVouchers(vc?.items || []);
    setCanManageVouchers(Boolean(vc?.can_manage));
    if (oc) setOcrData(oc);
    if (pr) setPromoData(pr);
    if (an) setAnalyticsData(an);
    if (st) setRealStats(st);
    if (sf) setStaffData(sf);
  }, []);

  useEffect(() => {
    loadIdentity();
  }, [loadIdentity]);

  useEffect(() => {
    if (isSignedIn && selectedPlaceId) {
      loadPlaceData(selectedPlaceId, analyticsDays);
    }
  }, [isSignedIn, selectedPlaceId, analyticsDays, loadPlaceData]);

  useEffect(() => {
    if (!isSignedIn || view !== 'claim') return;
    Promise.all([
      apiGet<{ items?: any[] }>(`/merchant/claimable?q=${encodeURIComponent(claimSearch)}`).catch(() => ({ items: [] })),
      apiGet<{ items?: any[] }>('/merchant/claims').catch(() => ({ items: [] })),
    ]).then(([cbl, clm]) => {
      const items = cbl.items || [];
      setClaimable(items);
      setClaims(clm.items || []);
      setClaimPlaceId((prev) => (prev && items.some((x: any) => x.id === prev) ? prev : items[0]?.id || ''));
    });
  }, [isSignedIn, view, claimSearch]);

  useEffect(() => {
    if (!isSignedIn || view !== 'menu') return;
    const t = setTimeout(() => {
      apiGet<{ items?: any[] }>(`/merchant/dishes${catDishSearch.trim() ? `?q=${encodeURIComponent(catDishSearch.trim())}` : ''}`)
        .then((cat) => {
          const items = cat?.items || [];
          setCatalogueDishes(items);
          setCatDishId((prev) => (prev && items.some((x: any) => x.id === prev) ? prev : items[0]?.id || ''));
        })
        .catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [isSignedIn, view, catDishSearch]);

  // Quick OTP Login for Merchant
  const handleRequestOtp = async (phoneOverride?: string) => {
    const phone = (phoneOverride || loginPhone).replace(/\s+/g, '');
    setLoginPhone(phone);
    setBusy(true);
    try {
      const r = await apiPost<{ dev_code?: string; channel?: string }>('/auth/otp/request', { phone });
      setOtpSent(true);
      if (r.dev_code) {
        setLoginCode(r.dev_code);
        setOtpHint(`Mã OTP Sandbox (${r.channel || 'sandbox'}): ${r.dev_code}`);
      } else {
        setOtpHint('Đã gửi mã OTP qua SMS.');
      }
      toast('Đã tạo mã OTP đăng nhập Chủ quán', 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không gửi được OTP', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setBusy(true);
    try {
      const r = await apiPost<{ access_token?: string; role?: string }>('/auth/otp/verify', {
        phone: loginPhone.replace(/\s+/g, ''),
        code: loginCode.trim(),
      });
      if (r.access_token) setAuthToken(r.access_token);
      await loadIdentity();
      toast(`Đăng nhập Cổng Quán thành công (${r.role || 'merchant'})`, 'herb');
    } catch (e) {
      toast((e as Error).message || 'Xác thực OTP thất bại', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemoMerchant = async () => {
    setBusy(true);
    try {
      const req = await apiPost<{ dev_code?: string }>('/auth/otp/request', { phone: '0900000002' });
      if (!req.dev_code) {
        setLoginPhone('0900000002');
        setOtpSent(true);
        setOtpHint('Nhập mã OTP đã gửi về SĐT 0900000002');
        return;
      }
      const ver = await apiPost<{ access_token?: string }>('/auth/otp/verify', {
        phone: '0900000002',
        code: req.dev_code,
      });
      if (ver.access_token) setAuthToken(ver.access_token);
      await loadIdentity();
      toast('Đã đăng nhập Chủ quán Demo (Nguyễn Văn Tài · 0900000002)', 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không thể đăng nhập nhanh', 'danger');
    } finally {
      setBusy(false);
    }
  };

  // Actions
  const handleTogglePause = async (placeId: string, currentlyOpen: boolean) => {
    setBusy(true);
    try {
      await apiPut(`/merchant/places/${encodeURIComponent(placeId)}`, { paused: currentlyOpen });
      toast(currentlyOpen ? 'Đã bật Tạm ngưng nhận khách trên bản đồ' : 'Đã mở lại quán trên ứng dụng', 'herb');
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (e) {
      toast((e as Error).message || 'Không thể đổi trạng thái quán', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!selectedPlaceId) return;
    const weekly: Record<string, Array<[string, string]>> = {};
    for (const row of schedule) {
      if (!row.open) {
        weekly[String(row.key)] = [];
        continue;
      }
      const pairs: Array<[string, string]> = [];
      const p1 = parseShiftStr(row.shift1);
      if (!p1) {
        toast(`Giờ Ca 1 của ${row.day} chưa đúng định dạng HH:MM – HH:MM`, 'danger');
        return;
      }
      pairs.push(p1);
      if (row.shift2.trim()) {
        const p2 = parseShiftStr(row.shift2);
        if (!p2) {
          toast(`Giờ Ca 2 của ${row.day} chưa đúng định dạng HH:MM – HH:MM`, 'danger');
          return;
        }
        pairs.push(p2);
      }
      weekly[String(row.key)] = pairs;
    }
    setBusy(true);
    try {
      const res = await apiPut<any>(`/merchant/places/${encodeURIComponent(selectedPlaceId)}`, {
        name: profName.trim(),
        address: profAddress.trim(),
        phone: profPhone.trim(),
        hours: { weekly },
        amenities: { has_ac: hasAc, has_kids_seat: hasKidsSeat, has_parking: hasParking },
        links: {
          grabfood: grabLink.trim(),
          shopeefood: shopeeLink.trim(),
          xanhsm: xanhsmLink.trim(),
          befood: befoodLink.trim(),
        },
      });
      const pendingNote = res.pending_fields?.length
        ? ` (${res.pending_fields.join(', ')} chờ M9 xác minh)`
        : '';
      toast(`Đã lưu hồ sơ & lịch 7 ngày thật trên DB!${pendingNote}`, 'herb');
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (e) {
      toast((e as Error).message || 'Lỗi lưu hồ sơ quán', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = async (file: File) => {
    if (!selectedPlaceId) return;
    if (!photoRightsConfirmed) {
      toast('Vui lòng tick xác nhận quán sở hữu bản quyền ảnh trước khi tải lên', 'danger');
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxDim: 1200,
        quality: 0.82,
        maxBytes: 450_000,
      });
      await apiPost(`/merchant/places/${encodeURIComponent(selectedPlaceId)}/photos`, {
        data_url: dataUrl,
        caption: file.name.replace(/\.[^.]+$/, '').slice(0, 80),
        rights_confirmed: true,
      });
      toast('Đã tải ảnh quán lên (chờ duyệt quyền sử dụng)', 'herb');
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (e) {
      toast((e as Error).message || 'Ảnh quá lớn hoặc sai định dạng (JPEG/PNG/WebP ≤ 500KB)', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimPlaceId || !claimContact.trim()) {
      toast('Vui lòng chọn quán và nhập họ tên người liên hệ', 'danger');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/merchant/claim', {
        place_id: claimPlaceId,
        note: claimNote.trim(),
        evidence: {
          contact_name: claimContact.trim(),
          role_at_place: claimRole,
          place_phone: claimPhone.trim() || undefined,
          license_no: claimLicense.trim() || undefined,
          links: claimLink.trim() ? [claimLink.trim()] : [],
        },
      });
      toast('Đã gửi yêu cầu nhận quán! Hồ sơ đã chuyển sang Admin CMS duyệt.', 'herb');
      setClaimNote('');
      const clm = await apiGet<{ items?: any[] }>('/merchant/claims').catch(() => ({ items: [] }));
      setClaims(clm.items || []);
    } catch (err) {
      toast((err as Error).message || 'Không thể gửi hồ sơ nhận quán', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdrawClaim = async (claimId: string) => {
    setBusy(true);
    try {
      await apiDelete(`/merchant/claims/${encodeURIComponent(claimId)}`);
      toast('Đã rút yêu cầu nhận quán', 'espresso');
      const clm = await apiGet<{ items?: any[] }>('/merchant/claims').catch(() => ({ items: [] }));
      setClaims(clm.items || []);
    } catch (err) {
      toast((err as Error).message || 'Không thể rút yêu cầu', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMenu = async () => {
    if (!selectedPlaceId) return;
    const parsedPrice = Number(newDishPrice);
    if (newDishPrice.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      toast('Nhập giá bán hợp lệ (≥ 0đ)', 'danger');
      return;
    }
    const price = Math.round(parsedPrice);
    if (addMode === 'new' && !newDishNoAllergens && newDishAllergens.length === 0) {
      toast('Lá Guard: chọn ít nhất 1 thành phần dị ứng hoặc tick xác nhận món không chứa dị ứng', 'danger');
      return;
    }
    setBusy(true);
    try {
      if (addMode === 'catalogue') {
        const picked = catalogueDishes.find((d) => d.id === catDishId);
        const res = await apiPost<any>('/merchant/menu', {
          place_id: selectedPlaceId,
          dish_id: catDishId,
          name: newDishName.trim() || picked?.name || 'Món quán',
          price_vnd: price,
          category: newDishCategory,
        });
        toast(res.note || 'Đã thêm món từ Thư viện chuẩn hóa!', 'herb');
      } else {
        if (!newDishName.trim()) {
          toast('Nhập tên món mới', 'danger');
          return;
        }
        const payload: Record<string, unknown> = {
          place_id: selectedPlaceId,
          name: newDishName.trim(),
          price_vnd: price,
          category: newDishCategory,
          ingredients: newDishIngredients.split(',').map((s) => s.trim()).filter(Boolean),
        };
        if (newDishNoAllergens) payload.no_allergens = true;
        else payload.allergen_tags = newDishAllergens;
        const res = await apiPost<any>('/merchant/menu', payload);
        toast(res.review || 'Đã gửi món mới sang hàng đợi duyệt an toàn M9!', 'herb');
      }
      setNewDishName('');
      setNewDishIngredients('');
      setNewDishAllergens([]);
      setNewDishNoAllergens(false);
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (err) {
      toast((err as Error).message || 'Không thể thêm món', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleRunOcr = async (imageName?: string) => {
    if (!selectedPlaceId) return;
    setBusy(true);
    try {
      await apiPost('/merchant/menu/ocr', {
        place_id: selectedPlaceId,
        raw_text: imageName ? '' : ocrText,
        image_name: imageName || undefined,
      });
      toast(imageName ? 'Đã chạy OCR ảnh Sandbox mẫu' : 'Đã phân tích bảng giá bằng AI Menu OCR', 'herb');
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (err) {
      toast((err as Error).message || 'Lỗi quét OCR', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishOcr = async (scanId: string) => {
    setBusy(true);
    try {
      const res = await apiPost<any>(`/merchant/menu/ocr/${encodeURIComponent(scanId)}/publish`, {});
      toast(`Đã xuất bản ${res.published || 0} món vào Thực đơn Quán (${res.pending_review || 0} chờ duyệt)`, 'herb');
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (err) {
      toast((err as Error).message || 'Không thể xuất bản lượt quét', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlaceId) return;
    setBusy(true);
    try {
      if (promoType === 'daily_special') {
        await apiPost('/merchant/daily-special', {
          place_id: selectedPlaceId,
          menu_item_id: promoMenuItemId,
          title: promoTitle.trim() || undefined,
          detail: promoDetail.trim() || 'Món đặc biệt hôm nay',
          start_time: promoStartTime || '10:30',
          end_time: promoEndTime || '21:00',
        });
        toast('Đã gắn nhãn Món đặc biệt hôm nay!', 'herb');
      } else {
        await apiPost('/merchant/promotions', {
          place_id: selectedPlaceId,
          type: 'promotion',
          menu_item_id: promoMenuItemId || undefined,
          title: promoTitle.trim(),
          detail: promoDetail.trim(),
          discount_pct: Number(promoDiscount) || 0,
          valid_from: promoFrom,
          valid_until: promoUntil,
        });
        toast('Đã tạo khuyến mãi có thời hạn!', 'herb');
      }
      setPromoTitle('');
      setPromoDetail('');
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (err) {
      toast((err as Error).message || 'Lỗi tạo khuyến mãi', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlaceId || !newStaffName.trim() || !newStaffPhone.trim()) {
      toast('Nhập đủ họ tên & số điện thoại nhân sự', 'danger');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<any>('/merchant/staff', {
        place_id: selectedPlaceId,
        name: newStaffName.trim(),
        phone: newStaffPhone.trim(),
        role: newStaffRole,
        title: newStaffTitle.trim() || undefined,
      });
      toast(res.invite?.note || 'Đã thêm nhân sự mới (SMS mời Sandbox)', 'herb');
      setNewStaffName('');
      setNewStaffPhone('');
      setNewStaffTitle('');
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (err) {
      toast((err as Error).message || 'Không thể mời nhân sự', 'danger');
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div className="p-8 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center text-[14px] text-[var(--tov-text-muted)]">
        Đang kiểm tra phiên đăng nhập Cổng Chủ quán...
      </div>
    );
  }

  // Gate when Guest (M6 rejects anonymous/guest sessions with 403)
  if (!isSignedIn) {
    return (
      <div className="max-w-[580px] mx-auto p-7 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
        <AuthPanel
          defaultTab="login"
          defaultAccountType="merchant"
          title="Đăng nhập / Đăng ký Cổng Chủ quán"
          subtitle="Sử dụng tài khoản thật (Email hoặc SĐT + Mật khẩu) để nhận quán, cập nhật thực đơn, duyệt đặt bàn và trả lời đánh giá khách hàng."
          onSuccess={() => { loadIdentity(); }}
        />

        {authConfig?.otp_sandbox && (
          <div className="pt-4 border-t border-[var(--tov-border-hairline)] space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">
              CHẾ ĐỘ SANDBOX OTP ĐANG BẬT (OTP_SANDBOX=true)
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleQuickDemoMerchant}
              className="w-full py-2.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            >
              ⚡ Đăng nhập nhanh Chủ quán Sandbox (0900000002 · 2 cơ sở)
            </button>
            <div className="flex gap-2">
              <input
                value={loginPhone}
                onChange={(e) => setLoginPhone(e.target.value)}
                placeholder="0900000002"
                className="flex-1 px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRequestOtp()}
                className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Lấy mã OTP
              </button>
            </div>
            {otpHint && (
              <div className="px-4 py-2 rounded-[12px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12.5px] font-medium">
                {otpHint}
              </div>
            )}
            {otpSent && (
              <div className="flex gap-2">
                <input
                  value={loginCode}
                  onChange={(e) => setLoginCode(e.target.value)}
                  placeholder="Nhập mã OTP 6 số..."
                  className="flex-1 px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] tracking-[0.2em] font-semibold"
                />
                <button
                  type="button"
                  disabled={busy || loginCode.trim().length < 6}
                  onClick={handleVerifyOtp}
                  className="px-5 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Xác thực
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  const activePlace = placeDetail || overview?.place || merchantMe?.places?.find((p: any) => p.id === selectedPlaceId);
  const effectiveView: MerchantView = !hasPlaceAccess ? 'claim' : view;
  const latestScan = ocrData?.latest || ocrData?.scans?.[0] || null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[256px_1fr] gap-6 items-start">
      {/* Left 9-View Merchant Sidebar */}
      <aside className="p-3 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar">
        <div className="hidden lg:block px-3 py-2 space-y-2 border-b border-[var(--tov-border-hairline)] mb-1">
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
              CỔNG CHỦ QUÁN · LIVE API
            </span>
            {overview?.is_demo && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px] font-semibold text-[var(--tov-text-muted)]">
                Có số demo
              </span>
            )}
          </div>
          {merchantMe?.places?.length > 0 && (
            <select
              value={selectedPlaceId}
              onChange={(e) => setSelectedPlaceId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold"
            >
              {merchantMe.places.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.role_label})
                </option>
              ))}
            </select>
          )}
        </div>
        {NAV.map((n) => {
          const disabled = !hasPlaceAccess && n.id !== 'claim';
          return (
            <button
              key={n.id}
              type="button"
              disabled={disabled}
              onClick={() => setView(n.id)}
              className={`px-3.5 py-2.5 rounded-[13px] text-[13px] text-left shrink-0 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                effectiveView === n.id
                  ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] font-semibold'
                  : 'text-[var(--tov-text-secondary)] hover:bg-[var(--tov-bg-canvas)]'
              }`}
            >
              {n.label}
            </button>
          );
        })}
      </aside>

      {/* Main Content */}
      <div className="space-y-5 min-w-0">
        {merchantMe?.places?.length > 1 && (
          <div className="lg:hidden p-3 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--tov-text-muted)] shrink-0">
              Cơ sở:
            </span>
            <select
              value={selectedPlaceId}
              onChange={(e) => setSelectedPlaceId(e.target.value)}
              className="flex-1 min-w-0 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold"
            >
              {merchantMe.places.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.role_label})
                </option>
              ))}
            </select>
          </div>
        )}
        {!hasPlaceAccess && (
          <div className="p-4 rounded-[18px] bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[13px] flex flex-wrap items-center justify-between gap-2">
            <span>Tài khoản hiện tại chưa được gán quán nào. Hãy gửi yêu cầu xác minh nhận quán bên dưới để Admin duyệt quyền quản lý quán thật của bạn.</span>
            {authConfig?.otp_sandbox && (
              <button
                type="button"
                disabled={busy}
                onClick={handleQuickDemoMerchant}
                className="px-3.5 py-1.5 rounded-full bg-[#92400E] text-white text-[12px] font-semibold cursor-pointer"
              >
                Dùng Chủ quán mẫu (0900000002)
              </button>
            )}
          </div>
        )}

        {/* M6-S02: OVERVIEW */}
        {effectiveView === 'overview' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${wsLive.connected ? 'bg-[var(--tov-herb)] animate-pulse' : 'bg-[var(--tov-text-muted)]'}`} />
                <span className="font-semibold text-[var(--tov-text-primary)]">
                  {wsLive.connected ? 'Trực tiếp · Đang nhận sự kiện quán' : 'Đang kết nối luồng thời gian thực...'}
                </span>
              </div>
              <div className="text-[var(--tov-herb)] font-semibold tabular-nums">
                {wsLive.updatedAt ? `Cập nhật ${new Date(wsLive.updatedAt).toLocaleTimeString('vi-VN')}` : 'Sẵn sàng'}
              </div>
            </div>

            {activePlace?.role === 'staff' ? (
              <div className="p-4 rounded-[20px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.09em] text-[var(--tov-herb)]">
                    CHẾ ĐỘ QUẦY NHÂN VIÊN · THAO TÁC NHANH
                  </div>
                  <div className="text-[13.5px] font-semibold text-[var(--tov-text-primary)] mt-0.5">
                    Cập nhật hết/còn món tức thì, nhận khách đặt bàn và quét gạch sổ Voucher QR ngay bên dưới.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setView('menu')}
                  className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  ⚡ Bật/Tắt hết món ({menu.length}) →
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {(overview?.cards || []).map((c: any) => (
                <div key={c.key} className="p-4 sm:p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-1.5">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.07em] leading-snug text-[var(--tov-text-muted)]">
                      {c.label}
                    </div>
                  </div>
                  <div>
                    <div className="font-editorial font-semibold text-[28px] sm:text-[30px] text-[var(--tov-text-primary)] tabular-nums leading-tight">
                      {Number(c.value || 0).toLocaleString('vi-VN')}
                    </div>
                    <div className="text-[11.5px] text-[var(--tov-herb)] mt-1">
                      {c.delta_pct != null ? `${c.delta_pct >= 0 ? '+' : ''}${c.delta_pct}% so với 7 ngày trước` : `Thật: ${c.real || 0}`}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            )}

            {activePlace && (
              <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                    <span>{activePlace.name}</span>
                    <span>·</span>
                    <span>{activePlace.is_verified ? 'ĐÃ XÁC MINH' : 'CHỜ XÁC MINH'}</span>
                    <span>·</span>
                    <span>{activePlace.role_label || 'Chủ quán'}</span>
                  </div>
                  <h2 className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5">
                    {activePlace.open_status?.label || (activePlace.is_open ? 'Đang mở cửa' : 'Đang tạm nghỉ')} · {activePlace.hours_text || 'Chưa cài giờ'}
                  </h2>
                  <p className="text-[13px] text-[var(--tov-text-secondary)] mt-1">
                    {activePlace.address} · Đang bán {activePlace.menu_available ?? menu.filter((m) => m.available).length}/{activePlace.menu_count ?? menu.length} món.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || activePlace.role === 'staff' || (activePlace.is_open === false && activePlace.paused_by_merchant === false)}
                  onClick={() => handleTogglePause(activePlace.id, activePlace.is_open !== false)}
                  className={`px-5 py-3 rounded-full text-[13px] font-semibold shrink-0 cursor-pointer disabled:opacity-50 ${
                    activePlace.is_open !== false
                      ? 'bg-[var(--tov-herb)] text-white'
                      : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                  }`}
                >
                  {activePlace.is_open === false && activePlace.paused_by_merchant === false
                    ? 'Đang tạm dừng bởi Kiểm duyệt M9'
                    : activePlace.is_open !== false
                      ? 'Đang mở · Nhấn để tạm nghỉ'
                      : 'Đang tạm nghỉ · Mở lại ngay'}
                </button>
              </div>
            )}

            {/* 7-day trend bar chart (directions + orders) */}
            {overview?.chart?.days?.length > 0 && (
              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">
                    XU HƯỚNG 7 NGÀY GẦN NHẤT (CHỈ ĐƯỜNG & ĐẶT MÓN)
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--tov-text-muted)]">
                    <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[var(--tov-brand-primary)] inline-block" /> Chỉ đường</span>
                    <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[var(--tov-herb)] inline-block" /> Đặt món</span>
                  </div>
                </div>
                {(() => {
                  const days: any[] = overview.chart.days;
                  const maxVal = Math.max(1, ...days.map((d) => (Number(d.directions) || 0) + (Number(d.orders) || 0)));
                  return (
                    <div className="grid grid-cols-7 gap-2 items-end h-[124px] pt-2">
                      {days.map((d) => {
                        const dir = Number(d.directions) || 0;
                        const ord = Number(d.orders) || 0;
                        const total = dir + ord;
                        const dirPct = Math.round((dir / maxVal) * 100);
                        const ordPct = Math.round((ord / maxVal) * 100);
                        return (
                          <div key={d.date || d.label} className="flex flex-col items-center gap-1 h-full justify-end">
                            <span className="text-[10.5px] font-semibold tabular-nums text-[var(--tov-text-muted)]">{total}</span>
                            <div className="w-full max-w-[34px] flex-1 flex flex-col justify-end gap-0.5">
                              {ord > 0 && (
                                <div
                                  title={`${d.label}: ${ord} đặt món`}
                                  className="w-full rounded-t-[5px] bg-[var(--tov-herb)] transition-all"
                                  style={{ height: `${Math.max(8, ordPct)}%` }}
                                />
                              )}
                              <div
                                title={`${d.label}: ${dir} chỉ đường`}
                                className={`w-full bg-[var(--tov-brand-primary)] transition-all ${ord > 0 ? 'rounded-b-[5px]' : 'rounded-[5px]'}`}
                                style={{ height: `${dir > 0 ? Math.max(8, dirPct) : (ord > 0 ? 0 : 4)}%`, opacity: total > 0 ? 1 : 0.25 }}
                              />
                            </div>
                            <span className="text-[10.5px] text-[var(--tov-text-secondary)] truncate max-w-full">{d.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Channel breakdown & top dishes */}
            {overview?.channels?.items && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">KÊNH CHUYỂN ĐỔI 7 NGÀY ({overview.channels.total})</div>
                    <span className="text-[11px] font-semibold text-[var(--tov-herb)]">CTR {overview.kpis?.ctr_pct ?? 0}%</span>
                  </div>
                  {overview.channels.items.map((ch: any) => (
                    <div key={ch.key} className="space-y-1">
                      <div className="flex justify-between text-[12.5px]">
                        <span className="font-medium">{ch.label}</span>
                        <span className="font-semibold tabular-nums">{ch.count} ({ch.pct}%)</span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                        <div className="h-full rounded-full bg-[var(--tov-brand-primary)]" style={{ width: `${ch.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">TOP MÓN HÚT KHÁCH NHẤT (7 NGÀY)</div>
                  {(overview.top_dishes || []).map((d: any) => (
                    <div key={d.id} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-2 text-[13px]">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{d.name}</div>
                        <div className="text-[12px] text-[var(--tov-text-muted)]">
                          {d.impressions} hiển thị · {d.directions} chỉ đường · {d.orders} đặt món
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-bold shrink-0">
                        CVR {d.cvr_pct ?? 0}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Bookings + GPS Reviews */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                      LƯỢT ĐẶT BÀN ({bookings.length} · SMS SANDBOX)
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${bookingMeta.bookable ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                      {bookingMeta.bookable ? '● Đang nhận bàn' : '○ Chưa bật đặt bàn'}
                    </span>
                  </div>
                  {activePlace?.role !== 'staff' && (
                    <button
                      type="button"
                      onClick={() => setBookingCfgOpen((v) => !v)}
                      className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[11px] font-semibold cursor-pointer"
                    >
                      {bookingCfgOpen ? 'Đóng cấu hình' : '⚙ Cấu hình sức chứa'}
                    </button>
                  )}
                </div>

                {bookingCfgOpen && activePlace?.role !== 'staff' && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setBusy(true);
                      try {
                        await apiPut('/merchant/booking-config', {
                          place_id: selectedPlaceId,
                          enabled: bookingCfgForm.enabled,
                          tables_per_slot: Number(bookingCfgForm.tables_per_slot) || 5,
                          max_party: Number(bookingCfgForm.max_party) || 10,
                          lead_minutes: Number(bookingCfgForm.lead_minutes) || 30,
                        });
                        toast(bookingCfgForm.enabled ? 'Đã lưu cấu hình sức chứa đặt bàn!' : 'Đã tắt nhận đặt bàn cho quán này', 'herb');
                        setBookingCfgOpen(false);
                        await loadPlaceData(selectedPlaceId, analyticsDays);
                      } catch (err) {
                        toast((err as Error).message || 'Không lưu được cấu hình đặt bàn', 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 space-y-2.5 text-[12px]"
                  >
                    <label className="flex items-center gap-2 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bookingCfgForm.enabled}
                        onChange={(e) => setBookingCfgForm((p) => ({ ...p, enabled: e.target.checked }))}
                      />
                      <span>Bật tính năng Đặt bàn trực tiếp cho quán này</span>
                    </label>
                    {bookingCfgForm.enabled && (
                      <div className="grid grid-cols-3 gap-2">
                        <label className="block space-y-0.5">
                          <span className="text-[10.5px] text-[var(--tov-text-muted)]">Bàn / khung giờ</span>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={bookingCfgForm.tables_per_slot}
                            onChange={(e) => setBookingCfgForm((p) => ({ ...p, tables_per_slot: e.target.value }))}
                            className="w-full px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <span className="text-[10.5px] text-[var(--tov-text-muted)]">Khách tối đa</span>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={bookingCfgForm.max_party}
                            onChange={(e) => setBookingCfgForm((p) => ({ ...p, max_party: e.target.value }))}
                            className="w-full px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <span className="text-[10.5px] text-[var(--tov-text-muted)]">Đặt trước (phút)</span>
                          <input
                            type="number"
                            min={0}
                            max={240}
                            value={bookingCfgForm.lead_minutes}
                            onChange={(e) => setBookingCfgForm((p) => ({ ...p, lead_minutes: e.target.value }))}
                            className="w-full px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                          />
                        </label>
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Lưu cấu hình đặt bàn
                    </button>
                  </form>
                )}

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px] font-semibold pb-0.5">
                  {(
                    [
                      ['pending', `Chờ duyệt (${bookings.filter((b: any) => b.is_upcoming && b.place_status === 'pending').length})`],
                      ['confirmed', `Đã xác nhận (${bookings.filter((b: any) => b.status === 'confirmed_instant' && b.place_status === 'confirmed').length})`],
                      ['checked_in', `Đã đến (${bookings.filter((b: any) => b.status === 'checked_in').length})`],
                      ['all', `Tất cả (${bookings.length})`],
                    ] as const
                  ).map(([fid, flbl]) => (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => setBookingFilter(fid)}
                      className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full cursor-pointer ${bookingFilter === fid ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}
                    >
                      {flbl}
                    </button>
                  ))}
                </div>
                {(() => {
                  const list =
                    bookingFilter === 'pending'
                      ? bookings.filter((b: any) => b.is_upcoming && b.place_status === 'pending')
                      : bookingFilter === 'confirmed'
                        ? bookings.filter((b: any) => b.status === 'confirmed_instant' && b.place_status === 'confirmed')
                        : bookingFilter === 'checked_in'
                          ? bookings.filter((b: any) => b.status === 'checked_in')
                          : bookings;
                  if (list.length === 0) {
                    return (
                      <p className="text-[13px] text-[var(--tov-text-muted)]">
                        {!bookingMeta.bookable
                          ? 'Quán chưa bật tính năng đặt bàn. Bấm "⚙ Cấu hình sức chứa" ở góc trên để mở nhận bàn ngay.'
                          : bookingFilter === 'pending'
                            ? 'Không có lượt đặt bàn nào đang chờ xác nhận.'
                            : 'Chưa có lượt đặt bàn nào trong mục này.'}
                      </p>
                    );
                  }
                  const shown = showAllBookings ? list : list.slice(0, 8);
                  return (
                    <>
                      {shown.map((b: any) => (
                    <div key={b.id} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-[13.5px] min-w-0">
                          {b.customer?.name || b.code}
                          {b.customer?.phone_masked ? <span className="text-[11.5px] font-normal text-[var(--tov-text-muted)]"> ({b.customer.phone_masked})</span> : null}
                          <span> · {b.party_size} khách · {b.date} {b.time}</span>
                        </div>
                        <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          b.status === 'checked_in' || b.status === 'completed'
                            ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                            : b.status === 'no_show' || b.status === 'rejected_by_place' || b.status === 'cancelled'
                              ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                              : 'bg-[var(--tov-bg-elevated)]'
                        }`}>
                          {b.status_label}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">
                        Mã <strong className="font-mono">{b.code}</strong> · {b.has_baby_chair ? 'Có ghế bé · ' : ''}{b.ac_room ? 'Phòng máy lạnh · ' : ''}{b.note || 'Không có ghi chú thêm'}
                      </div>
                      {b.is_upcoming && b.place_status === 'pending' && (
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await apiPost(`/merchant/bookings/${encodeURIComponent(b.id)}/confirm`, {});
                                  toast('Đã xác nhận giữ bàn (SMS Sandbox)', 'herb');
                                  await loadPlaceData(selectedPlaceId, analyticsDays);
                                } catch (e) {
                                  toast((e as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer"
                            >
                              ✓ Xác nhận giữ bàn
                            </button>
                            <div className="flex flex-1 gap-2 min-w-0">
                              <input
                                value={rejectDrafts[b.id] || ''}
                                onChange={(e) => setRejectDrafts((p) => ({ ...p, [b.id]: e.target.value }))}
                                placeholder="Lý do từ chối..."
                                className="flex-1 min-w-0 px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await apiPost(`/merchant/bookings/${encodeURIComponent(b.id)}/reject`, {
                                      reason: (rejectDrafts[b.id] || 'Hết bàn khung giờ này').trim(),
                                    });
                                    toast('Đã từ chối đặt bàn & nhả khung giờ', 'espresso');
                                    await loadPlaceData(selectedPlaceId, analyticsDays);
                                  } catch (e) {
                                    toast((e as Error).message, 'danger');
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="px-3 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold shrink-0 cursor-pointer"
                              >
                                Từ chối
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                      {/* Live Counter Operations: Check-in / Complete / No-show */}
                      {b.status === 'confirmed_instant' && b.place_status === 'confirmed' && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/merchant/bookings/${encodeURIComponent(b.id)}/check_in`, {});
                                toast(`Đã check-in khách ${b.customer?.name || b.code}!`, 'herb');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (e) {
                                toast((e as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                          >
                            🪑 Khách đã đến (Check-in)
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/merchant/bookings/${encodeURIComponent(b.id)}/no_show`, { reason: 'Khách không đến đúng giờ hẹn' });
                                toast('Đã đánh dấu Không đến & nhả bàn trống', 'espresso');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (e) {
                                toast((e as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                          >
                            ⚠ Không đến (Nhả bàn)
                          </button>
                        </div>
                      )}
                      {b.status === 'checked_in' && (
                        <div className="pt-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/merchant/bookings/${encodeURIComponent(b.id)}/complete`, {});
                                toast('Đã hoàn tất phục vụ bàn này!', 'herb');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (e) {
                                toast((e as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3.5 py-1 rounded-full bg-[var(--tov-espresso)] text-white text-[11.5px] font-semibold cursor-pointer"
                          >
                            ✔ Hoàn tất bữa ăn
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                      {list.length > 8 && (
                        <button
                          type="button"
                          onClick={() => setShowAllBookings((v) => !v)}
                          className="w-full py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                        >
                          {showAllBookings ? 'Thu gọn' : `Xem tất cả ${list.length} lượt đặt bàn`}
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>

              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                      ĐÁNH GIÁ CHECK-IN GPS ({reviews.length})
                    </div>
                    {reviewMeta.avg_rating != null && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px] font-bold">
                        ★ {reviewMeta.avg_rating.toFixed(1)}
                      </span>
                    )}
                    {reviewMeta.unanswered > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold">
                        {reviewMeta.unanswered} chưa trả lời
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1 text-[11px] font-semibold">
                    {(
                      [
                        ['all', 'Tất cả'],
                        ['unanswered', 'Chưa trả lời'],
                        ['low', '≤ 3 ★'],
                      ] as const
                    ).map(([rf, rl]) => (
                      <button
                        key={rf}
                        type="button"
                        onClick={() => setReviewFilter(rf)}
                        className={`px-2.5 py-0.5 rounded-full cursor-pointer ${reviewFilter === rf ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}
                      >
                        {rl}
                      </button>
                    ))}
                  </div>
                </div>
                {(() => {
                  const rvList = reviews.filter((rv: any) => {
                    if (reviewFilter === 'unanswered') return !rv.reply;
                    if (reviewFilter === 'low') return Number(rv.rating) <= 3;
                    return true;
                  });
                  if (rvList.length === 0) {
                    return (
                      <p className="text-[13px] text-[var(--tov-text-muted)]">
                        {reviews.length === 0 ? 'Chưa có đánh giá GPS nào cho quán này.' : 'Không có đánh giá nào khớp bộ lọc.'}
                      </p>
                    );
                  }
                  return (
                  <>
                  {(showAllReviews ? rvList : rvList.slice(0, 8)).map((rv: any) => (
                    <div key={rv.id} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-semibold text-[var(--tov-herb)]">
                          {rv.author_name} · {rv.rating} ★ {rv.verified ? '· GPS' : ''}
                        </span>
                        {rv.reply && reviewMeta.can_reply && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiDelete(`/merchant/reviews/${encodeURIComponent(rv.id)}/reply`);
                                toast('Đã xóa phản hồi', 'espresso');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (e) {
                                toast((e as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="text-[11px] text-[var(--tov-danger)] cursor-pointer"
                          >
                            Xóa phản hồi
                          </button>
                        )}
                      </div>
                      <div className="text-[13px]">{rv.text}</div>
                      {rv.reply?.text && (
                        <div className="px-3 py-2 rounded-[10px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px]">
                          <strong>Quán đã phản hồi:</strong> {rv.reply.text}
                        </div>
                      )}
                      {reviewMeta.can_reply && (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap gap-1">
                            {[
                              'Cảm ơn bạn đã ghé quán và ủng hộ! Hẹn sớm gặp lại bạn nhé.',
                              'Quán rất xin lỗi vì trải nghiệm chưa trọn vẹn, bếp đã ghi nhận để cải thiện ngay!',
                            ].map((tpl) => (
                              <button
                                key={tpl}
                                type="button"
                                onClick={() => setReplyDrafts((p) => ({ ...p, [rv.id]: tpl }))}
                                className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                              >
                                Mẫu: {tpl.slice(0, 26)}…
                              </button>
                            ))}
                          </div>
                          <div className="flex gap-2">
                            <input
                              value={replyDrafts[rv.id] ?? rv.reply?.text ?? ''}
                              onChange={(e) => setReplyDrafts((p) => ({ ...p, [rv.id]: e.target.value }))}
                              placeholder="Nhập lời cảm ơn hoặc phản hồi tới khách..."
                              className="flex-1 px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                const text = (replyDrafts[rv.id] ?? rv.reply?.text ?? '').trim();
                                if (text.length < 3) {
                                  toast('Phản hồi cần ít nhất 3 ký tự', 'danger');
                                  return;
                                }
                                setBusy(true);
                                try {
                                  await apiPost(`/merchant/reviews/${encodeURIComponent(rv.id)}/reply`, { text });
                                  toast('Đã gửi phản hồi thật lên trang quán!', 'herb');
                                  await loadPlaceData(selectedPlaceId, analyticsDays);
                                } catch (e) {
                                  toast((e as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold shrink-0 cursor-pointer"
                            >
                              Gửi
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  {rvList.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllReviews((v) => !v)}
                      className="w-full py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                    >
                      {showAllReviews ? 'Thu gọn' : `Xem tất cả ${rvList.length} đánh giá`}
                    </button>
                  )}
                  </>
                  );
                })()}
              </div>
            </div>

            {/* M13 O2O Counter Voucher QR Verifier + POS Counter Redeem + Place O2O Voucher Manager */}
            <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                    🎟 QUẦY THU NGÂN · QUÉT & GẠCH SỔ VOUCHER QR (M13 O2O)
                  </div>
                  <h3 className="font-editorial font-semibold text-[20px] mt-0.5">
                    Xác thực chữ ký HMAC & quản lý Voucher riêng của quán
                  </h3>
                </div>
                {canManageVouchers && (
                  <button
                    type="button"
                    onClick={() => setVcFormOpen((v) => !v)}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    {vcFormOpen ? 'Đóng form' : '+ Tạo Voucher O2O cho quán'}
                  </button>
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!qrInput.trim()) return;
                  setQrBusy(true);
                  setQrResult(null);
                  try {
                    const res = await apiPost<any>('/vouchers/verify', {
                      qr_payload: qrInput.trim(),
                      place_id: selectedPlaceId,
                    });
                    setQrResult(res);
                  } catch (err) {
                    setQrResult({ valid: false, error: (err as Error).message || 'Mã QR không hợp lệ' });
                  } finally {
                    setQrBusy(false);
                  }
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="Dán chuỗi QR từ Ví khách (vd: TOV1:VC:VW-XXXX:CODE:HMAC)..."
                  className="flex-1 min-w-[220px] px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] font-mono"
                />
                <button
                  type="submit"
                  disabled={qrBusy || !qrInput.trim()}
                  className="px-5 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {qrBusy ? 'Đang kiểm tra...' : 'Kiểm tra QR'}
                </button>
              </form>

              {qrResult && (
                <div
                  className={`p-3.5 rounded-[14px] text-[13px] border space-y-2.5 ${
                    qrResult.valid || qrResult.redeemed
                      ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)]/35 text-[var(--tov-herb)]'
                      : 'bg-[var(--tov-danger-soft)] border-[var(--tov-danger)]/35 text-[var(--tov-danger)]'
                  }`}
                >
                  {qrResult.redeemed ? (
                    <div className="space-y-0.5">
                      <div className="font-bold">✓ ĐÃ GẠCH SỔ VOUCHER THÀNH CÔNG TẠI QUẦY!</div>
                      <div>
                        Mã <strong className="font-mono">{qrResult.code}</strong> · Giảm <strong>{formatVnd(qrResult.discount_vnd || 0)}</strong> · Khách thanh toán thực tế: <strong>{formatVnd(qrResult.payable_vnd || 0)}</strong>
                      </div>
                    </div>
                  ) : qrResult.valid ? (
                    <>
                      <div className="space-y-0.5">
                        <div className="font-bold">✓ Voucher HỢP LỆ tại quán này — Chữ ký HMAC chính xác</div>
                        <div>
                          Mã: <strong className="font-mono">{qrResult.code}</strong> · {qrResult.title}
                          {qrResult.min_bill_vnd ? ` · Hóa đơn tối thiểu ${formatVnd(qrResult.min_bill_vnd)}` : ''}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="number"
                          min={1000}
                          step={1000}
                          value={qrBillVnd}
                          onChange={(e) => setQrBillVnd(e.target.value)}
                          placeholder="Tổng bill (VNĐ)"
                          className="w-[150px] px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                        />
                        <button
                          type="button"
                          disabled={qrBusy}
                          onClick={async () => {
                            setQrBusy(true);
                            try {
                              const done = await apiPost<any>('/vouchers/counter-redeem', {
                                qr_payload: qrInput.trim(),
                                place_id: selectedPlaceId,
                                bill_vnd: Number(qrBillVnd) || 0,
                              });
                              setQrResult({ ...done, valid: true, redeemed: true });
                              toast(`Đã áp dụng voucher ${done.code} (-${formatVnd(done.discount_vnd)})!`, 'herb');
                              await loadPlaceData(selectedPlaceId, analyticsDays);
                            } catch (err) {
                              toast((err as Error).message || 'Không gạch sổ được voucher', 'danger');
                            } finally {
                              setQrBusy(false);
                            }
                          }}
                          className="px-4 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          ✓ Xác nhận áp dụng & gạch sổ
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="font-semibold">
                      ✕ Không hợp lệ: {qrResult.error || qrResult.reason || (qrResult.status === 'used' ? 'Voucher đã được sử dụng' : qrResult.status === 'expired' ? 'Voucher đã hết hạn' : 'Chưa xác thực được')}
                    </div>
                  )}
                </div>
              )}

              {/* Create Merchant-owned O2O Voucher Form */}
              {vcFormOpen && canManageVouchers && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await apiPost('/merchant/vouchers', {
                        place_id: selectedPlaceId,
                        code: vcCode.trim().toUpperCase(),
                        title: vcTitle.trim(),
                        discount_type: vcType,
                        ...(vcType === 'amount' ? { discount_vnd: Number(vcValue) || 20000 } : { percent: Number(vcValue) || 10, max_discount_vnd: 40000 }),
                        min_bill_vnd: Number(vcMinBill) || 80000,
                        days_valid: Number(vcDays) || 30,
                      });
                      setVcCode('');
                      setVcTitle('');
                      setVcFormOpen(false);
                      toast('Đã phát hành Voucher O2O thật — khách có thể lưu vào Ví QR ngay!', 'herb');
                      await loadPlaceData(selectedPlaceId, analyticsDays);
                    } catch (err) {
                      toast((err as Error).message || 'Không tạo được voucher', 'danger');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12.5px]"
                >
                  <input required value={vcCode} onChange={(e) => setVcCode(e.target.value)} placeholder="Mã (vd: QUANMOI20)" className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] uppercase font-mono" />
                  <input required value={vcTitle} onChange={(e) => setVcTitle(e.target.value)} placeholder="Tiêu đề ưu đãi (vd: Giảm 20k hóa đơn 100k)" className="sm:col-span-2 px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                  <select value={vcType} onChange={(e) => setVcType(e.target.value as 'amount' | 'percent')} className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                    <option value="amount">Giảm tiền cố định (VNĐ)</option>
                    <option value="percent">Giảm phần trăm (%)</option>
                  </select>
                  <input type="number" min={1} value={vcValue} onChange={(e) => setVcValue(e.target.value)} placeholder={vcType === 'amount' ? 'Số tiền giảm' : '% giảm'} className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                  <input type="number" min={0} value={vcMinBill} onChange={(e) => setVcMinBill(e.target.value)} placeholder="Hóa đơn tối thiểu (VNĐ)" className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                  <div className="sm:col-span-3 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-[12px] text-[var(--tov-text-muted)]">
                      <span>Hiệu lực (ngày):</span>
                      <input type="number" min={1} max={365} value={vcDays} onChange={(e) => setVcDays(e.target.value)} className="w-20 px-2.5 py-1 rounded-[8px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                    </label>
                    <button type="submit" disabled={busy} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer">
                      Phát hành Voucher O2O
                    </button>
                  </div>
                </form>
              )}

              {/* Active Place O2O Vouchers List */}
              {placeVouchers.length > 0 && (
                <div className="pt-2 border-t border-[var(--tov-border-hairline)] space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                    Voucher O2O đang gắn với quán ({placeVouchers.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {placeVouchers.map((v: any) => (
                      <div key={v.id} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-2 text-[12px]">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-[var(--tov-brand-primary)]">{v.code}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${v.active !== false ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                              {v.active !== false ? 'Đang mở' : 'Tạm dừng'}
                            </span>
                          </div>
                          <div className="font-semibold truncate mt-0.5">{v.title}</div>
                          <div className="text-[11px] text-[var(--tov-text-muted)]">
                            Đã lưu: <strong>{v.saved_count || 0}</strong> · Đã dùng tại quầy: <strong>{v.redeemed_count || 0}</strong>
                          </div>
                        </div>
                        {canManageVouchers && (v.place_ids || []).length === 1 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPatch(`/merchant/vouchers/${encodeURIComponent(v.id)}`, { active: v.active === false });
                                toast(v.active === false ? 'Đã mở lại voucher' : 'Đã tạm dừng voucher', 'herb');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold cursor-pointer shrink-0"
                          >
                            {v.active === false ? 'Mở lại' : 'Tạm dừng'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* M6-S01: CLAIM */}
        {effectiveView === 'claim' && (
          <div className="space-y-5">
            <form onSubmit={handleSubmitClaim} className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                XÁC MINH CHỦ SỞ HỮU QUÁN ĂN (MỞ CHO TÀI KHOẢN THƯỜNG · BẮT BUỘC BẰNG CHỨNG)
              </div>
              <h2 className="font-editorial font-semibold text-[24px]">Gửi hồ sơ xác minh quyền chủ quán</h2>
              <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                Cung cấp ít nhất 1 bằng chứng hợp lệ (SĐT quán, số GPKD/ATTP hoặc link ảnh mặt tiền) để đội ngũ kiểm duyệt xác minh quyền quản trị.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11.5px] font-semibold text-[var(--tov-text-muted)] mb-1">Tìm quán chưa nhận</label>
                  <input
                    value={claimSearch}
                    onChange={(e) => setClaimSearch(e.target.value)}
                    placeholder="Gõ tên quán hoặc địa chỉ tại Biên Hòa..."
                    className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[var(--tov-text-muted)] mb-1">Chọn quán trong danh mục ({claimable.length})</label>
                  <select
                    value={claimPlaceId}
                    onChange={(e) => setClaimPlaceId(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                  >
                    {claimable.length === 0 && (
                      <option value="">
                        {claimSearch.trim() ? 'Không tìm thấy quán khớp từ khóa tìm kiếm' : 'Chưa có quán khả dụng để nhận'}
                      </option>
                    )}
                    {claimable.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.address} {p.my_claim_status ? `[${p.my_claim_status}]` : p.has_owner ? '(Đã có chủ)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  value={claimContact}
                  onChange={(e) => setClaimContact(e.target.value)}
                  placeholder="Họ tên người liên hệ *"
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <select
                  value={claimRole}
                  onChange={(e) => setClaimRole(e.target.value as 'owner' | 'manager' | 'family')}
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                >
                  <option value="owner">Chủ quán</option>
                  <option value="manager">Quản lý quán</option>
                  <option value="family">Người nhà chủ quán</option>
                </select>
                <input
                  value={claimPhone}
                  onChange={(e) => setClaimPhone(e.target.value)}
                  placeholder="SĐT của quán (bằng chứng 1)"
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={claimLicense}
                  onChange={(e) => setClaimLicense(e.target.value)}
                  placeholder="Số GPKD / ATTP (bằng chứng 2)"
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <input
                  value={claimLink}
                  onChange={(e) => setClaimLink(e.target.value)}
                  placeholder="Link https ảnh mặt tiền / giấy tờ (bằng chứng 3)"
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
              </div>
              <input
                value={claimNote}
                onChange={(e) => setClaimNote(e.target.value)}
                placeholder="Ghi chú thêm cho đội vận hành xác minh..."
                className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <button
                type="submit"
                disabled={busy || !claimPlaceId}
                className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-40"
              >
                Gửi hồ sơ nhận quán lên Admin CMS
              </button>
            </form>

            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-editorial font-semibold text-[20px]">Yêu cầu nhận quán của bạn ({claims.length})</h3>
              {claims.length === 0 ? (
                <p className="text-[13px] text-[var(--tov-text-muted)]">Bạn chưa gửi yêu cầu nhận quán nào.</p>
              ) : (
                claims.map((c) => (
                  <div key={c.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-3 text-[13px]">
                    <div>
                      <div className="font-semibold">{c.place_name} <span className="text-[11px] text-[var(--tov-text-muted)]">({c.place_id})</span></div>
                      <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">{c.status_label} · {c.verification}</div>
                    </div>
                    {c.status === 'pending_review' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleWithdrawClaim(c.id)}
                        className="px-3.5 py-1.5 rounded-full border border-[var(--tov-danger)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                      >
                        Rút yêu cầu
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* M6-S03: PROFILE & 7-DAY HOURS + PHOTOS */}
        {effectiveView === 'profile' && (
          <div className="space-y-5">
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
              <div>
                <h2 className="font-editorial font-semibold text-[24px]">Hồ sơ Quán & Lịch mở cửa 7 ngày</h2>
                <p className="text-[13px] text-[var(--tov-text-muted)] mt-0.5">
                  Lịch mở cửa quán đã xác minh có hiệu lực ngay lập tức. Thay đổi tên/địa chỉ được gửi hàng đợi M9 xác minh.
                </p>
              </div>
              {placeDetail?.pending_change && (
                <div className="p-3.5 rounded-[14px] bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[12.5px]">
                  <strong>Đang chờ M9 xác minh thay đổi:</strong> {placeDetail.pending_change.note}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Tên quán</span>
                  <input value={profName} onChange={(e) => setProfName(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Địa chỉ</span>
                  <input value={profAddress} onChange={(e) => setProfAddress(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Số điện thoại liên hệ của quán</span>
                  <input value={profPhone} onChange={(e) => setProfPhone(e.target.value)} placeholder="vd: 0251 382 1234 hoặc 0909..." className="mt-1 w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Link GrabFood (https://food.grab.com/...)</span>
                  <input value={grabLink} onChange={(e) => setGrabLink(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Link ShopeeFood (https://shopeefood.vn/...)</span>
                  <input value={shopeeLink} onChange={(e) => setShopeeLink(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Link Xanh SM Ngon (https://xanhsm.com/...)</span>
                  <input value={xanhsmLink} onChange={(e) => setXanhsmLink(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Link BeFood (https://be.com.vn/...)</span>
                  <input value={befoodLink} onChange={(e) => setBefoodLink(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                </label>
              </div>

              <div className="flex flex-wrap gap-4 text-[13px]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={hasAc} onChange={(e) => setHasAc(e.target.checked)} />
                  <span>Có máy lạnh</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={hasKidsSeat} onChange={(e) => setHasKidsSeat(e.target.checked)} />
                  <span>Có ghế trẻ em</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={hasParking} onChange={(e) => setHasParking(e.target.checked)} />
                  <span>Có chỗ đậu xe</span>
                </label>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--tov-border-hairline)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                    Lịch hoạt động 7 ngày (Ca 1 & Ca 2 tùy chọn, định dạng HH:MM – HH:MM)
                  </div>
                  {activePlace?.role !== 'staff' && (
                    <button
                      type="button"
                      onClick={() => {
                        const first = schedule[0];
                        if (!first) return;
                        setSchedule((prev) => prev.map((x) => ({ ...x, open: first.open, shift1: first.shift1, shift2: first.shift2 })));
                        toast('Đã áp dụng giờ mở cửa Thứ 2 cho cả 7 ngày!', 'herb');
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] cursor-pointer"
                    >
                      Áp dụng Thứ 2 → Cả tuần
                    </button>
                  )}
                </div>
                {schedule.map((row, idx) => (
                  <div key={row.key} className="p-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] grid grid-cols-1 sm:grid-cols-[100px_1fr_1fr_92px] gap-2 items-center">
                    <span className="font-semibold text-[13px] px-1">{row.day}</span>
                    <div className="space-y-0.5">
                      <span className="sm:hidden text-[10.5px] font-semibold text-[var(--tov-text-muted)]">Ca 1</span>
                      <input
                        disabled={!row.open || activePlace?.role === 'staff'}
                        value={row.shift1}
                        onChange={(e) => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, shift1: e.target.value } : x)))}
                        placeholder="06:30 – 13:30"
                        className="w-full px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] disabled:opacity-45"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <span className="sm:hidden text-[10.5px] font-semibold text-[var(--tov-text-muted)]">Ca 2 (tùy chọn)</span>
                      <input
                        disabled={!row.open || activePlace?.role === 'staff'}
                        value={row.shift2}
                        onChange={(e) => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, shift2: e.target.value } : x)))}
                        placeholder="Ca 2 (để trống nếu bán xuyên)"
                        className="w-full px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] disabled:opacity-45"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={activePlace?.role === 'staff'}
                      onClick={() => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, open: !x.open } : x)))}
                      className={`py-1.5 rounded-full text-[11.5px] font-semibold cursor-pointer disabled:opacity-45 ${
                        row.open ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                      }`}
                    >
                      {row.open ? 'Mở cửa' : 'Nghỉ ngày'}
                    </button>
                  </div>
                ))}
              </div>

              {activePlace?.role === 'staff' ? (
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                  Tài khoản Nhân viên chỉ có quyền xem hồ sơ quán và cập nhật trạng thái hết món.
                </p>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveProfile}
                  className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Lưu hồ sơ & lịch 7 ngày lên máy chủ
                </button>
              )}
            </div>

            {/* Place Photos */}
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial font-semibold text-[20px]">Thư viện ảnh quán ({photos.length}/6)</h3>
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Ảnh tự động tối ưu kích thước trước khi tải lên và chờ duyệt quyền sử dụng trước khi hiển thị công khai.</p>
                </div>
                {activePlace?.role !== 'staff' && (
                  <label className={`px-4 py-2 rounded-full text-white text-[12.5px] font-semibold ${photoRightsConfirmed && !busy ? 'bg-[var(--tov-espresso)] cursor-pointer' : 'bg-[var(--tov-text-muted)] opacity-50 cursor-not-allowed'}`}>
                    + Tải ảnh quán
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={!photoRightsConfirmed || busy}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handlePhotoUpload(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
              {activePlace?.role !== 'staff' && (
                <label className="flex items-start gap-2 text-[12px] text-[var(--tov-text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={photoRightsConfirmed}
                    onChange={(e) => setPhotoRightsConfirmed(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>Tôi xác nhận quán tự chụp hoặc có đầy đủ quyền sử dụng hình ảnh này trên Taste of Vietnam.</span>
                </label>
              )}
              {photos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {photos.map((ph) => (
                    <div key={ph.id} className="rounded-[14px] overflow-hidden border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-canvas)]">
                      <img src={ph.data_url} alt={ph.caption || 'Ảnh quán'} className="w-full h-28 object-cover" />
                      <div className="p-2 space-y-1 text-[11px]">
                        <div className="flex items-center justify-between gap-1">
                          <span className={`truncate font-semibold ${ph.status === 'rejected' ? 'text-[var(--tov-danger)]' : ph.status === 'approved' ? 'text-[var(--tov-herb)]' : ''}`}>
                            {ph.status_label}
                          </span>
                          {activePlace?.role !== 'staff' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await apiDelete(`/merchant/photos/${encodeURIComponent(ph.id)}`);
                                  toast('Đã xóa ảnh khỏi thư viện quán', 'espresso');
                                  await loadPlaceData(selectedPlaceId, analyticsDays);
                                } catch (e) {
                                  toast((e as Error).message || 'Không xóa được ảnh', 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="text-[var(--tov-danger)] font-semibold cursor-pointer disabled:opacity-40"
                            >
                              Xóa
                            </button>
                          )}
                        </div>
                        {ph.reject_reason && (
                          <div className="text-[10.5px] text-[var(--tov-danger)] line-clamp-2">Lý do: {ph.reject_reason}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* M6-S04: BRANCHES */}
        {effectiveView === 'branches' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Hệ thống Chi nhánh đang quản lý ({branches.length})</h2>
              <button
                type="button"
                onClick={() => setView('claim')}
                className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                + Nhận thêm chi nhánh
              </button>
            </div>
            <div className="space-y-2.5">
              {branches.map((b) => (
                <div key={b.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[14.5px] flex flex-wrap items-center gap-2">
                      <span>{b.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px]">{b.role_label}</span>
                      {b.id === selectedPlaceId && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px]">Đang chọn</span>}
                    </div>
                    <div className="text-[12.5px] text-[var(--tov-text-muted)]">
                      {b.address} · {b.hours_text || 'Chưa cài giờ'} · {b.menu_available}/{b.menu_count} món đang bán
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {b.id !== selectedPlaceId && (
                      <button
                        type="button"
                        onClick={() => { setSelectedPlaceId(b.id); toast(`Đã chuyển sang quản lý ${b.name}`, 'herb'); }}
                        className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
                      >
                        Quản lý
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy || b.role === 'staff' || (b.is_open === false && b.paused_by_merchant === false)}
                      onClick={() => handleTogglePause(b.id, b.is_open !== false)}
                      className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer disabled:opacity-45 ${
                        b.is_open !== false ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                      }`}
                    >
                      {b.is_open === false && b.paused_by_merchant === false ? 'Tạm khóa M9' : b.is_open !== false ? 'Đang mở' : 'Tạm đóng'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* M6-S05: MENU */}
        {effectiveView === 'menu' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Thực đơn Chuẩn hóa ({menu.length} món)</h2>
              <div className="inline-flex p-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]">
                <button
                  type="button"
                  onClick={() => setAddMode('catalogue')}
                  className={`px-3 py-1 rounded-full font-semibold cursor-pointer ${addMode === 'catalogue' ? 'bg-[var(--tov-espresso)] text-white' : 'text-[var(--tov-text-secondary)]'}`}
                >
                  Chọn từ Thư viện món
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('new')}
                  className={`px-3 py-1 rounded-full font-semibold cursor-pointer ${addMode === 'new' ? 'bg-[var(--tov-espresso)] text-white' : 'text-[var(--tov-text-secondary)]'}`}
                >
                  Khai báo món riêng mới
                </button>
              </div>
            </div>

            {activePlace?.role !== 'staff' && (
              <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-3">
                {addMode === 'catalogue' ? (
                  <div className="space-y-2.5">
                    <input
                      value={catDishSearch}
                      onChange={(e) => setCatDishSearch(e.target.value)}
                      placeholder="Tìm món trong thư viện chuẩn hóa (vd: phở, cơm tấm, bún bò)..."
                      className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                    />
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                      <select
                        value={catDishId}
                        onChange={(e) => setCatDishId(e.target.value)}
                        className="md:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                      >
                        {catalogueDishes.length === 0 && <option value="">Không tìm thấy món khớp từ khóa</option>}
                        {catalogueDishes.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({formatVnd(d.ref_price)})
                          </option>
                        ))}
                      </select>
                      <input
                        value={newDishName}
                        onChange={(e) => setNewDishName(e.target.value)}
                        placeholder="Tên hiển thị tại quán (tùy chọn)"
                        className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                      />
                      <div className="flex gap-2">
                        <input
                          type="number"
                          min={0}
                          value={newDishPrice}
                          onChange={(e) => setNewDishPrice(e.target.value)}
                          placeholder="Giá bán"
                          className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                        />
                        <button
                          type="button"
                          disabled={busy || !catDishId}
                          onClick={handleAddMenu}
                          className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold shrink-0 cursor-pointer disabled:opacity-40"
                        >
                          + Thêm
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        value={newDishName}
                        onChange={(e) => setNewDishName(e.target.value)}
                        placeholder="Tên món riêng của quán *"
                        className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                      />
                      <input
                        type="number"
                        min={0}
                        value={newDishPrice}
                        onChange={(e) => setNewDishPrice(e.target.value)}
                        placeholder="Giá bán (đ)"
                        className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                      />
                      <input
                        value={newDishCategory}
                        onChange={(e) => setNewDishCategory(e.target.value)}
                        placeholder="Nhóm món (Món nước, Cơm...)"
                        className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                      />
                    </div>
                    <input
                      value={newDishIngredients}
                      onChange={(e) => setNewDishIngredients(e.target.value)}
                      placeholder="Nguyên liệu chính cách nhau bằng dấu phẩy (vd: tôm tươi, bún, nước mắm — Lá Guard tự kiểm tra)"
                      className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                    />
                    <div className="space-y-1.5">
                      <label className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--tov-herb)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newDishNoAllergens}
                          onChange={(e) => {
                            setNewDishNoAllergens(e.target.checked);
                            if (e.target.checked) setNewDishAllergens([]);
                          }}
                        />
                        <span>Xác nhận món KHÔNG chứa chất gây dị ứng nào trong danh sách (Lá Guard)</span>
                      </label>
                      {!newDishNoAllergens && (
                        <div className="flex flex-wrap gap-1.5">
                          {ALLERGEN_CODES.map((code) => {
                            const on = newDishAllergens.includes(code);
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() => setNewDishAllergens((p) => (p.includes(code) ? p.filter((x) => x !== code) : [...p, code]))}
                                className={`px-2.5 py-1 rounded-full text-[11.5px] border cursor-pointer ${
                                  on ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] border-[var(--tov-danger)] font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'
                                }`}
                              >
                                {ALLERGY_LABEL[code]}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy || !newDishName.trim()}
                      onClick={handleAddMenu}
                      className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Gửi món mới duyệt an toàn M9
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Lọc nhanh món trong thực đơn quán..."
                className="flex-1 min-w-[200px] px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <div className="inline-flex p-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]">
                {([
                  ['all', `Tất cả (${menu.length})`],
                  ['available', `Còn món (${menu.filter((x) => x.available).length})`],
                  ['out', `Tạm hết (${menu.filter((x) => !x.available).length})`],
                ] as const).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setMenuAvailFilter(k)}
                    className={`px-3 py-1 rounded-full font-semibold cursor-pointer ${menuAvailFilter === k ? 'bg-[var(--tov-espresso)] text-white' : 'text-[var(--tov-text-secondary)]'}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {menu
                .filter((m) => {
                  if (menuAvailFilter === 'available' && !m.available) return false;
                  if (menuAvailFilter === 'out' && m.available) return false;
                  if (menuSearch.trim()) {
                    const q = menuSearch.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
                    const hay = `${m.name || ''} ${m.category || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
                    if (!hay.includes(q)) return false;
                  }
                  return true;
                })
                .map((m) => (
                <div key={m.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[14.5px] flex flex-wrap items-center gap-2">
                        <span>{m.name}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">{m.status_label}</span>
                        {m.on_recommendations && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">Lên gợi ý M3</span>}
                      </div>
                      <div className="text-[12.5px] text-[var(--tov-text-muted)]">
                        {formatVnd(m.price_vnd)} · {m.category} · Dị ứng:{' '}
                        {(m.allergen_tags || []).length ? m.allergen_tags.map((a: string) => ALLERGY_LABEL[a] || a).join(', ') : m.allergen_note || 'An toàn chuẩn hóa'}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activePlace?.role !== 'staff' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setEditingMenu(
                              editingMenu?.id === m.id
                                ? null
                                : {
                                    id: m.id,
                                    name: m.name || '',
                                    price_vnd: String(m.price_vnd || 45000),
                                    category: m.category || 'Món chính',
                                  }
                            )
                          }
                          className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                        >
                          {editingMenu?.id === m.id ? 'Đóng' : 'Sửa'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy || m.status === 'pending_review'}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPatch(`/merchant/menu/${encodeURIComponent(m.id)}`, { available: !m.available });
                            toast(m.available ? `Đã báo tạm hết món "${m.name}"` : `Đã mở bán lại món "${m.name}"`, 'herb');
                            await loadPlaceData(selectedPlaceId, analyticsDays);
                          } catch (e) {
                            toast((e as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer disabled:opacity-40 ${
                          m.available ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                        }`}
                      >
                        {m.available ? 'Còn món' : 'Tạm hết'}
                      </button>
                      {activePlace?.role !== 'staff' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPatch(`/merchant/menu/${encodeURIComponent(m.id)}`, { hidden: !m.hidden });
                                toast(m.hidden ? 'Đã hiện lại món trên thực đơn' : 'Đã ẩn tạm món', 'herb');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (e) {
                                toast((e as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-secondary)] cursor-pointer"
                          >
                            {m.hidden ? 'Hiện' : 'Ẩn'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiDelete(`/merchant/menu/${encodeURIComponent(m.id)}`);
                                toast('Đã xóa món khỏi Cổng Quán', 'espresso');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (e) {
                                toast((e as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-muted)] cursor-pointer"
                          >
                            Xóa
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {editingMenu && editingMenu.id === m.id && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setBusy(true);
                        try {
                          await apiPatch(`/merchant/menu/${encodeURIComponent(m.id)}`, {
                            name: editingMenu.name.trim(),
                            price_vnd: Math.max(0, Math.round(Number(editingMenu.price_vnd) || 0)),
                            category: editingMenu.category.trim() || 'Món chính',
                          });
                          toast(`Đã cập nhật món "${editingMenu.name.trim()}"`, 'herb');
                          setEditingMenu(null);
                          await loadPlaceData(selectedPlaceId, analyticsDays);
                        } catch (err) {
                          toast((err as Error).message || 'Không cập nhật được món', 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="pt-2.5 border-t border-[var(--tov-border-hairline)] grid grid-cols-1 sm:grid-cols-4 gap-2"
                    >
                      <input
                        required
                        value={editingMenu.name}
                        onChange={(e) => setEditingMenu({ ...editingMenu, name: e.target.value })}
                        placeholder="Tên món"
                        className="sm:col-span-2 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                      />
                      <input
                        type="number"
                        min={0}
                        value={editingMenu.price_vnd}
                        onChange={(e) => setEditingMenu({ ...editingMenu, price_vnd: e.target.value })}
                        placeholder="Giá (đ)"
                        className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                      />
                      <div className="flex gap-1.5">
                        <input
                          value={editingMenu.category}
                          onChange={(e) => setEditingMenu({ ...editingMenu, category: e.target.value })}
                          placeholder="Nhóm món"
                          className="w-full px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                        />
                        <button type="submit" disabled={busy} className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold shrink-0 cursor-pointer">
                          Lưu
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* M6-S06: AI MENU OCR */}
        {effectiveView === 'ocr' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[24px]">AI Menu OCR Scanner</h2>
            <p className="text-[13px] text-[var(--tov-text-secondary)]">
              Dán văn bản bảng giá để bộ phân tích AI Menu OCR tách món, khớp mã món chuẩn & thẻ dị ứng, hoặc thử ảnh mẫu Sandbox.
            </p>
            <textarea
              rows={4}
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              className="w-full p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRunOcr()}
                className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
              >
                Phân tích văn bản bảng giá
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRunOcr('bang-gia-chup-dien-thoai.jpg')}
                className="px-5 py-2.5 rounded-full border border-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer"
              >
                Chạy mẫu OCR ảnh (Sandbox)
              </button>
            </div>

            {latestScan && (
              <div className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[14.5px]">
                      Lượt quét gần nhất ({latestScan.id}) · {latestScan.auto_approved_count} sẵn sàng · {latestScan.queued_for_admin_count} chờ duyệt
                    </div>
                    {latestScan.sandbox && <div className="text-[12px] text-[#92400E] dark:text-amber-200">{latestScan.sandbox_note}</div>}
                  </div>
                  {latestScan.status === 'draft' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handlePublishOcr(latestScan.id)}
                      className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer"
                    >
                      Xuất bản vào Thực đơn Quán
                    </button>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold">Đã xuất bản</span>
                  )}
                </div>
                {(latestScan.items || []).map((row: any, i: number) => (
                  <div key={row.id || i} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div className="space-y-1">
                      <div className="font-semibold">{row.name}</div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">
                        Khớp: {row.dish_name || 'Chưa khớp'} · Tin cậy {Math.round((row.confidence || 0) * 100)}%
                      </div>
                      {Array.isArray(row.allergen_tags) && row.allergen_tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {row.allergen_tags.map((a: string) => (
                            <span key={a} className="px-2 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[10.5px] font-semibold">
                              Lá Guard: {ALLERGY_LABEL[a] || a}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{row.price_vnd ? formatVnd(row.price_vnd) : 'Chưa rõ giá'}</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${row.status === 'ready' ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200'}`}>
                        {row.status === 'ready' ? 'Sẵn sàng' : 'Chờ duyệt'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* M6-S07: PROMOTIONS & DAILY SPECIAL */}
        {effectiveView === 'promos' && (
          <div className="space-y-5">
            <form onSubmit={handleCreatePromo} className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial font-semibold text-[24px]">Tạo Món đặc biệt & Khuyến mãi có hạn</h2>
                <div className="inline-flex p-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]">
                  <button type="button" onClick={() => setPromoType('promotion')} className={`px-3 py-1 rounded-full font-semibold cursor-pointer ${promoType === 'promotion' ? 'bg-[var(--tov-espresso)] text-white' : ''}`}>Khuyến mãi có hạn</button>
                  <button type="button" onClick={() => setPromoType('daily_special')} className={`px-3 py-1 rounded-full font-semibold cursor-pointer ${promoType === 'daily_special' ? 'bg-[var(--tov-espresso)] text-white' : ''}`}>Món đặc biệt hôm nay</button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select value={promoMenuItemId} onChange={(e) => setPromoMenuItemId(e.target.value)} className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                  {menu.map((m) => <option key={m.id} value={m.id}>{m.name} ({formatVnd(m.price_vnd)})</option>)}
                </select>
                <input required={promoType === 'promotion'} value={promoTitle} onChange={(e) => setPromoTitle(e.target.value)} placeholder="Tiêu đề ưu đãi (vd: Giảm 15% khung trưa)..." className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <label className="block space-y-1">
                  <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Chi tiết / Điều kiện áp dụng</span>
                  <input value={promoDetail} onChange={(e) => setPromoDetail(e.target.value)} placeholder="vd: Áp dụng ăn tại quán..." className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                </label>
                {promoType === 'promotion' ? (
                  <>
                    <label className="block space-y-1">
                      <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Từ ngày</span>
                      <input type="date" value={promoFrom} onChange={(e) => setPromoFrom(e.target.value)} className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                    </label>
                    <div className="grid grid-cols-[1fr_84px] gap-2">
                      <label className="block space-y-1">
                        <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Đến ngày</span>
                        <input type="date" value={promoUntil} onChange={(e) => setPromoUntil(e.target.value)} className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">% giảm</span>
                        <input type="number" min={0} max={90} value={promoDiscount} onChange={(e) => setPromoDiscount(e.target.value)} className="w-full px-2.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                      </label>
                    </div>
                  </>
                ) : (
                  <>
                    <label className="block space-y-1">
                      <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Giờ bắt đầu phục vụ</span>
                      <input type="time" value={promoStartTime} onChange={(e) => setPromoStartTime(e.target.value)} className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Giờ kết thúc</span>
                      <input type="time" value={promoEndTime} onChange={(e) => setPromoEndTime(e.target.value)} className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                    </label>
                  </>
                )}
              </div>
              <button type="submit" disabled={busy || activePlace?.role === 'staff'} className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-45">
                {promoType === 'daily_special' ? 'Gắn Món đặc biệt hôm nay' : 'Tạo khuyến mãi'}
              </button>
            </form>

            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-editorial font-semibold text-[20px]">Danh sách đang lưu ({(promoData?.promotions?.length || 0) + (promoData?.specials?.length || 0)})</h3>
              {((promoData?.promotions?.length || 0) + (promoData?.specials?.length || 0)) === 0 ? (
                <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có khuyến mãi hoặc món đặc biệt nào cho cơ sở này.</p>
              ) : [...(promoData?.specials || []), ...(promoData?.promotions || [])].map((pr: any) => (
                <div key={pr.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[14px] flex flex-wrap items-center gap-2">
                        <span>{pr.title}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">{pr.state_label}</span>
                        {pr.discount_pct > 0 && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10.5px] font-semibold">-{pr.discount_pct}%</span>}
                      </div>
                      <div className="text-[12.5px] text-[var(--tov-text-muted)]">{pr.detail || 'Ưu đãi tại quán'} · {pr.period_label}</div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {pr.type === 'promotion' && activePlace?.role !== 'staff' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setExtendingPromo(extendingPromo?.id === pr.id ? null : { id: pr.id, valid_until: pr.valid_until || isoPlusDays(14) })}
                          className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                        >
                          {extendingPromo?.id === pr.id ? 'Đóng' : 'Gia hạn'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy || activePlace?.role === 'staff'}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPatch(`/merchant/promotions/${encodeURIComponent(pr.id)}`, { active: !pr.active });
                            toast(pr.active ? 'Đã tạm dừng ưu đãi' : 'Đã bật lại ưu đãi', 'herb');
                            await loadPlaceData(selectedPlaceId, analyticsDays);
                          } catch (e) {
                            toast((e as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer disabled:opacity-45 ${pr.active ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}
                      >
                        {pr.active ? 'Đang chạy' : 'Tạm dừng'}
                      </button>
                      <button
                        type="button"
                        disabled={busy || activePlace?.role === 'staff'}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiDelete(`/merchant/promotions/${encodeURIComponent(pr.id)}`);
                            toast('Đã xóa ưu đãi khỏi quán', 'espresso');
                            await loadPlaceData(selectedPlaceId, analyticsDays);
                          } catch (e) {
                            toast((e as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] cursor-pointer disabled:opacity-45"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                  {extendingPromo && extendingPromo.id === pr.id && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setBusy(true);
                        try {
                          await apiPatch(`/merchant/promotions/${encodeURIComponent(pr.id)}`, { valid_until: extendingPromo.valid_until });
                          toast(`Đã gia hạn ưu đãi đến ${extendingPromo.valid_until}`, 'herb');
                          setExtendingPromo(null);
                          await loadPlaceData(selectedPlaceId, analyticsDays);
                        } catch (err) {
                          toast((err as Error).message || 'Không gia hạn được ưu đãi', 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="pt-2 border-t border-[var(--tov-border-hairline)] flex flex-wrap items-center gap-2 text-[12.5px]"
                    >
                      <span className="text-[var(--tov-text-muted)]">Hạn mới đến ngày:</span>
                      <input
                        type="date"
                        required
                        value={extendingPromo.valid_until}
                        onChange={(e) => setExtendingPromo({ ...extendingPromo, valid_until: e.target.value })}
                        className="px-3 py-1 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                      />
                      <button type="submit" disabled={busy} className="px-3.5 py-1 rounded-full bg-[var(--tov-brand-primary)] text-white font-semibold cursor-pointer">
                        Lưu hạn mới
                      </button>
                    </form>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* M6-S08: ANALYTICS + REAL STATS */}
        {effectiveView === 'analytics' && (
          <div className="space-y-5">
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial font-semibold text-[24px]">Thống kê Thực tế Quán ({analyticsDays} ngày)</h2>
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Số liệu thật 100% (không chứa dữ liệu demo): lượt xem quán, gợi ý, lưu món, đặt bàn, chỉ đường.</p>
                </div>
                <div className="inline-flex p-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]">
                  {([7, 30] as const).map((d) => (
                    <button key={d} type="button" onClick={() => setAnalyticsDays(d)} className={`px-3.5 py-1 rounded-full font-semibold cursor-pointer ${analyticsDays === d ? 'bg-[var(--tov-espresso)] text-white' : ''}`}>
                      {d} ngày
                    </button>
                  ))}
                </div>
              </div>
              {activePlace?.role === 'staff' && (
                <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] text-[var(--tov-text-muted)]">
                  Thống kê chi tiết theo ngày chỉ dành cho Chủ quán và Quản lý.
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-[13px]">
                {[
                  ['Lượt mở trang quán', realStats?.totals?.views ?? 0],
                  ['Hiện trong gợi ý', realStats?.totals?.impressions ?? 0],
                  ['Lượt lưu món', realStats?.totals?.saves ?? 0],
                  ['Lượt đặt bàn', realStats?.totals?.bookings ?? 0],
                  ['Chỉ đường & Đặt món', (realStats?.totals?.directions ?? 0) + (realStats?.totals?.orders ?? 0)],
                  ['Gọi điện tới quán', realStats?.totals?.calls ?? 0],
                ].map(([lbl, val]) => (
                  <div key={String(lbl)} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                    <div className="text-[11px] font-semibold uppercase text-[var(--tov-text-muted)]">{lbl}</div>
                    <div className="font-editorial font-semibold text-[24px] mt-1 tabular-nums">{val}</div>
                  </div>
                ))}
              </div>
              {Array.isArray(realStats?.daily) && realStats.daily.length > 0 && (() => {
                const slice = realStats.daily.slice(-14);
                const maxDay = Math.max(1, ...slice.map((d: any) => (d.views || 0) + (d.impressions || 0) + (d.directions || 0) + (d.orders || 0) + (d.bookings || 0)));
                return (
                  <div className="pt-2 border-t border-[var(--tov-border-hairline)] space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                      Biểu đồ tương tác thật theo ngày ({slice.length} ngày gần nhất)
                    </div>
                    <div className="flex items-end gap-1.5 h-[96px] pt-2">
                      {slice.map((d: any) => {
                        const tot = (d.views || 0) + (d.impressions || 0) + (d.directions || 0) + (d.orders || 0) + (d.bookings || 0);
                        const hPct = Math.round((tot / maxDay) * 100);
                        return (
                          <div key={d.date} className="flex-1 min-w-0 flex flex-col items-center gap-1 h-full justify-end">
                            <span className="text-[10px] tabular-nums text-[var(--tov-text-muted)]">{tot}</span>
                            <div
                              title={`${d.date}: ${d.views || 0} xem, ${d.impressions || 0} gợi ý, ${d.directions || 0} chỉ đường, ${d.orders || 0} đặt món, ${d.bookings || 0} đặt bàn`}
                              className="w-full max-w-[26px] rounded-t-[5px] bg-[var(--tov-herb)] transition-all"
                              style={{ height: `${tot > 0 ? Math.max(10, hPct) : 5}%`, opacity: tot > 0 ? 1 : 0.2 }}
                            />
                            <span className="text-[9.5px] text-[var(--tov-text-muted)] truncate">{String(d.date || '').slice(5)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-editorial font-semibold text-[20px]">Hiệu suất từng món ({analyticsDays} ngày)</h3>
                <div className="flex items-center gap-2">
                  {analyticsData?.is_demo && <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-muted)]">Gồm bộ đếm demo</span>}
                  {(analyticsData?.rows || []).length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const header = 'dish_name,impressions,directions,orders,calls,cvr_pct';
                        const lines = (analyticsData.rows || []).map((r: any) =>
                          [`"${String(r.name || '').replace(/"/g, '""')}"`, r.impressions || 0, r.directions || 0, r.orders || 0, r.calls || 0, r.cvr_pct || 0].join(',')
                        );
                        const blob = new Blob(['\uFEFF' + [header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `merchant-analytics-${analyticsDays}d.csv`;
                        a.click();
                        URL.revokeObjectURL(url);
                        toast('Đã xuất báo cáo CSV hiệu suất món', 'herb');
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer"
                    >
                      ⬇ Xuất CSV
                    </button>
                  )}
                </div>
              </div>
              {(analyticsData?.rows || []).length === 0 ? (
                <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có dữ liệu hiệu suất từng món trong {analyticsDays} ngày qua.</p>
              ) : (
                <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
                  {(analyticsData?.rows || []).map((r: any) => (
                    <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold">{r.name}</div>
                        <div className="text-[12px] text-[var(--tov-text-muted)]">
                          {r.impressions} hiển thị · {r.directions} chỉ đường · {r.orders} đặt món · {r.calls} gọi quán
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-bold">
                        CVR {r.cvr_pct ?? 0}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* M6-S09: STAFF RBAC */}
        {effectiveView === 'staff' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Nhân sự & Phân quyền Quán ({staffData?.staff?.length || 0})</h2>
              <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold">
                Vai trò của bạn: {staffData?.my_role === 'manager' ? 'Quản lý' : staffData?.my_role === 'staff' ? 'Nhân viên' : 'Chủ quán'}
              </span>
            </div>

            {staffData?.can_manage && (
              <form onSubmit={handleInviteStaff} className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                <div className="text-[12px] font-semibold text-[var(--tov-text-secondary)]">Mời nhân sự mới (SMS Sandbox)</div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input required value={newStaffName} onChange={(e) => setNewStaffName(e.target.value)} placeholder="Họ tên nhân viên *" className="px-3.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]" />
                  <input required value={newStaffPhone} onChange={(e) => setNewStaffPhone(e.target.value)} placeholder="Số điện thoại *" className="px-3.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]" />
                  <input value={newStaffTitle} onChange={(e) => setNewStaffTitle(e.target.value)} placeholder="Chức danh (vd: Bếp trưởng)" className="px-3.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]" />
                  <select value={newStaffRole} onChange={(e) => setNewStaffRole(e.target.value as 'manager' | 'staff')} className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]">
                    <option value="staff">Nhân viên (Bật/tắt hết món)</option>
                    <option value="manager">Quản lý (Thực đơn, OCR, Thống kê)</option>
                  </select>
                  <button type="submit" disabled={busy} className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer">
                    + Mời nhân sự
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {(staffData?.staff || []).map((s: any) => (
                <div key={s.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[14px]">
                      {s.name} <span className="text-[12px] font-normal text-[var(--tov-text-muted)]">· {s.phone_masked}</span>
                    </div>
                    <div className="text-[12px] text-[var(--tov-text-muted)]">
                      {s.role_label}{s.title ? ` (${s.title})` : ''} — {s.rights}
                    </div>
                  </div>
                  {staffData?.can_manage && s.role !== 'owner' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={staffTitleDrafts[s.id] ?? s.title ?? ''}
                        onChange={(e) => setStaffTitleDrafts((p) => ({ ...p, [s.id]: e.target.value }))}
                        onBlur={async () => {
                          const next = (staffTitleDrafts[s.id] ?? '').trim();
                          if (staffTitleDrafts[s.id] === undefined || next === (s.title || '')) return;
                          setBusy(true);
                          try {
                            await apiPatch(`/merchant/staff/${encodeURIComponent(s.id)}`, { title: next });
                            toast('Đã cập nhật chức danh nhân sự', 'herb');
                            await loadPlaceData(selectedPlaceId, analyticsDays);
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        placeholder="Chức danh..."
                        className="w-32 px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                      />
                      <select
                        value={s.role}
                        onChange={async (e) => {
                          setBusy(true);
                          try {
                            await apiPatch(`/merchant/staff/${encodeURIComponent(s.id)}`, { role: e.target.value });
                            toast('Đã cập nhật phân quyền nhân sự', 'herb');
                            await loadPlaceData(selectedPlaceId, analyticsDays);
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                      >
                        <option value="staff">Nhân viên</option>
                        <option value="manager">Quản lý</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiDelete(`/merchant/staff/${encodeURIComponent(s.id)}`);
                            toast('Đã thu hồi quyền nhân sự', 'espresso');
                            await loadPlaceData(selectedPlaceId, analyticsDays);
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full border border-[var(--tov-danger)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        Thu hồi
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
