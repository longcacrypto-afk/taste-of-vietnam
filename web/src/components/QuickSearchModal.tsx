import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, Dish, formatVnd, Place, REGION_LABEL } from '../lib/api';
import { dishImageUrl } from '../lib/imageMap';
import { VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from './Shell';
import { useBodyScrollLock } from './MobileSheet';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (r: RouteId, extra?: { dishId?: string; placeId?: string; prompt?: string; tab?: string }) => void;
}

const FEATURES: Array<{ id: RouteId; tab?: string; label: string; keywords: string }> = [
  { id: 'home', label: 'Hôm nay ăn gì · Today', keywords: 'home hom nay goi y today' },
  { id: 'explore', label: 'Khám phá món Việt · Explore', keywords: 'explore kham pha tim mon' },
  { id: 'mam', label: 'Măm AI Chef · Chat & Vision', keywords: 'mam ai chat anh vision tro ly' },
  { id: 'nearby', label: 'Quán gần xác minh · Places Map', keywords: 'quan gan ban do map places' },
  { id: 'weekly', label: 'Thực đơn 7 ngày & Đi chợ · Meal Plan', keywords: 'thuc don tuan di cho meal plan grocery' },
  { id: 'fridge', label: 'Tủ lạnh AI & Quét GS1 · Smart Fridge', keywords: 'tu lanh barcode gs1 fridge het han' },
  { id: 'spin', label: 'Vòng quay & Hộp mù · Spin & Blind Box', keywords: 'quay mon vong quay hop mu blind box spin' },
  { id: 'saved', label: 'Món đã lưu · Saved Collections', keywords: 'da luu bo suu tap saved' },
  { id: 'community', tab: 'kitchen', label: 'Đóng góp công thức · Bếp Sáng Tạo', keywords: 'dong gop cong thuc dang mon bep sang tao contribute recipe' },
  { id: 'community', tab: 'reviews', label: 'Đánh giá quán xác thực GPS · Reviews', keywords: 'danh gia quan review gps xac thuc sao rating' },
  { id: 'community', tab: 'poll', label: 'Ăn nhóm & Phòng bình chọn · Group Poll', keywords: 'vote nhom cong dong poll an nhom' },
  { id: 'culture', label: 'Di sản, Food Trail & Dịch menu · Culture', keywords: 'di san food trail dich menu translator culture' },
  { id: 'booking', label: 'Đặt bàn & Ví Voucher · Booking', keywords: 'dat ban voucher thanh toan sandbox booking' },
  { id: 'health', label: 'Dinh dưỡng & Low-GI · Nutrition', keywords: 'dinh duong calo macro low gi nutrition health' },
  { id: 'alerts', label: 'Thông báo & Lịch nhắc · Alerts', keywords: 'thong bao lich nhac alerts' },
  { id: 'onboarding', label: 'Đăng nhập OTP & Khẩu vị 5 bước · Onboarding', keywords: 'dang nhap otp khau vi login onboarding' },
  { id: 'profile', label: 'Hồ sơ, Hộ ăn & Lá Guard · Profile', keywords: 'ho so la guard di ung ho an profile pdpd' },
  { id: 'workspaces', label: 'Quản trị & Đối tác · Partner', keywords: 'chu quan merchant ads admin cms analytics du lich partner' },
];

type ResultEntry =
  | { kind: 'dish'; key: string; dish: Dish }
  | { kind: 'place'; key: string; place: Place }
  | { kind: 'feature'; key: string; feature: (typeof FEATURES)[number] }
  | { kind: 'mam'; key: string; prompt: string };

