import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, Dish, formatVnd, REGION_LABEL } from '../lib/api';
import { dishImageUrl } from '../lib/imageMap';
import { VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from './Shell';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}

const FEATURES: Array<{ id: RouteId; label: string; keywords: string }> = [
  { id: 'home', label: 'Hôm nay ăn gì · Today', keywords: 'home hom nay goi y today' },
  { id: 'explore', label: 'Khám phá 158 món · Explore', keywords: 'explore kham pha tim mon' },
  { id: 'mam', label: 'Măm AI Chef · Chat & Vision', keywords: 'mam ai chat anh vision tro ly' },
  { id: 'nearby', label: 'Quán gần xác minh · Places Map', keywords: 'quan gan ban do map places' },
  { id: 'weekly', label: 'Thực đơn 7 ngày & Đi chợ · Meal Plan', keywords: 'thuc don tuan di cho meal plan grocery' },
  { id: 'fridge', label: 'Tủ lạnh AI & Quét GS1 · Smart Fridge', keywords: 'tu lanh barcode gs1 fridge het han' },
  { id: 'spin', label: 'Vòng quay & Hộp mù · Spin & Blind Box', keywords: 'quay mon vong quay hop mu blind box spin' },
  { id: 'saved', label: 'Món đã lưu · Saved Collections', keywords: 'da luu bo suu tap saved' },
  { id: 'community', label: 'Ăn nhóm & Bếp Sáng Tạo · Community', keywords: 'vote nhom cong dong bep sang tao poll' },
  { id: 'culture', label: 'Di sản, Food Trail & Dịch menu · Culture', keywords: 'di san food trail dich menu translator culture' },
  { id: 'booking', label: 'Đặt bàn & Ví Voucher · Booking', keywords: 'dat ban voucher thanh toan sandbox booking' },
  { id: 'health', label: 'Dinh dưỡng & Low-GI · Nutrition', keywords: 'dinh duong calo macro low gi nutrition health' },
  { id: 'alerts', label: 'Thông báo & Lịch nhắc · Alerts', keywords: 'thong bao lich nhac alerts' },
  { id: 'onboarding', label: 'Đăng nhập OTP & Khẩu vị 5 bước · Onboarding', keywords: 'dang nhap otp khau vi login onboarding' },
  { id: 'profile', label: 'Hồ sơ, Hộ ăn & Lá Guard · Profile', keywords: 'ho so la guard di ung ho an profile pdpd' },
  { id: 'workspaces', label: 'Đối tác, Quảng cáo, CMS & Analytics · Partner', keywords: 'chu quan merchant ads admin cms analytics b2g partner' },
];

export function QuickSearchModal({ open, onClose, onNavigate }: QuickSearchModalProps) {
  const { t } = useAppUi();
  const [query, setQuery] = useState('');
  const [dishes, setDishes] = useState<Dish[]>([]);

  useEffect(() => {
    if (!open) return;
    if (dishes.length === 0) {
      apiGet<{ items?: Dish[] }>('/dishes?limit=80')
        .then((r) => setDishes(r.items || []))
        .catch(() => {});
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, dishes.length, onClose]);

  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const matchedDishes = useMemo(() => {
    const q = norm(query.trim());
    const list = q ? dishes.filter((d) => norm(d.name || '').includes(q)) : dishes;
    return list.slice(0, 6);
  }, [dishes, query]);

  const matchedFeatures = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return FEATURES.slice(0, 6);
    return FEATURES.filter((f) => norm(f.label + ' ' + f.keywords).includes(q)).slice(0, 6);
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#161311]/55 backdrop-blur-sm flex items-start justify-center pt-[10vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[620px] rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-[var(--tov-border-hairline)] flex items-center gap-3">
          <VnIcon name="search" className="w-5 h-5 text-[var(--tov-brand-primary)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search.placeholder')}
            className="flex-1 bg-transparent text-[15px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-muted)] cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto p-4 space-y-5">
          {matchedDishes.length > 0 && (
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)] px-2 mb-2">
                {t('search.dishes')}
              </div>
              <div className="space-y-1">
                {matchedDishes.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      onNavigate('dish', { dishId: d.id });
                      onClose();
                    }}
                    className="w-full p-2 rounded-[14px] hover:bg-[var(--tov-bg-canvas)] flex items-center gap-3 text-left cursor-pointer"
                  >
                    <img
                      src={dishImageUrl(d.img_key, d.id)}
                      alt={d.name}
                      className="w-11 h-11 rounded-[10px] object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[14px] text-[var(--tov-text-primary)] truncate">{d.name}</div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">
                        {REGION_LABEL[d.region || ''] || 'Món Việt'} · {formatVnd(d.ref_price)} · {d.calories || 450} kcal
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedFeatures.length > 0 && (
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)] px-2 mb-2">
                {t('search.features')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {matchedFeatures.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      onNavigate(f.id);
                      onClose();
                    }}
                    className="px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] hover:border-[var(--tov-brand-primary)] border border-[var(--tov-border-hairline)] text-left text-[13px] font-medium text-[var(--tov-text-primary)] cursor-pointer truncate"
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedDishes.length === 0 && matchedFeatures.length === 0 && (
            <div className="py-8 text-center text-[13.5px] text-[var(--tov-text-muted)]">{t('search.empty')}</div>
          )}
        </div>
      </div>
    </div>
  );
}
