import React, { useEffect, useRef, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, apiPut, ChatOption, Dish, formatDistance, formatVnd, REGION_LABEL, trackEvent } from '../lib/api';
import { dishImageUrl, handleFoodImgError } from '../lib/imageMap';
import { compressImageToDataUrl } from '../lib/imageUpload';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

type QuickReplyItem = string | { label: string; query?: string; action?: string; dish_id?: string };

interface FlatChatOption extends ChatOption {
  place_name?: string | null;
  distance_m?: number | null;
  price_per_person_vnd?: number | null;
  is_demo?: boolean;
  matched?: string[];
  missing?: string[];
  uses_expiring?: boolean;
}

interface VisionIngredientDraft {
  name_vi: string;
  qty_estimate?: number | null;
  unit?: string | null;
  allergy?: string[];
  maybe_empty?: boolean;
  checked: boolean;
}

interface VisionDishRef {
  dish_id: string;
  dish_name: string;
  img_key?: string;
  calories?: number;
  has_recipe?: boolean;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'mam';
  text: string;
  options?: FlatChatOption[];
  quickReplies?: QuickReplyItem[];
  feedback?: 'up' | 'down';
  visionIngredients?: VisionIngredientDraft[];
  visionDishRef?: VisionDishRef | null;
  visionConfirmed?: boolean;
  failedQuery?: string;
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
  const [voiceOn, setVoiceOn] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('tov_mam_voice') === '1';
    } catch {
      return false;
    }
  });
  const [visionNotice, setVisionNotice] = useState<string | null>(null);
  const [imagesQuota, setImagesQuota] = useState<{ used: number; limit: number } | null>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [convsLocalOnly, setConvsLocalOnly] = useState(false);
  const startNewConvRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  useEffect(() => {
    try {
      window.localStorage.setItem('tov_mam_voice', voiceOn ? '1' : '0');
    } catch {
      // ignore
    }
  }, [voiceOn]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs.length, busy]);

  const loadMeta = async () => {
    try {
      const [cRes, mRes, fRes, wRes, dRes] = await Promise.all([
        apiGet<{ items?: ConvSummary[]; conversations?: ConvSummary[]; local?: boolean }>('/chat/conversations').catch(
          (): { items?: ConvSummary[]; conversations?: ConvSummary[]; local?: boolean } => ({ items: [] })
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
      setConvsLocalOnly(Boolean(cRes.local));
      setMemories(mRes.facts || mRes.items || mRes.memories || []);
      setFridgeCount((fRes.items || []).length);
      const wMeals = Array.isArray(wRes.days)
        ? wRes.days.reduce(
            (sum, day) => sum + (Array.isArray(day.slots) ? day.slots.length : Array.isArray(day.meals) ? day.meals.length : 0),
            0
          )
        : (wRes.items || []).length;
      setWeeklyCount(wMeals);
      setRefDishes((dRes.items || []).slice(0, 4));
    } catch {
      // ignore
    }
  };

  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [quickSavedIds, setQuickSavedIds] = useState<Record<string, boolean>>({});
  const [quickEatenIds, setQuickEatenIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    loadMeta();
    return () => {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
    };
  }, []);

  const speakUtterance = (t: string, msgId?: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !t.trim()) return;
    try {
      if (msgId && speakingMsgId === msgId) {
        window.speechSynthesis.cancel();
        setSpeakingMsgId(null);
        return;
      }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(t);
      u.lang = 'vi-VN';
      const voices = window.speechSynthesis.getVoices?.() || [];
      const viVoice = voices.find((v) => /vi(-|_)?VN/i.test(v.lang)) || voices.find((v) => /^vi/i.test(v.lang));
      if (viVoice) u.voice = viVoice;
      u.onend = () => setSpeakingMsgId((cur) => (cur === (msgId || null) ? null : cur));
      u.onerror = () => setSpeakingMsgId((cur) => (cur === (msgId || null) ? null : cur));
      if (msgId) setSpeakingMsgId(msgId);
      window.speechSynthesis.speak(u);
    } catch {
      setSpeakingMsgId(null);
    }
  };

  const speakText = (t: string, msgId?: string) => {
    if (!voiceOn) return;
    speakUtterance(t, msgId);
  };

  async function quickSaveDish(dishId: string, name: string) {
    try {
      await apiPost('/me/collections', { dish_id: dishId });
      setQuickSavedIds((prev) => ({ ...prev, [dishId]: true }));
      toast(`Đã lưu "${name}" vào Bộ sưu tập!`, 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không lưu được món này', 'danger');
    }
  }

  async function quickAddWeekly(dishId: string, name: string) {
    try {
      const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
      const hr = new Date().getHours();
      const slot = hr < 10 ? 'breakfast' : hr < 15 ? 'lunch' : 'dinner';
      const slotVi = slot === 'breakfast' ? 'Bữa sáng' : slot === 'lunch' ? 'Bữa trưa' : 'Bữa tối';
      await apiPut('/meal-plans/weekly', { days: [{ date: today, meals: { [slot]: dishId } }] });
      toast(`Đã xếp "${name}" vào ${slotVi} hôm nay!`, 'herb');
      loadMeta();
    } catch (e) {
      toast((e as Error).message || 'Không thêm được vào thực đơn tuần', 'danger');
    }
  }

  async function quickLogEaten(dishId: string, name: string) {
    try {
      await apiPost('/suggestions/feedback', { dish_id: dishId, action: 'eaten' });
      setQuickEatenIds((prev) => ({ ...prev, [dishId]: true }));
      toast(`Đã ghi nhận "${name}" vào lịch sử ăn hôm nay!`, 'herb');
    } catch (e) {
      toast((e as Error).message || 'Không ghi nhận được bữa ăn', 'danger');
    }
  }

  async function startNewConversation() {
    setMsgs([]);
    setActiveConvId(null);
    setHasMoreHistory(false);
    setNextBefore(null);
    startNewConvRef.current = true;
    await apiDelete('/chat/session').catch(() => {});
  }

  async function openConversation(id: string, before?: string) {
    if (!before) {
      setActiveConvId(id);
      startNewConvRef.current = false;
    } else {
      setLoadingOlder(true);
    }
    try {
      const qs = before ? `?limit=30&before=${encodeURIComponent(before)}` : '?limit=30';
      const res = await apiGet<{
        items?: Array<{ id?: string; role?: string; content?: string; text?: string; options?: FlatChatOption[]; suggestions?: Array<{ dish_id: string; name?: string; dish_name?: string; img_key?: string; prep_minutes?: number; ref_price?: number; price_vnd?: number; is_demo?: boolean; matched?: string[]; missing?: string[]; uses_expiring?: boolean }>; quick_replies?: QuickReplyItem[]; dish_ref?: VisionDishRef | null }>;
        messages?: Array<{ id?: string; role?: string; content?: string; text?: string; options?: FlatChatOption[]; suggestions?: Array<{ dish_id: string; name?: string; dish_name?: string; img_key?: string; prep_minutes?: number; ref_price?: number; price_vnd?: number; is_demo?: boolean; matched?: string[]; missing?: string[]; uses_expiring?: boolean }>; quick_replies?: QuickReplyItem[]; dish_ref?: VisionDishRef | null }>;
        has_more?: boolean;
        next_before?: string | null;
      }>(`/chat/conversations/${encodeURIComponent(id)}/messages${qs}`);
      const list = res.items || res.messages || [];
      const mapped: ChatMsg[] = list.map((m, idx) => ({
        id: m.id || `m-${before || 'top'}-${idx}`,
        role: m.role === 'user' ? 'user' : 'mam',
        text: m.content || m.text || '',
        options: m.options && m.options.length > 0 ? m.options : m.suggestions?.length ? mapSuggestionsToOptions(m.suggestions) : undefined,
        quickReplies: m.quick_replies,
        visionDishRef: m.dish_ref || null,
      }));
      setMsgs((prev) => (before ? [...mapped, ...prev] : mapped));
      setHasMoreHistory(Boolean(res.has_more));
      setNextBefore(res.next_before || null);
    } catch (e) {
      toast((e as Error).message || 'Không tải được lịch sử trò chuyện', 'danger');
    } finally {
      setLoadingOlder(false);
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

  function mapSuggestionsToOptions(
    suggestions?: Array<{
      dish_id: string;
      name?: string;
      dish_name?: string;
      img_key?: string;
      prep_minutes?: number;
      ref_price?: number;
      price_vnd?: number;
      is_demo?: boolean;
      matched?: string[];
      missing?: string[];
      uses_expiring?: boolean;
    }>
  ): FlatChatOption[] {
    return (suggestions || []).map((s) => ({
      dish_id: s.dish_id,
      dish_name: s.dish_name || s.name || 'Món Việt',
      img_key: s.img_key,
      prep_minutes: s.prep_minutes,
      price_vnd: s.price_vnd ?? s.ref_price,
      is_demo: s.is_demo,
      matched: s.matched,
      missing: s.missing,
      uses_expiring: s.uses_expiring,
    }));
  }

  async function send(text: string, extraPayload?: { intent?: string }) {
    const clean = text.trim();
    if (!clean || busy) return;
    setInput('');
    const uid = 'u-' + Date.now();
    setMsgs((prev) => [...prev, { id: uid, role: 'user', text: clean }]);
    trackEvent('chat_query', { query: clean.slice(0, 120) });
    setBusy(true);
    const shouldStartNew = startNewConvRef.current;
    startNewConvRef.current = false;
    try {
      const res = await apiPost<{
        assistant_message?: string;
        reply?: string;
        options?: FlatChatOption[];
        suggestions?: Array<{
          dish_id: string;
          name?: string;
          dish_name?: string;
          img_key?: string;
          prep_minutes?: number;
          ref_price?: number;
          price_vnd?: number;
          is_demo?: boolean;
          matched?: string[];
          missing?: string[];
          uses_expiring?: boolean;
        }>;
        quick_replies?: QuickReplyItem[];
        conversation_id?: string;
        conversation?: { id?: string };
      }>('/chat', {
        query: clean,
        ...(shouldStartNew ? { new_conversation: true } : { conversation_id: activeConvId || undefined }),
        ...(extraPayload || {}),
      });
      const cid = res.conversation?.id || res.conversation_id;
      if (cid) setActiveConvId(cid);
      const reply = res.assistant_message || res.reply || 'Dưới đây là 3 phương án thực tế phù hợp nhu cầu của bạn:';
      const opts = res.options?.length ? res.options : mapSuggestionsToOptions(res.suggestions);
      const replyId = 'm-' + Date.now();
      setMsgs((prev) => [
        ...prev,
        {
          id: replyId,
          role: 'mam',
          text: reply,
          options: opts,
          quickReplies: res.quick_replies || [],
        },
      ]);
      speakText(reply, replyId);
      loadMeta();
    } catch (err) {
      setMsgs((prev) => [
        ...prev,
        {
          id: 'e-' + Date.now(),
          role: 'mam',
          text: (err as Error).message || 'Măm chưa kết nối được lúc này, bạn thử lại nhé.',
          failedQuery: clean,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function confirmVisionIngredients(msgId: string, drafts: VisionIngredientDraft[]) {
    const picked = drafts.filter((d) => d.checked && d.name_vi.trim());
    if (!picked.length) {
      toast('Chọn ít nhất 1 nguyên liệu để Măm gợi ý món nhé.', 'espresso');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<{
        assistant_message?: string;
        reply?: string;
        options?: FlatChatOption[];
        suggestions?: Array<{
          dish_id: string;
          name?: string;
          dish_name?: string;
          img_key?: string;
          prep_minutes?: number;
          ref_price?: number;
          is_demo?: boolean;
          matched?: string[];
          missing?: string[];
          uses_expiring?: boolean;
        }>;
        quick_replies?: QuickReplyItem[];
        conversation?: { id?: string };
      }>('/chat/ingredients', {
        items: picked.map((d) => ({
          name_vi: d.name_vi.trim(),
          ...(d.qty_estimate != null ? { qty_estimate: d.qty_estimate } : {}),
          ...(d.unit ? { unit: d.unit } : {}),
        })),
        conversation_id: activeConvId || undefined,
      });
      if (res.conversation?.id) setActiveConvId(res.conversation.id);
      setMsgs((prev) => [
        ...prev.map((m) => (m.id === msgId ? { ...m, visionConfirmed: true } : m)),
        {
          id: 'm-ing-' + Date.now(),
          role: 'mam',
          text: res.assistant_message || res.reply || 'Măm đã đối chiếu các nguyên liệu bạn xác nhận:',
          options: res.options?.length ? res.options : mapSuggestionsToOptions(res.suggestions),
          quickReplies: res.quick_replies || [],
        },
      ]);
      loadMeta();
    } catch (err) {
      toast((err as Error).message || 'Không gửi được danh sách nguyên liệu lúc này', 'danger');
    } finally {
      setBusy(false);
    }
  }

  function handleQuickReply(qr: QuickReplyItem) {
    if (typeof qr === 'string') {
      send(qr);
      return;
    }
    if (qr.action === 'open_dish' && qr.dish_id) {
      onNavigate('dish', { dishId: qr.dish_id });
    } else if (qr.action === 'open_fridge') {
      onNavigate('fridge');
    } else if (qr.action === 'show_memory') {
      setRailTab('memory');
      setMobileHistoryOpen(true);
    } else {
      send(qr.query || qr.label);
    }
  }

  // Rule #6: Image is NOT saved on server; recognized dish/ingredients MUST be confirmed by user before saving
  async function handleImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || busy) return;
    e.target.value = '';
    setBusy(true);
    setVisionNotice('Đang nén & phân tích ảnh tạm thời (ảnh không lưu lên máy chủ)...');
    try {
      const dataUrl = await compressImageToDataUrl(file, { maxDim: 1024, quality: 0.82, maxBytes: 1_200_000 });
      setMsgs((prev) => [
        ...prev,
        { id: 'u-img-' + Date.now(), role: 'user', text: `Đã chọn ảnh (${file.name}) để Măm nhận diện.` },
      ]);
      const shouldStartNew = startNewConvRef.current;
      startNewConvRef.current = false;
      const res = await apiPost<{
        assistant_message?: string;
        reply?: string;
        options?: FlatChatOption[];
        quick_replies?: QuickReplyItem[];
        images_today?: { used: number; limit: number };
        dish_ref?: VisionDishRef | null;
        vision?: {
          type?: string;
          items?: Array<{ name_vi?: string; name?: string; qty_estimate?: number; unit?: string; allergy?: string[]; maybe_empty?: boolean }>;
        };
        conversation?: { id?: string };
        conversation_id?: string;
      }>(
        '/chat',
        {
          query: 'Nhận diện món ăn và nguyên liệu trong ảnh này giúp mình',
          images: [dataUrl],
          ...(shouldStartNew ? { new_conversation: true } : { conversation_id: activeConvId || undefined }),
        },
        { timeoutMs: 30000 }
      );
      const cid = res.conversation?.id || res.conversation_id;
      if (cid) setActiveConvId(cid);
      if (res.images_today) setImagesQuota(res.images_today);

      const visionItems: VisionIngredientDraft[] = (res.vision?.items || [])
        .map((it) => ({
          name_vi: (it.name_vi || it.name || '').trim(),
          qty_estimate: it.qty_estimate ?? null,
          unit: it.unit ?? null,
          allergy: Array.isArray(it.allergy) ? it.allergy : [],
          maybe_empty: Boolean(it.maybe_empty),
          checked: !it.maybe_empty,
        }))
        .filter((it) => it.name_vi.length > 0);

      setMsgs((prev) => [
        ...prev,
        {
          id: 'm-img-' + Date.now(),
          role: 'mam',
          text:
            res.assistant_message ||
            res.reply ||
            (visionItems.length || res.dish_ref
              ? 'Măm đã nhận diện ảnh tạm thời (không lưu ảnh lên máy chủ). Vui lòng xác nhận trước khi tiếp tục:'
              : 'Chưa nhận diện chắc chắn món ăn từ ảnh này (ảnh không lưu lên máy chủ). Bạn có thể gõ tên món hoặc nguyên liệu để Măm gợi ý ngay.'),
          options: res.options || [],
          quickReplies: res.quick_replies || [],
          visionIngredients: visionItems.length ? visionItems : undefined,
          visionDishRef: res.dish_ref || null,
        },
      ]);
      loadMeta();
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
      setBusy(false);
    }
  }

  async function sendFeedback(msgId: string, dir: 'up' | 'down', dishId?: string) {
    setMsgs((prev) => prev.map((m) => (m.id === msgId ? { ...m, feedback: dir } : m)));
    if (dishId) {
      try {
        await apiPost('/suggestions/feedback', {
          dish_id: dishId,
          action: dir === 'up' ? 'liked' : 'skipped',
        });
      } catch {
        // ignore
      }
    }
    if (dir === 'down') {
      toast('Đã ghi nhận — Măm đang tìm 3 gợi ý khác cho bạn...', 'espresso');
      send('Gợi ý 3 món khác hoàn toàn các món vừa rồi giúp mình nhé');
    } else {
      toast('Cảm ơn phản hồi của bạn!', 'herb');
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
    <div
      className="fixed inset-x-0 z-20 flex flex-col bg-[var(--tov-bg-canvas)] lg:static lg:z-auto lg:bg-transparent lg:max-w-[1440px] lg:mx-auto lg:px-10 xl:px-12 lg:py-[28px] lg:grid lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)_276px] lg:gap-7 lg:h-[calc(100dvh-72px)]"
      style={{
        top: 'var(--tov-mob-header-h)',
        bottom: 'var(--tov-mob-nav-h)',
      }}
    >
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
          onClick={startNewConversation}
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
                        aria-label="Đổi tên hội thoại"
                        onClick={() => { setEditingConvId(c.id); setEditingConvTitle(c.title || ''); }}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[12px] text-[var(--tov-text-muted)] hover:bg-[var(--tov-bg-elevated)] hover:text-[var(--tov-text-primary)] cursor-pointer shrink-0"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        title="Xóa hội thoại"
                        aria-label="Xóa hội thoại"
                        onClick={() => deleteConversation(c.id)}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[12px] text-[var(--tov-text-muted)] hover:bg-[var(--tov-danger-soft)] hover:text-[var(--tov-danger)] cursor-pointer shrink-0"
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
      <div className="flex flex-col flex-1 h-full min-h-0 overflow-hidden">
        {/* Mobile Compact Sub-Header */}
        <div className="lg:hidden px-3.5 py-2 border-b border-[var(--tov-border-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--tov-bg-surface)]">
          <div className="flex items-center gap-2 min-w-0">
            <MascotAvatar who="mam" size="w-8 h-8" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-editorial font-semibold text-[15px] leading-tight truncate">Măm AI</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[9.5px] font-bold shrink-0">
                  Lá Guard
                </span>
              </div>
              <div className="text-[10.5px] text-[var(--tov-text-muted)] truncate">3 gợi ý thật · Quán đang mở</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen((v) => !v)}
              className={`px-2.5 h-8 rounded-full border text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                mobileHistoryOpen ? 'bg-[var(--tov-espresso)] text-white border-transparent' : 'bg-[var(--tov-bg-elevated)] border-[var(--tov-border-hairline)]'
              }`}
            >
              Lịch sử
            </button>
            <button
              type="button"
              onClick={() => setVoiceOn((v) => !v)}
              aria-label="Bật tắt giọng nói"
              className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
                voiceOn ? 'bg-[var(--tov-brand-primary)] text-white border-transparent' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'
              }`}
            >
              <VnIcon name="mic" className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                startNewConversation();
                setMobileHistoryOpen(false);
              }}
              className="px-2.5 h-8 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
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
                  <div key={c.id} className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] flex items-center justify-between gap-1.5">
                    {editingConvId === c.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveRenameConversation(c.id);
                        }}
                        className="flex-1 flex items-center gap-1.5 min-w-0"
                      >
                        <input
                          autoFocus
                          value={editingConvTitle}
                          onChange={(e) => setEditingConvTitle(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Escape') setEditingConvId(null); }}
                          className="flex-1 min-w-0 px-2.5 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)] text-[12.5px]"
                        />
                        <button type="submit" className="px-2.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold shrink-0 cursor-pointer">
                          Lưu
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => { openConversation(c.id); setMobileHistoryOpen(false); }}
                          className="flex-1 text-left font-medium truncate py-1 cursor-pointer"
                        >
                          {c.title || 'Cuộc trò chuyện với Măm'}
                        </button>
                        <button
                          type="button"
                          aria-label="Đổi tên hội thoại"
                          onClick={() => { setEditingConvId(c.id); setEditingConvTitle(c.title || ''); }}
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[12px] text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)] shrink-0 cursor-pointer"
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          aria-label="Xóa hội thoại"
                          onClick={() => deleteConversation(c.id)}
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[12px] text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] shrink-0 cursor-pointer"
                        >
                          ✕
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Messages Scroll Area */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3.5 lg:px-2 lg:py-4 space-y-4 lg:space-y-5">
          {hasMoreHistory && activeConvId && nextBefore && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={loadingOlder}
                onClick={() => openConversation(activeConvId, nextBefore)}
                className="px-4 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
              >
                {loadingOlder ? 'Đang tải tin cũ hơn...' : '↑ Tải tin nhắn cũ hơn'}
              </button>
            </div>
          )}
          {msgs.length === 0 ? (
            <div className="max-w-[640px] py-1 lg:py-10 space-y-3 lg:space-y-5">
              <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                MĂM AI · 3 PHƯƠNG ÁN THỰC TẾ TỪ QUÁN ĐANG MỞ
              </div>
              <h1 className="font-editorial font-semibold text-[20px] sm:text-[32px] lg:text-[40px] leading-[1.2] text-[var(--tov-text-primary)]">
                Bữa nay mấy người ăn và ngân sách của bạn khoảng bao nhiêu?
              </h1>
              <p className="text-[13px] sm:text-[14px] leading-[20px] sm:leading-[22px] text-[var(--tov-text-secondary)]">
                Măm đối chiếu khẩu vị, lọc cứng dị ứng Lá Guard, quán đang mở, tủ lạnh sẵn có hoặc ảnh món ăn bạn chụp.
              </p>
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2 pt-0.5">
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="px-3.5 py-2.5 sm:px-4 sm:py-2.5 rounded-[14px] sm:rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] sm:text-[13px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer text-left flex items-center justify-between gap-2"
                  >
                    <span>{s}</span>
                    <span className="sm:hidden text-[var(--tov-text-muted)] text-[11px] shrink-0">→</span>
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
                        <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                          <button
                            type="button"
                            onClick={() => speakUtterance(m.text, m.id)}
                            className={`px-2.5 py-1 rounded-full border cursor-pointer ${
                              speakingMsgId === m.id
                                ? 'bg-[var(--tov-brand-primary)] border-transparent text-white font-semibold'
                                : 'border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)]'
                            }`}
                          >
                            {speakingMsgId === m.id ? '⏹ Dừng đọc' : '🔊 Đọc'}
                          </button>
                          {m.failedQuery && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => send(m.failedQuery!)}
                              className="px-3 py-1 rounded-full bg-[var(--tov-brand-primary)] text-white font-semibold cursor-pointer disabled:opacity-50"
                            >
                              ↻ Thử lại
                            </button>
                          )}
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

                    {/* Vision Confirmation Card (Rule #6 — Ingredients & Dish Ref) */}
                    {m.visionIngredients && m.visionIngredients.length > 0 && (
                      <div className="pl-11">
                        <div className="p-4 rounded-[18px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                              XÁC NHẬN NGUYÊN LIỆU TỪ ẢNH (KHÔNG LƯU ẢNH)
                            </div>
                            {imagesQuota && (
                              <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">
                                Ảnh hôm nay: {imagesQuota.used}/{imagesQuota.limit}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {m.visionIngredients.map((item, idx) => (
                              <button
                                key={idx}
                                type="button"
                                disabled={m.visionConfirmed}
                                onClick={() =>
                                  setMsgs((prev) =>
                                    prev.map((x) =>
                                      x.id === m.id && x.visionIngredients
                                        ? {
                                            ...x,
                                            visionIngredients: x.visionIngredients.map((it, ii) =>
                                              ii === idx ? { ...it, checked: !it.checked } : it
                                            ),
                                          }
                                        : x
                                    )
                                  )
                                }
                                className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border cursor-pointer transition-colors ${
                                  item.checked
                                    ? 'bg-[var(--tov-bg-surface)] border-[var(--tov-herb)] text-[var(--tov-text-primary)]'
                                    : 'bg-transparent border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)] line-through'
                                }`}
                              >
                                {item.checked ? '✓ ' : '+ '}
                                {item.name_vi}
                                {item.qty_estimate ? ` (${item.qty_estimate}${item.unit ? ` ${item.unit}` : ''})` : ''}
                                {item.maybe_empty ? ' · có thể rỗng' : ''}
                                {item.allergy && item.allergy.length > 0
                                  ? ` · ⚠ ${item.allergy.map((a) => ALLERGY_LABEL[a] || a).join(', ')}`
                                  : ''}
                              </button>
                            ))}
                          </div>
                          {!m.visionConfirmed ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => confirmVisionIngredients(m.id, m.visionIngredients!)}
                              className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              ✓ Xác nhận & Gợi ý món từ nguyên liệu này
                            </button>
                          ) : (
                            <div className="text-[12px] font-semibold text-[var(--tov-herb)]">
                              ✓ Đã xác nhận nguyên liệu với Măm AI
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {m.visionDishRef && (
                      <div className="pl-11">
                        <div className="p-4 rounded-[18px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 space-y-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                            XÁC NHẬN MÓN TỪ ẢNH (KHÔNG LƯU ẢNH LÊN MÁY CHỦ)
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await apiPost('/suggestions/feedback', {
                                    dish_id: m.visionDishRef!.dish_id,
                                    action: 'eaten',
                                  });
                                  toast(`Đã xác nhận & lưu "${m.visionDishRef!.dish_name}" vào lịch sử ăn uống!`, 'herb');
                                } catch (err) {
                                  toast((err as Error).message || 'Không lưu được vào lịch sử', 'danger');
                                }
                                onNavigate('dish', { dishId: m.visionDishRef!.dish_id });
                              }}
                              className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-[#FFFFFF] text-[12.5px] font-semibold cursor-pointer"
                            >
                              ✓ Xác nhận & lưu “{m.visionDishRef.dish_name}” vào lịch sử
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate('dish', { dishId: m.visionDishRef!.dish_id })}
                              className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
                            >
                              Xem công thức
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Verified DB Option Cards (Supports live options, restored optionBrief & fridgeChat suggestions) */}
                    {m.options && m.options.length > 0 && (
                      <div className="pl-0 sm:pl-11 flex overflow-x-auto snap-x snap-mandatory gap-3 -mx-4 px-4 pb-1 no-scrollbar sm:grid sm:grid-cols-3 sm:mx-0 sm:px-0 sm:overflow-visible">
                        {m.options.slice(0, 3).map((opt) => {
                          const placeName = opt.place?.place_name || opt.place_name || null;
                          const distM = opt.place?.distance_m ?? opt.distance_m ?? null;
                          const priceVal = opt.estimated_group_cost_vnd || opt.price_per_person_vnd || opt.price_vnd;
                          const isSavedOpt = Boolean(quickSavedIds[opt.dish_id]);
                          const isEatenOpt = Boolean(quickEatenIds[opt.dish_id]);
                          return (
                            <div
                              key={opt.dish_id}
                              role="button"
                              tabIndex={0}
                              onClick={() => onNavigate('dish', { dishId: opt.dish_id })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onNavigate('dish', { dishId: opt.dish_id });
                                }
                              }}
                              className="w-[244px] shrink-0 snap-start sm:w-auto p-3 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-left transition-all flex flex-col justify-between gap-2.5 cursor-pointer group"
                            >
                              <div className="space-y-2.5">
                                <div className="relative aspect-[16/10] rounded-[12px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                                  <img
                                    src={dishImageUrl(opt.img_key, opt.dish_id, opt.dish_name)}
                                    alt={opt.dish_name}
                                    onError={(e) => handleFoodImgError(e, opt.dish_id, opt.dish_name)}
                                    className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform"
                                  />
                                  {opt.is_sponsored && (
                                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#0F0F12]/75 text-white text-[9.5px] font-semibold">
                                      Tài trợ
                                    </span>
                                  )}
                                  {opt.is_demo && (
                                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[9.5px] font-semibold">
                                      Dữ liệu demo
                                    </span>
                                  )}
                                </div>
                                <div className="space-y-1">
                                  <div className="font-semibold text-[13.5px] text-[var(--tov-text-primary)] line-clamp-1">
                                    {opt.dish_name}
                                  </div>
                                  <div className="text-[12.5px] font-semibold text-[var(--tov-brand-primary)] tabular-nums">
                                    {formatVnd(priceVal)}
                                  </div>
                                  <div className="text-[11px] text-[var(--tov-text-muted)] line-clamp-1">
                                    {placeName
                                      ? `${placeName}${distM ? ` · ${formatDistance(distM)}` : ''}`
                                      : opt.matched?.length
                                        ? `Khớp ${opt.matched.length} nguyên liệu${opt.uses_expiring ? ' · Cứu hạn dùng' : ''}`
                                        : opt.prep_minutes
                                          ? `Tự nấu · ${opt.prep_minutes} phút`
                                          : 'Xem chi tiết công thức'}
                                  </div>
                                </div>
                              </div>
                              <div
                                className="pt-2 border-t border-[var(--tov-border-hairline)] grid grid-cols-3 gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => quickSaveDish(opt.dish_id, opt.dish_name)}
                                  className={`py-1.5 rounded-full text-[11px] font-semibold cursor-pointer text-center ${
                                    isSavedOpt
                                      ? 'bg-[var(--tov-brand-primary)] text-white'
                                      : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)]'
                                  }`}
                                >
                                  {isSavedOpt ? '✓ Lưu' : '♡ Lưu'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => quickAddWeekly(opt.dish_id, opt.dish_name)}
                                  className="py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] text-[11px] font-semibold cursor-pointer text-center"
                                >
                                  + Tuần
                                </button>
                                <button
                                  type="button"
                                  onClick={() => quickLogEaten(opt.dish_id, opt.dish_name)}
                                  className={`py-1.5 rounded-full text-[11px] font-semibold cursor-pointer text-center ${
                                    isEatenOpt
                                      ? 'bg-[var(--tov-herb)] text-white'
                                      : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                                  }`}
                                >
                                  {isEatenOpt ? '✓ Ăn' : 'Đã ăn'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {m.quickReplies && m.quickReplies.length > 0 && (
                      <div className="pl-0 sm:pl-11 flex flex-wrap gap-1.5 pt-1">
                        {m.quickReplies.slice(0, 4).map((qr, qIdx) => {
                          const label = typeof qr === 'string' ? qr : qr.label;
                          if (!label) return null;
                          return (
                            <button
                              key={label + qIdx}
                              type="button"
                              onClick={() => handleQuickReply(qr)}
                              className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[11.5px] font-medium text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] cursor-pointer transition-colors"
                            >
                              {label}
                            </button>
                          );
                        })}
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
          {convsLocalOnly && msgs.length > 0 && (
            <div className="text-[11px] text-[var(--tov-text-muted)]">
              Chế độ khách: đăng nhập tài khoản để đồng bộ lâu dài lịch sử trò chuyện & trí nhớ Măm.
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Floating Pill Composer with Vision Image Picker — Pinned cleanly above mobile bottom nav */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="px-3 pt-2 pb-2.5 lg:px-2 lg:pt-3 lg:pb-2 shrink-0 bg-[var(--tov-bg-surface)] lg:bg-transparent border-t border-[var(--tov-border-hairline)] lg:border-t-0 shadow-[0_-4px_16px_rgba(15,15,18,0.04)] dark:shadow-none"
        >
          <input ref={fileRef} type="file" accept="image/*" onChange={handleImagePick} className="hidden" />
          <div className="flex items-center gap-1.5 mb-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              disabled={busy}
              onClick={() => send('Dùng đồ đang có trong tủ lạnh của tôi gợi ý 3 món nấu nhanh', { intent: 'use_fridge' })}
              className="shrink-0 whitespace-nowrap px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold hover:opacity-90 cursor-pointer transition-opacity"
            >
              🧊 Dùng đồ trong tủ ({fridgeCount})
            </button>
            <button
              type="button"
              onClick={() => {
                type SpeechRec = {
                  lang: string;
                  start(): void;
                  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
                  onerror: (() => void) | null;
                  onend: (() => void) | null;
                };
                const SR = (window as unknown as { SpeechRecognition?: new () => SpeechRec }).SpeechRecognition ||
                  (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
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
                rec.onerror = () => {
                  setVisionNotice(null);
                  toast('Không nghe rõ hoặc trình duyệt chưa cấp quyền micro', 'danger');
                };
                rec.onend = () => setVisionNotice(null);
                try {
                  rec.start();
                } catch {
                  setVisionNotice(null);
                  toast('Không thể khởi chạy micro lúc này', 'danger');
                }
              }}
              className={`shrink-0 whitespace-nowrap px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition-colors ${
                visionNotice?.includes('Đang nghe')
                  ? 'bg-[var(--tov-brand-primary)] text-white animate-pulse'
                  : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)]'
              }`}
            >
              {visionNotice?.includes('Đang nghe') ? '🔴 Đang nghe...' : '🎙 Nói tiếng Việt'}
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
                    src={dishImageUrl(d.img_key, id, name)}
                    alt={name}
                    className="w-10 h-10 rounded-[10px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-semibold text-[var(--tov-text-primary)] truncate group-hover:text-[var(--tov-brand-primary)]">
                      {name}
                    </div>
                    <div className="text-[11px] text-[var(--tov-text-muted)] truncate">
                      {d.recipe_time_min || d.prep_minutes ? `${d.recipe_time_min || d.prep_minutes} phút · ` : ''}
                      {REGION_LABEL[d.region || ''] || 'Món Việt'}
                      {d.is_demo ? ' · Demo' : ''}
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
