import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, Dish, formatVnd, REGION_LABEL } from '../lib/api';
import { dishImageUrl } from '../lib/imageMap';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

export function DishDetailPage({
  dishId,
  onNavigate,
  onBack,
}: {
  dishId: string;
  onNavigate: (r: RouteId) => void;
  onBack?: () => void;
}) {
  const { toast } = useAppUi();
  const [dish, setDish] = useState<Dish | null>(null);
  const [servings, setServings] = useState(2);
  const [saved, setSaved] = useState(false);
  const [loggedMeal, setLoggedMeal] = useState(false);

  async function logEatenOrCooked() {
    setLoggedMeal(true);
    try {
      await apiPost('/suggestions/feedback', { dish_id: dish?.id || dishId, action: 'eaten' });
    } catch {
      // ignore
    }
    toast('Đã ghi nhận món vào lịch sử ăn uống & chỉ số hôm nay!', 'herb');
  }
  const [cookingStep, setCookingStep] = useState<number | null>(null);
  const [timerSec, setTimerSec] = useState<number>(300);
  const [timerRunning, setTimerRunning] = useState(false);
  const [askInput, setAskInput] = useState('');
  const [askReply, setAskReply] = useState<string | null>(null);
  const [askBusy, setAskBusy] = useState(false);

  async function askMamCooking(q: string) {
    const clean = q.trim();
    if (!clean || askBusy) return;
    setAskBusy(true);
    setAskInput('');
    try {
      const res = await apiPost<{ answer?: string; reply?: string }>(
        `/dishes/${encodeURIComponent(dish?.id || dishId)}/recipe/ask`,
        { question: clean, servings }
      );
      setAskReply(res.answer || res.reply || 'Bạn có thể điều chỉnh gia vị nhẹ tay và nếm lại trước khi tắt bếp.');
    } catch {
      setAskReply('Chế độ offline từ công thức: giữ lửa vừa, nêm nhạt cho trẻ nhỏ và giữ nguyên các quy tắc dị ứng Lá Guard.');
    } finally {
      setAskBusy(false);
    }
  }

  useEffect(() => {
    if (!timerRunning || timerSec <= 0) return;
    const t = setInterval(() => setTimerSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [timerRunning, timerSec]);

  useEffect(() => {
    apiGet<Dish>(`/dishes/${encodeURIComponent(dishId || 'DISH-101')}?servings=${servings}`)
      .then((res) => setDish(res))
      .catch(() => undefined);
  }, [dishId, servings]);

  async function toggleSave() {
    setSaved((v) => !v);
    try {
      await apiPost('/me/collections', { dish_id: dish?.id || dishId });
      toast('Đã lưu món vào Bộ sưu tập cá nhân', 'herb');
    } catch {
      // ignore if demo
    }
  }

  const ingredients = dish?.scaled_ingredients?.length
    ? dish.scaled_ingredients
    : [
        { name: 'Bánh phở tươi sợi vừa', quantity: 175 * servings, unit: 'g' },
        { name: 'Thịt bò tái & nạm bò', quantity: 125 * servings, unit: 'g' },
        { name: 'Nước dùng xương ống hầm', quantity: 0.5 * servings, unit: 'lít' },
        { name: 'Gừng, hành tím nướng & quế hồi', quantity: 20 * servings, unit: 'g' },
      ];

  const steps = dish?.steps?.length
    ? dish.steps
    : [
        { step_no: 1, title: 'Nướng gia vị & Đun nước dùng', text: 'Nướng thơm gừng, hành tím, thảo quả rồi thả vào nồi nước dùng xương bò đang sôi lăn tăn.', duration_min: 10 },
        { step_no: 2, title: 'Thái thịt bò & Chần bánh phở', text: 'Thái mỏng thịt bò thăn ngang thớ, chần nhanh bánh phở qua nước sôi trong 15 giây.', duration_min: 5 },
        { step_no: 3, title: 'Xếp tô & Chan nước dùng nóng', text: 'Xếp bánh phở, thịt bò, hành lá, ngò gai và chan ngập nước dùng sôi già.', duration_min: 5 },
      ];

  const prep = dish?.recipe_time_min || dish?.prep_minutes || 25;
  const kcal = Math.round(((dish?.calories || 480) * servings) / 2);

  if (cookingStep !== null) {
    const cur = steps[cookingStep] || steps[0];
    return (
      <div className="max-w-[780px] mx-auto px-5 py-6 lg:py-12 space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setCookingStep(null)}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] cursor-pointer"
          >
            <VnIcon name="arrowLeft" className="w-4 h-4" />
            <span>Thoát chế độ nấu</span>
          </button>
          <span className="text-[12px] font-semibold text-[var(--tov-brand-primary)]">
            Bước {cookingStep + 1} / {steps.length}
          </span>
        </div>

        <div className="flex gap-1.5">
          {steps.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full ${
                i <= cookingStep ? 'bg-[var(--tov-brand-primary)]' : 'bg-[var(--tov-border-hairline)]'
              }`}
            />
          ))}
        </div>

        <div className="p-6 lg:p-10 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
          <div className="flex items-center gap-3">
            <MascotAvatar who="bep" size="w-12 h-12" />
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
                CHẾ ĐỘ NẤU TỪNG BƯỚC · {cur.duration_min || 5} PHÚT
              </div>
              <h2 className="font-editorial font-medium text-[28px] text-[var(--tov-text-primary)]">
                {cur.title}
              </h2>
            </div>
          </div>
          <p className="text-[16px] leading-[28px] text-[var(--tov-text-secondary)]">{cur.text}</p>

          {/* Interactive Live Step Timer (UP-02) */}
          <div className="p-5 rounded-[18px] bg-[var(--tov-espresso)] text-[#FFFFFF] flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#6BD095]">
                BỘ HẸN GIỜ BƯỚC {cookingStep + 1}
              </div>
              <div className="font-editorial font-semibold text-[38px] leading-none tabular-nums mt-1">
                {String(Math.floor(timerSec / 60)).padStart(2, '0')}:{String(timerSec % 60).padStart(2, '0')}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
              >
                {timerRunning ? 'Tạm dừng' : 'Bắt đầu đếm'}
              </button>
              <button
                type="button"
                onClick={() => setTimerSec((s) => s + 60)}
                className="px-4 py-2.5 rounded-full bg-white/10 text-white text-[13px] font-medium cursor-pointer"
              >
                +1 phút
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={cookingStep === 0}
            onClick={() => setCookingStep((s) => Math.max(0, (s ?? 0) - 1))}
            className="px-6 py-3 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13.5px] font-semibold disabled:opacity-40 cursor-pointer"
          >
            ← Bước trước
          </button>
          {cookingStep < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => setCookingStep((s) => (s ?? 0) + 1)}
              className="px-7 py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
            >
              Bước tiếp theo →
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCookingStep(null)}
              className="px-7 py-3 rounded-full bg-[var(--tov-herb)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
            >
              Hoàn thành món ăn ✓
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto lg:px-12 lg:py-8 space-y-4">
      <div className="hidden lg:flex items-center justify-between">
        <button
          type="button"
          onClick={() => (onBack ? onBack() : onNavigate('explore'))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[13px] font-semibold text-[var(--tov-text-primary)] cursor-pointer transition-colors"
        >
          <VnIcon name="arrowLeft" className="w-4 h-4" />
          <span>Quay lại</span>
        </button>
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,640fr)_minmax(0,560fr)] lg:gap-[48px] lg:items-start">
        {/* Left Column: Dish Photo + Mobile Save Pill (Back is sticky in Shell header) */}
        <div className="space-y-5">
          <div className="relative w-full h-[270px] lg:h-[420px] lg:rounded-[22px] overflow-hidden bg-[var(--tov-bg-elevated)]">
            <img
              src={dishImageUrl(dish?.img_key, dish?.id || dishId)}
              alt={dish?.name || 'Món Việt'}
              className="w-full h-full object-cover"
            />
            <div className="lg:hidden absolute top-3.5 right-3.5">
              <button
                type="button"
                onClick={toggleSave}
                className="px-4 h-9 rounded-full bg-[#0F0F12]/65 backdrop-blur-md text-white text-[12px] font-semibold inline-flex items-center gap-1.5"
              >
                <VnIcon name="bookmark" className="w-3.5 h-3.5" />
                <span>{saved ? 'Đã lưu' : 'Lưu món'}</span>
              </button>
            </div>
          </div>

          {/* Desktop Steps Panel on Left below photo OR Right? Keep clean 2-col balance */}
          <div className="hidden lg:block p-6 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial font-medium text-[22px] text-[var(--tov-text-primary)]">
                Các bước thực hiện
              </h3>
              <span className="text-[12px] text-[var(--tov-text-muted)]">{steps.length} bước · {prep} phút</span>
            </div>
            <div className="divide-y divide-[var(--tov-border-hairline)]">
              {steps.map((st, idx) => (
                <div key={idx} className="py-3.5 flex items-start gap-3.5">
                  <span className="w-7 h-7 rounded-full bg-[var(--tov-text-primary)] text-[var(--tov-bg-canvas)] text-[12px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                    {st.step_no || idx + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[14px] text-[var(--tov-text-primary)]">{st.title}</span>
                      <span className="text-[11.5px] text-[var(--tov-text-muted)]">{st.duration_min || 5} phút</span>
                    </div>
                    <p className="text-[13px] leading-[20px] text-[var(--tov-text-secondary)]">{st.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Editorial Story + 3-Col Hairline Meta + Two-Column Ingredient Table */}
        <div className="px-5 py-6 lg:p-0 space-y-6">
          <div className="space-y-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
              {(REGION_LABEL[dish?.region || 'bac'] || 'MÓN VIỆT').toUpperCase()} · CÔNG THỨC CHUẨN VỊ
            </div>
            <div className="flex items-start justify-between gap-3">
              <h1 className="font-editorial font-medium text-[30px] lg:text-[40px] leading-[1.12] text-[var(--tov-text-primary)]">
                {dish?.name || 'Phở Bò Tái Nạm Hà Nội'}
              </h1>
              <button
                type="button"
                onClick={toggleSave}
                className="hidden lg:inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold hover:border-[var(--tov-brand-primary)] cursor-pointer shrink-0"
              >
                <VnIcon name="bookmark" className="w-4 h-4" />
                <span>{saved ? 'Đã lưu' : 'Lưu món'}</span>
              </button>
            </div>
            <p className="text-[14px] leading-[22px] text-[var(--tov-text-secondary)]">
              {dish?.description ||
                'Nước dùng xương ống hầm thanh ngọt tự nhiên, thơm nhẹ hoa hồi và quế chi nướng.'}
            </p>
          </div>

          {/* 3-Column Hairline Metadata Strip — Exact 1:1 figma_mobile_recipe.png */}
          <div className="grid grid-cols-3 py-3.5 border-y border-[var(--tov-border-hairline)]">
            <div>
              <div className="text-[11px] text-[var(--tov-text-muted)]">Thời gian nấu</div>
              <div className="text-[14px] font-semibold text-[var(--tov-text-primary)] mt-0.5">{prep} phút</div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--tov-text-muted)]">Năng lượng</div>
              <div className="text-[14px] font-semibold text-[var(--tov-text-primary)] tabular-nums mt-0.5">
                {kcal} kcal
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--tov-text-muted)]">Chi phí ước tính</div>
              <div className="text-[14px] font-semibold text-[var(--tov-brand-primary)] tabular-nums mt-0.5">
                {formatVnd(dish?.ref_price)}
              </div>
            </div>
          </div>

          {/* Segmented Mode Switch */}
          <div className="grid grid-cols-2 p-1 rounded-full bg-[var(--tov-bg-elevated)]">
            <button
              type="button"
              onClick={() => onNavigate('nearby')}
              className="py-2.5 rounded-full text-[13px] font-medium text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] cursor-pointer"
            >
              Đi ăn · Quán gần
            </button>
            <div className="py-2.5 rounded-full bg-[var(--tov-bg-surface)] text-[13px] font-semibold text-[var(--tov-text-primary)] text-center shadow-xs">
              Tự nấu tại nhà
            </div>
          </div>

          {/* Editorial Two-Column Hairline Ingredient Table — ZERO green bean emojis! */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial font-medium text-[22px] text-[var(--tov-text-primary)]">
                Nguyên liệu
              </h2>
              <div className="inline-flex items-center gap-3 px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => setServings((s) => Math.max(1, s - 1))}
                  className="text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)] cursor-pointer px-1"
                >
                  −
                </button>
                <span className="tabular-nums">{servings} người</span>
                <button
                  type="button"
                  onClick={() => setServings((s) => Math.min(12, s + 1))}
                  className="text-[var(--tov-brand-primary)] cursor-pointer px-1"
                >
                  +
                </button>
              </div>
            </div>

            <div className="divide-y divide-[var(--tov-border-hairline)]">
              {ingredients.map((ing, idx) => (
                <div key={idx} className="py-3 flex items-center justify-between gap-4 text-[14px]">
                  <span className="text-[var(--tov-text-primary)]">{ing.name}</span>
                  <span className="font-medium text-[var(--tov-text-secondary)] tabular-nums shrink-0">
                    {ing.quantity ? `${ing.quantity} ${ing.unit || ''}`.trim() : ing.note || 'Vừa đủ'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Upgraded Self-Cook vs Dine-Out Comparison (UP-01) */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="p-4 rounded-[18px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
                TỰ NẤU ({servings} NGƯỜI)
              </div>
              <div className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5 tabular-nums">
                {formatVnd(Math.round((dish?.ref_price || 45000) * 0.7 * servings))}
              </div>
              <div className="text-[11.5px] text-[var(--tov-herb)] mt-0.5">
                Tiết kiệm ~30% · {prep} phút
              </div>
            </div>
            <div className="p-4 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
                ĐI ĂN QUÁN ({servings} NGƯỜI)
              </div>
              <div className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5 tabular-nums">
                {formatVnd((dish?.ref_price || 45000) * servings)}
              </div>
              <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-0.5">
                Quán xác minh đang mở
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => {
                setTimerSec((steps[0]?.duration_min || 5) * 60);
                setTimerRunning(false);
                setCookingStep(0);
              }}
              className="flex-1 py-3.5 rounded-full bg-[#0F0F12] dark:bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[14px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Bắt đầu nấu từng bước
            </button>
            <button
              type="button"
              onClick={logEatenOrCooked}
              className={`px-5 py-3.5 rounded-full border text-[14px] font-semibold cursor-pointer ${
                loggedMeal
                  ? 'bg-[var(--tov-herb)] text-white border-transparent'
                  : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/25'
              }`}
            >
              {loggedMeal ? '✓ Đã ghi nhận bữa' : 'Đã ăn / Đã nấu'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('booking')}
              className="px-5 py-3.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-primary)] text-[14px] font-semibold cursor-pointer"
            >
              Đặt bàn / Voucher
            </button>
          </div>

          {/* Hỏi Măm khi nấu (M2-S06-ASK) */}
          <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="flex items-center gap-2.5">
              <MascotAvatar who="bep" size="w-9 h-9" />
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                  HỎI MĂM KHI NẤU · HẬU KIỂM DỊ ỨNG
                </div>
                <div className="text-[13.5px] font-semibold text-[var(--tov-text-primary)]">
                  Cần thay nguyên liệu hoặc chỉnh vị?
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Không có thảo quả thay bằng gì?',
                'Giảm mặn cho bé 3 tuổi thế nào?',
                'Nấu bằng nồi áp suất mất mấy phút?',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => askMamCooking(q)}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                askMamCooking(askInput);
              }}
              className="flex gap-2"
            >
              <input
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                placeholder="Hỏi nhanh về công thức này..."
                className="flex-1 px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
              <button
                type="submit"
                disabled={askBusy || !askInput.trim()}
                className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                {askBusy ? 'Đang hỏi...' : 'Hỏi Măm'}
              </button>
            </form>
            {askReply && (
              <div className="p-3.5 rounded-[14px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] leading-relaxed">
                {askReply}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
