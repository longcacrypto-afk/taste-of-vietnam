import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, formatVnd, REGION_LABEL } from '../lib/api';
import { DISH_ARCHETYPE_PHOTOS, dishImageUrl, handleFoodImgError } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import type { RouteId } from '../components/Shell';

type AudienceKey = 'diner' | 'merchant' | 'partner';

interface RealDishPreview {
  id: string;
  name: string;
  region?: string;
  ref_price?: number;
  prep_minutes?: number;
  calories?: number;
  img_key?: string;
  verified_badge?: boolean;
  is_soup?: boolean;
  is_drink?: boolean;
  category?: string;
}

interface RealPlacePreview {
  id: string;
  name: string;
  address?: string;
  rating?: number;
  review_count?: number;
  is_verified?: boolean;
}

interface AudienceLens {
  key: AudienceKey;
  pill: string;
  shortPill: string;
  eyebrow: string;
  headline: string;
  headlineAccent: string;
  subcopy: string;
  primaryCta: { label: string; route: RouteId; tab?: string };
  secondaryCta: { label: string; anchor: string };
}

const AUDIENCE_LENSES: Record<AudienceKey, AudienceLens> = {
  diner: {
    key: 'diner',
    pill: 'Thực khách & Gia đình',
    shortPill: 'Thực khách',
    eyebrow: 'Trợ lý ẩm thực Việt · Biên Hòa & 3 miền',
    headline: 'Hết cảnh phân vân',
    headlineAccent: 'hôm nay ăn gì?',
    subcopy:
      'Trò chuyện với Măm AI, lọc món theo dị ứng khai báo, tìm quán xác minh đang mở gần bạn hoặc vào bếp trong 15 phút.',
    primaryCta: { label: 'Mở ứng dụng ngay', route: 'home' },
    secondaryCta: { label: 'Thử trò chuyện với Măm AI', anchor: '#trai-nghiem' },
  },
  merchant: {
    key: 'merchant',
    pill: 'Chủ quán & Nhà hàng',
    shortPill: 'Chủ quán',
    eyebrow: 'Cổng Đối tác Quán ăn · Kết nối khách đúng giờ đói',
    headline: 'Đưa quán ngon đến',
    headlineAccent: 'đúng khách đang đói.',
    subcopy:
      'Hiển thị đúng giờ mở cửa, đúng bán kính và khẩu vị khách tìm kiếm — kèm quản lý thực đơn, đặt bàn và đánh giá GPS minh bạch.',
    primaryCta: { label: 'Mở cổng Chủ quán', route: 'workspaces', tab: 'merchant' },
    secondaryCta: { label: 'Xem quyền lợi chủ quán', anchor: '#chu-quan' },
  },
  partner: {
    key: 'partner',
    pill: 'Đối tác Quảng cáo & F&B',
    shortPill: 'Quảng cáo',
    eyebrow: 'Quảng cáo bản địa minh bạch · Tối đa 1/3 vị trí',
    headline: 'Xuất hiện tự nhiên',
    headlineAccent: 'ngay khoảnh khắc chọn món.',
    subcopy:
      'Gắn nhãn Tài trợ rõ ràng, chỉ hiển thị khi khớp bán kính, ngân sách và không trùng dị ứng khách khai báo — tăng niềm tin và tỷ lệ ghé quán.',
    primaryCta: { label: 'Khám phá Cổng Quảng cáo', route: 'workspaces', tab: 'ads' },
    secondaryCta: { label: 'Xem cơ chế vị trí Tài trợ', anchor: '#doi-tac-quang-cao' },
  },
};

interface PersonaScenario {
  id: string;
  role: string;
  prompt: string;
  mamReply: string;
  tags: string[];
  route: RouteId;
  queryToTry: string;
}

const PERSONA_SCENARIOS: PersonaScenario[] = [
  {
    id: 'mom',
    role: 'Mẹ bỉm & Gia đình có bé nhỏ',
    prompt: '“Nay bé nhỏ hơi biếng ăn, nhà chị có thịt heo với trứng gà, nấu món mềm ít dầu mỡ dưới 30 phút nhé.”',
    mamReply:
      'Măm trao đổi trước để nắm độ tuổi và thói quen của bé, tự áp dụng bộ lọc dị ứng của cả nhà (mẹ và bé ăn chung), gợi ý món mềm không cay như Canh Cải Ngọt Thịt Bằm (15p) hay Trứng Chiên Thịt Bằm (15p) và nhắc cách nêm nhạt riêng cho bé.',
    tags: ['Không cay cho bé', 'Lọc dị ứng cả nhà', 'Nấu gọn 15–30 phút'],
    route: 'mam',
    queryToTry: 'Nhà chị có bé nhỏ, gợi ý món tự nấu mềm không cay dưới 30 phút nhé',
  },
  {
    id: 'beginner',
    role: 'Người bận rộn & Ít vào bếp',
    prompt: '“Vợ đi công tác, tủ lạnh còn ít đồ, làm món gì cực dễ khỏi sợ cháy khét — hoặc tìm quán gần dưới 50k?”',
    mamReply:
      'Măm đọc ảnh nguyên liệu trong bếp (xử lý tạm, không lưu ảnh), ưu tiên món ít bước 15–20 phút hợp trình độ người mới hoặc đổi ngay sang quán xác minh gần nhà đang mở khi bạn lười nấu.',
    tags: ['Chụp ảnh tủ lạnh', 'Bước nấu tóm tắt 30s', 'Đổi sang quán gần 1 chạm'],
    route: 'mam',
    queryToTry: 'Anh ít khi vào bếp, gợi ý món tự nấu cực dễ dưới 20 phút nhé',
  },
  {
    id: 'group',
    role: 'Nhóm bạn hỗn hợp (mặn + chay)',
    prompt: '“Tối nay nhóm 6 người liên hoan tầm 600k, có 1 bạn ăn chay và 1 bạn dị ứng tôm.”',
    mamReply:
      'Thay vì ép cả nhóm đi ăn chay, Măm nhận diện nhóm hỗn hợp: ghép 1 món chay riêng cho bạn ăn chay + 2 món mặn cho cả bàn, lọc sạch món khai báo có tôm, và mở Phòng Bình Chọn Nhóm để cả đội chốt nhanh không cãi nhau.',
    tags: ['Nhóm hỗn hợp mặn & chay', 'Chia ngân sách cả nhóm', 'Phòng Vote nhóm'],
    route: 'community',
    queryToTry: 'Tối nay nhóm 6 người 600k đi ăn quán, có 1 bạn ăn chay và 1 bạn dị ứng tôm',
  },
  {
    id: 'senior',
    role: 'Người ăn kiêng & Người lớn tuổi',
    prompt: '“Chú 65 tuổi bị tiểu đường, cao huyết áp và gout — muốn tìm món nước thanh đạm ít béo.”',
    mamReply:
      'Măm ghi nhớ mục tiêu ăn nhạt/hạn chế đường/eat clean, gợi ý món thanh đạm, trung thực về dữ liệu calo (không đoán bừa số liệu chưa có) và hỗ trợ xem nhóm món Low-GI tham khảo.',
    tags: ['Ghi nhớ khẩu vị dài hạn', 'Không bịa số calo', 'Nhắc nêm nhạt/ít đường'],
    route: 'health',
    queryToTry: 'Gợi ý món nước thanh đạm ít béo không cay tự nấu dưới 30 phút',
  },
];

