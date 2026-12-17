import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, apiPut, formatVnd, getAuthToken, setAuthToken } from '../../lib/api';
import { compressImageToDataUrl } from '../../lib/imageUpload';
import { useAppUi } from '../../lib/i18n';
import { AuthConfig, AuthPanel } from '../AuthModal';
import {
  MerchantBusyModeCard,
  MerchantQrStandeeKit,
  MerchantRegisterPlaceCard,
  MerchantVoucherLedger,
  MerchantWalkInAndSlots,
} from './merchant/MerchantExtrasPanel';
import {
  MerchantActivityAndTicketsPanel,
  MerchantHolidayClosuresCard,
  MerchantShiftHandoverCard,
} from './merchant/MerchantOpsProPanel';

type MerchantView =
  | 'overview'
  | 'bookings'
  | 'voucher_pos'
  | 'reviews'
  | 'menu'
  | 'ocr'
  | 'promos'
  | 'vouchers'
  | 'qr_kit'
  | 'profile'
  | 'branches'
  | 'staff'
  | 'analytics'
  | 'activity';

interface MerchantHubDef {
  id: string;
  icon: string;
  label: string;
  shortLabel: string;
  staffAllowed?: boolean;
  tabs: Array<{ id: MerchantView; label: string; staffAllowed?: boolean }>;
}

