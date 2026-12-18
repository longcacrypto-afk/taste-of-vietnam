import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { isSoundEnabled, playSound, setSoundEnabled } from './soundFx';

export type Lang = 'vi' | 'en';

const DICT: Record<Lang, Record<string, string>> = {
  vi: {
    'nav.home': 'Hôm nay',
    'nav.explore': 'Khám phá',
    'nav.mam': 'Măm AI',
    'nav.places': 'Quán gần',
    'nav.mealPlan': 'Thực đơn tuần',
    'nav.more': 'Tiện ích',
    'nav.saved': 'Đã lưu',
    'nav.profile': 'Hồ sơ',
    'nav.search': 'Tìm món, quán, chức năng... (Ctrl+K)',
    'nav.themeLight': 'Sáng',
    'nav.weather': 'Đang cập nhật thời tiết...',
    'nav.ecosystem': 'Toàn bộ hệ sinh thái Taste of Vietnam',
    'nav.admin': 'Quản trị',
    'home.greeting': 'Hôm nay ăn gì?',
    'home.laGuard': 'Lá Guard · Lọc theo dị ứng khai báo',
    'home.dineOut': 'Đi ăn quán',
    'home.cookHome': 'Tự nấu',
    'home.topPick': 'Gợi ý hàng đầu',
    'home.dineOutCta': 'Đi ăn · Quán đang mở',
    'home.viewRecipe': 'Xem công thức',
    'home.findPlaces': 'Tìm quán gần',
    'home.nextPicks': 'Gợi ý tiếp theo cho bạn',
    'home.refresh': 'Đổi gợi ý',
    'home.viewAll': 'Xem tất cả →',
    'home.dishesCount': 'món',
    'search.title': 'Tìm kiếm nhanh toàn ứng dụng',
    'search.placeholder': 'Gõ tên món (pho, com tam...), quán ăn hoặc chức năng...',
    'search.dishes': 'Món ăn an toàn (đã lọc Lá Guard)',
    'search.features': 'Chức năng & Tiện ích',
    'search.empty': 'Không tìm thấy kết quả phù hợp.',
    'toast.saved': 'Đã lưu vào bộ sưu tập cá nhân',
    'toast.loggedMeal': 'Đã ghi nhận bữa ăn vào lịch sử & chỉ số hôm nay',
    'toast.langSwitched': 'Đã chuyển sang Tiếng Việt',
  },
  en: {
    'nav.home': 'Today',
    'nav.explore': 'Explore',
    'nav.mam': 'Măm AI',
    'nav.places': 'Places',
    'nav.mealPlan': 'Meal Plan',
    'nav.more': 'Tools',
    'nav.saved': 'Saved',
    'nav.profile': 'Profile',
    'nav.search': 'Search dishes, places, tools... (Ctrl+K)',
    'nav.themeLight': 'Light',
    'nav.weather': 'Updating weather...',
    'nav.ecosystem': 'Full Taste of Vietnam Ecosystem',
    'nav.admin': 'Admin',
    'home.greeting': 'What to eat today?',
    'home.laGuard': 'Lá Guard allergy filter active',
    'home.dineOut': 'Dine out',
    'home.cookHome': 'Cook at home',
    'home.topPick': 'Top Pick',
    'home.dineOutCta': 'Dine out · Open now',
    'home.viewRecipe': 'View recipe',
    'home.findPlaces': 'Find nearby places',
    'home.nextPicks': 'More picks for you',
    'home.refresh': 'Refresh',
    'home.viewAll': 'View all →',
    'home.dishesCount': 'dishes',
    'search.title': 'Instant Command Search',
    'search.placeholder': 'Search Vietnamese dishes (pho, com tam...), places or features...',
    'search.dishes': 'Filtered Dishes (Lá Guard)',
    'search.features': 'App Features & Workspaces',
    'search.empty': 'No matching results found.',
    'toast.saved': 'Saved to your collection',
    'toast.loggedMeal': 'Logged meal to your eating history & daily stats',
    'toast.langSwitched': 'Switched interface labels to English (VI/EN)',
  },
};

export interface ToastItem {
  id: string;
  text: string;
  tone?: 'herb' | 'brand' | 'espresso' | 'danger';
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'brand' | 'espresso';
}

interface AppUiContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
  toast: (text: string, tone?: ToastItem['tone']) => void;
  soundEnabled: boolean;
  toggleSound: () => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const AppUiContext = createContext<AppUiContextValue>({
  lang: 'vi',
  setLang: () => {},
  t: (k) => DICT.vi[k] || k,
  toast: () => {},
  soundEnabled: true,
  toggleSound: () => {},
  confirm: async () => true,
});

