import React, { useEffect, useState } from 'react';
import { IconName, MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { dishImageUrl } from '../lib/imageMap';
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
  onBack: () => void;
  dark: boolean;
  onToggleTheme: () => void;
  userName: string;
  children: React.ReactNode;
}

const MOBILE_SUBPAGE_TITLE: Partial<Record<RouteId, string>> = {
  dish: 'Chi tiết món ăn',
  nearby: 'Quán ngon quanh bạn',
  weekly: 'Thực đơn 7 ngày',
  fridge: 'Tủ lạnh AI',
  spin: 'Vòng quay & Hộp mù',
  community: 'Ăn nhóm & Cộng đồng',
  culture: 'Di sản & Dịch menu AI',
  booking: 'Đặt bàn & Voucher',
  health: 'Dinh dưỡng & Low-GI',
  alerts: 'Thông báo & Lịch nhắc',
  onboarding: 'Đăng nhập & Khẩu vị',
  workspaces: 'Quản trị & Đối tác',
};

const SIDEBAR_GROUPS: Array<{ title: string; items: Array<{ id: RouteId; label: string; icon: IconName }> }> = [
  {
    title: 'KHÁM PHÁ',
    items: [
      { id: 'home', label: 'Hôm nay', icon: 'home' },
      { id: 'explore', label: 'Khám phá', icon: 'compass' },
      { id: 'mam', label: 'Măm AI', icon: 'sparkles' },
      { id: 'nearby', label: 'Quán ngon', icon: 'pin' },
    ],
  },
  {
    title: 'CĂN BẾP',
    items: [
      { id: 'fridge', label: 'Tủ lạnh', icon: 'shield' },
      { id: 'weekly', label: 'Thực đơn tuần', icon: 'calendar' },
      { id: 'health', label: 'Dinh dưỡng', icon: 'heart' },
      { id: 'spin', label: 'Vòng quay món', icon: 'flame' },
    ],
  },
  {
    title: 'THƯ VIỆN & TIỆN ÍCH',
    items: [
      { id: 'culture', label: 'Văn hóa & Dịch menu', icon: 'globe' },
      { id: 'community', label: 'Ăn nhóm & Cộng đồng', icon: 'users' },
      { id: 'booking', label: 'Đặt bàn & Voucher', icon: 'utensils' },
      { id: 'saved', label: 'Đã lưu', icon: 'bookmark' },
      { id: 'workspaces', label: 'Admin CMS & Đối tác', icon: 'store' },
    ],
  },
];

const UTILITIES: Array<{ id: RouteId; label: string; icon: IconName }> = [
  { id: 'spin', label: 'Vòng quay & Hộp mù', icon: 'sparkles' },
  { id: 'fridge', label: 'Tủ lạnh AI', icon: 'shield' },
  { id: 'saved', label: 'Món đã lưu', icon: 'bookmark' },
  { id: 'community', label: 'Ăn nhóm & Cộng đồng', icon: 'users' },
  { id: 'culture', label: 'Di sản & Dịch menu AI', icon: 'globe' },
  { id: 'booking', label: 'Đặt bàn & Voucher', icon: 'utensils' },
  { id: 'health', label: 'Dinh dưỡng & Low-GI', icon: 'heart' },
  { id: 'alerts', label: 'Thông báo & Lịch nhắc', icon: 'bell' },
  { id: 'onboarding', label: 'Đăng nhập & Khẩu vị', icon: 'sliders' },
  { id: 'workspaces', label: 'Admin CMS & Đối tác', icon: 'store' },
];

