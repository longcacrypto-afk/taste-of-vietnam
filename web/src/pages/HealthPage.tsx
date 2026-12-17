import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPatch, apiPost, apiPut, Dish } from '../lib/api';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';

interface HealthPageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}

interface HistoryEntry {
  dish_id?: string;
  dish_name?: string;
  name?: string;
  eaten_at?: string;
  at?: string;
  created_at?: string;
  calories?: number;
  slot?: string;
  is_demo?: boolean;
}

function localDayKey(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const VN_DAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export function HealthPage({ onNavigate }: HealthPageProps) {
  const { toast } = useAppUi();
  const [targetKcal, setTargetKcal] = useState(1850);
  const [lowGi, setLowGi] = useState(true);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [catalog, setCatalog] = useState<Dish[]>([]);
  const [quickDishId, setQuickDishId] = useState('');
  const [quickSlot, setQuickSlot] = useState('Bữa trưa hôm nay');
  const [savingGoal, setSavingGoal] = useState(false);

  // Real M19 Body Profile (Mifflin-St Jeor BMR/TDEE)
  const [sex, setSex] = useState<'male' | 'female'>('male');
  const [age, setAge] = useState('30');
  const [heightCm, setHeightCm] = useState('170');
  const [weightKg, setWeightKg] = useState('65');
  const [bodyGoal, setBodyGoal] = useState<'cut' | 'maintain' | 'bulk'>('maintain');
  const [bmr, setBmr] = useState<number | null>(null);
  const [tdee, setTdee] = useState<number | null>(null);
  const [recommendation, setRecommendation] = useState<string | null>(null);
  const [lowGiDishes, setLowGiDishes] = useState<Array<{ dish_id: string; name: string; calories?: number; gi_estimate?: number; gi_note?: string; is_demo?: boolean; tip?: string }>>([]);
  const [serverMacros, setServerMacros] = useState<{
    intake?: { protein?: number; carbs?: number; fat?: number; protein_g?: number; carbs_g?: number; fat_g?: number } | null;
    targets?: { protein?: number; carbs?: number; fat?: number; protein_g?: number; carbs_g?: number; fat_g?: number } | null;
  } | null>(null);
  const [fastCarbWarnings, setFastCarbWarnings] = useState<Array<string | { dish_id?: string; name?: string; tip?: string }>>([]);
  const [syncSteps, setSyncSteps] = useState<string>('5000');
  const [syncBurnKcal, setSyncBurnKcal] = useState<string>('220');
  const [syncSource, setSyncSource] = useState<'manual' | 'apple_health' | 'google_fit'>('manual');
  const [waterMl, setWaterMl] = useState<number>(0);
  const [waterTargetMl, setWaterTargetMl] = useState<number>(2000);
  const [waterBusy, setWaterBusy] = useState(false);
  const [mobileTab, setMobileTab] = useState<'today' | 'log' | 'body'>('today');
  const [initialLoading, setInitialLoading] = useState(true);

  const updateWater = async (deltaMl: number) => {
    if (waterBusy) return;
    setWaterBusy(true);
    try {
      const res = await apiPost<{ ml: number; target_ml: number }>('/health/water', { delta_ml: deltaMl });
      setWaterMl(res.ml);
      setWaterTargetMl(res.target_ml || 2000);
      toast(deltaMl > 0 ? `💧 +${deltaMl}ml nước (${res.ml}/${res.target_ml}ml hôm nay)` : `Đã điều chỉnh còn ${res.ml}ml`, 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không cập nhật được lượng nước', 'danger');
    } finally {
      setWaterBusy(false);
    }
  };

  const loadNutrition = async () => {
    try {
      const [h, prof] = await Promise.all([
        apiGet<{
          target_calories_daily?: number;
          daily_calorie_target?: number;
          bmr?: number | null;
          tdee?: number | null;
          recommendation?: string;
          low_gi?: boolean;
          blood_sugar_support?: boolean;
          low_gi_dishes?: Array<{ dish_id: string; name: string; calories?: number; gi_estimate?: number; gi_note?: string; is_demo?: boolean; tip?: string }>;
          intake_today_macros_g?: { protein?: number; carbs?: number; fat?: number; protein_g?: number; carbs_g?: number; fat_g?: number } | null;
          macro_targets_g?: { protein?: number; carbs?: number; fat?: number; protein_g?: number; carbs_g?: number; fat_g?: number } | null;
          fast_carb_warnings?: Array<string | { dish_id?: string; name?: string; tip?: string }>;
          water_today_ml?: number;
          water_target_ml?: number;
          body_profile?: { sex?: 'male' | 'female'; age?: number; height_cm?: number; weight_kg?: number; goal?: 'cut' | 'maintain' | 'bulk'; low_gi?: boolean; target_calories_daily?: number | null } | null;
        }>('/health/nutrition-profile'),
        apiGet<{ kcal_goal?: number }>('/me/profile').catch((): { kcal_goal?: number } => ({})),
      ]);
      const goalVal = h.target_calories_daily || h.daily_calorie_target || prof.kcal_goal;
      if (goalVal) setTargetKcal(goalVal);
      if (typeof h.water_today_ml === 'number') setWaterMl(h.water_today_ml);
      if (typeof h.water_target_ml === 'number') setWaterTargetMl(h.water_target_ml);
      setBmr(h.bmr ?? null);
      setTdee(h.tdee ?? null);
      if (h.recommendation) setRecommendation(h.recommendation);
      if (Array.isArray(h.low_gi_dishes)) setLowGiDishes(h.low_gi_dishes);
      if (h.intake_today_macros_g || h.macro_targets_g) {
        setServerMacros({ intake: h.intake_today_macros_g, targets: h.macro_targets_g });
      }
      if (Array.isArray(h.fast_carb_warnings)) setFastCarbWarnings(h.fast_carb_warnings);
      const bp = h.body_profile;
      if (bp) {
        if (bp.sex === 'male' || bp.sex === 'female') setSex(bp.sex);
        if (bp.age) setAge(String(bp.age));
        if (bp.height_cm) setHeightCm(String(bp.height_cm));
        if (bp.weight_kg) setWeightKg(String(bp.weight_kg));
        if (bp.goal) setBodyGoal(bp.goal);
        if (typeof bp.low_gi === 'boolean') setLowGi(bp.low_gi);
      } else if (typeof h.blood_sugar_support === 'boolean') {
        setLowGi(h.blood_sugar_support);
      }
    } catch {
      // keep defaults
    } finally {
      setInitialLoading(false);
    }
  };

  useEffect(() => {
    loadNutrition();
    apiGet<{ items?: HistoryEntry[]; history?: HistoryEntry[] }>('/me/eating-history')
      .then((r) => setHistory(r.items || r.history || []))
      .catch(() => {});
    apiGet<{ items?: Dish[] }>('/dishes?limit=100')
      .then((r) => {
        const list = r.items || [];
        setCatalog(list);
        if (list[0]) setQuickDishId(list[0].dish_id || list[0].id);
      })
      .catch(() => {});
  }, []);

  const saveBodyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGoal(true);
    try {
      await apiPut('/health/profile', {
        sex,
        age: Number(age),
        height_cm: Number(heightCm),
        weight_kg: Number(weightKg),
        goal: bodyGoal,
        low_gi: lowGi,
      });
      await loadNutrition();
      toast('Đã tính lại BMR & TDEE thực tế theo công thức Mifflin-St Jeor!', 'herb');
    } catch (err) {
      toast((err as Error).message || 'Chỉ số cơ thể chưa hợp lệ', 'espresso');
    } finally {
      setSavingGoal(false);
    }
  };

  const dishKcalById = useMemo(() => {
    const map = new Map<string, number>();
    catalog.forEach((d) => {
      const id = d.dish_id || d.id;
      if (id && d.calories) map.set(id, d.calories);
    });
    return map;
  }, [catalog]);

  const entryKcal = (item: HistoryEntry) =>
    item.calories || (item.dish_id ? dishKcalById.get(item.dish_id) || 0 : 0);

  const todayKey = localDayKey();

  // Compute today's consumed kcal strictly from real entries recorded today
  const consumed = useMemo(() => {
    return history
      .filter((item) => localDayKey(item.eaten_at || item.at || item.created_at) === todayKey)
      .reduce((sum, item) => sum + entryKcal(item), 0);
  }, [history, todayKey, dishKcalById]);

  const pct = Math.min(100, Math.round((consumed / Math.max(1000, targetKcal)) * 100));

  // Prefer real M19 backend macro_targets_g & intake_today_macros_g ({ protein, carbs, fat })
  const macros = useMemo(() => {
    const tObj = serverMacros?.targets;
    const iObj = serverMacros?.intake;
    const pGoal = tObj?.protein ?? tObj?.protein_g ?? Math.round((targetKcal * 0.3) / 4);
    const cGoal = tObj?.carbs ?? tObj?.carbs_g ?? Math.round((targetKcal * 0.5) / 4);
    const fGoal = tObj?.fat ?? tObj?.fat_g ?? Math.round((targetKcal * 0.2) / 9);
    const iP = iObj?.protein ?? iObj?.protein_g;
    const iC = iObj?.carbs ?? iObj?.carbs_g;
    const iF = iObj?.fat ?? iObj?.fat_g;
    const hasServerIntake = typeof iP === 'number' || typeof iC === 'number' || typeof iF === 'number';
    const ratio = consumed > 0 ? Math.min(1.15, consumed / Math.max(1000, targetKcal)) : 0;
    const pCur = hasServerIntake ? Math.round(iP || 0) : Math.round(pGoal * ratio);
    const cCur = hasServerIntake ? Math.round(iC || 0) : Math.round(cGoal * ratio);
    const fCur = hasServerIntake ? Math.round(iF || 0) : Math.round(fGoal * ratio);
    return [
      { lbl: 'Đạm (Protein) · 30%', val: `${pCur}g / ${pGoal}g`, w: Math.min(100, Math.round((pCur / Math.max(1, pGoal)) * 100)), bar: 'bg-[var(--tov-herb)]' },
      { lbl: lowGi ? 'Tinh bột chậm (Low-GI) · 50%' : 'Tinh bột (Carbs) · 50%', val: `${cCur}g / ${cGoal}g`, w: Math.min(100, Math.round((cCur / Math.max(1, cGoal)) * 100)), bar: 'bg-[var(--tov-brand-primary)]' },
      { lbl: 'Chất béo lành mạnh · 20%', val: `${fCur}g / ${fGoal}g`, w: Math.min(100, Math.round((fCur / Math.max(1, fGoal)) * 100)), bar: 'bg-amber-500 dark:bg-amber-400' },
    ];
  }, [targetKcal, consumed, lowGi, serverMacros]);

  const weekBars = useMemo(() => {
    const byDay = new Map<string, number>();
    history.forEach((h) => {
      const k = localDayKey(h.eaten_at || h.at || h.created_at);
      if (k) byDay.set(k, (byDay.get(k) || 0) + entryKcal(h));
    });
    const out: Array<{ label: string; key: string; kcal: number; isToday: boolean }> = [];
    const now = new Date();
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const key = localDayKey(d.toISOString());
      out.push({
        label: offset === 0 ? 'Nay' : VN_DAY_SHORT[d.getDay()],
        key,
        kcal: byDay.get(key) || 0,
        isToday: offset === 0,
      });
    }
    return out;
  }, [history, dishKcalById]);

  const handleSync = async () => {
    const stepsNum = Math.max(0, Math.round(Number(syncSteps) || 0));
    const burnNum = Math.max(0, Math.round(Number(syncBurnKcal) || 0));
    try {
      const res = await apiPost<{ source_label?: string; daily_steps?: number; active_calories_burned?: number }>(
        '/health/sync',
        { source: syncSource, daily_steps: stepsNum, active_calories_burned: burnNum }
      );
      setSyncMsg(
        `Đã ghi nhận ${(res.daily_steps ?? stepsNum).toLocaleString('vi-VN')} bước chân & tiêu hao ${res.active_calories_burned ?? burnNum} kcal (${res.source_label || 'Nhập tay'}).`
      );
      await loadNutrition();
    } catch (err) {
      setSyncMsg((err as Error).message || 'Không đồng bộ được dữ liệu vận động lúc này.');
    }
  };

  const saveNutritionGoal = async (nextKcal = targetKcal, nextLowGi = lowGi) => {
    setSavingGoal(true);
    try {
      await Promise.all([
        apiPatch('/me/profile', { kcal_goal: nextKcal }),
        apiPut('/health/profile', { low_gi: nextLowGi, target_calories_daily: nextKcal }),
      ]);
      await loadNutrition();
      toast(`Đã lưu mục tiêu ${nextKcal} kcal/ngày (${nextLowGi ? 'Bật Low-GI' : 'Chuẩn'})`, 'herb');
    } catch (err) {
      toast((err as Error).message || `Không lưu được mục tiêu dinh dưỡng lúc này`, 'espresso');
    } finally {
      setSavingGoal(false);
    }
  };

  const logQuickMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    const dish = catalog.find((d) => (d.dish_id || d.id) === quickDishId);
    if (!dish) return;
    const slotCode = /sáng/i.test(quickSlot) ? 'breakfast' : /tối/i.test(quickSlot) ? 'dinner' : /phụ/i.test(quickSlot) ? 'snack' : 'lunch';
    const entry: HistoryEntry = {
      dish_id: dish.dish_id || dish.id,
      dish_name: dish.dish_name || dish.name,
      slot: quickSlot,
      calories: dish.calories || 0,
      eaten_at: new Date().toISOString(),
    };
    try {
      await apiPost('/suggestions/feedback', { dish_id: entry.dish_id, action: 'eaten', meal_slot: slotCode });
      setHistory((prev) => [entry, ...prev]);
      await loadNutrition();
      toast(`Đã ghi nhận "${entry.dish_name}" (${quickSlot}${entry.calories ? ` · +${entry.calories} kcal` : ''}) vào nhật ký hôm nay`, 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không ghi nhận được bữa ăn lúc này', 'danger');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-12 lg:px-10 xl:px-12 lg:py-8 space-y-4 lg:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 lg:gap-4 pb-3.5 lg:pb-6 border-b border-[var(--tov-border-hairline)]">
        <div className="hidden lg:block">
          <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
            SỨC KHỎE · MACRO RING · CHẾ ĐỘ LOW-GI
          </div>
          <h1 className="font-editorial text-[34px] leading-tight text-[var(--tov-text-primary)] mt-1">
            Dinh dưỡng & Lịch sử bữa ăn
          </h1>
          <p className="text-[13.5px] text-[var(--tov-text-muted)] mt-1">
            Cân bằng Đạm, Tinh bột chậm và Chất béo tốt cho mâm cơm Việt hằng ngày.
          </p>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
          <button
            type="button"
            onClick={() => onNavigate('weekly')}
            className="flex-1 sm:flex-none justify-center whitespace-nowrap px-3.5 sm:px-4 py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] text-[12px] sm:text-[12.5px] font-semibold cursor-pointer"
          >
            Thực đơn Low-GI →
          </button>
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                setMobileTab('body');
              } else {
                handleSync();
              }
            }}
            className="flex-1 sm:flex-none justify-center whitespace-nowrap px-3.5 sm:px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12px] sm:text-[12.5px] font-semibold cursor-pointer"
          >
            <span className="lg:hidden">⌚ Đồng bộ bước đi</span>
            <span className="hidden lg:inline">Apple Health (Sandbox)</span>
          </button>
        </div>

        {/* Native Mobile 3-Tab Switch */}
        <div className="lg:hidden grid grid-cols-3 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] w-full">
          {(
            [
              ['today', '📊 Hôm nay'],
              ['log', `🍽 Nhật ký (${history.length})`],
              ['body', '⚖ BMR & GI'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMobileTab(id)}
              className={`py-2 px-1 rounded-full text-[11.5px] sm:text-[12px] font-semibold cursor-pointer transition-colors truncate ${
                mobileTab === id ? 'bg-[var(--tov-espresso)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {syncMsg && (
        <div className="p-4 rounded-[16px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] font-medium">
          {syncMsg}
        </div>
      )}

      {initialLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6">
          <div className="h-[340px] rounded-[24px] bg-[var(--tov-bg-elevated)] animate-pulse" />
          <div className="h-[340px] rounded-[24px] bg-[var(--tov-bg-elevated)] animate-pulse" />
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 items-start">
        {/* Left: Macro Ring + Editable Kcal Goal + 7-Day Trend + Low-GI */}
        <section className={`${mobileTab === 'today' || mobileTab === 'body' ? 'block' : 'hidden lg:block'} space-y-5`}>
          <div className="p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5 lg:space-y-6">
            <div className={`${mobileTab === 'today' ? 'grid' : 'hidden lg:grid'} grid-cols-1 sm:grid-cols-[170px_1fr] gap-6 items-center`}>
              <div className="relative w-[156px] h-[156px] mx-auto flex items-center justify-center">
                <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                  <circle cx="60" cy="60" r="50" fill="none" stroke="var(--tov-bg-elevated)" strokeWidth="10" />
                  <circle
                    cx="60"
                    cy="60"
                    r="50"
                    fill="none"
                    stroke="var(--tov-herb)"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.round(3.14 * pct)} 314`}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-editorial font-bold text-[26px] leading-none text-[var(--tov-text-primary)] tabular-nums">
                    {consumed}
                  </span>
                  <span className="text-[11px] text-[var(--tov-text-muted)] mt-1 tabular-nums">
                    / {targetKcal} kcal
                  </span>
                  <span className="text-[10.5px] font-bold text-[var(--tov-herb)] mt-0.5">{pct}%</span>
                </div>
              </div>

              <div className="space-y-3.5">
                {macros.map((m) => (
                  <div key={m.lbl}>
                    <div className="flex justify-between text-[13px]">
                      <span className="font-semibold text-[var(--tov-text-primary)]">{m.lbl}</span>
                      <span className="text-[var(--tov-text-muted)] tabular-nums">{m.val}</span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                      <div className={`h-full rounded-full transition-all ${m.bar}`} style={{ width: `${m.w}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Interactive Kcal Goal Control (M1-S09-C) + Body Profile BMR/TDEE (M19-S01) */}
            <div className={`${mobileTab === 'today' ? 'pt-4 border-t border-[var(--tov-border-hairline)]' : 'lg:pt-4 lg:border-t lg:border-[var(--tov-border-hairline)]'} space-y-4`}>
              <div className={`${mobileTab === 'today' ? 'flex' : 'hidden lg:flex'} flex-col sm:flex-row sm:items-center justify-between gap-3`}>
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-semibold text-[var(--tov-text-primary)]">Mục tiêu năng lượng mỗi ngày</span>
                    <strong className="text-[var(--tov-brand-primary)] tabular-nums">{targetKcal} kcal</strong>
                  </div>
                  <input
                    type="range"
                    min={1200}
                    max={3200}
                    step={50}
                    value={targetKcal}
                    onChange={(e) => setTargetKcal(Number(e.target.value))}
                    className="w-full accent-[var(--tov-brand-primary)] cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingGoal}
                  onClick={() => saveNutritionGoal(targetKcal, lowGi)}
                  className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {savingGoal ? 'Đang lưu...' : 'Lưu mục tiêu'}
                </button>
              </div>

              {/* Daily Water Hydration Tracker (M19 /health/water) */}
              <div className={`${mobileTab === 'today' ? 'block' : 'hidden lg:block'} p-4 rounded-[16px] bg-[#E0F2FE]/60 dark:bg-[#0284C7]/15 border border-[#0284C7]/25 space-y-2.5`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.09em] text-[#0284C7]">
                      💧 UỐNG NƯỚC HÔM NAY
                    </div>
                    <div className="text-[14px] font-bold text-[var(--tov-text-primary)] tabular-nums mt-0.5">
                      {waterMl.toLocaleString('vi-VN')} / {waterTargetMl.toLocaleString('vi-VN')} ml{' '}
                      <span className="text-[12px] font-medium text-[var(--tov-text-muted)]">
                        ({(waterMl / 250).toFixed(1).replace(/\.0$/, '')} ly)
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={waterBusy || waterMl <= 0}
                      onClick={() => updateWater(-250)}
                      className="px-2.5 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer disabled:opacity-40"
                    >
                      -250ml
                    </button>
                    <button
                      type="button"
                      disabled={waterBusy}
                      onClick={() => updateWater(250)}
                      className="px-3 py-1.5 rounded-full bg-[#0284C7] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      +1 ly (250ml)
                    </button>
                    <button
                      type="button"
                      disabled={waterBusy}
                      onClick={() => updateWater(500)}
                      className="px-3 py-1.5 rounded-full bg-[#0369A1] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      +500ml
                    </button>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-white/70 dark:bg-black/25 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0284C7] transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.round((waterMl / Math.max(500, waterTargetMl)) * 100))}%` }}
                  />
                </div>
              </div>

              <form onSubmit={saveBodyProfile} className={`${mobileTab === 'body' ? 'block' : 'hidden lg:block'} p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-herb)]">
                    Tính BMR & TDEE cá nhân (Mifflin-St Jeor)
                  </span>
                  {bmr && tdee && (
                    <span className="text-[12px] font-bold text-[var(--tov-text-primary)] tabular-nums">
                      BMR {bmr} · TDEE {tdee} kcal
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10.5px] font-semibold text-[var(--tov-text-muted)]">Giới tính</span>
                    <select value={sex} onChange={(e) => setSex(e.target.value as 'male' | 'female')} className="w-full px-2.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]">
                      <option value="male">Nam</option>
                      <option value="female">Nữ</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10.5px] font-semibold text-[var(--tov-text-muted)]">Tuổi</span>
                    <input type="number" min={10} max={100} value={age} onChange={(e) => setAge(e.target.value)} placeholder="28" className="w-full px-2.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10.5px] font-semibold text-[var(--tov-text-muted)]">Cao (cm)</span>
                    <input type="number" min={100} max={230} value={heightCm} onChange={(e) => setHeightCm(e.target.value)} placeholder="168" className="w-full px-2.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10.5px] font-semibold text-[var(--tov-text-muted)]">Nặng (kg)</span>
                    <input type="number" min={25} max={300} value={weightKg} onChange={(e) => setWeightKg(e.target.value)} placeholder="62" className="w-full px-2.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                  </label>
                  <label className="block space-y-1 col-span-2 sm:col-span-1">
                    <span className="text-[10.5px] font-semibold text-[var(--tov-text-muted)]">Mục tiêu</span>
                    <select value={bodyGoal} onChange={(e) => setBodyGoal(e.target.value as 'cut' | 'maintain' | 'bulk')} className="w-full px-2.5 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]">
                      <option value="cut">Giảm mỡ</option>
                      <option value="maintain">Giữ cân</option>
                      <option value="bulk">Tăng cơ</option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {recommendation && <span className="text-[12px] text-[var(--tov-text-secondary)]">{recommendation}</span>}
                  <button type="submit" disabled={savingGoal} className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer">
                    Tính BMR / TDEE
                  </button>
                </div>
              </form>
            </div>
          </div>

          {lowGiDishes.length > 0 && (
            <div className={`${mobileTab === 'body' ? 'block' : 'hidden lg:block'} p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3`}>
              <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--tov-herb)]">
                Món Low-GI gợi ý an toàn dị ứng ({lowGiDishes.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {lowGiDishes.slice(0, 4).map((d) => (
                  <button
                    key={d.dish_id}
                    type="button"
                    onClick={() => onNavigate('dish', { dishId: d.dish_id })}
                    className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)] text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[13.5px] text-[var(--tov-text-primary)] truncate">{d.name}</span>
                      {d.gi_estimate && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-bold shrink-0">GI ~{d.gi_estimate}</span>}
                    </div>
                    {d.tip && <p className="text-[11.5px] text-[var(--tov-text-muted)] mt-1 line-clamp-2">{d.tip}</p>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 7-Day Kcal Bar Trend */}
          <div className={`${mobileTab === 'today' ? 'block' : 'hidden lg:block'} p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-editorial text-[19px] text-[var(--tov-text-primary)]">
                  Biểu đồ năng lượng 7 ngày
                </h2>
                <p className="text-[12px] text-[var(--tov-text-muted)]">
                  Dữ liệu thật từ lịch sử ăn uống so với mục tiêu {targetKcal} kcal/ngày
                </p>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-2 items-end h-[126px] pt-4">
              {weekBars.map((bar) => {
                const hPct = bar.kcal > 0 ? Math.min(100, Math.max(12, Math.round((bar.kcal / Math.max(2200, targetKcal * 1.15)) * 100))) : 4;
                return (
                  <div key={bar.key} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[10px] font-semibold text-[var(--tov-text-muted)] tabular-nums">
                      {bar.kcal}
                    </span>
                    <div
                      className={`w-full max-w-[36px] rounded-t-[8px] transition-all ${
                        bar.kcal === 0
                          ? 'bg-[var(--tov-bg-elevated)]'
                          : bar.isToday
                            ? 'bg-[var(--tov-brand-primary)]'
                            : 'bg-[var(--tov-herb)]/75'
                      }`}
                      style={{ height: `${hPct}%` }}
                    />
                    <span
                      className={`text-[11.5px] font-semibold ${
                        bar.isToday ? 'text-[var(--tov-brand-primary)]' : 'text-[var(--tov-text-secondary)]'
                      }`}
                    >
                      {bar.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Low-GI Smart Mode Card */}
          <div className={`${mobileTab === 'body' ? 'flex' : 'hidden lg:flex'} p-5 lg:p-6 rounded-[24px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 flex-col gap-4`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                  CHẾ ĐỘ LOW-GI THÔNG MINH
                </div>
                <h2 className="font-editorial text-[20px] text-[var(--tov-text-primary)] mt-0.5">
                  Ưu tiên gạo lứt, cá đồng, đậu hũ & rau luộc
                </h2>
                <p className="text-[13px] text-[var(--tov-text-secondary)] mt-1">
                  Tự động gợi ý thay cơm trắng bằng bún gạo lứt / khoai lang trong Thực đơn tuần.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !lowGi;
                  setLowGi(next);
                  saveNutritionGoal(targetKcal, next);
                }}
                className={`self-start sm:self-center px-4 py-2 rounded-full text-[12.5px] font-semibold shrink-0 cursor-pointer ${
                  lowGi ? 'bg-[var(--tov-herb)] text-white' : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)]'
                }`}
              >
                {lowGi ? 'Đang bật' : 'Đã tắt'}
              </button>
            </div>
            {fastCarbWarnings.length > 0 && (
              <div className="p-3.5 rounded-[14px] bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] space-y-1">
                <div className="font-bold">Lưu ý tinh bột nhanh hôm nay:</div>
                {fastCarbWarnings.map((w, i) => {
                  const text = typeof w === 'string'
                    ? w
                    : [w?.name, w?.tip].filter(Boolean).join(' — ') || 'Món có chỉ số đường huyết nhanh';
                  return <div key={(typeof w === 'object' && w?.dish_id) || i}>• {text}</div>;
                })}
              </div>
            )}
            <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center gap-2 text-[12px]">
              <span className="font-semibold text-[var(--tov-text-muted)]">Vận động hôm nay:</span>
              <select
                value={syncSource}
                onChange={(e) => setSyncSource(e.target.value as 'manual' | 'apple_health' | 'google_fit')}
                aria-label="Nguồn số liệu vận động"
                className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] font-medium"
              >
                <option value="manual">Nhập tay</option>
                <option value="apple_health">Apple Health (Sandbox)</option>
                <option value="google_fit">Google Fit (Sandbox)</option>
              </select>
              <input
                type="number"
                min={0}
                max={50000}
                value={syncSteps}
                onChange={(e) => setSyncSteps(e.target.value)}
                aria-label="Số bước chân hôm nay"
                className="w-24 px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
              />
              <span className="text-[var(--tov-text-muted)]">bước</span>
              <input
                type="number"
                min={0}
                max={5000}
                value={syncBurnKcal}
                onChange={(e) => setSyncBurnKcal(e.target.value)}
                aria-label="Calo tiêu hao"
                className="w-20 px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
              />
              <span className="text-[var(--tov-text-muted)]">kcal</span>
              <button
                type="button"
                onClick={handleSync}
                className="ml-auto px-3.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer"
              >
                Lưu vận động
              </button>
            </div>
          </div>
        </section>

        {/* Right: Quick Log Meal + Eating History & Anti-Repeat Log */}
        <section className={`${mobileTab === 'log' ? 'block' : 'hidden lg:block'} space-y-5`}>
          <form
            onSubmit={logQuickMeal}
            className="p-5 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3"
          >
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
              GHI NHANH BỮA ĂN HÔM NAY
            </div>
            <h2 className="font-editorial text-[20px] text-[var(--tov-text-primary)]">
              Cập nhật món vừa ăn vào chỉ số calo
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={quickDishId}
                onChange={(e) => setQuickDishId(e.target.value)}
                className="h-[40px] px-3.5 rounded-[12px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
              >
                {catalog.map((d) => {
                  const id = d.dish_id || d.id;
                  return (
                    <option key={id} value={id}>
                      {d.dish_name || d.name}{d.calories ? ` (${Math.round(d.calories)} kcal)` : ''}
                    </option>
                  );
                })}
              </select>
              <select
                value={quickSlot}
                onChange={(e) => setQuickSlot(e.target.value)}
                className="h-[40px] px-3.5 rounded-[12px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
              >
                <option>Bữa sáng hôm nay</option>
                <option>Bữa trưa hôm nay</option>
                <option>Bữa tối hôm nay</option>
                <option>Bữa phụ</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full h-[42px] rounded-[12px] bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-hover)] text-white text-[13.5px] font-semibold cursor-pointer transition-colors"
            >
              + Ghi nhận bữa ăn & tính calo
            </button>
          </form>

          <div className="p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                  LỊCH SỬ ĂN UỐNG · CHỐNG LẶP MÓN 3 NGÀY
                </div>
                <h2 className="font-editorial text-[21px] text-[var(--tov-text-primary)] mt-0.5">
                  Món bạn đã dùng gần đây
                </h2>
              </div>
              <span className="shrink-0 whitespace-nowrap text-[11.5px] font-semibold text-[var(--tov-text-muted)] tabular-nums">
                {history.length} bữa
              </span>
            </div>

            {history.length === 0 ? (
              <div className="py-6 text-center text-[13px] text-[var(--tov-text-muted)]">
                Chưa có bữa ăn nào được ghi nhận. Hãy dùng khung bên trên hoặc bấm "Đã ăn / Đã nấu" ở trang chi tiết món.
              </div>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {history.slice(0, 10).map((h, i) => {
                  const kcalVal = entryKcal(h);
                  const ts = h.eaten_at || h.at || h.created_at;
                  return (
                    <div key={i} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => h.dish_id && onNavigate('dish', { dishId: h.dish_id })}
                          className="text-left font-semibold text-[14px] text-[var(--tov-text-primary)] hover:text-[var(--tov-brand-primary)] truncate block cursor-pointer"
                        >
                          {h.dish_name || h.name}
                        </button>
                        <div className="text-[12px] text-[var(--tov-text-muted)]">
                          {h.slot || (ts ? new Date(ts).toLocaleDateString('vi-VN') : 'Gần đây')}
                        </div>
                      </div>
                      <span className="text-[13px] font-bold text-[var(--tov-herb)] tabular-nums shrink-0">
                        {kcalVal ? `${kcalVal} kcal` : 'Đã ghi'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
      )}
    </div>
  );
}
