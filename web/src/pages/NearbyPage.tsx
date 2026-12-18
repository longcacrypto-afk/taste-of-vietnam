import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, formatDistance, formatVnd, Place, trackEvent } from '../lib/api';
import { getDishImage, handleFoodImgError } from '../lib/imageMap';
import { shareOrCopy } from '../lib/share';
import { VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';
import { RealPlaceMap } from '../components/RealPlaceMap';

interface NearbyPageProps {
  initialPlaceId?: string;
  onNavigate: (r: RouteId, extra?: { dishId?: string; placeId?: string; prompt?: string; tab?: string }) => void;
}

interface PlaceReview {
  id: string;
  author_name: string;
  rating: number;
  text: string;
  badge?: string;
  distance_m?: number;
  visited_at?: string;
  is_demo?: boolean;
  is_mine?: boolean;
  reply?: { text: string; label?: string } | null;
}

interface PlaceItem extends Omit<Place, 'open_status'> {
  is_verified?: boolean;
  is_demo?: boolean;
  is_open_override?: boolean;
  is_currently_open?: boolean;
  open_status?: string | { status?: string; label?: string; open?: boolean };
  open_hour?: number;
  close_hour?: number;
  review_count?: number;
  allergy_hidden_count?: number;
  phone?: string;
  crowd_level?: 'normal' | 'busy' | 'very_busy';
  prep_wait_minutes?: number;
  links?: { grabfood?: string; shopeefood?: string; maps?: string };
  menu?: Array<{ dish_id: string; name: string; price?: number; available?: boolean; is_bestseller?: boolean }>;
}

const FILTERS = [
  { id: 'all', label: 'Tất cả quán' },
  { id: 'open', label: 'Đang mở' },
  { id: 'saved', label: '♥ Đã lưu' },
  { id: 'ac', label: 'Có máy lạnh' },
  { id: 'top', label: 'Đánh giá ≥ 4.6' },
] as const;

const RADII = [
  { m: 1500, label: '1.5km' },
  { m: 3000, label: '3km' },
  { m: 5000, label: '5km' },
  { m: 10000, label: '10km' },
] as const;

export function NearbyPage({ initialPlaceId, onNavigate }: NearbyPageProps) {
  const { toast, confirm } = useAppUi();
  const [places, setPlaces] = useState<PlaceItem[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [radiusM, setRadiusM] = useState<number>(3000);
  const [mapMode, setMapMode] = useState<'nearby' | 'food_map'>('nearby');
  const [foodMapItems, setFoodMapItems] = useState<Array<{ place_id: string; name: string; lat: number | null; lng: number | null; visits: number; orders: number; bookings: number; liked: boolean; last_at?: string | null; distance_m?: number | null }>>([]);
  const [foodMapLoading, setFoodMapLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileView, setMobileView] = useState<'list' | 'map'>(initialPlaceId ? 'map' : 'list');
  const [selectedId, setSelectedId] = useState<string | null>(initialPlaceId || null);
  const [loading, setLoading] = useState(true);
  const [savedPlaceIds, setSavedPlaceIds] = useState<Set<string>>(new Set());
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLabel, setGeoLabel] = useState<string | null>(null);
  const [mapCenterLabel, setMapCenterLabel] = useState<string>('Khu vực hiện tại');
  const [showAllMenu, setShowAllMenu] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<'closed' | 'wrong_price' | 'wrong_location' | 'wrong_menu' | 'other'>('closed');
  const [reportEvidence, setReportEvidence] = useState('');
  const [reportMsg, setReportMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (initialPlaceId) setSelectedId(initialPlaceId);
  }, [initialPlaceId]);

  const isPlaceOpen = (p: PlaceItem) => {
    if (typeof p.is_currently_open === 'boolean') return p.is_currently_open;
    if (p.is_open_override === false) return false;
    if (typeof p.open_status === 'string') return p.open_status !== 'closed';
    if (p.open_status && typeof p.open_status === 'object') {
      if (typeof p.open_status.open === 'boolean') return p.open_status.open;
      return p.open_status.status !== 'closed';
    }
    return true;
  };

  const openStatusLabel = (p: PlaceItem) => {
    if (p.open_status && typeof p.open_status === 'object' && p.open_status.label) return p.open_status.label;
    return isPlaceOpen(p) ? 'Đang mở' : 'Tạm nghỉ';
  };

  const REPORT_OPTIONS: Array<{ code: 'closed' | 'wrong_price' | 'wrong_location' | 'wrong_menu' | 'other'; label: string }> = [
    { code: 'closed', label: 'Quán tạm đóng cửa hôm nay' },
    { code: 'wrong_price', label: 'Giá thực tế khác thực đơn' },
    { code: 'wrong_location', label: 'Sai vị trí bản đồ' },
    { code: 'wrong_menu', label: 'Hết món chính / Sai thực đơn' },
    { code: 'other', label: 'Thông tin khác (giờ mở cửa, SĐT...)' },
  ];

  const trackPlaceRedirect = (provider: 'maps' | 'grabfood' | 'shopeefood' | 'call') => {
    if (!selected) return;
    const pid = selected.id || selected.place_id || '';
    const dishId = selected.menu?.[0]?.dish_id;
    const partner = provider === 'call' ? 'phone' : provider;
    trackEvent(
      provider === 'maps' ? 'direction_click' : provider === 'call' ? 'call_click' : 'order_click',
      { place_id: pid, ...(dishId ? { dish_id: dishId } : {}), partner }
    );
    apiPost('/orders/redirect', {
      place_id: pid,
      ...(dishId ? { dish_id: dishId } : {}),
      partner,
    }).catch(() => {});
  };

  const [placeReviews, setPlaceReviews] = useState<PlaceReview[]>([]);
  const [placeAvgRating, setPlaceAvgRating] = useState<number | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const submitPlaceReport = async () => {
    if (!selected) return;
    const lbl = REPORT_OPTIONS.find((r) => r.code === reportReason)?.label || reportReason;
    const ev = reportEvidence.trim() || lbl;
    try {
      await apiPost(`/places/${encodeURIComponent(selected.id || selected.place_id || '')}/reports`, {
        reason: reportReason,
        evidence: ev,
      });
      trackEvent('report_issue', { place_id: selected.id || selected.place_id, reason: reportReason });
      setReportMsg({ ok: true, text: `Đã gửi báo cáo "${lbl}" cho đội ngũ kiểm duyệt Admin.` });
      setReportEvidence('');
      toast('Đã gửi báo cáo xác minh quán', 'herb');
      setReportOpen(false);
    } catch (err) {
      setReportMsg({ ok: false, text: (err as Error).message || 'Không gửi được báo cáo lúc này.' });
    }
  };

  const loadPlaces = useCallback(
    (lat?: number, lng?: number, rad = radiusM, openOnly = filter === 'open') => {
      setLoading(true);
      const params = new URLSearchParams({ limit: '40', radius_m: String(rad) });
      if (!openOnly) params.set('open_only', 'false');
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        params.set('lat', String(lat));
        params.set('lng', String(lng));
      }
      apiGet<{ items?: PlaceItem[]; places?: PlaceItem[]; center?: { lat?: number; lng?: number; radius_m?: number } | null }>(
        `/places?${params.toString()}`
      )
        .then((res) => {
          const list = res.items || res.places || [];
          setPlaces(list);
          if (res.center && Number.isFinite(res.center.lat) && Number.isFinite(res.center.lng)) {
            setMapCenterLabel(`${Number(res.center.lat).toFixed(3)}, ${Number(res.center.lng).toFixed(3)}`);
          } else {
            setMapCenterLabel('Biên Hòa · Trung tâm');
          }
          if (list[0]) setSelectedId((cur) => cur || list[0].id || list[0].place_id || null);
        })
        .catch((err) => {
          toast((err as Error).message || 'Không tải được danh sách quán quanh bạn', 'danger');
        })
        .finally(() => setLoading(false));
    },
    [radiusM, filter, toast]
  );

  useEffect(() => {
    loadPlaces(geoCoords?.lat, geoCoords?.lng, radiusM, filter === 'open');
  }, [loadPlaces, geoCoords, radiusM, filter]);

  useEffect(() => {
    apiGet<{ place_ids?: string[]; items?: Array<{ id?: string; place_id?: string }> }>('/me/saved-places')
      .then((res) => {
        const ids = res.place_ids || (res.items || []).map((x) => x.id || x.place_id || '').filter(Boolean);
        setSavedPlaceIds(new Set(ids));
      })
      .catch(() => {});
  }, []);

  const toggleSavePlace = async (pid: string, name?: string) => {
    if (!pid) return;
    const isSaved = savedPlaceIds.has(pid);
    setSavedPlaceIds((prev) => {
      const next = new Set(prev);
      if (isSaved) next.delete(pid);
      else next.add(pid);
      return next;
    });
    try {
      if (isSaved) {
        await apiDelete(`/me/saved-places/${encodeURIComponent(pid)}`);
        toast(`Đã bỏ lưu ${name || 'quán ăn'}`, 'espresso');
      } else {
        await apiPost('/me/saved-places', { place_id: pid });
        toast(`Đã lưu ${name || 'quán ăn'} vào Quán yêu thích`, 'herb');
      }
    } catch (err) {
      setSavedPlaceIds((prev) => {
        const next = new Set(prev);
        if (isSaved) next.add(pid);
        else next.delete(pid);
        return next;
      });
      toast((err as Error).message || 'Không cập nhật được quán đã lưu', 'danger');
    }
  };

  useEffect(() => {
    if (mapMode !== 'food_map') return;
    setFoodMapLoading(true);
    apiGet<{ items?: typeof foodMapItems; places?: typeof foodMapItems }>('/me/food-map')
      .then((res) => setFoodMapItems(res.items || res.places || []))
      .catch(() => setFoodMapItems([]))
      .finally(() => setFoodMapLoading(false));
  }, [mapMode]);

  const requestMyGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast('Trình duyệt không hỗ trợ định vị GPS.', 'espresso');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setGeoCoords({ lat, lng });
        setGeoLabel(`${lat}, ${lng}`);
        toast('Đã cập nhật danh sách quán theo vị trí GPS của bạn!', 'herb');
      },
      () => {
        toast('Bạn chưa cấp quyền GPS — đang giữ khu vực mặc định.', 'espresso');
      },
      { timeout: 8000 }
    );
  };

  const filtered = useMemo(() => {
    const norm = (s: string) =>
      s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    const q = norm(searchQuery.trim());
    return places.filter((p) => {
      const pid = p.id || p.place_id || '';
      if (filter === 'open' && !isPlaceOpen(p)) return false;
      if (filter === 'saved' && !savedPlaceIds.has(pid)) return false;
      if (filter === 'ac' && !p.has_ac) return false;
      if (filter === 'top' && (p.rating || 0) < 4.6) return false;
      if (q) {
        const hay = norm(`${p.name || ''} ${p.address || ''}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [places, filter, searchQuery, savedPlaceIds]);

  const [deepLinkedPlace, setDeepLinkedPlace] = useState<PlaceItem | null>(null);

  useEffect(() => {
    if (!selectedId) {
      setDeepLinkedPlace(null);
      return;
    }
    const foundInAll = places.find((p) => (p.id || p.place_id) === selectedId);
    if (foundInAll) {
      setDeepLinkedPlace(null);
      return;
    }
    apiGet<PlaceItem>(`/places/${encodeURIComponent(selectedId)}`)
      .then((res) => {
        if (res && (res.id || res.place_id)) setDeepLinkedPlace(res);
      })
      .catch(() => setDeepLinkedPlace(null));
  }, [selectedId, places]);

  const selected = useMemo(() => {
    const inFiltered = filtered.find((p) => (p.id || p.place_id) === selectedId);
    if (inFiltered) return inFiltered;
    if (selectedId) {
      const inAll = places.find((p) => (p.id || p.place_id) === selectedId);
      if (inAll) return inAll;
      if (deepLinkedPlace && (deepLinkedPlace.id || deepLinkedPlace.place_id) === selectedId) return deepLinkedPlace;
    }
    return filtered[0] || null;
  }, [filtered, places, selectedId, deepLinkedPlace]);

  const loadSelectedReviews = useCallback(async (pid: string) => {
    setReviewsLoading(true);
    try {
      const res = await apiGet<{ items?: PlaceReview[]; avg_rating?: number | null }>(
        `/places/${encodeURIComponent(pid)}/reviews`
      );
      setPlaceReviews(res.items || []);
      setPlaceAvgRating(res.avg_rating ?? null);
    } catch {
      setPlaceReviews([]);
      setPlaceAvgRating(null);
    } finally {
      setReviewsLoading(false);
    }
  }, []);

  useEffect(() => {
    const pid = selected?.id || selected?.place_id;
    setReviewFeedback(null);
    setReviewFormOpen(false);
    if (pid) {
      trackEvent('place_view', { place_id: pid });
      loadSelectedReviews(pid);
    }
  }, [selected?.id, selected?.place_id, loadSelectedReviews]);

  const submitInlineReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const pid = selected.id || selected.place_id || '';
    if (reviewText.trim().length < 3) {
      setReviewFeedback({ type: 'err', text: 'Nội dung đánh giá tối thiểu 3 ký tự.' });
      return;
    }
    setReviewBusy(true);
    setReviewFeedback(null);
    try {
      let coords = geoCoords;
      if (!coords && navigator.geolocation) {
        coords = await new Promise<{ lat: number; lng: number } | null>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            () => resolve(null),
            { enableHighAccuracy: true, timeout: 4000 }
          );
        });
        if (coords) {
          setGeoCoords(coords);
          setGeoLabel(`${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)}`);
        }
      }
      if (!coords) {
        setReviewFeedback({
          type: 'err',
          text: 'Cần bật quyền vị trí GPS trên trình duyệt (trong bán kính 500m quanh quán) để gửi đánh giá xác thực đã ghé quán.',
        });
        return;
      }
      await apiPost(`/places/${encodeURIComponent(pid)}/reviews`, {
        lat: coords.lat,
        lng: coords.lng,
        rating: reviewRating,
        text: reviewText.trim(),
      });
      setReviewText('');
      setReviewFormOpen(false);
      setReviewFeedback({ type: 'ok', text: `Đã đăng đánh giá ${reviewRating} ★ cho ${selected.name}!` });
      toast(`Đã gửi đánh giá ${reviewRating} ★ cho ${selected.name}`, 'herb');
      await loadSelectedReviews(pid);
    } catch (err) {
      setReviewFeedback({ type: 'err', text: (err as Error).message || 'Không thể gửi đánh giá lúc này.' });
    } finally {
      setReviewBusy(false);
    }
  };

  const mapPoints = useMemo(() => {
    if (mapMode === 'food_map') {
      return foodMapItems
        .filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
        .map((p) => ({
          id: p.place_id,
          name: `${p.name} (${p.visits + p.orders + p.bookings} lượt)`,
          address: [
            p.visits ? `${p.visits} lần ăn` : null,
            p.orders ? `${p.orders} đơn đặt` : null,
            p.bookings ? `${p.bookings} đặt bàn` : null,
            p.liked ? '♥ Đã thích' : null,
          ]
            .filter(Boolean)
            .join(' · '),
          lat: Number(p.lat),
          lng: Number(p.lng),
          priceVnd: null,
          rating: null,
          distanceM: p.distance_m ?? null,
          isOpen: true,
        }));
    }
    return filtered
      .filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
      .map((p) => ({
        id: p.id || p.place_id || p.name,
        name: p.name,
        address: p.address,
        lat: Number(p.lat),
        lng: Number(p.lng),
        priceVnd: p.menu?.[0]?.price || p.dish_price_vnd || p.ref_price || null,
        rating: p.rating ?? null,
        distanceM: p.distance_m ?? null,
        isOpen: isPlaceOpen(p),
      }));
  }, [filtered, mapMode, foodMapItems]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-8 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      {/* Page Header — Desktop full editorial, Mobile compact single-row action bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 lg:gap-4 pb-3.5 lg:pb-6 border-b border-[var(--tov-border-hairline)]">
        <div className="hidden lg:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            BẢN ĐỒ QUÁN XÁC MINH · BIÊN HÒA
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] tracking-[-0.6px] text-[var(--tov-text-primary)] mt-1">
            Quán ngon quanh bạn
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1.5">
            Chỉ hiển thị quán đã xác minh, không tạm dừng và có thực đơn minh bạch trong bán kính {(radiusM / 1000).toFixed(radiusM % 1000 === 0 ? 0 : 1)}km.
          </p>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar lg:flex-wrap pb-0.5 lg:pb-0">
          <div className="inline-flex shrink-0 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
            <button
              type="button"
              onClick={() => setMapMode('nearby')}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
                mapMode === 'nearby' ? 'bg-[var(--tov-espresso)] text-white' : 'text-[var(--tov-text-secondary)]'
              }`}
            >
              📍 Quán quanh tôi
            </button>
            <button
              type="button"
              onClick={() => { setMapMode('food_map'); setMobileView('map'); }}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
                mapMode === 'food_map' ? 'bg-[var(--tov-herb)] text-white' : 'text-[var(--tov-text-secondary)]'
              }`}
            >
              🗺 Đã ăn của tôi
            </button>
          </div>
          <button
            type="button"
            onClick={requestMyGps}
            className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
          >
            <VnIcon name="pin" className="w-3.5 h-3.5" />
            <span>{geoLabel ? `GPS: ${geoLabel}` : 'Vị trí tôi'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('booking')}
            className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
          >
            <VnIcon name="calendar" className="w-3.5 h-3.5" />
            <span>Đặt bàn</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('community', { tab: 'reviews' })}
            className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] text-[12px] font-semibold cursor-pointer hover:border-[var(--tov-brand-primary)] transition-colors"
          >
            <span>+ Quán mới</span>
          </button>
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[12px] font-semibold text-[var(--tov-text-secondary)] cursor-pointer transition-colors"
          >
            <span>Báo sai</span>
          </button>
        </div>

        {/* Native Mobile Segmented Switch: List vs Map & Detail */}
        <div className="lg:hidden grid grid-cols-2 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
          <button
            type="button"
            onClick={() => setMobileView('list')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileView === 'list' ? 'bg-[var(--tov-espresso)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            📋 Danh sách ({filtered.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileView('map')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileView === 'map' ? 'bg-[var(--tov-brand-primary)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            🗺 Bản đồ & Chi tiết
          </button>
        </div>
      </div>

      {/* Search Bar & Filter Pills (Figma Make Places Toolbar in Mobbin v3 Style) */}
      <div className="mt-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-full lg:max-w-[440px]">
          <VnIcon
            name="search"
            className="w-4 h-4 text-[var(--tov-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm tên quán, phường hoặc khu vực..."
            className="w-full h-[40px] pl-10 pr-4 rounded-full bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] focus:border-[var(--tov-brand-primary)] text-[13.5px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar lg:flex-wrap pb-0.5 lg:pb-0">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`shrink-0 whitespace-nowrap px-3.5 py-2 rounded-full text-[12.5px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-transparent font-semibold'
                    : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
          <select
            value={radiusM}
            onChange={(e) => setRadiusM(Number(e.target.value))}
            aria-label="Chọn bán kính tìm quán"
            className="shrink-0 px-3 py-2 rounded-full text-[12.5px] font-semibold bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] cursor-pointer"
          >
            {RADII.map((r) => (
              <option key={r.m} value={r.m}>
                Bán kính {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Personal Food Map Strip when food_map mode is active */}
      {mapMode === 'food_map' && (
        <div className="mt-4 p-4 rounded-[20px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                🗺 BẢN ĐỒ ẨM THỰC CÁ NHÂN · DẤU CHÂN CỦA BẠN
              </div>
              <div className="text-[13px] text-[var(--tov-text-secondary)]">
                {foodMapLoading
                  ? 'Đang tổng hợp các quán bạn đã ghé, đặt món hoặc đặt bàn...'
                  : foodMapItems.length > 0
                    ? `Bạn đã có dấu chân tại ${foodMapItems.length} quán xác minh — bấm ghim trên bản đồ để xem lại.`
                    : 'Chưa có dấu chân quán ăn nào — hãy bấm "Đã ăn", đặt bàn hoặc mở chỉ đường quán để ghi dấu nhé!'}
              </div>
            </div>
            {foodMapItems.length > 0 && (
              <span className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] text-[12px] font-bold text-[var(--tov-herb)] tabular-nums">
                {foodMapItems.reduce((s, x) => s + x.visits + x.orders + x.bookings, 0)} lượt trải nghiệm
              </span>
            )}
          </div>
          {foodMapItems.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {foodMapItems.slice(0, 8).map((fm) => (
                <button
                  key={fm.place_id}
                  type="button"
                  onClick={() => setSelectedId(fm.place_id)}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                >
                  {fm.name} ·{' '}
                  <span className="text-[var(--tov-herb)]">
                    {[
                      fm.visits ? `${fm.visits} ghé` : null,
                      fm.orders ? `${fm.orders} đơn` : null,
                      fm.bookings ? `${fm.bookings} đặt bàn` : null,
                      fm.liked ? '♥' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Desktop Split (440px Left List + Right Map Canvas) | Mobile Segmented View */}
      <div className="mt-4 lg:mt-6 grid grid-cols-1 lg:grid-cols-[440px_1fr] gap-5 lg:gap-[28px] items-start">
        {/* Left Scrollable Verified Places List */}
        <div className={`${mobileView === 'list' ? 'block' : 'hidden lg:block'} space-y-3 order-2 lg:order-1`}>
          <div className="flex items-center justify-between text-[12px] text-[var(--tov-text-muted)] px-1">
            <span>{filtered.length} quán phù hợp</span>
            <span>Ưu tiên gần nhất · Quán xác minh</span>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-[116px] rounded-[20px] bg-[var(--tov-bg-elevated)] animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center text-[13.5px] text-[var(--tov-text-muted)]">
              Chưa có quán phù hợp bộ lọc này.
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((p) => {
                const pid = p.id || p.place_id || p.name;
                const active = selected && (selected.id || selected.place_id) === pid;
                const leadPrice = p.menu?.[0]?.price || p.dish_price_vnd || p.ref_price || null;
                const hours =
                  p.hours ||
                  (p.open_hour != null && p.close_hour != null ? `${p.open_hour}:00 – ${p.close_hour}:00` : null);
                const open = isPlaceOpen(p);
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => {
                      setSelectedId(pid);
                      setShowAllMenu(false);
                      setMobileView('map');
                    }}
                    className={`w-full text-left p-3.5 rounded-[20px] bg-[var(--tov-bg-surface)] border transition-all flex gap-3.5 items-center cursor-pointer ${
                      active
                        ? 'border-[var(--tov-brand-primary)] ring-1 ring-[var(--tov-brand-primary)]/20'
                        : 'border-[var(--tov-border-hairline)] hover:border-[var(--tov-text-muted)]'
                    }`}
                  >
                    <div className="w-[88px] h-[88px] rounded-[14px] overflow-hidden shrink-0 bg-[var(--tov-bg-elevated)]">
                      <img
                        src={getDishImage(p.img_key, p.menu?.[0]?.dish_id, p.name || p.menu?.[0]?.name)}
                        alt={p.name}
                        onError={(e) => handleFoodImgError(e, p.menu?.[0]?.dish_id || pid, p.name || p.menu?.[0]?.name)}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-[10.5px] font-semibold uppercase tracking-[0.08em] ${!open ? 'text-[var(--tov-text-muted)]' : 'text-[var(--tov-herb)]'}`}>
                          {openStatusLabel(p)}{hours ? ` · ${hours}` : ''}
                        </span>
                        {p.is_sponsored && (
                          <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]">
                            Tài trợ
                          </span>
                        )}
                        {p.is_demo && (
                          <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]">
                            Dữ liệu demo
                          </span>
                        )}
                      </div>
                      <h3 className="font-editorial font-semibold text-[18px] leading-[22px] text-[var(--tov-text-primary)] truncate mt-0.5">
                        {p.name}
                      </h3>
                      <p className="text-[12px] text-[var(--tov-text-muted)] truncate mt-0.5">
                        {p.address || 'Chưa cập nhật địa chỉ'}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[12px]">
                        <span className="font-semibold text-[var(--tov-text-primary)]">
                          {leadPrice ? `Từ ${formatVnd(leadPrice)}` : 'Xem thực đơn'}
                        </span>
                        <span className="text-[var(--tov-text-muted)] inline-flex items-center gap-2">
                          {typeof p.rating === 'number' && p.rating > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[var(--tov-text-primary)] font-medium">
                              <VnIcon name="star" className="w-3.5 h-3.5 text-[var(--tov-brand-primary)]" />
                              {p.rating.toFixed(1)}
                            </span>
                          )}
                          {typeof p.distance_m === 'number' && p.distance_m > 0 && (
                            <span>· {formatDistance(p.distance_m)}</span>
                          )}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Real Interactive OpenStreetMap / Leaflet Map + Selected Place Card */}
        <div className={`${mobileView === 'map' ? 'block' : 'hidden lg:block'} order-1 lg:order-2 lg:sticky lg:top-[96px] space-y-4`}>
          <RealPlaceMap
            places={mapPoints}
            selectedId={selected ? (selected.id || selected.place_id || selected.name) : null}
            userLat={geoCoords?.lat ?? 10.9574}
            userLng={geoCoords?.lng ?? 106.8426}
            hasRealGps={Boolean(geoCoords)}
            radiusM={radiusM}
            centerLabel={geoLabel ? `GPS (${geoLabel})` : mapCenterLabel}
            onSelect={(pid) => {
              setSelectedId(pid);
              setShowAllMenu(false);
            }}
            onRequestGps={requestMyGps}
          />

          {/* Selected Place Editorial Detail Card (Menu + Direct Dish Links) */}
          {selected && (
            <div className="p-4 sm:p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
              <div className="lg:hidden mb-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setMobileView('list')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                >
                  ← Danh sách quán ({filtered.length})
                </button>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[var(--tov-border-hairline)]">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
                    <span>Quán đã xác minh</span>
                    {selected.has_ac && <span>· Có máy lạnh</span>}
                    <span>· {placeReviews.length || selected.review_count || 0} đánh giá</span>
                    {selected.crowd_level && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold normal-case tracking-normal ${
                          selected.crowd_level === 'very_busy'
                            ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                            : selected.crowd_level === 'busy'
                              ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200'
                              : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                        }`}
                      >
                        {selected.crowd_level === 'very_busy'
                          ? `🔴 Đang rất đông · chờ ~${selected.prep_wait_minutes || 35}p`
                          : selected.crowd_level === 'busy'
                            ? `🟡 Hơi đông · chờ ~${selected.prep_wait_minutes || 20}p`
                            : `🟢 Phục vụ nhanh · ~${selected.prep_wait_minutes || 12}p`}
                      </span>
                    )}
                  </div>
                  <h2 className="font-editorial font-semibold text-[24px] leading-[30px] text-[var(--tov-text-primary)] mt-1">
                    {selected.name}
                  </h2>
                  <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-0.5">
                    {selected.address || 'Biên Hòa, Đồng Nai'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(() => {
                    const mapsUrl =
                      selected.links?.maps ||
                      (selected.lat != null && selected.lng != null
                        ? `https://www.google.com/maps/search/?api=1&query=${selected.lat},${selected.lng}`
                        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${selected.name} ${selected.address || ''}`)}`);
                    return (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => trackPlaceRedirect('maps')}
                        className="px-4 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13px] font-semibold hover:opacity-95 transition-opacity"
                      >
                        Chỉ đường
                      </a>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => onNavigate('booking', { placeId: selected.id || selected.place_id })}
                    className="px-4 py-2.5 rounded-full bg-[var(--tov-herb)] text-[#FFFFFF] text-[13px] font-semibold cursor-pointer"
                  >
                    Đặt bàn
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSavePlace(selected.id || selected.place_id || '', selected.name)}
                    aria-pressed={savedPlaceIds.has(selected.id || selected.place_id || '')}
                    className={`px-3.5 py-2.5 rounded-full border text-[13px] font-semibold transition-colors cursor-pointer ${
                      savedPlaceIds.has(selected.id || selected.place_id || '')
                        ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)]'
                        : 'border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)]'
                    }`}
                  >
                    {savedPlaceIds.has(selected.id || selected.place_id || '') ? '♥ Đã lưu' : '♡ Lưu quán'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const pid = selected.id || selected.place_id || '';
                      const url = `${window.location.origin}/v2/places?placeId=${encodeURIComponent(pid)}`;
                      const res = await shareOrCopy({
                        title: selected.name,
                        text: `${selected.name}${selected.address ? ` — ${selected.address}` : ''}`,
                        url,
                      });
                      if (res === 'copied') toast('Đã chép liên kết quán ăn!', 'herb');
                      else if (res === 'shared') toast('Đã chia sẻ quán ăn!', 'herb');
                    }}
                    className="px-3.5 py-2.5 rounded-full border border-[var(--tov-border-hairline)] text-[13px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer"
                  >
                    Chia sẻ
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('mam', { prompt: `Gợi ý món nên gọi tại quán ${selected.name} ở Biên Hòa` })
                    }
                    className="px-4 py-2.5 rounded-full border border-[var(--tov-border-hairline)] text-[13px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer"
                  >
                    Hỏi Măm AI
                  </button>
                </div>
              </div>

              {/* Delivery Deep-links & Call Restaurant (M5-S01..S05) + Report Data (M4-S06) */}
              <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px]">
                {selected.links?.grabfood && (
                  <a
                    href={selected.links.grabfood}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => trackPlaceRedirect('grabfood')}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-semibold"
                  >
                    Đặt GrabFood →
                  </a>
                )}
                {selected.links?.shopeefood && (
                  <a
                    href={selected.links.shopeefood}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => trackPlaceRedirect('shopeefood')}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] font-semibold"
                  >
                    Đặt ShopeeFood →
                  </a>
                )}
                {selected.phone && (
                  <a
                    href={`tel:${selected.phone}`}
                    onClick={() => trackPlaceRedirect('call')}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] font-semibold"
                  >
                    Gọi quán {selected.phone}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => { setReportOpen((v) => !v); setReportMsg(null); }}
                  className="ml-auto px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                >
                  Báo đóng cửa / sai giá
                </button>
              </div>

              {reportOpen && (
                <div className="mt-3 p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-brand-primary)]">
                    CẬP NHẬT DỮ LIỆU QUÁN XÁC MINH
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {REPORT_OPTIONS.map((r) => (
                      <button
                        key={r.code}
                        type="button"
                        onClick={() => setReportReason(r.code)}
                        className={`px-3 py-1.5 rounded-full text-[12px] border cursor-pointer ${
                          reportReason === r.code
                            ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)] font-semibold'
                            : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={reportEvidence}
                    onChange={(e) => setReportEvidence(e.target.value)}
                    placeholder="Ghi chú thêm (vd: mới đi ngang qua thấy đóng cửa, giá 50k)..."
                    className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                  />
                  <button
                    type="button"
                    onClick={submitPlaceReport}
                    className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[12.5px] font-semibold cursor-pointer"
                  >
                    Gửi báo cáo xác minh
                  </button>
                </div>
              )}
              {reportMsg && (
                <div className={`mt-2.5 text-[12.5px] font-medium ${reportMsg.ok ? 'text-[var(--tov-herb)]' : 'text-[var(--tov-danger)]'}`}>
                  {reportMsg.text}
                </div>
              )}

              {/* Active Merchant Promotions & Daily Specials (synced from M6 Partner Portal) */}
              {(() => {
                const ext = selected as Place & {
                  active_promotions?: Array<{ id: string; title: string; detail?: string; discount_label?: string | null; valid_until?: string | null }>;
                  daily_specials?: Array<{ id: string; title: string; detail?: string }>;
                };
                const promos = ext.active_promotions || [];
                const specials = ext.daily_specials || [];
                if (promos.length === 0 && specials.length === 0) return null;
                return (
                  <div className="mt-4 space-y-2">
                    {specials.map((sp) => (
                      <div key={sp.id} className="p-3 rounded-[14px] bg-[#FEF3C7] dark:bg-[#D97706]/15 border border-[#D97706]/30 flex items-center justify-between gap-2 text-[12.5px]">
                        <span className="font-semibold text-[#92400E] dark:text-[#FBBF24]">
                          ✨ Món đặc biệt hôm nay: <strong>{sp.title}</strong>
                          {sp.detail ? ` — ${sp.detail}` : ''}
                        </span>
                      </div>
                    ))}
                    {promos.map((pr) => (
                      <div key={pr.id} className="p-3 rounded-[14px] bg-[var(--tov-brand-soft)] border border-[var(--tov-brand-primary)]/25 flex items-center justify-between gap-2 text-[12.5px]">
                        <div className="min-w-0">
                          <span className="font-bold text-[var(--tov-brand-primary)]">🎁 {pr.title}</span>
                          {pr.detail && <span className="text-[var(--tov-text-secondary)]"> · {pr.detail}</span>}
                        </div>
                        {pr.discount_label && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[10.5px] font-bold shrink-0">
                            {pr.discount_label}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Lá Guard allergy_hidden_count banner (Rule 4) */}
              {typeof selected.allergy_hidden_count === 'number' && selected.allergy_hidden_count > 0 && (
                <div className="mt-4 p-3 rounded-[14px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 text-[12px] font-semibold text-[var(--tov-herb)]">
                  🛡 Lá Guard đã ẩn {selected.allergy_hidden_count} món trong thực đơn quán này vì trùng dị ứng bạn khai báo.
                </div>
              )}

              {/* Menu Rows */}
              {selected.menu && selected.menu.length > 0 && (
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-text-muted)]">
                      Món tiêu biểu trong thực đơn ({selected.menu.length})
                    </div>
                    {selected.menu.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setShowAllMenu((v) => !v)}
                        className="text-[11.5px] font-semibold text-[var(--tov-brand-primary)] cursor-pointer"
                      >
                        {showAllMenu ? 'Thu gọn' : `Xem tất cả ${selected.menu.length} món`}
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-[var(--tov-border-hairline)]">
                    {(showAllMenu ? selected.menu : selected.menu.slice(0, 4)).map((m) => {
                      const rich = m as typeof m & {
                        description?: string | null;
                        prep_minutes?: number | null;
                        portion_note?: string | null;
                        addons?: Array<{ name: string; price_vnd?: number }>;
                      };
                      return (
                      <div key={m.dish_id + m.name} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onNavigate('dish', { dishId: m.dish_id })}
                            className="text-left text-[14px] font-medium text-[var(--tov-text-primary)] hover:text-[var(--tov-brand-primary)] transition-colors cursor-pointer flex items-center gap-1.5 flex-wrap"
                          >
                            <span>{m.name}</span>
                            {m.is_bestseller && (
                              <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10px] font-bold">
                                🔥 Bán chạy
                              </span>
                            )}
                          </button>
                          {(rich.description || rich.portion_note || rich.prep_minutes) && (
                            <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-0.5">
                              {[rich.description, rich.portion_note, rich.prep_minutes ? `~${rich.prep_minutes} phút` : null].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          {Array.isArray(rich.addons) && rich.addons.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {rich.addons.slice(0, 4).map((ad, idx) => (
                                <span key={idx} className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] text-[var(--tov-text-secondary)]">
                                  + {ad.name}{ad.price_vnd ? ` (${formatVnd(ad.price_vnd)})` : ''}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <span className="text-[13.5px] font-semibold text-[var(--tov-text-secondary)] shrink-0 tabular-nums">
                          {formatVnd(m.price)}
                        </span>
                      </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Live GPS-Verified Reviews Section (M12-S03) */}
              <div className="mt-5 pt-4 border-t border-[var(--tov-border-hairline)] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-text-muted)]">
                      Đánh giá xác thực GPS
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-bold tabular-nums">
                      {placeReviews.length > 0 && (placeAvgRating ?? selected.rating)
                        ? `★ ${(placeAvgRating ?? selected.rating)!.toFixed(1)} (${placeReviews.length})`
                        : 'Chưa có đánh giá (0)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setReviewFormOpen((v) => !v); setReviewFeedback(null); }}
                      className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer"
                    >
                      {reviewFormOpen ? 'Đóng form' : '+ Viết đánh giá'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('community', { tab: 'reviews', placeId: selected.id || selected.place_id })}
                      className="text-[12px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
                    >
                      Tất cả →
                    </button>
                  </div>
                </div>

                {reviewFormOpen && (
                  <form
                    onSubmit={submitInlineReview}
                    className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11.5px] font-semibold text-[var(--tov-herb)]">
                        {geoCoords ? '✔ Đã định vị GPS thực tế của bạn' : '✔ Xác thực GPS khi gửi đánh giá'}
                      </span>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setReviewRating(s)}
                            className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold border cursor-pointer ${
                              reviewRating >= s
                                ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)]'
                                : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                            }`}
                          >
                            {s} ★
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      required
                      value={reviewText}
                      onChange={(e) => setReviewText(e.target.value)}
                      placeholder={`Cảm nhận thực tế của bạn về ${selected.name}...`}
                      className="w-full p-3 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px] focus:border-[var(--tov-brand-primary)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={reviewBusy}
                      className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold disabled:opacity-45 cursor-pointer"
                    >
                      {reviewBusy ? 'Đang gửi...' : 'Gửi đánh giá xác thực'}
                    </button>
                  </form>
                )}

                {reviewFeedback && (
                  <div
                    className={`p-3 rounded-[12px] text-[12.5px] font-medium ${
                      reviewFeedback.type === 'ok'
                        ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                        : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                    }`}
                  >
                    {reviewFeedback.text}
                  </div>
                )}

                {reviewsLoading ? (
                  <div className="h-[68px] rounded-[14px] bg-[var(--tov-bg-elevated)] animate-pulse" />
                ) : placeReviews.length === 0 ? (
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                    Chưa có đánh giá GPS cho quán này — bấm "+ Viết đánh giá" để chia sẻ trải nghiệm đầu tiên.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {placeReviews.slice(0, 3).map((rv) => (
                      <div
                        key={rv.id}
                        className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1"
                      >
                        <div className="flex items-center gap-2 flex-wrap text-[11.5px]">
                          <span className="font-semibold text-[var(--tov-text-primary)]">{rv.author_name}</span>
                          <span className="font-bold text-[var(--tov-brand-primary)]">{rv.rating} ★</span>
                          <span className="text-[var(--tov-herb)] font-medium">
                            {rv.badge || '✔ Đã ghé quán (GPS)'}{typeof rv.distance_m === 'number' ? ` · ${Math.round(rv.distance_m)}m` : ''}
                          </span>
                          {rv.visited_at && (
                            <span className="text-[var(--tov-text-muted)]">
                              {new Date(rv.visited_at).toLocaleDateString('vi-VN')}
                            </span>
                          )}
                          {rv.is_demo && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[10px]">
                              Dữ liệu demo
                            </span>
                          )}
                          {rv.is_mine && (
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await confirm({
                                  title: 'Xóa đánh giá quán này?',
                                  message: 'Đánh giá của bạn sẽ bị gỡ khỏi quán và không thể hoàn tác.',
                                  confirmLabel: 'Xóa đánh giá',
                                });
                                if (!ok) return;
                                try {
                                  await apiDelete(`/reviews/${encodeURIComponent(rv.id)}`);
                                  setPlaceReviews((prev) => prev.filter((x) => x.id !== rv.id));
                                  toast('Đã xóa đánh giá của bạn', 'espresso');
                                } catch (e) {
                                  toast((e as Error).message || 'Không xóa được đánh giá', 'danger');
                                }
                              }}
                              className="ml-auto text-[11px] font-semibold text-[var(--tov-danger)] hover:underline cursor-pointer"
                            >
                              Xóa
                            </button>
                          )}
                        </div>
                        <p className="text-[12.5px] text-[var(--tov-text-secondary)] leading-relaxed">{rv.text}</p>
                        {rv.reply && (
                          <div className="text-[11.5px] text-[var(--tov-herb)] pt-1">
                            <strong>{rv.reply.label || 'Phản hồi của quán'}:</strong> {rv.reply.text}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