export function AppUiProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      return window.localStorage.getItem('tov_lang') === 'en' ? 'en' : 'vi';
    } catch {
      return 'vi';
    }
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => isSoundEnabled());
  const [confirmReq, setConfirmReq] = useState<ConfirmOptions | null>(null);
  const confirmResolverRef = useRef<((ok: boolean) => void) | null>(null);

  const toast = useCallback((text: string, tone: ToastItem['tone'] = 'herb') => {
    const id = 't-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    playSound(tone === 'danger' ? 'danger' : 'notify');
    setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 3600);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabledState((prev) => {
      const next = !prev;
      setSoundEnabled(next);
      if (next) playSound('notify');
      return next;
    });
  }, []);

  const confirm = useCallback((opts: ConfirmOptions): Promise<boolean> => {
    playSound(opts.tone === 'danger' || !opts.tone ? 'danger' : 'tap');
    return new Promise<boolean>((resolve) => {
      if (confirmResolverRef.current) {
        confirmResolverRef.current(false);
      }
      confirmResolverRef.current = resolve;
      setConfirmReq({
        confirmLabel: 'Xác nhận xóa',
        cancelLabel: 'Hủy',
        tone: 'danger',
        ...opts,
      });
    });
  }, []);

  const resolveConfirm = useCallback((ok: boolean) => {
    const fn = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmReq(null);
    if (fn) fn(ok);
  }, []);

  useEffect(() => {
    if (!confirmReq) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resolveConfirm(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmReq, resolveConfirm]);

  const setLang = useCallback(
    (l: Lang) => {
      setLangState(l);
      try {
        window.localStorage.setItem('tov_lang', l);
      } catch {
        // ignore
      }
      toast(DICT[l]['toast.langSwitched'], 'espresso');
    },
    [toast]
  );

  const t = useCallback((key: string) => DICT[lang][key] || DICT.vi[key] || key, [lang]);

  return (
    <AppUiContext.Provider value={{ lang, setLang, t, toast, soundEnabled, toggleSound, confirm }}>
      {children}

      {/* Global Branded Confirm-Before-Delete Modal */}
      {confirmReq && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={confirmReq.title}
          onClick={() => resolveConfirm(false)}
          className="no-print fixed inset-0 z-[70] bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[400px] rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] shadow-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center text-[18px] shrink-0 ${
                  confirmReq.tone === 'danger'
                    ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                    : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                }`}
              >
                {confirmReq.tone === 'danger' ? '⚠️' : 'ℹ️'}
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="font-editorial font-semibold text-[19px] leading-snug text-[var(--tov-text-primary)]">
                  {confirmReq.title}
                </h3>
                <p className="text-[13px] leading-relaxed text-[var(--tov-text-secondary)]">
                  {confirmReq.message}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="px-4 py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] text-[13px] font-semibold cursor-pointer transition-colors"
              >
                {confirmReq.cancelLabel || 'Hủy'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => resolveConfirm(true)}
                className={`px-4 py-2 rounded-full text-white text-[13px] font-semibold cursor-pointer transition-opacity hover:opacity-92 ${
                  confirmReq.tone === 'danger'
                    ? 'bg-[var(--tov-danger)]'
                    : confirmReq.tone === 'brand'
                      ? 'bg-[var(--tov-brand-primary)]'
                      : 'bg-[var(--tov-espresso)]'
                }`}
              >
                {confirmReq.confirmLabel || 'Xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global System Toasts (Desktop top-right below navbar, Mobile above bottom nav) */}
      <div
        aria-live="polite"
        className="no-print fixed bottom-[calc(66px+env(safe-area-inset-bottom,0px))] inset-x-4 sm:left-auto sm:right-6 lg:top-[84px] lg:bottom-auto z-50 flex flex-col gap-2 pointer-events-none sm:max-w-[380px]"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`px-4 py-3 rounded-[16px] text-[13px] font-medium shadow-lg pointer-events-auto border flex items-center gap-2 ${
              item.tone === 'herb'
                ? 'bg-[var(--tov-herb)] text-[#FFFFFF] border-transparent'
                : item.tone === 'brand'
                  ? 'bg-[var(--tov-brand-primary)] text-[#FFFFFF] border-transparent'
                  : item.tone === 'danger'
                    ? 'bg-[var(--tov-danger)] text-[#FFFFFF] border-transparent'
                    : 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-white/10'
            }`}
          >
            <span className="shrink-0 text-[14px]">
              {item.tone === 'danger' ? '⚠️' : item.tone === 'herb' ? '✓' : '🔔'}
            </span>
            <span>{item.text}</span>
          </div>
        ))}
      </div>
    </AppUiContext.Provider>
  );
}

export function useAppUi() {
  return useContext(AppUiContext);
}
