import React, { useEffect, useState } from 'react';
import { apiGet } from '../lib/api';
import { MerchantWorkspace } from '../components/workspaces/MerchantWorkspace';
import { AdsWorkspace } from '../components/workspaces/AdsWorkspace';
import { AdminWorkspace } from '../components/workspaces/AdminWorkspace';
import { AnalyticsWorkspace } from '../components/workspaces/AnalyticsWorkspace';

type SpaceId = 'merchant' | 'ads' | 'admin' | 'analytics';

export function WorkspacesPage() {
  const initialTab = (() => {
    const q = new URLSearchParams(window.location.search).get('tab');
    if (q === 'admin' || q === 'ads' || q === 'analytics' || q === 'merchant') return q;
    return 'admin';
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
          if (!hasExplicitTab && ['merchant', 'owner', 'merchant_owner', 'merchant_staff'].includes(r)) {
            setSpace('merchant');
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
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-12 lg:px-10 xl:px-12 lg:py-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 lg:gap-4 pb-4 lg:pb-6 border-b border-[var(--tov-border-hairline)]">
        <div>
          <div className="inline-flex flex-wrap items-center gap-2 text-[11px] lg:text-[11.5px] font-bold uppercase tracking-[0.06em] text-[var(--tov-brand-primary)]">
            <span>Workspace</span>
            <span className="text-[var(--tov-text-muted)]">·</span>
            <span className="text-[var(--tov-text-muted)]">
              Vai trò: {roleLabel}{authInfo.email ? ` (${authInfo.email})` : ''}
            </span>
            {authInfo.storage && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-bold">
                {authInfo.postgres ? 'PostgreSQL + PostGIS' : authInfo.storage === 'local_file' ? 'Local Persistent DB' : 'DB Active'}
              </span>
            )}
          </div>
          <h1 className="hidden lg:block font-editorial text-[32px] leading-tight text-[var(--tov-text-primary)] mt-1">
            Quản trị & Đối tác
          </h1>
          <p className="hidden lg:block text-[13.5px] text-[var(--tov-text-muted)] mt-1">
            Nhập món ăn, quản lý quán xác minh, kiểm duyệt chiến dịch quảng cáo và theo dõi dữ liệu thời gian thực trực tiếp trên CSDL.
          </p>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
          <div className="inline-flex shrink-0 p-1 rounded-[12px] bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] gap-1">
            {(
              [
                ['admin', 'Admin CMS'],
                ['merchant', 'Chủ quán'],
                ['ads', 'Quảng cáo'],
                ['analytics', 'Analytics'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => selectSpace(id)}
                className={`px-3.5 py-1.5 rounded-[9px] text-[12.5px] lg:text-[13px] whitespace-nowrap cursor-pointer transition-all ${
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

      <div className="mt-6">
        {space === 'merchant' && <MerchantWorkspace />}
        {space === 'ads' && <AdsWorkspace />}
        {space === 'admin' && <AdminWorkspace dishCount={dishCount} placeCount={placeCount} />}
        {space === 'analytics' && <AnalyticsWorkspace />}
      </div>
    </div>
  );
}
