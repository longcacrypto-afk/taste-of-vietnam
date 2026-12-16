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
  const [dishCount, setDishCount] = useState(80);
  const [placeCount, setPlaceCount] = useState(7);

  useEffect(() => {
    apiGet<{ total?: number; items?: unknown[] }>('/dishes?limit=5')
      .then((d) => setDishCount(d.total || d.items?.length || 80))
      .catch(() => {});
    apiGet<{ total?: number; items?: unknown[] }>('/places?limit=5')
      .then((p) => setPlaceCount(p.total || p.items?.length || 7))
      .catch(() => {});
  }, []);

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-5 pb-12 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--tov-border-hairline)]">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            KHÔNG GIAN ĐỐI TÁC & ĐIỀU HÀNH · 34 MÀN HÌNH TƯƠNG TÁC
          </div>
          <h1 className="font-editorial font-semibold text-[30px] leading-[36px] lg:text-[38px] lg:leading-[44px] text-[var(--tov-text-primary)] mt-1">
            Cổng Chủ quán, Quảng cáo, CMS & Dữ liệu
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Đầy đủ toàn bộ chức năng vận hành quán ăn, quảng cáo tuân thủ trần 1/3, kiểm duyệt Admin CMS và phân tích dữ liệu B2G.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoleView((r) => (r === 'partner' ? 'guest' : 'partner'))}
            className="px-3.5 py-2 rounded-full border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
          >
            {roleView === 'partner' ? 'Xem thử Cổng chặn 403 (Khách)' : 'Mở lại Chế độ Đối tác / Admin'}
          </button>
          {roleView === 'partner' &&
            (
              [
                ['merchant', 'Cổng Chủ quán (9)'],
                ['ads', 'Quảng cáo & ROAS (8)'],
                ['admin', 'Admin CMS (9)'],
                ['analytics', 'Analytics & B2G (8)'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSpace(id)}
                className={`px-4 py-2.5 rounded-full text-[13px] border cursor-pointer transition-colors ${
                  space === id
                    ? 'bg-[var(--tov-espresso)] text-[#FDFBF7] border-transparent font-semibold'
                    : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                }`}
              >
                {lbl}
              </button>
            ))}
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
