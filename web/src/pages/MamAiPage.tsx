import React, { useEffect, useRef, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost, ChatOption, Dish, formatDistance, formatVnd, REGION_LABEL, trackEvent } from '../lib/api';
import { dishImageUrl } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

interface ChatMsg {
  id: string;
  role: 'user' | 'mam';
  text: string;
  options?: ChatOption[];
  quickReplies?: string[];
  feedback?: 'up' | 'down';
  visionCandidates?: Array<{ name: string; dish_id?: string; confidence?: number }>;
}

interface ConvSummary {
  id: string;
  title?: string;
  updated_at?: string;
}

interface MemoryItem {
  key?: string;
  id?: string;
  label?: string;
  fact?: string;
  text?: string;
  content?: string;
  count?: number;
  source?: string;
}

const STARTERS = [
  'Tối nay 4 người, 300k, có bé nhỏ nên không cay',
  'Món nước ấm bụng dưới 50k gần nhà',
  'Dùng đồ trong tủ lạnh nấu nhanh 20 phút',
  'Gợi ý món chay thanh đạm hôm nay',
];

export function MamAiPage({
  initialPrompt,
  onClearInitialPrompt,
  onNavigate,
}: {
  initialPrompt?: string;
  onClearInitialPrompt: () => void;
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}) {
  const { toast } = useAppUi();
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [railTab, setRailTab] = useState<'starters' | 'history' | 'memory'>('starters');
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [convs, setConvs] = useState<ConvSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingConvTitle, setEditingConvTitle] = useState('');
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [fridgeCount, setFridgeCount] = useState<number>(0);
  const [weeklyCount, setWeeklyCount] = useState<number>(0);
  const [refDishes, setRefDishes] = useState<Dish[]>([]);
  const [voiceOn, setVoiceOn] = useState(false);
  const [visionNotice, setVisionNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sentInitial = useRef(false);

  const loadMeta = async () => {
    try {
      const [cRes, mRes, fRes, wRes, dRes] = await Promise.all([
        apiGet<{ items?: ConvSummary[]; conversations?: ConvSummary[] }>('/chat/conversations').catch(
          (): { items?: ConvSummary[]; conversations?: ConvSummary[] } => ({ items: [] })
        ),
        apiGet<{ facts?: MemoryItem[]; items?: MemoryItem[]; memories?: MemoryItem[] }>('/chat/memory').catch(
          (): { facts?: MemoryItem[]; items?: MemoryItem[]; memories?: MemoryItem[] } => ({ facts: [] })
        ),
        apiGet<{ items?: unknown[] }>('/fridge/inventory').catch((): { items?: unknown[] } => ({ items: [] })),
        apiGet<{ days?: Array<{ meals?: unknown[]; slots?: unknown[] }>; items?: unknown[] }>('/meal-plans/weekly').catch(
          (): { days?: Array<{ meals?: unknown[]; slots?: unknown[] }>; items?: unknown[] } => ({})
        ),
        apiGet<{ items?: Dish[] }>('/dishes?limit=4').catch((): { items?: Dish[] } => ({ items: [] })),
      ]);
      setConvs(cRes.items || cRes.conversations || []);
      setMemories(mRes.facts || mRes.items || mRes.memories || []);
      setFridgeCount((fRes.items || []).length);
      const wMeals = Array.isArray(wRes.days)
        ? wRes.days.reduce(
            (sum, day) => sum + (Array.isArray(day.slots) ? day.slots.length : Array.isArray(day.meals) ? day.meals.length : 3),
            0
          )
        : (wRes.items || []).length;
      setWeeklyCount(wMeals);
      setRefDishes((dRes.items || []).slice(0, 4));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  const speakText = (t: string) => {
    if (!voiceOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(t);
      u.lang = 'vi-VN';
      window.speechSynthesis.speak(u);
    } catch {
      // ignore
    }
  };

  async function openConversation(id: string) {
    setActiveConvId(id);
    try {
      const res = await apiGet<{ items?: Array<{ id?: string; role?: string; content?: string; text?: string; options?: ChatOption[] }>; messages?: Array<{ id?: string; role?: string; content?: string; text?: string; options?: ChatOption[] }> }>(
        `/chat/conversations/${encodeURIComponent(id)}/messages?limit=30`
      );
      const list = res.items || res.messages || [];
      setMsgs(
        list.map((m, idx) => ({
          id: m.id || `m-${idx}`,
          role: m.role === 'user' ? 'user' : 'mam',
          text: m.content || m.text || '',
          options: m.options,
        }))
      );
    } catch {
      // ignore
    }
  }

  async function forgetMemory(key?: string) {
    try {
      if (key) {
        await apiDelete(`/chat/memory/${encodeURIComponent(key)}`);
        setMemories((prev) => prev.filter((m) => (m.key || m.id) !== key));
        toast('Đã quên ghi nhớ này', 'herb');
      } else {
        await apiDelete('/chat/memory');
        setMemories([]);
        toast('Đã xóa toàn bộ trí nhớ của Măm', 'espresso');
      }
    } catch (e) {
      toast((e as Error).message || 'Không thể xóa ghi nhớ lúc này', 'danger');
    }
  }

  async function saveRenameConversation(id: string) {
    const title = editingConvTitle.trim();
    if (!title) {
      setEditingConvId(null);
      return;
    }
    try {
      const res = await apiPatch<{ conversation?: ConvSummary }>(`/chat/conversations/${encodeURIComponent(id)}`, { title });
      setConvs((prev) => prev.map((c) => (c.id === id ? { ...c, title: res.conversation?.title || title } : c)));
      setEditingConvId(null);
      toast('Đã đổi tên cuộc trò chuyện', 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không đổi được tên cuộc trò chuyện', 'danger');
    }
  }

  async function deleteConversation(id: string) {
    try {
      await apiDelete(`/chat/conversations/${encodeURIComponent(id)}`);
      setConvs((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        setActiveConvId(null);
        setMsgs([]);
      }
      toast('Đã xóa cuộc trò chuyện', 'espresso');
    } catch (e) {
      toast((e as Error).message || 'Không xóa được cuộc trò chuyện', 'danger');
    }
  }

  async function send(text: string, extraPayload?: { intent?: string }) {
    const clean = text.trim();
    if (!clean || busy) return;
    setInput('');
    const uid = 'u-' + Date.now();
    setMsgs((prev) => [...prev, { id: uid, role: 'user', text: clean }]);
    trackEvent('chat_query', { query: clean.slice(0, 120) });
    setBusy(true);
    try {
      const res = await apiPost<{
        assistant_message?: string;
        reply?: string;
        options?: ChatOption[];
        quick_replies?: string[];
        conversation_id?: string;
      }>('/chat', {
        query: clean,
        conversation_id: activeConvId || undefined,
        ...(extraPayload || {}),
      });
      if (res.conversation_id) setActiveConvId(res.conversation_id);
      const reply = res.assistant_message || res.reply || 'Dưới đây là 3 phương án thực tế phù hợp nhu cầu của bạn:';
      setMsgs((prev) => [
        ...prev,
        {
          id: 'm-' + Date.now(),
          role: 'mam',
          text: reply,
          options: res.options || [],
          quickReplies: res.quick_replies || [],
        },
      ]);
      speakText(reply);
      loadMeta();
    } catch {
      setMsgs((prev) => [
        ...prev,
        { id: 'e-' + Date.now(), role: 'mam', text: 'Măm chưa kết nối được lúc này, bạn thử lại nhé.' },
      ]);
    } finally {
      setBusy(false);
    }
  }

  // Rule #6: Image is NOT saved on server; recognized dish MUST be confirmed by user before saving
  async function handleImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setVisionNotice('Đang phân tích ảnh tạm thời (ảnh không lưu lên máy chủ)...');
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setMsgs((prev) => [
        ...prev,
        { id: 'u-img-' + Date.now(), role: 'user', text: `Đã chọn ảnh món ăn (${file.name}) để Măm nhận diện.` },
      ]);
      try {
        const res = await apiPost<{
          assistant_message?: string;
          reply?: string;
          options?: ChatOption[];
          recognized_dishes?: Array<{ name: string; dish_id?: string; confidence?: number }>;
          vision?: { items?: Array<{ name: string; dish_id?: string; confidence?: number }>; ingredients?: string[] };
          conversation_id?: string;
        }>('/chat', {
          query: 'Nhận diện món ăn và nguyên liệu trong ảnh này giúp mình',
          images: [dataUrl],
          conversation_id: activeConvId || undefined,
        });
        if (res.conversation_id) setActiveConvId(res.conversation_id);
        const candidates = res.recognized_dishes?.length
          ? res.recognized_dishes
          : res.vision?.items?.length
            ? res.vision.items
            : [];
        setMsgs((prev) => [
          ...prev,
          {
            id: 'm-img-' + Date.now(),
            role: 'mam',
            text:
              res.assistant_message ||
              res.reply ||
              (candidates.length
                ? 'Măm đã nhận diện ảnh tạm thời (không lưu ảnh lên máy chủ). Vui lòng xác nhận món trước khi lưu vào lịch sử:'
                : 'Chưa nhận diện chắc chắn món ăn từ ảnh này (ảnh không lưu lên máy chủ). Bạn có thể gõ tên món hoặc nguyên liệu để Măm gợi ý ngay.'),
            options: res.options || [],
            visionCandidates: candidates.length ? candidates : undefined,
          },
        ]);
      } catch (err) {
        setMsgs((prev) => [
          ...prev,
          {
            id: 'm-img-' + Date.now(),
            role: 'mam',
            text:
              (err as Error).message ||
              'Dịch vụ nhận diện ảnh tạm thời chưa sẵn sàng (ảnh không lưu lên máy chủ). Bạn có thể gõ tên món hoặc nguyên liệu trực tiếp nhé.',
          },
        ]);
      } finally {
        setVisionNotice(null);
      }
    };
    reader.readAsDataURL(file);
  }

  async function sendFeedback(msgId: string, dir: 'up' | 'down', dishId?: string) {
    setMsgs((prev) => prev.map((m) => (m.id === msgId ? { ...m, feedback: dir } : m)));
    if (!dishId) return;
    try {
      await apiPost('/suggestions/feedback', {
        dish_id: dishId,
        action: dir === 'up' ? 'liked' : 'skipped',
      });
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (initialPrompt && !sentInitial.current) {
      sentInitial.current = true;
      send(initialPrompt);
      onClearInitialPrompt();
    }
  }, [initialPrompt]);

  return (
    <div className="max-w-[1440px] mx-auto lg:px-10 xl:px-12 lg:py-[28px] lg:grid lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)_276px] lg:gap-7 h-[calc(100dvh-84px)] lg:h-[calc(100dvh-72px)]">
      {/* Desktop Left Context, History & Memory Rail */}
      <aside className="hidden lg:flex flex-col gap-4 border-r border-[var(--tov-border-hairline)] pr-6 min-h-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <MascotAvatar who="mam" size="w-12 h-12" />
            <div>
              <div className="font-editorial font-medium text-[22px] leading-tight">Măm AI</div>
              <div className="text-[11.5px] font-medium text-[var(--tov-herb)]">Đã lọc dị ứng · Quán đang mở</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setVoiceOn((v) => !v)}
            title="Đọc câu trả lời bằng giọng nói"
            className={`w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
              voiceOn
                ? 'bg-[var(--tov-brand-primary)] text-white border-transparent'
                : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-muted)] border-[var(--tov-border-hairline)]'
            }`}
          >
            <VnIcon name="mic" className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => { setMsgs([]); setActiveConvId(null); }}
          className="w-full py-2.5 px-4 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px] font-semibold hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer"
        >
          + Cuộc trò chuyện mới
        </button>

        {/* Rail Tabs: Gợi ý | Lịch sử | Trí nhớ Măm */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold">
          {(
            [
              ['starters', 'Gợi ý'],
              ['history', `Lịch sử (${convs.length})`],
              ['memory', `Trí nhớ (${memories.length})`],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRailTab(id)}
              className={`py-1.5 rounded-full cursor-pointer transition-colors ${
                railTab === id
                  ? 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] shadow-xs'
                  : 'text-[var(--tov-text-muted)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {railTab === 'starters' &&
            STARTERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="w-full p-3 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-left text-[12.5px] leading-snug text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] hover:text-[var(--tov-text-primary)] transition-colors cursor-pointer"
              >
                {s}
              </button>
            ))}

          {railTab === 'history' &&
            (convs.length === 0 ? (
              <p className="text-[12.5px] text-[var(--tov-text-muted)] px-1 py-4">
                Chưa có cuộc trò chuyện cũ nào.
              </p>
            ) : (
              convs.map((c) => (
                <div
                  key={c.id}
                  className={`w-full p-2.5 rounded-[14px] border text-left text-[12.5px] flex items-center gap-1.5 ${
                    activeConvId === c.id
                      ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)] font-semibold'
                      : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                  }`}
                >
                  {editingConvId === c.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveRenameConversation(c.id);
                      }}
                      className="flex-1 flex items-center gap-1 min-w-0"
                    >
                      <input
                        autoFocus
                        value={editingConvTitle}
                        onChange={(e) => setEditingConvTitle(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Escape') setEditingConvId(null); }}
                        className="flex-1 min-w-0 px-2 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)] text-[12px] text-[var(--tov-text-primary)]"
                      />
                      <button type="submit" className="text-[11px] font-bold text-[var(--tov-herb)] cursor-pointer shrink-0">Lưu</button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openConversation(c.id)}
                        className="flex-1 min-w-0 text-left truncate cursor-pointer"
                      >
                        {c.title || 'Cuộc trò chuyện với Măm'}
                      </button>
                      <button
                        type="button"
                        title="Đổi tên"
                        onClick={() => { setEditingConvId(c.id); setEditingConvTitle(c.title || ''); }}
                        className="text-[11px] text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)] px-1 cursor-pointer shrink-0"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        title="Xóa hội thoại"
                        onClick={() => deleteConversation(c.id)}
                        className="text-[11px] text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] px-1 cursor-pointer shrink-0"
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              ))
            ))}

          {railTab === 'memory' &&
            (memories.length === 0 ? (
              <p className="text-[12.5px] text-[var(--tov-text-muted)] px-1 py-4">
                Măm chưa lưu ghi nhớ khẩu vị nào. Khi bạn chia sẻ gu ăn uống, Măm sẽ ghi nhớ và bạn có thể xóa bất kỳ lúc nào.
              </p>
            ) : (
              <>
                {memories.map((m, idx) => {
                  const mKey = m.key || m.id || String(idx);
                  const mText = m.label || m.fact || m.text || m.content || mKey;
                  return (
                    <div
                      key={mKey}
                      className="p-3 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-start justify-between gap-2 text-[12px]"
                    >
                      <span className="text-[var(--tov-text-secondary)]">{mText}</span>
                      <button
                        type="button"
                        onClick={() => forgetMemory(m.key || m.id)}
                        className="text-[var(--tov-brand-primary)] font-semibold shrink-0 cursor-pointer"
                      >
                        Quên
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => forgetMemory()}
                  className="w-full py-2 rounded-[12px] border border-[var(--tov-danger)]/30 text-[var(--tov-danger)] text-[11.5px] font-semibold hover:bg-[var(--tov-danger-soft)] cursor-pointer transition-colors"
                >
                  Xóa toàn bộ trí nhớ Măm
                </button>
              </>
            ))}
        </div>

        <div className="p-3.5 rounded-[16px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb-border)] text-[11.5px] text-[var(--tov-herb)] leading-relaxed">
          Măm chỉ gợi ý món & quán có thật trong dữ liệu đã xác minh. Ảnh món ăn không lưu lên máy chủ và luôn cần bạn xác nhận.
        </div>
      </aside>

      {/* Chat Column */}
      <div className="flex flex-col h-full min-h-0">
        {/* Mobile Header */}
        <div className="lg:hidden px-5 py-3.5 border-b border-[var(--tov-border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MascotAvatar who="mam" size="w-10 h-10" />
            <div>
              <div className="font-editorial font-medium text-[22px] leading-tight">Măm AI</div>
              <div className="text-[11px] font-medium text-[var(--tov-herb)]">Đã lọc dị ứng · Quán đang mở</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen((v) => !v)}
              className={`px-3 h-9 rounded-full border text-[12px] font-semibold ${
                mobileHistoryOpen ? 'bg-[var(--tov-espresso)] text-white border-transparent' : 'bg-[var(--tov-bg-elevated)] border-[var(--tov-border-hairline)]'
              }`}
            >
              Lịch sử
            </button>
            <button
              type="button"
              onClick={() => setVoiceOn((v) => !v)}
              aria-label="Bật tắt giọng nói"
              className={`w-9 h-9 rounded-full border flex items-center justify-center ${
                voiceOn ? 'bg-[var(--tov-brand-primary)] text-white border-transparent' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'
              }`}
            >
              <VnIcon name="mic" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => { setMsgs([]); setActiveConvId(null); setMobileHistoryOpen(false); }}
              className="px-3 h-9 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold"
            >
              Mới
            </button>
          </div>
        </div>

        {/* Mobile Collapsible History & Memory Panel */}
        {mobileHistoryOpen && (
          <div className="lg:hidden px-4 py-3 bg-[var(--tov-bg-subtle)] border-b border-[var(--tov-border-hairline)] space-y-2.5 max-h-[240px] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setRailTab('history')}
                  className={`px-3 py-1 rounded-full text-[12px] font-semibold ${railTab !== 'memory' ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]'}`}
                >
                  Hội thoại ({convs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRailTab('memory')}
                  className={`px-3 py-1 rounded-full text-[12px] font-semibold ${railTab === 'memory' ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]'}`}
                >
                  Bộ nhớ ({memories.length})
                </button>
              </div>
              <button type="button" onClick={() => setMobileHistoryOpen(false)} className="text-[12px] font-semibold text-[var(--tov-text-muted)]">
                Đóng ✕
              </button>
            </div>
            {railTab === 'memory' ? (
              memories.length === 0 ? (
                <div className="text-[12px] text-[var(--tov-text-muted)]">Măm chưa lưu ghi nhớ cá nhân nào.</div>
              ) : (
                <div className="space-y-1.5">
                  {memories.map((m, idx) => {
                    const mKey = m.key || m.id || String(idx);
                    const mText = m.label || m.fact || m.text || m.content || mKey;
                    return (
                      <div key={mKey} className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] flex items-center justify-between gap-2">
                        <span className="truncate">{mText}</span>
                        <button type="button" onClick={() => forgetMemory(m.key || m.id)} className="text-[var(--tov-brand-primary)] font-semibold shrink-0">
                          Quên
                        </button>
                      </div>
                    );
                  })}
                  <button type="button" onClick={() => forgetMemory()} className="text-[11.5px] font-semibold text-[var(--tov-danger)]">
                    Xóa toàn bộ trí nhớ
                  </button>
                </div>
              )
            ) : convs.length === 0 ? (
              <div className="text-[12px] text-[var(--tov-text-muted)]">Chưa có lịch sử trò chuyện. Hãy hỏi Măm ngay bên dưới.</div>
            ) : (
              <div className="space-y-1.5">
                {convs.slice(0, 8).map((c) => (
                  <div key={c.id} className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => { openConversation(c.id); setMobileHistoryOpen(false); }}
                      className="flex-1 text-left font-medium truncate"
                    >
                      {c.title || 'Cuộc trò chuyện với Măm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteConversation(c.id)}
                      className="text-[11px] text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] shrink-0"
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto px-5 py-6 lg:px-2 lg:py-4 space-y-5">
          {msgs.length === 0 ? (
            <div className="max-w-[640px] py-6 lg:py-10 space-y-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                MĂM AI · 3 PHƯƠNG ÁN THỰC TẾ TỪ QUÁN ĐANG MỞ
              </div>
              <h1 className="font-editorial font-medium text-[32px] lg:text-[40px] leading-[1.15] text-[var(--tov-text-primary)]">
                Cho Măm biết bữa nay mấy người ăn và ngân sách của bạn nhé.
              </h1>
              <p className="text-[14px] leading-[22px] text-[var(--tov-text-secondary)]">
                Măm đối chiếu khẩu vị, dị ứng Lá Guard, khoảng cách quán đang mở, tủ lạnh sẵn có hoặc ảnh món bạn chụp để đưa ra 3 lựa chọn rõ ràng nhất.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="px-4 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer text-left"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            msgs.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'} gap-3`}>
                {m.role === 'user' ? (
                  <div className="max-w-[85%] lg:max-w-[540px] px-[18px] py-[13px] rounded-[20px] rounded-br-[6px] bg-[#0F0F12] dark:bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[14px] leading-[21px]">
                    {m.text}
                  </div>
                ) : (
                  <div className="w-full max-w-[740px] space-y-3">
                    <div className="flex items-start gap-3">
                      <MascotAvatar who="mam" size="w-8 h-8" className="mt-0.5" />
                      <div className="space-y-2 flex-1">
                        <div className="text-[14.5px] leading-[23px] text-[var(--tov-text-primary)]">{m.text}</div>
                        <div className="flex items-center gap-2 text-[11.5px]">
                          <button
                            type="button"
                            onClick={() => sendFeedback(m.id, 'up', m.options?.[0]?.dish_id)}
                            className={`px-2.5 py-1 rounded-full border cursor-pointer ${
                              m.feedback === 'up'
                                ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)] font-semibold'
                                : 'border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                            }`}
                          >
                            Hữu ích
                          </button>
                          <button
                            type="button"
                            onClick={() => sendFeedback(m.id, 'down', m.options?.[0]?.dish_id)}
                            className={`px-2.5 py-1 rounded-full border cursor-pointer ${
                              m.feedback === 'down'
                                ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)] font-semibold'
                                : 'border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                            }`}
                          >
                            Đổi gợi ý khác
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Vision Confirmation Card (Rule #6) */}
                    {m.visionCandidates && m.visionCandidates.length > 0 && (
                      <div className="pl-11">
                        <div className="p-4 rounded-[18px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 space-y-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                            XÁC NHẬN MÓN TỪ ẢNH (KHÔNG LƯU ẢNH LÊN MÁY CHỦ)
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {m.visionCandidates.map((vc, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={async () => {
                                  if (vc.dish_id) {
                                    try {
                                      await apiPost('/suggestions/feedback', { dish_id: vc.dish_id, action: 'eaten' });
                                    } catch {
                                      // ignore
                                    }
                                    onNavigate('dish', { dishId: vc.dish_id });
                                  } else {
                                    send(`Gợi ý quán hoặc công thức cho món ${vc.name}`);
                                  }
                                }}
                                className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-[#FFFFFF] text-[12.5px] font-semibold cursor-pointer"
                              >
                                {vc.dish_id ? `✓ Xác nhận & lưu "${vc.name}" vào lịch sử` : `✓ Xác nhận & tìm "${vc.name}"`}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Verified DB Option Cards */}
                    {m.options && m.options.length > 0 && (
                      <div className="pl-11 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {m.options.slice(0, 3).map((opt) => (
                          <button
                            key={opt.dish_id}
                            type="button"
                            onClick={() => onNavigate('dish', { dishId: opt.dish_id })}
                            className="p-3 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-left transition-all space-y-2.5 cursor-pointer group"
                          >
                            <div className="relative aspect-[16/10] rounded-[12px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                              <img
                                src={dishImageUrl(opt.img_key, opt.dish_id)}
                                alt={opt.dish_name}
                                className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform"
                              />
                              {opt.is_sponsored && (
                                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#0F0F12]/75 text-white text-[9.5px] font-semibold">
                                  Tài trợ
                                </span>
                              )}
                            </div>
                            <div className="space-y-1">
                              <div className="font-semibold text-[13.5px] text-[var(--tov-text-primary)] line-clamp-1">
                                {opt.dish_name}
                              </div>
                              <div className="text-[12.5px] font-semibold text-[var(--tov-brand-primary)] tabular-nums">
                                {formatVnd(opt.estimated_group_cost_vnd || opt.price_vnd)}
                              </div>
                              <div className="text-[11px] text-[var(--tov-text-muted)] line-clamp-1">
                                {opt.place?.place_name
                                  ? `${opt.place.place_name} · ${formatDistance(opt.place.distance_m)}`
                                  : `Tự nấu · ${opt.prep_minutes || 25} phút`}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                    {m.quickReplies && m.quickReplies.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {m.quickReplies.slice(0, 4).map((qr) => (
                          <button
                            key={qr}
                            type="button"
                            onClick={() => send(qr)}
                            className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[11.5px] font-medium text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] cursor-pointer transition-colors"
                          >
                            {qr}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
          {busy && (
            <div className="flex items-center gap-3 text-[13px] text-[var(--tov-text-muted)]">
              <MascotAvatar who="mam" size="w-8 h-8" />
              <span>Măm đang đối chiếu khẩu vị & quán đang mở...</span>
            </div>
          )}
          {visionNotice && <div className="text-[12.5px] text-[var(--tov-herb)] font-medium">{visionNotice}</div>}
        </div>

        {/* Floating Pill Composer with Vision Image Picker */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="px-4 py-3 lg:px-2 lg:pt-3 lg:pb-2"
        >
          <input ref={fileRef} type="file" accept="image/*" onChange={handleImagePick} className="hidden" />
          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => send('Dùng đồ đang có trong tủ lạnh của tôi gợi ý 3 món nấu nhanh', { intent: 'use_fridge' })}
              className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold hover:opacity-90 cursor-pointer transition-opacity"
            >
              🧊 Dùng đồ trong tủ ({fridgeCount})
            </button>
            <button
              type="button"
              onClick={() => {
                const SR = (window as unknown as { SpeechRecognition?: new () => { lang: string; start(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null } }).SpeechRecognition ||
                  (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; start(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null } }).webkitSpeechRecognition;
                if (!SR) {
                  setVisionNotice('Trình duyệt này chưa hỗ trợ nhận diện giọng nói vi-VN — hãy nhập trực tiếp.');
                  return;
                }
                const rec = new SR();
                rec.lang = 'vi-VN';
                setVisionNotice('Đang nghe giọng nói tiếng Việt...');
                rec.onresult = (ev) => {
                  const transcript = ev.results?.[0]?.[0]?.transcript || '';
                  setVisionNotice(null);
                  if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
                };
                rec.start();
              }}
              className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] text-[11.5px] font-semibold cursor-pointer"
            >
              🎙 Nói tiếng Việt
            </button>
          </div>
          <div className="flex items-center gap-2.5 p-2 pl-3 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] focus-within:border-[var(--tov-brand-primary)] shadow-sm">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label="Chụp hoặc tải ảnh món ăn để Măm nhận diện"
              title="Nhận diện ảnh món ăn (không lưu ảnh)"
              className="w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <VnIcon name="scan" className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Hỏi Măm, nhập nguyên liệu hoặc tải ảnh món ăn..."
              className="flex-1 bg-transparent text-[14px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={!input.trim() || busy}
              aria-label="Gửi tin nhắn"
              className="w-9 h-9 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <VnIcon name="send" className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>

      {/* Desktop Right Smart Kitchen Context Rail (from Figma Make, styled in Mobbin v3) */}
      <aside className="hidden xl:flex flex-col gap-4 pl-6 border-l border-[var(--tov-border-hairline)] min-h-0 overflow-y-auto no-scrollbar">
        <div className="p-4 rounded-[20px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-[16px] text-[var(--tov-text-primary)]">Căn bếp của bạn</h3>
            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-bold">
              Dữ liệu thật
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('fridge')}
            className="w-full p-2.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] flex items-center justify-between text-[12.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <VnIcon name="shield" className="w-4 h-4 text-[var(--tov-herb)]" />
              <span>{fridgeCount} nguyên liệu trong tủ</span>
            </span>
            <VnIcon name="chevronRight" className="w-3.5 h-3.5 text-[var(--tov-text-muted)]" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('weekly')}
            className="w-full p-2.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] flex items-center justify-between text-[12.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <VnIcon name="calendar" className="w-4 h-4 text-[var(--tov-brand-primary)]" />
              <span>{weeklyCount} bữa trong lịch tuần</span>
            </span>
            <VnIcon name="chevronRight" className="w-3.5 h-3.5 text-[var(--tov-text-muted)]" />
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)] px-1">
            Danh mục tham khảo
          </div>
          <div className="space-y-2">
            {refDishes.map((d) => {
              const id = d.dish_id || d.id;
              const name = d.dish_name || d.name;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: id })}
                  className="w-full p-2 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] flex items-center gap-2.5 text-left transition-colors cursor-pointer group"
                >
                  <img
                    src={dishImageUrl(d.img_key)}
                    alt={name}
                    className="w-10 h-10 rounded-[10px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-semibold text-[var(--tov-text-primary)] truncate group-hover:text-[var(--tov-brand-primary)]">
                      {name}
                    </div>
                    <div className="text-[11px] text-[var(--tov-text-muted)] truncate">
                      {d.recipe_time_min || d.prep_minutes || 25} phút · {REGION_LABEL[d.region || ''] || 'Món Việt'}
                    </div>
                  </div>
                  <VnIcon name="chevronRight" className="w-3.5 h-3.5 text-[var(--tov-text-muted)] shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
