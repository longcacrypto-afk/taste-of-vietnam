import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  region?: string | null;
  is_soup?: boolean;
  calories?: number | null;
  is_demo?: boolean;
  matched?: string[];
  missing?: string[];
  coverage_pct?: number;
  uses_expiring?: boolean;
  popularity?: {
    picks_count: number;
    avg_rating?: number | null;
    ratings_count?: number;
    is_popular?: boolean;
    badge?: string | null;
  } | null;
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
  understoodFilters?: string[];
  aiLabel?: string;
  latencyMs?: number | null;
  feedback?: 'up' | 'down';
  visionIngredients?: VisionIngredientDraft[];
  visionPreviewDishes?: FlatChatOption[];
  visionDishRef?: VisionDishRef | null;
  visionConfirmed?: boolean;
  failedQuery?: string;
  localPreviewUrl?: string;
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

interface StarterCard {
  icon: string;
  title: string;
  subtitle: string;
  prompt: string;
  intent?: string;
  action?: 'pick_photo';
}

const STARTER_CARDS: StarterCard[] = [
  {
    icon: '🔥',
    title: 'Món nhiều người chọn',
    subtitle: 'Top món cộng đồng yêu thích hợp gu bạn',
    prompt: 'Gợi ý 3 món đang được nhiều người chọn nhất phù hợp với hồ sơ của tôi',
  },
  {
    icon: '📷',
    title: 'Chụp ảnh nguyên liệu',
    subtitle: 'Măm đọc tủ lạnh / bàn bếp → gợi ý món',
    prompt: '',
    action: 'pick_photo',
  },
  {
    icon: '👨‍👩‍👧‍👦',
    title: 'Cả nhà 4 người · 300k',
    subtitle: 'Không cay, hợp cho bé nhỏ',
    prompt: 'Tối nay 4 người, 300k, có bé nhỏ nên không cay',
  },
  {
    icon: '🧊',
    title: 'Nấu từ đồ tủ lạnh',
    subtitle: 'Ưu tiên cứu nguyên liệu sắp hết hạn',
    prompt: 'Dùng đồ đang có trong tủ lạnh của tôi gợi ý 3 món nấu nhanh',
    intent: 'use_fridge',
  },
  {
    icon: '🍜',
    title: 'Món nước ấm bụng',
    subtitle: 'Phở, bún, canh nóng 3 miền',
    prompt: 'Gợi ý 3 món nước ấm bụng dưới 50k gần nhà',
  },
  {
    icon: '⚡',
    title: 'Nấu nhanh ≤ 20 phút',
    subtitle: 'Gọn bếp, ít bước cho tối bận rộn',
    prompt: 'Tối nay bận quá, gợi ý món tự nấu siêu nhanh dưới 20 phút',
  },
];

const COMPOSER_MODIFIERS = [
  { id: 'popular', label: '🔥 Hot nhất', phrase: 'món nhiều người chọn nhất' },
  { id: 'cook', label: '🍳 Tự nấu', phrase: 'tự nấu tại nhà' },
  { id: 'soup', label: '🍜 Món nước', phrase: 'món nước' },
  { id: 'no_spice', label: '🌿 Không cay', phrase: 'không cay' },
  { id: 'veg', label: '🥬 Món chay', phrase: 'món chay' },
  { id: 'fast', label: '⚡ ≤ 20p', phrase: 'nhanh 20 phút' },
] as const;

type ModifierId = (typeof COMPOSER_MODIFIERS)[number]['id'];

function getVnGreeting(): { eyebrow: string; title: string } {
  const vnHour = (new Date().getUTCHours() + 7) % 24;
  if (vnHour >= 5 && vnHour < 11) {
    return {
      eyebrow: 'CHÀO BUỔI SÁNG · MĂM AI SẴN SÀNG',
      title: 'Sáng nay ăn món gì nhẹ bụng hay làm tô phở nóng?',
    };
  }
  if (vnHour >= 11 && vnHour < 14) {
    return {
      eyebrow: 'BỮA TRƯA HÔM NAY · LÁ GUARD LỌC DỊ ỨNG',
      title: 'Trưa nay mấy người ăn và ngân sách khoảng bao nhiêu?',
    };
  }
  if (vnHour >= 14 && vnHour < 17) {
    return {
      eyebrow: 'GIỜ XẾ CHIỀU · ĂN VẶT & NẤU TỐI',
      title: 'Chiều nay ăn vặt nhẹ hay lên thực đơn cho bữa tối?',
    };
  }
  return {
    eyebrow: 'BỮA TỐI ẤM CÚNG · 3 PHƯƠNG ÁN THỰC TẾ',
    title: 'Tối nay đi ăn quán gần hay vào bếp tự nấu cùng Măm?',
  };
}

/** Safe inline **bold** renderer (no HTML injection). */
function renderInlineRich(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  if (parts.length === 1) return text;
  return parts.map((p, idx) =>
    p.startsWith('**') && p.endsWith('**') && p.length > 4 ? (
      <strong key={idx} className="font-semibold text-[var(--tov-text-primary)]">
        {p.slice(2, -2)}
      </strong>
    ) : (
      <React.Fragment key={idx}>{p}</React.Fragment>
    )
  );
}

/**
 * Cleanly formats Măm AI multiline responses:
 * - Preserves intentional \n line breaks (and normalizes escaped \\n)
 * - Auto-splits long single-line multi-sentence paragraphs so replies never clump into a wall of text
 * - Renders "Măm nhớ rồi: ..." -> herb memory pill
 * - Renders "1) ..." / "1. ..." -> numbered visual rows
 * - Renders "- ..." / "• ..." / "* ..." -> clean bullet rows
 * - Renders "(Măm tạm tính ...)" -> subtle assumption note
 */
