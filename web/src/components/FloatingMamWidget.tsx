import React, { useEffect, useRef, useState } from 'react';
import { apiPost, formatVnd } from '../lib/api';
import { MascotAvatar } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import type { RouteId } from './Shell';

interface QuickChatOption {
  dish_id?: string;
  id?: string;
  dish_name?: string;
  name?: string;
  price_vnd?: number;
  ref_price?: number;
  prep_minutes?: number;
  place_name?: string | null;
}

interface QuickMsg {
  id: string;
  role: 'user' | 'mam';
  text: string;
  options?: QuickChatOption[];
}

const STARTER_PROMPTS = [
  'Trưa nay ăn gì dưới 45k?',
  'Món nước ấm bụng 3 miền',
  'Ăn vặt ngon nhẹ bụng',
  'Nấu nhanh tại nhà ≤ 20 phút',
];

const FEEDBACK_CATEGORIES = [
  { id: 'idea', label: '✨ Tính năng mới' },
  { id: 'bug', label: '🐞 Báo lỗi' },
  { id: 'dish_place', label: '🍜 Thiếu món / quán' },
  { id: 'praise', label: '❤️ Khen ngợi' },
] as const;

export const FloatingMamWidget: React.FC<{
  route: RouteId;
  onNavigate: (r: RouteId, extra?: { dishId?: string; prompt?: string; tab?: string }) => void;
}> = ({ route, onNavigate }) => {
  const { toast } = useAppUi();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'feedback'>('chat');
  const [showHint, setShowHint] = useState(true);

  // Quick Măm AI Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [messages, setMessages] = useState<QuickMsg[]>([
    {
      id: 'welcome',
      role: 'mam',
      text: 'Chào bạn! Mình là Măm AI — hỏi nhanh món ngon hôm nay (Lá Guard lọc theo dị ứng khai báo, nhớ kiểm tra lại với quán nếu dị ứng nặng) hoặc chuyển tab Góp ý để nhắn tin trực tiếp cho đội ngũ nhé!',
    },
  ]);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Quick Feedback state
  const [fbCategory, setFbCategory] = useState<'idea' | 'bug' | 'dish_place' | 'praise'>('idea');
  const [fbRating, setFbRating] = useState<number>(5);
  const [fbText, setFbText] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const [fbSent, setFbSent] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setShowHint(false), 9000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (open && tab === 'chat' && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open, tab]);

  // Hide on full-screen Măm AI and Admin/Merchant workspaces to avoid clutter
  if (route === 'mam' || route === 'workspaces') return null;

  const sendQuickChat = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q || chatBusy) return;
    setChatInput('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: q }]);
    setChatBusy(true);
    try {
      const res = await apiPost<{
        reply?: string;
        message?: string;
        suggestions?: QuickChatOption[];
        options?: QuickChatOption[];
      }>('/chat', { query: q });
      const opts = (Array.isArray(res.suggestions) ? res.suggestions : Array.isArray(res.options) ? res.options : []).slice(0, 3);
      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'mam',
          text: res.reply || res.message || 'Măm đã tìm thấy các món phù hợp khẩu vị và đã lọc theo dị ứng khai báo cho bạn:',
          options: opts,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'mam',
          text: (err as Error).message || 'Măm đang bận một chút, bạn thử lại hoặc mở trang Măm AI đầy đủ nhé!',
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  };

  const submitQuickFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fbText.trim().length < 3 || fbBusy) return;
    setFbBusy(true);
    setFbSent(null);
    try {
      const res = await apiPost<{ id: string; message?: string }>('/community/feedback', {
        category: fbCategory,
        message: fbText.trim(),
        rating: fbRating,
        page_route: window.location.pathname || `/${route}`,
      });
      setFbText('');
      setFbSent(res.message || 'Cảm ơn bạn đã góp ý! Hệ thống đã ghi nhận.');
      toast('Đã gửi góp ý tới đội ngũ Taste of Vietnam!', 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không gửi được góp ý lúc này', 'danger');
    } finally {
      setFbBusy(false);
    }
  };

  return (
    <div className="no-print hidden lg:block fixed bottom-6 right-6 z-40">
      {/* Interactive Popover Panel */}
      {open && (
        <div
          role="dialog"
          aria-label="Trợ lý Măm AI & Góp ý nhanh"
          className="mb-3.5 w-[392px] max-h-[min(620px,calc(100vh-120px))] rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] shadow-[0_20px_56px_-12px_rgba(15,15,18,0.28)] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-[var(--tov-brand-soft)] via-[var(--tov-bg-surface)] to-[var(--tov-herb-soft)]/60 border-b border-[var(--tov-border-hairline)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative shrink-0">
                <MascotAvatar who="mam" size="w-10 h-10" className="rounded-full ring-2 ring-[var(--tov-brand-primary)]/30" />
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[var(--tov-herb)] ring-2 ring-[var(--tov-bg-surface)]" />
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-[14px] text-[var(--tov-text-primary)] leading-tight flex items-center gap-1.5">
                  <span>Măm AI & Góp ý</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[9.5px] font-bold">
                    Lá Guard
                  </span>
                </div>
                <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">
                  Trợ lý món Việt thật · Góp ý trực tiếp
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Đóng khung Măm AI"
              className="w-8 h-8 rounded-full hover:bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] flex items-center justify-center text-[15px] cursor-pointer"
            >
              ✕
            </button>
          </div>

          {/* Segmented Mode Switcher */}
          <div className="px-3.5 pt-2.5 pb-2 bg-[var(--tov-bg-surface)] border-b border-[var(--tov-border-hairline)] grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
                tab === 'chat'
                  ? 'bg-[var(--tov-espresso)] text-white'
                  : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
              }`}
            >
              🍜 Hỏi nhanh Măm AI
            </button>
            <button
              type="button"
              onClick={() => setTab('feedback')}
              className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
                tab === 'feedback'
                  ? 'bg-[var(--tov-brand-primary)] text-white'
                  : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
              }`}
            >
              💬 Góp ý & Đề xuất
            </button>
          </div>

          {/* TAB 1: QUICK MĂM AI CHAT */}
          {tab === 'chat' && (
            <>
              <div ref={listRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-[240px] max-h-[340px] bg-[var(--tov-bg-canvas)]/55">
                {messages.map((m) => (
                  <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'} gap-1.5`}>
                    <div
                      className={`max-w-[88%] px-3.5 py-2.5 rounded-[16px] text-[13px] leading-relaxed whitespace-pre-line ${
                        m.role === 'user'
                          ? 'bg-[var(--tov-brand-primary)] text-white rounded-br-[4px]'
                          : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] rounded-bl-[4px]'
                      }`}
                    >
                      {m.text}
                    </div>
                    {m.options && m.options.length > 0 && (
                      <div className="w-full space-y-1.5 pt-0.5">
                        {m.options.map((opt, i) => {
                          const did = opt.dish_id || opt.id || '';
                          const title = opt.dish_name || opt.name || 'Món Việt';
                          const price = Number(opt.price_vnd ?? opt.ref_price ?? 0);
                          return (
                            <button
                              key={did || i}
                              type="button"
                              onClick={() => {
                                if (did) {
                                  setOpen(false);
                                  onNavigate('dish', { dishId: did });
                                }
                              }}
                              className="w-full p-2.5 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-[12.5px] font-semibold text-[var(--tov-text-primary)] truncate">{title}</div>
                                <div className="text-[11px] text-[var(--tov-text-muted)] truncate">
                                  {opt.place_name ? `📍 ${opt.place_name}` : opt.prep_minutes ? `Tự nấu · ${opt.prep_minutes}p` : 'Công thức chuẩn vị'}
                                </div>
                              </div>
                              <span className="text-[11.5px] font-bold text-[var(--tov-herb)] shrink-0 tabular-nums">
                                {price > 0 ? formatVnd(price) : 'Xem →'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
                {chatBusy && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-muted)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--tov-brand-primary)] animate-bounce" />
                    <span>Măm đang chọn món an toàn...</span>
                  </div>
                )}
              </div>

              {/* Starter Chips + Composer */}
              <div className="p-3 bg-[var(--tov-bg-surface)] border-t border-[var(--tov-border-hairline)] space-y-2">
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {STARTER_PROMPTS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      disabled={chatBusy}
                      onClick={() => sendQuickChat(sp)}
                      className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[11px] font-medium text-[var(--tov-text-secondary)] shrink-0 cursor-pointer"
                    >
                      {sp}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendQuickChat(chatInput);
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Hỏi Măm ăn gì, nấu gì..."
                    className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] focus:outline-none focus:border-[var(--tov-brand-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={chatBusy || !chatInput.trim()}
                    className="px-3.5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-45 shrink-0"
                  >
                    Gửi
                  </button>
                </form>
                <div className="flex items-center justify-between text-[11.5px] pt-0.5">
                  <button
                    type="button"
                    onClick={() => setTab('feedback')}
                    className="text-[var(--tov-text-muted)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                  >
                    💬 Gửi góp ý ứng dụng
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onNavigate('mam');
                    }}
                    className="font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
                  >
                    Mở Măm AI toàn màn hình →
                  </button>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: QUICK FEEDBACK & CONTRIBUTION SHORTCUTS */}
          {tab === 'feedback' && (
            <form onSubmit={submitQuickFeedback} className="p-4 space-y-3 overflow-y-auto bg-[var(--tov-bg-surface)]">
              <div className="text-[12.5px] text-[var(--tov-text-secondary)]">
                Ý kiến của bạn giúp Taste of Vietnam hoàn thiện từng bữa ăn mỗi ngày.
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FEEDBACK_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFbCategory(c.id)}
                    className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold border cursor-pointer transition-colors ${
                      fbCategory === c.id
                        ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)]'
                        : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between px-3 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                <span className="text-[12px] font-medium text-[var(--tov-text-muted)]">Mức độ hài lòng:</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setFbRating(s)}
                      className={`w-7 h-7 rounded-full text-[13px] cursor-pointer transition-colors ${
                        fbRating >= s ? 'text-[var(--tov-brand-primary)] font-bold' : 'text-[var(--tov-text-muted)]/40'
                      }`}
                      aria-label={`${s} sao`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={3}
                required
                maxLength={1000}
                value={fbText}
                onChange={(e) => {
                  setFbText(e.target.value);
                  setFbSent(null);
                }}
                placeholder="Chia sẻ điều bạn muốn cải thiện, lỗi gặp phải, hoặc món/quán ngon cần bổ sung..."
                className="w-full px-3.5 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] focus:outline-none focus:border-[var(--tov-brand-primary)]"
              />

              {fbSent && (
                <div className="p-2.5 rounded-[12px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-medium">
                  ✓ {fbSent}
                </div>
              )}

              <button
                type="submit"
                disabled={fbBusy || fbText.trim().length < 3}
                className="w-full py-2.5 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-45"
              >
                {fbBusy ? 'Đang gửi góp ý...' : 'Gửi góp ý ngay'}
              </button>

              <div className="pt-2.5 border-t border-[var(--tov-border-hairline)] grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onNavigate('community', { tab: 'reviews' });
                  }}
                  className="py-2 px-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[11.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                >
                  📍 Đề xuất quán mới
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onNavigate('community', { tab: 'kitchen' });
                  }}
                  className="py-2 px-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)] text-[11.5px] font-semibold text-[var(--tov-herb)] cursor-pointer"
                >
                  🍳 Chia sẻ công thức
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Animated Floating Măm AI Mascot Trigger Button */}
      <div className="flex items-center justify-end gap-2.5 group">
        {!open && (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setShowHint(false);
            }}
            className={`px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)]/95 border border-[var(--tov-border-hairline)] shadow-lg backdrop-blur-md text-[12.5px] font-semibold text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] cursor-pointer transition-all duration-300 ${
              showHint ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-2 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 group-hover:pointer-events-auto'
            }`}
          >
            Hỏi Măm AI · <span className="text-[var(--tov-brand-primary)]">Góp ý</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setShowHint(false);
          }}
          aria-label={open ? 'Đóng trợ lý Măm AI & Góp ý' : 'Mở trợ lý Măm AI & Góp ý nhanh'}
          title="Măm AI & Góp ý nhanh"
          className={`relative w-[60px] h-[60px] rounded-full bg-[var(--tov-bg-surface)] border-2 border-[var(--tov-brand-primary)] shadow-[0_12px_32px_-6px_rgba(232,74,39,0.45)] flex items-center justify-center cursor-pointer transition-transform hover:scale-105 active:scale-95 ${
            open ? '' : 'tov-mam-float'
          }`}
        >
          {!open && <span className="tov-mam-halo pointer-events-none" aria-hidden="true" />}
          <MascotAvatar who="mam" size="w-[50px] h-[50px]" className="rounded-full" />
          <span
            className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[var(--tov-herb)] ring-2 ring-[var(--tov-bg-surface)] flex items-center justify-center text-[9px] text-white font-bold"
            aria-hidden="true"
          >
            ✦
          </span>
        </button>
      </div>
    </div>
  );
};