export function Shell({ route, onNavigate, onBack, dark, onToggleTheme, userName, children }: ShellProps) {
  const { lang, setLang, t } = useAppUi();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const mobileSubTitle = MOBILE_SUBPAGE_TITLE[route] || null;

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

  const mobileTabs: Array<{ id: RouteId; label: string; icon: IconName }> = [
    { id: 'home', label: t('nav.home'), icon: 'home' },
    { id: 'explore', label: t('nav.explore'), icon: 'compass' },
    { id: 'mam', label: t('nav.mam'), icon: 'chefHat' },
    { id: 'saved', label: t('nav.saved'), icon: 'bookmark' },
    { id: 'profile', label: t('nav.profile'), icon: 'user' },
  ];

  return (
    <div className="min-h-screen bg-[var(--tov-bg-canvas)] text-[var(--tov-text-primary)] flex">
      {/* Desktop Persistent Grouped Left Sidebar (228px — Figma Make Botanical Bento) */}
      <aside className="hidden lg:flex flex-col w-[228px] shrink-0 sticky top-0 h-screen bg-[var(--tov-bg-surface)] border-r border-[var(--tov-border-hairline)] px-3.5 py-4 justify-between overflow-y-auto no-scrollbar">
        <div className="space-y-5">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="w-full px-2 text-left cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <span className="font-editorial text-[20px] leading-[1.1] text-[var(--tov-brand-primary)]">
                Taste of
                <br />
                Vietnam
              </span>
              <span className="w-7 h-7 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] flex items-center justify-center self-start mt-0.5">
                <VnIcon name="leaf" className="w-4 h-4" />
              </span>
            </div>
            <div className="text-[11px] text-[var(--tov-text-muted)] mt-1">Ẩm thực Việt trong tầm tay</div>
          </button>

          {/* Grouped Navigation */}
          <nav className="space-y-4" aria-label="Điều hướng chính">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="px-2.5 text-[10px] font-bold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                  {group.title}
                </div>
                {group.items.map((item) => {
                  const active = route === item.id || (route === 'dish' && item.id === 'explore');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[12px] text-[13px] transition-all cursor-pointer ${
                        active
                          ? 'bg-[var(--tov-brand-primary)] text-white font-semibold shadow-xs'
                          : 'text-[var(--tov-text-secondary)] hover:bg-[var(--tov-bg-elevated)] hover:text-[var(--tov-text-primary)] font-medium'
                      }`}
                    >
                      <VnIcon name={item.icon} className="w-[17px] h-[17px] shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom 3-Region Visual Promo Card */}
        <button
          type="button"
          onClick={() => onNavigate('culture')}
          className="mt-4 relative h-[86px] w-full rounded-[16px] overflow-hidden text-left group cursor-pointer shrink-0 border border-[var(--tov-border-hairline)]"
        >
          <img
            src={dishImageUrl('298')}
            alt="Khám phá ẩm thực 3 miền"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D2E1A]/90 via-[#0D2E1A]/45 to-transparent" />
          <div className="absolute inset-x-3 bottom-2.5 flex items-end justify-between gap-1 text-white">
            <div className="text-[12px] font-bold leading-tight">
              Khám phá
              <br />
              ẩm thực 3 miền
            </div>
            <span className="w-6 h-6 rounded-full bg-white text-[#1B5E34] flex items-center justify-center shrink-0">
              <VnIcon name="arrowRight" className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>
      </aside>

      {/* Right Main Column (Desktop Top Bar + Mobile Sticky Subpage Bar + Content + Mobile Bottom Bar) */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Compact Top Utility Bar (60px) */}
        <header className="hidden lg:flex sticky top-0 z-30 h-[60px] px-7 bg-[var(--tov-glass-nav)] backdrop-blur-xl border-b border-[var(--tov-border-hairline)] items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Tìm kiếm nhanh (Ctrl+K)"
              className="flex items-center justify-between gap-3 w-[320px] h-[38px] px-3.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-muted)] text-[13px] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <VnIcon name="search" className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {lang === 'en' ? 'Search dishes, places, tools...' : 'Tìm món, quán, tính năng...'}
                </span>
              </span>
              <kbd className="px-1.5 py-0.5 rounded-[6px] bg-[var(--tov-bg-elevated)] text-[10.5px] font-semibold text-[var(--tov-text-muted)]">
                ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
              aria-label="Đổi ngôn ngữ giao diện VI / EN"
              className="h-9 px-3 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[12px] font-bold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
            >
              {lang === 'vi' ? 'VI' : 'EN'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Đổi chế độ sáng tối"
              className="w-9 h-9 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              aria-label="Thông báo"
              className="w-9 h-9 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <VnIcon name="bell" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="flex items-center gap-2.5 pl-1 pr-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer"
            >
              <MascotAvatar who="mam" size="w-7 h-7" className="border-0" />
              <div className="text-left leading-tight">
                <div className="text-[12.5px] font-semibold text-[var(--tov-text-primary)] max-w-[110px] truncate">
                  {userName || 'Thành viên'}
                </div>
                <div className="text-[10.5px] text-[var(--tov-text-muted)]">Thành viên</div>
              </div>
            </button>
          </div>
        </header>

        {/* Sticky iOS-Style Mobile Top Back Bar on ALL 12 Sub-Screens (Zero Dead-Ends) */}
        {mobileSubTitle && (
          <header className="lg:hidden sticky top-0 z-30 h-[56px] px-3 bg-[var(--tov-glass-nav)] backdrop-blur-xl border-b border-[var(--tov-border-hairline)] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBack}
              aria-label="Quay lại trang trước"
              className="inline-flex items-center gap-1 h-10 pl-2 pr-3 rounded-full text-[13.5px] font-semibold text-[var(--tov-brand-primary)] active:bg-[var(--tov-brand-soft)] cursor-pointer shrink-0"
            >
              <VnIcon name="arrowLeft" className="w-[18px] h-[18px]" />
              <span>Quay lại</span>
            </button>

            <div className="font-editorial text-[15px] text-[var(--tov-text-primary)] truncate text-center flex-1">
              {mobileSubTitle}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Tìm kiếm nhanh"
                className="w-9 h-9 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer"
              >
                <VnIcon name="search" className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Mở tất cả tiện ích"
                className="w-9 h-9 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] flex items-center justify-center cursor-pointer"
              >
                <VnIcon name="sliders" className="w-4 h-4" />
              </button>
            </div>
          </header>
        )}

        {/* Main Page Content */}
        <main className="flex-1 w-full pb-[82px] lg:pb-0">{children}</main>

        {/* Crisp iOS-Style 5-Tab Bottom Bar — Strictly highlights root tabs only */}
        <nav
          aria-label="Điều hướng di động"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--tov-bg-surface)]/95 backdrop-blur-xl border-t border-[var(--tov-border-hairline)] px-2 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] grid grid-cols-5 items-center"
        >
          {mobileTabs.map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { setMobileMenuOpen(false); onNavigate(item.id); }}
                className={`flex flex-col items-center gap-1 py-0.5 cursor-pointer transition-colors ${
                  active ? 'text-[var(--tov-brand-primary)] font-semibold' : 'text-[var(--tov-text-muted)] font-medium'
                }`}
              >
                <span
                  className={`w-11 h-7 rounded-full flex items-center justify-center transition-colors ${
                    active ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]' : ''
                  }`}
                >
                  <VnIcon name={item.icon} className="w-[19px] h-[19px]" />
                </span>
                <span className="text-[10.5px] leading-none tracking-[-0.01em]">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Mobile iOS Bottom Sheet for All Utilities & Quick Settings */}
        {mobileMenuOpen && (
          <div
            className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="w-full max-h-[82vh] overflow-y-auto rounded-t-[24px] bg-[var(--tov-bg-surface)] border-t border-[var(--tov-border-hairline)] p-5 pb-[max(24px,env(safe-area-inset-bottom))] space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 rounded-full bg-[var(--tov-border-strong)] mx-auto" />
              <div className="flex items-center justify-between gap-2">
                <div className="font-editorial text-[18px]">Tiện ích & Điều hướng</div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
                    className="px-3 h-8 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-bold"
                  >
                    {lang === 'vi' ? 'VI' : 'EN'}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="w-8 h-8 rounded-full bg-[var(--tov-bg-elevated)] flex items-center justify-center"
                  >
                    <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Đóng"
                    className="w-8 h-8 rounded-full bg-[var(--tov-bg-elevated)] flex items-center justify-center"
                  >
                    <VnIcon name="x" className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onNavigate('home'); }}
                  className="flex items-center gap-2.5 p-3 rounded-[14px] bg-[var(--tov-bg-elevated)] text-left"
                >
                  <VnIcon name="home" className="w-4 h-4 text-[var(--tov-brand-primary)] shrink-0" />
                  <span className="text-[13px] font-semibold">Về Trang chủ</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onNavigate('nearby'); }}
                  className="flex items-center gap-2.5 p-3 rounded-[14px] bg-[var(--tov-bg-elevated)] text-left"
                >
                  <VnIcon name="pin" className="w-4 h-4 text-[var(--tov-brand-primary)] shrink-0" />
                  <span className="text-[13px] font-semibold">Quán gần đây</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onNavigate('weekly'); }}
                  className="flex items-center gap-2.5 p-3 rounded-[14px] bg-[var(--tov-bg-elevated)] text-left"
                >
                  <VnIcon name="calendar" className="w-4 h-4 text-[var(--tov-brand-primary)] shrink-0" />
                  <span className="text-[13px] font-semibold">Thực đơn tuần</span>
                </button>
                {UTILITIES.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onNavigate(u.id); }}
                    className={`flex items-center gap-2.5 p-3 rounded-[14px] text-left ${
                      route === u.id ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]' : 'bg-[var(--tov-bg-elevated)]'
                    }`}
                  >
                    <VnIcon name={u.icon} className="w-4 h-4 shrink-0" />
                    <span className="text-[13px] font-semibold truncate">{u.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <QuickSearchModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
}
