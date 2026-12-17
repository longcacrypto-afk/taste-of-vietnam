import React, { useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiGet, apiPost, apiPut, formatVnd } from '../../lib/api';
import { dishImageUrl } from '../../lib/imageMap';
import { compressImageToDataUrl } from '../../lib/imageUpload';
import { useAppUi } from '../../lib/i18n';

interface IngredientRow {
  name: string;
  amount: string;
  unit: string;
}

interface StepRow {
  title: string;
  text: string;
  duration_min: string;
}

interface AllergenState {
  allergen_tags: string[];
  locked: string[];
  because: Record<string, string[]>;
}

const MEAL_SLOT_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'breakfast', label: '🌅 Sáng' },
  { id: 'lunch', label: '☀️ Trưa' },
  { id: 'dinner', label: '🌙 Tối' },
  { id: 'snack', label: '🍡 Ăn vặt' },
  { id: 'late_night', label: '🌃 Đêm' },
];

const ALL_ALLERGENS = Object.keys(ALLERGY_LABEL);

export function AdminRecipeEditorModal({
  dishId,
  dishName,
  onClose,
  onSaved,
}: {
  dishId: string;
  dishName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useAppUi();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [version, setVersion] = useState<number | undefined>(undefined);
  const [name, setName] = useState(dishName);
  const [region, setRegion] = useState('Miền Nam');
  const [refPrice, setRefPrice] = useState('45000');
  const [marketCostBase, setMarketCostBase] = useState('65000');
  const [baseServings, setBaseServings] = useState('2');
  const [calories, setCalories] = useState('450');
  const [prepMinutes, setPrepMinutes] = useState('25');
  const [spiceLevel, setSpiceLevel] = useState('1');
  const [difficulty, setDifficulty] = useState('easy');
  const [mealSlots, setMealSlots] = useState<string[]>(['lunch', 'dinner']);
  const [imgKey, setImgKey] = useState('');
  const [isSoup, setIsSoup] = useState(false);
  const [dietFlags, setDietFlags] = useState<string[]>([]);
  const [weatherFit, setWeatherFit] = useState<string[]>(['any']);
  const [description, setDescription] = useState('');
  const [macros, setMacros] = useState<{ carbs: string; protein: string; fat: string }>({
    carbs: '',
    protein: '',
    fat: '',
  });
  const [ingredients, setIngredients] = useState<IngredientRow[]>([]);
  const [steps, setSteps] = useState<StepRow[]>([]);
  const [allergenState, setAllergenState] = useState<AllergenState>({
    allergen_tags: [],
    locked: [],
    because: {},
  });
  const [addAllergenTag, setAddAllergenTag] = useState('');
  const [reason, setReason] = useState('Cập nhật công thức & định lượng nguyên liệu từ Admin CMS');
  const [autoRepublish, setAutoRepublish] = useState(true);

  const loadRecipe = async () => {
    setLoading(true);
    try {
      const [rec, alg] = await Promise.all([
        apiGet<any>(`/admin/recipes/${encodeURIComponent(dishId)}`),
        apiGet<{ dish?: AllergenState }>(`/admin/dishes/${encodeURIComponent(dishId)}/allergens`).catch(() => ({ dish: undefined })),
      ]);
      setVersion(rec.cms?.version);
      setName(rec.name || dishName);
      setRegion(rec.region || 'Miền Nam');
      setRefPrice(String(rec.ref_price ?? 45000));
      setMarketCostBase(String(rec.market_cost_base ?? 0));
      setBaseServings(String(rec.base_servings ?? 2));
      setCalories(String(rec.calories ?? 450));
      setPrepMinutes(String(rec.prep_minutes ?? 25));
      setSpiceLevel(String(rec.spice_level ?? 1));
      setDifficulty(rec.difficulty || 'easy');
      setMealSlots(Array.isArray(rec.meal_slots) && rec.meal_slots.length ? rec.meal_slots : ['lunch', 'dinner']);
      setImgKey(rec.img_key || '');
      setIsSoup(Boolean(rec.is_soup));
      setDietFlags(Array.isArray(rec.diet_flags) ? rec.diet_flags : []);
      setWeatherFit(Array.isArray(rec.weather_fit) && rec.weather_fit.length ? rec.weather_fit : ['any']);
      setDescription(rec.description || '');
      const m = rec.macros || {};
      setMacros({
        carbs: m.carbs != null ? String(m.carbs) : m.carbs_g != null ? String(m.carbs_g) : '',
        protein: m.protein != null ? String(m.protein) : m.protein_g != null ? String(m.protein_g) : '',
        fat: m.fat != null ? String(m.fat) : m.fat_g != null ? String(m.fat_g) : '',
      });
      setIngredients(
        Array.isArray(rec.ingredients) && rec.ingredients.length
          ? rec.ingredients.map((i: any) => ({
              name: String(i.name || ''),
              amount: String(i.amount ?? 0),
              unit: String(i.unit || 'g'),
            }))
          : [{ name: '', amount: '200', unit: 'g' }]
      );
      setSteps(
        Array.isArray(rec.steps) && rec.steps.length
          ? rec.steps.map((s: any) => ({
              title: String(s.title || ''),
              text: String(s.text || s.title || ''),
              duration_min: String(s.duration_min ?? 5),
            }))
          : [{ title: 'Sơ chế & nấu món', text: '', duration_min: '15' }]
      );
      if (alg?.dish) {
        setAllergenState(alg.dish);
      } else {
        setAllergenState({
          allergen_tags: Array.isArray(rec.allergen_tags) ? rec.allergen_tags : [],
          locked: [],
          because: {},
        });
      }
    } catch (err) {
      toast((err as Error).message || 'Không tải được công thức món', 'danger');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecipe();
  }, [dishId]);

  const toggleSlot = (slot: string) => {
    setMealSlots((prev) => {
      if (prev.includes(slot)) {
        if (prev.length <= 1) return prev; // Backend requires at least 1 meal slot
        return prev.filter((x) => x !== slot);
      }
      return [...prev, slot];
    });
  };

  const handleUpdateAllergens = async (nextTags: string[], note: string) => {
    setSaving(true);
    try {
      await apiPost(`/admin/dishes/${encodeURIComponent(dishId)}/allergens`, {
        allergen_tags: nextTags,
        reason: note,
      });
      const alg = await apiGet<{ dish?: AllergenState }>(`/admin/dishes/${encodeURIComponent(dishId)}/allergens`).catch(() => null);
      if (alg?.dish) setAllergenState(alg.dish);
      toast(note, 'herb');
      onSaved();
    } catch (err) {
      toast((err as Error).message || 'Không cập nhật được thẻ dị ứng', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIngredients = ingredients
      .map((i) => ({
        name: i.name.trim(),
        amount: Math.max(0, Number(i.amount) || 0),
        unit: i.unit.trim() || 'g',
      }))
      .filter((i) => i.name.length > 0);
    const cleanSteps = steps
      .map((s) => ({
        title: s.title.trim() || s.text.trim(),
        text: s.text.trim() || s.title.trim(),
        duration_min: Math.max(0, Math.round(Number(s.duration_min) || 0)),
      }))
      .filter((s) => s.title.length > 0);

    if (!name.trim()) {
      toast('Tên món không được để trống', 'danger');
      return;
    }

    const nextMacros: Record<string, number> = {};
    if (macros.carbs !== '' && Number.isFinite(Number(macros.carbs))) nextMacros.carbs = Math.max(0, Number(macros.carbs));
    if (macros.protein !== '' && Number.isFinite(Number(macros.protein))) nextMacros.protein = Math.max(0, Number(macros.protein));
    if (macros.fat !== '' && Number.isFinite(Number(macros.fat))) nextMacros.fat = Math.max(0, Number(macros.fat));

    setSaving(true);
    try {
      const saved = await apiPut<any>(`/admin/recipes/${encodeURIComponent(dishId)}`, {
        version,
        name: name.trim(),
        region,
        ref_price: Math.max(0, Math.round(Number(refPrice) || 0)),
        market_cost_base: Math.max(0, Math.round(Number(marketCostBase) || 0)),
        base_servings: Math.min(10, Math.max(1, Math.round(Number(baseServings) || 2))),
        calories: Math.max(0, Math.round(Number(calories) || 0)),
        prep_minutes: Math.max(0, Math.round(Number(prepMinutes) || 20)),
        spice_level: Math.min(3, Math.max(0, Math.round(Number(spiceLevel) || 0))),
        difficulty,
        meal_slots: mealSlots,
        img_key: imgKey.trim(),
        is_soup: isSoup,
        diet_flags: dietFlags,
        weather_fit: weatherFit.length ? weatherFit : ['any'],
        ...(imgKey.trim() ? { image_source: { author: 'Admin CMS', url: '', license: 'Ảnh món ăn quản trị tải lên' } } : {}),
        description: description.trim(),
        ingredients: cleanIngredients,
        steps: cleanSteps,
        ...(Object.keys(nextMacros).length > 0 ? { macros: nextMacros } : {}),
        reason: reason.trim() || 'Cập nhật công thức từ Admin CMS',
      });

      if (autoRepublish) {
        const verified = await apiPost<any>(`/admin/dishes/${encodeURIComponent(dishId)}/verify`, {
          version: saved.cms?.version,
          allergen_verified: true,
          diet_verified: true,
          evidence: 'Admin đã kiểm tra công thức, định lượng & thẻ dị ứng Lá Guard',
          reason: 'Xác minh sau khi cập nhật công thức',
        });
        await apiPost<any>(`/admin/dishes/${encodeURIComponent(dishId)}/publish`, {
          version: verified.cms?.version,
          reason: 'Xuất bản công thức đã cập nhật',
        });
        toast(`Đã lưu & xuất bản công thức "${name.trim()}" (${cleanIngredients.length} nguyên liệu, ${cleanSteps.length} bước)!`, 'herb');
      } else {
        toast(`Đã lưu bản nháp công thức "${name.trim()}" (chờ duyệt Bước 1 & 2)`, 'herb');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast((err as Error).message || 'Không lưu được công thức', 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-[920px] max-h-[92dvh] overflow-y-auto rounded-[24px] sm:rounded-[28px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] shadow-2xl p-4 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-7 space-y-5">
        <div className="flex items-start justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-[0.09em] text-[var(--tov-brand-primary)] break-all">
              BIÊN TẬP CÔNG THỨC & ĐỊNH LƯỢNG (PUT /api/v1/admin/recipes/{dishId})
            </div>
            <h2 className="font-editorial font-semibold text-[20px] sm:text-[24px] leading-snug mt-0.5">
              {name || dishName}{' '}
              <span className="text-[12.5px] sm:text-[13px] font-normal text-[var(--tov-text-muted)]">
                ({dishId}{version != null ? ` · v${version}` : ''})
              </span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 whitespace-nowrap px-3 sm:px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] sm:text-[12.5px] font-semibold cursor-pointer"
          >
            ✕ Đóng
          </button>
        </div>

        {loading ? (
          <div className="py-10 text-center text-[13.5px] text-[var(--tov-text-muted)]">Đang tải chi tiết công thức từ CSDL...</div>
        ) : (
          <form onSubmit={handleSave} className="space-y-5">
            {/* Metadata & Pricing */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="sm:col-span-2 text-[11.5px] font-semibold text-[var(--tov-text-muted)] space-y-1">
                <span>Tên món ăn *</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
                />
              </label>
              <label className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] space-y-1">
                <span>Vùng miền</span>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
                >
                  <option value="Miền Bắc">Miền Bắc</option>
                  <option value="Miền Trung">Miền Trung</option>
                  <option value="Miền Nam">Miền Nam</option>
                  <option value="Toàn quốc">Toàn quốc</option>
                </select>
              </label>
              <label className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] space-y-1">
                <span>Độ cay (0–3)</span>
                <select
                  value={spiceLevel}
                  onChange={(e) => setSpiceLevel(e.target.value)}
                  className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
                >
                  <option value="0">0 · Không cay</option>
                  <option value="1">1 · Cay nhẹ</option>
                  <option value="2">2 · Cay vừa</option>
                  <option value="3">3 · Cay nồng</option>
                </select>
              </label>

              <label className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] space-y-1">
                <span>Giá quán / 1 phần (VNĐ)</span>
                <input
                  type="number"
                  min={0}
                  value={refPrice}
                  onChange={(e) => setRefPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
                />
              </label>
              <label className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] space-y-1">
                <span>Tiền đi chợ gốc ({baseServings} người)</span>
                <input
                  type="number"
                  min={0}
                  value={marketCostBase}
                  onChange={(e) => setMarketCostBase(e.target.value)}
                  className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
                />
              </label>
              <label className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] space-y-1">
                <span>Khẩu phần gốc (1–10)</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={baseServings}
                  onChange={(e) => setBaseServings(e.target.value)}
                  className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
                />
              </label>
              <label className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] space-y-1">
                <span>Thời gian nấu (phút) & Calo</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    value={prepMinutes}
                    onChange={(e) => setPrepMinutes(e.target.value)}
                    placeholder="Phút"
                    className="w-full px-2.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={calories}
                    onChange={(e) => setCalories(e.target.value)}
                    placeholder="kcal"
                    className="w-full px-2.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)]"
                  />
                </div>
              </label>
            </div>

            {/* Meal Slots + Nutrition Macros */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                  Khung bữa ăn phù hợp (meal_slots)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MEAL_SLOT_OPTIONS.map((slot) => {
                    const active = mealSlots.includes(slot.id);
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => toggleSlot(slot.id)}
                        className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border cursor-pointer ${
                          active
                            ? 'bg-[var(--tov-brand-primary)] text-white border-transparent'
                            : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                        }`}
                      >
                        {slot.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                  Dinh dưỡng thực tế / 1 phần (g · để trống nếu chưa đo)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="number"
                    min={0}
                    value={macros.carbs}
                    onChange={(e) => setMacros((m) => ({ ...m, carbs: e.target.value }))}
                    placeholder="Tinh bột (g)"
                    className="w-full min-w-0 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={macros.protein}
                    onChange={(e) => setMacros((m) => ({ ...m, protein: e.target.value }))}
                    placeholder="Chất đạm (g)"
                    className="w-full min-w-0 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={macros.fat}
                    onChange={(e) => setMacros((m) => ({ ...m, fat: e.target.value }))}
                    placeholder="Chất béo (g)"
                    className="w-full min-w-0 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                  />
                </div>
              </div>
            </div>

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả hương vị món ăn..."
              className="w-full p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />

            {/* Cover Photo + Diet / Weather / Soup Metadata */}
            <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <img src={dishImageUrl(imgKey, dishId, name)} alt={name} className="w-14 h-14 rounded-[12px] object-cover border border-[var(--tov-border-hairline)] shrink-0" />
                <div className="flex-1 min-w-[200px] space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3 py-1 rounded-full bg-[var(--tov-espresso)] text-white text-[11.5px] font-semibold cursor-pointer">
                      📷 Tải ảnh món mới
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const data_url = await compressImageToDataUrl(file, { maxDim: 960, quality: 0.82 });
                            const res = await apiPost<{ url?: string }>('/admin/media/upload', { data_url, filename: file.name });
                            if (res.url) {
                              setImgKey(res.url);
                              toast('Đã tải ảnh món lên thư viện CSDL!', 'herb');
                            }
                          } catch (err) {
                            toast((err as Error).message || 'Không tải được ảnh', 'danger');
                          }
                        }}
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold cursor-pointer">
                      <input type="checkbox" checked={isSoup} onChange={(e) => setIsSoup(e.target.checked)} />
                      <span>🍜 Là món nước / canh</span>
                    </label>
                  </div>
                  <input
                    value={imgKey}
                    onChange={(e) => setImgKey(e.target.value)}
                    placeholder="URL ảnh món ăn (/api/v1/media/... hoặc https://...)"
                    className="w-full px-3 py-1 rounded-[8px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11.5px]">
                <div className="space-y-1">
                  <div className="font-semibold text-[var(--tov-text-muted)]">Chế độ ăn phù hợp (Diet Flags)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      ['vegetarian', '🥬 Chay'],
                      ['healthy', '🥗 Thanh đạm'],
                      ['low_carb', '⚖ Ít tinh bột'],
                      ['high_protein', '💪 Giàu đạm'],
                    ] as const).map(([id, lbl]) => {
                      const on = dietFlags.includes(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setDietFlags((p) => (on ? p.filter((x) => x !== id) : [...p, id]))}
                          className={`px-2.5 py-0.5 rounded-full border cursor-pointer ${on ? 'bg-[var(--tov-herb)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-[var(--tov-text-muted)]">Phù hợp thời tiết (Weather Fit)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      ['any', 'Mọi thời tiết'],
                      ['rain', '🌧 Trời mưa'],
                      ['hot', '☀ Trời nóng'],
                      ['cool', '🍃 Trời mát'],
                    ] as const).map(([id, lbl]) => {
                      const on = weatherFit.includes(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setWeatherFit((p) => (on ? p.filter((x) => x !== id) : [...p, id]))}
                          className={`px-2.5 py-0.5 rounded-full border cursor-pointer ${on ? 'bg-[var(--tov-brand-primary)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'}`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Allergen Lock Manager */}
            <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-herb)]/35 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[12px] font-bold text-[var(--tov-herb)]">
                    🛡 Lá Guard · Quản lý Thẻ Dị ứng (khóa cứng theo nguyên liệu)
                  </div>
                  <p className="text-[11.5px] text-[var(--tov-text-muted)]">
                    Thẻ có biểu tượng 🔒 do Lá Guard phát hiện tự động từ tên/nguyên liệu và KHÔNG THỂ gỡ. Chỉ thẻ gắn thủ công mới có nút ✕.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={addAllergenTag}
                    onChange={(e) => setAddAllergenTag(e.target.value)}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    <option value="">+ Thêm thẻ dị ứng...</option>
                    {ALL_ALLERGENS.filter((a) => !allergenState.allergen_tags.includes(a)).map((a) => (
                      <option key={a} value={a}>
                        {ALLERGY_LABEL[a]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={saving || !addAllergenTag}
                    onClick={async () => {
                      if (!addAllergenTag) return;
                      const next = Array.from(new Set([...allergenState.allergen_tags, addAllergenTag]));
                      await handleUpdateAllergens(next, `Thêm thẻ dị ứng ${ALLERGY_LABEL[addAllergenTag] || addAllergenTag}`);
                      setAddAllergenTag('');
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-40"
                  >
                    Gắn thẻ
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {allergenState.allergen_tags.length === 0 ? (
                  <span className="text-[12px] text-[var(--tov-text-muted)]">Chưa có thẻ dị ứng nào.</span>
                ) : (
                  allergenState.allergen_tags.map((tag) => {
                    const locked = allergenState.locked.includes(tag);
                    const why = allergenState.because[tag]?.[0];
                    return (
                      <span
                        key={tag}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold ${
                          locked
                            ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                            : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)]'
                        }`}
                      >
                        <span>
                          {locked ? '🔒 ' : ''}
                          {ALLERGY_LABEL[tag] || tag}
                          {locked && why ? ` (${why})` : ''}
                        </span>
                        {!locked && (
                          <button
                            type="button"
                            disabled={saving}
                            title="Gỡ thẻ thủ công"
                            onClick={() => {
                              const next = allergenState.allergen_tags.filter((x) => x !== tag);
                              handleUpdateAllergens(next, `Gỡ thẻ dị ứng thủ công ${ALLERGY_LABEL[tag] || tag}`);
                            }}
                            className="w-4 h-4 rounded-full bg-[var(--tov-bg-elevated)] text-[10px] leading-none cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </span>
                    );
                  })
                )}
              </div>
            </div>

            {/* Ingredients Editor */}
            <div className="p-3.5 sm:p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-bold min-w-0">
                  🥬 Nguyên liệu cho {baseServings} người ({ingredients.length} dòng · Ước tính {formatVnd(Number(marketCostBase) || 0)})
                </span>
                <button
                  type="button"
                  onClick={() => setIngredients((prev) => [...prev, { name: '', amount: '100', unit: 'g' }])}
                  className="shrink-0 whitespace-nowrap px-3 py-1 rounded-full bg-[var(--tov-espresso)] text-white text-[11.5px] font-semibold cursor-pointer"
                >
                  + Thêm nguyên liệu
                </button>
              </div>
              <div className="space-y-2 sm:space-y-1.5">
                {ingredients.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_1fr_32px] sm:grid-cols-[1fr_90px_90px_32px] gap-1.5 items-center">
                    <input
                      value={row.name}
                      onChange={(e) =>
                        setIngredients((list) => list.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                      }
                      placeholder="Tên nguyên liệu (vd: Thịt ba rọi)"
                      className="col-span-3 sm:col-span-1 w-full min-w-0 px-2.5 sm:px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={row.amount}
                      onChange={(e) =>
                        setIngredients((list) => list.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))
                      }
                      placeholder="SL"
                      className="w-full min-w-0 px-2 sm:px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                    />
                    <input
                      value={row.unit}
                      onChange={(e) =>
                        setIngredients((list) => list.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)))
                      }
                      placeholder="Đơn vị"
                      className="w-full min-w-0 px-2 sm:px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                    />
                    <button
                      type="button"
                      onClick={() => setIngredients((list) => list.filter((_, i) => i !== idx))}
                      className="h-8 rounded-[8px] border border-[var(--tov-border-hairline)] text-[11px] text-[var(--tov-text-muted)] cursor-pointer shrink-0"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Steps Editor */}
            <div className="p-3.5 sm:p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-bold">🔥 Các bước chế biến ({steps.length} bước)</span>
                <button
                  type="button"
                  onClick={() => setSteps((prev) => [...prev, { title: '', text: '', duration_min: '5' }])}
                  className="shrink-0 whitespace-nowrap px-3 py-1 rounded-full bg-[var(--tov-espresso)] text-white text-[11.5px] font-semibold cursor-pointer"
                >
                  + Thêm bước nấu
                </button>
              </div>
              <div className="space-y-2">
                {steps.map((st, idx) => (
                  <div key={idx} className="p-2.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-1.5">
                    <div className="grid grid-cols-[24px_1fr_32px] sm:grid-cols-[26px_1fr_95px_32px] gap-1.5 items-center">
                      <span className="text-[12px] font-bold text-center text-[var(--tov-brand-primary)]">{idx + 1}</span>
                      <input
                        value={st.title}
                        onChange={(e) =>
                          setSteps((list) => list.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))
                        }
                        placeholder="Tiêu đề bước ngắn gọn..."
                        className="w-full min-w-0 px-2.5 sm:px-3 py-1.5 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setSteps((list) => list.filter((_, i) => i !== idx))}
                        className="sm:order-last h-8 rounded-[8px] border border-[var(--tov-border-hairline)] text-[11px] text-[var(--tov-text-muted)] cursor-pointer shrink-0"
                      >
                        ✕
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={st.duration_min}
                        onChange={(e) =>
                          setSteps((list) => list.map((x, i) => (i === idx ? { ...x, duration_min: e.target.value } : x)))
                        }
                        placeholder="Thời lượng (phút)"
                        className="col-span-3 sm:col-span-1 w-full min-w-0 px-2.5 py-1.5 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={st.text}
                      onChange={(e) =>
                        setSteps((list) => list.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)))
                      }
                      placeholder="Hướng dẫn chi tiết cho bước nấu này..."
                      className="w-full px-3 py-1.5 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Audit reason + Submit */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--tov-border-hairline)]">
              <div className="space-y-1.5 w-full sm:w-auto sm:flex-1 sm:min-w-[240px]">
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Lý do chỉnh sửa (lưu vào Audit Log)..."
                  className="w-full px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                />
                <label className="inline-flex items-center gap-2 text-[12px] text-[var(--tov-text-secondary)] cursor-pointer">
                  <input type="checkbox" checked={autoRepublish} onChange={(e) => setAutoRepublish(e.target.checked)} />
                  <span>Tự động xác minh an toàn & xuất bản lại công khai sau khi lưu</span>
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-full border border-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Đang lưu...' : 'Lưu công thức'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
