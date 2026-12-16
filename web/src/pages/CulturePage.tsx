import React, { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { MascotAvatar } from '../lib/icons';
import { RouteId } from '../components/Shell';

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
  read_minutes?: number;
}

interface TrailStop {
  id?: string;
  time?: string;
  name?: string;
  place_name?: string;
  dish_name?: string;
  address?: string;
  img_key?: string;
  qr_token?: string;
}

export function CulturePage({ onNavigate }: CulturePageProps) {
  const [tab, setTab] = useState<'heritage' | 'trail' | 'translator'>('heritage');
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [trails, setTrails] = useState<Array<{ id: string; title: string; city?: string; stops?: TrailStop[] }>>([]);
  const [lang, setLang] = useState<'en' | 'ko' | 'ja' | 'zh'>('en');
  const [menuInput, setMenuInput] = useState('Bún Bò Huế Đặc Biệt - 55k\nPhở Bò Tái Nạm - 45k\nGỏi Cuốn Tôm Thịt - 30k');
  const [orderDish, setOrderDish] = useState('Phở Bò Tái Nạm');
  const [orderSpice, setOrderSpice] = useState<'không cay' | 'ít cay' | 'cay vừa'>('ít cay');
  const [orderAllergens, setOrderAllergens] = useState<string[]>(['Tôm / Hải sản', 'Đậu phộng']);
  const [translated, setTranslated] = useState<
    Array<{ vi: string; translated: string; note?: string; priceHint?: string; warning?: string }>
  >([
    {
      vi: 'Bún Bò Huế Đặc Biệt · 55.000đ',
      translated: 'Hue-Style Spicy Beef & Lemongrass Noodle Soup',
      note: 'Rich beef shank & pork hock broth infused with lemongrass and chili oil.',
      priceHint: '$2.20 (demo)',
      warning: 'Lá Guard: Có mắm ruốc (hải sản)',
    },
    {
      vi: 'Phở Bò Tái Nạm · 45.000đ',
      translated: 'Hanoi Rare & Brisket Beef Pho',
      note: 'Slow-simmered star anise & charred ginger beef bone broth.',
      priceHint: '$1.80 (demo)',
    },
  ]);
  const [translating, setTranslating] = useState(false);
  const [checkinMsg, setCheckinMsg] = useState<string | null>(null);
  const [stamps, setStamps] = useState(0);
  const [activeStory, setActiveStory] = useState<{ title: string; body?: string[]; region?: string } | null>(null);

  const orderSentence = `Cho tôi một phần ${orderDish}, ${orderSpice}${
    orderAllergens.includes('Hành lá / Rau mùi') ? ', không hành ngò' : ''
  }.${
    orderAllergens.filter((a) => a !== 'Hành lá / Rau mùi').length
      ? ` Tôi bị dị ứng ${orderAllergens.filter((a) => a !== 'Hành lá / Rau mùi').join(' và ')}, vui lòng không cho vào món.`
      : ''
  }`;

  const handlePassportCheckin = async (stop?: TrailStop) => {
    const targetStop = stop || trails[0]?.stops?.[0];
    const token = targetStop?.qr_token || '';
    try {
      const res = await apiPost<{ total_stamps?: number; place_name?: string; already_stamped?: boolean }>(
        '/tourism/passport/checkin',
        { qr_token: token, trail_id: trails[0]?.id, stop_id: targetStop?.id }
      );
      if (typeof res.total_stamps === 'number') setStamps(res.total_stamps);
      setCheckinMsg(
        res.already_stamped
          ? `Bạn đã đóng dấu tại ${res.place_name || 'trạm này'} trước đó rồi!`
          : `Đã đóng dấu đặc sản ${res.place_name || 'Biên Hòa'} vào Hộ chiếu Ẩm thực!`
      );
    } catch (err) {
      setCheckinMsg((err as Error).message || 'Không thể check-in trạm này — vui lòng kiểm tra mã QR hợp lệ.');
    }
  };

  const openStoryDetail = async (st: StoryItem) => {
    try {
      const full = await apiGet<{ title?: string; body?: string[]; region?: string; summary?: string }>(
        `/stories/${encodeURIComponent(st.id)}`
      );
      setActiveStory({
        title: full.title || st.title,
        body: Array.isArray(full.body) && full.body.length ? full.body : [full.summary || st.summary || ''],
        region: full.region || st.region,
      });
    } catch {
      setActiveStory({ title: st.title, body: [st.summary || ''], region: st.region });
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
    apiGet<{ items?: StoryItem[]; stories?: StoryItem[] }>('/stories')
      .then((r) => setStories(r.items || r.stories || []))
      .catch(() => {});
    apiGet<{ items?: Array<{ id: string; title: string; city?: string; stops?: TrailStop[] }>; trails?: Array<{ id: string; title: string; city?: string; stops?: TrailStop[] }> }>('/tourism/trails')
      .then((r) => setTrails(r.items || r.trails || []))
      .catch(() => {});
    apiGet<{ total_stamps?: number; stamps?: unknown[] }>('/tourism/passport')
      .then((p) => {
        if (typeof p.total_stamps === 'number') setStamps(p.total_stamps);
        else if (Array.isArray(p.stamps)) setStamps(p.stamps.length);
      })
      .catch(() => {});
  }, []);

  const localTranslateMenu = (text: string, target: 'en' | 'ko' | 'ja' | 'zh') => {
    const mapByLang: Record<'en' | 'ko' | 'ja' | 'zh', Array<[RegExp, string, string?]>> = {
      en: [
        [/bún bò huế/i, 'Hue-Style Spicy Beef & Lemongrass Noodle Soup', 'Lá Guard: Contains fermented shrimp paste (shellfish)'],
        [/phở bò/i, 'Vietnamese Beef Noodle Soup in Slow-Simmered Star Anise Broth'],
        [/gỏi cuốn/i, 'Fresh Vietnamese Shrimp & Pork Spring Rolls', 'Lá Guard: Contains shrimp & peanut dipping sauce'],
        [/cơm tấm/i, 'Saigon Grilled Pork Chop Broken Rice with Pickled Veggies'],
        [/bánh mì/i, 'Crispy Vietnamese Baguette Sandwich with Grilled Pork & Herbs'],
      ],
      ko: [
        [/bún bò huế/i, '후에식 매콤한 소고기 레몬그라스 쌀국수', 'Lá Guard: 새우젓(갑각류) 포함'],
        [/phở bò/i, '진한 사골 육수 베트남 소고기 쌀국수 (퍼 보)'],
        [/gỏi cuốn/i, '신선한 베트남 새우 돼지고기 월남쌈 (고이 꾸온)', 'Lá Guard: 새우·땅콩 소스 포함'],
        [/cơm tấm/i, '사이공 숯불 돼지갈비 덮밥 (껌떰)'],
        [/bánh mì/i, '바삭한 베트남 구운 고기 바게트 샌드위치 (반미)'],
      ],
      ja: [
        [/bún bò huế/i, 'フエ風ピリ辛牛肉レモングラス麺（ブンボーフエ）', 'Lá Guard: エビ発酵ペースト（甲殻類）を含む'],
        [/phở bò/i, 'じっくり煮込んだ牛骨スープの牛肉フォー'],
        [/gỏi cuốn/i, 'エビと豚肉のベトナム生春巻き（ゴイクオン）', 'Lá Guard: エビ・ピーナッツダレを含む'],
        [/cơm tấm/i, 'サイゴン風炭火焼き豚の砕き米プレート（コムタム）'],
        [/bánh mì/i, 'ベトナム風サクサク焼肉バゲットサンド（バインミー）'],
      ],
      zh: [
        [/bún bò huế/i, '顺化香茅微辣牛肉米粉（含虾酱）', 'Lá Guard：含有发酵虾酱（甲壳类过敏原）'],
        [/phở bò/i, '河内慢炖牛骨汤生熟牛肉河粉'],
        [/gỏi cuốn/i, '越式鲜虾猪肉米纸春卷', 'Lá Guard：含有鲜虾及花生蘸酱'],
        [/cơm tấm/i, '西贡炭烤猪排碎米饭配酸甜鱼露'],
        [/bánh mì/i, '越式酥脆烤肉法棍三明治'],
      ],
    };
    const dict = mapByLang[target];
    return text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const hit = dict.find(([re]) => re.test(line));
        return {
          vi: line,
          translated: hit ? hit[1] : `[${target.toUpperCase()}] Traditional Vietnamese dish — ${line}`,
          warning: hit?.[2],
        };
      });
  };

  const handleTranslate = async () => {
    setTranslating(true);
    try {
      const res = await apiPost<{
        items?: Array<{
          line?: string;
          original?: string;
          original_vietnamese_name?: string;
          catalogue_name?: string;
          translated?: string;
          translated_title?: string;
          cultural_note?: string;
          price_hint?: { amount?: string; currency?: string };
          allergen_note?: string;
          allergen_warning?: string;
          allergen_warning_vi?: string;
        }>;
      }>('/translate/menu', { text: menuInput, target_lang: lang });
      if (res.items?.length) {
        setTranslated(
          res.items.map((x) => ({
            vi: x.line || x.catalogue_name || x.original_vietnamese_name || x.original || '',
            translated: x.translated_title || x.translated || x.catalogue_name || '',
            note: x.cultural_note,
            priceHint: x.price_hint?.amount ? `${x.price_hint.amount} (demo)` : undefined,
            warning: x.allergen_warning || x.allergen_warning_vi || x.allergen_note || undefined,
          }))
        );
      } else {
        setTranslated(localTranslateMenu(menuInput, lang));
      }
    } catch {
      setTranslated(localTranslateMenu(menuInput, lang));
    } finally {
      setTranslating(false);
    }
  };

  const displayStories: StoryItem[] = stories.length
    ? stories
    : [
        {
          id: 'st-1',
          title: 'Hành trình trăm năm của tô Phở Hà Nội',
          region: 'Miền Bắc',
          summary: 'Từ gánh phở đêm phố cổ với nước dùng ninh xương ống, quế hồi, thảo quả nướng thơm.',
          dish_id: 'DISH-101',
          img_key: '298',
          read_minutes: 4,
        },
        {
          id: 'st-2',
          title: 'Bún Bò Huế và nghệ thuật cân bằng sả, ruốc, ớt',
          region: 'Miền Trung',
          summary: 'Nét tinh tế cung đình kết hợp gia vị mạnh mẽ đặc trưng của vùng đất Cố Đô.',
          dish_id: 'DISH-103',
          img_key: '310',
          read_minutes: 3,
        },
        {
          id: 'st-3',
          title: 'Cơm Tấm Sài Gòn — Từ hạt gạo vỡ tới biểu tượng phương Nam',
          region: 'Miền Nam',
          summary: 'Hương sườn nướng mật ong than hoa, bì thính và chén nước mắm kẹo chua ngọt.',
          dish_id: 'DISH-102',
          img_key: '304',
          read_minutes: 4,
        },
      ];

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-5 pb-10 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--tov-border-hairline)]">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            DI SẢN · FOOD TRAIL · DỊCH THỰC ĐƠN AI
          </div>
          <h1 className="font-editorial font-semibold text-[30px] leading-[36px] lg:text-[38px] lg:leading-[44px] text-[var(--tov-text-primary)] mt-1">
            Văn hóa & Du lịch Ẩm thực Việt
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Câu chuyện di sản 3 miền, lộ trình Food Trail địa phương, Hộ chiếu QR và Dịch thực đơn cho bạn bè quốc tế.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['heritage', 'Di sản & Biến tấu 3 miền'],
              ['trail', 'Food Trail & Hộ chiếu QR'],
              ['translator', 'Dịch Thực Đơn AI & Thẻ gọi món'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-4 py-2.5 rounded-full text-[13px] border cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-transparent font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: HERITAGE & 3-REGION COMPARATOR (M14-S01..S02) */}
      {tab === 'heritage' && (
        <div className="mt-6 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {displayStories.slice(0, 3).map((s) => (
              <article key={s.id} className="group">
                  <button
                    type="button"
                    onClick={() => openStoryDetail(s)}
                    className="block w-full text-left cursor-pointer"
                  >
                  <div className="aspect-[16/10] rounded-[20px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                    <img
                      src={getDishImage(s.img_key, s.dish_id || s.id)}
                      alt={s.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="mt-3 text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                    {s.region || 'Di sản Việt'} · {s.read_minutes || 4} phút đọc
                  </div>
                  <h2 className="font-editorial font-semibold text-[22px] leading-[28px] text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] mt-1">
                    {s.title}
                  </h2>
                  <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-1.5 leading-relaxed">{s.summary}</p>
                </button>
              </article>
            ))}
          </div>

          {activeStory && (
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/35 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                    {activeStory.region || 'DI SẢN ẨM THỰC VIỆT'}
                  </div>
                  <h3 className="font-editorial text-[24px] text-[var(--tov-text-primary)] mt-0.5">
                    {activeStory.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStory(null)}
                  className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
              <div className="space-y-2.5 text-[14px] leading-relaxed text-[var(--tov-text-secondary)]">
                {(activeStory.body || []).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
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
            <h2 className="font-editorial font-semibold text-[26px] text-[var(--tov-text-primary)]">
              {trails[0]?.title || 'Food Trail 1 Ngày Tại Biên Hòa — Dọc Sông Đồng Nai'}
            </h2>
            {(trails[0]?.stops?.length
              ? trails[0].stops
              : [
                  { time: '07:00 · Trạm 1', place_name: 'Phở Gia Truyền Phát Tài', dish_name: 'Phở Bò Tái Nạm Hà Nội', address: '128 Huỳnh Văn Nghệ, P. Bửu Long', img_key: '298' },
                  { time: '11:45 · Trạm 2', place_name: 'Cơm Tấm Bụi Sài Gòn', dish_name: 'Cơm Tấm Sườn Bì Chả', address: '82 Nguyễn Ái Quốc, P. Tân Tiến', img_key: '304' },
                  { time: '16:00 · Trạm 3', place_name: 'Tiệm Bánh Mì Cô Ba', dish_name: 'Bánh Mì Thịt Nướng Sài Gòn', address: '19 Cách Mạng Tháng 8, Biên Hòa', img_key: '470' },
                  { time: '19:00 · Trạm 4', place_name: 'Bánh Xèo Phương Nam', dish_name: 'Bánh Xèo Miền Tây Rau Rừng', address: '215 Võ Thị Sáu, P. Quyết Thắng', img_key: '310' },
                ]
            ).map((st, idx) => (
              <div key={idx} className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-center gap-4">
                <img
                  src={getDishImage(st.img_key, String(idx))}
                  alt={st.place_name || st.name || ''}
                  className="w-[76px] h-[76px] rounded-[14px] object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
                    {st.time || `Trạm ${idx + 1}`}
                  </div>
                  <div className="font-editorial font-semibold text-[19px] text-[var(--tov-text-primary)] truncate">
                    {st.place_name || st.name}
                  </div>
                  <div className="text-[13px] text-[var(--tov-text-secondary)] truncate">
                    {st.dish_name ? `${st.dish_name} · ` : ''}
                    {st.address || 'Biên Hòa, Đồng Nai'}
                  </div>
                </div>
                {st.qr_token && (
                  <button
                    type="button"
                    onClick={() => handlePassportCheckin(st)}
                    className="px-3.5 py-2 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold shrink-0 cursor-pointer hover:opacity-90"
                  >
                    Đóng dấu QR
                  </button>
                )}
              </div>
            ))}
          </div>

          {activeStory && (
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/35 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                    {activeStory.region || 'DI SẢN ẨM THỰC VIỆT'}
                  </div>
                  <h3 className="font-editorial text-[24px] text-[var(--tov-text-primary)] mt-0.5">
                    {activeStory.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStory(null)}
                  className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
              <div className="space-y-2.5 text-[14px] leading-relaxed text-[var(--tov-text-secondary)]">
                {(activeStory.body || []).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </div>
          )}

          <aside className="p-6 rounded-[26px] bg-[var(--tov-espresso)] text-[#FFFFFF] space-y-5">
            <div className="flex items-center gap-3.5">
              <MascotAvatar who="miu" size="w-[64px] h-[64px]" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#6BD095]">
                  HỘ CHIẾU ẨM THỰC VIỆT NAM
                </div>
                <h3 className="font-editorial font-semibold text-[26px] leading-tight mt-0.5">
                  {stamps} / 63 Tỉnh Thành
                </h3>
              </div>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-[#6BD095]" style={{ width: `${Math.round((stamps / 63) * 100)}%` }} />
            </div>
            <p className="text-[13px] text-[#CFC5BA]">
              Quét mã QR tại các quán xác minh trên hành trình để đóng dấu đặc sản và mở khóa danh hiệu Thổ Địa.
            </p>
            <button
              type="button"
              onClick={() => handlePassportCheckin()}
              className="w-full py-3 rounded-full bg-[#6BD095] text-[#13110F] text-[13.5px] font-semibold cursor-pointer"
            >
              Đóng dấu Check-in QR Biên Hòa (+1)
            </button>
            {checkinMsg && <div className="text-[12.5px] text-[#6BD095] font-medium">{checkinMsg}</div>}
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
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex items-center justify-between gap-2">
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

            <div className="space-y-2.5 pt-2">
              {translated.map((t, i) => (
                <div key={i} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="font-semibold text-[14.5px] text-[var(--tov-text-primary)]">{t.vi}</div>
                    {t.priceHint && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold text-[var(--tov-text-secondary)] shrink-0 tabular-nums">
                        ≈ {t.priceHint}
                      </span>
                    )}
                  </div>
                  <div className="text-[13.5px] font-semibold text-[var(--tov-herb)]">{t.translated}</div>
                  {t.note && <div className="text-[12.5px] text-[var(--tov-text-secondary)]">{t.note}</div>}
                  {t.warning && (
                    <div className="mt-1.5 inline-block px-2.5 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-semibold">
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
          </div>
        </div>
      )}
    </div>
  );
}
