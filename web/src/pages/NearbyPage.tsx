import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost, formatDistance, formatVnd, Place, trackEvent } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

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
  links?: { grabfood?: string; shopeefood?: string; maps?: string };
  menu?: Array<{ dish_id: string; name: string; price?: number; available?: boolean }>;
}

const FILTERS = [
  { id: 'all', label: 'Tất cả quán' },
  { id: 'open', label: 'Đang mở' },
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
  const { toast } = useAppUi();
  const [places, setPlaces] = useState<PlaceItem[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [radiusM, setRadiusM] = useState<number>(3000);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialPlaceId || null);
  const [loading, setLoading] = useState(true);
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
      if (filter === 'open' && !isPlaceOpen(p)) return false;
      if (filter === 'ac' && !p.has_ac) return false;
      if (filter === 'top' && (p.rating || 0) < 4.6) return false;
      if (q) {
        const hay = norm(`${p.name || ''} ${p.address || ''}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [places, filter, searchQuery]);

  const selected = useMemo(
    () => filtered.find((p) => (p.id || p.place_id) === selectedId) || filtered[0] || null,
    [filtered, selectedId]
  );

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
      await apiPost(`/places/${encodeURIComponent(pid)}/reviews`, {
        lat: Number(selected.lat ?? 10.9574),
        lng: Number(selected.lng ?? 106.8426),
        rating: reviewRating,
        text: reviewText.trim(),
      });
      setReviewText('');
      setReviewFormOpen(false);
      setReviewFeedback({ type: 'ok', text: `Đã đăng đánh giá ${reviewRating} ★ xác thực GPS cho ${selected.name}!` });
      toast(`Đã gửi đánh giá ${reviewRating} ★ cho ${selected.name}`, 'herb');
      await loadSelectedReviews(pid);
    } catch (err) {
      setReviewFeedback({ type: 'err', text: (err as Error).message || 'Không thể gửi đánh giá lúc này.' });
    } finally {
      setReviewBusy(false);
    }
  };

  // Deterministic pin coordinates inside the stylized Bien Hoa map canvas
  const mapBounds = useMemo(() => {
    const lats = filtered.map((p) => p.lat || 10.957).filter(Boolean);
    const lngs = filtered.map((p) => p.lng || 106.842).filter(Boolean);
    const minLat = Math.min(...lats, 10.945);
    const maxLat = Math.max(...lats, 10.97);
    const minLng = Math.min(...lngs, 106.825);
    const maxLng = Math.max(...lngs, 106.86);
    return { minLat, maxLat, minLng, maxLng };
  }, [filtered]);

  const pinPositions = useMemo(() => {
    const raw = filtered.map((p, idx) => {
      const lat = p.lat ?? 10.952 + (idx % 4) * 0.004;
      const lng = p.lng ?? 106.835 + (idx % 3) * 0.008;
      const xRatio = (lng - mapBounds.minLng) / Math.max(0.008, mapBounds.maxLng - mapBounds.minLng);
      const yRatio = 1 - (lat - mapBounds.minLat) / Math.max(0.008, mapBounds.maxLat - mapBounds.minLat);
      return {
        x: Math.max(14, Math.min(84, 15 + xRatio * 68)),
        y: Math.max(16, Math.min(72, 18 + yRatio * 50)),
      };
    });
    // Gentle collision-spreading so nearby Bien Hoa pins never stack on top of each other
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < raw.length; i++) {
        for (let j = i + 1; j < raw.length; j++) {
          const dx = raw[j].x - raw[i].x;
          const dy = raw[j].y - raw[i].y;
          const dist = Math.hypot(dx, dy);
          if (dist < 11) {
            const angle = dist > 0.1 ? Math.atan2(dy, dx) : (j * 1.15);
            const push = (11.5 - dist) / 2;
            raw[i].x = Math.max(12, Math.min(86, raw[i].x - Math.cos(angle) * push));
            raw[i].y = Math.max(16, Math.min(74, raw[i].y - Math.sin(angle) * push));
            raw[j].x = Math.max(12, Math.min(86, raw[j].x + Math.cos(angle) * push));
            raw[j].y = Math.max(16, Math.min(74, raw[j].y + Math.sin(angle) * push));
          }
        }
      }
    }
    return raw.map((pt) => ({ left: `${pt.x.toFixed(1)}%`, top: `${pt.y.toFixed(1)}%` }));
  }, [filtered, mapBounds]);

  const projectPin = (_p: PlaceItem, idx: number) => pinPositions[idx] || { left: '50%', top: '45%' };

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-5 pb-8 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      {/* Page Header — Matches Figma Desktop 6:314 */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--tov-border-hairline)]">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            BẢN ĐỒ QUÁN XÁC MINH · BIÊN HÒA
          </div>
          <h1 className="font-editorial font-semibold text-[30px] leading-[36px] lg:text-[38px] lg:leading-[44px] tracking-[-0.6px] text-[var(--tov-text-primary)] mt-1">
            Quán ngon quanh bạn
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1.5">
            Chỉ hiển thị quán đã xác minh, không tạm dừng và có thực đơn minh bạch trong bán kính {(radiusM / 1000).toFixed(radiusM % 1000 === 0 ? 0 : 1)}km.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={requestMyGps}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
          >
            <VnIcon name="pin" className="w-3.5 h-3.5" />
            <span>{geoLabel ? `GPS: ${geoLabel}` : 'Vị trí của tôi'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('community', { tab: 'reviews' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] text-[12.5px] font-semibold cursor-pointer hover:border-[var(--tov-brand-primary)] transition-colors"
          >
            <span>+ Đóng góp quán mới</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('booking')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
          >
            <VnIcon name="calendar" className="w-3.5 h-3.5" />
            <span>Đặt bàn</span>
          </button>
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[12.5px] font-semibold text-[var(--tov-text-secondary)] cursor-pointer transition-colors"
          >
            <span>Báo sai dữ liệu</span>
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
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-3.5 py-2 rounded-full text-[12.5px] font-medium border transition-colors cursor-pointer ${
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
            className="px-3 py-2 rounded-full text-[12.5px] font-semibold bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] cursor-pointer"
          >
            {RADII.map((r) => (
              <option key={r.m} value={r.m}>
                Bán kính {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Desktop Split (440px Left List + Right Map Canvas) | Mobile Stack */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[440px_1fr] gap-6 lg:gap-[28px] items-start">
        {/* Left Scrollable Verified Places List */}
        <div className="space-y-3 order-2 lg:order-1">
          <div className="flex items-center justify-between text-[12px] text-[var(--tov-text-muted)] px-1">
            <span>{filtered.length} quán phù hợp</span>
            <span>
              Ưu tiên gần nhất
              {filtered.some((p) => (p as PlaceItem & { is_demo?: boolean }).is_demo) ? ' · Dữ liệu demo' : ' · Quán xác minh'}
            </span>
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
                    onClick={() => { setSelectedId(pid); setShowAllMenu(false); }}
                    className={`w-full text-left p-3.5 rounded-[20px] bg-[var(--tov-bg-surface)] border transition-all flex gap-3.5 items-center cursor-pointer ${
                      active
                        ? 'border-[var(--tov-brand-primary)] ring-1 ring-[var(--tov-brand-primary)]/20'
                        : 'border-[var(--tov-border-hairline)] hover:border-[var(--tov-text-muted)]'
                    }`}
                  >
                    <div className="w-[88px] h-[88px] rounded-[14px] overflow-hidden shrink-0 bg-[var(--tov-bg-elevated)]">
                      <img
                        src={getDishImage(p.img_key, p.menu?.[0]?.dish_id)}
                        alt={p.name}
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

        {/* Right Editorial Map Canvas + Selected Place Floating Detail Card (Matches Figma 6:314 & 26:366) */}
        <div className="order-1 lg:order-2 lg:sticky lg:top-[96px] space-y-4">
          <div className="relative h-[320px] lg:h-[480px] rounded-[24px] overflow-hidden border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)]">
            {/* Warm Architectural Cartography SVG — Biên Hòa river & grid */}
            <svg
              viewBox="0 0 800 520"
              className="absolute inset-0 w-full h-full object-cover opacity-90"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
            >
              <rect width="800" height="520" fill="var(--tov-bg-elevated)" />
              {/* Đồng Nai River bend */}
              <path
                d="M-30 390 C 120 340, 260 440, 420 385 C 580 330, 680 390, 840 340 L 840 420 C 670 470, 560 410, 410 455 C 250 505, 110 420, -30 465 Z"
                fill="var(--tov-herb-soft)"
              />
              {/* Main avenues */}
              <g stroke="var(--tov-border-hairline)" strokeWidth="6" fill="none">
                <path d="M 40 110 L 760 140" />
                <path d="M 80 250 L 740 220" />
                <path d="M 180 20 L 240 480" />
                <path d="M 470 20 L 430 490" />
                <path d="M 650 30 L 620 470" />
              </g>
              <g stroke="var(--tov-bg-surface)" strokeWidth="2.5" fill="none" opacity="0.8">
                <path d="M 40 110 L 760 140" />
                <path d="M 80 250 L 740 220" />
                <path d="M 180 20 L 240 480" />
                <path d="M 470 20 L 430 490" />
              </g>
              {/* Soft green parks */}
              <rect x="265" y="145" width="110" height="65" rx="16" fill="var(--tov-herb-soft)" opacity="0.7" />
              <rect x="520" y="65" width="90" height="52" rx="14" fill="var(--tov-herb-soft)" opacity="0.6" />
              {/* Street Labels */}
              <text x="58" y="102" fontSize="11" fill="var(--tov-text-muted)" fontFamily="Be Vietnam Pro, sans-serif">
                Đường Cách Mạng Tháng 8
              </text>
              <text x="485" y="210" fontSize="11" fill="var(--tov-text-muted)" fontFamily="Be Vietnam Pro, sans-serif">
                Đường Võ Thị Sáu · Biên Hòa
              </text>
              <text x="295" y="422" fontSize="11" fill="var(--tov-herb)" fontFamily="Be Vietnam Pro, sans-serif" fontWeight="600">
                Sông Đồng Nai
              </text>
            </svg>

            {/* User Location Pulse */}
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
              title="Vị trí của bạn · Biên Hòa"
            >
              <span className="w-8 h-8 rounded-full bg-[var(--tov-herb)]/20 animate-ping absolute" />
              <span className="w-3.5 h-3.5 rounded-full bg-[var(--tov-herb)] border-2 border-[#FFFFFF] shadow" />
            </div>

            {/* Interactive Price Pill Pins */}
            {filtered.map((p, i) => {
              const pid = p.id || p.place_id || p.name;
              const active = selected && (selected.id || selected.place_id) === pid;
              const price = p.menu?.[0]?.price || p.dish_price_vnd || p.ref_price || null;
              const pos = projectPin(p, i);
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => { setSelectedId(pid); setShowAllMenu(false); }}
                  style={{ left: pos.left, top: pos.top }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 px-3 py-1.5 rounded-full text-[12px] font-semibold shadow-md transition-transform cursor-pointer ${
                    active
                      ? 'bg-[var(--tov-brand-primary)] text-[#FFFFFF] scale-110 z-20'
                      : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] border border-[var(--tov-border-hairline)] hover:scale-105 z-10'
                  }`}
                >
                  {price ? `${Math.round(price / 1000)}k` : p.name.slice(0, 8)}
                </button>
              );
            })}

            {/* Map Top-Left Pill */}
            <div className="absolute top-4 left-4 px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-surface)]/95 backdrop-blur border border-[var(--tov-border-hairline)] text-[12px] font-medium text-[var(--tov-text-primary)] inline-flex items-center gap-1.5">
              <VnIcon name="pin" className="w-3.5 h-3.5 text-[var(--tov-brand-primary)]" />
              <span>{geoLabel ? `GPS (${geoLabel})` : mapCenterLabel} · Bán kính {radiusM >= 1000 ? `${radiusM / 1000}km` : `${radiusM}m`}</span>
            </div>
          </div>

          {/* Selected Place Editorial Detail Card (Menu + Direct Dish Links) */}
          {selected && (
            <div className="p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[var(--tov-border-hairline)]">
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
                    <span>Quán đã xác minh</span>
                    {selected.has_ac && <span>· Có máy lạnh</span>}
                    <span>· {placeReviews.length || selected.review_count || 0} đánh giá</span>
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
                    {(showAllMenu ? selected.menu : selected.menu.slice(0, 4)).map((m) => (
                      <div key={m.dish_id + m.name} className="py-2.5 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onNavigate('dish', { dishId: m.dish_id })}
                          className="text-left text-[14px] font-medium text-[var(--tov-text-primary)] hover:text-[var(--tov-brand-primary)] transition-colors cursor-pointer"
                        >
                          {m.name}
                        </button>
                        <span className="text-[13.5px] font-semibold text-[var(--tov-text-secondary)] shrink-0">
                          {formatVnd(m.price)}
                        </span>
                      </div>
                    ))}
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
                        ✔ Check-in GPS tại quán (Sandbox)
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
