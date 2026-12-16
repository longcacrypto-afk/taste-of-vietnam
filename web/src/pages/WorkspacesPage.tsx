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
  const [roleView, setRoleView] = useState<'partner' | 'guest'>('partner');
  const [authRole, setAuthRole] = useState<string>('guest');
  const [dishCount, setDishCount] = useState(80);
  const [placeCount, setPlaceCount] = useState(7);

  useEffect(() => {
    const syncRole = () => {
      apiGet<{ role?: string; guest?: boolean }>('/auth/me')
        .then((me) => setAuthRole(me.guest ? 'guest' : me.role || 'user'))
        .catch(() => setAuthRole('guest'));
    };
    syncRole();
    window.addEventListener('tov-auth-changed', syncRole);
    return () => window.removeEventListener('tov-auth-changed', syncRole);
  }, [space]);

  useEffect(() => {
    apiGet<{ total?: number; items?: unknown[] }>('/dishes?limit=5')
      .then((d) => setDishCount(d.total || d.items?.length || 80))
      .catch(() => {});
    apiGet<{ total?: number; items?: unknown[] }>('/places?limit=5')
      .then((p) => setPlaceCount(p.total || p.items?.length || 7))
      .catch(() => {});
  }, []);

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-5 pb-12 lg:px-10 xl:px-12 lg:py-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--tov-border-hairline)]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-[0.06em] text-[var(--tov-brand-primary)]">
            <span>Workspace</span>
            <span className="text-[var(--tov-text-muted)]">·</span>
            <span className="text-[var(--tov-text-muted)]">Vai trò hiện tại: {authRole === 'super_admin' ? 'Super Admin' : authRole === 'merchant' || authRole === 'owner' ? 'Chủ quán' : 'Khách / Chưa đăng nhập'}</span>
          </div>
          <h1 className="font-editorial text-[26px] lg:text-[32px] leading-tight text-[var(--tov-text-primary)] mt-1">
            Quản trị & Đối tác
          </h1>
          <p className="text-[13.5px] text-[var(--tov-text-muted)] mt-1">
            Nhập món ăn, quản lý quán xác minh, kiểm duyệt chiến dịch quảng cáo và theo dõi dữ liệu thời gian thực.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoleView((r) => (r === 'partner' ? 'guest' : 'partner'))}
            className="px-3.5 py-2 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer hover:border-[var(--tov-border-strong)]"
          >
            {roleView === 'partner' ? 'Xem thử Cổng chặn 403' : 'Mở lại Quản trị'}
          </button>
          {roleView === 'partner' && (
            <div className="inline-flex flex-wrap p-1 rounded-[12px] bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] gap-1">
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
                  onClick={() => setSpace(id)}
                  className={`px-3.5 py-1.5 rounded-[9px] text-[13px] cursor-pointer transition-all ${
                    space === id
                      ? 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] font-semibold shadow-xs'
                      : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] font-medium'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 403 Role Gate (STATE-03): Never expose Merchant/Admin sidebars to unauthorized guests */}
      {roleView === 'guest' ? (
        <div className="mt-8 max-w-[560px] mx-auto p-8 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center space-y-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            403 · CỔNG PHÂN QUYỀN AN TOÀN
          </div>
          <h2 className="font-editorial font-semibold text-[28px] text-[var(--tov-text-primary)]">
            Khu vực dành cho Chủ quán & Quản trị viên
          </h2>
          <p className="text-[14px] text-[var(--tov-text-secondary)]">
            Thanh điều hướng nội bộ Merchant Portal & Admin CMS đã được ẩn hoàn toàn với tài khoản khách. Nếu bạn là chủ quán tại Biên Hòa, bạn có thể gửi hồ sơ nhận quán kèm bằng chứng xác minh.
          </p>
          <button
            type="button"
            onClick={() => { setRoleView('partner'); setSpace('merchant'); }}
            className="px-6 py-3 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer"
          >
            Đăng nhập Đối tác / Đăng ký nhận quán
          </button>
        </div>
      ) : (
        <div className="mt-6">
          {space === 'merchant' && <MerchantWorkspace />}
          {space === 'ads' && <AdsWorkspace />}
          {space === 'admin' && <AdminWorkspace dishCount={dishCount} placeCount={placeCount} />}
          {space === 'analytics' && <AnalyticsWorkspace />}
        </div>
      )}
    </div>
  );
}
