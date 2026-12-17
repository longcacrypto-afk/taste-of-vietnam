import React, { useEffect, useState } from 'react';
import { apiGet } from '../../../lib/api';

interface SearchResult {
  type: 'dish' | 'place' | 'user' | 'booking' | 'voucher' | 'report';
  id: string;
  title: string;
  subtitle: string;
  target_view: string;
}

const TYPE_META: Record<SearchResult['type'], { label: string; badge: string }> = {
  dish: { label: 'Món ăn', badge: 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]' },
  place: { label: 'Quán ăn', badge: 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' },
  user: { label: 'Người dùng', badge: 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)]' },
  booking: { label: 'Đặt bàn', badge: 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200' },
  voucher: { label: 'Voucher', badge: 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' },
  report: { label: 'Báo cáo', badge: 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' },
};

export function AdminCommandSearchModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (item: SearchResult) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const term = query.trim();
    if (!term) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiGet<{ results?: SearchResult[] }>(`/admin/search?q=${encodeURIComponent(term)}`);
        setResults(res.results || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-xs flex items-start justify-center p-3 sm:pt-16"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-3.5 border-b border-[var(--tov-border-hairline)] flex items-center gap-2.5">
          <span className="text-[16px]">🔍</span>
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm nhanh toàn hệ thống Admin: tên món, quán, email/SĐT, mã đặt bàn, voucher..."
            className="flex-1 min-w-0 bg-transparent text-[14px] outline-none text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[68dvh] overflow-y-auto p-3 pb-[max(16px,env(safe-area-inset-bottom))] space-y-1.5">
          {!query.trim() ? (
            <div className="py-8 text-center text-[13px] text-[var(--tov-text-muted)] space-y-1">
              <div className="font-semibold text-[var(--tov-text-primary)]">Tìm kiếm xuyên suốt 6 phân hệ Admin CMS</div>
              <div>Gõ tên món ăn (vd: Phở, Bún bò), quán ăn, tên/email người dùng, mã BK- hoặc mã voucher.</div>
            </div>
          ) : loading ? (
            <div className="py-8 text-center text-[13px] text-[var(--tov-text-muted)]">Đang tìm kiếm trên CSDL...</div>
          ) : results.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-[var(--tov-text-muted)]">
              Không tìm thấy kết quả nào khớp "{query.trim()}".
            </div>
          ) : (
            results.map((r) => {
              const meta = TYPE_META[r.type] || TYPE_META.dish;
              return (
                <button
                  key={`${r.type}-${r.id}`}
                  type="button"
                  onClick={() => {
                    onSelect(r);
                    onClose();
                  }}
                  className="w-full p-3 rounded-[14px] hover:bg-[var(--tov-bg-canvas)] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[13.5px] flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${meta.badge}`}>
                        {meta.label}
                      </span>
                      <span className="truncate">{r.title}</span>
                    </div>
                    <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate mt-0.5">{r.subtitle}</div>
                  </div>
                  <span className="text-[11.5px] font-semibold text-[var(--tov-brand-primary)] shrink-0">Mở →</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
