import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost, clearAuthSession, Profile, trackEvent } from './lib/api';
import { AppUiProvider } from './lib/i18n';
import { RouteId, Shell } from './components/Shell';
import { AuthMe, AuthModal } from './components/AuthModal';
import { HomePage } from './pages/HomePage';

const ExplorePage = lazy(() => import('./pages/ExplorePage').then((m) => ({ default: m.ExplorePage })));
const DishDetailPage = lazy(() => import('./pages/DishDetailPage').then((m) => ({ default: m.DishDetailPage })));
const MamAiPage = lazy(() => import('./pages/MamAiPage').then((m) => ({ default: m.MamAiPage })));
const NearbyPage = lazy(() => import('./pages/NearbyPage').then((m) => ({ default: m.NearbyPage })));
const WeeklyPage = lazy(() => import('./pages/WeeklyPage').then((m) => ({ default: m.WeeklyPage })));
const FridgePage = lazy(() => import('./pages/FridgePage').then((m) => ({ default: m.FridgePage })));
const SpinPage = lazy(() => import('./pages/SpinPage').then((m) => ({ default: m.SpinPage })));
const SavedPage = lazy(() => import('./pages/SavedPage').then((m) => ({ default: m.SavedPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const AlertsPage = lazy(() => import('./pages/AlertsPage').then((m) => ({ default: m.AlertsPage })));
const CommunityPage = lazy(() => import('./pages/CommunityPage').then((m) => ({ default: m.CommunityPage })));
const CulturePage = lazy(() => import('./pages/CulturePage').then((m) => ({ default: m.CulturePage })));
const BookingPage = lazy(() => import('./pages/BookingPage').then((m) => ({ default: m.BookingPage })));
const HealthPage = lazy(() => import('./pages/HealthPage').then((m) => ({ default: m.HealthPage })));
const WorkspacesPage = lazy(() => import('./pages/WorkspacesPage').then((m) => ({ default: m.WorkspacesPage })));
const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));

interface NavState {
  route: RouteId;
  dishId?: string;
  placeId?: string;
  prompt?: string;
  region?: string;
  tab?: string;
  voucherCode?: string;
}

const PATH_TO_ROUTE: Record<string, RouteId> = {
  '/': 'home',
  // Canonical English i18n-ready URL slugs
  '/explore': 'explore',
  '/mam': 'mam',
  '/places': 'nearby',
  '/meal-plan': 'weekly',
  '/fridge': 'fridge',
  '/spin': 'spin',
  '/saved': 'saved',
  '/profile': 'profile',
  '/onboarding': 'onboarding',
  '/alerts': 'alerts',
  '/community': 'community',
  '/culture': 'culture',
  '/booking': 'booking',
  '/nutrition': 'health',
  '/partner': 'workspaces',
  '/intro': 'landing',
  '/landing': 'landing',
  // Backward-compatible Vietnamese aliases
  '/gioi-thieu': 'landing',
  '/kham-pha': 'explore',
  '/quan': 'nearby',
  '/thuc-don-tuan': 'weekly',
  '/tu-lanh': 'fridge',
  '/quay-mon': 'spin',
  '/da-luu': 'saved',
  '/ho-so': 'profile',
  '/khoi-tao': 'onboarding',
  '/thong-bao': 'alerts',
  '/cong-dong': 'community',
  '/di-san': 'culture',
  '/dat-ban': 'booking',
  '/suc-khoe': 'health',
  '/doi-tac': 'workspaces',
};

const ROUTE_TO_PATH: Record<RouteId, string> = {
  home: '/',
  explore: '/explore',
  mam: '/mam',
  nearby: '/places',
  weekly: '/meal-plan',
  fridge: '/fridge',
  spin: '/spin',
  saved: '/saved',
  profile: '/profile',
  dish: '/dishes',
  onboarding: '/onboarding',
  alerts: '/alerts',
  community: '/community',
  culture: '/culture',
  booking: '/booking',
  health: '/nutrition',
  workspaces: '/partner',
  landing: '/gioi-thieu',
};

function getBasePrefix(): string {
  const p = window.location.pathname;
  return p === '/v2' || p.startsWith('/v2/') ? '/v2' : '';
}

function parseLocation(): NavState {
  const prefix = getBasePrefix();
  const stripped = prefix ? window.location.pathname.slice(prefix.length) : window.location.pathname;
  const path = stripped.replace(/\/+$/, '') || '/';
  const qs = new URLSearchParams(window.location.search);
  const placeId = qs.get('placeId') || qs.get('place_id') || undefined;
  const tab = qs.get('tab') || undefined;
  const voucherCode = qs.get('code') || undefined;
  if (path.startsWith('/dishes/')) {
    return { route: 'dish', dishId: decodeURIComponent(path.slice(8)), placeId };
  }
  if (path.startsWith('/mon/')) {
    return { route: 'dish', dishId: decodeURIComponent(path.slice(5)), placeId };
  }
  return { route: PATH_TO_ROUTE[path] || 'home', placeId, tab, voucherCode };
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--tov-bg-canvas)] text-[var(--tov-text-primary)] flex items-center justify-center p-6">
          <div className="max-w-[440px] p-8 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center space-y-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
              TASTE OF VIETNAM
            </div>
            <h1 className="font-editorial font-semibold text-[26px]">
              Rất tiếc, trang vừa gặp sự cố tạm thời
            </h1>
            <p className="text-[14px] text-[var(--tov-text-secondary)]">
              Dữ liệu khẩu vị và Lá Guard của bạn vẫn an toàn. Hãy tải lại để tiếp tục nhé.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-3 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer"
            >
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const SUBPAGE_PARENT: Partial<Record<RouteId, RouteId>> = {
  dish: 'explore',
  nearby: 'home',
  weekly: 'home',
  fridge: 'home',
  spin: 'home',
  community: 'home',
  culture: 'home',
  booking: 'home',
  health: 'profile',
  alerts: 'profile',
  onboarding: 'profile',
  workspaces: 'profile',
};

export function App() {
  const [nav, setNav] = useState<NavState>(() => parseLocation());
  const [historyStack, setHistoryStack] = useState<NavState[]>(() => [parseLocation()]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authMe, setAuthMe] = useState<AuthMe | null>(null);
  const [authModal, setAuthModal] = useState<{ open: boolean; mode: 'login' | 'register' }>({ open: false, mode: 'login' });
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('tov_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      window.localStorage.setItem('tov_theme', dark ? 'dark' : 'light');
      const meta = document.getElementById('tov-theme-color') || document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', dark ? '#0B0B0D' : '#FFFFFF');
    } catch {
      // ignore
    }
  }, [dark]);

  const scrollPositionsRef = React.useRef<Map<string, number>>(new Map());
  const navKeyFor = (st: NavState) => `${st.route}:${st.dishId || ''}:${st.placeId || ''}:${st.tab || ''}`;

  useEffect(() => {
    const ROUTE_TITLES: Record<RouteId, string> = {
      home: 'Hôm nay ăn gì · Taste of Vietnam',
      explore: 'Khám phá món ngon · Taste of Vietnam',
      dish: 'Công thức & Chi tiết món · Taste of Vietnam',
      mam: 'Măm AI · Trợ lý Ẩm thực Việt',
      nearby: 'Quán gần xác minh · Taste of Vietnam',
      weekly: 'Thực đơn 7 ngày & Đi chợ · Taste of Vietnam',
      fridge: 'Tủ lạnh AI · Giải cứu nguyên liệu',
      spin: 'Vòng quay & Hộp mù · Taste of Vietnam',
      saved: 'Món & Quán đã lưu · Taste of Vietnam',
      profile: 'Hồ sơ khẩu vị & Lá Guard · Taste of Vietnam',
      onboarding: 'Thiết lập khẩu vị · Taste of Vietnam',
      alerts: 'Thông báo & Lịch nhắc · Taste of Vietnam',
      community: 'Bếp Cộng Đồng & Ăn nhóm · Taste of Vietnam',
      culture: 'Di sản Ẩm thực & Dịch Thực đơn · Taste of Vietnam',
      booking: 'Đặt bàn & Ví Voucher · Taste of Vietnam',
      health: 'Dinh dưỡng & Low-GI · Taste of Vietnam',
      workspaces: 'Quản trị & Đối tác · Taste of Vietnam',
    };
    document.title = ROUTE_TITLES[nav.route] || 'Hôm nay ăn gì · Taste of Vietnam';
  }, [nav.route]);

  useEffect(() => {
    const onPop = () => {
      const parsed = parseLocation();
      const savedY = scrollPositionsRef.current.get(navKeyFor(parsed)) ?? 0;
      setNav(parsed);
      setHistoryStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : [parsed]));
      window.requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: 'instant' as ScrollBehavior }));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshSession = useCallback(() => {
    apiGet<AuthMe>('/auth/me')
      .then((m) => {
        setAuthMe(m);
        // Auto-claim pending referral code once a real user signs in
        if (m && !m.guest) {
          try {
            const pendingRef = localStorage.getItem('tov_pending_ref');
            if (pendingRef && /^TOV-[A-F0-9]{6}$/i.test(pendingRef)) {
              localStorage.removeItem('tov_pending_ref');
              apiPost('/gamification/referral/claim', { code: pendingRef.toUpperCase() }).catch(() => {});
            }
          } catch {}
        }
      })
      .catch(() => setAuthMe(null));
    apiGet<Profile>('/me/profile')
      .then((p) => setProfile(p))
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const ref = sp.get('ref');
      if (ref && /^TOV-[A-F0-9]{6}$/i.test(ref.trim())) {
        localStorage.setItem('tov_pending_ref', ref.trim().toUpperCase());
      }
    } catch {}
    trackEvent('app_open', { source: 'organic', route: nav.route });
    refreshSession();
    const onAuthChanged = () => refreshSession();
    window.addEventListener('tov-auth-changed', onAuthChanged);
    return () => window.removeEventListener('tov-auth-changed', onAuthChanged);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSession]);

  const handleLogout = useCallback(async () => {
    try {
      await apiPost('/auth/logout', {});
    } catch {
      // ignore if token already expired
    }
    clearAuthSession();
    setAuthMe(null);
    setProfile(null);
    try {
      window.dispatchEvent(new Event('tov-auth-changed'));
    } catch {}
  }, []);

  const pushPath = useCallback((next: NavState) => {
    const prefix = getBasePrefix();
    const relPath =
      next.route === 'dish' && next.dishId
        ? `/dishes/${encodeURIComponent(next.dishId)}`
        : ROUTE_TO_PATH[next.route] || '/';
    const base = prefix ? (relPath === '/' ? prefix : prefix + relPath) : relPath;
    const qs = new URLSearchParams();
    if (next.placeId) qs.set('placeId', next.placeId);
    if (next.tab) qs.set('tab', next.tab);
    if (next.region) qs.set('region', next.region);
    const search = qs.toString() ? `?${qs.toString()}` : '';
    const targetUrl = base + search;
    if (window.location.pathname + window.location.search !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
  }, []);

  const handleNavigate = useCallback(
    (route: RouteId, extra?: { dishId?: string; placeId?: string; prompt?: string; region?: string; tab?: string }) => {
      scrollPositionsRef.current.set(navKeyFor(nav), window.scrollY || 0);
      const next: NavState = {
        route,
        dishId: extra?.dishId,
        placeId: extra?.placeId,
        prompt: extra?.prompt,
        region: extra?.region,
        tab: extra?.tab,
      };
      setNav((cur) => {
        if (
          cur.route === next.route &&
          cur.dishId === next.dishId &&
          cur.placeId === next.placeId &&
          !next.prompt &&
          cur.region === next.region &&
          cur.tab === next.tab
        ) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return cur;
        }
        return next;
      });
      setHistoryStack((prev) => {
        const top = prev[prev.length - 1];
        if (top && top.route === next.route && top.dishId === next.dishId) return prev;
        return [...prev.slice(-29), next];
      });
      pushPath(next);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    [nav, pushPath]
  );

  const handleBack = useCallback(() => {
    if (historyStack.length > 1) {
      const prev = historyStack[historyStack.length - 2];
      const savedY = scrollPositionsRef.current.get(navKeyFor(prev)) ?? 0;
      setHistoryStack((s) => s.slice(0, -1));
      setNav(prev);
      pushPath(prev);
      window.requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: 'instant' as ScrollBehavior }));
      return;
    }
    const fallbackRoute = SUBPAGE_PARENT[nav.route] || 'home';
    const next: NavState = { route: fallbackRoute };
    setHistoryStack([next]);
    setNav(next);
    pushPath(next);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [historyStack, nav.route, pushPath]);

  const toggleTheme = useCallback(() => setDark((d) => !d), []);

  return (
    <AppErrorBoundary>
      <AppUiProvider>
        {nav.route === 'landing' ? (
          <Suspense
            fallback={
              <div className="min-h-screen bg-[#17120F] flex items-center justify-center">
                <div className="w-10 h-10 rounded-full border-2 border-[#E86F2C] border-t-transparent animate-spin" />
              </div>
            }
          >
            <LandingPage dark={dark} onToggleTheme={toggleTheme} onNavigate={handleNavigate} />
          </Suspense>
        ) : (
        <Shell
        route={nav.route}
        onNavigate={handleNavigate}
        onBack={handleBack}
        dark={dark}
        onToggleTheme={toggleTheme}
        userName={authMe?.name || profile?.name || ''}
        authMe={authMe}
        onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
        onLogout={handleLogout}
      >
      {nav.route === 'home' && (
        <HomePage
          key={`home-${authMe?.id || 'guest'}`}
          onNavigate={handleNavigate}
          userName={profile?.name || ''}
          dark={dark}
          onToggleTheme={toggleTheme}
        />
      )}
      <Suspense
        fallback={
          <div className="max-w-[1440px] mx-auto px-5 py-12 lg:px-[64px]">
            <div className="h-[260px] rounded-[24px] bg-[var(--tov-bg-elevated)] animate-pulse" />
          </div>
        }
      >
        {nav.route === 'explore' && <ExplorePage key={`explore-${authMe?.id || 'guest'}`} onNavigate={handleNavigate} initialRegion={nav.region} />}
        {nav.route === 'dish' && (
          <DishDetailPage
            key={`dish-${nav.dishId || 'DISH-101'}-${authMe?.id || 'guest'}`}
            dishId={nav.dishId || 'DISH-101'}
            onNavigate={handleNavigate}
            onBack={handleBack}
          />
        )}
        {nav.route === 'mam' && (
          <MamAiPage
            key={`mam-${authMe?.id || 'guest'}`}
            initialPrompt={nav.prompt}
            onClearInitialPrompt={() => setNav((prev) => ({ ...prev, prompt: undefined }))}
            onNavigate={handleNavigate}
          />
        )}
        {nav.route === 'nearby' && <NearbyPage key={`nearby-${authMe?.id || 'guest'}`} initialPlaceId={nav.placeId} onNavigate={handleNavigate} />}
        {nav.route === 'weekly' && <WeeklyPage key={`weekly-${authMe?.id || 'guest'}`} onNavigate={handleNavigate} />}
        {nav.route === 'fridge' && <FridgePage key={`fridge-${authMe?.id || 'guest'}`} onNavigate={handleNavigate} />}
        {nav.route === 'spin' && <SpinPage key={`spin-${authMe?.id || 'guest'}`} onNavigate={handleNavigate} />}
        {nav.route === 'saved' && <SavedPage key={`saved-${authMe?.id || 'guest'}`} onNavigate={handleNavigate} />}
        {nav.route === 'profile' && (
          <ProfilePage
            profile={profile}
            onProfileChange={setProfile}
            authMe={authMe}
            onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
            onLogout={handleLogout}
            dark={dark}
            onToggleTheme={toggleTheme}
            onNavigate={handleNavigate}
          />
        )}
        {nav.route === 'onboarding' && (
          <OnboardingPage
            key={`onboarding-${authMe?.id || 'guest'}`}
            profile={profile}
            onProfileChange={setProfile}
            onNavigate={handleNavigate}
          />
        )}
        {nav.route === 'alerts' && <AlertsPage key={`alerts-${authMe?.id || 'guest'}`} onNavigate={handleNavigate} />}
        {nav.route === 'community' && (
          <CommunityPage
            key={`community-${authMe?.id || 'guest'}`}
            onNavigate={handleNavigate}
            initialTab={nav.tab as 'poll' | 'kitchen' | 'reviews' | 'streak' | undefined}
            initialPlaceId={nav.placeId}
            initialPollCode={nav.voucherCode}
          />
        )}
        {nav.route === 'culture' && <CulturePage key={`culture-${authMe?.id || 'guest'}`} onNavigate={handleNavigate} />}
        {nav.route === 'booking' && (
          <BookingPage
            key={`booking-${authMe?.id || 'guest'}`}
            initialPlaceId={nav.placeId}
            initialTab={nav.tab === 'vouchers' ? 'vouchers' : undefined}
            initialVoucherCode={nav.voucherCode}
            onNavigate={handleNavigate}
          />
        )}
        {nav.route === 'health' && <HealthPage key={`health-${authMe?.id || 'guest'}`} onNavigate={handleNavigate} />}
        {nav.route === 'workspaces' && <WorkspacesPage key={`workspaces-${authMe?.id || 'guest'}`} initialAuthMe={authMe} />}
      </Suspense>
        </Shell>
        )}
        <AuthModal
          open={authModal.open}
          mode={authModal.mode}
          onClose={() => setAuthModal((m) => ({ ...m, open: false }))}
          onSuccess={() => refreshSession()}
        />
      </AppUiProvider>
    </AppErrorBoundary>
  );
}

export default App;
