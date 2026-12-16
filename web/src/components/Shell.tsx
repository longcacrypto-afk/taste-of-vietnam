import React, { useEffect, useState } from 'react';
import { IconName, MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { QuickSearchModal } from './QuickSearchModal';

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
  | 'workspaces';

export interface ShellProps {
  route: RouteId;
  onNavigate: (r: RouteId, extra?: { dishId?: string; prompt?: string }) => void;
  dark: boolean;
  onToggleTheme: () => void;
  userName: string;
  children: React.ReactNode;
}

const DESKTOP_MAIN: Array<{ id: RouteId; label: string }> = [
  { id: 'home', label: 'Hôm nay' },
  { id: 'explore', label: 'Khám phá' },
  { id: 'mam', label: 'Măm AI' },
  { id: 'nearby', label: 'Quán gần' },
  { id: 'weekly', label: 'Thực đơn tuần' },
];

const UTILITIES: Array<{ id: RouteId; label: string; icon: IconName; desc: string }> = [
  { id: 'spin', label: 'Vòng quay món', icon: 'sparkles', desc: 'Quay món hợp khẩu vị' },
  { id: 'fridge', label: 'Tủ lạnh AI', icon: 'shield', desc: 'Quét mã vạch & cứu hạn dùng' },
  { id: 'saved', label: 'Món đã lưu', icon: 'bookmark', desc: 'Bộ sưu tập cá nhân' },
  { id: 'community', label: 'Ăn nhóm & Cộng đồng', icon: 'users', desc: 'Vote nhóm, Streak & Bếp sáng tạo' },
  { id: 'culture', label: 'Di sản & Dịch menu AI', icon: 'globe', desc: 'Food Trail, Hộ chiếu & Translator' },
  { id: 'booking', label: 'Đặt bàn & Voucher', icon: 'utensils', desc: 'Giữ chỗ & Thanh toán Sandbox' },
  { id: 'health', label: 'Dinh dưỡng & Low-GI', icon: 'heart', desc: 'Macro Ring & Lịch sử bữa ăn' },
  { id: 'alerts', label: 'Thông báo & Lịch nhắc', icon: 'bell', desc: 'Nhắc trưa/tối thông minh' },
  { id: 'onboarding', label: 'Thiết lập khẩu vị', icon: 'sliders', desc: 'OTP & Onboarding 5 bước' },
  { id: 'workspaces', label: 'Đối tác & Quản trị', icon: 'store', desc: 'Chủ quán, Ads, CMS & Analytics' },
];

const MOBILE_TABS: Array<{ id: RouteId; label: string; icon: IconName }> = [
  { id: 'home', label: 'Hôm nay', icon: 'home' },
  { id: 'explore', label: 'Khám phá', icon: 'compass' },
  { id: 'mam', label: 'Măm AI', icon: 'chefHat' },
  { id: 'saved', label: 'Đã lưu', icon: 'bookmark' },
  { id: 'profile', label: 'Hồ sơ', icon: 'user' },
];

export function Shell({ route, onNavigate, dark, onToggleTheme, userName, children }: ShellProps) {
  const { lang, setLang, t } = useAppUi();
  const [utilOpen, setUtilOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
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

  const initials = (userName || 'AL')
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'AL';

  const utilActive = [
    'spin', 'fridge', 'saved', 'community', 'culture', 'booking', 'health', 'alerts', 'onboarding', 'workspaces',
  ].includes(route);

  return (
    <div className="min-h-screen bg-[var(--tov-bg-canvas)] text-[var(--tov-text-primary)] flex flex-col">
      {/* Desktop Top Navigation Bar — Exact 1:1 Figma (h-72px, px-64px, border-b hairline) */}
      <header className="hidden lg:block sticky top-0 z-40 h-[72px] bg-[var(--tov-glass-nav)] backdrop-blur-lg border-b border-[var(--tov-border-hairline)]">
        <div className="max-w-[1440px] mx-auto h-full px-[64px] flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => { setUtilOpen(false); onNavigate('home'); }}
            className="flex items-center gap-[10px] shrink-0 cursor-pointer"
          >
            <span className="w-[10px] h-[10px] rounded-full bg-[var(--tov-brand-primary)] shrink-0" />
            <span className="font-editorial font-semibold text-[22px] leading-[26px] tracking-[-0.22px] text-[var(--tov-text-primary)]">
              Taste of Vietnam
            </span>
          </button>

          <nav className="flex items-center gap-[32px]" aria-label="Điều hướng chính">
            {desktopMain.map((item) => {
              const active = route === item.id || (route === 'dish' && item.id === 'explore');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { setUtilOpen(false); onNavigate(item.id); }}
                  className="flex flex-col items-center gap-[5px] py-1 cursor-pointer group"
                >
                  <span
                    className={`text-[14px] leading-[18px] transition-colors ${
                      active
                        ? 'font-semibold text-[var(--tov-text-primary)]'
                        : 'font-medium text-[var(--tov-text-muted)] group-hover:text-[var(--tov-text-primary)]'
                    }`}
                  >
                    {item.label}
                  </span>
                  <span
                    className={`h-[2px] w-[28px] rounded-[2px] transition-colors ${
                      active ? 'bg-[var(--tov-brand-primary)]' : 'bg-transparent'
                    }`}
                  />
                </button>
              );
            })}

            <div className="relative">
              <button
                type="button"
                onClick={() => setUtilOpen((v) => !v)}
                className="flex flex-col items-center gap-[5px] py-1 cursor-pointer group"
              >
                <span
                  className={`text-[14px] leading-[18px] inline-flex items-center gap-1 transition-colors ${
                    utilActive || utilOpen
                      ? 'font-semibold text-[var(--tov-text-primary)]'
                      : 'font-medium text-[var(--tov-text-muted)] group-hover:text-[var(--tov-text-primary)]'
                  }`}
                >
                  <span>{t('nav.more')}</span>
                  <span className="text-[11px] opacity-75">{utilOpen ? '▴' : '▾'}</span>
                </span>
                <span
                  className={`h-[2px] w-[28px] rounded-[2px] transition-colors ${
                    utilActive || utilOpen ? 'bg-[var(--tov-brand-primary)]' : 'bg-transparent'
                  }`}
                />
              </button>

              {utilOpen && (
                <div className="absolute right-0 top-full mt-3 w-[480px] p-3.5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] shadow-xl z-50">
                  <div className="px-2.5 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                    {t('nav.ecosystem')}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {UTILITIES.map((u) => (
                      <button
                        key={u.id + u.label}
                        type="button"
                        onClick={() => { setUtilOpen(false); onNavigate(u.id); }}
                        className="flex items-start gap-2.5 p-2.5 rounded-[14px] text-left hover:bg-[var(--tov-bg-elevated)] transition-colors cursor-pointer"
                      >
                        <span className="w-8 h-8 rounded-[10px] bg-[var(--tov-bg-elevated)] flex items-center justify-center shrink-0 text-[var(--tov-text-primary)]">
                          <VnIcon name={u.icon} className="w-4 h-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[12.5px] font-semibold text-[var(--tov-text-primary)] truncate">
                            {u.label}
                          </span>
                          <span className="block text-[10.5px] text-[var(--tov-text-muted)] truncate">
                            {u.desc}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </nav>

          <div className="flex items-center gap-[10px] shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Tìm kiếm nhanh (Ctrl+K)"
              title={t('nav.search')}
              className="w-[36px] h-[36px] rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <VnIcon name="search" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
              aria-label="Đổi ngôn ngữ giao diện VI / EN"
              title="Song ngữ VI / EN"
              className="px-2.5 h-[36px] rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11.5px] font-bold tracking-wide text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] cursor-pointer transition-colors"
            >
              {lang === 'vi' ? 'VI' : 'EN'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Đổi chế độ sáng tối"
              className="px-[14px] py-[7px] rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-medium text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <VnIcon name={dark ? 'sun' : 'moon'} className="w-3.5 h-3.5" />
              <span>{dark ? t('nav.themeLight') : t('nav.weather')}</span>
            </button>
            <button
              type="button"
              onClick={() => { setUtilOpen(false); onNavigate('profile'); }}
              aria-label="Hồ sơ cá nhân"
              title="Hồ sơ & Lá Guard"
              className="w-[36px] h-[36px] rounded-full overflow-hidden border border-[var(--tov-border-hairline)] bg-[#161311] text-[#FDFBF7] text-[12px] font-semibold flex items-center justify-center cursor-pointer hover:border-[var(--tov-brand-primary)] transition-colors"
            >
              {route === 'profile' ? (
                <span>{initials}</span>
              ) : (
                <MascotAvatar who="mam" size="w-[36px] h-[36px]" className="border-0" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Page Content */}
      <main className="flex-1 w-full pb-[84px] lg:pb-0">{children}</main>

      {/* Mobile Frosted 5-Tab Bottom Bar — Exact 1:1 Figma */}
      <nav
        aria-label="Điều hướng di động"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--tov-glass-nav)] backdrop-blur-xl border-t border-[var(--tov-border-hairline)] px-2 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] grid grid-cols-5 items-center"
      >
        {mobileTabs.map((t) => {
          const active =
            route === t.id ||
            (t.id === 'home' && (route === 'nearby' || route === 'spin' || route === 'weekly' || route === 'fridge')) ||
            (t.id === 'explore' && route === 'dish');
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onNavigate(t.id)}
              className={`flex flex-col items-center gap-1 py-0.5 cursor-pointer transition-colors ${
                active ? 'text-[var(--tov-brand-primary)] font-semibold' : 'text-[var(--tov-text-muted)] font-medium'
              }`}
            >
              <span
                className={`w-[44px] h-[28px] rounded-full flex items-center justify-center transition-colors ${
                  active ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]' : ''
                }`}
              >
                <VnIcon name={t.icon} className="w-[19px] h-[19px]" />
              </span>
              <span className="text-[10px] leading-none">{t.label}</span>
            </button>
          );
        })}
      </nav>

      <QuickSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={onNavigate}
      />
    </div>
  );
}
