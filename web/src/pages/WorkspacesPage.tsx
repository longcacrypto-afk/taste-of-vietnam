import React, { useEffect, useMemo, useState } from 'react';
import { apiGet } from '../lib/api';
import { MerchantWorkspace } from '../components/workspaces/MerchantWorkspace';
import { AdsWorkspace } from '../components/workspaces/AdsWorkspace';
import { AdminWorkspace } from '../components/workspaces/AdminWorkspace';
import { AnalyticsWorkspace } from '../components/workspaces/AnalyticsWorkspace';

type SpaceId = 'merchant' | 'ads' | 'admin' | 'analytics';

const ADMIN_ROLES = new Set(['super_admin', 'admin', 'ops_admin', 'content_moderator']);
const MERCHANT_ROLES = new Set(['merchant', 'owner', 'merchant_owner', 'merchant_staff']);

export function WorkspacesPage() {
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
  const [authInfo, setAuthInfo] = useState<{ role: string; email?: string | null; storage?: string; postgres?: boolean }>({ role: 'guest' });
  const [dishCount, setDishCount] = useState(0);
  const [placeCount, setPlaceCount] = useState(0);
  const [adsPrefill, setAdsPrefill] = useState<{ placeId?: string; dishId?: string } | null>(null);

  useEffect(() => {
    const hasExplicitTab = Boolean(new URLSearchParams(window.location.search).get('tab'));
    const syncRole = () => {
      apiGet<{ role?: string; guest?: boolean; email?: string | null; storage?: string; postgres_connected?: boolean }>('/auth/me')
        .then((me) => {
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
        })
        .catch(() => setAuthInfo({ role: 'guest' }));
    };
    syncRole();
    window.addEventListener('tov-auth-changed', syncRole);
    return () => window.removeEventListener('tov-auth-changed', syncRole);
  }, []);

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
                {authInfo.postgres ? 'PostgreSQL + PostGIS' : authInfo.storage === 'local_file' ? 'Local Persistent DB' : 'DB Active'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
          <div className="inline-flex shrink-0 p-1 rounded-[12px] bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] gap-1">
            {visibleSpaces.map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => selectSpace(id)}
                className={`px-3.5 py-1.5 rounded-[9px] text-[12.5px] whitespace-nowrap cursor-pointer transition-all ${
                  space === id
                    ? 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] font-semibold shadow-xs'
                    : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] font-medium'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 lg:mt-5">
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
      </div>
    </div>
  );
}