function MamReplyBody({ text }: { text: string }) {
  const normalized = (text || '').replace(/\\n/g, '\n').trim();
  let lines = normalized
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // If LLM still returned one long multi-sentence paragraph with no line breaks, break cleanly at sentence boundaries
  if (lines.length === 1 && lines[0].length > 140) {
    const sentences = lines[0]
      .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ỹa-zà-ỹ0-9])/u)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length >= 2) {
      lines = sentences;
    }
  }

  if (lines.length <= 1) {
    return (
      <div className="text-[14.5px] leading-[23px] text-[var(--tov-text-primary)] whitespace-pre-line">
        {renderInlineRich(lines[0] || text)}
      </div>
    );
  }

  return (
    <div className="space-y-2 text-[14px] leading-[22px] text-[var(--tov-text-primary)]">
      {lines.map((line, i) => {
        if (line.startsWith('Măm nhớ rồi:')) {
          return (
            <div
              key={i}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold"
            >
              <span>🧠</span>
              <span>{line}</span>
            </div>
          );
        }
        if (line.startsWith('(Măm tạm tính') && line.endsWith(')')) {
          return (
            <div
              key={i}
              className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-muted)]"
            >
              💡 {line.slice(1, -1)}
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)[.)]\s+(.+)$/);
        if (numMatch) {
          return (
            <div key={i} className="flex items-start gap-2.5 pl-0.5">
              <span className="w-5 h-5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                {numMatch[1]}
              </span>
              <span className="text-[13.5px] leading-[21.5px] text-[var(--tov-text-primary)] flex-1">
                {renderInlineRich(numMatch[2])}
              </span>
            </div>
          );
        }
        const bulletMatch = line.match(/^[-•*]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--tov-brand-primary)] shrink-0 mt-2" />
              <span className="text-[13.5px] leading-[21.5px] text-[var(--tov-text-primary)] flex-1">
                {renderInlineRich(bulletMatch[1])}
              </span>
            </div>
          );
        }
        if (/kiểm tra thành phần|dặn quán.*dị ứng/i.test(line)) {
          return (
            <p key={i} className="text-[12.5px] leading-[19.5px] text-[var(--tov-text-muted)] pt-0.5">
              🛡 {renderInlineRich(line)}
            </p>
          );
        }
        return (
          <p key={i} className="text-[14px] leading-[22px] text-[var(--tov-text-primary)]">
            {renderInlineRich(line)}
          </p>
        );
      })}
    </div>
  );
}