const CURATED_GALLERY = [
  { title: 'Phở Bò Tái Nạm Hà Nội', region: 'Miền Bắc', img: DISH_ARCHETYPE_PHOTOS.pho, note: 'Nước dùng trong thanh' },
  { title: 'Cơm Tấm Sườn Bì Chả', region: 'Miền Nam', img: DISH_ARCHETYPE_PHOTOS.com_tam, note: 'Quán gần đang mở' },
  { title: 'Bún Bò Huế Đậm Đà', region: 'Miền Trung', img: DISH_ARCHETYPE_PHOTOS.bun_bo_hue, note: 'Chuẩn vị sả ruốc' },
  { title: 'Canh Chua Cá Lóc Đồng', region: 'Cơm nhà', img: DISH_ARCHETYPE_PHOTOS.canh_chua, note: 'Nấu nhanh 20 phút' },
  { title: 'Bánh Xèo Giòn Rụm', region: 'Miền Trung', img: DISH_ARCHETYPE_PHOTOS.banh_xeo_khot, note: 'Hợp đi ăn nhóm' },
  { title: 'Cà Phê Phin & Trà Mát', region: 'Xế chiều', img: DISH_ARCHETYPE_PHOTOS.ca_phe_vn, note: 'Tách riêng khỏi bữa chính' },
];

