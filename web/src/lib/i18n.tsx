import React, { createContext, useCallback, useContext, useState } from 'react';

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
    'home.laGuard': 'Lá Guard đang lọc cứng dị ứng',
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
    'search.dishes': 'Safe Dishes (Lá Guard Filtered)',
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

interface AppUiContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
  toast: (text: string, tone?: ToastItem['tone']) => void;
}

const AppUiContext = createContext<AppUiContextValue>({
  lang: 'vi',
  setLang: () => {},
  t: (k) => DICT.vi[k] || k,
  toast: () => {},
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

  const toast = useCallback((text: string, tone: ToastItem['tone'] = 'herb') => {
    const id = 't-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 3400);
  }, []);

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
    <AppUiContext.Provider value={{ lang, setLang, t, toast }}>
      {children}
      {/* Global System Toasts (STATE-04) */}
      <div
        aria-live="polite"
        className="fixed bottom-[calc(66px+env(safe-area-inset-bottom,0px))] inset-x-4 sm:left-auto sm:right-6 lg:bottom-6 z-50 flex flex-col gap-2 pointer-events-none sm:max-w-[360px]"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`px-4 py-3 rounded-[16px] text-[13px] font-medium shadow-lg pointer-events-auto border ${
              item.tone === 'herb'
                ? 'bg-[var(--tov-herb)] text-[#FFFFFF] border-transparent'
                : item.tone === 'brand'
                  ? 'bg-[var(--tov-brand-primary)] text-[#FFFFFF] border-transparent'
                  : item.tone === 'danger'
                    ? 'bg-[var(--tov-danger)] text-[#FFFFFF] border-transparent'
                    : 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-white/10'
            }`}
          >
            {item.text}
          </div>
        ))}
      </div>
    </AppUiContext.Provider>
  );
}

export function useAppUi() {
  return useContext(AppUiContext);
}
