import React, { useEffect, useState } from 'react';
import { apiGet, Dish, formatVnd, REGION_LABEL } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { RouteId } from '../components/Shell';

interface SpinPageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string; prompt?: string }) => void;
}

const SLICE_COLORS = [
  '#E8452C',
  '#1F563C',
  '#1E1A17',
  '#D98A3C',
  '#B6461E',
  '#2D6A4F',
  '#3A312A',
  '#E07A48',
];

const DEFAULT_SLICES = [
  'Phở Bò',
  'Cơm Tấm',
  'Bún Bò Huế',
  'Mì Quảng',
  'Bánh Mì',
  'Bún Chả',
  'Canh Chua',
  'Bánh Xèo',
];

export function SpinPage({ onNavigate }: SpinPageProps) {
  const [mode, setMode] = useState<'wheel' | 'blindbox' | 'fortune'>('wheel');
  const [spinFilter, setSpinFilter] = useState<'all' | 'budget' | 'fast' | 'bac' | 'trung' | 'nam'>('all');
  const [allDishes, setAllDishes] = useState<Dish[]>([]);
  const [slices, setSlices] = useState<string[]>(DEFAULT_SLICES);
  const [picked, setPicked] = useState<Dish | null>(null);
  const [recentPicked, setRecentPicked] = useState<Dish[]>([]);
  const [fortuneLine, setFortuneLine] = useState<string>('Trời Biên Hòa mát dịu, một tô nước dùng nóng hổi sẽ làm ấm lòng bữa nay!');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);

  const recordPick = (d: Dish | null) => {
    if (!d) return;
    setPicked(d);
    const id = d.id || d.dish_id;
    setRecentPicked((prev) => [d, ...prev.filter((x) => (x.id || x.dish_id) !== id)].slice(0, 5));
  };

  const pickFortuneText = (
    res: { fortune?: unknown; quote?: unknown; message?: unknown; reasons?: unknown[] },
    d: Dish | null
  ) => {
    for (const v of [res.fortune, res.quote, res.message]) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    if (d?.description) return d.description;
    if (d?.name || d?.dish_name) {
      return `Quẻ hôm nay gọi tên ${d.name || d.dish_name} — hợp khẩu vị và đã lọc cứng dị ứng Lá Guard 100%!`;
    }
    return fortuneLine;
  };

  const openFortune = async () => {
    setSpinning(true);
    try {
      const res = await apiGet<{ picked_dish?: Dish; dish?: Dish; item?: Dish; fortune?: unknown; message?: unknown; quote?: unknown; reasons?: unknown[] }>('/suggestions/fortune');
      const d = res.picked_dish || res.dish || res.item || null;
      if (d) recordPick(d);
      setFortuneLine(pickFortuneText(res, d));
    } catch {
      await openBlindBox();
      return;
    } finally {
      setSpinning(false);
    }
  };

  const openBlindBox = async () => {
    setSpinning(true);
    try {
      const res = await apiGet<{ picked_dish?: Dish; dish?: Dish; item?: Dish; fortune?: unknown; message?: unknown; reasons?: unknown[] }>('/suggestions/blind-box');
      const d = res.picked_dish || res.dish || res.item || null;
      if (d) recordPick(d);
      setFortuneLine(pickFortuneText(res, d));
    } catch {
      const fallback = await apiGet<{ picked_dish?: Dish; dish?: Dish; item?: Dish }>('/suggestions/spin').catch(() => ({ picked_dish: undefined, dish: undefined, item: undefined }));
      const fb = fallback.picked_dish || fallback.dish || fallback.item || null;
      if (fb) {
        recordPick(fb);
        setFortuneLine(pickFortuneText({}, fb));
      }
    } finally {
      setSpinning(false);
    }
  };

  useEffect(() => {
    apiGet<{ items?: Dish[]; dishes?: Dish[] }>('/dishes?limit=50')
      .then((res) => {
        const list = res.items || res.dishes || [];
        setAllDishes(list);
        if (list.length >= 6) {
          setSlices(list.slice(0, 8).map((d) => (d.name || d.dish_name || 'Món Việt').split(' ').slice(0, 3).join(' ')));
          setPicked(list[0]);
        }
      })
      .catch(() => {});
  }, []);

  const filteredPool = allDishes.filter((d) => {
    const price = d.ref_price ?? d.price_vnd ?? 45000;
    const prep = d.recipe_time_min || d.prep_minutes || 25;
    if (spinFilter === 'budget') return price <= 40000;
    if (spinFilter === 'fast') return prep <= 25;
    if (spinFilter === 'bac' || spinFilter === 'trung' || spinFilter === 'nam') return d.region === spinFilter;
    return true;
  });

  useEffect(() => {
    const src = filteredPool.length >= 4 ? filteredPool : allDishes;
    if (src.length >= 4) {
      setSlices(src.slice(0, 8).map((d) => (d.name || d.dish_name || 'Món Việt').split(' ').slice(0, 3).join(' ')));
    }
  }, [spinFilter, allDishes]);

  const handleSpin = async () => {
    if (spinning) return;
    setSpinning(true);
    const extraTurns = 5 * 360 + Math.floor(Math.random() * 360);
    setRotation((prev) => prev + extraTurns);

    try {
      if (spinFilter !== 'all' && filteredPool.length > 0) {
        const chosen = filteredPool[Math.floor(Math.random() * filteredPool.length)];
        setTimeout(() => {
          recordPick(chosen);
          setSpinning(false);
        }, 1700);
        return;
      }
      const res = await apiGet<{ picked_dish?: Dish; dish?: Dish; item?: Dish; items?: Dish[] }>('/suggestions/spin');
      const d = res.picked_dish || res.dish || res.item || res.items?.[0] || null;
      setTimeout(() => {
        if (d) recordPick(d);
        setSpinning(false);
      }, 1700);
    } catch {
      setTimeout(() => setSpinning(false), 1700);
    }
  };

  const count = slices.length;
  const angleStep = 360 / count;

  const describeArc = (idx: number) => {
    const startAngle = (idx * angleStep - 90) * (Math.PI / 180);
    const endAngle = ((idx + 1) * angleStep - 90) * (Math.PI / 180);
    const r = 180;
    const cx = 200;
    const cy = 200;
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`;
  };

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-5 pb-8 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      {/* Header — Matches Figma 26:213 */}
      <div className="pb-6 border-b border-[var(--tov-border-hairline)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            VÒNG QUAY & HỘP MÙ KHẨU VỊ · LỌC CỨNG DỊ ỨNG 100%
          </div>
          <h1 className="font-editorial font-semibold text-[30px] leading-[36px] lg:text-[38px] lg:leading-[44px] tracking-[-0.6px] text-[var(--tov-text-primary)] mt-1">
            Phân vân quá? Để Măm chọn giúp bạn
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1.5">
            Chỉ chọn từ món chính an toàn quanh bạn, không bao giờ gợi ý đồ uống hay món chứa chất dị ứng.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setMode('wheel')}
            className={`px-4 py-2 rounded-full text-[13px] border cursor-pointer ${mode === 'wheel' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
          >
            Vòng quay món
          </button>
          <button
            type="button"
            onClick={() => setMode('blindbox')}
            className={`px-4 py-2 rounded-full text-[13px] border cursor-pointer ${mode === 'blindbox' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
          >
            Hộp mù bất ngờ
          </button>
          <button
            type="button"
            onClick={() => { setMode('fortune'); openFortune(); }}
            className={`px-4 py-2 rounded-full text-[13px] border cursor-pointer ${mode === 'fortune' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
          >
            Quẻ bói món ăn
          </button>
        </div>
      </div>

      {/* Filter Strip before Spinning */}
      <div className="mt-5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ['all', 'Tất cả món'],
            ['budget', 'Dưới 40k'],
            ['fast', 'Nhanh ≤ 25p'],
            ['bac', 'Miền Bắc'],
            ['trung', 'Miền Trung'],
            ['nam', 'Miền Nam'],
          ] as const
        ).map(([fid, lbl]) => (
          <button
            key={fid}
            type="button"
            onClick={() => setSpinFilter(fid)}
            className={`shrink-0 px-3.5 py-1.5 rounded-full text-[12.5px] border transition-colors cursor-pointer ${
              spinFilter === fid
                ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] border-[var(--tov-brand-primary)]/35 font-semibold'
                : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Desktop 2-Col (Left Interactive Wheel + Right Picked Dish Showcase) */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-[1fr_480px] gap-8 lg:gap-[48px] items-center">
        {/* Interactive Editorial Wheel OR Blind Box / Fortune (M3-S03-BOX) */}
        {mode === 'blindbox' || mode === 'fortune' ? (
          <div className="p-8 rounded-[28px] bg-[var(--tov-espresso)] text-[#FFFFFF] text-center space-y-5">
            <MascotAvatar who="mam" size="w-[100px] h-[100px] mx-auto" />
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E86F3E]">
              {mode === 'fortune' ? 'QUẺ BÓI ẨM THỰC HÔM NAY · ĐẠI CÁT' : 'HỘP MÙ KHẨU VỊ · AN TOÀN DỊ ỨNG'}
            </div>
            <div className="font-editorial font-semibold text-[26px] leading-[34px] max-w-[420px] mx-auto">
              “{fortuneLine}”
            </div>
            <button
              type="button"
              disabled={spinning}
              onClick={mode === 'fortune' ? openFortune : openBlindBox}
              className="px-8 py-3.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[14px] font-semibold cursor-pointer"
            >
              {spinning
                ? mode === 'fortune'
                  ? 'Đang gieo quẻ...'
                  : 'Đang mở Hộp Mù...'
                : mode === 'fortune'
                  ? 'Gieo quẻ món khác'
                  : 'Mở Hộp Mù món khác'}
            </button>
          </div>
        ) : (
        <div className="flex flex-col items-center">
          <div className="relative w-[310px] h-[310px] sm:w-[390px] sm:h-[390px] flex items-center justify-center">
            {/* Pointer Triangle */}
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[22px] border-t-[var(--tov-brand-primary)] drop-shadow" />

            <svg
              viewBox="0 0 400 400"
              className="w-full h-full drop-shadow-xl"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: 'transform 1.7s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <circle cx="200" cy="200" r="192" fill="var(--tov-bg-surface)" stroke="var(--tov-border-hairline)" strokeWidth="4" />
              {slices.map((label, i) => {
                const midAngle = i * angleStep + angleStep / 2;
                return (
                  <g key={label + i}>
                    <path d={describeArc(i)} fill={SLICE_COLORS[i % SLICE_COLORS.length]} stroke="#FFFFFF" strokeWidth="2" />
                    <text
                      x="200"
                      y="200"
                      fill="#FFFFFF"
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="Be Vietnam Pro, sans-serif"
                      textAnchor="middle"
                      transform={`rotate(${midAngle - 90}, 200, 200) translate(112, 4)`}
                    >
                      {label.length > 14 ? label.slice(0, 13) + '…' : label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Center Ceramic Măm Hub */}
            <button
              type="button"
              onClick={handleSpin}
              disabled={spinning}
              aria-label="Quay chọn món"
              className="absolute z-10 w-[82px] h-[82px] rounded-full bg-[var(--tov-bg-surface)] border-4 border-[var(--tov-bg-canvas)] shadow-lg flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
            >
              <MascotAvatar who="mam" size="w-[68px] h-[68px]" className="border-0" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleSpin}
            disabled={spinning}
            className="mt-6 px-8 py-3.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[14.5px] font-semibold shadow-sm hover:opacity-95 disabled:opacity-60 transition-opacity inline-flex items-center gap-2 cursor-pointer"
          >
            <VnIcon name="sparkles" className="w-4 h-4" />
            <span>{spinning ? 'Đang quay chọn món...' : 'Quay chọn món ngay'}</span>
          </button>
        </div>
        )}

        {/* Right Picked Dish Editorial Card */}
        <div className="p-6 lg:p-7 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-herb)]">
            KẾT QUẢ VÒNG QUAY
          </div>

          {picked ? (
            <div className="mt-3">
              <div className="aspect-[16/10] rounded-[18px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                <img
                  src={getDishImage(picked.img_key, picked.id || picked.dish_id)}
                  alt={picked.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="mt-4 flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-brand-primary)]">
                <span>{REGION_LABEL[picked.region || ''] || 'Ẩm thực Việt'}</span>
                <span>·</span>
                <span>{picked.prep_minutes || 25} phút</span>
                <span>·</span>
                <span>{formatVnd(picked.ref_price || picked.price_vnd)}</span>
              </div>

              <h2 className="font-editorial font-semibold text-[28px] leading-[34px] text-[var(--tov-text-primary)] mt-1.5">
                {picked.name || picked.dish_name}
              </h2>

              <p className="text-[14px] leading-[22px] text-[var(--tov-text-secondary)] mt-2">
                {picked.reason || picked.description || 'Món ăn hài hòa hương vị truyền thống, phù hợp khẩu vị và ngân sách hôm nay.'}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: picked.id || picked.dish_id })}
                  className="flex-1 py-3 px-5 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[13.5px] font-semibold hover:opacity-95 transition-opacity cursor-pointer"
                >
                  Xem công thức & cách nấu
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('nearby')}
                  className="py-3 px-5 rounded-full border border-[var(--tov-border-hairline)] text-[13.5px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer"
                >
                  Tìm quán gần
                </button>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-[14px] text-[var(--tov-text-muted)]">
              Nhấn nút Quay để Măm chọn giúp bạn một món ngon!
            </div>
          )}

          {recentPicked.length > 1 && (
            <div className="mt-5 pt-4 border-t border-[var(--tov-border-hairline)] space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                Vừa quay ra gần đây
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentPicked.map((d) => {
                  const id = d.id || d.dish_id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPicked(d)}
                      className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-brand-soft)] hover:text-[var(--tov-brand-primary)] text-[12px] font-medium text-[var(--tov-text-secondary)] cursor-pointer transition-colors"
                    >
                      {d.name || d.dish_name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
