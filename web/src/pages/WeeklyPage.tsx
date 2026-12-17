import React, { useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost, formatVnd } from '../lib/api';
import { getDishImage, handleFoodImgError } from '../lib/imageMap';
import { shareOrCopy } from '../lib/share';
import { VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';
import { MobileSheet } from '../components/MobileSheet';

interface WeeklyPageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string; prompt?: string }) => void;
}

interface PlanDish {
  dish_id?: string;
  id?: string;
  name: string;
  role?: string;
  role_label?: string;
  pos?: string;
  off?: boolean;
  locked?: boolean;
  img_key?: string;
  calories?: number;
  price_vnd?: number;
  ref_price?: number;
  cost_vnd?: number | null;
  per_serving_vnd?: number | null;
  cost_known?: boolean;
  cost_label?: string | null;
}

interface PlanMeal {
  slot?: string;
  slot_label?: string;
  meal_type?: string;
  title?: string;
  dishes?: PlanDish[];
  dish?: PlanDish;
  cost_vnd?: number;
  calories?: number;
}

interface PlanSlotPosition {
  pos?: string;
  role?: string;
  role_label?: string;
  off?: boolean;
  meal?: PlanDish | null;
}

interface PlanSlot {
  slot?: string;
  slot_label?: string;
  is_tray?: boolean;
  positions?: PlanSlotPosition[];
  cost_vnd?: number;
  calories?: number;
}

interface PlanDay {
  date: string;
  day: string;
  date_label?: string;
  meals?: PlanMeal[] | Record<string, PlanMeal>;
  slots?: PlanSlot[];
}

interface WeeklyPlanRes {
  id?: string | null;
  start_date?: string;
  end_date?: string;
  servings?: number;
  meals_per_day?: number;
  weekly_budget_vnd?: number | null;
  over_budget?: boolean;
  total_cost_vnd?: number;
  total_calories?: number;
  distinct_dishes?: number;
  applied_allergies?: Array<{ tag: string; label: string }>;
  days?: PlanDay[];
}

interface GroceryItem {
  id: string;
  name: string;
  amount?: number;
  unit?: string;
  to_buy_amount?: number;
  to_buy_unit?: string;
  in_fridge?: boolean;
  est_cost_vnd?: number;
  aisle?: string;
  checked?: boolean;
  bought?: boolean;
  extra?: boolean;
}

const SLOT_LABEL: Record<string, string> = {
  breakfast: '🌅 Bữa sáng · Nhanh gọn đầu ngày',
  lunch: 'Bữa trưa · Mâm cơm gia đình',
  dinner: 'Bữa tối · Mâm cơm sum vầy',
  sang: '🌅 Bữa sáng · Nhanh gọn đầu ngày',
  trua: 'Bữa trưa · Mâm cơm gia đình',
  toi: 'Bữa tối · Mâm cơm sum vầy',
};