const MERCHANT_HUBS: MerchantHubDef[] = [
  {
    id: 'today',
    icon: '🏠',
    label: 'Hôm nay',
    shortLabel: 'Hôm nay',
    staffAllowed: true,
    tabs: [{ id: 'overview', label: 'Bảng điều hành', staffAllowed: true }],
  },
  {
    id: 'pos',
    icon: '📅',
    label: 'Đặt bàn & Quầy',
    shortLabel: 'Đặt bàn & Quầy',
    staffAllowed: true,
    tabs: [
      { id: 'bookings', label: 'Đặt bàn & Lịch trống', staffAllowed: true },
      { id: 'voucher_pos', label: 'Gạch sổ Voucher QR', staffAllowed: true },
      { id: 'reviews', label: 'Đánh giá GPS', staffAllowed: true },
    ],
  },
  {
    id: 'menu_hub',
    icon: '🍜',
    label: 'Thực đơn & OCR',
    shortLabel: 'Thực đơn',
    staffAllowed: true,
    tabs: [
      { id: 'menu', label: 'Thực đơn & Báo hết', staffAllowed: true },
      { id: 'ocr', label: 'AI Menu OCR', staffAllowed: false },
    ],
  },
  {
    id: 'promo_hub',
    icon: '🎁',
    label: 'Khuyến mãi & QR',
    shortLabel: 'Ưu đãi & QR',
    staffAllowed: false,
    tabs: [
      { id: 'promos', label: 'Khuyến mãi & Món đặc biệt' },
      { id: 'vouchers', label: 'Ví Voucher quán' },
      { id: 'qr_kit', label: 'Bộ QR Để bàn' },
    ],
  },
  {
    id: 'store_hub',
    icon: '🏪',
    label: 'Quán & Đội ngũ',
    shortLabel: 'Quán & Đội ngũ',
    staffAllowed: false,
    tabs: [
      { id: 'profile', label: 'Hồ sơ & Giờ mở cửa' },
      { id: 'branches', label: 'Chi nhánh & Đăng ký quán' },
      { id: 'staff', label: 'Nhân sự & Phân quyền' },
      { id: 'analytics', label: 'Thống kê & CSV' },
      { id: 'activity', label: 'Nhật ký & Hỗ trợ' },
    ],
  },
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

type DaySchedule = {
  key: number;
  day: string;
  open: boolean;
  s1Start: string;
  s1End: string;
  hasShift2: boolean;
  s2Start: string;
  s2End: string;
};

const ALLERGEN_CODES = Object.keys(ALLERGY_LABEL);

function isoPlusDays(days: number) {
  const d = new Date(Date.now() + days * 86400000 + 7 * 3600000);
  return d.toISOString().slice(0, 10);
}

function defaultSchedule(): DaySchedule[] {
  return WEEK_DAYS.map((d) => ({
    key: d.key,
    day: d.label,
    open: true,
    s1Start: '06:30',
    s1End: '21:30',
    hasShift2: false,
    s2Start: '16:30',
    s2End: '21:30',
  }));
}

export function MerchantWorkspace({ onSwitchToAds }: { onSwitchToAds?: (prefill?: { placeId?: string; dishId?: string }) => void }) {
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
  const [bookingMeta, setBookingMeta] = useState<{
    bookable: boolean;
    today?: string;
    slots_summary?: Array<{ time: string; used: number; capacity: number }>;
    counts?: any;
    booking_config?: any;
  }>({ bookable: false });
  const [bookingCfgOpen, setBookingCfgOpen] = useState(false);
  const [bookingCfgForm, setBookingCfgForm] = useState({ enabled: true, tables_per_slot: '6', max_party: '10', lead_minutes: '30', auto_confirm: false, blackout_dates: [] as string[] });
  const [newBlackoutDate, setNewBlackoutDate] = useState('');
  const [shiftSummaryOpen, setShiftSummaryOpen] = useState(false);
  const [tableDrafts, setTableDrafts] = useState<Record<string, string>>({});

  // Reviews
  const [reviews, setReviews] = useState<any[]>([]);
  const [reviewMeta, setReviewMeta] = useState<{
    unanswered: number;
    avg_rating: number | null;
    can_reply: boolean;
    response_rate_pct: number;
    histogram: Record<number, number>;
  }>({ unanswered: 0, avg_rating: null, can_reply: false, response_rate_pct: 100, histogram: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } });
  const [reviewFilter, setReviewFilter] = useState<'all' | 'unanswered' | 'low'>('all');
  const [openReplyId, setOpenReplyId] = useState<string | null>(null);

  // Vouchers
  const [placeVouchers, setPlaceVouchers] = useState<any[]>([]);
  const [canManageVouchers, setCanManageVouchers] = useState(false);
  const [vcCode, setVcCode] = useState('');
  const [vcTitle, setVcTitle] = useState('');
  const [vcType, setVcType] = useState<'amount' | 'percent' | 'gift'>('amount');
  const [vcValue, setVcValue] = useState('20000');
  const [vcMaxDiscount, setVcMaxDiscount] = useState('40000');
  const [vcGift, setVcGift] = useState('Trà đá / Tráng miệng');
  const [vcMaxRedemptions, setVcMaxRedemptions] = useState('');
  const [vcMinBill, setVcMinBill] = useState('100000');
  const [vcDays, setVcDays] = useState('30');
  const [ledgerRefreshKey, setLedgerRefreshKey] = useState(0);

  // OCR, Promos, Analytics, Staff, Claims
  const [ocrData, setOcrData] = useState<any>(null);
  const [promoData, setPromoData] = useState<any>(null);
  const [analyticsDays, setAnalyticsDays] = useState<7 | 30>(7);
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [realStats, setRealStats] = useState<any>(null);
  const [staffData, setStaffData] = useState<any>(null);
  const [claimable, setClaimable] = useState<any[]>([]);
  const [qrInput, setQrInput] = useState('');
  const [qrBillVnd, setQrBillVnd] = useState('150000');
  const [qrResult, setQrResult] = useState<any>(null);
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
  const [schedule, setSchedule] = useState<DaySchedule[]>(defaultSchedule);

  // Claim form state
  const [claimPlaceId, setClaimPlaceId] = useState('');
  const [claimContact, setClaimContact] = useState('');
  const [claimRole, setClaimRole] = useState<'owner' | 'manager' | 'family'>('owner');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimLicense, setClaimLicense] = useState('');
  const [claimLink, setClaimLink] = useState('');
  const [claimNote, setClaimNote] = useState('');

  // Menu state (with collapsible drawer + multi-select bulk ops)
  const [addDishDrawerOpen, setAddDishDrawerOpen] = useState(false);
  const [addMode, setAddMode] = useState<'catalogue' | 'new'>('catalogue');
  const [catDishSearch, setCatDishSearch] = useState('');
  const [catDishId, setCatDishId] = useState('');
  const [menuSearch, setMenuSearch] = useState('');
  const [menuAvailFilter, setMenuAvailFilter] = useState<'all' | 'available' | 'out'>('all');
  const [selectedMenuIds, setSelectedMenuIds] = useState<string[]>([]);
  const [bulkPriceDelta, setBulkPriceDelta] = useState('5000');
  const [bulkPriceMode, setBulkPriceMode] = useState<'vnd' | 'pct'>('vnd');
  const [newDishName, setNewDishName] = useState('');
  const [newDishPrice, setNewDishPrice] = useState('45000');
  const [newDishCategory, setNewDishCategory] = useState('Món nước');
  const [newDishAllergens, setNewDishAllergens] = useState<string[]>([]);
  const [newDishNoAllergens, setNewDishNoAllergens] = useState(false);
  const [newDishIngredients, setNewDishIngredients] = useState('');
  const [editingMenu, setEditingMenu] = useState<{
    id: string;
    name: string;
    price_vnd: string;
    category: string;
    prep_minutes: string;
    portion_note: string;
    description: string;
    addons_text: string;
  } | null>(null);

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
  const [newStaffPlaces, setNewStaffPlaces] = useState<string[]>([]);
  const [staffTitleDrafts, setStaffTitleDrafts] = useState<Record<string, string>>({});

  // Reply drafts & reject drafts
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});
  const [bookingFilter, setBookingFilter] = useState<'pending' | 'confirmed' | 'checked_in' | 'all'>('pending');
  const [showAllBookings, setShowAllBookings] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);

  // Real-time WebSocket /ws/merchant
  const [wsLive, setWsLive] = useState<{ connected: boolean; updatedAt: string | null }>({
    connected: false,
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
            if (msg.type === 'live_tick' || msg.type === 'kpi_snapshot') {
              setWsLive({
                connected: true,
                updatedAt: msg.data?.timestamp || msg.data?.connected_at || new Date().toISOString(),
              });
            }
          } catch {
            // ignore
          }
        };
      } catch {
        // ignore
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
            const p1 = Array.isArray(pairs?.[0]) ? pairs[0] : ['06:30', '21:30'];
            const p2 = Array.isArray(pairs?.[1]) ? pairs[1] : null;
            return {
              key: d.key,
              day: d.label,
              open: Array.isArray(pairs) && pairs.length > 0,
              s1Start: p1[0] || '06:30',
              s1End: p1[1] || '21:30',
              hasShift2: Boolean(p2),
              s2Start: p2?.[0] || '16:30',
              s2End: p2?.[1] || '21:30',
            };
          })
        );
      } else {
        setSchedule(defaultSchedule());
      }
    }
    setPhotos(ph?.items || []);
    setBranches(br?.branches || []);
    setMenu(mn?.items || []);
    setSelectedMenuIds([]);
    setPromoMenuItemId((prev) =>
      prev && (mn?.items || []).some((x: any) => x.id === prev) ? prev : mn?.items?.[0]?.id || ''
    );
    setCatalogueDishes(cat?.items || []);
    if (cat?.items?.[0]?.id) setCatDishId((prev) => prev || cat.items[0].id);
    setBookings(bk?.items || []);
    setBookingMeta({
      bookable: Boolean(bk?.bookable),
      today: bk?.today,
      slots_summary: bk?.slots_summary || [],
      counts: bk?.counts,
      booking_config: bk?.booking_config,
    });
    if (bk?.booking_config) {
      setBookingCfgForm({
        enabled: Boolean(bk.booking_config.enabled),
        tables_per_slot: String(bk.booking_config.tables_per_slot ?? 5),
        max_party: String(bk.booking_config.max_party ?? 10),
        lead_minutes: String(bk.booking_config.lead_minutes ?? 30),
        auto_confirm: Boolean(bk.booking_config.auto_confirm),
        blackout_dates: Array.isArray(bk.booking_config.blackout_dates) ? bk.booking_config.blackout_dates : [],
      });
    }
    setReviews(rv?.items || []);
    setReviewMeta({
      unanswered: Number(rv?.unanswered) || 0,
      avg_rating: typeof rv?.avg_rating === 'number' ? rv.avg_rating : null,
      can_reply: Boolean(rv?.can_reply),
      response_rate_pct: typeof rv?.response_rate_pct === 'number' ? rv.response_rate_pct : 100,
      histogram: rv?.histogram || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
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
    if (!isSignedIn || (view !== 'branches' && hasPlaceAccess)) return;
    Promise.all([
      apiGet<{ items?: any[] }>(`/merchant/claimable?q=${encodeURIComponent(claimSearch)}`).catch(() => ({ items: [] })),
      apiGet<{ items?: any[] }>('/merchant/claims').catch(() => ({ items: [] })),
    ]).then(([cbl, clm]) => {
      const items = cbl.items || [];
      setClaimable(items);
      setClaims(clm.items || []);
      setClaimPlaceId((prev) => (prev && items.some((x: any) => x.id === prev) ? prev : items[0]?.id || ''));
    });
  }, [isSignedIn, view, hasPlaceAccess, claimSearch]);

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

  const activePlace = placeDetail || overview?.place || merchantMe?.places?.find((p: any) => p.id === selectedPlaceId);
  const isStaff = activePlace?.role === 'staff';

  const visibleHubs = useMemo(() => {
    if (!hasPlaceAccess) {
      return MERCHANT_HUBS.filter((h) => h.id === 'store_hub').map((h) => ({
        ...h,
        tabs: h.tabs.filter((t) => t.id === 'branches'),
      }));
    }
    if (!isStaff) return MERCHANT_HUBS;
    return MERCHANT_HUBS.filter((h) => h.staffAllowed).map((h) => ({
      ...h,
      tabs: h.tabs.filter((t) => t.staffAllowed),
    }));
  }, [hasPlaceAccess, isStaff]);

  const effectiveView: MerchantView = useMemo(() => {
    if (!hasPlaceAccess) return 'branches';
    const allAllowed = visibleHubs.flatMap((h) => h.tabs.map((t) => t.id));
    return allAllowed.includes(view) ? view : 'overview';
  }, [hasPlaceAccess, visibleHubs, view]);

  const currentHub = useMemo(
    () => visibleHubs.find((h) => h.tabs.some((t) => t.id === effectiveView)) || visibleHubs[0],
    [visibleHubs, effectiveView]
  );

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
      toast('Đã đăng nhập Chủ quán Sandbox (0900000002 · 2 cơ sở)', 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không thể đăng nhập nhanh', 'danger');
    } finally {
      setBusy(false);
    }
  };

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
      if (!row.s1Start || !row.s1End) {
        toast(`Vui lòng chọn giờ Ca 1 đầy đủ cho ${row.day}`, 'danger');
        return;
      }
      const pairs: Array<[string, string]> = [[row.s1Start, row.s1End]];
      if (row.hasShift2 && row.s2Start && row.s2End) {
        pairs.push([row.s2Start, row.s2End]);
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
      const pendingNote = res.pending_fields?.length ? ` (${res.pending_fields.join(', ')} chờ đội kiểm duyệt xác minh)` : '';
      toast(`Đã lưu hồ sơ & lịch mở cửa 7 ngày!${pendingNote}`, 'herb');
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
      const dataUrl = await compressImageToDataUrl(file, { maxDim: 1200, quality: 0.82, maxBytes: 450_000 });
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
      toast('Đã gửi yêu cầu nhận quán! Hồ sơ đã chuyển sang đội ngũ duyệt.', 'herb');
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
        toast(res.review || 'Đã gửi món mới sang hàng đợi duyệt an toàn!', 'herb');
      }
      setNewDishName('');
      setNewDishIngredients('');
      setNewDishAllergens([]);
      setNewDishNoAllergens(false);
      setAddDishDrawerOpen(false);
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (err) {
      toast((err as Error).message || 'Không thể thêm món', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkMenu = async (action: 'reopen_all_out' | 'mark_out' | 'mark_available' | 'adjust_price') => {
    if (!selectedPlaceId) return;
    if (action !== 'reopen_all_out' && selectedMenuIds.length === 0) {
      toast('Chọn ít nhất 1 món để thao tác hàng loạt', 'danger');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        place_id: selectedPlaceId,
        action,
        ...(action !== 'reopen_all_out' ? { ids: selectedMenuIds } : {}),
        ...(action === 'adjust_price'
          ? bulkPriceMode === 'pct'
            ? { delta_pct: Number(bulkPriceDelta) || 0 }
            : { delta_vnd: Number(bulkPriceDelta) || 0 }
          : {}),
      };
      const res = await apiPost<{ updated_count: number }>('/merchant/menu/bulk', payload);
      const labelMap = {
        reopen_all_out: `Đã mở bán lại ${res.updated_count} món tạm hết cho ca sáng!`,
        mark_out: `Đã báo tạm hết ${res.updated_count} món đã chọn`,
        mark_available: `Đã mở bán lại ${res.updated_count} món đã chọn`,
        adjust_price: `Đã điều chỉnh giá cho ${res.updated_count} món!`,
      };
      toast(labelMap[action], 'herb');
      await loadPlaceData(selectedPlaceId, analyticsDays);
    } catch (err) {
      toast((err as Error).message || 'Lỗi thao tác hàng loạt', 'danger');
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
      toast(imageName ? 'Đã chạy OCR ảnh mẫu Sandbox' : 'Đã phân tích bảng giá bằng AI Menu OCR', 'herb');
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
        ...(newStaffPlaces.length > 0 ? { place_ids: newStaffPlaces } : {}),
      });
      toast(res.invite?.note || 'Đã thêm nhân sự mới (SMS mời Sandbox)', 'herb');
      setNewStaffName('');
      setNewStaffPhone('');
      setNewStaffTitle('');
      setNewStaffPlaces([]);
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

  if (!isSignedIn) {
    return (
      <div className="max-w-[580px] mx-auto p-7 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
        <AuthPanel
          defaultTab="login"
          defaultAccountType="merchant"
          title="Đăng nhập / Đăng ký Cổng Chủ quán"
          subtitle="Sử dụng tài khoản thật (Email hoặc SĐT + Mật khẩu) để nhận quán, cập nhật thực đơn, duyệt đặt bàn và trả lời đánh giá khách hàng."
          onSuccess={() => {
            loadIdentity();
          }}
        />
        {authConfig?.otp_sandbox && (
          <div className="pt-4 border-t border-[var(--tov-border-hairline)] space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">
              CHẾ ĐỘ SANDBOX OTP ĐANG BẬT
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
                className="flex-1 min-w-0 px-3.5 sm:px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRequestOtp()}
                className="shrink-0 whitespace-nowrap px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer"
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
                  className="flex-1 min-w-0 px-3.5 sm:px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] tracking-[0.2em] font-semibold"
                />
                <button
                  type="button"
                  disabled={busy || loginCode.trim().length < 6}
                  onClick={handleVerifyOtp}
                  className="shrink-0 whitespace-nowrap px-5 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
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

  const latestScan = ocrData?.latest || ocrData?.scans?.[0] || null;
  const pendingBookingsCount = bookings.filter((b: any) => b.is_upcoming && b.place_status === 'pending').length;
  const outOfStockCount = menu.filter((m) => !m.available && m.status !== 'pending_review').length;
  const filteredMenu = menu.filter((m) => {
    if (menuAvailFilter === 'available' && !m.available) return false;
    if (menuAvailFilter === 'out' && m.available) return false;
    if (menuSearch.trim()) {
      const q = menuSearch.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
      const hay = `${m.name || ''} ${m.category || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[232px_1fr] gap-5 items-start">
      {/* Desktop Clean 5-Hub Sidebar */}
      <aside className="hidden lg:flex flex-col gap-1 p-3 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] sticky top-4">
        <div className="px-2.5 py-2 space-y-2 border-b border-[var(--tov-border-hairline)] mb-1">
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
              CỔNG CHỦ QUÁN
            </span>
            {overview?.is_demo && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px] font-semibold text-[var(--tov-text-muted)]">
                Dữ liệu demo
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

        {visibleHubs.map((hub) => {
          const isHubActive = currentHub?.id === hub.id;
          const badge =
            hub.id === 'pos' && pendingBookingsCount + reviewMeta.unanswered > 0
              ? pendingBookingsCount + reviewMeta.unanswered
              : hub.id === 'menu_hub' && outOfStockCount > 0
                ? outOfStockCount
                : 0;
          return (
            <button
              key={hub.id}
              type="button"
              onClick={() => setView(hub.tabs[0].id)}
              className={`px-3 py-2.5 rounded-[13px] text-[13px] text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                isHubActive
                  ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] font-semibold'
                  : 'text-[var(--tov-text-secondary)] hover:bg-[var(--tov-bg-canvas)]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0 truncate">
                <span>{hub.icon}</span>
                <span className="truncate">{hub.label}</span>
              </span>
              {badge > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[10px] font-bold tabular-nums shrink-0">
                  {badge}
                </span>
              )}
            </button>
          );
        })}

        {onSwitchToAds && !isStaff && hasPlaceAccess && (
          <button
            type="button"
            onClick={() => onSwitchToAds()}
            className="mt-2 pt-2.5 border-t border-[var(--tov-border-hairline)] px-3 py-2 rounded-[12px] text-[12.5px] font-semibold text-[var(--tov-herb)] hover:bg-[var(--tov-herb-soft)] text-left flex items-center justify-between cursor-pointer"
          >
            <span>📢 Quảng bá món</span>
            <span>→</span>
          </button>
        )}
      </aside>

      {/* Main Content */}
      <div className="space-y-4 min-w-0">
        {/* Mobile Branch Picker + 5-Hub Pill Strip */}
        <div className="lg:hidden space-y-2.5">
          {merchantMe?.places?.length > 0 && (
            <div className="p-2.5 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--tov-text-muted)] shrink-0">Cơ sở:</span>
              <select
                value={selectedPlaceId}
                onChange={(e) => setSelectedPlaceId(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold"
              >
                {merchantMe.places.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.role_label})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {visibleHubs.map((hub) => {
              const active = currentHub?.id === hub.id;
              return (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => setView(hub.tabs[0].id)}
                  className={`px-3.5 py-2 rounded-full text-[12.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-[var(--tov-espresso)] text-white border-transparent'
                      : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                  }`}
                >
                  {hub.icon} {hub.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Horizontal Sub-tabs for Multi-Tab Hubs */}
        {currentHub && currentHub.tabs.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 border-b border-[var(--tov-border-hairline)]">
            {currentHub.tabs.map((t) => {
              const active = effectiveView === t.id;
              const pillBadge =
                t.id === 'bookings' && pendingBookingsCount > 0
                  ? pendingBookingsCount
                  : t.id === 'reviews' && reviewMeta.unanswered > 0
                    ? reviewMeta.unanswered
                    : t.id === 'menu' && outOfStockCount > 0
                      ? outOfStockCount
                      : 0;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setView(t.id)}
                  className={`px-3.5 py-2 text-[13px] whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors flex items-center gap-1.5 ${
                    active
                      ? 'border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)] font-semibold'
                      : 'border-transparent text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] font-medium'
                  }`}
                >
                  <span>{t.label}</span>
                  {pillBadge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10px] font-bold tabular-nums">
                      {pillBadge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {!hasPlaceAccess && (
          <div className="p-4 rounded-[18px] bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[13px] flex flex-wrap items-center justify-between gap-2">
            <span>Tài khoản hiện tại chưa được gán quán nào. Bạn có thể gửi yêu cầu nhận quán có sẵn hoặc đăng ký thêm quán mới bên dưới.</span>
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

        {/* ================================================================
         * HUB 1: HÔM NAY (OVERVIEW — CLEAN & FAST)
         * ================================================================ */}
        {effectiveView === 'overview' && (
          <div className="space-y-4">
            {/* Compact Live Telemetry Strip + Shift Handover + Public Storefront Preview */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${wsLive.connected ? 'bg-[var(--tov-herb)] animate-pulse' : 'bg-[var(--tov-text-muted)]'}`} />
                <span className="font-semibold text-[var(--tov-text-primary)]">
                  {wsLive.connected ? 'Trực tiếp · Đang nhận sự kiện quán' : 'Sẵn sàng đồng bộ trực tiếp'}
                </span>
                <span className="text-[var(--tov-herb)] font-semibold tabular-nums hidden sm:inline">
                  · {wsLive.updatedAt ? `Cập nhật ${new Date(wsLive.updatedAt).toLocaleTimeString('vi-VN')}` : 'Trực tuyến'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShiftSummaryOpen((v) => !v)}
                  className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                >
                  📋 {shiftSummaryOpen ? 'Ẩn chốt ca' : 'Báo cáo Chốt ca'}
                </button>
                {selectedPlaceId && (
                  <a
                    href={`/v2/places?placeId=${encodeURIComponent(selectedPlaceId)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold"
                  >
                    👁 Xem trang quán ↗
                  </a>
                )}
              </div>
            </div>

            {shiftSummaryOpen && selectedPlaceId && (
              <MerchantShiftHandoverCard
                placeId={selectedPlaceId}
                onClose={() => setShiftSummaryOpen(false)}
                toast={toast}
              />
            )}

            {/* Busy Mode & Timed Pause Hero */}
            <MerchantBusyModeCard
              place={activePlace}
              busy={busy}
              onReload={() => loadPlaceData(selectedPlaceId, analyticsDays)}
              toast={toast}
            />

            {/* Interactive Action Alerts Strip */}
            {(pendingBookingsCount > 0 || reviewMeta.unanswered > 0 || outOfStockCount > 0) && (
              <div className="flex flex-wrap items-center gap-2 p-3.5 rounded-[18px] bg-[var(--tov-brand-soft)]/55 border border-[var(--tov-brand-primary)]/20">
                <span className="text-[11.5px] font-bold uppercase tracking-[0.07em] text-[var(--tov-brand-primary)] mr-1">
                  Cần xử lý ngay:
                </span>
                {pendingBookingsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBookingFilter('pending');
                      setView('bookings');
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/30 text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                  >
                    📅 {pendingBookingsCount} đơn đặt bàn chờ duyệt →
                  </button>
                )}
                {reviewMeta.unanswered > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewFilter('unanswered');
                      setView('reviews');
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/30 text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                  >
                    💬 {reviewMeta.unanswered} đánh giá chưa trả lời →
                  </button>
                )}
                {outOfStockCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuAvailFilter('out');
                      setView('menu');
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/30 text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                  >
                    🍜 {outOfStockCount} món đang báo hết →
                  </button>
                )}
              </div>
            )}

            {/* KPIs or Staff Quick Actions */}
            {isStaff ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setView('menu')}
                  className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-left hover:border-[var(--tov-brand-primary)] cursor-pointer"
                >
                  <div className="text-[11px] font-bold uppercase text-[var(--tov-herb)]">⚡ Báo hết / Còn món</div>
                  <div className="font-editorial font-semibold text-[22px] mt-1">{menu.filter((m) => m.available).length}/{menu.length} món bán</div>
                  <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">Cập nhật ngay khi hết nguyên liệu →</div>
                </button>
                <button
                  type="button"
                  onClick={() => setView('bookings')}
                  className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-left hover:border-[var(--tov-brand-primary)] cursor-pointer"
                >
                  <div className="text-[11px] font-bold uppercase text-[var(--tov-brand-primary)]">📅 Tiếp nhận Đặt bàn</div>
                  <div className="font-editorial font-semibold text-[22px] mt-1">{bookings.length} lượt đặt</div>
                  <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">Check-in khách & ghi khách gọi điện →</div>
                </button>
                <button
                  type="button"
                  onClick={() => setView('voucher_pos')}
                  className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-left hover:border-[var(--tov-brand-primary)] cursor-pointer"
                >
                  <div className="text-[11px] font-bold uppercase text-[var(--tov-herb)]">🎟 Quầy Thu ngân QR</div>
                  <div className="font-editorial font-semibold text-[22px] mt-1">{placeVouchers.length} ưu đãi</div>
                  <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">Kiểm tra & gạch sổ Voucher →</div>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {(overview?.cards || []).map((c: any) => (
                  <div key={c.key} className="p-4 sm:p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-1.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.07em] leading-snug text-[var(--tov-text-muted)]">
                      {c.label}
                    </div>
                    <div>
                      <div className="font-editorial font-semibold text-[26px] sm:text-[28px] text-[var(--tov-text-primary)] tabular-nums leading-tight">
                        {Number(c.value || 0).toLocaleString('vi-VN')}
                      </div>
                      <div className="text-[11.5px] text-[var(--tov-herb)] mt-0.5">
                        {c.delta_pct != null ? `${c.delta_pct >= 0 ? '+' : ''}${c.delta_pct}% so với 7 ngày trước` : `Thật: ${c.real || 0}`}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 7-day trend chart */}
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
                    <div className="grid grid-cols-7 gap-2 items-end h-[120px] pt-2">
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
                                <div title={`${d.label}: ${ord} đặt món`} className="w-full rounded-t-[5px] bg-[var(--tov-herb)]" style={{ height: `${Math.max(8, ordPct)}%` }} />
                              )}
                              <div
                                title={`${d.label}: ${dir} chỉ đường`}
                                className={`w-full bg-[var(--tov-brand-primary)] ${ord > 0 ? 'rounded-b-[5px]' : 'rounded-[5px]'}`}
                                style={{ height: `${dir > 0 ? Math.max(8, dirPct) : ord > 0 ? 0 : 4}%`, opacity: total > 0 ? 1 : 0.25 }}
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

            {/* Channel breakdown & Top Dishes */}
            {overview?.channels?.items && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">
                      KÊNH CHUYỂN ĐỔI 7 NGÀY ({overview.channels.total})
                    </div>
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
                  <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">
                    TOP MÓN HÚT KHÁCH NHẤT (7 NGÀY)
                  </div>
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
          </div>
        )}

        {/* ================================================================
         * HUB 2A: ĐẶT BÀN & LỊCH TRỐNG + WALK-IN POS
         * ================================================================ */}
        {effectiveView === 'bookings' && (
          <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-editorial font-semibold text-[23px]">Đặt bàn & Lịch trống ({bookings.length})</h2>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${bookingMeta.bookable ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                  {bookingMeta.bookable ? '● Đang nhận bàn' : '○ Chưa bật đặt bàn'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {bookings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const header = 'code,date,time,customer,phone,party_size,table,status,source,note';
                      const lines = bookings.map((b: any) =>
                        [
                          b.code, b.date, b.time,
                          `"${String(b.customer?.name || '').replace(/"/g, '""')}"`,
                          `"${String(b.customer?.phone_masked || '').replace(/"/g, '""')}"`,
                          b.party_size, `"${String(b.table_label || '').replace(/"/g, '""')}"`,
                          `"${String(b.status_label || b.status).replace(/"/g, '""')}"`,
                          b.source || 'app', `"${String(b.note || '').replace(/"/g, '""')}"`,
                        ].join(',')
                      );
                      const blob = new Blob(['\uFEFF' + [header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `dat-ban-${bookingMeta.today || 'hom-nay'}.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                      toast('Đã xuất danh sách đặt bàn CSV cho lễ tân!', 'herb');
                    }}
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer"
                  >
                    ⬇ Xuất CSV
                  </button>
                )}
                {!isStaff && (
                  <button
                    type="button"
                    onClick={() => setBookingCfgOpen((v) => !v)}
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                  >
                    {bookingCfgOpen ? 'Đóng cấu hình' : '⚙ Cấu hình sức chứa'}
                  </button>
                )}
              </div>
            </div>

            {bookingCfgOpen && !isStaff && (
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
                      auto_confirm: bookingCfgForm.auto_confirm,
                      blackout_dates: bookingCfgForm.blackout_dates,
                    });
                    toast(bookingCfgForm.enabled ? 'Đã lưu cấu hình đặt bàn (sức chứa, duyệt tự động & ngày chặn)!' : 'Đã tắt nhận đặt bàn cho quán này', 'herb');
                    setBookingCfgOpen(false);
                    await loadPlaceData(selectedPlaceId, analyticsDays);
                  } catch (err) {
                    toast((err as Error).message || 'Không lưu được cấu hình đặt bàn', 'danger');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 space-y-3 text-[12.5px]"
              >
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bookingCfgForm.enabled}
                      onChange={(e) => setBookingCfgForm((p) => ({ ...p, enabled: e.target.checked }))}
                    />
                    <span>Bật tính năng Đặt bàn trực tiếp cho quán này</span>
                  </label>
                  {bookingCfgForm.enabled && (
                    <label className="flex items-center gap-2 font-semibold text-[var(--tov-herb)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bookingCfgForm.auto_confirm}
                        onChange={(e) => setBookingCfgForm((p) => ({ ...p, auto_confirm: e.target.checked }))}
                      />
                      <span>⚡ Tự động xác nhận đơn trong sức chứa (không cần duyệt tay)</span>
                    </label>
                  )}
                </div>
                {bookingCfgForm.enabled && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <label className="block space-y-0.5 min-w-0">
                        <span className="text-[11px] text-[var(--tov-text-muted)]">Bàn / khung giờ</span>
                        <input type="number" min={1} max={50} value={bookingCfgForm.tables_per_slot} onChange={(e) => setBookingCfgForm((p) => ({ ...p, tables_per_slot: e.target.value }))} className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                      </label>
                      <label className="block space-y-0.5 min-w-0">
                        <span className="text-[11px] text-[var(--tov-text-muted)]">Khách tối đa</span>
                        <input type="number" min={1} max={50} value={bookingCfgForm.max_party} onChange={(e) => setBookingCfgForm((p) => ({ ...p, max_party: e.target.value }))} className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                      </label>
                      <label className="block space-y-0.5 min-w-0">
                        <span className="text-[11px] text-[var(--tov-text-muted)]">Đặt trước (phút)</span>
                        <input type="number" min={0} max={240} value={bookingCfgForm.lead_minutes} onChange={(e) => setBookingCfgForm((p) => ({ ...p, lead_minutes: e.target.value }))} className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                      </label>
                    </div>
                    <div className="space-y-1.5 pt-1 border-t border-[var(--tov-border-hairline)]">
                      <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Ngày tạm khóa không nhận đặt bàn (Blackout dates):</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="date"
                          value={newBlackoutDate}
                          onChange={(e) => setNewBlackoutDate(e.target.value)}
                          className="px-2.5 py-1 rounded-[8px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newBlackoutDate) return;
                            setBookingCfgForm((p) => ({ ...p, blackout_dates: [...new Set([...p.blackout_dates, newBlackoutDate])].sort() }));
                            setNewBlackoutDate('');
                          }}
                          className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                        >
                          + Chặn ngày này
                        </button>
                        {bookingCfgForm.blackout_dates.map((dt) => (
                          <span key={dt} className="px-2.5 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11px] font-semibold inline-flex items-center gap-1">
                            {dt}
                            <button
                              type="button"
                              onClick={() => setBookingCfgForm((p) => ({ ...p, blackout_dates: p.blackout_dates.filter((x) => x !== dt) }))}
                              className="font-bold cursor-pointer"
                            >
                              ✕
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  </>
                )}
                <button type="submit" disabled={busy} className="px-4 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer">
                  Lưu cấu hình đặt bàn
                </button>
              </form>
            )}

            {/* Today Slot Occupancy + Walk-in / Phone Booking Form */}
            <MerchantWalkInAndSlots
              placeId={selectedPlaceId}
              slotsSummary={bookingMeta.slots_summary || []}
              todayStr={bookingMeta.today}
              onCreated={() => loadPlaceData(selectedPlaceId, analyticsDays)}
              toast={toast}
            />

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11.5px] font-semibold pb-0.5">
              {(
                [
                  ['pending', `Chờ duyệt (${pendingBookingsCount})`],
                  ['confirmed', `Đã xác nhận (${bookings.filter((b: any) => b.status === 'confirmed_instant' && b.place_status === 'confirmed').length})`],
                  ['checked_in', `Đã đến (${bookings.filter((b: any) => b.status === 'checked_in').length})`],
                  ['all', `Tất cả (${bookings.length})`],
                ] as const
              ).map(([fid, flbl]) => (
                <button
                  key={fid}
                  type="button"
                  onClick={() => setBookingFilter(fid)}
                  className={`shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full cursor-pointer ${
                    bookingFilter === fid ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                  }`}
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
                  <p className="text-[13px] text-[var(--tov-text-muted)] py-3">
                    {!bookingMeta.bookable
                      ? 'Quán chưa bật tính năng đặt bàn. Bấm "⚙ Cấu hình sức chứa" để mở nhận bàn ngay.'
                      : bookingFilter === 'pending'
                        ? 'Không có lượt đặt bàn nào đang chờ xác nhận.'
                        : 'Chưa có lượt đặt bàn nào trong mục này.'}
                  </p>
                );
              }
              const shown = showAllBookings ? list : list.slice(0, 10);
              return (
                <div className="space-y-2.5">
                  {shown.map((b: any) => (
                    <div key={b.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-[14px] min-w-0 flex flex-wrap items-center gap-1.5">
                          <span>{b.customer?.name || b.code}</span>
                          {b.customer?.phone_masked && (
                            <span className="text-[12px] font-normal text-[var(--tov-text-muted)]">({b.customer.phone_masked})</span>
                          )}
                          <span className="text-[12.5px] font-medium">· {b.party_size} khách · {b.date} {b.time}</span>
                          {b.source === 'walk_in' && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10.5px] font-bold">
                              Gọi điện / Walk-in
                            </span>
                          )}
                          {b.table_label && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-bold">
                              🪑 {b.table_label}
                            </span>
                          )}
                          {(b.customer?.past_visits || 0) >= 2 && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[10.5px] font-bold">
                              ⭐ Khách quen ({b.customer.past_visits} lần)
                            </span>
                          )}
                          {(b.customer?.past_no_shows || 0) >= 1 && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[10.5px] font-bold">
                              ⚠ Từng không đến ({b.customer.past_no_shows})
                            </span>
                          )}
                        </div>
                        <span
                          className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            b.status === 'checked_in' || b.status === 'completed'
                              ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                              : b.status === 'no_show' || b.status === 'rejected_by_place' || b.status === 'cancelled'
                                ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                                : 'bg-[var(--tov-bg-elevated)]'
                          }`}
                        >
                          {b.status_label}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">
                        Mã <strong className="font-mono">{b.code}</strong> · {b.has_baby_chair ? 'Có ghế bé · ' : ''}{b.ac_room ? 'Phòng máy lạnh · ' : ''}{b.note || 'Không có ghi chú thêm'}
                      </div>

                      {b.is_upcoming && b.place_status === 'pending' && (
                        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 pt-1">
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
                            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer"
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
                      )}

                      {b.status === 'confirmed_instant' && b.place_status === 'confirmed' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            value={tableDrafts[b.id] ?? b.table_label ?? ''}
                            onChange={(e) => setTableDrafts((p) => ({ ...p, [b.id]: e.target.value }))}
                            placeholder="Gán số bàn (vd: Bàn 5)..."
                            className="w-36 px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/merchant/bookings/${encodeURIComponent(b.id)}/check_in`, {
                                  table_label: (tableDrafts[b.id] ?? b.table_label ?? '').trim() || undefined,
                                });
                                toast(`Đã check-in khách ${b.customer?.name || b.code}!`, 'herb');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (e) {
                                toast((e as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer"
                          >
                            🪑 Khách đã đến (Check-in)
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/merchant/bookings/${encodeURIComponent(b.id)}/no_show`, {
                                  reason: 'Khách không đến đúng giờ hẹn',
                                });
                                toast('Đã đánh dấu Không đến & nhả bàn trống', 'espresso');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (e) {
                                toast((e as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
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
                            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer"
                          >
                            ✔ Hoàn tất bữa ăn
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {list.length > 10 && (
                    <button
                      type="button"
                      onClick={() => setShowAllBookings((v) => !v)}
                      className="w-full py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                    >
                      {showAllBookings ? 'Thu gọn' : `Xem tất cả ${list.length} lượt đặt bàn`}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* ================================================================
         * HUB 2B: QUẦY THU NGÂN — GẠCH SỔ VOUCHER QR + SỔ ĐỐI SOÁT CA
         * ================================================================ */}
        {effectiveView === 'voucher_pos' && (
          <div className="space-y-4">
            <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                  🎟 QUẦY THU NGÂN · QUÉT & GẠCH SỔ VOUCHER QR
                </div>
                <h2 className="font-editorial font-semibold text-[22px] mt-0.5">
                  Kiểm tra chữ ký HMAC & trừ ưu đãi trực tiếp trên hóa đơn
                </h2>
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
                  className="w-full sm:w-auto sm:flex-1 sm:min-w-[220px] px-4 py-2.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] font-mono"
                />
                <button
                  type="submit"
                  disabled={qrBusy || !qrInput.trim()}
                  className="px-5 py-2.5 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {qrBusy ? 'Đang kiểm tra...' : 'Kiểm tra QR'}
                </button>
              </form>

              {qrResult && (
                <div
                  className={`p-4 rounded-[16px] text-[13px] border space-y-2.5 ${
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
                          className="w-[160px] px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] border border-[var(--tov-border-hairline)] text-[12.5px]"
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
                              setLedgerRefreshKey((k) => k + 1);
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
            </div>

            <MerchantVoucherLedger placeId={selectedPlaceId} refreshKey={ledgerRefreshKey} toast={toast} />
          </div>
        )}

        {/* ================================================================
         * HUB 2C: ĐÁNH GIÁ GPS + HISTOGRAM + BÁO CÁO VI PHẠM
         * ================================================================ */}
        {effectiveView === 'reviews' && (
          <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-editorial font-semibold text-[23px]">Đánh giá Check-in GPS ({reviews.length})</h2>
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                  Tỷ lệ quán phản hồi: <strong className="text-[var(--tov-herb)]">{reviewMeta.response_rate_pct}%</strong>
                  {reviewMeta.unanswered > 0 ? ` · ${reviewMeta.unanswered} đánh giá chưa trả lời` : ' · Đã trả lời toàn bộ!'}
                </p>
              </div>
              <div className="flex gap-1 text-[11.5px] font-semibold">
                {(
                  [
                    ['all', 'Tất cả'],
                    ['unanswered', `Chưa trả lời (${reviewMeta.unanswered})`],
                    ['low', '≤ 3 ★'],
                  ] as const
                ).map(([rf, rl]) => (
                  <button
                    key={rf}
                    type="button"
                    onClick={() => setReviewFilter(rf)}
                    className={`px-3 py-1 rounded-full cursor-pointer ${
                      reviewFilter === rf ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                    }`}
                  >
                    {rl}
                  </button>
                ))}
              </div>
            </div>

            {/* 5★ -> 1★ Rating Histogram */}
            <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-4 p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] items-center">
              <div className="text-center sm:border-r sm:border-[var(--tov-border-hairline)] sm:pr-4">
                <div className="font-editorial font-bold text-[36px] text-[var(--tov-brand-primary)] leading-none tabular-nums">
                  {reviewMeta.avg_rating != null ? reviewMeta.avg_rating.toFixed(1) : '—'}
                </div>
                <div className="text-[12px] text-[var(--tov-text-muted)] mt-1">Điểm trung bình</div>
                <div className="text-[11px] font-semibold text-[var(--tov-herb)] mt-0.5">{reviews.length} lượt chấm sao</div>
              </div>
              <div className="space-y-1.5">
                {[5, 4, 3, 2, 1].map((star) => {
                  const cnt = reviewMeta.histogram?.[star] || 0;
                  const pct = reviews.length ? Math.round((cnt / reviews.length) * 100) : 0;
                  return (
                    <div key={star} className="flex items-center gap-2 text-[12px]">
                      <span className="w-8 font-semibold tabular-nums">{star} ★</span>
                      <div className="flex-1 h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                        <div className="h-full rounded-full bg-[var(--tov-brand-primary)]" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-12 text-right text-[11px] text-[var(--tov-text-muted)] tabular-nums">
                        {cnt} ({pct}%)
                      </span>
                    </div>
                  );
                })}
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
                  <p className="text-[13px] text-[var(--tov-text-muted)] py-3">
                    {reviews.length === 0 ? 'Chưa có đánh giá GPS nào cho quán này.' : 'Không có đánh giá nào khớp bộ lọc.'}
                  </p>
                );
              }
              return (
                <div className="space-y-2.5">
                  {(showAllReviews ? rvList : rvList.slice(0, 10)).map((rv: any) => {
                    const isReplying = openReplyId === rv.id;
                    return (
                      <div key={rv.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <span className="font-semibold text-[var(--tov-herb)]">
                            {rv.author_name} · {rv.rating} ★ {rv.verified ? '· Xác thực GPS' : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            {reviewMeta.can_reply && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setOpenReplyId(isReplying ? null : rv.id)}
                                  className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold cursor-pointer"
                                >
                                  {isReplying ? 'Đóng' : rv.reply ? 'Sửa phản hồi' : '💬 Trả lời'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    const reason = window.prompt('Nhập lý do báo cáo đánh giá này (spam, sai sự thật, ngôn từ xúc phạm):', 'Nghi đánh giá giả / không đúng sự thật');
                                    if (!reason || reason.trim().length < 3) return;
                                    setBusy(true);
                                    try {
                                      const res = await apiPost<any>(`/merchant/reviews/${encodeURIComponent(rv.id)}/report`, { reason: reason.trim() });
                                      toast(`Đã gửi phiếu báo cáo ${res.ticket_id} tới đội ngũ kiểm duyệt!`, 'herb');
                                    } catch (e) {
                                      toast((e as Error).message, 'danger');
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-full text-[11px] text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] cursor-pointer"
                                >
                                  ⚑ Báo cáo
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="text-[13.5px]">{rv.text}</div>
                        {rv.reply?.text && (
                          <div className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] flex items-start justify-between gap-2">
                            <div>
                              <strong>Quán đã phản hồi:</strong> {rv.reply.text}
                            </div>
                            {reviewMeta.can_reply && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  if (!window.confirm('Xóa phản hồi này?')) return;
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
                                className="text-[11px] text-[var(--tov-danger)] shrink-0 cursor-pointer"
                              >
                                Xóa
                              </button>
                            )}
                          </div>
                        )}
                        {isReplying && reviewMeta.can_reply && (
                          <div className="space-y-2 pt-1">
                            <div className="flex flex-wrap gap-1">
                              {[
                                'Cảm ơn bạn đã ghé quán và ủng hộ! Hẹn sớm gặp lại bạn nhé.',
                                'Quán rất xin lỗi vì trải nghiệm chưa trọn vẹn, bếp đã ghi nhận để cải thiện ngay!',
                              ].map((tpl) => (
                                <button
                                  key={tpl}
                                  type="button"
                                  onClick={() => setReplyDrafts((p) => ({ ...p, [rv.id]: tpl }))}
                                  className="px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] text-[var(--tov-text-secondary)] cursor-pointer"
                                >
                                  Mẫu: {tpl.slice(0, 28)}…
                                </button>
                              ))}
                            </div>
                            <div className="flex gap-2">
                              <input
                                value={replyDrafts[rv.id] ?? rv.reply?.text ?? ''}
                                onChange={(e) => setReplyDrafts((p) => ({ ...p, [rv.id]: e.target.value }))}
                                placeholder="Nhập lời cảm ơn hoặc phản hồi tới khách..."
                                className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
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
                                    toast('Đã gửi phản hồi lên trang quán!', 'herb');
                                    setOpenReplyId(null);
                                    await loadPlaceData(selectedPlaceId, analyticsDays);
                                  } catch (e) {
                                    toast((e as Error).message, 'danger');
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold shrink-0 cursor-pointer"
                              >
                                Gửi
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {rvList.length > 10 && (
                    <button
                      type="button"
                      onClick={() => setShowAllReviews((v) => !v)}
                      className="w-full py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                    >
                      {showAllReviews ? 'Thu gọn' : `Xem tất cả ${rvList.length} đánh giá`}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* ================================================================
         * HUB 3A: THỰC ĐƠN & BÁO HẾT (FAST 86 + BULK OPS + BESTSELLER)
         * ================================================================ */}
        {effectiveView === 'menu' && (
          <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-editorial font-semibold text-[23px]">Thực đơn & Báo hết ({menu.length} món)</h2>
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                  Đang bán {menu.filter((x) => x.available).length} · Tạm hết {outOfStockCount} · Ghim 🔥 Bán chạy để nổi bật trên trang quán.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {menu.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      try {
                        const res = await apiGet<{ csv: string }>(`/merchant/menu/export?place_id=${encodeURIComponent(selectedPlaceId)}`);
                        const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `thuc-don-${selectedPlaceId}.csv`;
                        a.click();
                        URL.revokeObjectURL(url);
                        toast('Đã xuất Thực đơn CSV thành công!', 'herb');
                      } catch (e) {
                        toast((e as Error).message || 'Không xuất được CSV', 'danger');
                      }
                    }}
                    className="px-3 py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                  >
                    ⬇ Xuất CSV
                  </button>
                )}
                {outOfStockCount > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleBulkMenu('reopen_all_out')}
                    className="px-3.5 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    ✓ Mở bán lại {outOfStockCount} món hết
                  </button>
                )}
                {!isStaff && (
                  <button
                    type="button"
                    onClick={() => setAddDishDrawerOpen((v) => !v)}
                    className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    {addDishDrawerOpen ? 'Đóng form' : '+ Thêm món mới'}
                  </button>
                )}
              </div>
            </div>

            {/* Collapsible Add Dish Drawer */}
            {addDishDrawerOpen && !isStaff && (
              <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 space-y-3">
                <div className="inline-flex p-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]">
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
                      <input value={newDishName} onChange={(e) => setNewDishName(e.target.value)} placeholder="Tên món riêng của quán *" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]" />
                      <input type="number" min={0} value={newDishPrice} onChange={(e) => setNewDishPrice(e.target.value)} placeholder="Giá bán (đ)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]" />
                      <input value={newDishCategory} onChange={(e) => setNewDishCategory(e.target.value)} placeholder="Nhóm món (Món nước, Cơm...)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]" />
                    </div>
                    <input value={newDishIngredients} onChange={(e) => setNewDishIngredients(e.target.value)} placeholder="Nguyên liệu chính cách nhau bằng dấu phẩy (vd: tôm tươi, bún, nước mắm — Lá Guard tự kiểm tra)" className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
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
                    <button type="button" disabled={busy || !newDishName.trim()} onClick={handleAddMenu} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50">
                      Gửi món mới duyệt an toàn
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Search + Availability Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Lọc nhanh món trong thực đơn quán..."
                className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px] px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <div className="w-full sm:w-auto overflow-x-auto no-scrollbar">
                <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto p-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11.5px] sm:text-[12px]">
                  {(
                    [
                      ['all', `Tất cả (${menu.length})`],
                      ['available', `Còn món (${menu.filter((x) => x.available).length})`],
                      ['out', `Tạm hết (${outOfStockCount})`],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setMenuAvailFilter(k)}
                      className={`px-2 sm:px-3 py-1 rounded-full font-semibold cursor-pointer whitespace-nowrap truncate ${menuAvailFilter === k ? 'bg-[var(--tov-espresso)] text-white' : 'text-[var(--tov-text-secondary)]'}`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Multi-Select Bulk Action Bar */}
            {selectedMenuIds.length > 0 && (
              <div className="p-3.5 rounded-[16px] bg-[var(--tov-espresso)] text-white flex flex-wrap items-center justify-between gap-2.5 text-[12px]">
                <span className="font-semibold">Đã chọn {selectedMenuIds.length} món</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" disabled={busy} onClick={() => handleBulkMenu('mark_out')} className="px-3 py-1 rounded-full bg-[var(--tov-danger)] text-white font-semibold cursor-pointer">
                    Báo tạm hết
                  </button>
                  <button type="button" disabled={busy} onClick={() => handleBulkMenu('mark_available')} className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white font-semibold cursor-pointer">
                    Mở bán lại
                  </button>
                  {!isStaff && (
                    <div className="flex items-center gap-1 bg-white/10 px-2 py-0.5 rounded-full">
                      <input
                        type="number"
                        value={bulkPriceDelta}
                        onChange={(e) => setBulkPriceDelta(e.target.value)}
                        className="w-20 bg-transparent text-white text-[12px] font-semibold outline-none text-right"
                      />
                      <select
                        value={bulkPriceMode}
                        onChange={(e) => setBulkPriceMode(e.target.value as 'vnd' | 'pct')}
                        className="bg-transparent text-white text-[11.5px] font-semibold outline-none"
                      >
                        <option value="vnd" className="text-black">đ</option>
                        <option value="pct" className="text-black">%</option>
                      </select>
                      <button type="button" disabled={busy} onClick={() => handleBulkMenu('adjust_price')} className="px-2.5 py-0.5 rounded-full bg-white text-[var(--tov-espresso)] font-bold cursor-pointer">
                        Đổi giá
                      </button>
                    </div>
                  )}
                  <button type="button" onClick={() => setSelectedMenuIds([])} className="px-2.5 py-1 rounded-full bg-white/15 cursor-pointer">
                    Bỏ chọn
                  </button>
                </div>
              </div>
            )}

            {/* Menu Rows */}
            <div className="space-y-2.5">
              {filteredMenu.map((m) => {
                const checked = selectedMenuIds.includes(m.id);
                return (
                  <div key={m.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedMenuIds((prev) => (prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id]))
                          }
                          className="mt-1 shrink-0 cursor-pointer"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[14.5px] flex flex-wrap items-center gap-1.5">
                            <span>{m.name}</span>
                            {m.is_bestseller && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10.5px] font-bold">
                                🔥 Bán chạy
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">{m.status_label}</span>
                            {m.on_recommendations && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
                                Lên gợi ý
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">
                            {formatVnd(m.price_vnd)} · {m.category}
                            {m.prep_minutes ? ` · ~${m.prep_minutes}p` : ''}
                            {m.portion_note ? ` · ${m.portion_note}` : ''} · Dị ứng:{' '}
                            {(m.allergen_tags || []).length
                              ? m.allergen_tags.map((a: string) => ALLERGY_LABEL[a] || a).join(', ')
                              : m.allergen_note || 'An toàn chuẩn hóa'}
                          </div>
                          {(m.description || (m.addons || []).length > 0) && (
                            <div className="text-[11.5px] text-[var(--tov-text-secondary)] mt-0.5 flex flex-wrap items-center gap-1.5">
                              {m.description && <span>{m.description}</span>}
                              {(m.addons || []).map((ad: any, idx: number) => (
                                <span key={idx} className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">
                                  + {ad.name} ({formatVnd(ad.price_vnd)})
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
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
                          className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer disabled:opacity-40 ${
                            m.available ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                          }`}
                        >
                          {m.available ? 'Còn món' : 'Tạm hết'}
                        </button>
                        {!isStaff && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              title="Ghim món bán chạy"
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await apiPatch(`/merchant/menu/${encodeURIComponent(m.id)}`, { is_bestseller: !m.is_bestseller });
                                  toast(m.is_bestseller ? 'Đã bỏ ghim Bán chạy' : `Đã ghim "${m.name}" là món Bán chạy!`, 'herb');
                                  await loadPlaceData(selectedPlaceId, analyticsDays);
                                } catch (e) {
                                  toast((e as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className={`px-2.5 py-1.5 rounded-full text-[11.5px] font-semibold cursor-pointer border ${
                                m.is_bestseller ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] border-[var(--tov-brand-primary)]/35' : 'border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                              }`}
                            >
                              🔥
                            </button>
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
                                        prep_minutes: m.prep_minutes ? String(m.prep_minutes) : '',
                                        portion_note: m.portion_note || '',
                                        description: m.description || '',
                                        addons_text: Array.isArray(m.addons)
                                          ? m.addons.map((a: any) => `${a.name}:${a.price_vnd}`).join(', ')
                                          : '',
                                      }
                                )
                              }
                              className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                            >
                              {editingMenu?.id === m.id ? 'Đóng' : 'Sửa'}
                            </button>
                            {onSwitchToAds && m.available && m.status !== 'pending_review' && (
                              <button
                                type="button"
                                onClick={() => onSwitchToAds({ placeId: selectedPlaceId, dishId: m.dish_id || undefined })}
                                className="px-2.5 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-semibold cursor-pointer"
                              >
                                📢 Quảng bá
                              </button>
                            )}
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
                              className="px-2.5 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] text-[var(--tov-text-secondary)] cursor-pointer"
                            >
                              {m.hidden ? 'Hiện' : 'Ẩn'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                if (!window.confirm(`Xóa món "${m.name}" khỏi thực đơn quán?`)) return;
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
                              className="px-2.5 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] text-[var(--tov-danger)] cursor-pointer"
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
                            const addons = editingMenu.addons_text
                              .split(',')
                              .map((part) => part.trim())
                              .filter(Boolean)
                              .map((part) => {
                                const [nm, pr] = part.split(':').map((x) => x.trim());
                                return { name: nm || '', price_vnd: Math.max(0, Math.round(Number(pr) || 0)) };
                              })
                              .filter((a) => a.name.length > 0);
                            await apiPatch(`/merchant/menu/${encodeURIComponent(m.id)}`, {
                              name: editingMenu.name.trim(),
                              price_vnd: Math.max(0, Math.round(Number(editingMenu.price_vnd) || 0)),
                              category: editingMenu.category.trim() || 'Món chính',
                              prep_minutes: editingMenu.prep_minutes.trim() ? Number(editingMenu.prep_minutes) : null,
                              portion_note: editingMenu.portion_note.trim(),
                              description: editingMenu.description.trim(),
                              addons,
                            });
                            toast(`Đã cập nhật chi tiết món "${editingMenu.name.trim()}"`, 'herb');
                            setEditingMenu(null);
                            await loadPlaceData(selectedPlaceId, analyticsDays);
                          } catch (err) {
                            toast((err as Error).message || 'Không cập nhật được món', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2 text-[12.5px]"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input required value={editingMenu.name} onChange={(e) => setEditingMenu({ ...editingMenu, name: e.target.value })} placeholder="Tên món" className="sm:col-span-2 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                          <input type="number" min={0} value={editingMenu.price_vnd} onChange={(e) => setEditingMenu({ ...editingMenu, price_vnd: e.target.value })} placeholder="Giá (đ)" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                          <input value={editingMenu.category} onChange={(e) => setEditingMenu({ ...editingMenu, category: e.target.value })} placeholder="Nhóm món" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input type="number" min={1} max={180} value={editingMenu.prep_minutes} onChange={(e) => setEditingMenu({ ...editingMenu, prep_minutes: e.target.value })} placeholder="Thời gian làm (phút)" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                          <input value={editingMenu.portion_note} onChange={(e) => setEditingMenu({ ...editingMenu, portion_note: e.target.value })} placeholder="Khẩu phần (vd: Tô đặc biệt 450g)" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                          <input value={editingMenu.description} onChange={(e) => setEditingMenu({ ...editingMenu, description: e.target.value })} placeholder="Mô tả ngắn món ăn..." className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            value={editingMenu.addons_text}
                            onChange={(e) => setEditingMenu({ ...editingMenu, addons_text: e.target.value })}
                            placeholder="Topping / Món thêm (vd: Thêm thịt:15000, Quẩy giòn:10000, Trứng chần:10000)"
                            className="w-full sm:w-auto sm:flex-1 sm:min-w-[220px] px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                          />
                          <button type="submit" disabled={busy} className="px-4 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold shrink-0 cursor-pointer">
                            Lưu chi tiết món
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================
         * HUB 3B: AI MENU OCR
         * ================================================================ */}
        {effectiveView === 'ocr' && (
          <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[23px]">AI Menu OCR Scanner</h2>
            <p className="text-[13px] text-[var(--tov-text-secondary)]">
              Dán văn bản bảng giá để bộ phân tích AI Menu OCR tách món, khớp mã món chuẩn & thẻ dị ứng, hoặc chạy thử mẫu ảnh Sandbox.
            </p>
            <textarea rows={4} value={ocrText} onChange={(e) => setOcrText(e.target.value)} className="w-full p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => handleRunOcr()} className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
                Phân tích văn bản bảng giá
              </button>
              <label className="px-5 py-2.5 rounded-full bg-[var(--tov-espresso)] text-white text-[13px] font-semibold cursor-pointer">
                📷 Chọn ảnh thực đơn (Sandbox)
                <input
                  type="file"
                  accept="image/*"
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleRunOcr(f.name);
                    e.target.value = '';
                  }}
                />
              </label>
              <button type="button" disabled={busy} onClick={() => handleRunOcr('bang-gia-chup-dien-thoai.jpg')} className="px-4 py-2.5 rounded-full border border-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer">
                Thử ảnh mẫu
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
                    <button type="button" disabled={busy} onClick={() => handlePublishOcr(latestScan.id)} className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer">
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

        {/* ================================================================
         * HUB 4A: KHUYẾN MÃI & MÓN ĐẶC BIỆT
         * ================================================================ */}
        {effectiveView === 'promos' && (
          <div className="space-y-4">
            <form onSubmit={handleCreatePromo} className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial font-semibold text-[23px]">Tạo Món đặc biệt & Khuyến mãi</h2>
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
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_96px] gap-2">
                      <label className="block space-y-1 min-w-0">
                        <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Đến ngày</span>
                        <input type="date" value={promoUntil} onChange={(e) => setPromoUntil(e.target.value)} className="w-full min-w-0 px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                      </label>
                      <label className="block space-y-1 min-w-0">
                        <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">% giảm</span>
                        <input type="number" min={0} max={90} value={promoDiscount} onChange={(e) => setPromoDiscount(e.target.value)} className="w-full min-w-0 px-2.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                      </label>
                    </div>
                  </>
                ) : (
                  <>
                    <label className="block space-y-1">
                      <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Giờ bắt đầu</span>
                      <input type="time" value={promoStartTime} onChange={(e) => setPromoStartTime(e.target.value)} className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Giờ kết thúc</span>
                      <input type="time" value={promoEndTime} onChange={(e) => setPromoEndTime(e.target.value)} className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                    </label>
                  </>
                )}
              </div>
              <button type="submit" disabled={busy || isStaff} className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-45">
                {promoType === 'daily_special' ? 'Gắn Món đặc biệt hôm nay' : 'Tạo khuyến mãi'}
              </button>
            </form>

            <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-editorial font-semibold text-[20px]">
                Danh sách đang lưu ({(promoData?.promotions?.length || 0) + (promoData?.specials?.length || 0)})
              </h3>
              {(promoData?.promotions?.length || 0) + (promoData?.specials?.length || 0) === 0 ? (
                <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có khuyến mãi hoặc món đặc biệt nào cho cơ sở này.</p>
              ) : (
                [...(promoData?.specials || []), ...(promoData?.promotions || [])].map((pr: any) => (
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
                      <div className="flex flex-wrap gap-1.5">
                        {pr.type === 'promotion' && !isStaff && (
                          <button type="button" disabled={busy} onClick={() => setExtendingPromo(extendingPromo?.id === pr.id ? null : { id: pr.id, valid_until: pr.valid_until || isoPlusDays(14) })} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer">
                            {extendingPromo?.id === pr.id ? 'Đóng' : 'Gia hạn'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy || isStaff}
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
                          className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${pr.active ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}
                        >
                          {pr.active ? 'Đang chạy' : 'Tạm dừng'}
                        </button>
                        <button
                          type="button"
                          disabled={busy || isStaff}
                          onClick={async () => {
                            if (!window.confirm(`Xóa ưu đãi "${pr.title}"?`)) return;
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
                          className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-danger)] cursor-pointer"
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
                        <span className="text-[var(--tov-text-muted)]">Hạn mới:</span>
                        <input type="date" required value={extendingPromo.valid_until} onChange={(e) => setExtendingPromo({ ...extendingPromo, valid_until: e.target.value })} className="px-3 py-1 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                        <button type="submit" disabled={busy} className="px-3.5 py-1 rounded-full bg-[var(--tov-brand-primary)] text-white font-semibold cursor-pointer">
                          Lưu hạn mới
                        </button>
                      </form>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================================================================
         * HUB 4B: VÍ VOUCHER TẠI QUÁN (FULL CRUD + GIFT + MAX REDEMPTIONS)
         * ================================================================ */}
        {effectiveView === 'vouchers' && (
          <div className="space-y-4">
            {canManageVouchers && (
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
                      ...(vcType === 'amount'
                        ? { discount_vnd: Number(vcValue) || 20000 }
                        : vcType === 'percent'
                          ? { percent: Number(vcValue) || 10, max_discount_vnd: Number(vcMaxDiscount) || 40000 }
                          : { gift: vcGift.trim() || 'Quà tặng kèm' }),
                      min_bill_vnd: Number(vcMinBill) || 80000,
                      max_redemptions: vcMaxRedemptions.trim() ? Number(vcMaxRedemptions) : undefined,
                      days_valid: Number(vcDays) || 30,
                    });
                    setVcCode('');
                    setVcTitle('');
                    setVcMaxRedemptions('');
                    toast('Đã phát hành Voucher mới — khách có thể lưu vào Ví QR ngay!', 'herb');
                    await loadPlaceData(selectedPlaceId, analyticsDays);
                  } catch (err) {
                    toast((err as Error).message || 'Không tạo được voucher', 'danger');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4"
              >
                <div>
                  <h2 className="font-editorial font-semibold text-[23px]">Phát hành Voucher tại quán</h2>
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                    Hỗ trợ giảm tiền cố định, giảm % kèm trần giảm tối đa, hoặc tặng món kèm, giới hạn số lượng phát hành để kiểm soát ngân sách.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
                  <input required value={vcCode} onChange={(e) => setVcCode(e.target.value)} placeholder="Mã Voucher (vd: QUANMOI20) *" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] uppercase font-mono" />
                  <input required value={vcTitle} onChange={(e) => setVcTitle(e.target.value)} placeholder="Tiêu đề ưu đãi (vd: Giảm 20k hóa đơn 100k) *" className="sm:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                  <select value={vcType} onChange={(e) => setVcType(e.target.value as 'amount' | 'percent' | 'gift')} className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                    <option value="amount">Giảm tiền cố định (VNĐ)</option>
                    <option value="percent">Giảm phần trăm (%)</option>
                    <option value="gift">Tặng món / Đồ uống kèm</option>
                  </select>
                  {vcType === 'gift' ? (
                    <input value={vcGift} onChange={(e) => setVcGift(e.target.value)} placeholder="Tên quà tặng (vd: 1 ly trà tắc)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                  ) : (
                    <input type="number" min={1} value={vcValue} onChange={(e) => setVcValue(e.target.value)} placeholder={vcType === 'amount' ? 'Số tiền giảm (đ)' : '% giảm (1-80)'} className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                  )}
                  {vcType === 'percent' ? (
                    <input type="number" min={0} value={vcMaxDiscount} onChange={(e) => setVcMaxDiscount(e.target.value)} placeholder="Giảm tối đa (VNĐ)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                  ) : (
                    <input type="number" min={0} value={vcMinBill} onChange={(e) => setVcMinBill(e.target.value)} placeholder="Hóa đơn tối thiểu (VNĐ)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12.5px] items-end">
                  {vcType === 'percent' && (
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Hóa đơn tối thiểu (VNĐ)</span>
                      <input type="number" min={0} value={vcMinBill} onChange={(e) => setVcMinBill(e.target.value)} className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                    </label>
                  )}
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Giới hạn lượt dùng (để trống = không giới hạn)</span>
                    <input type="number" min={1} value={vcMaxRedemptions} onChange={(e) => setVcMaxRedemptions(e.target.value)} placeholder="vd: 100 lượt" className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Hiệu lực (ngày)</span>
                    <input type="number" min={1} max={365} value={vcDays} onChange={(e) => setVcDays(e.target.value)} className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                  </label>
                </div>
                <button type="submit" disabled={busy} className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50">
                  + Phát hành Voucher ngay
                </button>
              </form>
            )}

            <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-editorial font-semibold text-[20px]">Voucher đang gắn với quán ({placeVouchers.length})</h3>
              {placeVouchers.length === 0 ? (
                <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có voucher nào được phát hành cho quán này.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {placeVouchers.map((v: any) => (
                    <div key={v.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-start justify-between gap-2 text-[12.5px]">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-bold text-[var(--tov-brand-primary)]">{v.code}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${v.active !== false ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                            {v.active !== false ? 'Đang mở' : 'Tạm dừng'}
                          </span>
                          {v.max_redemptions && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px] font-semibold">
                              Giới hạn {v.redeemed_count || 0}/{v.max_redemptions}
                            </span>
                          )}
                        </div>
                        <div className="font-semibold">{v.title}</div>
                        <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                          Đã lưu: <strong>{v.saved_count || 0}</strong> · Đã dùng tại quầy: <strong>{v.redeemed_count || 0}</strong> · Tổng giảm: <strong>{formatVnd(v.total_discount_vnd || 0)}</strong>
                        </div>
                      </div>
                      {canManageVouchers && (v.place_ids || []).length === 1 && (
                        <div className="flex flex-col gap-1.5 shrink-0">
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
                            className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold cursor-pointer"
                          >
                            {v.active === false ? 'Mở lại' : 'Tạm dừng'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              if (!window.confirm(`Xóa voucher "${v.code}"?`)) return;
                              setBusy(true);
                              try {
                                await apiDelete(`/merchant/vouchers/${encodeURIComponent(v.id)}`);
                                toast('Đã xóa voucher', 'espresso');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-2.5 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[11px] text-[var(--tov-danger)] font-semibold cursor-pointer"
                          >
                            Xóa
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
         * HUB 4C: BỘ QR ĐỂ BÀN (PRINTABLE STANDEE KIT)
         * ================================================================ */}
        {effectiveView === 'qr_kit' && <MerchantQrStandeeKit placeId={selectedPlaceId} toast={toast} />}

        {/* ================================================================
         * HUB 5A: HỒ SƠ & GIỜ MỞ CỬA 7 NGÀY (TIME PICKERS) + PHOTOS
         * ================================================================ */}
        {effectiveView === 'profile' && (
          <div className="space-y-4">
            <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
              <div>
                <h2 className="font-editorial font-semibold text-[23px]">Hồ sơ Quán & Lịch mở cửa 7 ngày</h2>
                <p className="text-[13px] text-[var(--tov-text-muted)] mt-0.5">
                  Lịch mở cửa quán đã xác minh có hiệu lực ngay lập tức. Thay đổi tên hoặc địa chỉ sẽ chuyển hàng đợi kiểm duyệt xác minh.
                </p>
              </div>
              {placeDetail?.pending_change && (
                <div className="p-3.5 rounded-[14px] bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[12.5px]">
                  <strong>Đang chờ xác minh thay đổi:</strong> {placeDetail.pending_change.note}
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
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Link GrabFood</span>
                  <input value={grabLink} onChange={(e) => setGrabLink(e.target.value)} placeholder="https://food.grab.com/..." className="mt-1 w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Link ShopeeFood</span>
                  <input value={shopeeLink} onChange={(e) => setShopeeLink(e.target.value)} placeholder="https://shopeefood.vn/..." className="mt-1 w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Link Xanh SM Ngon</span>
                  <input value={xanhsmLink} onChange={(e) => setXanhsmLink(e.target.value)} placeholder="https://xanhsm.com/..." className="mt-1 w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Link BeFood</span>
                  <input value={befoodLink} onChange={(e) => setBefoodLink(e.target.value)} placeholder="https://be.com.vn/..." className="mt-1 w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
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

              {/* Time-picker 7-day schedule */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--tov-border-hairline)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                    Lịch hoạt động 7 ngày (Ca 1 & Ca 2 tùy chọn)
                  </div>
                  {!isStaff && (
                    <button
                      type="button"
                      onClick={() => {
                        const first = schedule[0];
                        if (!first) return;
                        setSchedule((prev) =>
                          prev.map((x) => ({
                            ...x,
                            open: first.open,
                            s1Start: first.s1Start,
                            s1End: first.s1End,
                            hasShift2: first.hasShift2,
                            s2Start: first.s2Start,
                            s2End: first.s2End,
                          }))
                        );
                        toast('Đã áp dụng giờ Thứ 2 cho cả 7 ngày!', 'herb');
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                    >
                      Áp dụng Thứ 2 → Cả tuần
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {schedule.map((row, idx) => (
                    <div key={row.key} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-[116px]">
                        <button
                          type="button"
                          disabled={isStaff}
                          onClick={() => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, open: !x.open } : x)))}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${row.open ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}
                        >
                          {row.open ? 'Mở' : 'Nghỉ'}
                        </button>
                        <span className="font-semibold text-[13px]">{row.day}</span>
                      </div>

                      {row.open ? (
                        <div className="flex flex-wrap items-center gap-2 text-[12px] w-full sm:w-auto">
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 w-full sm:w-auto">
                            <span className="text-[11px] text-[var(--tov-text-muted)] shrink-0">Ca 1:</span>
                            <input
                              type="time"
                              disabled={isStaff}
                              value={row.s1Start}
                              onChange={(e) => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, s1Start: e.target.value } : x)))}
                              className="flex-1 sm:flex-none min-w-0 px-1.5 sm:px-2 py-1 rounded-[8px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                            />
                            <span className="shrink-0">–</span>
                            <input
                              type="time"
                              disabled={isStaff}
                              value={row.s1End}
                              onChange={(e) => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, s1End: e.target.value } : x)))}
                              className="flex-1 sm:flex-none min-w-0 px-1.5 sm:px-2 py-1 rounded-[8px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                            />
                          </div>

                          {row.hasShift2 ? (
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 w-full sm:w-auto">
                              <span className="text-[11px] text-[var(--tov-text-muted)] shrink-0">Ca 2:</span>
                              <input
                                type="time"
                                disabled={isStaff}
                                value={row.s2Start}
                                onChange={(e) => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, s2Start: e.target.value } : x)))}
                                className="flex-1 sm:flex-none min-w-0 px-1.5 sm:px-2 py-1 rounded-[8px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                              />
                              <span className="shrink-0">–</span>
                              <input
                                type="time"
                                disabled={isStaff}
                                value={row.s2End}
                                onChange={(e) => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, s2End: e.target.value } : x)))}
                                className="flex-1 sm:flex-none min-w-0 px-1.5 sm:px-2 py-1 rounded-[8px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]"
                              />
                              <button
                                type="button"
                                disabled={isStaff}
                                onClick={() => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, hasShift2: false } : x)))}
                                className="text-[11px] text-[var(--tov-danger)] px-1.5 shrink-0 cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isStaff}
                              onClick={() => setSchedule((p) => p.map((x, i) => (i === idx ? { ...x, hasShift2: true } : x)))}
                              className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-secondary)] cursor-pointer"
                            >
                              + Thêm Ca 2
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[12px] text-[var(--tov-text-muted)]">Quán nghỉ ngày này</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {!isStaff && (
                <button type="button" disabled={busy} onClick={handleSaveProfile} className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50">
                  Lưu hồ sơ & lịch mở cửa 7 ngày
                </button>
              )}
            </div>

            {/* Holiday / Special Date Closures */}
            <MerchantHolidayClosuresCard
              placeId={selectedPlaceId}
              overrides={placeDetail?.hours_overrides || {}}
              disabled={isStaff}
              onSaved={() => loadPlaceData(selectedPlaceId, analyticsDays)}
              toast={toast}
            />

            {/* Place Photos */}
            <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial font-semibold text-[20px]">Thư viện ảnh quán ({photos.length}/6)</h3>
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Ảnh tự động tối ưu kích thước và chờ duyệt quyền sử dụng trước khi hiển thị công khai.</p>
                </div>
                {!isStaff && (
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
              {!isStaff && (
                <label className="flex items-start gap-2 text-[12px] text-[var(--tov-text-secondary)] cursor-pointer">
                  <input type="checkbox" checked={photoRightsConfirmed} onChange={(e) => setPhotoRightsConfirmed(e.target.checked)} className="mt-0.5" />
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
                          {!isStaff && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                if (!window.confirm('Xóa ảnh này khỏi thư viện quán?')) return;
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
                              className="text-[var(--tov-danger)] font-semibold cursor-pointer"
                            >
                              Xóa
                            </button>
                          )}
                        </div>
                        {ph.reject_reason && <div className="text-[10.5px] text-[var(--tov-danger)] line-clamp-2">Lý do: {ph.reject_reason}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
         * HUB 5B: CHI NHÁNH + NHẬN QUÁN + ĐĂNG KÝ QUÁN MỚI
         * ================================================================ */}
        {effectiveView === 'branches' && (
          <div className="space-y-5">
            {branches.length > 0 && (
              <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <h2 className="font-editorial font-semibold text-[23px]">Hệ thống Chi nhánh đang quản lý ({branches.length})</h2>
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
                            onClick={() => {
                              setSelectedPlaceId(b.id);
                              toast(`Đã chuyển sang quản lý ${b.name}`, 'herb');
                            }}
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
                          {b.is_open === false && b.paused_by_merchant === false ? 'Tạm khóa' : b.is_open !== false ? 'Đang mở' : 'Tạm đóng'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Claim Existing Place */}
            <form onSubmit={handleSubmitClaim} className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                  XÁC MINH QUYỀN CHỦ QUÁN CÓ SẴN
                </div>
                <h3 className="font-editorial font-semibold text-[22px] mt-0.5">Nhận quyền quản lý quán trên danh mục</h3>
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                  Cung cấp ít nhất 1 bằng chứng hợp lệ (SĐT quán, số GPKD/ATTP hoặc link ảnh mặt tiền) để đội ngũ xác minh.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input value={claimSearch} onChange={(e) => setClaimSearch(e.target.value)} placeholder="Tìm tên quán hoặc địa chỉ..." className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                <select value={claimPlaceId} onChange={(e) => setClaimPlaceId(e.target.value)} className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                  {claimable.length === 0 && <option value="">{claimSearch.trim() ? 'Không tìm thấy quán khớp' : 'Chưa có quán khả dụng'}</option>}
                  {claimable.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.address} {p.my_claim_status ? `[${p.my_claim_status}]` : p.has_owner ? '(Đã có chủ)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input required value={claimContact} onChange={(e) => setClaimContact(e.target.value)} placeholder="Họ tên người liên hệ *" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                <select value={claimRole} onChange={(e) => setClaimRole(e.target.value as 'owner' | 'manager' | 'family')} className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                  <option value="owner">Chủ quán</option>
                  <option value="manager">Quản lý quán</option>
                  <option value="family">Người nhà chủ quán</option>
                </select>
                <input value={claimPhone} onChange={(e) => setClaimPhone(e.target.value)} placeholder="SĐT của quán (bằng chứng 1)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input value={claimLicense} onChange={(e) => setClaimLicense(e.target.value)} placeholder="Số GPKD / ATTP (bằng chứng 2)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                <input value={claimLink} onChange={(e) => setClaimLink(e.target.value)} placeholder="Link https ảnh mặt tiền / giấy tờ (bằng chứng 3)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              </div>
              <input value={claimNote} onChange={(e) => setClaimNote(e.target.value)} placeholder="Ghi chú thêm cho đội vận hành..." className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              <button type="submit" disabled={busy || !claimPlaceId} className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-40">
                Gửi hồ sơ nhận quán
              </button>
            </form>

            {claims.length > 0 && (
              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
                <h4 className="font-editorial font-semibold text-[18px]">Yêu cầu nhận quán của bạn ({claims.length})</h4>
                {claims.map((c) => (
                  <div key={c.id} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div>
                      <div className="font-semibold">{c.place_name}</div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">{c.status_label} · {c.verification}</div>
                    </div>
                    {c.status === 'pending_review' && (
                      <button type="button" disabled={busy} onClick={() => handleWithdrawClaim(c.id)} className="px-3 py-1 rounded-full border border-[var(--tov-danger)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer">
                        Rút yêu cầu
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Self-Serve Register Brand New Restaurant */}
            <MerchantRegisterPlaceCard toast={toast} />
          </div>
        )}

        {/* ================================================================
         * HUB 5C: NHÂN SỰ & PHÂN QUYỀN
         * ================================================================ */}
        {effectiveView === 'staff' && (
          <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[23px]">Nhân sự & Phân quyền ({staffData?.staff?.length || 0})</h2>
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
                    <option value="staff">Nhân viên (Báo hết, Đặt bàn, POS)</option>
                    <option value="manager">Quản lý (Thực đơn, OCR, Thống kê)</option>
                  </select>
                  <button type="submit" disabled={busy} className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer">
                    + Mời nhân sự
                  </button>
                </div>
                {branches.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px]">
                    <span className="text-[var(--tov-text-muted)] font-semibold">Phân công chi nhánh:</span>
                    {branches.map((br) => {
                      const on = newStaffPlaces.length ? newStaffPlaces.includes(br.id) : br.id === selectedPlaceId;
                      return (
                        <label key={br.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => {
                              setNewStaffPlaces((prev) => {
                                const base = prev.length ? prev : [selectedPlaceId];
                                return base.includes(br.id) ? base.filter((x) => x !== br.id) : [...base, br.id];
                              });
                            }}
                          />
                          <span>{br.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </form>
            )}

            <div className="space-y-2.5">
              {(staffData?.staff || []).map((s: any) => {
                const draftVal = staffTitleDrafts[s.id] ?? s.title ?? '';
                const titleChanged = staffTitleDrafts[s.id] !== undefined && draftVal.trim() !== (s.title || '');
                return (
                  <div key={s.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2.5">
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
                          value={draftVal}
                          onChange={(e) => setStaffTitleDrafts((p) => ({ ...p, [s.id]: e.target.value }))}
                          placeholder="Chức danh..."
                          className="w-32 px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                        />
                        {titleChanged && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPatch(`/merchant/staff/${encodeURIComponent(s.id)}`, { title: draftVal.trim() });
                                toast('Đã lưu chức danh nhân sự', 'herb');
                                await loadPlaceData(selectedPlaceId, analyticsDays);
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-2.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Lưu
                          </button>
                        )}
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
                            if (!window.confirm(`Thu hồi quyền nhân sự "${s.name}"?`)) return;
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
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================
         * HUB 5D: THỐNG KÊ THỰC TẾ & CSV
         * ================================================================ */}
        {effectiveView === 'analytics' && (
          <div className="space-y-4">
            <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial font-semibold text-[23px]">Thống kê Thực tế Quán ({analyticsDays} ngày)</h2>
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Số liệu thật 100%: lượt xem quán, gợi ý, lưu món, đặt bàn, chỉ đường.</p>
                </div>
                <div className="inline-flex p-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]">
                  {([7, 30] as const).map((d) => (
                    <button key={d} type="button" onClick={() => setAnalyticsDays(d)} className={`px-3.5 py-1 rounded-full font-semibold cursor-pointer ${analyticsDays === d ? 'bg-[var(--tov-espresso)] text-white' : ''}`}>
                      {d} ngày
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-[13px]">
                {[
                  ['Lượt mở trang quán', realStats?.totals?.views ?? 0],
                  ['Hiện trong gợi ý', realStats?.totals?.impressions ?? 0],
                  ['Lượt lưu món', realStats?.totals?.saves ?? 0],
                  ['Lượt đặt bàn', realStats?.totals?.bookings ?? 0],
                  ['Chỉ đường & Đặt món', (realStats?.totals?.directions ?? 0) + (realStats?.totals?.orders ?? 0)],
                  ['Gọi điện tới quán', realStats?.totals?.calls ?? 0],
                ].map(([lbl, val]) => (
                  <div key={String(lbl)} className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                    <div className="text-[10.5px] font-semibold uppercase text-[var(--tov-text-muted)]">{lbl}</div>
                    <div className="font-editorial font-semibold text-[22px] mt-1 tabular-nums">{val}</div>
                  </div>
                ))}
              </div>

              {/* Booking Status Breakdown */}
              {realStats?.bookings_by_status && (
                <div className="flex flex-wrap gap-2 text-[11.5px] font-semibold">
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)]">Giữ chỗ: {realStats.bookings_by_status.kept ?? 0}</span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]">Check-in: {realStats.bookings_by_status.checked_in ?? 0}</span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]">Hoàn tất: {realStats.bookings_by_status.completed ?? 0}</span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]">Không đến: {realStats.bookings_by_status.no_show ?? 0}</span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]">Huỷ/Từ chối: {(realStats.bookings_by_status.cancelled ?? 0) + (realStats.bookings_by_status.rejected ?? 0)}</span>
                </div>
              )}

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
                            <div title={`${d.date}: ${tot} tương tác`} className="w-full max-w-[26px] rounded-t-[5px] bg-[var(--tov-herb)]" style={{ height: `${tot > 0 ? Math.max(10, hPct) : 5}%`, opacity: tot > 0 ? 1 : 0.2 }} />
                            <span className="text-[9.5px] text-[var(--tov-text-muted)] truncate">{String(d.date || '').slice(5)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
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
        {/* ================================================================
         * HUB 5E: NHẬT KÝ HOẠT ĐỘNG & HỖ TRỢ ĐỐI TÁC
         * ================================================================ */}
        {effectiveView === 'activity' && (
          <MerchantActivityAndTicketsPanel placeId={selectedPlaceId} toast={toast} />
        )}
      </div>
    </div>
  );
}
