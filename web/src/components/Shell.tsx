import React, { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../lib/api';
import { IconName, MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { playSound } from '../lib/soundFx';
import { QuickSearchModal } from './QuickSearchModal';
import { FloatingMamWidget } from './FloatingMamWidget';
import { useBodyScrollLock } from './MobileSheet';
import type { AuthMe } from './AuthModal';

export type RouteId =
  | 'home'
  | 'explore'
  | 'mam'
  | 'nearby'
  | 'weekly'
  | 'saved'
  | 'fridge'
  | 'spin'
  | 'profile'
  | 'dish'
  | 'onboarding'
  | 'alerts'
  | 'community'
  | 'culture'
  | 'booking'
  | 'health'
  | 'workspaces'
  | 'landing';

export interface ShellProps {
  route: RouteId;
  onNavigate: (r: RouteId, extra?: { dishId?: string; prompt?: string; tab?: string }) => void;
  onBack: () => void;
  dark: boolean;
  onToggleTheme: () => void;
  userName: string;
  authMe?: AuthMe | null;
  onOpenAuth?: (mode: 'login' | 'register') => void;
  onLogout?: () => void;
  children: React.ReactNode;
}

const MOBILE_SUBPAGE_TITLE: Partial<Record<RouteId, { vi: string; en: string }>> = {
  dish: { vi: 'Chi tiết món ăn', en: 'Dish Recipe' },
  nearby: { vi: 'Quán gần xác minh', en: 'Verified Places' },
  weekly: { vi: 'Thực đơn 7 ngày', en: 'Weekly Meal Plan' },
  fridge: { vi: 'Tủ lạnh AI', en: 'Smart Fridge' },
  spin: { vi: 'Vòng quay & Hộp mù', en: 'Spin & Blind Box' },
  community: { vi: 'Ăn nhóm & Cộng đồng', en: 'Group & Community' },
  culture: { vi: 'Di sản & Dịch menu AI', en: 'Heritage & Menu AI' },
  booking: { vi: 'Đặt bàn & Voucher', en: 'Booking & Vouchers' },
  health: { vi: 'Dinh dưỡng & Low-GI', en: 'Nutrition & Low-GI' },
  alerts: { vi: 'Thông báo & Lịch nhắc', en: 'Alerts & Reminders' },
  onboarding: { vi: 'Đăng nhập & Khẩu vị', en: 'Login & Taste Setup' },
  workspaces: { vi: 'Quản trị & Đối tác', en: 'Admin & Partners' },
};

const UTILITIES: Array<{ id: RouteId; tab?: string; label: string; labelEn: string; icon: IconName; desc: string; descEn: string }> = [
  { id: 'spin', label: 'Vòng quay & Hộp mù', labelEn: 'Spin & Blind Box', icon: 'sparkles', desc: 'Quay ngẫu nhiên hợp khẩu vị', descEn: 'Taste-matched food wheel' },
  { id: 'fridge', label: 'Tủ lạnh AI', labelEn: 'AI Smart Fridge', icon: 'shield', desc: 'Quét mã vạch & cứu hạn dùng', descEn: 'Barcode scan & zero-waste' },
  { id: 'saved', label: 'Món đã lưu', labelEn: 'Saved Dishes', icon: 'bookmark', desc: 'Bộ sưu tập cá nhân', descEn: 'Your personal collection' },
  { id: 'community', tab: 'kitchen', label: 'Đóng góp công thức', labelEn: 'Contribute Recipe', icon: 'chefHat', desc: 'Đăng món gia đình & Bếp Sáng Tạo', descEn: 'Share family dishes & tips' },
  { id: 'community', tab: 'reviews', label: 'Đánh giá quán (GPS)', labelEn: 'GPS Place Reviews', icon: 'star', desc: 'Đọc & viết đánh giá xác thực quán', descEn: 'Verified check-in reviews' },
  { id: 'community', tab: 'poll', label: 'Ăn nhóm & Bình chọn', labelEn: 'Group Meal Polls', icon: 'users', desc: 'Phòng Vote nhóm & Chuỗi ngày', descEn: 'Vote with friends & streaks' },
  { id: 'culture', label: 'Di sản & Dịch menu AI', labelEn: 'Heritage & Menu AI', icon: 'globe', desc: 'Food Trail, Hộ chiếu & Translator', descEn: 'Food Trail & EN/KO/JA/ZH menu' },
  { id: 'booking', label: 'Đặt bàn & Voucher', labelEn: 'Booking & Vouchers', icon: 'utensils', desc: 'Giữ chỗ & Ưu đãi quán gần', descEn: 'Table booking & local deals' },
  { id: 'health', label: 'Dinh dưỡng & Low-GI', labelEn: 'Nutrition & Low-GI', icon: 'heart', desc: 'Macro Ring & Lịch sử bữa ăn', descEn: 'BMR/TDEE & meal tracker' },
  { id: 'alerts', label: 'Thông báo & Lịch nhắc', labelEn: 'Alerts & Reminders', icon: 'bell', desc: 'Nhắc trưa/tối thông minh', descEn: 'Smart meal notifications' },
  { id: 'onboarding', label: 'Đăng nhập & Khẩu vị', labelEn: 'Login & Taste Setup', icon: 'sliders', desc: 'OTP & Onboarding 5 bước', descEn: 'OTP & 5-step onboarding' },
  { id: 'workspaces', label: 'Quản trị & Đối tác', labelEn: 'Admin & Partners', icon: 'store', desc: 'Nhập món/quán, Quảng cáo & Phân tích', descEn: 'CMS, Merchant, Ads & Analytics' },
  { id: 'landing', label: 'Giới thiệu ứng dụng', labelEn: 'Product Overview', icon: 'compass', desc: 'Dành cho Thực khách, Chủ quán & Quảng cáo', descEn: 'For Diners, Restaurants & Ads' },
];

export function Shell({ route, onNavigate, onBack, dark, onToggleTheme, userName, authMe, onOpenAuth, onLogout, children }: ShellProps) {
  const { lang, setLang, t, soundEnabled, toggleSound, toast } = useAppUi();
  const [utilOpen, setUtilOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifItems, setNotifItems] = useState<Array<{ id: string; title?: string; body?: string; slot?: string; link?: string | null; read?: boolean; is_read?: boolean; read_at?: string | null; sent_at?: string; created_at?: string }>>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const prevUnreadRef = React.useRef<number | null>(null);
  const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));

  useEffect(() => {
    const goOff = () => setIsOffline(true);
    const goOn = () => setIsOffline(false);
    window.addEventListener('offline', goOff);
    window.addEventListener('online', goOn);
    return () => {
      window.removeEventListener('offline', goOff);
      window.removeEventListener('online', goOn);
    };
  }, []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const isLoggedIn = Boolean(authMe && !authMe.guest);
  useBodyScrollLock(mobileMenuOpen);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);
  const lastAlertFetchRef = React.useRef<number>(0);

  useEffect(() => {
    const openSearch = () => setSearchOpen(true);
    const openUtils = () => setMobileMenuOpen(true);
    const onScroll = () => setShowTopBtn((window.scrollY || 0) > 520);
    const onBip = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as unknown as { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> });
    };
    window.addEventListener('tov:open-quick-search', openSearch);
    window.addEventListener('tov:open-mobile-utilities', openUtils);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('beforeinstallprompt', onBip);
    return () => {
      window.removeEventListener('tov:open-quick-search', openSearch);
      window.removeEventListener('tov:open-mobile-utilities', openUtils);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('beforeinstallprompt', onBip);
    };
  }, []);

  const fetchUnreadAlerts = React.useCallback((announceNew = false) => {
    lastAlertFetchRef.current = Date.now();
    apiGet<{
      unread_count?: number;
      inbox?: Array<{ id: string; title?: string; body?: string; slot?: string; link?: string | null; read?: boolean; is_read?: boolean; read_at?: string | null; status?: string; sent_at?: string; created_at?: string }>;
      items?: Array<{ id: string; title?: string; body?: string; slot?: string; link?: string | null; read?: boolean; is_read?: boolean; read_at?: string | null; status?: string; sent_at?: string; created_at?: string }>;
    }>('/notifications')
      .then((res) => {
        const list = res.inbox || (res.items || []).filter((n) => n.status !== 'scheduled');
        setNotifItems(list.slice(0, 8));
        const nextUnread =
          typeof res.unread_count === 'number'
            ? res.unread_count
            : list.filter((n) => !(n.read || n.is_read || n.read_at)).length;
        if (announceNew && prevUnreadRef.current !== null && nextUnread > prevUnreadRef.current) {
          const newest = list.find((n) => !(n.read || n.is_read || n.read_at));
          toast(newest?.title ? `🔔 ${newest.title}` : `Bạn có ${nextUnread} thông báo mới!`, 'brand');
        }
        prevUnreadRef.current = nextUnread;
        setUnreadAlerts(nextUnread);
      })
      .catch(() => setUnreadAlerts(0));
  }, [toast]);

  useEffect(() => {
    fetchUnreadAlerts(false);
  }, [authMe?.id, fetchUnreadAlerts]);

  useEffect(() => {
    if (route === 'alerts' || Date.now() - lastAlertFetchRef.current > 60_000) {
      fetchUnreadAlerts(false);
    }
  }, [route, fetchUnreadAlerts]);

  useEffect(() => {
    const iv = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchUnreadAlerts(true);
      }
    }, 60_000);
    const onVis = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastAlertFetchRef.current > 45_000) {
        fetchUnreadAlerts(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(iv);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [fetchUnreadAlerts]);

  const markNotifRead = async (id: string) => {
    setNotifItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true, is_read: true } : n)));
    setUnreadAlerts((c) => Math.max(0, c - 1));
    await apiPost(`/notifications/${encodeURIComponent(id)}/read`, {}).catch(() => {});
  };

  const markAllNotifsRead = async () => {
    playSound('tap');
    const unread = notifItems.filter((n) => !(n.read || n.is_read || n.read_at));
    setNotifItems((prev) => prev.map((n) => ({ ...n, read: true, is_read: true })));
    setUnreadAlerts(0);
    prevUnreadRef.current = 0;
    await Promise.all(unread.map((n) => apiPost(`/notifications/${encodeURIComponent(n.id)}/read`, {}).catch(() => {})));
  };

  const mobileSubTitle = MOBILE_SUBPAGE_TITLE[route]?.[lang] || null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setUtilOpen(false);
        setNotifOpen(false);
        setAccountOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const desktopMain: Array<{ id: RouteId; label: string }> = [
    { id: 'home', label: t('nav.home') },
    { id: 'explore', label: t('nav.explore') },
    { id: 'mam', label: t('nav.mam') },
    { id: 'nearby', label: t('nav.places') },
    { id: 'weekly', label: t('nav.mealPlan') },
  ];

  const mobileTabs: Array<{ id: RouteId; label: string; icon: IconName }> = [
    { id: 'home', label: t('nav.home'), icon: 'home' },
    { id: 'explore', label: t('nav.explore'), icon: 'compass' },
    { id: 'mam', label: t('nav.mam'), icon: 'chefHat' },
    { id: 'saved', label: t('nav.saved'), icon: 'bookmark' },
    { id: 'profile', label: t('nav.profile'), icon: 'user' },
  ];

  const initials = (userName || 'VN')
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'VN';

  const utilActive = [
    'spin', 'fridge', 'saved', 'community', 'culture', 'booking', 'health', 'alerts', 'onboarding', 'workspaces',
  ].includes(route);

  return (
    <div className="min-h-screen bg-[var(--tov-bg-canvas)] text-[var(--tov-text-primary)] flex flex-col">
      {/* Mobbin-Grade 64px Crisp Desktop Top Bar with Centered Search Pill */}
      <header className="hidden lg:block sticky top-0 z-40 h-[64px] bg-[var(--tov-glass-nav)] backdrop-blur-xl border-b border-[var(--tov-border-hairline)]">
        <div className="max-w-[1440px] mx-auto h-full px-6 xl:px-10 flex items-center justify-between gap-3">
          {/* Left: Crisp Brand + Compact Nav */}
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => { setUtilOpen(false); onNavigate('home'); }}
              className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
            >
              <span className="w-8 h-8 rounded-[10px] bg-[var(--tov-brand-primary)] text-white flex items-center justify-center shadow-xs group-hover:scale-[1.03] transition-transform">
                <VnIcon name="home" className="w-[18px] h-[18px]" />
              </span>
              <span className="font-editorial font-extrabold text-[17px] tracking-[-0.03em] text-[var(--tov-text-primary)]">
                Taste of VN
              </span>
            </button>

            <nav className="flex items-center gap-1" aria-label="Điều hướng chính">
              {desktopMain.map((item) => {
                const active = route === item.id || (route === 'dish' && item.id === 'explore');
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => { setUtilOpen(false); onNavigate(item.id); }}
                    className={`px-3 py-2 rounded-full text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] font-semibold'
                        : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] hover:bg-[var(--tov-bg-elevated)]/60 font-medium'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setUtilOpen((v) => !v)}
                  className={`px-3 py-2 rounded-full text-[13px] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    utilActive || utilOpen
                      ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] font-semibold'
                      : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] hover:bg-[var(--tov-bg-elevated)]/60 font-medium'
                  }`}
                >
                  <span>{t('nav.more')}</span>
                  <span className="text-[10px] opacity-65">{utilOpen ? '▴' : '▾'}</span>
                </button>

                {utilOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      aria-hidden="true"
                      onClick={() => setUtilOpen(false)}
                    />
                    <div
                      className="absolute left-0 top-full mt-2.5 w-[500px] p-3 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] z-50"
                      style={{ boxShadow: 'var(--tov-shadow-float)' }}
                    >
                    <div className="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--tov-text-muted)]">
                      {t('nav.ecosystem')}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {UTILITIES.map((u) => {
                        const isCur = route === u.id;
                        return (
                          <button
                            key={u.id + u.label}
                            type="button"
                            onClick={() => { setUtilOpen(false); onNavigate(u.id, u.tab ? { tab: u.tab } : undefined); }}
                            className={`flex items-start gap-2.5 p-2.5 rounded-[12px] text-left transition-colors cursor-pointer ${
                              isCur ? 'bg-[var(--tov-brand-soft)]' : 'hover:bg-[var(--tov-bg-elevated)]'
                            }`}
                          >
                            <span
                              className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${
                                isCur
                                  ? 'bg-[var(--tov-brand-primary)] text-white'
                                  : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)]'
                              }`}
                            >
                              <VnIcon name={u.icon} className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[13px] font-semibold text-[var(--tov-text-primary)] truncate">
                                {lang === 'en' ? u.labelEn : u.label}
                              </span>
                              <span className="block text-[11px] text-[var(--tov-text-muted)] truncate">
                                {lang === 'en' ? u.descEn : u.desc}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  </>
                )}
              </div>
            </nav>
          </div>

          {/* Center: Mobbin-Style Rounded Search Pill */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Tìm kiếm nhanh (Ctrl+K)"
            className="hidden xl:flex items-center justify-between gap-2 w-[210px] 2xl:w-[280px] h-[38px] px-3.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)]/80 text-[var(--tov-text-muted)] text-[12.5px] transition-colors cursor-pointer shrink-0"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <VnIcon name="search" className="w-4 h-4 shrink-0" />
              <span className="truncate">{lang === 'en' ? 'Search dishes, places, tools...' : 'Tìm món ngon, quán gần...'}</span>
            </span>
            <kbd className="px-1.5 py-0.5 rounded-[6px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[10.5px] font-semibold text-[var(--tov-text-muted)] whitespace-nowrap shrink-0">
              Ctrl K
            </kbd>
          </button>

          {/* Right: Minimal Utility Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Tìm kiếm nhanh (Ctrl+K)"
              className="xl:hidden w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer"
            >
              <VnIcon name="search" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
              aria-label="Đổi ngôn ngữ giao diện VI / EN"
              title="Song ngữ VI / EN"
              className="h-9 px-3 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12px] font-bold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
            >
              {lang === 'vi' ? 'VI' : 'EN'}
            </button>
            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Tắt âm thanh hiệu ứng' : 'Bật âm thanh hiệu ứng'}
              title={soundEnabled ? 'Âm thanh: Đang bật' : 'Âm thanh: Đang tắt'}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors text-[14px] ${
                soundEnabled
                  ? 'bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)]'
                  : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] opacity-70'
              }`}
            >
              {soundEnabled ? '🔊' : '🔇'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Đổi chế độ sáng tối"
              title={dark ? 'Chế độ sáng' : 'Chế độ tối'}
              className="w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setUtilOpen(false);
                  setAccountOpen(false);
                  setNotifOpen((v) => {
                    const next = !v;
                    if (next) {
                      playSound('tap');
                      fetchUnreadAlerts(false);
                    }
                    return next;
                  });
                }}
                aria-label="Thông báo & Lịch nhắc"
                title="Thông báo & Lịch nhắc"
                className={`relative w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  route === 'alerts' || notifOpen
                    ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                    : 'bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)]'
                }`}
              >
                <VnIcon name="bell" className="w-4 h-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--tov-brand-primary)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadAlerts > 9 ? '9+' : unreadAlerts}
                  </span>
                )}
              </button>
              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => setNotifOpen(false)} />
                  <div
                    className="absolute right-0 top-full mt-2.5 w-[360px] rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] z-50 overflow-hidden"
                    style={{ boxShadow: 'var(--tov-shadow-float)' }}
                  >
                    <div className="px-4 py-3 border-b border-[var(--tov-border-hairline)] flex items-center justify-between gap-2">
                      <div className="font-semibold text-[14px] text-[var(--tov-text-primary)] flex items-center gap-1.5">
                        <span>🔔 Thông báo</span>
                        {unreadAlerts > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px] font-bold">
                            {unreadAlerts} mới
                          </span>
                        )}
                      </div>
                      {unreadAlerts > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotifsRead}
                          className="text-[11.5px] font-semibold text-[var(--tov-herb)] hover:underline cursor-pointer"
                        >
                          Đọc tất cả
                        </button>
                      )}
                    </div>
                    <div className="max-h-[340px] overflow-y-auto divide-y divide-[var(--tov-border-hairline)]">
                      {notifItems.length === 0 ? (
                        <div className="p-6 text-center space-y-1.5">
                          <div className="text-[24px]">🔕</div>
                          <div className="text-[13px] font-semibold text-[var(--tov-text-primary)]">Chưa có thông báo nào</div>
                          <p className="text-[12px] text-[var(--tov-text-muted)]">
                            Nhắc bữa ăn, kết quả duyệt quán/món hoặc phản hồi từ chủ quán sẽ hiện ngay tại đây.
                          </p>
                        </div>
                      ) : (
                        notifItems.map((n) => {
                          const isUnread = !(n.read || n.is_read || n.read_at);
                          return (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                if (isUnread) markNotifRead(n.id);
                                setNotifOpen(false);
                                if (n.link && n.link.startsWith('/community')) onNavigate('community', { tab: n.link.includes('kitchen') ? 'kitchen' : 'reviews' });
                                else if (n.link && n.link.startsWith('/nearby')) onNavigate('nearby');
                                else onNavigate('alerts');
                              }}
                              className={`w-full px-4 py-3 text-left hover:bg-[var(--tov-bg-elevated)]/65 transition-colors flex items-start gap-2.5 cursor-pointer ${
                                isUnread ? 'bg-[var(--tov-brand-soft)]/35' : ''
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${isUnread ? 'bg-[var(--tov-brand-primary)]' : 'bg-transparent'}`} />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-[12.5px] font-semibold text-[var(--tov-text-primary)] line-clamp-1">
                                  {n.title || 'Thông báo từ Taste of Vietnam'}
                                </div>
                                {n.body && (
                                  <div className="text-[12px] text-[var(--tov-text-secondary)] line-clamp-2 leading-snug">
                                    {n.body}
                                  </div>
                                )}
                                {(n.sent_at || n.created_at) && (
                                  <div className="text-[10.5px] text-[var(--tov-text-muted)]">
                                    {new Date(n.sent_at || n.created_at || '').toLocaleString('vi-VN')}
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                    <div className="px-4 py-2.5 bg-[var(--tov-bg-canvas)] border-t border-[var(--tov-border-hairline)] flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onNavigate('alerts');
                        }}
                        className="text-[12px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
                      >
                        Xem tất cả & Cài đặt lịch nhắc bữa →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
            {isLoggedIn && ['merchant', 'merchant_owner', 'merchant_staff', 'admin', 'super_admin', 'ops_admin', 'content_moderator'].includes(authMe?.role || '') && (
              <button
                type="button"
                onClick={() => { setUtilOpen(false); onNavigate('workspaces'); }}
                className="px-3.5 h-9 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                {['admin', 'super_admin', 'ops_admin', 'content_moderator'].includes(authMe?.role || '')
                  ? (lang === 'en' ? 'Admin' : 'Quản trị')
                  : (lang === 'en' ? 'Partner' : 'Cổng Quán')}
              </button>
            )}
            {isLoggedIn ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-label="Tài khoản của tôi"
                  className="h-9 pl-1.5 pr-3 rounded-full border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)] text-[12.5px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-all"
                >
                  <span className="w-6 h-6 rounded-full bg-[var(--tov-brand-primary)] text-white text-[11px] font-bold flex items-center justify-center">
                    {initials}
                  </span>
                  <span className="max-w-[110px] truncate">{authMe?.name || userName || authMe?.email || 'Tài khoản'}</span>
                </button>
                {accountOpen && (
                  <>
                    <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => setAccountOpen(false)} />
                    <div
                      className="absolute right-0 top-full mt-2 w-[240px] p-2 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] z-50 space-y-1"
                      style={{ boxShadow: 'var(--tov-shadow-float)' }}
                    >
                      <div className="px-3 py-2 border-b border-[var(--tov-border-hairline)]">
                        <div className="text-[13px] font-semibold truncate">{authMe?.name || userName}</div>
                        <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">{authMe?.email || authMe?.phone}</div>
                        <div className="mt-1 inline-block px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-bold uppercase">
                          {authMe?.role}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setAccountOpen(false); onNavigate('profile'); }}
                        className="w-full px-3 py-2 rounded-[10px] text-left text-[13px] font-medium hover:bg-[var(--tov-bg-elevated)] cursor-pointer"
                      >
                        Hồ sơ & Bảo mật
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAccountOpen(false); onNavigate('workspaces'); }}
                        className="w-full px-3 py-2 rounded-[10px] text-left text-[13px] font-medium hover:bg-[var(--tov-bg-elevated)] cursor-pointer"
                      >
                        Quản trị & Cổng Đối tác
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAccountOpen(false); onLogout?.(); }}
                        className="w-full px-3 py-2 rounded-[10px] text-left text-[13px] font-semibold text-[var(--tov-danger)] hover:bg-[var(--tov-danger-soft)] cursor-pointer"
                      >
                        Đăng xuất
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth?.('login')}
                className="px-4 h-9 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold hover:opacity-90 cursor-pointer transition-opacity whitespace-nowrap"
              >
                {lang === 'en' ? 'Sign in' : 'Đăng nhập'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Sticky Mobile Top Brand & Quick Auth Bar on Root Tabs */}
      {!mobileSubTitle && (
        <header
          className="lg:hidden sticky top-0 z-30 pt-[env(safe-area-inset-top)] px-3 min-[380px]:px-3.5 bg-[var(--tov-glass-nav)] backdrop-blur-xl border-b border-[var(--tov-border-hairline)] flex items-center justify-between gap-1.5 min-[380px]:gap-2"
          style={{ height: 'var(--tov-mob-header-h)' }}
        >
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-1.5 min-[380px]:gap-2 shrink-0 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-[9px] bg-[var(--tov-brand-primary)] text-white flex items-center justify-center">
              <VnIcon name="home" className="w-[15px] h-[15px]" />
            </span>
            <span className="font-editorial font-extrabold text-[14.5px] min-[380px]:text-[15px] tracking-[-0.03em] text-[var(--tov-text-primary)] whitespace-nowrap">
              Taste of VN
            </span>
          </button>

          <div className="flex items-center gap-1 min-[380px]:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Tìm kiếm nhanh"
              className="w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            >
              <VnIcon name="search" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Đổi chế độ sáng tối"
              title={dark ? 'Chế độ sáng' : 'Chế độ tối'}
              className="w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            >
              <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở tất cả tiện ích"
              className={`relative w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 rounded-full flex items-center justify-center cursor-pointer active:scale-95 transition-transform ${
                utilActive || mobileMenuOpen
                  ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                  : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)]'
              }`}
            >
              <VnIcon name="sliders" className="w-4 h-4" />
              {unreadAlerts > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--tov-brand-primary)] text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums">
                  {unreadAlerts > 9 ? '9+' : unreadAlerts}
                </span>
              )}
            </button>
            {isLoggedIn ? (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="h-8 min-[380px]:h-9 pl-1 pr-1 min-[400px]:pr-2.5 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="w-6 h-6 rounded-full bg-[var(--tov-brand-primary)] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                  {initials}
                </span>
                <span className="hidden min-[400px]:inline max-w-[64px] truncate">{authMe?.name || userName}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth?.('login')}
                className="px-2.5 min-[380px]:px-3.5 h-8 min-[380px]:h-9 rounded-full bg-[var(--tov-brand-primary)] text-white text-[11.5px] min-[380px]:text-[12px] font-semibold cursor-pointer active:scale-95 transition-transform whitespace-nowrap"
              >
                {lang === 'en' ? 'Sign in' : 'Đăng nhập'}
              </button>
            )}
          </div>
        </header>
      )}

      {/* Sticky iOS-Style Mobile Top Back Bar on ALL 12 Sub-Screens (Zero Dead-Ends) */}
      {mobileSubTitle && (
        <header
          className="lg:hidden sticky top-0 z-30 pt-[env(safe-area-inset-top)] px-2.5 bg-[var(--tov-glass-nav)] backdrop-blur-xl border-b border-[var(--tov-border-hairline)] flex items-center justify-between gap-1.5"
          style={{ height: 'var(--tov-mob-header-h)' }}
        >
          <button
            type="button"
            onClick={onBack}
            aria-label="Quay lại trang trước"
            className="inline-flex items-center gap-1 h-9 pl-1.5 pr-2.5 rounded-full text-[13px] font-semibold text-[var(--tov-text-primary)] active:bg-[var(--tov-bg-elevated)] cursor-pointer shrink-0"
          >
            <VnIcon name="arrowLeft" className="w-[17px] h-[17px]" />
            <span>{lang === 'en' ? 'Back' : 'Quay lại'}</span>
          </button>

          <div className="font-editorial text-[14.5px] text-[var(--tov-text-primary)] truncate text-center flex-1">
            {mobileSubTitle}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Tìm kiếm nhanh"
              className="w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            >
              <VnIcon name="search" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Đổi chế độ sáng tối"
              className="w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            >
              <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở tất cả tiện ích"
              className={`relative w-9 h-9 rounded-full flex items-center justify-center cursor-pointer active:scale-95 transition-transform ${
                utilActive || mobileMenuOpen
                  ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                  : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)]'
              }`}
            >
              <VnIcon name="sliders" className="w-4 h-4" />
              {unreadAlerts > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--tov-brand-primary)] text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums">
                  {unreadAlerts > 9 ? '9+' : unreadAlerts}
                </span>
              )}
            </button>
          </div>
        </header>
      )}

      {/* Offline Kitchen Mode Banner */}
      {isOffline && (
        <div className="bg-[#FEF3C7] dark:bg-amber-950/90 text-[#92400E] dark:text-amber-200 border-b border-amber-400/40 px-4 py-2 text-center text-[12.5px] font-semibold">
          📡 Đang ngoại tuyến — Các công thức đã xem vẫn sẵn sàng để nấu trong bếp. Kết nối mạng để đồng bộ dữ liệu mới.
        </div>
      )}

      {/* Main Page Content */}
      <main className={`flex-1 w-full ${route === 'mam' ? '' : 'pb-[calc(64px+env(safe-area-inset-bottom,0px))]'} lg:pb-0`}>{children}</main>

      {/* Crisp iOS-Style 5-Tab Bottom Bar — Flush to bottom edge with zero dead space */}
      <nav
        aria-label="Điều hướng di động"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--tov-glass-nav)] backdrop-blur-xl border-t border-[var(--tov-border-hairline)] px-1.5 pt-1 pb-[env(safe-area-inset-bottom,0px)] grid grid-cols-5 items-center"
        style={{ height: 'var(--tov-mob-nav-h)', transform: 'translateZ(0)' }}
      >
        {mobileTabs.map((item) => {
          const active = route === item.id || (route === 'dish' && item.id === 'explore');
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => { setMobileMenuOpen(false); onNavigate(item.id); }}
              className={`flex flex-col items-center justify-center gap-0.5 h-[48px] cursor-pointer transition-colors ${
                active ? 'text-[var(--tov-brand-primary)] font-semibold' : 'text-[var(--tov-text-muted)] font-medium'
              }`}
            >
              <span
                className={`w-10 h-6 rounded-full flex items-center justify-center transition-colors ${
                  active ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]' : ''
                }`}
              >
                <VnIcon name={item.icon} className="w-[18px] h-[18px]" />
              </span>
              <span className="text-[10px] leading-none tracking-[-0.01em]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile iOS Bottom Sheet for All Utilities & Quick Settings */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tiện ích & Điều hướng"
          className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="tov-sheet-up w-full max-h-[84dvh] overflow-y-auto rounded-t-[26px] bg-[var(--tov-bg-surface)] border-t border-[var(--tov-border-hairline)] p-5 pb-[max(24px,env(safe-area-inset-bottom))] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[var(--tov-border-strong)] mx-auto" />
            <div className="flex items-center justify-between gap-2">
              <div className="font-editorial text-[18px]">Tiện ích & Điều hướng</div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
                  className="px-3 h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-bold cursor-pointer"
                >
                  {lang === 'vi' ? 'VI' : 'EN'}
                </button>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] flex items-center justify-center cursor-pointer"
                >
                  <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Đóng"
                  className="w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] flex items-center justify-center cursor-pointer"
                >
                  <VnIcon name="x" className="w-4 h-4" />
                </button>
              </div>
            </div>

            {installPrompt && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await installPrompt.prompt();
                    await installPrompt.userChoice;
                  } catch {
                    // ignore
                  }
                  setInstallPrompt(null);
                  setMobileMenuOpen(false);
                }}
                className="w-full p-3 rounded-[16px] bg-[var(--tov-brand-soft)] border border-[var(--tov-brand-primary)]/30 text-[var(--tov-brand-primary)] text-[13px] font-semibold flex items-center justify-between cursor-pointer"
              >
                <span>📲 Cài ứng dụng Taste of VN lên màn hình chính</span>
                <span>Cài ngay →</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onNavigate('home'); }}
                className="flex items-center gap-2.5 p-3 rounded-[14px] bg-[var(--tov-bg-elevated)] text-left active:scale-[0.98] transition-transform cursor-pointer"
              >
                <VnIcon name="home" className="w-4 h-4 text-[var(--tov-brand-primary)] shrink-0" />
                <span className="text-[13px] font-semibold">{lang === 'en' ? 'Back Home' : 'Về Trang chủ'}</span>
              </button>
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onNavigate('nearby'); }}
                className="flex items-center gap-2.5 p-3 rounded-[14px] bg-[var(--tov-bg-elevated)] text-left active:scale-[0.98] transition-transform cursor-pointer"
              >
                <VnIcon name="pin" className="w-4 h-4 text-[var(--tov-brand-primary)] shrink-0" />
                <span className="text-[13px] font-semibold">{lang === 'en' ? 'Nearby Places' : 'Quán gần đây'}</span>
              </button>
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onNavigate('weekly'); }}
                className="flex items-center gap-2.5 p-3 rounded-[14px] bg-[var(--tov-bg-elevated)] text-left active:scale-[0.98] transition-transform cursor-pointer"
              >
                <VnIcon name="calendar" className="w-4 h-4 text-[var(--tov-brand-primary)] shrink-0" />
                <span className="text-[13px] font-semibold">{t('nav.mealPlan')}</span>
              </button>
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onNavigate('mam'); }}
                className="flex items-center gap-2.5 p-3 rounded-[14px] bg-[var(--tov-bg-elevated)] text-left active:scale-[0.98] transition-transform cursor-pointer"
              >
                <VnIcon name="chefHat" className="w-4 h-4 text-[var(--tov-brand-primary)] shrink-0" />
                <span className="text-[13px] font-semibold">Măm AI Chef</span>
              </button>
              {UTILITIES.map((u) => (
                <button
                  key={u.id + u.label}
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onNavigate(u.id, u.tab ? { tab: u.tab } : undefined); }}
                  className={`flex items-center justify-between gap-2 p-3 rounded-[14px] text-left active:scale-[0.98] transition-transform cursor-pointer ${
                    route === u.id && !u.tab ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]' : 'bg-[var(--tov-bg-elevated)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <VnIcon name={u.icon} className="w-4 h-4 shrink-0" />
                    <span className="text-[13px] font-semibold truncate">{lang === 'en' ? u.labelEn : u.label}</span>
                  </span>
                  {u.id === 'alerts' && unreadAlerts > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[10px] font-bold shrink-0 tabular-nums">
                      {unreadAlerts > 9 ? '9+' : unreadAlerts}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Subtle Back-to-Top Floating Button on Long Pages (stacked cleanly above Desktop Măm AI button) */}
      {showTopBtn && route !== 'mam' && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Lên đầu trang"
          title="Lên đầu trang"
          className="no-print fixed right-4 bottom-[calc(var(--tov-mob-nav-h)+72px)] lg:bottom-[96px] lg:right-[34px] z-30 w-10 h-10 rounded-full bg-[var(--tov-bg-surface)]/95 border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] shadow-md hover:border-[var(--tov-brand-primary)] flex items-center justify-center text-[16px] font-bold cursor-pointer backdrop-blur-md transition-all"
        >
          ↑
        </button>
      )}

      {/* Animated Floating Desktop Măm AI + Quick Feedback Widget */}
      <FloatingMamWidget route={route} onNavigate={onNavigate} />

      <QuickSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={onNavigate}
      />
    </div>
  );
}
