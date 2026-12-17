import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { apiGet } from '../lib/api';

const MerchantWorkspace = lazy(() => import('../components/workspaces/MerchantWorkspace').then((m) => ({ default: m.MerchantWorkspace })));
const AdsWorkspace = lazy(() => import('../components/workspaces/AdsWorkspace').then((m) => ({ default: m.AdsWorkspace })));
const AdminWorkspace = lazy(() => import('../components/workspaces/AdminWorkspace').then((m) => ({ default: m.AdminWorkspace })));
const AnalyticsWorkspace = lazy(() => import('../components/workspaces/AnalyticsWorkspace').then((m) => ({ default: m.AnalyticsWorkspace })));

type SpaceId = 'merchant' | 'ads' | 'admin' | 'analytics';

const ADMIN_ROLES = new Set(['super_admin', 'admin', 'ops_admin', 'content_moderator']);
const MERCHANT_ROLES = new Set(['merchant', 'owner', 'merchant_owner', 'merchant_staff']);

interface WorkspacesPageProps {
  initialAuthMe?: { role?: string; guest?: boolean; email?: string | null; storage?: string; postgres_connected?: boolean } | null;
}

export function WorkspacesPage({ initialAuthMe }: WorkspacesPageProps) {
  const initialTab = (() => {
    const q = new URLSearchParams(window.location.search).get('tab');
    if (q === 'admin' || q === 'ads' || q === 'analytics' || q === 'merchant') return q;
    return 'merchant';
  })();
  const [space, setSpace] = useState<SpaceId>(initialTab);
  const selectSpace = (next: SpaceId) => {
    setSpace(next);
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('tab', next);
      window.history.replaceState({}, '', u.pathname + u.search);
    } catch {
      // ignore
    }
  };
  const [authInfo, setAuthInfo] = useState<{ role: string; email?: string | null; storage?: string; postgres?: boolean }>(() => {
    if (!initialAuthMe) return { role: 'guest' };
    return {
      role: initialAuthMe.guest ? 'guest' : initialAuthMe.role || 'user',
      email: initialAuthMe.email,
      storage: initialAuthMe.storage,
      postgres: initialAuthMe.postgres_connected,
    };
  });
  const [dishCount, setDishCount] = useState(0);
  const [placeCount, setPlaceCount] = useState(0);
  const [adsPrefill, setAdsPrefill] = useState<{ placeId?: string; dishId?: string } | null>(null);

  useEffect(() => {
    const hasExplicitTab = Boolean(new URLSearchParams(window.location.search).get('tab'));
    const applyAuth = (me: { role?: string; guest?: boolean; email?: string | null; storage?: string; postgres_connected?: boolean }) => {
      const r = me.guest ? 'guest' : me.role || 'user';
      setAuthInfo({
        role: r,
        email: me.email,
        storage: me.storage,
        postgres: me.postgres_connected,
      });
      if (!hasExplicitTab) {
        if (ADMIN_ROLES.has(r)) setSpace('admin');
        else if (MERCHANT_ROLES.has(r)) setSpace('merchant');
      }
    };
    const syncRole = () => {
      apiGet<{ role?: string; guest?: boolean; email?: string | null; storage?: string; postgres_connected?: boolean }>('/auth/me')
        .then(applyAuth)
        .catch(() => setAuthInfo({ role: 'guest' }));
    };
    if (initialAuthMe) applyAuth(initialAuthMe);
    else syncRole();
    window.addEventListener('tov-auth-changed', syncRole);
    return () => window.removeEventListener('tov-auth-changed', syncRole);
  }, [initialAuthMe]);

  useEffect(() => {
    apiGet<{ total?: number; items?: unknown[] }>('/dishes?limit=5')
      .then((d) => setDishCount(d.total || d.items?.length || 0))
      .catch(() => {});
    apiGet<{ total?: number; items?: unknown[] }>('/places?limit=5')
      .then((p) => setPlaceCount(p.total || p.items?.length || 0))
      .catch(() => {});
  }, []);

  const visibleSpaces = useMemo<Array<[SpaceId, string]>>(() => {
    if (authInfo.role === 'super_admin') {
      return [
        ['admin', 'Admin CMS'],
        ['merchant', 'Chủ quán'],
        ['ads', 'Quảng cáo'],
        ['analytics', 'Analytics'],
      ];
    }
    if (ADMIN_ROLES.has(authInfo.role)) {
      return [
        ['admin', 'Admin CMS'],
        ['merchant', 'Chủ quán'],
        ['ads', 'Quảng cáo'],
      ];
    }
    if (authInfo.role === 'merchant_staff') {
      return [['merchant', 'Cổng Quầy quán']];
    }
    if (MERCHANT_ROLES.has(authInfo.role)) {
      return [
        ['merchant', 'Cổng Chủ quán'],
        ['ads', 'Quảng cáo Quán'],
      ];
    }
    // Guest or consumer: show Partner + Admin login entry points cleanly
    return [
      ['merchant', 'Chủ quán'],
      ['ads', 'Quảng cáo'],
      ['admin', 'Admin CMS'],
    ];
  }, [authInfo.role]);

  // If user is a merchant/staff and landed on an unauthorized portal tab, gently redirect to merchant
  useEffect(() => {
    if (authInfo.role === 'merchant_staff' && space !== 'merchant') {
      selectSpace('merchant');
    } else if (MERCHANT_ROLES.has(authInfo.role) && (space === 'admin' || space === 'analytics')) {
      selectSpace('merchant');
    }
  }, [authInfo.role, space]);

  const roleLabel =
    authInfo.role === 'super_admin'
      ? 'Super Admin'
      : authInfo.role === 'admin' || authInfo.role === 'ops_admin' || authInfo.role === 'content_moderator'
        ? authInfo.role
        : authInfo.role === 'merchant' || authInfo.role === 'owner' || authInfo.role === 'merchant_owner'
          ? 'Chủ quán'
          : authInfo.role === 'merchant_staff'
            ? 'Nhân viên quán'
            : authInfo.role === 'user' || authInfo.role === 'consumer'
              ? 'Thành viên'
              : 'Khách / Chưa đăng nhập';

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-12 lg:px-8 xl:px-10 lg:py-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-4 pb-3.5 border-b border-[var(--tov-border-hairline)]">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="hidden lg:block font-editorial text-[24px] leading-tight text-[var(--tov-text-primary)] shrink-0">
            {MERCHANT_ROLES.has(authInfo.role) ? 'Cổng Đối tác Quán ăn' : 'Quản trị & Đối tác'}
          </h1>
          <span className="hidden lg:inline text-[var(--tov-border-hairline)]">|</span>
          <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-[var(--tov-text-muted)]">
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)]">
              {roleLabel}{authInfo.email ? ` · ${authInfo.email}` : ''}
            </span>
            {authInfo.storage && (
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-bold">
                {authInfo.postgres ? 'Đồng bộ PostgreSQL' : authInfo.storage === 'local_file' ? 'Lưu tạm trên máy' : 'CSDL đang hoạt động'}
              </span>
            )}
          </div>
        </div>

        <div className="w-full lg:w-auto overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
          <div className={`grid sm:inline-flex w-full sm:w-auto p-1 rounded-[12px] bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] gap-0.5 sm:gap-1 ${
            visibleSpaces.length === 4 ? 'grid-cols-4' : visibleSpaces.length === 3 ? 'grid-cols-3' : visibleSpaces.length === 2 ? 'grid-cols-2' : 'grid-cols-1'
          }`}>
            {visibleSpaces.map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => selectSpace(id)}
                className={`px-1.5 sm:px-3.5 py-1.5 rounded-[9px] text-[11.5px] sm:text-[12.5px] whitespace-nowrap truncate cursor-pointer transition-all text-center ${
                  space === id
                    ? 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] font-semibold shadow-xs'
                    : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] font-medium'
                }`}
              >
                {id === 'admin' ? (
                  <>
                    <span className="sm:hidden">Admin</span>
                    <span className="hidden sm:inline">{lbl}</span>
                  </>
                ) : (
                  lbl
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 lg:mt-5">
        <Suspense
          fallback={
            <div className="space-y-4">
              <div className="h-[120px] rounded-[20px] bg-[var(--tov-bg-elevated)] animate-pulse" />
              <div className="h-[320px] rounded-[20px] bg-[var(--tov-bg-elevated)] animate-pulse" />
            </div>
          }
        >
          {space === 'merchant' && (
            <MerchantWorkspace
              onSwitchToAds={(prefill) => {
                if (prefill) setAdsPrefill(prefill);
                selectSpace('ads');
              }}
            />
          )}
          {space === 'ads' && (
            <AdsWorkspace
              prefill={adsPrefill}
              onClearPrefill={() => setAdsPrefill(null)}
            />
          )}
          {space === 'admin' && <AdminWorkspace dishCount={dishCount} placeCount={placeCount} />}
          {space === 'analytics' && <AnalyticsWorkspace />}
        </Suspense>
      </div>
    </div>
  );
}