export function MamAiPage({
  initialPrompt,
  onClearInitialPrompt,
  onNavigate,
}: {
  initialPrompt?: string;
  onClearInitialPrompt: () => void;
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}) {
  const { toast, confirm } = useAppUi();
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [activeModifiers, setActiveModifiers] = useState<ModifierId[]>([]);
  const [busy, setBusy] = useState(false);
  const [busyStage, setBusyStage] = useState(0);
  const [railTab, setRailTab] = useState<'history' | 'memory'>('history');
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [convs, setConvs] = useState<ConvSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingConvTitle, setEditingConvTitle] = useState('');
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [profileAllergies, setProfileAllergies] = useState<string[]>([]);
  const [profileTaste, setProfileTaste] = useState<{
    regions: string[];
    diet_mode?: string;
    budget_max?: number;
    cook_max_minutes?: number | null;
    household_count?: number;
  }>({ regions: [] });
  const [visionAddInput, setVisionAddInput] = useState<Record<string, string>>({});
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

  const greeting = useMemo(() => getVnGreeting(), []);

  useEffect(() => {
    if (!busy) {
      setBusyStage(0);
      return;
    }
    const t1 = window.setTimeout(() => setBusyStage(1), 600);
    const t2 = window.setTimeout(() => setBusyStage(2), 1600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [busy]);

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
      const [cRes, mRes, fRes, wRes, dRes, pRes] = await Promise.all([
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
        apiGet<{ items?: Dish[] }>('/dishes?limit=24').catch((): { items?: Dish[] } => ({ items: [] })),
        apiGet<{
          hard_allergies?: string[];
          regions?: string[];
          diet_mode?: string;
          budget_max?: number;
          cook_max_minutes?: number | null;
          household?: Array<{ eats_with?: boolean }>;
        }>('/me/profile').catch(
          (): {
            hard_allergies?: string[];
            regions?: string[];
            diet_mode?: string;
            budget_max?: number;
            cook_max_minutes?: number | null;
            household?: Array<{ eats_with?: boolean }>;
          } => ({})
        ),
      ]);
      setConvs(cRes.items || cRes.conversations || []);
      setConvsLocalOnly(Boolean(cRes.local));
      setMemories(mRes.facts || mRes.items || mRes.memories || []);
      setFridgeCount((fRes.items || []).length);
      setProfileAllergies(Array.isArray(pRes.hard_allergies) ? pRes.hard_allergies : []);
      const eatingHh = Array.isArray(pRes.household) ? pRes.household.filter((h) => h && h.eats_with !== false).length : 0;
      setProfileTaste({
        regions: Array.isArray(pRes.regions) ? pRes.regions : [],
        diet_mode: pRes.diet_mode,
        budget_max: pRes.budget_max,
        cook_max_minutes: pRes.cook_max_minutes ?? null,
        household_count: eatingHh > 0 ? eatingHh + 1 : 0,
      });
      const wMeals = Array.isArray(wRes.days)
        ? wRes.days.reduce(
            (sum, day) => sum + (Array.isArray(day.slots) ? day.slots.length : Array.isArray(day.meals) ? day.meals.length : 0),
            0
          )
        : (wRes.items || []).length;
      setWeeklyCount(wMeals);
      const cleanRef = (dRes.items || []).filter((d) => {
        const idStr = String(d.id || d.dish_id || '');
        const ext = d as Dish & { category?: string; recipe_meta?: { group_type?: string } };
        return ext.category !== 'drink' && !idStr.startsWith('MCP-B') && ext.recipe_meta?.group_type !== 'ingredient_base';
      });
      setRefDishes(cleanRef.slice(0, 4));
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
    setActiveModifiers([]);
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
        items?: Array<{ id?: string; role?: string; content?: string; text?: string; ai_label?: string; options?: FlatChatOption[]; suggestions?: Array<{ dish_id: string; name?: string; dish_name?: string; img_key?: string; prep_minutes?: number; ref_price?: number; price_vnd?: number; is_demo?: boolean; matched?: string[]; missing?: string[]; uses_expiring?: boolean }>; quick_replies?: QuickReplyItem[]; dish_ref?: VisionDishRef | null }>;
        messages?: Array<{ id?: string; role?: string; content?: string; text?: string; ai_label?: string; options?: FlatChatOption[]; suggestions?: Array<{ dish_id: string; name?: string; dish_name?: string; img_key?: string; prep_minutes?: number; ref_price?: number; price_vnd?: number; is_demo?: boolean; matched?: string[]; missing?: string[]; uses_expiring?: boolean }>; quick_replies?: QuickReplyItem[]; dish_ref?: VisionDishRef | null }>;
        has_more?: boolean;
        next_before?: string | null;
      }>(`/chat/conversations/${encodeURIComponent(id)}/messages${qs}`);
      const list = res.items || res.messages || [];
      const mapped: ChatMsg[] = list.map((m, idx) => ({
        id: m.id || `m-${before || 'top'}-${idx}`,
        role: m.role === 'user' ? 'user' : 'mam',
        text: m.content || m.text || '',
        aiLabel: m.ai_label,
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
    const ok = await confirm(
      key
        ? {
            title: 'Quên ghi nhớ khẩu vị?',
            message: 'Măm AI sẽ không còn sử dụng ghi nhớ này cho các lần gợi ý sau.',
            confirmLabel: 'Quên ghi nhớ',
          }
        : {
            title: 'Xóa toàn bộ trí nhớ Măm AI?',
            message: 'Tất cả ghi nhớ khẩu vị bạn từng chia sẻ với Măm sẽ bị xóa vĩnh viễn.',
            confirmLabel: 'Xóa toàn bộ',
          }
    );
    if (!ok) return;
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
    const ok = await confirm({
      title: 'Xóa cuộc trò chuyện này?',
      message: 'Toàn bộ nội dung tin nhắn trong cuộc trò chuyện này sẽ bị xóa và không thể khôi phục.',
      confirmLabel: 'Xóa hội thoại',
    });
    if (!ok) return;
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
      coverage_pct?: number;
      uses_expiring?: boolean;
      region?: string | null;
      popularity?: FlatChatOption['popularity'];
    }>
  ): FlatChatOption[] {
    return (suggestions || []).map((s) => ({
      dish_id: s.dish_id,
      dish_name: s.dish_name || s.name || 'Món Việt',
      img_key: s.img_key,
      region: s.region ?? null,
      prep_minutes: s.prep_minutes,
      price_vnd: s.price_vnd ?? s.ref_price,
      is_demo: s.is_demo,
      matched: s.matched,
      missing: s.missing,
      coverage_pct: s.coverage_pct,
      uses_expiring: s.uses_expiring,
      popularity: s.popularity ?? null,
    }));
  }

  const toggleModifier = (id: ModifierId) => {
    setActiveModifiers((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  async function send(rawText: string, extraPayload?: { intent?: string; applyModifiers?: boolean }) {
    const baseText = rawText.trim();
    const modPhrases = extraPayload?.applyModifiers
      ? activeModifiers
          .map((id) => String(COMPOSER_MODIFIERS.find((m) => m.id === id)?.phrase || ''))
          .filter((p) => Boolean(p) && !baseText.toLowerCase().includes(p.toLowerCase()))
      : [];
    const clean = [baseText, ...modPhrases].filter(Boolean).join(', ').trim();
    if (!clean || busy) return;
    setInput('');
    if (extraPayload?.applyModifiers && activeModifiers.length > 0) setActiveModifiers([]);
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
        ai_label?: string;
        understood_filters?: string[];
        llm?: { latency_ms?: number | null };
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
        ...(extraPayload?.intent ? { intent: extraPayload.intent } : {}),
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
          understoodFilters: Array.isArray(res.understood_filters) ? res.understood_filters : undefined,
          aiLabel: res.ai_label,
          latencyMs: res.llm?.latency_ms ?? null,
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

  async function confirmVisionIngredients(msgId: string, drafts: VisionIngredientDraft[], saveToFridge = false) {
    const picked = drafts.filter((d) => d.checked && d.name_vi.trim());
    if (!picked.length) {
      toast('Chọn ít nhất 1 nguyên liệu để Măm gợi ý món nhé.', 'espresso');
      return;
    }
    setBusy(true);
    try {
      if (saveToFridge) {
        let savedCnt = 0;
        for (const it of picked) {
          try {
            await apiPost('/fridge/inventory', {
              name: it.name_vi.trim(),
              quantity: it.qty_estimate && it.qty_estimate > 0 ? it.qty_estimate : 1,
              unit: it.unit || 'phần',
              expires_in_days: 3,
            });
            savedCnt++;
          } catch {
            // continue saving remaining items
          }
        }
        if (savedCnt > 0) toast(`Đã lưu ${savedCnt} nguyên liệu đã xác nhận vào Tủ lạnh!`, 'herb');
      }
      const res = await apiPost<{
        assistant_message?: string;
        reply?: string;
        ai_label?: string;
        options?: FlatChatOption[];
        suggestions?: Array<{
          dish_id: string;
          name?: string;
          dish_name?: string;
          img_key?: string;
          region?: string | null;
          prep_minutes?: number;
          ref_price?: number;
          is_demo?: boolean;
          matched?: string[];
          missing?: string[];
          coverage_pct?: number;
          uses_expiring?: boolean;
          popularity?: FlatChatOption['popularity'];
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
          aiLabel: res.ai_label,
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
        {
          id: 'u-img-' + Date.now(),
          role: 'user',
          text: `Nhận diện món ăn & nguyên liệu trong ảnh (${file.name})`,
          localPreviewUrl: dataUrl,
        },
      ]);
      const shouldStartNew = startNewConvRef.current;
      startNewConvRef.current = false;
      const res = await apiPost<{
        assistant_message?: string;
        reply?: string;
        ai_label?: string;
        options?: FlatChatOption[];
        quick_replies?: QuickReplyItem[];
        images_today?: { used: number; limit: number };
        dish_ref?: VisionDishRef | null;
        vision?: {
          type?: string;
          items?: Array<{ name_vi?: string; name?: string; qty_estimate?: number; unit?: string; allergy?: string[]; maybe_empty?: boolean }>;
          preview_suggestions?: Array<{
            dish_id: string;
            dish_name?: string;
            img_key?: string;
            region?: string | null;
            prep_minutes?: number;
            coverage_pct?: number;
            matched?: string[];
            missing?: string[];
            popularity?: FlatChatOption['popularity'];
          }>;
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
          aiLabel: res.ai_label,
          visionIngredients: visionItems.length ? visionItems : undefined,
          visionPreviewDishes: res.vision?.preview_suggestions?.length ? mapSuggestionsToOptions(res.vision.preview_suggestions) : undefined,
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
      send('Đổi món khác');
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

  const busyStatusLabel =
    busyStage === 0
      ? '🛡 Đang lọc dị ứng theo khai báo Lá Guard...'
      : busyStage === 1
        ? '🍜 Đang đối chiếu món chuẩn vị & quán đang mở...'
        : '✨ Đang chọn lọc 3 phương án sát nhu cầu nhất...';

  return (
    <div
      className="fixed inset-x-0 z-20 flex flex-col bg-[var(--tov-bg-canvas)] lg:static lg:z-auto lg:bg-transparent lg:max-w-[1440px] lg:mx-auto lg:px-10 xl:px-12 lg:py-[24px] lg:grid lg:grid-cols-[276px_minmax(0,1fr)] xl:grid-cols-[268px_minmax(0,1fr)_280px] lg:gap-7 lg:h-[calc(100dvh-72px)]"
      style={{
        top: 'var(--tov-mob-header-h)',
        bottom: 'var(--tov-mob-nav-h)',
      }}
    >
      {/* Desktop Left Context, History & Memory Rail */}
      <aside className="hidden lg:flex flex-col gap-3.5 border-r border-[var(--tov-border-hairline)] pr-6 min-h-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <MascotAvatar who="mam" size="w-11 h-11" />
            <div>
              <div className="font-editorial font-semibold text-[21px] leading-tight">Măm AI</div>
              <div className="text-[11px] font-semibold text-[var(--tov-herb)]">
                Lá Guard · Quán xác minh
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setVoiceOn((v) => !v)}
            title={voiceOn ? 'Tắt tự đọc câu trả lời' : 'Bật tự đọc câu trả lời bằng giọng nói'}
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
          className="w-full py-2.5 px-4 rounded-full bg-[var(--tov-espresso)] text-white text-[13px] font-semibold hover:opacity-92 transition-opacity cursor-pointer"
        >
          + Cuộc trò chuyện mới
        </button>

        {/* Rail Tabs: Lịch sử | Trí nhớ Măm (No duplicate starter cards — starters live front-and-center in main canvas) */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold">
          {(
            [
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
          {railTab === 'history' &&
            (convs.length === 0 ? (
              <div className="p-3.5 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-1.5 text-[12px] text-[var(--tov-text-muted)]">
                <div className="font-semibold text-[var(--tov-text-primary)]">Chưa có hội thoại nào</div>
                <p className="leading-relaxed">
                  Chọn 1 gợi ý ở khung giữa hoặc gõ câu hỏi bên dưới — Măm sẽ tự động lưu lịch sử tại đây để bạn mở lại bất cứ lúc nào.
                </p>
              </div>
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
                        className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[11.5px] text-[var(--tov-text-muted)] hover:bg-[var(--tov-bg-elevated)] hover:text-[var(--tov-text-primary)] cursor-pointer shrink-0"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        title="Xóa hội thoại"
                        aria-label="Xóa hội thoại"
                        onClick={() => deleteConversation(c.id)}
                        className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[11.5px] text-[var(--tov-text-muted)] hover:bg-[var(--tov-danger-soft)] hover:text-[var(--tov-danger)] cursor-pointer shrink-0"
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
                Măm chưa lưu ghi nhớ khẩu vị nào. Khi bạn chia sẻ gu ăn uống (vd “nhà ít ăn cay”, “thích đồ miền Trung”), Măm sẽ tự ghi nhớ và bạn có thể xóa bất kỳ lúc nào.
              </p>
            ) : (
              <>
                {memories.map((m, idx) => {
                  const mKey = m.key || m.id || String(idx);
                  const mText = m.label || m.fact || m.text || m.content || mKey;
                  return (
                    <div
                      key={mKey}
                      className="p-2.5 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-start justify-between gap-2 text-[12px]"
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

        <div className="p-3 rounded-[14px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 text-[11px] text-[var(--tov-herb)] leading-relaxed">
          🛡 Măm chỉ chọn món &amp; quán có thật trong dữ liệu đã xác minh. Ảnh phân tích tạm, không lưu lên máy chủ.
        </div>
      </aside>

      {/* Main Chat Column */}
      <div className="flex flex-col flex-1 h-full min-h-0 overflow-hidden">
        {/* Mobile Compact Sub-Header (Clean, single-row, zero duplicate mascot/Lá Guard on empty state) */}
        <div className="lg:hidden px-3.5 py-2 border-b border-[var(--tov-border-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--tov-bg-surface)]">
          <div className="flex items-center gap-2 min-w-0">
            {msgs.length > 0 && <MascotAvatar who="mam" size="w-7 h-7" />}
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-semibold truncate cursor-pointer"
            >
              <span>🛡</span>
              <span className="truncate">
                {profileAllergies.length > 0
                  ? `Lá Guard · Chặn ${profileAllergies.length} dị ứng`
                  : 'Lá Guard đang bật'}
              </span>
            </button>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen((v) => !v)}
              className={`px-2.5 h-8 rounded-full border text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                mobileHistoryOpen ? 'bg-[var(--tov-espresso)] text-white border-transparent' : 'bg-[var(--tov-bg-elevated)] border-[var(--tov-border-hairline)]'
              }`}
            >
              Lịch sử{convs.length > 0 ? ` (${convs.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setVoiceOn((v) => !v)}
              aria-label="Bật tắt tự đọc câu trả lời"
              title={voiceOn ? 'Tắt tự đọc' : 'Tự đọc câu trả lời'}
              className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer text-[13px] ${
                voiceOn ? 'bg-[var(--tov-brand-primary)] text-white border-transparent' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
              }`}
            >
              🔊
            </button>
            <button
              type="button"
              onClick={() => {
                startNewConversation();
                setMobileHistoryOpen(false);
              }}
              className="px-2.5 h-8 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              + Mới
            </button>
          </div>
        </div>

        {/* Mobile Collapsible History & Memory Panel */}
        {mobileHistoryOpen && (
          <div className="lg:hidden px-4 py-3 bg-[var(--tov-bg-subtle)] border-b border-[var(--tov-border-hairline)] space-y-2.5 max-h-[240px] overflow-y-auto shrink-0">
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
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3.5 lg:px-2 lg:py-3 space-y-4 lg:space-y-5">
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
            <div className="max-w-[680px] mx-auto pt-4 pb-2 sm:py-6 space-y-5 flex flex-col justify-center min-h-full lg:min-h-0">
              {/* Airy Centered Greeting on Mobile, Editorial Left-Aligned on Desktop */}
              <div className="flex flex-col items-center text-center sm:flex-row sm:items-center sm:text-left gap-2.5 sm:gap-3.5">
                <MascotAvatar who="mam" size="w-14 h-14 sm:w-14 sm:h-14" />
                <div className="space-y-0.5 max-w-[300px] sm:max-w-none">
                  <div className="text-[10px] sm:text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                    {greeting.eyebrow}
                  </div>
                  <h1 className="font-editorial font-semibold text-[21px] sm:text-[28px] lg:text-[34px] leading-[1.2] text-[var(--tov-text-primary)]">
                    {greeting.title}
                  </h1>
                </div>
              </div>

              {/* Active Safety & Context Strip — hidden on xl+ where right sidebar already shows Lá Guard & Tủ lạnh */}
              <div className="hidden sm:flex flex-wrap items-center gap-1.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="xl:hidden inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-semibold hover:opacity-90 cursor-pointer"
                >
                  <span>🛡 Lá Guard:</span>
                  <span>
                    {profileAllergies.length > 0
                      ? `Chặn ${profileAllergies.map((a) => ALLERGY_LABEL[a] || a).join(', ')}`
                      : 'Chưa đặt dị ứng · Chỉnh'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('fridge')}
                  className="xl:hidden inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] font-medium hover:border-[var(--tov-brand-primary)] cursor-pointer"
                >
                  <span>🧊 Tủ lạnh: {fridgeCount} món</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-secondary)] font-medium cursor-pointer transition-colors"
                >
                  <span>📷 Quét ảnh món hoặc tủ lạnh (không lưu server)</span>
                </button>
              </div>

              {/* Compact 2x2 Card Grid on Mobile (4 hero cards fit 1 screen cleanly without scrolling!), 2x3 on sm+ */}
              <div className="grid grid-cols-2 gap-2.5">
                {STARTER_CARDS.map((card, cIdx) => (
                  <button
                    key={card.title}
                    type="button"
                    onClick={() =>
                      card.action === 'pick_photo'
                        ? fileRef.current?.click()
                        : send(card.prompt, card.intent ? { intent: card.intent } : undefined)
                    }
                    className={`group p-3 sm:p-3.5 rounded-[16px] sm:rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] hover:shadow-xs text-left transition-all cursor-pointer flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-3 ${
                      cIdx >= 4 ? 'hidden sm:flex' : 'flex'
                    }`}
                  >
                    <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-[11px] bg-[var(--tov-bg-subtle)] group-hover:bg-[var(--tov-brand-soft)] flex items-center justify-center text-[18px] shrink-0 transition-colors">
                      {card.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] sm:text-[13.5px] font-semibold text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] transition-colors leading-snug line-clamp-1">
                        {card.title}
                      </div>
                      <div className="text-[11px] sm:text-[12px] text-[var(--tov-text-muted)] mt-0.5 line-clamp-2 sm:line-clamp-1 leading-snug">
                        {card.subtitle}
                      </div>
                    </div>
                    <span className="hidden sm:inline text-[var(--tov-text-muted)] group-hover:text-[var(--tov-brand-primary)] text-[13px] self-center shrink-0">
                      →
                    </span>
                  </button>
                ))}
              </div>

              {/* Mobile subtle 1-line trust note + quick extra chips */}
              <div className="sm:hidden flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                {STARTER_CARDS.slice(4).map((card) => (
                  <button
                    key={card.title}
                    type="button"
                    onClick={() =>
                      card.action === 'pick_photo'
                        ? fileRef.current?.click()
                        : send(card.prompt, card.intent ? { intent: card.intent } : undefined)
                    }
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11.5px] font-medium text-[var(--tov-text-secondary)] cursor-pointer"
                  >
                    {card.icon} {card.title}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            msgs.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'} gap-2.5`}>
                {m.role === 'user' ? (
                  <div className="max-w-[85%] lg:max-w-[540px] space-y-1.5 flex flex-col items-end">
                    {m.localPreviewUrl && (
                      <div className="relative rounded-[16px] overflow-hidden border border-[var(--tov-border-hairline)] max-w-[200px]">
                        <img src={m.localPreviewUrl} alt="Ảnh tạm phân tích" className="w-full max-h-[150px] object-cover" />
                        <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-black/70 text-white text-[9.5px] font-semibold">
                          Ảnh tạm · Không lưu server
                        </span>
                      </div>
                    )}
                    <div className="px-[16px] py-[11px] rounded-[20px] rounded-br-[6px] bg-[#0F0F12] dark:bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[14px] leading-[21px]">
                      {m.text}
                    </div>
                  </div>
                ) : (
                  <div className="w-full max-w-[760px] space-y-3">
                    <div className="flex items-start gap-2.5 sm:gap-3">
                      <MascotAvatar who="mam" size="w-8 h-8" className="mt-0.5 shrink-0" />
                      <div className="space-y-2 flex-1 min-w-0">
                        {/* Transparent "Măm đã hiểu" Filter Strip */}
                        {m.understoodFilters && m.understoodFilters.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {m.understoodFilters.map((f, fIdx) => (
                              <span
                                key={f + fIdx}
                                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                                  f.includes('Lá Guard')
                                    ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                                    : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'
                                }`}
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="p-3.5 rounded-[18px] rounded-tl-[6px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                          <MamReplyBody text={m.text} />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {m.aiLabel && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] font-semibold">
                              {m.aiLabel === 'chế độ offline' ? '⚡ Cục bộ · Dữ liệu thật' : `✨ ${m.aiLabel}`}
                              {m.latencyMs ? ` · ${m.latencyMs}ms` : ''}
                            </span>
                          )}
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
                            👍 Hữu ích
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
                            ↻ Đổi gợi ý
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Vision Confirmation Card (Rule #6 — Ingredients & Dish Ref) */}
                    {m.visionIngredients && m.visionIngredients.length > 0 && (
                      <div className="pl-0 sm:pl-11">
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
                          {!m.visionConfirmed && (
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <input
                                type="text"
                                value={visionAddInput[m.id] || ''}
                                onChange={(e) => setVisionAddInput((prev) => ({ ...prev, [m.id]: e.target.value }))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const val = (visionAddInput[m.id] || '').trim();
                                    if (!val) return;
                                    setMsgs((prev) =>
                                      prev.map((x) =>
                                        x.id === m.id && x.visionIngredients
                                          ? {
                                              ...x,
                                              visionIngredients: [
                                                ...x.visionIngredients,
                                                { name_vi: val, checked: true, allergy: [] },
                                              ],
                                            }
                                          : x
                                      )
                                    );
                                    setVisionAddInput((prev) => ({ ...prev, [m.id]: '' }));
                                  }
                                }}
                                placeholder="+ Thêm nguyên liệu còn thiếu (vd: Hành lá, Trứng gà)..."
                                className="flex-1 min-w-0 px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] outline-none focus:border-[var(--tov-herb)]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const val = (visionAddInput[m.id] || '').trim();
                                  if (!val) return;
                                  setMsgs((prev) =>
                                    prev.map((x) =>
                                      x.id === m.id && x.visionIngredients
                                        ? {
                                            ...x,
                                            visionIngredients: [
                                              ...x.visionIngredients,
                                              { name_vi: val, checked: true, allergy: [] },
                                            ],
                                          }
                                        : x
                                    )
                                  );
                                  setVisionAddInput((prev) => ({ ...prev, [m.id]: '' }));
                                }}
                                className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-herb)]/40 text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer shrink-0"
                              >
                                + Thêm
                              </button>
                            </div>
                          )}
                          {m.visionPreviewDishes && m.visionPreviewDishes.length > 0 && !m.visionConfirmed && (
                            <div className="p-2.5 rounded-[12px] bg-[var(--tov-bg-surface)]/80 border border-[var(--tov-border-hairline)] space-y-1">
                              <div className="text-[11px] font-semibold text-[var(--tov-text-secondary)]">
                                💡 Xem nhanh món có thể nấu (bấm Xác nhận để mở chi tiết):
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {m.visionPreviewDishes.map((pd) => (
                                  <span
                                    key={pd.dish_id}
                                    className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold text-[var(--tov-text-primary)]"
                                  >
                                    🍜 {pd.dish_name}
                                    {pd.coverage_pct ? ` · ${pd.coverage_pct}%` : ''}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          {!m.visionConfirmed ? (
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => confirmVisionIngredients(m.id, m.visionIngredients!, false)}
                                className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                ✓ Xác nhận &amp; Gợi ý món
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => confirmVisionIngredients(m.id, m.visionIngredients!, true)}
                                className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-herb)]/40 text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                🧊 Lưu vào Tủ lạnh &amp; Gợi ý
                              </button>
                            </div>
                          ) : (
                            <div className="text-[12px] font-semibold text-[var(--tov-herb)]">
                              ✓ Đã xác nhận nguyên liệu với Măm AI
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {m.visionDishRef && (
                      <div className="pl-0 sm:pl-11">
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
                              ✓ Xác nhận &amp; lưu “{m.visionDishRef.dish_name}” vào lịch sử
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

                    {/* Verified DB Option Cards (Zero 0đ, rich region/prep/place badges) */}
                    {m.options && m.options.length > 0 && (
                      <div className="pl-0 sm:pl-11 flex overflow-x-auto snap-x snap-mandatory gap-3 -mx-3.5 px-3.5 pb-1 no-scrollbar sm:grid sm:grid-cols-3 sm:mx-0 sm:px-0 sm:overflow-visible">
                        {m.options.slice(0, 3).map((opt) => {
                          const placeName = opt.place?.place_name || opt.place_name || null;
                          const distM = opt.place?.distance_m ?? opt.distance_m ?? null;
                          const rawUnitPrice = opt.price_per_person_vnd || opt.price_vnd || 0;
                          const rawGroupPrice = opt.estimated_group_cost_vnd || 0;
                          const hasRealPrice = Number(rawUnitPrice) > 0 || Number(rawGroupPrice) > 0;
                          const displayPrice = hasRealPrice
                            ? formatVnd(rawGroupPrice > 0 ? rawGroupPrice : rawUnitPrice)
                            : opt.prep_minutes
                              ? `Tự nấu · ${opt.prep_minutes} phút`
                              : 'Công thức chuẩn vị';
                          const isSavedOpt = Boolean(quickSavedIds[opt.dish_id]);
                          const isEatenOpt = Boolean(quickEatenIds[opt.dish_id]);
                          const regLabel = opt.region ? REGION_LABEL[opt.region] : null;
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
                              className="w-[248px] shrink-0 snap-start sm:w-auto p-3 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] hover:shadow-xs text-left transition-all flex flex-col justify-between gap-2.5 cursor-pointer group"
                            >
                              <div className="space-y-2">
                                <div className="relative aspect-[16/10] rounded-[12px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                                  <img
                                    src={dishImageUrl(opt.img_key, opt.dish_id, opt.dish_name)}
                                    alt={opt.dish_name}
                                    onError={(e) => handleFoodImgError(e, opt.dish_id, opt.dish_name)}
                                    className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform"
                                  />
                                  <div className="absolute top-2 left-2 flex items-center gap-1 flex-wrap">
                                    {opt.is_sponsored && (
                                      <span className="px-2 py-0.5 rounded-full bg-[#0F0F12]/80 text-white text-[9.5px] font-semibold">
                                        Tài trợ
                                      </span>
                                    )}
                                    {opt.verified_badge && (
                                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb)]/92 text-white text-[9.5px] font-bold">
                                        ✓ Đã kiểm duyệt
                                      </span>
                                    )}
                                    {opt.popularity && opt.popularity.picks_count > 0 && (
                                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-primary)]/90 text-white text-[9.5px] font-semibold">
                                        🔥 {opt.popularity.is_popular ? 'Hot' : `${opt.popularity.picks_count} chọn`}
                                        {opt.popularity.avg_rating ? ` · ${opt.popularity.avg_rating}★` : ''}
                                      </span>
                                    )}
                                    {regLabel && (
                                      <span className="px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-xs text-white text-[9.5px] font-semibold">
                                        {regLabel}
                                      </span>
                                    )}
                                  </div>
                                  {opt.is_demo && (
                                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/65 text-white text-[9.5px] font-semibold">
                                      Dữ liệu demo
                                    </span>
                                  )}
                                </div>
                                <div className="space-y-1">
                                  <div className="font-semibold text-[13.5px] text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] transition-colors line-clamp-1">
                                    {opt.dish_name}
                                  </div>
                                  <div
                                    className={`text-[12.5px] font-semibold tabular-nums ${
                                      hasRealPrice ? 'text-[var(--tov-brand-primary)]' : 'text-[var(--tov-herb)]'
                                    }`}
                                  >
                                    {displayPrice}
                                  </div>
                                  <div className="text-[11px] text-[var(--tov-text-muted)] line-clamp-2">
                                    {placeName
                                      ? `📍 ${placeName}${distM ? ` · ${formatDistance(distM)}` : ''}`
                                      : opt.matched?.length
                                        ? `✓ Khớp ${opt.matched.length} nguyên liệu${opt.coverage_pct ? ` (${opt.coverage_pct}%)` : ''}${opt.uses_expiring ? ' · Cứu hạn dùng' : ''}${opt.missing?.length ? ` · Thiếu: ${opt.missing.slice(0, 2).join(', ')}` : ''}`
                                        : opt.is_soup
                                          ? '🍜 Món nước · Xem công thức'
                                          : '📖 Xem công thức chi tiết'}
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

                    {/* Context-Aware Quick Follow-Up Chips */}
                    {m.quickReplies && m.quickReplies.length > 0 && (
                      <div className="pl-0 sm:pl-11 flex flex-wrap gap-1.5 pt-0.5">
                        {m.quickReplies.slice(0, 4).map((qr, qIdx) => {
                          const label = typeof qr === 'string' ? qr : qr.label;
                          if (!label) return null;
                          return (
                            <button
                              key={label + qIdx}
                              type="button"
                              onClick={() => handleQuickReply(qr)}
                              className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[11.5px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] cursor-pointer transition-colors"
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

          {/* Animated Multi-Stage Thinking Indicator */}
          {busy && (
            <div className="flex items-start gap-3">
              <MascotAvatar who="mam" size="w-8 h-8" className="shrink-0" />
              <div className="px-4 py-3 rounded-[18px] rounded-tl-[6px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-center gap-2.5 text-[13px] text-[var(--tov-text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--tov-brand-primary)] animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--tov-brand-primary)] animate-bounce [animation-delay:120ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--tov-brand-primary)] animate-bounce [animation-delay:240ms]" />
                </span>
                <span>{busyStatusLabel}</span>
              </div>
            </div>
          )}

          {visionNotice && <div className="text-[12.5px] text-[var(--tov-herb)] font-medium">{visionNotice}</div>}
          {convsLocalOnly && msgs.length > 0 && (
            <div className="text-[11px] text-[var(--tov-text-muted)]">
              Chế độ khách: đăng nhập tài khoản để đồng bộ lâu dài lịch sử trò chuyện &amp; trí nhớ Măm.
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Floating Pill Composer with Quick Modifier Toggles, Fridge Shortcut, Voice & Vision */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fallbackQuery =
              !input.trim() && activeModifiers.length > 0
                ? 'Gợi ý 3 món phù hợp'
                : input;
            send(fallbackQuery, { applyModifiers: true });
          }}
          className="px-3 pt-2 pb-2.5 lg:px-2 lg:pt-2.5 lg:pb-2 shrink-0 bg-[var(--tov-bg-surface)] lg:bg-transparent border-t border-[var(--tov-border-hairline)] lg:border-t-0 shadow-[0_-4px_16px_rgba(15,15,18,0.04)] dark:shadow-none"
        >
          <input ref={fileRef} type="file" accept="image/*" onChange={handleImagePick} className="hidden" />
          <div className="relative mb-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-6">
              <button
                type="button"
                disabled={busy}
                onClick={() => send('Dùng đồ đang có trong tủ lạnh của tôi gợi ý 3 món nấu nhanh', { intent: 'use_fridge' })}
                className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-semibold hover:opacity-90 cursor-pointer transition-opacity"
              >
                🧊 Tủ lạnh ({fridgeCount})
              </button>
              {COMPOSER_MODIFIERS.map((mod) => {
                const on = activeModifiers.includes(mod.id);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => toggleModifier(mod.id)}
                    className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                      on
                        ? 'bg-[var(--tov-brand-primary)] text-white border-transparent'
                        : 'bg-[var(--tov-bg-surface)] lg:bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
                    }`}
                  >
                    {on ? '✓ ' : ''}
                    {mod.label}
                  </button>
                );
              })}
            </div>
            <div className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[var(--tov-bg-surface)] lg:from-[var(--tov-bg-canvas)] to-transparent" />
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 p-1.5 pl-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] focus-within:border-[var(--tov-brand-primary)] shadow-sm">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label="Chụp hoặc tải ảnh món ăn để Măm nhận diện"
              title="Nhận diện ảnh món ăn (không lưu ảnh)"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <VnIcon name="scan" className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                activeModifiers.length > 0
                  ? `Đã bật ${activeModifiers.length} lọc · Bấm Gửi hoặc gõ thêm...`
                  : 'Trò chuyện hoặc hỏi Măm món ngon, nguyên liệu...'
              }
              className="flex-1 bg-transparent text-[13.5px] sm:text-[14px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] outline-none min-w-0"
            />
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
              aria-label="Nói tiếng Việt để nhập câu hỏi"
              title="Nói tiếng Việt"
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                visionNotice?.includes('Đang nghe')
                  ? 'bg-[var(--tov-brand-primary)] text-white animate-pulse'
                  : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)]'
              }`}
            >
              <VnIcon name="mic" className="w-4 h-4" />
            </button>
            <button
              type="submit"
              disabled={(!input.trim() && activeModifiers.length === 0) || busy}
              aria-label="Gửi tin nhắn"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <VnIcon name="send" className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>

      {/* Desktop Right Smart Kitchen & Lá Guard Context Rail */}
      <aside className="hidden xl:flex flex-col gap-4 pl-6 border-l border-[var(--tov-border-hairline)] min-h-0 overflow-y-auto no-scrollbar">
        {/* Live Lá Guard Status Card */}
        <div className="p-4 rounded-[20px] bg-[var(--tov-herb-soft)]/70 border border-[var(--tov-herb)]/20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--tov-herb)]">
              🛡 Lá Guard đang bật
            </span>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="text-[11px] font-semibold text-[var(--tov-herb)] hover:underline cursor-pointer"
            >
              Chỉnh →
            </button>
          </div>
          {profileAllergies.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {profileAllergies.map((a) => (
                <span
                  key={a}
                  className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-danger)] text-[11px] font-semibold border border-[var(--tov-danger)]/20"
                >
                  ✕ {ALLERGY_LABEL[a] || a}
                </span>
              ))}
            </div>
          ) : (
            <div className="text-[12px] text-[var(--tov-text-secondary)]">
              Lọc dị ứng theo khai báo · Chưa khai báo dị nguyên nào. Luôn kiểm tra lại thành phần với quán nếu dị ứng nặng.
            </div>
          )}
          {Boolean(
            profileTaste.regions.length > 0 ||
            (profileTaste.diet_mode && profileTaste.diet_mode !== 'balanced') ||
            (profileTaste.budget_max && profileTaste.budget_max < 1000000) ||
            (profileTaste.household_count && profileTaste.household_count > 1)
          ) && (
            <div className="pt-2 mt-1 border-t border-[var(--tov-herb)]/15 flex flex-wrap gap-1">
              {profileTaste.regions.map((r) => (
                <span
                  key={r}
                  className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] text-[10.5px] font-semibold"
                >
                  🗺 {REGION_LABEL[r] || r}
                </span>
              ))}
              {Boolean(profileTaste.diet_mode && profileTaste.diet_mode !== 'balanced') && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
                  🥬 {profileTaste.diet_mode}
                </span>
              )}
              {Boolean(profileTaste.budget_max && profileTaste.budget_max < 1000000) && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-brand-primary)] text-[10.5px] font-semibold">
                  💰 ≤ {Math.round((profileTaste.budget_max || 0) / 1000)}k
                </span>
              )}
              {Boolean(profileTaste.household_count && profileTaste.household_count > 1) && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] text-[10.5px] font-semibold">
                  👥 {profileTaste.household_count} người ăn chung
                </span>
              )}
            </div>
          )}
        </div>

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
            Món nổi bật 3 miền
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
