import React, { useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiGet, apiPost, REGION_LABEL } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { MascotAvatar } from '../lib/icons';
import { RouteId } from '../components/Shell';
import { useBodyScrollLock } from '../components/MobileSheet';

interface CulturePageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}

interface StoryItem {
  id: string;
  title: string;
  region?: string;
  summary?: string;
  dish_id?: string;
  img_key?: string;
  read_min?: number;
  read_minutes?: number;
  is_demo?: boolean;
  variants?: Array<{ region: string; title?: string; description?: string; note?: string }>;
}

interface TrailStop {
  id?: string;
  time?: string;
  name?: string;
  place_name?: string;
  dish_name?: string;
  dish_id?: string;
  address?: string;
  img_key?: string;
  stamped?: boolean;
  allergy_conflict?: boolean;
  allergy_conflict_tags?: string[];
  safe_alternative?: { dish_id?: string; name?: string } | null;
}

interface TrailItem {
  id: string;
  title: string;
  city?: string;
  is_demo?: boolean;
  stops?: TrailStop[];
}

export function CulturePage({ onNavigate }: CulturePageProps) {
  const [tab, setTab] = useState<'heritage' | 'trail' | 'translator'>('heritage');
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [storyRegion, setStoryRegion] = useState<string>('');
  const [trails, setTrails] = useState<TrailItem[]>([]);
  const [activeTrailIdx, setActiveTrailIdx] = useState(0);
  const [lang, setLang] = useState<'en' | 'ko' | 'ja' | 'zh'>('en');
  const [menuInput, setMenuInput] = useState('Bún Bò Huế Đặc Biệt - 55k\nPhở Bò Tái Nạm - 45k\nGỏi Cuốn Tôm Thịt - 30k');
  const [orderDish, setOrderDish] = useState('Phở Bò Tái Nạm');
  const [orderSpice, setOrderSpice] = useState<'không cay' | 'ít cay' | 'cay vừa'>('ít cay');
  const [orderAllergens, setOrderAllergens] = useState<string[]>([]);
  const [phrases, setPhrases] = useState<Array<{ vi?: string; translation?: string; translated?: string; phonetic?: string; category?: string }>>([]);
  const [translated, setTranslated] = useState<
    Array<{
      vi: string;
      translated: string;
      orderingPhraseVi?: string;
      note?: string;
      priceHint?: string;
      warning?: string;
      userConflict?: boolean;
      statusLabel?: string;
    }>
  >([]);
  const [translateMeta, setTranslateMeta] = useState<{ fxIsDemo?: boolean; error?: string | null }>({});
  const [translating, setTranslating] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [checkinMsg, setCheckinMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [stamps, setStamps] = useState(0);
  const [totalStops, setTotalStops] = useState(0);
  const [stampedStopIds, setStampedStopIds] = useState<Set<string>>(new Set());
  const [activeStory, setActiveStory] = useState<{
    title: string;
    body?: string[];
    region?: string;
    dish_id?: string;
    variants?: Array<{ region: string; name?: string; title?: string; description?: string; note?: string }>;
  } | null>(null);
  const [storiesLoading, setStoriesLoading] = useState(true);
  const [trailsLoading, setTrailsLoading] = useState(true);

  useBodyScrollLock(Boolean(activeStory));

  const speakVietnamese = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'vi-VN';
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  };

  const orderSentence = `Cho tôi một phần ${orderDish}, ${orderSpice}${
    orderAllergens.includes('Hành lá / Rau mùi') ? ', không hành ngò' : ''
  }.${
    orderAllergens.filter((a) => a !== 'Hành lá / Rau mùi').length
      ? ` Tôi bị dị ứng ${orderAllergens.filter((a) => a !== 'Hành lá / Rau mùi').join(' và ')}, vui lòng không cho vào món.`
      : ''
  }`;

  const activeTrail = trails[activeTrailIdx] || trails[0] || null;

  const refreshPassport = async (trailId?: string) => {
    try {
      const tid = trailId || activeTrail?.id;
      const qs = tid ? `?trail_id=${encodeURIComponent(tid)}` : '';
      const p = await apiGet<{
        stamped_count?: number;
        total_stops?: number;
        stops?: Array<{ id?: string; stop_id?: string; place_id?: string; stamped?: boolean }>;
        stamps?: Array<{ stop_id?: string; place_id?: string }>;
      }>(`/tourism/passport${qs}`);
      if (typeof p.stamped_count === 'number') setStamps(p.stamped_count);
      else if (Array.isArray(p.stops)) setStamps(p.stops.filter((s) => s.stamped).length);
      else if (Array.isArray(p.stamps)) setStamps(p.stamps.length);
      if (typeof p.total_stops === 'number') setTotalStops(p.total_stops);
      else if (Array.isArray(p.stops)) setTotalStops(p.stops.length);
      const ids = new Set<string>();
      if (Array.isArray(p.stops)) {
        p.stops.filter((s) => s.stamped).forEach((s) => {
          if (s.stop_id) ids.add(s.stop_id);
          if (s.id) ids.add(s.id);
          if (s.place_id) ids.add(s.place_id);
        });
      }
      if (Array.isArray(p.stamps)) {
        p.stamps.forEach((s) => {
          if (s.stop_id) ids.add(s.stop_id);
          if (s.place_id) ids.add(s.place_id);
        });
      }
      setStampedStopIds(ids);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (activeTrail?.id) refreshPassport(activeTrail.id);
  }, [activeTrail?.id]);

  const handlePassportCheckin = async (stop?: TrailStop) => {
    const token = qrInput.trim();
    if (!token) {
      setCheckinMsg({ ok: false, text: 'Vui lòng nhập hoặc quét mã QR đặt tại quầy quán xác minh để đóng dấu.' });
      return;
    }
    try {
      let coords: { lat: number; lng: number } | null = null;
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        coords = await new Promise<{ lat: number; lng: number } | null>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            () => resolve(null),
            { timeout: 3500 }
          );
        });
      }
      const res = await apiPost<{
        stamped_count?: number;
        total_stamps?: number;
        place_name?: string;
        already_stamped?: boolean;
      }>('/tourism/passport/checkin', {
        qr_token: token,
        trail_id: activeTrail?.id,
        stop_id: stop?.id,
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      });
      if (typeof res.stamped_count === 'number') setStamps(res.stamped_count);
      else if (typeof res.total_stamps === 'number') setStamps(res.total_stamps);
      setQrInput('');
      setCheckinMsg({
        ok: true,
        text: res.already_stamped
          ? `Bạn đã đóng dấu tại ${res.place_name || 'trạm này'} trước đó rồi!`
          : `Đã đóng dấu đặc sản ${res.place_name || 'địa phương'} vào Hộ chiếu Ẩm thực!`,
      });
      await refreshPassport(activeTrail?.id);
    } catch (err) {
      setCheckinMsg({
        ok: false,
        text: (err as Error).message || 'Mã QR không hợp lệ hoặc bạn chưa ở gần quán — vui lòng kiểm tra lại.',
      });
    }
  };

  const openStoryDetail = async (st: StoryItem) => {
    try {
      const full = await apiGet<{
        title?: string;
        body?: string[];
        region?: string;
        summary?: string;
        dish_id?: string;
        variants?: Array<{ region: string; title?: string; description?: string; note?: string }>;
      }>(`/stories/${encodeURIComponent(st.id)}`);
      setActiveStory({
        title: full.title || st.title,
        body: Array.isArray(full.body) && full.body.length ? full.body : [full.summary || st.summary || ''],
        region: full.region || st.region,
        dish_id: full.dish_id || st.dish_id,
        variants: full.variants || st.variants,
      });
    } catch {
      setActiveStory({ title: st.title, body: [st.summary || ''], region: st.region, dish_id: st.dish_id, variants: st.variants });
    }
  };

  const speakOrderCard = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(orderSentence);
    u.lang = 'vi-VN';
    window.speechSynthesis.speak(u);
  };

  useEffect(() => {
    setStoriesLoading(true);
    setTrailsLoading(true);
    apiGet<{ items?: StoryItem[]; stories?: StoryItem[] }>('/stories')
      .then((r) => setStories(r.items || r.stories || []))
      .catch(() => {})
      .finally(() => setStoriesLoading(false));
    apiGet<{ items?: TrailItem[]; trails?: TrailItem[] }>('/tourism/trails')
      .then((r) => setTrails(r.items || r.trails || []))
      .catch(() => {})
      .finally(() => setTrailsLoading(false));
    apiGet<{ hard_allergies?: string[] }>('/me/profile')
      .then((p) => {
        const map: Record<string, string> = {
          shrimp: 'Tôm / Hải sản',
          shellfish: 'Tôm / Hải sản',
          peanut: 'Đậu phộng',
          fish: 'Cá / Nước mắm',
          egg: 'Trứng',
          dairy: 'Sữa',
          milk: 'Sữa',
          gluten: 'Gluten / Lúa mì',
          soy: 'Đậu nành',
          shrimp_paste: 'Mắm tôm',
        };
        const mapped = Array.from(new Set((p.hard_allergies || []).map((t) => map[t]).filter(Boolean)));
        if (mapped.length) setOrderAllergens(mapped);
      })
      .catch(() => {});
    refreshPassport();
  }, []);

  useEffect(() => {
    apiGet<{ phrases?: Array<{ vi?: string; translation?: string; translated?: string; phonetic?: string; category?: string }>; items?: Array<{ vi?: string; translation?: string; translated?: string; phonetic?: string; category?: string }> }>(
      `/translate/phrases?lang=${lang}`
    )
      .then((r) => setPhrases(r.phrases || r.items || []))
      .catch(() => setPhrases([]));
  }, [lang]);

  const handleTranslate = async () => {
    setTranslating(true);
    setTranslateMeta({});
    try {
      const res = await apiPost<{
        fx_is_demo?: boolean;
        items?: Array<{
          line?: string;
          original?: string;
          original_vietnamese_name?: string;
          catalogue_name?: string;
          ordering_phrase_vi?: string;
          translated?: string;
          translated_title?: string;
          cultural_note?: string;
          status_label?: string;
          price_hint?: { amount?: string; currency?: string };
          user_allergy_conflict?: boolean;
          user_allergy_warning_vi?: string;
          possible_allergen_warning?: string;
          allergen_note?: string;
          allergen_warning?: string;
          allergen_warning_vi?: string;
        }>;
      }>('/translate/menu', { text: menuInput, target_lang: lang });
      setTranslateMeta({ fxIsDemo: Boolean(res.fx_is_demo), error: null });
      setTranslated(
        (res.items || []).map((x) => ({
          vi: x.line || x.catalogue_name || x.original_vietnamese_name || x.original || '',
          translated: x.translated_title || x.translated || x.catalogue_name || '',
          orderingPhraseVi: x.ordering_phrase_vi || (x.catalogue_name ? `Cho tôi một phần ${x.catalogue_name}` : undefined),
          note: x.cultural_note,
          statusLabel: x.status_label,
          priceHint: x.price_hint?.amount ? `${x.price_hint.amount}${x.price_hint.currency ? ` ${x.price_hint.currency}` : ''}` : undefined,
          userConflict: Boolean(x.user_allergy_conflict),
          warning:
            x.user_allergy_warning_vi ||
            x.possible_allergen_warning ||
            x.allergen_warning ||
            x.allergen_warning_vi ||
            x.allergen_note ||
            undefined,
        }))
      );
    } catch (err) {
      setTranslateMeta({ error: (err as Error).message || 'Không dịch được thực đơn lúc này — vui lòng thử lại.' });
    } finally {
      setTranslating(false);
    }
  };

  const normalizeStoryRegion = (raw?: string) => {
    const n = (raw || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    if (/(bac|ha noi|north)/.test(n)) return 'bac';
    if (/(trung|hue|da nang|quang|central)/.test(n)) return 'trung';
    if (/(nam|sai gon|bien hoa|tay|south)/.test(n)) return 'nam';
    return n;
  };

  const filteredStories = storyRegion
    ? stories.filter((s) => normalizeStoryRegion(s.region) === storyRegion)
    : stories;

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-10 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 lg:gap-4 pb-3.5 lg:pb-6 border-b border-[var(--tov-border-hairline)]">
        <div className="hidden lg:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            DI SẢN · FOOD TRAIL · DỊCH THỰC ĐƠN AI
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] text-[var(--tov-text-primary)] mt-1">
            Văn hóa & Du lịch Ẩm thực Việt
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Câu chuyện di sản 3 miền, lộ trình Food Trail địa phương, Hộ chiếu QR và Dịch thực đơn cho bạn bè quốc tế.
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1.5 sm:gap-2 w-full sm:w-auto">
          {(
            [
              ['heritage', '🏮 Di sản', '🏮 Di sản 3 miền'],
              ['trail', '🗺 Food Trail', '🗺 Food Trail & QR'],
              ['translator', '🌐 Dịch menu', '🌐 Dịch Thực Đơn'],
            ] as const
          ).map(([id, mobLbl, deskLbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-2 sm:px-4 py-2 sm:py-2.5 rounded-full text-[12px] sm:text-[13px] border cursor-pointer transition-colors text-center truncate ${
                tab === id
                  ? 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-transparent font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
              }`}
            >
              <span className="sm:hidden">{mobLbl}</span>
              <span className="hidden sm:inline">{deskLbl}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: HERITAGE & 3-REGION COMPARATOR (M14-S01..S02) */}
      {tab === 'heritage' && (
        <div className="mt-6 space-y-8">
          <div className="flex flex-wrap items-center gap-2">
            {[
              ['', 'Tất cả miền'],
              ['bac', 'Miền Bắc'],
              ['trung', 'Miền Trung'],
              ['nam', 'Miền Nam'],
            ].map(([code, lbl]) => (
              <button
                key={code || 'all'}
                type="button"
                onClick={() => setStoryRegion(code)}
                className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border cursor-pointer ${
                  storyRegion === code
                    ? 'bg-[var(--tov-espresso)] text-white border-transparent'
                    : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {storiesLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[260px] rounded-[20px] bg-[var(--tov-bg-elevated)] animate-pulse" />
              ))}
            </div>
          ) : filteredStories.length === 0 ? (
            <div className="p-8 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center text-[13.5px] text-[var(--tov-text-muted)]">
              Chưa có câu chuyện di sản trong khu vực này.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {filteredStories.map((s) => (
                <article key={s.id} className="group">
                  <button
                    type="button"
                    onClick={() => openStoryDetail(s)}
                    className="block w-full text-left cursor-pointer"
                  >
                    <div className="aspect-[16/10] rounded-[20px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                      <img
                        src={getDishImage(s.img_key, s.dish_id || s.id, s.title)}
                        alt={s.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </div>
                    <div className="mt-3 flex items-center gap-2 flex-wrap text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                      <span>
                        {REGION_LABEL[s.region || ''] || s.region || 'Di sản Việt'}
                        {s.read_min || s.read_minutes ? ` · ${s.read_min || s.read_minutes} phút đọc` : ''}
                      </span>
                      {s.is_demo && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[9.5px] text-[var(--tov-text-muted)] normal-case">
                          Dữ liệu demo
                        </span>
                      )}
                    </div>
                    <h2 className="font-editorial font-semibold text-[22px] leading-[28px] text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] mt-1">
                      {s.title}
                    </h2>
                    <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-1.5 leading-relaxed">{s.summary}</p>
                  </button>
                </article>
              ))}
            </div>
          )}

          {activeStory && (
            <div
              className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
              onClick={() => setActiveStory(null)}
            >
            <div
              className="w-full sm:max-w-[720px] max-h-[88dvh] overflow-y-auto px-5 pt-3 pb-[max(24px,env(safe-area-inset-bottom))] sm:p-6 rounded-t-[26px] sm:rounded-[26px] bg-[var(--tov-bg-surface)] border-t sm:border border-[var(--tov-brand-primary)]/35 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--tov-border-strong)] mx-auto" />
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                    {REGION_LABEL[activeStory.region || ''] || activeStory.region || 'DI SẢN ẨM THỰC VIỆT'}
                  </div>
                  <h3 className="font-editorial text-[21px] sm:text-[24px] leading-snug text-[var(--tov-text-primary)] mt-0.5">
                    {activeStory.title}
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeStory.dish_id && (
                    <button
                      type="button"
                      onClick={() => {
                        const did = activeStory.dish_id;
                        setActiveStory(null);
                        onNavigate('dish', { dishId: did });
                      }}
                      className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Công thức →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveStory(null)}
                    className="w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] text-[14px] font-bold flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="Đóng câu chuyện"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="space-y-2.5 text-[14px] leading-relaxed text-[var(--tov-text-secondary)]">
                {(activeStory.body || []).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
              {activeStory.variants && activeStory.variants.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[var(--tov-border-hairline)]">
                  {activeStory.variants.map((v, vi) => (
                    <div key={vi} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                      <div className="font-editorial font-semibold text-[18px] text-[var(--tov-brand-primary)]">
                        {v.name || v.title || REGION_LABEL[v.region] || v.region}
                      </div>
                      <p className="text-[13px] text-[var(--tov-text-secondary)] mt-1.5 leading-relaxed">
                        {v.description || v.note}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
            </div>
          )}

          <section className="p-6 lg:p-8 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-herb)]">
              SO SÁNH BIẾN TẤU BẮC · TRUNG · NAM
            </div>
            <h2 className="font-editorial font-semibold text-[26px] text-[var(--tov-text-primary)] mt-1">
              Cùng một tô Phở, 3 sắc thái vùng miền
            </h2>
            <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                ['Miền Bắc · Hà Nội', 'Nước dùng trong thanh, ít ngọt đường, bánh phở bản to mềm, ăn kèm quẩy giòn và giấm tỏi ớt.'],
                ['Miền Trung · Gia Lai', 'Phở hai tô khô độc đáo, trộn sốt tương nâu thơm béo, đi kèm tô nước dùng bò trong nóng hổi.'],
                ['Miền Nam · Sài Gòn & Biên Hòa', 'Nước dùng đậm đà thơm xương, ăn kèm giá đỗ, húng quế, ngò gai, tương đen và tương ớt đỏ.'],
              ].map(([r, d]) => (
                <div key={r} className="p-5 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <div className="font-editorial font-semibold text-[20px] text-[var(--tov-brand-primary)]">{r}</div>
                  <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-2 leading-relaxed">{d}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: FOOD TRAIL & PASSPORT (M15-S01..S02) */}
      {tab === 'trail' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-6 lg:gap-[32px] items-start">
          <div className="space-y-4">
            {trails.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {trails.map((tr, i) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setActiveTrailIdx(i)}
                    className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border cursor-pointer ${
                      i === activeTrailIdx
                        ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)]'
                        : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                    }`}
                  >
                    {tr.title}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-editorial font-semibold text-[26px] text-[var(--tov-text-primary)]">
                {activeTrail?.title || 'Chưa có hành trình Food Trail'}
              </h2>
              {activeTrail?.is_demo && (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-muted)]">
                  Dữ liệu demo
                </span>
              )}
            </div>
            {trailsLoading ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-[108px] rounded-[20px] bg-[var(--tov-bg-elevated)] animate-pulse" />
                ))}
              </div>
            ) : !activeTrail?.stops?.length ? (
              <div className="p-8 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center text-[13.5px] text-[var(--tov-text-muted)]">
                Chưa có trạm dừng Food Trail nào đang hoạt động.
              </div>
            ) : (
              activeTrail.stops.map((st, idx) => {
                const isStamped = Boolean(st.stamped || (st.id && stampedStopIds.has(st.id)));
                return (
                  <div key={st.id || idx} className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
                    <div className="flex items-center gap-4">
                      <img
                        src={getDishImage(st.img_key, st.dish_id || String(idx), st.dish_name || st.name || st.place_name)}
                        alt={st.place_name || st.name || ''}
                        className="w-[76px] h-[76px] rounded-[14px] object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
                            {st.time || `Trạm ${idx + 1}`}
                          </span>
                          {isStamped && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-bold">
                              ✓ Đã đóng dấu
                            </span>
                          )}
                        </div>
                        <div className="font-editorial font-semibold text-[19px] text-[var(--tov-text-primary)] truncate">
                          {st.place_name || st.name}
                        </div>
                        <div className="text-[13px] text-[var(--tov-text-secondary)] truncate">
                          {st.dish_name ? `${st.dish_name} · ` : ''}
                          {st.address || 'Chưa cập nhật địa chỉ'}
                        </div>
                      </div>
                    </div>
                    {st.allergy_conflict && (
                      <div className="p-3 rounded-[12px] bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold space-y-1">
                        <div>
                          🛡 Cảnh báo Lá Guard: Món trạm này chứa dị nguyên bạn khai báo
                          {st.allergy_conflict_tags?.length
                            ? ` (${st.allergy_conflict_tags.map((t) => ALLERGY_LABEL[t] || t).join(', ')})`
                            : ''}.
                        </div>
                        {st.safe_alternative?.name && (
                          <div className="text-[var(--tov-herb)]">
                            Gợi ý thay thế an toàn:{' '}
                            {st.safe_alternative.dish_id ? (
                              <button
                                type="button"
                                onClick={() => onNavigate('dish', { dishId: st.safe_alternative!.dish_id })}
                                className="underline font-bold cursor-pointer"
                              >
                                {st.safe_alternative.name} →
                              </button>
                            ) : (
                              st.safe_alternative.name
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <aside className="order-first lg:order-last p-5 sm:p-6 rounded-[26px] bg-[var(--tov-espresso)] text-[#FFFFFF] space-y-5">
            <div className="flex items-center gap-3.5">
              <MascotAvatar who="miu" size="w-[64px] h-[64px]" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#6BD095]">
                  HỘ CHIẾU ẨM THỰC VIỆT NAM
                </div>
                <h3 className="font-editorial font-semibold text-[26px] leading-tight mt-0.5">
                  {stamps} / {totalStops || activeTrail?.stops?.length || 0} Trạm
                </h3>
              </div>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#6BD095]"
                style={{ width: `${Math.min(100, Math.round((stamps / Math.max(1, totalStops || activeTrail?.stops?.length || 1)) * 100))}%` }}
              />
            </div>
            <p className="text-[13px] text-[#CFC5BA]">
              Nhập hoặc quét mã QR tại quầy của các quán xác minh trên hành trình để đóng dấu đặc sản vào Hộ chiếu Ẩm thực.
            </p>
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="Nhập mã QR tại quán..."
              className="w-full px-4 py-2.5 rounded-full bg-white/10 border border-white/20 text-[13px] text-white placeholder:text-white/50 focus:outline-none focus:border-[#6BD095]"
            />
            <button
              type="button"
              onClick={() => handlePassportCheckin()}
              className="w-full py-3 rounded-full bg-[#6BD095] text-[#13110F] text-[13.5px] font-semibold cursor-pointer"
            >
              Đóng dấu Check-in QR
            </button>
            {checkinMsg && (
              <div className={`text-[12.5px] font-medium ${checkinMsg.ok ? 'text-[#6BD095]' : 'text-[#FCA5A5]'}`}>
                {checkinMsg.text}
              </div>
            )}
            <button
              type="button"
              onClick={() => onNavigate('nearby')}
              className="w-full py-2.5 rounded-full border border-white/20 text-white text-[13px] font-medium cursor-pointer"
            >
              Mở Bản đồ quán xác minh
            </button>
          </aside>
        </div>
      )}

      {/* TAB 3: AI MENU TRANSLATOR & TRAVELER ORDERING CARD (M16-S01..S02) */}
      {tab === 'translator' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-[32px] items-start">
          <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                  AI MENU TRANSLATOR · VI → QUỐC TẾ
                </div>
                <h2 className="font-editorial font-semibold text-[23px] text-[var(--tov-text-primary)] mt-0.5">
                  Dịch thực đơn quán Việt tức thì
                </h2>
              </div>
              <div className="flex gap-1.5">
                {(['en', 'ko', 'ja', 'zh'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLang(l)}
                    className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold uppercase cursor-pointer ${
                      lang === l ? 'bg-[var(--tov-brand-primary)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={3}
              value={menuInput}
              onChange={(e) => setMenuInput(e.target.value)}
              className="w-full p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] text-[var(--tov-text-primary)] focus:outline-none focus:border-[var(--tov-brand-primary)]"
            />
            <button
              type="button"
              disabled={translating}
              onClick={handleTranslate}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13px] font-semibold cursor-pointer"
            >
              {translating ? 'Đang dịch thực đơn...' : 'Dịch & Kiểm tra dị ứng Lá Guard'}
            </button>

            {translateMeta.error && (
              <div className="p-3 rounded-[14px] bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12.5px] font-semibold">
                {translateMeta.error}
              </div>
            )}
            {translateMeta.fxIsDemo && translated.length > 0 && (
              <div className="text-[11px] text-[var(--tov-text-muted)]">
                Tỷ giá quy đổi mang tính tham khảo (Dữ liệu demo).
              </div>
            )}

            <div className="space-y-2.5 pt-2">
              {translated.map((t, i) => (
                <div
                  key={i}
                  className={`p-4 rounded-[16px] border space-y-1 ${
                    t.userConflict
                      ? 'bg-[var(--tov-danger-soft)]/40 border-[var(--tov-danger)]/40'
                      : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-[14.5px] text-[var(--tov-text-primary)]">{t.vi}</div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {t.priceHint && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-secondary)] tabular-nums">
                          ≈ {t.priceHint}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => speakVietnamese(t.orderingPhraseVi || t.vi)}
                        title="Nghe phát âm gọi món tiếng Việt"
                        className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px] font-semibold cursor-pointer"
                      >
                        🔊 Nghe
                      </button>
                    </div>
                  </div>
                  {t.translated ? (
                    <div className="text-[13.5px] font-semibold text-[var(--tov-herb)]">{t.translated}</div>
                  ) : (
                    <div className="text-[12.5px] italic text-[var(--tov-text-muted)]">
                      {t.statusLabel || 'Chưa có trong từ điển — vui lòng hỏi trực tiếp quán về thành phần.'}
                    </div>
                  )}
                  {t.note && <div className="text-[12.5px] text-[var(--tov-text-secondary)]">{t.note}</div>}
                  {t.warning && (
                    <div
                      className={`mt-1.5 inline-block px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                        t.userConflict
                          ? 'bg-[var(--tov-danger)] text-white'
                          : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                      }`}
                    >
                      {t.warning}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Traveler Ordering Pronunciation Card */}
          <div className="p-6 lg:p-8 rounded-[26px] bg-[var(--tov-espresso)] text-[#FFFFFF] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E86F3E]">
                THẺ GỌI MÓN TƯƠNG TÁC · ORDERING CARD
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-semibold text-[#6BD095]">
                Lá Guard Live
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['Phở Bò Tái Nạm', 'Cơm Tấm Sườn Bì Chả', 'Bún Bò Huế', 'Bánh Mì Thịt Nướng'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setOrderDish(d)}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                    orderDish === d ? 'bg-[var(--tov-brand-primary)] text-white' : 'bg-white/10 text-white/80 hover:bg-white/18'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 items-center">
              {(['không cay', 'ít cay', 'cay vừa'] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setOrderSpice(sp)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    orderSpice === sp ? 'bg-white text-[#111114]' : 'bg-white/10 text-white/75'
                  }`}
                >
                  {sp}
                </button>
              ))}
              {['Tôm / Hải sản', 'Đậu phộng', 'Hành lá / Rau mùi'].map((al) => {
                const on = orderAllergens.includes(al);
                return (
                  <button
                    key={al}
                    type="button"
                    onClick={() =>
                      setOrderAllergens((prev) => (on ? prev.filter((x) => x !== al) : [...prev, al]))
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                      on ? 'bg-[#6BD095] text-[#111114]' : 'bg-white/10 text-white/75'
                    }`}
                  >
                    {on ? '✓ ' : '+ '}Tránh {al}
                  </button>
                );
              })}
            </div>

            <div className="font-editorial font-semibold text-[26px] lg:text-[30px] leading-[34px] lg:leading-[38px]">
              “{orderSentence}”
            </div>
            <div className="p-4 rounded-[18px] bg-[#1A2B22] border border-[#6BD095]/30 text-[#6BD095] text-[13px] font-medium">
              LÁ GUARD ALLERGY CARD:{' '}
              {orderAllergens.length
                ? `Vui lòng KHÔNG dùng: ${orderAllergens.join(', ')} (Strict allergy safety).`
                : 'Chưa bật cảnh báo dị ứng — chọn các thẻ phía trên nếu cần báo đầu bếp.'}
            </div>
            <button
              type="button"
              onClick={speakOrderCard}
              className="w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
            >
              Phát âm mẫu tiếng Việt (Audio)
            </button>
            {phrases.length > 0 && (
              <div className="pt-3 border-t border-white/15 space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/60">
                  Mẫu câu giao tiếp nhanh ({lang.toUpperCase()})
                </div>
                <div className="space-y-1.5 max-h-[180px] overflow-y-auto pr-1">
                  {phrases.slice(0, 6).map((ph, pi) => {
                    const trText = ph.translation || ph.translated || '';
                    return (
                      <div key={pi} className="p-2.5 rounded-[12px] bg-white/8 text-[12px] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-white">{ph.vi}</div>
                          {trText && <div className="text-white/75">{trText}</div>}
                        </div>
                        {ph.vi && (
                          <button
                            type="button"
                            onClick={() => speakVietnamese(ph.vi || '')}
                            title="Nghe phát âm tiếng Việt"
                            aria-label="Nghe phát âm tiếng Việt"
                            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white text-[13px] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            🔊
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