export function QuickSearchModal({ open, onClose, onNavigate }: QuickSearchModalProps) {
  const { t, lang } = useAppUi();
  const [query, setQuery] = useState('');
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [semanticDishes, setSemanticDishes] = useState<Array<Dish & { similarity_pct?: number; match_reason?: string }>>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const reset = () => {
      setDishes([]);
      setPlaces([]);
    };
    window.addEventListener('tov-auth-changed', reset);
    return () => window.removeEventListener('tov-auth-changed', reset);
  }, []);

  useEffect(() => {
    if (!open) return;
    setActiveIdx(0);
    if (dishes.length === 0) {
      apiGet<{ items?: Dish[] }>('/dishes?limit=100')
        .then((r) => setDishes(r.items || []))
        .catch(() => {});
    }
    if (places.length === 0) {
      apiGet<{ items?: Place[]; places?: Place[] }>('/places?limit=24')
        .then((r) => setPlaces(r.items || r.places || []))
        .catch(() => {});
    }
  }, [open, dishes.length, places.length]);

  const norm = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

  const matchedDishes = useMemo(() => {
    const q = norm(query.trim());
    const exact = q ? dishes.filter((d) => norm(d.name || d.dish_name || '').includes(q)) : dishes;
    if (!q || exact.length >= 3) return exact.slice(0, 5);
    const seen = new Set(exact.map((d) => d.id || d.dish_id));
    const extras = semanticDishes.filter((d) => !seen.has(d.id || d.dish_id));
    return [...exact, ...extras].slice(0, 5);
  }, [dishes, semanticDishes, query]);

  useEffect(() => {
    if (!open || query.trim().length < 3) {
      setSemanticDishes([]);
      return;
    }
    const t = window.setTimeout(() => {
      apiGet<{ results?: Array<Dish & { similarity_pct?: number; match_reason?: string }> }>(
        `/dishes/semantic-search?q=${encodeURIComponent(query.trim())}`
      )
        .then((r) => setSemanticDishes((r.results || []).slice(0, 5)))
        .catch(() => setSemanticDishes([]));
    }, 240);
    return () => window.clearTimeout(t);
  }, [open, query]);

  const matchedPlaces = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return places.slice(0, 2);
    return places.filter((p) => norm(`${p.name || ''} ${p.address || ''}`).includes(q)).slice(0, 4);
  }, [places, query]);

  const matchedFeatures = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return FEATURES.slice(0, 6);
    return FEATURES.filter((f) => norm(f.label + ' ' + f.keywords).includes(q)).slice(0, 6);
  }, [query]);

  const flatResults = useMemo<ResultEntry[]>(() => {
    const list: ResultEntry[] = [];
    if (query.trim().length >= 2) {
      list.push({ kind: 'mam', key: 'mam-ask', prompt: query.trim() });
    }
    matchedDishes.forEach((dish) => list.push({ kind: 'dish', key: 'd-' + (dish.id || dish.dish_id), dish }));
    matchedPlaces.forEach((place) => list.push({ kind: 'place', key: 'p-' + (place.id || place.place_id), place }));
    matchedFeatures.forEach((feature) =>
      list.push({ kind: 'feature', key: 'f-' + feature.id + (feature.tab || ''), feature })
    );
    return list;
  }, [query, matchedDishes, matchedPlaces, matchedFeatures]);

  const activateEntry = (entry: ResultEntry) => {
    if (entry.kind === 'mam') {
      onNavigate('mam', { prompt: entry.prompt });
    } else if (entry.kind === 'dish') {
      onNavigate('dish', { dishId: entry.dish.id || entry.dish.dish_id });
    } else if (entry.kind === 'place') {
      onNavigate('nearby', { placeId: entry.place.id || entry.place.place_id });
    } else {
      onNavigate(entry.feature.id, entry.feature.tab ? { tab: entry.feature.tab } : undefined);
    }
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => (flatResults.length ? (i + 1) % flatResults.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => (flatResults.length ? (i - 1 + flatResults.length) % flatResults.length : 0));
      } else if (e.key === 'Enter' && flatResults[activeIdx]) {
        e.preventDefault();
        activateEntry(flatResults[activeIdx]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, flatResults, activeIdx, onClose]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useBodyScrollLock(open);

  if (!open) return null;

  const indexOfKey = (key: string) => flatResults.findIndex((x) => x.key === key);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F0F12]/55 backdrop-blur-sm flex items-start justify-center p-0 sm:pt-[8vh] sm:px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] h-[100dvh] sm:h-auto rounded-none sm:rounded-[24px] bg-[var(--tov-bg-surface)] sm:border border-[var(--tov-border-hairline)] shadow-2xl overflow-hidden flex flex-col pt-[env(safe-area-inset-top)] sm:pt-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 sm:p-4 border-b border-[var(--tov-border-hairline)] flex items-center gap-2.5 sm:gap-3 shrink-0">
          <VnIcon name="search" className="w-5 h-5 text-[var(--tov-brand-primary)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search.placeholder')}
            className="flex-1 bg-transparent text-[16px] sm:text-[15px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] outline-none min-w-0"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="px-2.5 py-1 rounded-full text-[12px] font-medium text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)] cursor-pointer shrink-0"
            >
              Xóa
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 sm:px-2.5 sm:py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12.5px] sm:text-[11px] font-semibold text-[var(--tov-text-primary)] sm:text-[var(--tov-text-muted)] cursor-pointer shrink-0"
          >
            <span className="sm:hidden">{lang === 'en' ? 'Cancel' : 'Hủy'}</span>
            <span className="hidden sm:inline">ESC</span>
          </button>
        </div>

        <div className="flex-1 sm:max-h-[60vh] overflow-y-auto p-4 pb-[max(24px,env(safe-area-inset-bottom))] sm:pb-4 space-y-5">
          {query.trim().length >= 2 && (
            <button
              type="button"
              onClick={() => activateEntry({ kind: 'mam', key: 'mam-ask', prompt: query.trim() })}
              className={`w-full p-3 rounded-[14px] border flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                activeIdx === indexOfKey('mam-ask')
                  ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)]/40'
                  : 'bg-[var(--tov-bg-subtle)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-[10px] bg-[var(--tov-brand-primary)] text-white flex items-center justify-center shrink-0">
                  <VnIcon name="chefHat" className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--tov-text-primary)] truncate">
                    {lang === 'en' ? `Ask Măm AI: "${query.trim()}"` : `Hỏi Măm AI: "${query.trim()}"`}
                  </div>
                  <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                    {lang === 'en' ? 'Get 3 allergy-filtered options from real DB' : 'Nhận 3 gợi ý đã lọc dị ứng từ dữ liệu thật'}
                  </div>
                </div>
              </div>
              <span className="text-[11.5px] font-bold text-[var(--tov-brand-primary)] shrink-0">Enter ↵</span>
            </button>
          )}

          {matchedDishes.length > 0 && (
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)] px-2 mb-2">
                {t('search.dishes')}
              </div>
              <div className="space-y-1">
                {matchedDishes.map((d) => {
                  const key = 'd-' + (d.id || d.dish_id);
                  const isAct = activeIdx === indexOfKey(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => activateEntry({ kind: 'dish', key, dish: d })}
                      className={`w-full p-2 rounded-[14px] flex items-center gap-3 text-left cursor-pointer transition-colors ${
                        isAct ? 'bg-[var(--tov-brand-soft)]' : 'hover:bg-[var(--tov-bg-canvas)]'
                      }`}
                    >
                      <img
                        src={dishImageUrl(d.img_key, d.id, d.name || d.dish_name)}
                        alt={d.name}
                        className="w-11 h-11 rounded-[10px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[14px] text-[var(--tov-text-primary)] truncate flex items-center gap-1.5">
                          <span className="truncate">{d.name || d.dish_name}</span>
                          {(d as Dish & { similarity_pct?: number }).similarity_pct ? (
                            <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-bold shrink-0">
                              ✨ {(d as Dish & { similarity_pct?: number }).similarity_pct}%
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[12px] text-[var(--tov-text-muted)] truncate">
                          {(d as Dish & { match_reason?: string }).match_reason ||
                            `${REGION_LABEL[d.region || ''] || 'Món Việt'} · ${formatVnd(d.ref_price ?? d.price_vnd)}${d.calories ? ` · ${Math.round(d.calories)} kcal` : ''}`}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedPlaces.length > 0 && (
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)] px-2 mb-2">
                {lang === 'en' ? 'Verified Nearby Places' : 'Quán xác minh gần Biên Hòa'}
              </div>
              <div className="space-y-1">
                {matchedPlaces.map((p) => {
                  const key = 'p-' + (p.id || p.place_id);
                  const isAct = activeIdx === indexOfKey(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => activateEntry({ kind: 'place', key, place: p })}
                      className={`w-full p-2.5 rounded-[14px] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                        isAct ? 'bg-[var(--tov-brand-soft)]' : 'hover:bg-[var(--tov-bg-canvas)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-[10px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] flex items-center justify-center shrink-0">
                          <VnIcon name="pin" className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[13.5px] text-[var(--tov-text-primary)] truncate">
                            {p.name}
                          </div>
                          <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">
                            {p.address || 'Biên Hòa, Đồng Nai'}
                          </div>
                        </div>
                      </div>
                      {typeof p.rating === 'number' && p.rating > 0 && (
                        <span className="text-[12px] font-bold text-[var(--tov-herb)] shrink-0">
                          ★ {p.rating.toFixed(1)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedFeatures.length > 0 && (
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)] px-2 mb-2">
                {t('search.features')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {matchedFeatures.map((f) => {
                  const key = 'f-' + f.id + (f.tab || '');
                  const isAct = activeIdx === indexOfKey(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => activateEntry({ kind: 'feature', key, feature: f })}
                      className={`px-3.5 py-2.5 rounded-[12px] border text-left text-[13px] font-medium text-[var(--tov-text-primary)] cursor-pointer truncate transition-colors ${
                        isAct
                          ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)]/40'
                          : 'bg-[var(--tov-bg-canvas)] hover:border-[var(--tov-brand-primary)] border-[var(--tov-border-hairline)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {flatResults.length === 0 && (
            <div className="py-8 text-center text-[13.5px] text-[var(--tov-text-muted)]">{t('search.empty')}</div>
          )}
        </div>

        {/* Keyboard Navigation Hint Footer (Desktop only) */}
        <div className="hidden lg:flex px-4 py-2.5 bg-[var(--tov-bg-subtle)] border-t border-[var(--tov-border-hairline)] items-center justify-between text-[11px] text-[var(--tov-text-muted)]">
          <span>↑ ↓ Di chuyển · Enter Mở ngay · ESC Đóng</span>
          <span className="font-semibold text-[var(--tov-herb)]">Lá Guard · Lọc dị ứng</span>
        </div>
      </div>
    </div>
  );
}