export function WeeklyPage({ onNavigate }: WeeklyPageProps) {
  const { toast } = useAppUi();
  const [plan, setPlan] = useState<WeeklyPlanRes | null>(null);
  const [groceries, setGroceries] = useState<GroceryItem[]>([]);
  const [dayIdx, setDayIdx] = useState(0);
  const [servings, setServings] = useState<number>(2);
  const [mealsPerDay, setMealsPerDay] = useState<2 | 3>(2);
  const [weeklyBudget, setWeeklyBudget] = useState<number | null>(null);
  const [syncingFridge, setSyncingFridge] = useState(false);
  const [showAllGroceries, setShowAllGroceries] = useState(false);
  const [groupByAisle, setGroupByAisle] = useState(false);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [extraName, setExtraName] = useState('');
  const [lockedSlots, setLockedSlots] = useState<Record<string, boolean>>({});
  const [disabledPos, setDisabledPos] = useState<Record<string, boolean>>({});
  const [swappedDishes, setSwappedDishes] = useState<Record<string, PlanDish>>({});
  const [pickerTarget, setPickerTarget] = useState<{ key: string; slotKey: string; pos?: string } | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerRegion, setPickerRegion] = useState('');
  const [pickerMealFilter, setPickerMealFilter] = useState<'slot' | 'all'>('slot');
  const [pickerOptions, setPickerOptions] = useState<PlanDish[]>([]);
  const [mobileTab, setMobileTab] = useState<'meals' | 'grocery'>('meals');

  const mutateTray = async (
    slotKey: string,
    payload: { action: 'set' | 'suggest' | 'lock' | 'unlock' | 'off' | 'on' | 'add' | 'remove'; pos?: string; dish_id?: string; role?: string },
    successMsg?: string
  ): Promise<boolean> => {
    const date = activeDay?.date;
    if (!date) return false;
    try {
      const updated = await apiPost<WeeklyPlanRes>(
        `/meal-plans/weekly/days/${encodeURIComponent(date)}/meals/${encodeURIComponent(slotKey)}`,
        payload
      );
      if (updated && updated.days) setPlan(updated);
      const g = await apiGet<{ items?: GroceryItem[] }>('/groceries/consolidated').catch(() => null);
      if (g?.items) setGroceries(g.items);
      if (successMsg) toast(successMsg, 'herb');
      return true;
    } catch (e) {
      toast((e as Error).message || 'Không cập nhật được vị trí món trong mâm cơm', 'danger');
      return false;
    }
  };

  const regenerateDay = async (onlySlot?: string) => {
    const date = activeDay?.date;
    if (!date) return;
    setRegenerating(true);
    try {
      const updated = await apiPost<WeeklyPlanRes>(
        `/meal-plans/weekly/days/${encodeURIComponent(date)}/regenerate`,
        onlySlot ? { slot: onlySlot } : {}
      );
      if (updated && updated.days) setPlan(updated);
      const g = await apiGet<{ items?: GroceryItem[] }>('/groceries/consolidated').catch(() => null);
      if (g?.items) setGroceries(g.items);
      toast(
        onlySlot === 'breakfast'
          ? `Đã đổi gợi ý Bữa sáng cho ${activeDay?.day || 'ngày này'}!`
          : `Đã gợi ý lại thực đơn cho ${activeDay?.day || 'ngày này'} (giữ các món đã ghim)!`,
        'herb'
      );
    } catch {
      toast('Không thể đổi lại thực đơn ngày này lúc này', 'espresso');
    } finally {
      setRegenerating(false);
    }
  };

  const ensurePickerOptions = async (reg = pickerRegion, slotOverride?: string, mealMode: 'slot' | 'all' = pickerMealFilter): Promise<PlanDish[]> => {
    try {
      const qs = new URLSearchParams({ limit: '40' });
      if (reg) qs.set('region', reg);
      const effectiveSlot = slotOverride ?? pickerTarget?.slotKey;
      if (mealMode === 'slot' && effectiveSlot && ['breakfast', 'lunch', 'dinner'].includes(effectiveSlot)) {
        qs.set('meal', effectiveSlot);
      } else {
        qs.set('meal', 'all');
      }
      const res = await apiGet<{ items?: PlanDish[]; options?: PlanDish[] }>(`/meal-plans/weekly/options?${qs.toString()}`);
      const list = res.items || res.options || [];
      if (list.length) {
        setPickerOptions(list);
        return list;
      }
    } catch {
      // fallback
    }
    const dRes = await apiGet<{ items?: PlanDish[] }>('/dishes?limit=40').catch(() => ({ items: [] as PlanDish[] }));
    const list = dRes.items || [];
    setPickerOptions(list);
    return list;
  };

  const openDishPicker = async (posKey: string, slotKey: string, pos?: string) => {
    const defaultMode: 'slot' | 'all' = slotKey === 'breakfast' ? 'slot' : 'all';
    setPickerTarget({ key: posKey, slotKey, pos });
    setPickerMealFilter(defaultMode);
    setPickerQuery('');
    await ensurePickerOptions(pickerRegion, slotKey, defaultMode);
  };

  const randomSwapPosition = async (posKey: string, slotKey: string, pos: string | undefined, currentId: string) => {
    if (pos) {
      const ok = await mutateTray(slotKey, { action: 'suggest', pos }, 'Đã đổi món mới & cập nhật danh sách đi chợ!');
      if (ok) {
        setSwappedDishes((prev) => {
          const next = { ...prev };
          delete next[posKey];
          return next;
        });
        return;
      }
    }
    const opts = await ensurePickerOptions();
    const candidates = opts.filter((o) => (o.dish_id || o.id) !== currentId);
    if (!candidates.length) return;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    setSwappedDishes((prev) => ({ ...prev, [posKey]: chosen }));
    toast(`Đã đổi ngẫu nhiên sang "${chosen.name}"`, 'herb');
  };

  const aisleLabelVi = (raw?: string | null) => {
    const k = String(raw || '').trim().toUpperCase();
    const MAP: Record<string, string> = {
      PROTEIN: 'Thịt, Cá & Trứng',
      PRODUCE: 'Rau củ & Trái cây',
      DRY: 'Đồ khô, Bún & Gạo',
      CONDIMENT: 'Gia vị & Nước chấm',
      DAIRY: 'Sữa & Chế phẩm',
      EXTRA: 'Mục bạn thêm',
      OTHER: 'Nguyên liệu khác',
    };
    return MAP[k] || (raw && raw.trim() ? raw.trim() : 'Nguyên liệu khác');
  };

  const copyGroceryList = async () => {
    const remaining = groceries.filter((g) => !(g.checked || g.bought) && !g.in_fridge && (g.to_buy_amount == null || g.to_buy_amount > 0));
    if (!remaining.length) {
      toast('Giỏ đi chợ đã mua đủ hoặc đã có sẵn trong tủ lạnh!', 'herb');
      return;
    }
    const byAisle = new Map<string, GroceryItem[]>();
    remaining.forEach((g) => {
      const lbl = aisleLabelVi(g.aisle);
      byAisle.set(lbl, [...(byAisle.get(lbl) || []), g]);
    });
    const sections = Array.from(byAisle.entries()).map(([aisle, list]) => {
      const lines = list.map((g) => {
        const amt = g.to_buy_amount ?? g.amount;
        const unit = (g.to_buy_unit ?? g.unit ?? '').trim();
        const qtyStr = amt != null && amt > 0 ? `${amt}${unit ? ' ' + unit : ''}` : 'vừa đủ';
        return `  • ${g.name}: ${qtyStr}`;
      });
      return `▸ ${aisle}:\n${lines.join('\n')}`;
    });
    const planExt = plan as (WeeklyPlanRes & { estimated_total_vnd?: number; estimated_budget_vnd?: number }) | null;
    const estVnd = planExt?.estimated_total_vnd ?? planExt?.estimated_budget_vnd ?? null;
    const budgetLine = estVnd ? `\n💰 Dự trù: ~${formatVnd(estVnd)}` : '';
    const fullText = `🛒 Danh sách đi chợ tuần (${servings} người · ${remaining.length} món cần mua)${budgetLine}\n\n${sections.join('\n\n')}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && window.innerWidth < 768) {
        await navigator.share({ title: 'Danh sách đi chợ Taste of Vietnam', text: fullText });
        return;
      }
      await navigator.clipboard.writeText(fullText);
      toast(`Đã chép ${remaining.length} mục cần mua (đã chia nhóm quầy chợ, sẵn gửi Zalo)!`, 'herb');
    } catch {
      toast(`Có ${remaining.length} nguyên liệu cần mua trong danh sách.`, 'espresso');
    }
  };

  const [clearingBought, setClearingBought] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const shareWeeklyPlan = async () => {
    const lines = (days || []).map((d) => {
      const mealNames: string[] = [];
      if (d.slots && d.slots.length > 0) {
        d.slots.forEach((sl) => {
          const names = (sl.positions || []).filter((p) => !p.off && p.meal).map((p) => p.meal?.name).filter(Boolean);
          if (names.length) {
            const slotName = sl.slot === 'breakfast' ? 'Sáng' : sl.slot === 'lunch' ? 'Trưa' : sl.slot === 'dinner' ? 'Tối' : sl.slot;
            mealNames.push(`${slotName}: ${names.join(', ')}`);
          }
        });
      }
      return mealNames.length ? `• ${d.day || d.date}: ${mealNames.join(' | ')}` : null;
    }).filter(Boolean);
    const fullText = `🍱 Thực đơn ${mealsPerDay} bữa/ngày (${servings} người) · Taste of Vietnam:\n${lines.join('\n')}`;
    const res = await shareOrCopy({ title: 'Thực đơn 7 ngày · Taste of Vietnam', text: fullText, copyText: fullText });
    if (res === 'copied') toast('Đã chép thực đơn 7 ngày (sẵn gửi Zalo gia đình)!', 'herb');
    else if (res === 'shared') toast('Đã chia sẻ thực đơn tuần!', 'herb');
  };

  const clearBoughtGroceries = async () => {
    if (clearingBought || boughtCount === 0) return;
    setClearingBought(true);
    try {
      const res = await apiPost<{ items?: GroceryItem[]; cleared_count?: number }>('/groceries/clear-bought', {});
      if (Array.isArray(res.items)) setGroceries(res.items);
      else await loadData();
      toast(`Đã dọn ${res.cleared_count ?? boughtCount} mục đã mua khỏi giỏ đi chợ!`, 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không dọn được mục đã mua lúc này', 'danger');
    } finally {
      setClearingBought(false);
    }
  };

  const addExtraGrocery = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = extraName.trim();
    if (!raw) return;
    // Parse optional trailing quantity+unit, e.g. "Sữa tươi 2 hộp" or "Thịt bò 500g"
    const m = raw.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s*([A-Za-zÀ-ỹ]+)$/);
    const name = m && m[1].trim() ? m[1].trim() : raw;
    const amount = m ? Number(m[2].replace(',', '.')) || 1 : 1;
    const unit = m && m[3] ? m[3].trim() : 'gói';
    setExtraName('');
    try {
      await apiPost('/groceries/items', { name, amount, unit });
      await loadData();
      toast(`Đã thêm "${name}" (${amount} ${unit}) vào giỏ đi chợ`, 'herb');
    } catch (err) {
      setExtraName(raw);
      toast((err as Error).message || 'Không thêm được mục vào giỏ đi chợ', 'danger');
    }
  };

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [p, g] = await Promise.all([
        apiGet<WeeklyPlanRes>('/meal-plans/weekly'),
        apiGet<{ items?: GroceryItem[] }>('/groceries/consolidated').catch(() => ({ items: [] })),
      ]);
      setPlan(p);
      if (p.servings) setServings(p.servings);
      if (p.meals_per_day === 2 || p.meals_per_day === 3) setMealsPerDay(p.meals_per_day);
      setWeeklyBudget(typeof p.weekly_budget_vnd === 'number' && p.weekly_budget_vnd > 0 ? p.weekly_budget_vnd : null);
      setGroceries(g.items || []);
    } catch (err) {
      setLoadError((err as Error).message || 'Không tải được thực đơn tuần lúc này.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRegenerate = async (nextServings?: number, nextMealsPerDay?: 2 | 3, nextBudget?: number | null) => {
    const targetServings = nextServings ?? servings;
    const targetMpd = nextMealsPerDay ?? mealsPerDay;
    const targetBudget = nextBudget !== undefined ? nextBudget : weeklyBudget;
    setServings(targetServings);
    setMealsPerDay(targetMpd);
    setWeeklyBudget(targetBudget);
    setRegenerating(true);
    try {
      const updated = await apiPost<WeeklyPlanRes>('/meal-plans/weekly', {
        servings: targetServings,
        meals_per_day: targetMpd,
        weekly_budget_vnd: targetBudget,
      });
      setSwappedDishes({});
      if (updated && updated.days) {
        setPlan(updated);
        const g = await apiGet<{ items?: GroceryItem[] }>('/groceries/consolidated').catch(() => null);
        if (g?.items) setGroceries(g.items);
      } else {
        await loadData();
      }
      toast(
        targetBudget
          ? `Đã tối ưu thực đơn ${targetMpd} bữa/ngày theo ngân sách ${formatVnd(targetBudget)}!`
          : targetMpd === 3
            ? `Đã bật thực đơn 3 bữa/ngày (Sáng · Trưa · Tối · ${targetServings} người)!`
            : `Đã cập nhật thực đơn 2 bữa/ngày (Trưa · Tối · ${targetServings} người)`,
        'herb'
      );
    } catch {
      // Preview fallback if unauthenticated visitor
      try {
        const preview = await apiGet<WeeklyPlanRes>(
          `/meal-plans/weekly?servings=${targetServings}&meals_per_day=${targetMpd}`
        );
        setPlan(preview);
        toast(`Đang xem thực đơn ${targetMpd === 3 ? '3 bữa (+Sáng)' : '2 bữa'} cho ${targetServings} người`, 'herb');
      } catch (e) {
        toast((e as Error).message || 'Không tạo được thực đơn tuần', 'danger');
      }
    } finally {
      setRegenerating(false);
    }
  };

  const inferFridgePlacement = (item: GroceryItem): { compartment: 'vegetable' | 'chill' | 'door'; expires_in_days: number } => {
    const text = `${item.aisle || ''} ${item.name || ''}`.toLowerCase();
    if (/rau|củ|quả|hành|tỏi|ngò|chanh|ớt|cà chua|dưa|giá|xà lách|nấm|bông cải/.test(text)) {
      return { compartment: 'vegetable', expires_in_days: 4 };
    }
    if (/thịt|bò|heo|gà|vịt|cá|tôm|mực|trứng|đậu hũ|chả|xương|sườn|giò/.test(text)) {
      return { compartment: 'chill', expires_in_days: 3 };
    }
    return { compartment: 'door', expires_in_days: 14 };
  };

  const syncBoughtToFridge = async () => {
    const bought = groceries.filter((g) => g.checked || g.bought);
    if (!bought.length || syncingFridge) return;
    setSyncingFridge(true);
    try {
      const invRes = await apiGet<{ items?: Array<{ name?: string }> }>('/fridge/inventory').catch(() => ({ items: [] }));
      const normName = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
      const existingNames = new Set((invRes.items || []).map((x) => normName(x.name || '')).filter(Boolean));
      const freshItems = bought.filter((g) => !existingNames.has(normName(g.name || '')));
      if (!freshItems.length) {
        toast('Tất cả nguyên liệu đã mua đều đã có sẵn trong Tủ lạnh AI rồi!', 'espresso');
        return;
      }
      const results = await Promise.allSettled(
        freshItems.map((item) => {
          const { compartment, expires_in_days } = inferFridgePlacement(item);
          return apiPost('/fridge/inventory', {
            name: item.name,
            quantity: Number(item.to_buy_amount ?? item.amount ?? 1) || 1,
            unit: String(item.to_buy_unit ?? item.unit ?? 'g').trim() || 'g',
            compartment,
            expires_in_days,
          });
        })
      );
      const added = results.filter((r) => r.status === 'fulfilled').length;
      const skipped = bought.length - freshItems.length;
      if (added > 0) {
        toast(
          skipped > 0
            ? `Đã cất ${added} nguyên liệu mới vào Tủ lạnh AI (bỏ qua ${skipped} mục đã có sẵn)!`
            : `Đã cất ${added}/${bought.length} nguyên liệu đã mua vào Tủ lạnh AI!`,
          'herb'
        );
        await loadData();
      } else {
        toast('Không thể đồng bộ vào Tủ lạnh AI lúc này', 'danger');
      }
    } finally {
      setSyncingFridge(false);
    }
  };

  const deleteExtraGrocery = async (id: string) => {
    try {
      await apiDelete(`/groceries/items/${encodeURIComponent(id)}`);
      setGroceries((prev) => prev.filter((g) => g.id !== id));
      toast('Đã xóa mục khỏi giỏ đi chợ', 'espresso');
    } catch (e) {
      toast((e as Error).message || 'Chỉ xóa được mục bạn tự thêm', 'danger');
    }
  };

  const toggleGrocery = async (item: GroceryItem) => {
    const next = !(item.checked || item.bought);
    setGroceries((prev) =>
      prev.map((g) => (g.id === item.id ? { ...g, checked: next, bought: next } : g))
    );
    try {
      await apiPatch(`/groceries/items/${encodeURIComponent(item.id)}`, { checked: next, bought: next });
    } catch (err) {
      setGroceries((prev) =>
        prev.map((g) => (g.id === item.id ? { ...g, checked: !next, bought: !next } : g))
      );
      toast((err as Error).message || 'Không lưu được trạng thái giỏ đi chợ', 'danger');
    }
  };

  const days = plan?.days || [];
  const activeDay = days[dayIdx] || days[0];

  const activeMeals: Array<{ key: string; label: string; dishes: PlanDish[]; cost?: number }> = [];
  if (activeDay?.slots && activeDay.slots.length > 0) {
    activeDay.slots.forEach((slot, idx) => {
      const list = (slot.positions || []).map((p) => {
        if (p.meal) {
          return {
            ...(p.meal as PlanDish),
            pos: p.pos,
            off: Boolean(p.off),
            locked: Boolean((p.meal as PlanDish)?.locked),
            role: p.role || p.meal?.role,
            role_label: p.role_label || p.meal?.role_label,
          };
        }
        return {
          id: '',
          dish_id: '',
          name: p.off ? 'Đã tắt vị trí này' : 'Chưa chọn món',
          pos: p.pos,
          off: Boolean(p.off),
          locked: false,
          role: p.role,
          role_label: p.role_label,
        };
      });
      activeMeals.push({
        key: slot.slot || String(idx),
        label: SLOT_LABEL[slot.slot || ''] || slot.slot_label || `Bữa ${idx + 1}`,
        dishes: list,
        cost: slot.cost_vnd,
      });
    });
  } else if (activeDay?.meals) {
    if (Array.isArray(activeDay.meals)) {
      activeDay.meals.forEach((m, idx) => {
        const list = m.dishes?.length ? m.dishes : m.dish ? [m.dish] : [];
        activeMeals.push({
          key: m.slot || String(idx),
          label: m.slot_label || SLOT_LABEL[m.slot || m.meal_type || ''] || m.title || `Bữa ${idx + 1}`,
          dishes: list,
          cost: m.cost_vnd,
        });
      });
    } else {
      Object.entries(activeDay.meals).forEach(([k, m]) => {
        if (!m) return;
        const list = m.dishes?.length ? m.dishes : m.dish ? [m.dish] : ((m as unknown as PlanDish).name ? [m as unknown as PlanDish] : []);
        activeMeals.push({
          key: k,
          label: m.slot_label || SLOT_LABEL[k] || k,
          dishes: list,
          cost: m.cost_vnd,
        });
      });
    }
  }

  const inFridgeCount = groceries.filter((g) => g.in_fridge).length;
  const boughtCount = groceries.filter((g) => g.checked || g.bought).length;

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-8 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      {/* Header — Desktop Editorial + Mobile Compact Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 lg:gap-4 pb-3.5 lg:pb-6 border-b border-[var(--tov-border-hairline)]">
        <div className="hidden lg:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            THỰC ĐƠN 7 NGÀY · {plan?.servings || 2} NGƯỜI ĂN
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] tracking-[-0.6px] text-[var(--tov-text-primary)] mt-1">
            Mâm cơm cả tuần, đi chợ một lần
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1.5">
            {plan?.distinct_dishes ?? 0} món không trùng lặp · Tự động trừ nguyên liệu đã có trong tủ lạnh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex shrink-0 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
            {([2, 3] as const).map((mpd) => (
              <button
                key={mpd}
                type="button"
                disabled={regenerating}
                onClick={() => handleRegenerate(servings, mpd)}
                className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  mealsPerDay === mpd
                    ? 'bg-[var(--tov-herb)] text-white shadow-xs'
                    : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
                }`}
              >
                {mpd === 2 ? '2 bữa' : '🌅 3 bữa (+Sáng)'}
              </button>
            ))}
          </div>
          <div className="inline-flex shrink-0 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
            {[2, 4, 6].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setServings(n);
                  handleRegenerate(n);
                }}
                className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  servings === n
                    ? 'bg-[var(--tov-espresso)] text-white'
                    : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
                }`}
              >
                <span>{n}</span>
                <span className="hidden sm:inline"> người</span>
                <span className="sm:hidden">ng</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => handleRegenerate()}
            disabled={regenerating}
            className="flex-1 sm:flex-none justify-center whitespace-nowrap px-3.5 sm:px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[12.5px] font-semibold hover:opacity-95 disabled:opacity-60 transition-opacity inline-flex items-center gap-1.5 cursor-pointer"
          >
            <VnIcon name="sparkles" className="w-3.5 h-3.5" />
            <span>{regenerating ? 'Đang tạo...' : 'Đổi thực đơn'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('fridge')}
            className="shrink-0 whitespace-nowrap px-3.5 sm:px-4 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer"
          >
            Tủ lạnh AI
          </button>
          <button
            type="button"
            onClick={shareWeeklyPlan}
            className="no-print hidden sm:inline-flex shrink-0 whitespace-nowrap px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer"
          >
            🔗 Chia sẻ
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print hidden lg:inline-flex shrink-0 whitespace-nowrap px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer"
          >
            🖨 In
          </button>
        </div>

        {/* Native Mobile Segmented Switch: Meals vs Consolidated Grocery */}
        <div className="lg:hidden grid grid-cols-2 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
          <button
            type="button"
            onClick={() => setMobileTab('meals')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileTab === 'meals' ? 'bg-[var(--tov-espresso)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            🍱 Thực đơn 7 ngày
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('grocery')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileTab === 'grocery' ? 'bg-[var(--tov-herb)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            🛒 Giỏ đi chợ ({boughtCount}/{groceries.length})
          </button>
        </div>
      </div>

      {/* 7-Day Interactive Strip */}
      <div className={`${mobileTab === 'meals' ? 'flex' : 'hidden lg:flex'} mt-4 lg:mt-6 items-center gap-2 overflow-x-auto pb-1 no-scrollbar`}>
        {(days.length ? days : [{ date: '1', day: 'Thứ 2' }]).map((d, i) => {
          const active = i === dayIdx;
          return (
            <button
              key={d.date + i}
              type="button"
              onClick={() => setDayIdx(i)}
              className={`px-4 py-2.5 rounded-[16px] border text-left min-w-[104px] transition-all cursor-pointer shrink-0 ${
                active
                  ? 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-transparent'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
              }`}
            >
              <div className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${active ? 'text-[#E86F3E]' : 'text-[var(--tov-text-muted)]'}`}>
                {d.day}
              </div>
              <div className="text-[13.5px] font-semibold mt-0.5">
                {d.date_label || d.date.slice(5).split('-').reverse().join('/')}
              </div>
            </button>
          );
        })}
      </div>

      {loadError && (
        <div className="mt-4 p-4 rounded-[18px] bg-[var(--tov-danger-soft)] border border-[var(--tov-danger)]/25 flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-[var(--tov-danger)]">{loadError}</span>
          <button
            type="button"
            onClick={loadData}
            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-danger)] text-white text-[12px] font-semibold shrink-0 cursor-pointer"
          >
            ↻ Thử lại
          </button>
        </div>
      )}

      {/* Desktop 2-Col (Left Mâm Cơm 1fr + Right 420px Consolidated Grocery List) */}
      <div className="mt-4 lg:mt-6 grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-5 lg:gap-[32px] items-start">
        {/* Left: Active Day Meals */}
        <div className={`${mobileTab === 'meals' ? 'block' : 'hidden lg:block'} space-y-5`}>
          {/* Herb-Mint Budget & Nutrition Strip + Weekly Budget Target */}
          <div className="p-4 sm:p-5 rounded-[20px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/20 space-y-3.5">
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-herb)]">
                  Dự toán cả tuần
                </div>
                <div className="font-editorial font-semibold text-[14.5px] sm:text-[22px] text-[var(--tov-text-primary)] mt-0.5 tabular-nums truncate">
                  {plan?.total_cost_vnd ? formatVnd(plan.total_cost_vnd) : 'Chưa tính'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-herb)]">
                  Năng lượng tuần
                </div>
                <div className="font-editorial font-semibold text-[14.5px] sm:text-[22px] text-[var(--tov-text-primary)] mt-0.5 tabular-nums truncate">
                  {(plan?.total_calories ?? 0).toLocaleString('vi-VN')} kcal
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-herb)]">
                  Đang sẵn tủ lạnh
                </div>
                <div className="font-editorial font-semibold text-[14.5px] sm:text-[22px] text-[var(--tov-text-primary)] mt-0.5 tabular-nums truncate">
                  {inFridgeCount} món
                </div>
              </div>
            </div>

            {/* Weekly Budget Target Presets & Progress Bar */}
            <div className="pt-3 border-t border-[var(--tov-herb)]/15 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--tov-herb)]">
                  💰 Ngân sách đi chợ tuần
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      [null, 'Tự do'],
                      [500000, '500k'],
                      [1000000, '1 triệu'],
                      [1500000, '1,5 triệu'],
                      [2000000, '2 triệu'],
                    ] as Array<[number | null, string]>
                  ).map(([val, lbl]) => {
                    const on = weeklyBudget === val;
                    return (
                      <button
                        key={String(val)}
                        type="button"
                        disabled={regenerating}
                        onClick={() => handleRegenerate(servings, mealsPerDay, val)}
                        className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                          on
                            ? 'bg-[var(--tov-herb)] text-white'
                            : 'bg-[var(--tov-bg-surface)]/80 text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
              {weeklyBudget && plan?.total_cost_vnd ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11.5px] font-semibold">
                    <span className={plan.over_budget || plan.total_cost_vnd > weeklyBudget ? 'text-[#C2410C] dark:text-[#FDBA74]' : 'text-[var(--tov-herb)]'}>
                      {plan.over_budget || plan.total_cost_vnd > weeklyBudget
                        ? `⚠ Vượt ngân sách ${formatVnd(plan.total_cost_vnd - weeklyBudget)} — bấm đổi món rẻ hơn`
                        : `✓ Tiết kiệm ${formatVnd(weeklyBudget - plan.total_cost_vnd)} so với ngân sách`}
                    </span>
                    <span className="tabular-nums text-[var(--tov-text-secondary)]">
                      {Math.min(100, Math.round((plan.total_cost_vnd / weeklyBudget) * 100))}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--tov-bg-surface)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        plan.over_budget || plan.total_cost_vnd > weeklyBudget ? 'bg-[#EA580C]' : 'bg-[var(--tov-herb)]'
                      }`}
                      style={{ width: `${Math.min(100, Math.round((plan.total_cost_vnd / weeklyBudget) * 100))}%` }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {loading ? (
            <div className="space-y-4">
              {[0, 1].map((i) => (
                <div key={i} className="h-[190px] rounded-[22px] bg-[var(--tov-bg-elevated)] animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {/* 1-Click Breakfast Opt-in Card when currently on 2-meal plan (slim 1-row bar on mobile) */}
              {!activeMeals.some((m) => m.key === 'breakfast' || m.key === 'sang') && (
                <section className="px-4 py-3 sm:p-5 rounded-[18px] sm:rounded-[22px] bg-gradient-to-r from-[#FFF7ED] via-[#FFFBF5] to-[var(--tov-bg-surface)] dark:from-[#291D12] dark:via-[#1B1815] dark:to-[var(--tov-bg-surface)] border border-[#FDBA74]/45 dark:border-[#9A3412]/50 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5 sm:space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#C2410C] dark:text-[#FDBA74]">
                      🌅 Chế độ 2 bữa · Chưa có bữa sáng
                    </div>
                    <h2 className="hidden sm:block font-editorial font-semibold text-[19px] text-[var(--tov-text-primary)]">
                      Thêm lựa chọn Bữa sáng vào thực đơn cả tuần?
                    </h2>
                    <p className="hidden sm:block text-[13px] text-[var(--tov-text-secondary)]">
                      Tự động gợi ý 7 bữa sáng Việt nhanh gọn (Phở, Bún, Bánh mì, Xôi, Cháo...) đã lọc cứng dị ứng Lá Guard và gộp thẳng vào giỏ đi chợ.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={regenerating}
                    onClick={() => handleRegenerate(servings, 3)}
                    className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white text-[12px] sm:text-[13px] font-semibold shrink-0 cursor-pointer transition-colors shadow-xs whitespace-nowrap"
                  >
                    + Bật Bữa sáng
                  </button>
                </section>
              )}

              {activeMeals.map((meal) => {
                const isBreakfast = meal.key === 'breakfast' || meal.key === 'sang';
                return (
              <section
                key={meal.key}
                className={`p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border ${
                  isBreakfast
                    ? 'border-[#FDBA74]/55 dark:border-[#9A3412]/60'
                    : 'border-[var(--tov-border-hairline)]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[var(--tov-border-hairline)]">
                  <div>
                    <div className={`text-[11px] font-semibold uppercase tracking-[0.11em] ${isBreakfast ? 'text-[#EA580C] dark:text-[#FDBA74]' : 'text-[var(--tov-brand-primary)]'}`}>
                      {activeDay?.day || 'Hôm nay'}{isBreakfast ? ' · BUỔI SÁNG' : ''}
                    </div>
                    <h2 className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)]">
                      {meal.label}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isBreakfast ? (
                      <>
                        <button
                          type="button"
                          onClick={() => mutateTray(meal.key, { action: 'add', role: 'trang_mieng' }, 'Đã thêm món tráng miệng vào bữa sáng!')}
                          className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[#FFF7ED] dark:bg-[#9A3412]/30 text-[#C2410C] dark:text-[#FDBA74] cursor-pointer hover:opacity-90"
                        >
                          + Tráng miệng
                        </button>
                        <button
                          type="button"
                          disabled={regenerating}
                          onClick={() => regenerateDay('breakfast')}
                          className="px-3 py-1 rounded-full text-[11.5px] font-semibold border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] cursor-pointer"
                        >
                          🔄 Đổi món sáng
                        </button>
                        <button
                          type="button"
                          disabled={regenerating}
                          onClick={() => handleRegenerate(servings, 2)}
                          className="px-2.5 py-1 rounded-full text-[11.5px] font-medium text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] cursor-pointer"
                          title="Chuyển về thực đơn 2 bữa (Trưa & Tối)"
                        >
                          Ẩn bữa sáng
                        </button>
                      </>
                    ) : (
                      <>
                        {([
                          ['rau', '+ Rau'],
                          ['canh', '+ Canh'],
                          ['man', '+ Mặn'],
                        ] as const).map(([roleCode, roleLbl]) => (
                          <button
                            key={roleCode}
                            type="button"
                            onClick={() => mutateTray(meal.key, { action: 'add', role: roleCode }, `Đã thêm vị trí ${roleLbl.replace('+ ', '')} vào mâm cơm!`)}
                            className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] cursor-pointer hover:opacity-90"
                          >
                            {roleLbl}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={regenerating}
                          onClick={() => regenerateDay()}
                          className="px-3 py-1 rounded-full text-[11.5px] font-semibold border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] cursor-pointer"
                        >
                          🔄 Đổi cả ngày
                        </button>
                      </>
                    )}
                    {meal.cost ? (
                      <span className="text-[13px] font-semibold text-[var(--tov-text-secondary)] tabular-nums">
                        ~{formatVnd(meal.cost)}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {meal.dishes.map((origDish, idx) => {
                    const posKey = `${dayIdx}-${meal.key}-${idx}`;
                    const d = swappedDishes[posKey] || origDish;
                    const did = d.dish_id || d.id || '';
                    const isOff = origDish.off !== undefined ? origDish.off : Boolean(disabledPos[posKey]);
                    const isPinned = origDish.locked !== undefined ? origDish.locked : Boolean(lockedSlots[posKey]);
                    return (
                      <div key={posKey} className={`flex flex-col ${isOff ? 'opacity-65' : ''}`}>
                        {!did ? (
                          <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-dashed border-[var(--tov-border-hairline)] flex-1 flex flex-col justify-between gap-2 min-h-[150px]">
                            <div>
                              <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                                {d.role_label || d.role || 'Vị trí món'}
                              </div>
                              <div className="font-semibold text-[14px] text-[var(--tov-text-secondary)] mt-1">
                                {isOff ? 'Đã tạm tắt vị trí này' : 'Chưa có món cho vị trí này'}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5 text-[11.5px] font-semibold">
                              {isOff ? (
                                <button
                                  type="button"
                                  onClick={() => mutateTray(meal.key, { action: 'on', pos: origDish.pos }, 'Đã bật lại vị trí món!')}
                                  className="px-3 py-1.5 rounded-full bg-[var(--tov-herb)] text-white cursor-pointer"
                                >
                                  Bật lại
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openDishPicker(posKey, meal.key, origDish.pos)}
                                  className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white cursor-pointer"
                                >
                                  + Chọn món
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                        <>
                        <button
                          type="button"
                          onClick={() => did && onNavigate('dish', { dishId: did })}
                          className="group text-left cursor-pointer"
                        >
                          <div className="aspect-[16/10] rounded-[16px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                            <img
                              src={getDishImage(d.img_key, did, d.name)}
                              alt={d.name}
                              onError={(e) => handleFoodImgError(e, did, d.name)}
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            />
                          </div>
                          <div className="mt-2 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                            {d.role_label || d.role || 'Món chính'}
                          </div>
                          <div className="font-editorial font-semibold text-[17px] leading-[22px] text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] transition-colors mt-0.5 line-clamp-2">
                            {d.name}
                          </div>
                          <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5 tabular-nums">
                            {d.calories ? `${d.calories} kcal` : 'Cân bằng'} ·{' '}
                            {d.cost_vnd
                              ? formatVnd(d.cost_vnd)
                              : d.per_serving_vnd
                                ? `${formatVnd(d.per_serving_vnd)}/người`
                                : d.price_vnd || d.ref_price
                                  ? formatVnd(d.price_vnd || d.ref_price)
                                  : d.cost_label || 'Đang cập nhật giá'}
                          </div>
                        </button>
                        {/* 4 Tray Controls: Đổi món | Ngẫu nhiên | Ghim | Bỏ (Server-persisted via M11) */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[12px] font-semibold">
                          <button
                            type="button"
                            onClick={() => openDishPicker(posKey, meal.key, origDish.pos)}
                            className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] cursor-pointer"
                          >
                            Đổi món
                          </button>
                          <button
                            type="button"
                            onClick={() => randomSwapPosition(posKey, meal.key, origDish.pos, did)}
                            className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[var(--tov-text-secondary)] cursor-pointer"
                            title="Đổi ngẫu nhiên món an toàn"
                          >
                            Ngẫu nhiên
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const nextLock = !isPinned;
                              const ok = await mutateTray(
                                meal.key,
                                { action: nextLock ? 'lock' : 'unlock', pos: origDish.pos },
                                nextLock ? 'Đã ghim món vào thực đơn' : 'Đã bỏ ghim món'
                              );
                              if (!ok) setLockedSlots((prev) => ({ ...prev, [posKey]: nextLock }));
                            }}
                            className={`px-3 py-1.5 rounded-full border cursor-pointer ${
                              isPinned ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)]' : 'border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)]'
                            }`}
                          >
                            {isPinned ? 'Đã ghim' : 'Ghim'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const nextOff = !isOff;
                              const ok = await mutateTray(
                                meal.key,
                                { action: nextOff ? 'off' : 'on', pos: origDish.pos },
                                nextOff ? 'Đã tắt vị trí món & trừ khỏi danh sách đi chợ' : 'Đã bật lại vị trí món'
                              );
                              if (!ok) setDisabledPos((prev) => ({ ...prev, [posKey]: nextOff }));
                            }}
                            className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[var(--tov-text-muted)] cursor-pointer"
                          >
                            {isOff ? 'Bật' : 'Bỏ'}
                          </button>
                        </div>
                        </>
                        )}
                      </div>
                    );
                  })}
                </div>

              </section>
                );
              })}
            </>
          )}
        </div>

        {/* Bottom Sheet Dish Picker for Swapping a Tray Position */}
        <MobileSheet
          open={Boolean(pickerTarget)}
          onClose={() => setPickerTarget(null)}
          eyebrow="CHỌN MÓN THAY THẾ · ĐÃ LỌC DỊ ỨNG LÁ GUARD"
          title="Đổi món trong mâm cơm"
          maxWidthClass="sm:max-w-[580px]"
        >
          {pickerTarget && (() => {
            const pickerIsBreakfast = pickerTarget.slotKey === 'breakfast' || pickerTarget.slotKey === 'sang';
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {pickerIsBreakfast && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setPickerMealFilter('slot');
                          ensurePickerOptions(pickerRegion, 'breakfast', 'slot');
                        }}
                        className={`px-3 py-1.5 rounded-full text-[12px] border cursor-pointer ${
                          pickerMealFilter === 'slot'
                            ? 'bg-[#EA580C] text-white border-transparent font-semibold'
                            : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                        }`}
                      >
                        🌅 Món sáng
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPickerMealFilter('all');
                          ensurePickerOptions(pickerRegion, 'breakfast', 'all');
                        }}
                        className={`px-3 py-1.5 rounded-full text-[12px] border cursor-pointer ${
                          pickerMealFilter === 'all'
                            ? 'bg-[#EA580C] text-white border-transparent font-semibold'
                            : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                        }`}
                      >
                        Tất cả món
                      </button>
                    </>
                  )}
                  {(
                    [
                      ['', 'Mọi miền'],
                      ['bac', 'Miền Bắc'],
                      ['trung', 'Miền Trung'],
                      ['nam', 'Miền Nam'],
                      ['toan_quoc', 'Toàn quốc'],
                    ] as const
                  ).map(([reg, lbl]) => (
                    <button
                      key={reg || 'all'}
                      type="button"
                      onClick={() => {
                        setPickerRegion(reg);
                        ensurePickerOptions(reg, pickerTarget.slotKey, pickerMealFilter);
                      }}
                      className={`px-3 py-1.5 rounded-full text-[12px] border cursor-pointer ${
                        pickerRegion === reg
                          ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold'
                          : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <input
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder={pickerIsBreakfast ? 'Tìm món sáng (vd: Phở, Bánh mì, Xôi, Cháo, Bún)...' : 'Tìm món thay thế (vd: Cá kho tộ, Canh rau)...'}
                  className="w-full px-4 py-2.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[45dvh] overflow-y-auto pr-0.5">
                  {pickerOptions
                    .filter((opt) => {
                      if (!pickerQuery.trim()) return true;
                      const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
                      return norm(opt.name || '').includes(norm(pickerQuery.trim()));
                    })
                    .slice(0, 16)
                    .map((opt, oi) => (
                      <button
                        key={(opt.id || opt.dish_id || '') + oi}
                        type="button"
                        onClick={async () => {
                          const target = pickerTarget;
                          setPickerTarget(null);
                          const ok = await mutateTray(
                            target.slotKey,
                            { action: 'set', pos: target.pos, dish_id: opt.dish_id || opt.id },
                            `Đã đổi sang "${opt.name}" & cập nhật danh sách đi chợ!`
                          );
                          if (!ok) setSwappedDishes((prev) => ({ ...prev, [target.key]: opt }));
                        }}
                        className="p-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-left text-[13px] flex items-center gap-2.5 cursor-pointer"
                      >
                        <img
                          src={getDishImage(opt.img_key, opt.dish_id || opt.id, opt.name)}
                          alt={opt.name}
                          className="w-11 h-11 rounded-[10px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold truncate">{opt.name}</div>
                          <div className="text-[11.5px] text-[var(--tov-text-muted)] tabular-nums">
                            {opt.calories ? `${opt.calories} kcal` : 'Món Việt an toàn'}
                            {opt.cost_vnd ? ` · ${formatVnd(opt.cost_vnd)}` : ''}
                          </div>
                        </div>
                      </button>
                    ))}
                </div>
              </div>
            );
          })()}
        </MobileSheet>

        {/* Right: Consolidated Grocery Checklist — Matches Figma 12:142 & Mobile M11-S02 */}
        <aside className={`${mobileTab === 'grocery' ? 'block' : 'hidden lg:block'} p-4 sm:p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] lg:sticky lg:top-[96px]`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3.5 border-b border-[var(--tov-border-hairline)]">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                DANH SÁCH ĐI CHỢ GOM CHUNG
              </div>
              <h2 className="font-editorial font-semibold text-[21px] sm:text-[22px] text-[var(--tov-text-primary)] mt-0.5">
                Cần mua tuần này
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setGroupByAisle((v) => !v)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                  groupByAisle
                    ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] border-[var(--tov-herb)]/35'
                    : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                }`}
              >
                {groupByAisle ? '✓ Quầy chợ' : 'Quầy chợ'}
              </button>
              <button
                type="button"
                onClick={copyGroceryList}
                className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-semibold cursor-pointer hover:opacity-85 whitespace-nowrap"
              >
                Sao chép
              </button>
              <span className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] tabular-nums whitespace-nowrap">
                {boughtCount}/{groceries.length}
              </span>
            </div>
          </div>

          <form onSubmit={addExtraGrocery} className="mt-3 flex gap-2">
            <input
              type="text"
              value={extraName}
              onChange={(e) => setExtraName(e.target.value)}
              placeholder="Thêm đồ (vd: Sữa tươi 2 hộp)..."
              className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] text-[var(--tov-text-primary)] focus:outline-none focus:border-[var(--tov-brand-primary)]"
            />
            <button
              type="submit"
              disabled={!extraName.trim()}
              className="shrink-0 whitespace-nowrap px-3.5 py-2 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[12px] font-semibold disabled:opacity-40 cursor-pointer"
            >
              + Thêm
            </button>
          </form>

          <div className="mt-2 divide-y divide-[var(--tov-border-hairline)] lg:max-h-[420px] lg:overflow-y-auto pr-1">
            {groceries.length === 0 ? (
              <p className="py-6 text-[13px] text-[var(--tov-text-muted)] text-center">
                Đang đồng bộ nguyên liệu từ thực đơn tuần...
              </p>
            ) : groupByAisle ? (
              (() => {
                const groups = new Map<string, GroceryItem[]>();
                groceries.forEach((item) => {
                  const key = aisleLabelVi(item.extra ? 'EXTRA' : item.aisle);
                  const list = groups.get(key) || [];
                  list.push(item);
                  groups.set(key, list);
                });
                return Array.from(groups.entries()).map(([aisle, list]) => (
                  <div key={aisle} className="py-2.5 first:pt-1">
                    <div className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-[var(--tov-brand-primary)] mb-1 flex items-center justify-between">
                      <span>{aisle}</span>
                      <span className="text-[var(--tov-text-muted)]">{list.length}</span>
                    </div>
                    <div className="divide-y divide-[var(--tov-border-hairline)]/60">
                      {list.map((item) => {
                        const done = Boolean(item.checked || item.bought);
                        const isCustom = Boolean(item.extra || item.id.startsWith('X-'));
                        return (
                          <div key={item.id} className="w-full py-2 flex items-center justify-between gap-2 group">
                            <button
                              type="button"
                              onClick={() => toggleGrocery(item)}
                              className="flex-1 flex items-center gap-3 min-w-0 text-left cursor-pointer"
                            >
                              <span
                                className={`w-5 h-5 rounded-[6px] border flex items-center justify-center shrink-0 transition-colors ${
                                  done
                                    ? 'bg-[var(--tov-herb)] border-[var(--tov-herb)] text-white'
                                    : 'border-[var(--tov-border-hairline)] group-hover:border-[var(--tov-brand-primary)]'
                                }`}
                              >
                                {done && <VnIcon name="check" className="w-3.5 h-3.5" />}
                              </span>
                              <div className="min-w-0">
                                <div className={`text-[13.5px] font-medium truncate ${done ? 'line-through text-[var(--tov-text-muted)]' : 'text-[var(--tov-text-primary)]'}`}>
                                  {item.name}
                                </div>
                                <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                                  {item.to_buy_amount ?? item.amount} {item.to_buy_unit ?? item.unit}
                                  {item.in_fridge ? ' · Đã có sẵn một phần' : ''}
                                </div>
                              </div>
                            </button>
                            <div className="flex items-center gap-2 shrink-0">
                              {item.est_cost_vnd ? (
                                <span className="text-[12.5px] font-semibold text-[var(--tov-text-secondary)]">
                                  {formatVnd(item.est_cost_vnd)}
                                </span>
                              ) : null}
                              {isCustom && (
                                <button
                                  type="button"
                                  title="Xóa mục tự thêm"
                                  aria-label={`Xóa ${item.name}`}
                                  onClick={() => deleteExtraGrocery(item.id)}
                                  className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[13px] text-[var(--tov-text-muted)] hover:bg-[var(--tov-danger-soft)] hover:text-[var(--tov-danger)] cursor-pointer"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()
            ) : (
              (showAllGroceries ? groceries : groceries.slice(0, 16)).map((item) => {
                const done = Boolean(item.checked || item.bought);
                const isCustom = Boolean(item.extra || item.id.startsWith('X-'));
                return (
                  <div
                    key={item.id}
                    className="w-full py-3 flex items-center justify-between gap-2 group"
                  >
                    <button
                      type="button"
                      onClick={() => toggleGrocery(item)}
                      className="flex-1 flex items-center gap-3 min-w-0 text-left cursor-pointer"
                    >
                      <span
                        className={`w-5 h-5 rounded-[6px] border flex items-center justify-center shrink-0 transition-colors ${
                          done
                            ? 'bg-[var(--tov-herb)] border-[var(--tov-herb)] text-white'
                            : 'border-[var(--tov-border-hairline)] group-hover:border-[var(--tov-brand-primary)]'
                        }`}
                      >
                        {done && <VnIcon name="check" className="w-3.5 h-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`text-[13.5px] font-medium truncate ${
                            done ? 'line-through text-[var(--tov-text-muted)]' : 'text-[var(--tov-text-primary)]'
                          }`}
                        >
                          {item.name}
                        </div>
                        <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                          {item.to_buy_amount ?? item.amount} {item.to_buy_unit ?? item.unit}
                          {item.in_fridge ? ' · Đã có sẵn một phần' : ''}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.est_cost_vnd ? (
                        <span className="text-[12.5px] font-semibold text-[var(--tov-text-secondary)]">
                          {formatVnd(item.est_cost_vnd)}
                        </span>
                      ) : null}
                      {isCustom && (
                        <button
                          type="button"
                          title="Xóa mục tự thêm"
                          aria-label={`Xóa ${item.name}`}
                          onClick={() => deleteExtraGrocery(item.id)}
                          className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[13px] text-[var(--tov-text-muted)] hover:bg-[var(--tov-danger-soft)] hover:text-[var(--tov-danger)] cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {!groupByAisle && groceries.length > 16 && (
            <button
              type="button"
              onClick={() => setShowAllGroceries((v) => !v)}
              className="mt-3 w-full py-2 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
            >
              {showAllGroceries ? 'Thu gọn danh sách' : `Xem tất cả ${groceries.length} nguyên liệu`}
            </button>
          )}
          {boughtCount > 0 && (
            <div className="mt-3 pt-3 border-t border-[var(--tov-border-hairline)] space-y-2">
              <button
                type="button"
                disabled={syncingFridge}
                onClick={syncBoughtToFridge}
                className="w-full py-2.5 px-4 rounded-full bg-[var(--tov-herb)] hover:opacity-95 text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50 transition-opacity"
              >
                {syncingFridge
                  ? 'Đang cất vào Tủ lạnh AI...'
                  : `🧊 Cất ${boughtCount} món đã mua vào Tủ lạnh AI`}
              </button>
              <button
                type="button"
                disabled={clearingBought}
                onClick={clearBoughtGroceries}
                className="w-full py-2 px-4 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] text-[12px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {clearingBought ? 'Đang dọn...' : `✓ Dọn ${boughtCount} mục đã mua`}
              </button>
              <p className="text-[11px] text-[var(--tov-text-muted)] text-center">
                Tự phân ngăn mát / ngăn rau củ / cánh tủ & theo dõi hạn dùng chống lãng phí.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