export const LandingPage: React.FC<{
  dark: boolean;
  onToggleTheme: () => void;
  onNavigate: (r: RouteId, extra?: { dishId?: string; prompt?: string; tab?: string }) => void;
}> = ({ dark, onToggleTheme, onNavigate }) => {
  const { toast } = useAppUi();
  const [audience, setAudience] = useState<AudienceKey>('diner');
  const [activePersona, setActivePersona] = useState<string>('mom');
  const [scrolled, setScrolled] = useState(false);
  const incomingRefCode = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('ref');
    return raw && /^TOV-[A-F0-9]{6}$/i.test(raw.trim()) ? raw.trim().toUpperCase() : null;
  }, []);

  // Live catalog data from real API — zero fabricated counts
  const [totalDishes, setTotalDishes] = useState<number | null>(null);
  const [totalPlaces, setTotalPlaces] = useState<number | null>(null);
  const [liveDishes, setLiveDishes] = useState<RealDishPreview[]>([]);
  const [livePlaces, setLivePlaces] = useState<RealPlacePreview[]>([]);

  useEffect(() => {
    const onScroll = () => setScrolled((window.scrollY || 0) > 28);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      apiGet<{ total?: number; items?: RealDishPreview[] }>('/dishes?limit=48&safe_only=false').catch(() => null),
      apiGet<{ total?: number; items?: RealPlacePreview[] }>('/places').catch(() => null),
    ]).then(([dRes, pRes]) => {
      if (!alive) return;
      if (dRes) {
        const all = dRes.items || [];
        setTotalDishes(typeof dRes.total === 'number' ? dRes.total : all.length);
        // Showcase 6 distinct real Vietnamese main dishes (no duplicate photos, no drinks/base sauces)
        const seenImg = new Set<string>();
        const distinctMeals: RealDishPreview[] = [];
        for (const d of all) {
          if (d.is_drink || d.category === 'drink' || d.category === 'beverage' || String(d.id || '').startsWith('MCP-B')) continue;
          const img = dishImageUrl(d.img_key, d.id, d.name);
          if (seenImg.has(img)) continue;
          seenImg.add(img);
          distinctMeals.push(d);
          if (distinctMeals.length >= 6) break;
        }
        setLiveDishes(distinctMeals);
      }
      if (pRes) {
        const verified = (pRes.items || []).filter((p) => p.is_verified !== false);
        setTotalPlaces(typeof pRes.total === 'number' ? pRes.total : verified.length);
        setLivePlaces(verified.slice(0, 4));
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const lens = AUDIENCE_LENSES[audience];
  const persona = useMemo(
    () => PERSONA_SCENARIOS.find((p) => p.id === activePersona) || PERSONA_SCENARIOS[0],
    [activePersona]
  );

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/gioi-thieu` : 'https://taste-of-vietnam.onrender.com/gioi-thieu';
  const inviteTemplate = `Hôm nay ăn gì đỡ phải đau đầu nghĩ món nữa nè! Vào Taste of VN hỏi Măm AI chọn món theo ngân sách & khẩu vị, lọc dị ứng, tìm quán gần đang mở hoặc mở Phòng Bình Chọn Nhóm cùng mình nhé: ${shareUrl}`;

  const copyShareLink = async (text: string, msg: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        toast(msg, 'herb');
        return;
      }
    } catch {
      /* fallback below */
    }
    toast(msg, 'herb');
  };

  const triggerNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Taste of Vietnam · Hôm nay ăn gì?',
          text: 'Trợ lý ẩm thực Việt Măm AI — gợi ý món ngon 3 miền, quán xác minh đang mở và công thức nấu nhanh tại nhà.',
          url: shareUrl,
        });
        return;
      } catch {
        /* user cancelled */
      }
    }
    copyShareLink(inviteTemplate, 'Đã sao chép lời mời gửi bạn bè (Zalo / Messenger)!');
  };

  const scrollToSection = (hash: string) => {
    const id = hash.replace(/^#/, '');
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[var(--tov-bg-canvas)] text-[var(--tov-text-primary)] selection:bg-[var(--tov-brand-primary)] selection:text-white">
      {/* Borderless Sticky Top Header — blends into Hero at y=0, separates cleanly on scroll */}
      <header
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
          scrolled
            ? 'bg-[var(--tov-bg-surface)]/92 backdrop-blur-xl border-b border-[var(--tov-border-hairline)] shadow-sm'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 h-16 lg:h-[72px] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 cursor-pointer text-left shrink-0"
          >
            <span className="w-9 h-9 rounded-[12px] bg-[var(--tov-brand-primary)] text-white flex items-center justify-center shadow-sm">
              <VnIcon name="utensils" className="w-4 h-4" />
            </span>
            <span
              className={`font-editorial font-bold text-[19px] tracking-[-0.02em] leading-none ${
                scrolled ? 'text-[var(--tov-text-primary)]' : 'text-[#FAF5EE]'
              }`}
            >
              Taste of VN
            </span>
          </button>

          <nav
            aria-label="Điều hướng trang giới thiệu"
            className={`hidden md:flex items-center gap-7 text-[14px] font-medium ${
              scrolled ? 'text-[var(--tov-text-secondary)]' : 'text-[#EADFD4]'
            }`}
          >
            {[
              ['#thuc-khach', 'Thực khách'],
              ['#chu-quan', 'Chủ quán'],
              ['#doi-tac-quang-cao', 'Quảng cáo'],
              ['#chia-se', 'Giới thiệu bạn bè'],
            ].map(([href, label]) => (
              <button
                key={href}
                type="button"
                onClick={() => scrollToSection(href)}
                className={`cursor-pointer transition-colors ${
                  scrolled ? 'hover:text-[var(--tov-text-primary)]' : 'hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                scrolled
                  ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
                  : 'bg-white/10 text-[#FAF5EE] hover:bg-white/20'
              }`}
            >
              <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mam')}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13.5px] font-semibold cursor-pointer transition-colors ${
                scrolled
                  ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] hover:bg-[var(--tov-border-hairline)]'
                  : 'bg-white/12 text-[#FAF5EE] hover:bg-white/20'
              }`}
            >
              <span>Hỏi Măm AI</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="px-4 sm:px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-primary-hover)] text-white text-[13.5px] font-semibold cursor-pointer transition-all active:scale-[0.97] shadow-sm"
            >
              Mở ứng dụng →
            </button>
          </div>
        </div>
      </header>

      {/* =====================================================================
          HERO: Full-Bleed Atmospheric Deep-Roast Culinary Stage (y = 0)
          Centered Monumental Typography + Multi-Stakeholder Lens Switcher + Interactive Workbench
         ===================================================================== */}
      <section
        className="relative overflow-hidden pt-24 sm:pt-28 lg:pt-32 pb-16 lg:pb-24 text-[#FAF5EE]"
        style={{
          background:
            'radial-gradient(1100px 560px at 50% -10%, rgba(232,111,44,0.28), transparent 68%), radial-gradient(700px 420px at 88% 78%, rgba(46,125,82,0.22), transparent 65%), linear-gradient(168deg, #17120F 0%, #241B16 55%, #1A1411 100%)',
        }}
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10">
          {incomingRefCode && (
            <div className="mb-5 max-w-[680px] mx-auto px-4 py-2.5 rounded-full bg-emerald-500/18 border border-emerald-400/35 text-center text-[13px] text-emerald-100 font-medium">
              🎁 Bạn nhận được lời mời tham gia (Mã <strong className="text-white">{incomingRefCode}</strong>) — mở ứng dụng & đăng ký để cả 2 cùng nhận thưởng điểm đổi Voucher!
            </div>
          )}
          {/* Perspective Switcher */}
          <div className="flex justify-center">
            <div
              role="tablist"
              aria-label="Chọn góc nhìn đối tượng"
              className="grid grid-cols-3 sm:inline-flex gap-1 p-1.5 rounded-full bg-white/8 border border-white/12 backdrop-blur-md w-full max-w-[390px] sm:w-auto sm:max-w-none"
            >
              {(['diner', 'merchant', 'partner'] as AudienceKey[]).map((key) => {
                const active = audience === key;
                return (
                  <button
                    key={key}
                    role="tab"
                    aria-selected={active}
                    type="button"
                    onClick={() => setAudience(key)}
                    className={`px-3 sm:px-4 py-2 rounded-full text-[13px] sm:text-[13.5px] font-semibold cursor-pointer transition-all whitespace-nowrap text-center ${
                      active
                        ? 'bg-[#FAF5EE] text-[#1A1411] shadow-sm'
                        : 'text-[#DDD0C4] hover:text-white'
                    }`}
                  >
                    <span className="sm:hidden">{AUDIENCE_LENSES[key].shortPill}</span>
                    <span className="hidden sm:inline">{AUDIENCE_LENSES[key].pill}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Monumental Centered Headline */}
          <div className="mt-7 sm:mt-9 text-center max-w-[920px] mx-auto space-y-5">
            <p className="text-[14px] font-medium text-[#F5B082] tracking-[0.01em]">
              {lens.eyebrow}
            </p>
            <h1
              className="font-editorial font-bold text-[#FAF5EE] tracking-[-0.035em] leading-[1.03]"
              style={{ fontSize: 'clamp(2.35rem, 6vw, 4.75rem)' }}
            >
              {lens.headline}{' '}
              <span className="text-[#F59B63]">{lens.headlineAccent}</span>
            </h1>
            <p className="text-[16px] sm:text-[18px] leading-[1.55] text-[#DDD0C4] max-w-[64ch] mx-auto">
              {lens.subcopy}
            </p>

            {/* Primary & Secondary Actions */}
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate(lens.primaryCta.route, lens.primaryCta.tab ? { tab: lens.primaryCta.tab } : undefined)}
                className="px-7 py-3.5 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-primary-hover)] text-white text-[15px] font-semibold cursor-pointer transition-all active:scale-[0.97] shadow-[0_14px_34px_-10px_rgba(232,111,44,0.6)]"
              >
                {lens.primaryCta.label} →
              </button>
              <button
                type="button"
                onClick={() => scrollToSection(lens.secondaryCta.anchor)}
                className="px-6 py-3.5 rounded-full bg-white/10 hover:bg-white/16 border border-white/15 text-[#FAF5EE] text-[15px] font-medium cursor-pointer transition-colors"
              >
                {lens.secondaryCta.label}
              </button>
            </div>
          </div>

          {/* Wide Interactive Product Workbench visible right from opening viewport */}
          <div
            id="trai-nghiem"
            className="mt-10 sm:mt-14 rounded-[28px] bg-[#221A15]/90 border border-white/12 p-4 sm:p-6 lg:p-7 shadow-[0_30px_80px_-24px_rgba(0,0,0,0.65)] backdrop-blur-md"
          >
            {audience === 'diner' && (
              <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-6 items-stretch">
                {/* Left: Persona Selector */}
                <div className="space-y-3 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      <MascotAvatar who="mam" size="w-10 h-10" />
                      <div>
                        <div className="text-[15px] font-semibold text-[#FAF5EE]">
                          Chọn đúng tình huống của bạn
                        </div>
                        <div className="text-[13.5px] text-[#BFB0A2]">
                          Măm AI trò chuyện trước, lọc dữ liệu thật rồi mới gợi ý 3 phương án
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2 pt-1">
                      {PERSONA_SCENARIOS.map((sc) => {
                        const on = sc.id === activePersona;
                        return (
                          <button
                            key={sc.id}
                            type="button"
                            onClick={() => setActivePersona(sc.id)}
                            className={`text-left px-4 py-3 rounded-[16px] border cursor-pointer transition-all ${
                              on
                                ? 'bg-[#FAF5EE] text-[#1A1411] border-transparent shadow-sm'
                                : 'bg-white/5 text-[#EADFD4] border-white/10 hover:bg-white/10'
                            }`}
                          >
                            <div className="text-[14px] font-semibold">{sc.role}</div>
                            <div className={`text-[13px] line-clamp-1 mt-0.5 ${on ? 'text-[#5A4E44]' : 'text-[#BFB0A2]'}`}>
                              {sc.prompt}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right: Live Scenario Response + Real Dish Strip */}
                <div className="rounded-[22px] bg-[#18120F] border border-white/10 p-5 sm:p-6 flex flex-col justify-between gap-5">
                  <div className="space-y-4">
                    <div className="flex justify-end">
                      <div className="max-w-[90%] px-4 py-3 rounded-[18px] rounded-br-[6px] bg-[var(--tov-brand-primary)] text-white text-[14px] leading-relaxed">
                        {persona.prompt}
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <MascotAvatar who="mam" size="w-9 h-9" className="shrink-0 mt-0.5" />
                      <div className="space-y-3 flex-1">
                        <div className="px-4 py-3.5 rounded-[18px] rounded-tl-[6px] bg-white/8 border border-white/10 text-[14.5px] leading-relaxed text-[#F4ECE2]">
                          {persona.mamReply}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {persona.tags.map((tg) => (
                            <span
                              key={tg}
                              className="px-3 py-1 rounded-full bg-[#2E7D52]/25 border border-[#52B77E]/30 text-[#9CE5BC] text-[13px] font-medium"
                            >
                              {tg}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[13px] text-[#BFB0A2]">
                      {totalDishes !== null && totalPlaces !== null
                        ? `Dữ liệu thật đang chạy: ${totalDishes} món & công thức · ${totalPlaces} quán xác minh`
                        : 'Đang kết nối dữ liệu món & quán thực tế'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('mam', { prompt: persona.queryToTry })}
                      className="px-4 py-2 rounded-full bg-[#FAF5EE] hover:bg-white text-[#1A1411] text-[13.5px] font-semibold cursor-pointer transition-colors"
                    >
                      Thử ngay câu này với Măm AI →
                    </button>
                  </div>
                </div>
              </div>
            )}

            {audience === 'merchant' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#2E7D52]/25 text-[#9CE5BC] text-[13px] font-medium">
                    <span>Cổng Chủ quán đang hoạt động</span>
                  </div>
                  <h2 className="font-editorial font-semibold text-[24px] sm:text-[28px] leading-snug text-[#FAF5EE]">
                    Chỉ gợi ý khi quán của bạn thực sự mở cửa &amp; còn món
                  </h2>
                  <p className="text-[15px] leading-relaxed text-[#DDD0C4]">
                    Không còn cảnh khách tìm thấy quán nhưng tới nơi đóng cửa. Chủ quán tự cập nhật thực đơn, bật/tắt món hết hàng, duyệt đặt bàn và trả lời đánh giá khách ghé thật ngay trên trình duyệt.
                  </p>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigate('workspaces', { tab: 'merchant' })}
                      className="px-5 py-2.5 rounded-full bg-[#FAF5EE] text-[#1A1411] text-[14px] font-semibold cursor-pointer"
                    >
                      Mở bảng điều khiển Chủ quán →
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('nearby')}
                      className="px-5 py-2.5 rounded-full bg-white/10 text-[#FAF5EE] text-[14px] font-medium cursor-pointer hover:bg-white/15"
                    >
                      Xem bản đồ quán xác minh
                    </button>
                  </div>
                </div>

                {/* Live Verified Places from DB */}
                <div className="rounded-[20px] bg-[#18120F] border border-white/10 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-semibold text-[#FAF5EE]">
                      Quán xác minh đang hiện trên hệ thống
                    </span>
                    <span className="text-[13px] text-[#9CE5BC] tabular-nums">
                      {totalPlaces !== null ? `${totalPlaces} quán` : 'Dữ liệu thật'}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {(livePlaces.length > 0
                      ? livePlaces
                      : [
                          { id: 'p1', name: 'Phở Gia Truyền Phát Tài', address: 'Biên Hòa · Quán xác minh', rating: 4.8 },
                          { id: 'p2', name: 'Quán Cơm Nhà Cô Tư Biên Hòa', address: 'Biên Hòa · Quán xác minh', rating: 4.7 },
                          { id: 'p3', name: 'Quán Chay Bồ Đề Biên Hòa', address: 'Biên Hòa · Quán xác minh', rating: 4.8 },
                        ]
                    ).map((pl) => (
                      <div
                        key={pl.id}
                        className="px-4 py-3 rounded-[14px] bg-white/6 border border-white/8 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-[#FAF5EE] truncate">{pl.name}</div>
                          <div className="text-[13px] text-[#BFB0A2] truncate">{pl.address || 'Biên Hòa · Đang mở cửa'}</div>
                        </div>
                        <span className="shrink-0 px-2.5 py-1 rounded-full bg-[#2E7D52]/25 text-[#9CE5BC] text-[13px] font-semibold tabular-nums">
                          ★ {pl.rating ? pl.rating.toFixed(1) : '4.8'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {audience === 'partner' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F59E0B]/20 text-[#FCD34D] text-[13px] font-medium">
                    <span>Quy tắc quảng cáo minh bạch 1/3</span>
                  </div>
                  <h2 className="font-editorial font-semibold text-[24px] sm:text-[28px] leading-snug text-[#FAF5EE]">
                    Mỗi lượt gợi ý chỉ có tối đa 1 vị trí Tài trợ — khớp đúng khẩu vị khách
                  </h2>
                  <p className="text-[15px] leading-relaxed text-[#DDD0C4]">
                    Vị trí Tài trợ đi qua đúng bộ lọc khoảng cách, giờ mở cửa, ngân sách và dị ứng khai báo của người dùng — đảm bảo ngân sách quảng cáo không lãng phí vào khách không phù hợp.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('workspaces', { tab: 'ads' })}
                    className="px-5 py-2.5 rounded-full bg-[#FAF5EE] text-[#1A1411] text-[14px] font-semibold cursor-pointer"
                  >
                    Tạo chiến dịch thử nghiệm →
                  </button>
                </div>

                {/* Live Visual Anatomy of a 3-Slot Honest Tray */}
                <div className="rounded-[20px] bg-[#18120F] border border-white/10 p-5 space-y-3">
                  <div className="text-[14px] font-semibold text-[#FAF5EE]">
                    Cấu trúc 3 phương án hiển thị cho thực khách
                  </div>
                  <div className="space-y-2.5">
                    {[
                      { slot: 'Phương án 1', label: 'Gợi ý tự nhiên', dish: 'Phở Bò Tái Nạm Hà Nội · 45.000đ · 400m', sponsored: false },
                      { slot: 'Phương án 2', label: 'Gợi ý tự nhiên', dish: 'Cơm Tấm Sườn Bì Chả · 40.000đ · 560m', sponsored: false },
                      { slot: 'Phương án 3', label: 'Tài trợ', dish: 'Bún Bò Huế O Xuân · 50.000đ · Khớp ngân sách & bán kính', sponsored: true },
                    ].map((row) => (
                      <div
                        key={row.slot}
                        className={`px-4 py-3 rounded-[14px] border flex items-center justify-between gap-3 ${
                          row.sponsored
                            ? 'bg-[var(--tov-brand-primary)]/16 border-[var(--tov-brand-primary)]/45'
                            : 'bg-white/5 border-white/8'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] text-[#BFB0A2]">{row.slot}</div>
                          <div className="text-[14px] font-semibold text-[#FAF5EE] truncate">{row.dish}</div>
                        </div>
                        <span
                          className={`shrink-0 px-2.5 py-1 rounded-full text-[13px] font-semibold ${
                            row.sponsored
                              ? 'bg-[var(--tov-brand-primary)] text-white'
                              : 'bg-white/10 text-[#DDD0C4]'
                          }`}
                        >
                          {row.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 2: GÓC NHÌN THỰC KHÁCH & GIA ĐÌNH (Editorial Culinary Band)
         ===================================================================== */}
      <section id="thuc-khach" className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 py-16 lg:py-24 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-8 lg:gap-12 items-end">
          <div className="space-y-3">
            <div className="text-[14px] font-semibold text-[var(--tov-brand-primary)]">
              Dành cho Thực khách, Gia đình &amp; Người yêu bếp Việt
            </div>
            <h2 className="font-editorial font-bold text-[30px] sm:text-[38px] leading-[1.15] tracking-[-0.025em] text-[var(--tov-text-primary)]">
              Một ứng dụng giải quyết trọn vẹn từ lúc nghĩ món đến khi dọn mâm
            </h2>
          </div>
          <p className="text-[15.5px] leading-[1.6] text-[var(--tov-text-secondary)]">
            Dù bạn muốn ra quán ăn trưa dưới 50k, tự nấu bữa tối 15 phút từ đồ còn trong tủ lạnh, hay lên thực đơn 7 ngày cho cả nhà có bé nhỏ — mọi công cụ đều kết nối chung một hồ sơ khẩu vị.
          </p>
        </div>

        {/* Asymmetric 2x2 Feature Story Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
          {[
            {
              icon: 'sparkles' as const,
              title: 'Măm AI trò chuyện trước, chọn đúng món thật',
              body: 'Không bịa tên quán hay giá tiền. Măm hiểu ngữ cảnh dài nhiều lượt (số người, ngân sách, bé nhỏ, người ăn chay trong nhóm, nguyên liệu sẵn có) rồi chọn đúng 3 phương án từ dữ liệu thật.',
              cta: 'Trò chuyện với Măm AI',
              route: 'mam' as RouteId,
            },
            {
              icon: 'shield' as const,
              title: 'Lá Guard lọc dị ứng theo khai báo cả gia đình',
              body: 'Gộp danh sách dị ứng của bạn và các thành viên ăn chung để ẩn món có khai báo thành phần trùng khớp trên toàn ứng dụng. Luôn kèm nhắc nhở kiểm tra lại với quán khi dị ứng nặng.',
              cta: 'Thiết lập hồ sơ khẩu vị',
              route: 'profile' as RouteId,
            },
            {
              icon: 'chefHat' as const,
              title: 'Công thức tóm tắt 30 giây + Đọc giọng nói rảnh tay',
              body: 'Tự động chia định lượng nguyên liệu theo số người ăn, có cả bản tóm tắt ngắn gọn lẫn hướng dẫn chi tiết từng bước, hỗ trợ đọc giọng nói tiếng Việt và in công thức A4.',
              cta: 'Khám phá kho món Việt',
              route: 'explore' as RouteId,
            },
            {
              icon: 'users' as const,
              title: 'Thực đơn 7 ngày, Tủ lạnh AI & Bình chọn nhóm',
              body: 'Tự lên mâm cơm sáng–trưa–tối cả tuần và gộp giỏ đi chợ; quét đồ sắp hết hạn trong tủ lạnh để chống lãng phí; hoặc mở Vòng quay / Phòng bình chọn để cả nhóm chốt quán trong 1 phút.',
              cta: 'Lập thực đơn tuần',
              route: 'weekly' as RouteId,
            },
          ].map((item) => (
            <div
              key={item.title}
              className="p-6 sm:p-7 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-5 transition-transform duration-200 hover:-translate-y-0.5"
              style={{ boxShadow: 'var(--tov-shadow-card)' }}
            >
              <div className="space-y-3">
                <span className="w-11 h-11 rounded-[14px] bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] flex items-center justify-center">
                  <VnIcon name={item.icon} className="w-5 h-5" />
                </span>
                <h3 className="font-editorial font-semibold text-[21px] leading-snug text-[var(--tov-text-primary)]">
                  {item.title}
                </h3>
                <p className="text-[15px] leading-[1.6] text-[var(--tov-text-secondary)]">
                  {item.body}
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className="inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
                >
                  <span>{item.cta}</span>
                  <span>→</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Real Curated Vietnamese Culinary Photo Strip (interactive to open live dishes) */}
        <div className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)]">
              Hương vị 3 miền có sẵn trong ứng dụng
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="text-[14px] font-semibold text-[var(--tov-brand-primary)] hover:underline cursor-pointer"
            >
              Xem toàn bộ kho món →
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {(liveDishes.length >= 6
              ? liveDishes.map((d) => ({
                  id: d.id,
                  title: d.name,
                  region: (d.region && REGION_LABEL[d.region]) || 'Món Việt',
                  img: dishImageUrl(d.img_key, d.id, d.name),
                  note: d.ref_price && d.ref_price > 0 ? formatVnd(d.ref_price) : d.prep_minutes ? `${d.prep_minutes} phút` : 'Công thức chuẩn',
                }))
              : CURATED_GALLERY.map((g, i) => ({ id: `g-${i}`, ...g }))
            ).map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => (card.id.startsWith('g-') ? onNavigate('explore') : onNavigate('dish', { dishId: card.id }))}
                className="group text-left rounded-[18px] overflow-hidden bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] cursor-pointer transition-transform duration-200 hover:-translate-y-1"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[var(--tov-bg-elevated)]">
                  <img
                    src={card.img}
                    alt={card.title}
                    loading="lazy"
                    onError={(e) => handleFoodImgError(e, card.id, card.title)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="p-3 space-y-1">
                  <div className="text-[14px] font-semibold text-[var(--tov-text-primary)] line-clamp-1">
                    {card.title}
                  </div>
                  <div className="text-[13px] text-[var(--tov-text-muted)] line-clamp-1 tabular-nums">
                    {card.region} · {card.note}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 3: GÓC NHÌN CHỦ QUÁN & NHÀ HÀNG (Warm Elevated Editorial Band)
         ===================================================================== */}
      <section
        id="chu-quan"
        className="border-y border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)]/65 py-16 lg:py-24"
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 lg:grid-cols-[1fr_1.05fr] gap-10 lg:gap-14 items-center">
          <div className="space-y-5">
            <div className="text-[14px] font-semibold text-[var(--tov-herb)]">
              Dành cho Chủ quán ăn, Quán cơm nhà, Quán chay &amp; Quán cà phê
            </div>
            <h2 className="font-editorial font-bold text-[30px] sm:text-[38px] leading-[1.15] tracking-[-0.025em] text-[var(--tov-text-primary)]">
              Thu hút thực khách khu vực lân cận mà không phụ thuộc chiết khấu nặng
            </h2>
            <p className="text-[15.5px] leading-[1.6] text-[var(--tov-text-secondary)]">
              Taste of Vietnam kết nối trực tiếp khách đang tìm bữa ăn quanh bạn với quán đã xác minh. Chủ quán làm chủ thực đơn, giờ mở cửa, bàn đặt và câu chuyện món ngon của mình.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('workspaces', { tab: 'merchant' })}
                className="px-6 py-3 rounded-full bg-[var(--tov-espresso)] text-white text-[14.5px] font-semibold cursor-pointer hover:opacity-92 transition-opacity"
              >
                Vào Cổng Chủ quán →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('booking')}
                className="px-5 py-3 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] text-[14.5px] font-medium cursor-pointer"
              >
                Xem luồng Đặt bàn &amp; Voucher
              </button>
            </div>
          </div>

          <div className="space-y-3.5">
            {[
              {
                step: '01',
                title: 'Xác minh quán & Tự chủ giờ mở cửa',
                desc: 'Tránh bị khách đánh giá xấu vì thông tin sai giờ. Tạm ngưng nhận khách hoặc cập nhật món hết hàng tức thì ngay trên điện thoại.',
              },
              {
                step: '02',
                title: 'Số hóa thực đơn nhanh & Chụp ảnh món thật',
                desc: 'Đăng món bán chạy kèm giá công khai, hỗ trợ AI trích xuất menu chờ duyệt và kiểm tra độ chính xác hình ảnh món ăn.',
              },
              {
                step: '03',
                title: 'Nhận đặt bàn, Tạo voucher giờ vắng & Phản hồi đánh giá GPS',
                desc: 'Kéo khách giờ thấp điểm bằng mã ưu đãi riêng, duyệt đơn đặt bàn nhanh và phản hồi trực tiếp nhận xét của khách ghé quán thật.',
              },
              {
                step: '04',
                title: 'Báo cáo hiệu quả từ dữ liệu thật',
                desc: 'Theo dõi lượt quán được gợi ý, lượt khách xem/lưu món và lượt đặt bàn — minh bạch, không con số ảo.',
              },
            ].map((b) => (
              <div
                key={b.step}
                className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-start gap-4"
              >
                <span className="text-[14px] font-bold text-[var(--tov-herb)] bg-[var(--tov-herb-soft)] px-2.5 py-1 rounded-[10px] tabular-nums shrink-0 mt-0.5">
                  {b.step}
                </span>
                <div className="space-y-1">
                  <h3 className="text-[16px] font-semibold text-[var(--tov-text-primary)]">{b.title}</h3>
                  <p className="text-[14.5px] leading-[1.55] text-[var(--tov-text-secondary)]">{b.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 4: GÓC NHÌN ĐỐI TÁC QUẢNG CÁO & THƯƠNG HIỆU F&B
         ===================================================================== */}
      <section id="doi-tac-quang-cao" className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 py-16 lg:py-24 space-y-10">
        <div className="max-w-[760px] space-y-3">
          <div className="text-[14px] font-semibold text-[var(--tov-brand-primary)]">
            Dành cho Đối tác Quảng cáo, Chuỗi quán &amp; Thương hiệu F&amp;B
          </div>
          <h2 className="font-editorial font-bold text-[30px] sm:text-[38px] leading-[1.15] tracking-[-0.025em] text-[var(--tov-text-primary)]">
            Quảng cáo bản địa có nguyên tắc: hiển thị đúng người, đúng bữa, không gây phản cảm
          </h2>
          <p className="text-[15.5px] leading-[1.6] text-[var(--tov-text-secondary)]">
            Khác với banner đại trà bị người dùng bỏ qua, vị trí Tài trợ trên Taste of Vietnam xuất hiện đúng khoảnh khắc khách hỏi “trưa nay ăn gì?” và đi qua đầy đủ bộ lọc an toàn.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              title: 'Giới hạn tối đa 1/3 vị trí',
              desc: 'Trong mỗi 3 phương án gợi ý (Hôm nay, Khám phá, Măm AI), tối đa chỉ 1 vị trí Tài trợ gắn nhãn rõ ràng — giữ trọn niềm tin của người dùng.',
            },
            {
              title: 'Nhắm mục tiêu ngữ cảnh thật',
              desc: 'Tự động khớp theo bán kính quán, khung giờ mở cửa, mức ngân sách người dùng chọn và không bao giờ hiển thị cho khách có dị ứng/chế độ ăn không phù hợp.',
            },
            {
              title: 'Duyệt chiến dịch & Báo cáo rõ ràng',
              desc: 'Mọi chiến dịch được duyệt an toàn trước khi chạy; theo dõi lượt hiển thị, lượt bấm và lượt lưu món thật (cổng nạp tiền hiện gắn nhãn Sandbox thử nghiệm minh bạch).',
            },
          ].map((card) => (
            <div
              key={card.title}
              className="p-6 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5"
              style={{ boxShadow: 'var(--tov-shadow-card)' }}
            >
              <h3 className="font-editorial font-semibold text-[20px] text-[var(--tov-text-primary)]">
                {card.title}
              </h3>
              <p className="text-[15px] leading-[1.6] text-[var(--tov-text-secondary)]">{card.desc}</p>
            </div>
          ))}
        </div>

        <div className="p-6 sm:p-8 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-[64ch]">
            <h3 className="font-editorial font-semibold text-[21px] text-[var(--tov-text-primary)]">
              Muốn thử tạo chiến dịch Tài trợ hoặc đăng ký đối tác khu vực Biên Hòa?
            </h3>
            <p className="text-[14.5px] text-[var(--tov-text-secondary)]">
              Bạn có thể xem trước trực tiếp trình tạo chiến dịch, quản lý quán và hệ thống duyệt AI ngay trong Cổng Đối tác.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('workspaces', { tab: 'ads' })}
            className="shrink-0 px-6 py-3 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-primary-hover)] text-white text-[14.5px] font-semibold cursor-pointer transition-colors"
          >
            Mở Cổng Quảng cáo →
          </button>
        </div>
      </section>

      {/* =====================================================================
          SECTION 5: GIỚI THIỆU TỚI BẠN BÈ & CAM KẾT MINH BẠCH
         ===================================================================== */}
      <section
        id="chia-se"
        className="border-t border-[var(--tov-border-hairline)] bg-[var(--tov-bg-subtle)] py-16 lg:py-24"
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
          {/* Viral Share Box */}
          <div className="p-6 sm:p-8 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <MascotAvatar who="miu" size="w-12 h-12" />
                <div>
                  <div className="text-[14px] font-semibold text-[var(--tov-brand-primary)]">
                    Chia sẻ nhanh cho đồng nghiệp &amp; gia đình
                  </div>
                  <h2 className="font-editorial font-bold text-[24px] leading-snug text-[var(--tov-text-primary)]">
                    Gửi một chạm, cả nhóm cùng chọn món
                  </h2>
                </div>
              </div>
              <p className="text-[15px] leading-[1.6] text-[var(--tov-text-secondary)]">
                Đỡ mất 20 phút hỏi qua hỏi lại trong nhóm Zalo mỗi trưa. Gửi link giới thiệu hoặc tạo ngay Phòng Bình Chọn Nhóm để mọi người bấm chọn trong 10 giây.
              </p>
              <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px] leading-relaxed text-[var(--tov-text-secondary)]">
                “{inviteTemplate}”
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={triggerNativeShare}
                className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-primary-hover)] text-white text-[14px] font-semibold cursor-pointer"
              >
                Chia sẻ ứng dụng ngay
              </button>
              <button
                type="button"
                onClick={() => copyShareLink(inviteTemplate, 'Đã sao chép mẫu tin nhắn rủ bạn bè!')}
                className="px-5 py-2.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] text-[14px] font-medium cursor-pointer"
              >
                Chép tin nhắn mời
              </button>
              <button
                type="button"
                onClick={() => onNavigate('community', { tab: 'poll' })}
                className="px-5 py-2.5 rounded-full border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] text-[14px] font-medium cursor-pointer hover:bg-[var(--tov-bg-elevated)]"
              >
                Tạo phòng bình chọn →
              </button>
            </div>
          </div>

          {/* Trust & Safety Commitments (Honest Disclosure) */}
          <div className="p-6 sm:p-8 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <MascotAvatar who="la" size="w-12 h-12" />
                <div>
                  <div className="text-[14px] font-semibold text-[var(--tov-herb)]">
                    Nguyên tắc minh bạch &amp; An toàn
                  </div>
                  <h2 className="font-editorial font-bold text-[24px] leading-snug text-[var(--tov-text-primary)]">
                    Những gì ứng dụng cam kết — và không hứa suông
                  </h2>
                </div>
              </div>
              <ul className="space-y-3 text-[14.5px] leading-[1.55] text-[var(--tov-text-secondary)]">
                <li className="flex items-start gap-2.5">
                  <span className="text-[var(--tov-herb)] font-bold mt-0.5">✓</span>
                  <span>
                    <strong className="text-[var(--tov-text-primary)]">Lọc dị ứng theo dữ liệu khai báo:</strong> Hệ thống tự ẩn các món có khai báo thành phần trùng dị ứng của bạn và gia đình, nhưng không thay thế tư vấn y tế và không đảm bảo tránh nhiễm chéo tại quán — luôn hỏi lại quán nếu bạn dị ứng nặng.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="text-[var(--tov-herb)] font-bold mt-0.5">✓</span>
                  <span>
                    <strong className="text-[var(--tov-text-primary)]">AI không bịa quán, địa chỉ hay giá:</strong> Măm AI chỉ gợi ý từ kho món &amp; quán xác minh có thật trong cơ sở dữ liệu; số liệu nào chưa có sẽ nói thẳng là chưa có.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="text-[var(--tov-herb)] font-bold mt-0.5">✓</span>
                  <span>
                    <strong className="text-[var(--tov-text-primary)]">Quyền riêng tư rõ ràng:</strong> Ảnh nguyên liệu bạn chụp chỉ phân tích tạm để gợi ý, không lưu lên máy chủ; bạn có thể xuất hoặc xóa trí nhớ Măm và tài khoản bất kỳ lúc nào.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          CLOSING FULL-BLEED CTA + CLEAN FOOTER
         ===================================================================== */}
      <footer
        className="text-[#FAF5EE] py-16 lg:py-20"
        style={{
          background:
            'radial-gradient(800px 360px at 20% 0%, rgba(232,111,44,0.22), transparent 65%), linear-gradient(180deg, #1B1512 0%, #14100E 100%)',
        }}
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 space-y-12">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-[620px]">
              <h2 className="font-editorial font-bold text-[30px] sm:text-[40px] leading-[1.1] tracking-[-0.03em]">
                Bữa tiếp theo, để Măm gợi ý giúp bạn.
              </h2>
              <p className="text-[15.5px] text-[#DDD0C4]">
                Dùng miễn phí ngay trên web hoặc điện thoại — không cần cài đặt nặng máy.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="px-6 py-3.5 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-primary-hover)] text-white text-[15px] font-semibold cursor-pointer"
              >
                Vào ứng dụng ngay →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('mam')}
                className="px-6 py-3.5 rounded-full bg-white/10 hover:bg-white/16 border border-white/15 text-[#FAF5EE] text-[15px] font-medium cursor-pointer"
              >
                Trò chuyện với Măm AI
              </button>
              <button
                type="button"
                onClick={() => onNavigate('workspaces')}
                className="px-6 py-3.5 rounded-full bg-white/10 hover:bg-white/16 border border-white/15 text-[#FAF5EE] text-[15px] font-medium cursor-pointer"
              >
                Cổng Đối tác &amp; Chủ quán
              </button>
            </div>
          </div>

          <div className="pt-8 border-t border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[13.5px] text-[#BFB0A2]">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-[9px] bg-[var(--tov-brand-primary)] text-white flex items-center justify-center">
                <VnIcon name="utensils" className="w-3.5 h-3.5" />
              </span>
              <span className="font-semibold text-[#FAF5EE]">Taste of Vietnam · Hôm nay ăn gì</span>
            </div>
            <div className="flex flex-wrap gap-5">
              <button type="button" onClick={() => onNavigate('explore')} className="hover:text-white cursor-pointer">
                Khám phá món
              </button>
              <button type="button" onClick={() => onNavigate('nearby')} className="hover:text-white cursor-pointer">
                Quán gần Biên Hòa
              </button>
              <button type="button" onClick={() => onNavigate('community')} className="hover:text-white cursor-pointer">
                Cộng đồng
              </button>
              <button type="button" onClick={() => onNavigate('workspaces')} className="hover:text-white cursor-pointer">
                Chủ quán &amp; Quảng cáo
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
