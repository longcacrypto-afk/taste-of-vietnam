import React, { useEffect } from 'react';
import { VnIcon } from '../lib/icons';

/** Prevents background scroll bleed behind modals/sheets on iOS Safari & Android Chrome. */
export function useBodyScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [locked]);
}

interface MobileSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  eyebrow?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/** Standardized Mobile Bottom Sheet (items-end + drag handle + safe-area) that centers cleanly on sm+. */
export function MobileSheet({
  open,
  onClose,
  title,
  subtitle,
  eyebrow,
  maxWidthClass = 'sm:max-w-[500px]',
  children,
}: MobileSheetProps) {
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || eyebrow || 'Hộp thoại'}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`tov-sheet-up w-full ${maxWidthClass} max-h-[90dvh] overflow-y-auto rounded-t-[26px] sm:rounded-[26px] bg-[var(--tov-bg-surface)] border-t sm:border border-[var(--tov-border-hairline)] shadow-2xl px-5 pt-3 pb-[max(24px,env(safe-area-inset-bottom))] sm:p-6 space-y-4`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--tov-border-strong)] mx-auto" />
        {(title || eyebrow) && (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {eyebrow && (
                <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                  {eyebrow}
                </div>
              )}
              {title && (
                <h3 className="font-editorial font-semibold text-[20px] sm:text-[22px] text-[var(--tov-text-primary)] leading-snug mt-0.5">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <VnIcon name="x" className="w-4 h-4" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
