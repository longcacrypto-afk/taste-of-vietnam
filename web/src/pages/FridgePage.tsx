import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost } from '../lib/api';
import { getDishImage } from '../lib/imageMap';
import { compressImageToDataUrl } from '../lib/imageUpload';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';
import { MobileSheet } from '../components/MobileSheet';
import { exportOrShareStoryCard } from '../lib/storyCard';

const FRIDGE_UNITS = ['g', 'kg', 'ml', 'lít', 'quả', 'trái', 'củ', 'nhánh', 'lát', 'miếng', 'hộp', 'chai', 'gói', 'lon', 'bó', 'con', 'khay', 'cây', 'tép', 'muỗng', 'chén'];

interface FridgePageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string; prompt?: string }) => void;
}

interface FridgeItem {
  id: string;
  name: string;
  quantity?: number;
  unit?: string;
  quantity_label?: string;
  compartment?: string;
  compartment_label?: string;
  expires_in_days?: number;
  hours_left?: number;
  is_expired?: boolean;
  is_expiring_soon?: boolean;
  is_demo?: boolean;
}

interface FridgeSuggestion {
  dish_id: string;
  name: string;
  img_key?: string | null;
  calories?: number;
  prep_minutes?: number;
  matched?: string[];
  uses_expiring?: string[];
  missing?: string[];
  missing_count?: number;
  coverage_pct?: number;
}

const COMPARTMENTS = [
  { id: 'all', label: 'Tất cả ngăn' },
  { id: 'chill', label: 'Ngăn mát' },
  { id: 'freeze', label: 'Ngăn đông' },
  { id: 'vegetable', label: 'Ngăn rau củ' },
  { id: 'door', label: 'Cánh tủ' },
];

export function FridgePage({ onNavigate }: FridgePageProps) {
  const { toast, confirm } = useAppUi();
  const [items, setItems] = useState<FridgeItem[]>([]);
  const [suggestions, setSuggestions] = useState<FridgeSuggestion[]>([]);
  const [comp, setComp] = useState('all');
  const [newName, setNewName] = useState('');
  const [newQty, setNewQty] = useState('');
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [barcode, setBarcode] = useState('');
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const [photoDrafts, setPhotoDrafts] = useState<Array<{ name: string; qty: number; unit: string; compartment: string; expires_in_days?: number; keep: boolean; allergyWarn?: string }>>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [unknownBarcode, setUnknownBarcode] = useState<{ code: string; name: string } | null>(null);
  const [editingItem, setEditingItem] = useState<{ id: string; name: string; quantity: string; unit: string; compartment: string; expires_in_days: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [quickPantry, setQuickPantry] = useState<string[]>([]);
  const [pantryMatches, setPantryMatches] = useState<Array<{ dish_id?: string; id?: string; name: string; img_key?: string | null; matched_count?: number; missing_count?: number; matched?: string[]; missing?: string[] }>>([]);
  const [pantryBusy, setPantryBusy] = useState(false);
  const [deductingId, setDeductingId] = useState<string | null>(null);
  const [buyingMissingId, setBuyingMissingId] = useState<string | null>(null);
  const [boughtMissingIds, setBoughtMissingIds] = useState<Record<string, boolean>>({});
  const [matchTier, setMatchTier] = useState<'all' | 'expiring' | 'ready' | 'almost'>('all');
  const [mobileTab, setMobileTab] = useState<'inventory' | 'cook'>('inventory');

  const PANTRY_CHIPS = ['Trứng', 'Thịt heo', 'Thịt gà', 'Thịt bò', 'Đậu hũ', 'Cà chua', 'Rau muống', 'Bún', 'Cơm', 'Nấm'];

  const addMissingToGroceries = async (dishId: string, dishName: string, missingNames?: string[]) => {
    const clean = (missingNames || []).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8);
    if (!clean.length || buyingMissingId) return;
    setBuyingMissingId(dishId);
    try {
      const results = await Promise.allSettled(
        clean.map((name) => apiPost('/groceries/items', { name, amount: 1, unit: 'phần' }))
      );
      const okCount = results.filter((r) => r.status === 'fulfilled').length;
      if (okCount > 0) {
        setBoughtMissingIds((prev) => ({ ...prev, [dishId]: true }));
        toast(`Đã thêm ${okCount} nguyên liệu thiếu của "${dishName}" vào Giỏ đi chợ tuần!`, 'herb');
      } else {
        toast('Không thể thêm vào Giỏ đi chợ lúc này — thử đăng nhập trước nhé.', 'danger');
      }
    } finally {
      setBuyingMissingId(null);
    }
  };

  const runPantryMatch = async (nextList: string[]) => {
    setQuickPantry(nextList);
    if (!nextList.length) {
      setPantryMatches([]);
      return;
    }
    setPantryBusy(true);
    try {
      const res = await apiPost<{ suggestions?: typeof pantryMatches; items?: typeof pantryMatches; dishes?: typeof pantryMatches }>('/dishes/by-ingredients', {
        ingredients: nextList,
      });
      setPantryMatches((res.suggestions || res.items || res.dishes || []).slice(0, 6));
    } catch {
      setPantryMatches([]);
    } finally {
      setPantryBusy(false);
    }
  };

  const deductAfterCooking = async (dishId: string, dishName: string, matched?: string[]) => {
    if (deductingId) return;
    setDeductingId(dishId);
    try {
      const res = await apiPost<{ deducted_count?: number; message?: string }>('/fridge/deduct', {
        dish_id: dishId,
        ingredients: matched || [],
      });
      toast(res.message || `Đã trừ nguyên liệu nấu "${dishName}" khỏi tủ lạnh!`, 'herb');
      await loadFridge();
    } catch (err) {
      toast((err as Error).message || 'Không trừ được nguyên liệu tủ lạnh', 'danger');
    } finally {
      setDeductingId(null);
    }
  };

  const handleFridgePhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 4);
    if (!files.length) return;
    e.target.value = '';
    setPhotoBusy(true);
    try {
      const images = await Promise.all(
        files.map((f) => compressImageToDataUrl(f, { maxDim: 1024, quality: 0.8, maxBytes: 1_100_000 }))
      );
      const res = await apiPost<{
        items?: Array<{
          name: string;
          quantity?: number;
          unit?: string;
          compartment?: string;
          expires_in_days?: number;
          allergy?: string[];
          allergen_warning?: string;
          maybe_empty?: boolean;
        }>;
        message?: string;
      }>('/fridge/photo', { images }, { timeoutMs: 30000 });
      if (res.items?.length) {
        setPhotoDrafts(
          res.items.map((x) => ({
            name: x.name,
            qty: x.quantity || 1,
            unit: x.unit || 'g',
            compartment: x.compartment || 'chill',
            expires_in_days: x.expires_in_days,
            keep: !x.maybe_empty,
            allergyWarn: x.allergen_warning || (x.allergy?.length ? `Có ${x.allergy.join(', ')}` : undefined),
          }))
        );
        setScanMsg(`Nhận diện được ${res.items.length} nguyên liệu (ảnh không lưu lên máy chủ) — hãy kiểm tra trước khi lưu.`);
      } else {
        setPhotoDrafts([]);
        setScanMsg(
          res.message ||
            'Không nhận diện được nguyên liệu rõ ràng từ ảnh (ảnh không lưu lên máy chủ). Bạn có thể thêm nhanh thủ công ở ô phía trên.'
        );
      }
    } catch (err) {
      setPhotoDrafts([]);
      setScanMsg(
        (err as Error).message ||
          'Dịch vụ nhận diện ảnh tủ lạnh tạm thời chưa sẵn sàng (ảnh không lưu lên máy chủ). Hãy nhập nguyên liệu thủ công hoặc quét mã vạch GS1.'
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const confirmSavePhotoDrafts = async () => {
    const chosen = photoDrafts.filter((d) => d.keep && d.name.trim());
    let saved = 0;
    let failed = 0;
    for (const item of chosen) {
      try {
        await apiPost('/fridge/inventory', {
          name: item.name,
          quantity: item.qty,
          unit: item.unit,
          compartment: item.compartment,
          ...(item.expires_in_days != null ? { expires_in_days: item.expires_in_days } : {}),
        });
        saved += 1;
      } catch {
        failed += 1;
      }
    }
    setPhotoDrafts([]);
    setScanMsg(
      failed > 0
        ? `Đã lưu ${saved}/${chosen.length} nguyên liệu (${failed} mục không lưu được) — ảnh không lưu lên máy chủ.`
        : `Đã xác nhận và lưu ${saved} nguyên liệu từ ảnh vào Tủ lạnh (ảnh không lưu lên máy chủ).`
    );
    toast(`Đã lưu ${saved}/${chosen.length} nguyên liệu vào Tủ lạnh`, failed > 0 ? 'espresso' : 'herb');
    await loadFridge();
  };

  const handleBarcodeScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcode.trim()) return;
    setScanMsg('Đang tra cứu mã vạch GS1 EAN-13...');
    try {
      const res = await apiPost<{
        scanned_item?: { name?: string };
        item?: { name?: string };
        matched?: { name?: string };
        message?: string;
      }>('/fridge/scan', { barcode: barcode.trim() });
      const found = res.scanned_item?.name || res.item?.name || res.matched?.name || `Mã GS1 ${barcode.trim()}`;
      setUnknownBarcode(null);
      setScanMsg(`Đã nhận diện "${found}" và thêm vào tủ lạnh (không lưu ảnh lên máy chủ).`);
      toast(`Đã thêm "${found}" từ mã vạch GS1`, 'herb');
      await loadFridge();
    } catch (err) {
      const code = barcode.trim();
      if (/^\d{8,14}$/.test(code)) {
        setUnknownBarcode({ code, name: '' });
      }
      setScanMsg((err as Error).message || `Chưa tìm thấy mã GS1 ${code} — bạn có thể đặt tên sản phẩm ngay bên dưới để lưu.`);
    }
  };

  const handleConsumePartial = async (item: FridgeItem) => {
    const qty = Number(item.quantity) || 2;
    const step = qty > 1 ? Math.max(1, Math.floor(qty / 2)) : 1;
    try {
      await apiPost(`/fridge/inventory/${encodeURIComponent(item.id)}/consume`, { amount: step });
      toast(`Đã trừ ${step} ${item.unit || 'phần'} "${item.name}" khỏi tủ lạnh`, 'herb');
      await loadFridge();
    } catch {
      await handleRemoveItem(item.id);
    }
  };

  const handleRemoveItem = async (id: string) => {
    const target = items.find((x) => x.id === id);
    const ok = await confirm({
      title: `Xóa "${target?.name || 'nguyên liệu này'}" khỏi tủ lạnh?`,
      message: 'Nguyên liệu sẽ bị gỡ khỏi danh sách tồn kho tủ lạnh AI.',
      confirmLabel: 'Xóa nguyên liệu',
    });
    if (!ok) return;
    const prev = items;
    setItems((cur) => cur.filter((x) => x.id !== id));
    try {
      await apiDelete(`/fridge/inventory/${encodeURIComponent(id)}`);
      toast('Đã đánh dấu dùng hết nguyên liệu', 'espresso');
      await loadFridge();
    } catch (err) {
      setItems(prev);
      toast((err as Error).message || 'Không xóa được nguyên liệu khỏi tủ lạnh', 'danger');
    }
  };

  const [loadError, setLoadError] = useState<string | null>(null);

  const loadFridge = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [inv, sug] = await Promise.all([
        apiGet<{ items?: FridgeItem[] }>('/fridge/inventory'),
        apiGet<{ items?: FridgeSuggestion[] }>('/fridge/suggestions?limit=12').catch(() => ({ items: [] })),
      ]);
      setItems(inv.items || []);
      setSuggestions(sug.items || []);
    } catch (err) {
      setLoadError((err as Error).message || 'Không tải được dữ liệu tủ lạnh lúc này.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFridge();
  }, []);

  const filtered = useMemo(
    () => (comp === 'all' ? items : items.filter((i) => i.compartment === comp)),
    [items, comp]
  );

  const expiring = useMemo(
    () => items.filter((i) => i.is_expiring_soon || (i.expires_in_days != null && i.expires_in_days <= 2)),
    [items]
  );

  // Viral "Chấm điểm sinh tồn tủ lạnh cuối tháng" (honest, deterministic from real fridge items)
  const fridgeSurvival = useMemo(() => {
    const names = items.map((i) => i.name.toLowerCase());
    const hasProtein = names.some((n) => /thịt|gà|bò|cá|trứng|tôm|đậu hũ|chả|xúc xích|sườn/.test(n));
    const hasVeg = names.some((n) => /rau|cải|cà chua|dưa|bí|khoai|nấm|hành|cà rốt|bắp/.test(n));
    let score = 2;
    if (items.length >= 1) score += 2;
    if (items.length >= 3) score += 2;
    if (items.length >= 6) score += 1;
    if (hasProtein) score += 2;
    if (hasVeg) score += 1;
    if (expiring.length >= 3) score = Math.max(2, score - 1);
    score = Math.min(10, Math.max(1, score));

    let badge = 'Chế độ Sinh tồn Cuối tháng';
    let verdict = 'Tủ lạnh đang hơi trống — nhưng Măm vẫn cứu được bữa cơm nóng gọn lẹ!';
    if (items.length === 0) {
      badge = 'Tủ lạnh "Sạch bóng"';
      verdict = 'Chỉ còn không khí và niềm tin — bấm chụp ảnh tủ lạnh hoặc ra quán gần ăn ngay thôi!';
    } else if (score >= 8) {
      badge = 'Bếp Nhà Thịnh Soạn';
      verdict = 'Đủ đạm đủ rau chuẩn cơm mẹ nấu — tha hồ biến tấu mâm cơm 3 món trong 20 phút!';
    } else if (expiring.length >= 2) {
      badge = 'Báo Động Đỏ 48h Giải Cứu';
      verdict = `Có ${expiring.length} món sắp hết hạn cần nấu gấp kẻo phí tiền đi chợ nhé!`;
    } else if (score >= 5) {
      badge = 'Tủ Lạnh Văn Phòng Chuẩn Gu';
      verdict = 'Gọn nhẹ vừa đủ nấu 1–2 bữa ngon chuẩn vị mà không tốn thêm đồng nào.';
    }
    return { score, badge, verdict };
  }, [items, expiring]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAdding(true);
    try {
      const rawQty = newQty.trim();
      const match = rawQty.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
      const quantity = match ? Number(match[1].replace(',', '.')) : 1;
      const unit = match ? (match[2].trim() || 'phần') : (rawQty || 'phần');
      await apiPost('/fridge/inventory', {
        name: newName.trim(),
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
        unit,
        compartment: comp === 'all' ? 'chill' : comp,
      });
      setNewName('');
      setNewQty('');
      toast(`Đã thêm "${newName.trim()}" vào tủ lạnh`, 'herb');
      await loadFridge();
    } catch (err) {
      toast((err as Error).message || 'Không thêm được nguyên liệu', 'danger');
    } finally {
      setAdding(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editingItem.name.trim()) return;
    setSavingEdit(true);
    try {
      const payload: Record<string, unknown> = {
        name: editingItem.name.trim(),
        quantity: Math.max(0.1, Number(editingItem.quantity) || 1),
        unit: editingItem.unit.trim() || 'phần',
        compartment: editingItem.compartment,
      };
      if (editingItem.expires_in_days !== '') {
        payload.expires_in_days = Math.max(0, Number(editingItem.expires_in_days));
      }
      await apiPatch(`/fridge/inventory/${encodeURIComponent(editingItem.id)}`, payload);
      toast(`Đã cập nhật "${editingItem.name.trim()}"`, 'herb');
      setEditingItem(null);
      await loadFridge();
    } catch (err) {
      toast((err as Error).message || 'Không cập nhật được nguyên liệu', 'danger');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-8 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      {/* Page Header — Desktop Editorial + Mobile Compact Quick-Add */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 lg:gap-4 pb-4 lg:pb-6 border-b border-[var(--tov-border-hairline)]">
        <div className="hidden lg:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            TỦ LẠNH THÔNG MINH · GIẢI CỨU NGUYÊN LIỆU
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] tracking-[-0.6px] text-[var(--tov-text-primary)] mt-1">
            Tủ lạnh hôm nay có gì?
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1.5">
            {items.length} nguyên liệu đang theo dõi · {expiring.length} món cần ưu tiên nấu sớm để tránh lãng phí.
          </p>
        </div>

        {/* Inline Quick-Add Ingredient Bar (Clean 2-row mobile grid, inline desktop) */}
        <form onSubmit={handleAdd} className="grid grid-cols-[1fr_92px] sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Thêm đồ vào tủ (vd: Cá lóc, Cà chua)..."
            className="min-w-0 sm:flex-1 sm:min-w-[200px] sm:w-[250px] px-4 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13.5px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] focus:outline-none focus:border-[var(--tov-brand-primary)]"
          />
          <input
            type="text"
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            placeholder="300g"
            aria-label="Định lượng"
            className="w-full sm:w-[92px] px-3 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] text-center focus:outline-none focus:border-[var(--tov-brand-primary)]"
          />
          <div className="col-span-2 grid grid-cols-2 gap-2 sm:contents">
            <button
              type="submit"
              disabled={adding || !newName.trim()}
              className="px-4 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13px] font-semibold hover:opacity-95 disabled:opacity-50 shrink-0 cursor-pointer text-center"
            >
              + Thêm vào tủ
            </button>
            <label className="px-3.5 sm:px-4 py-2.5 rounded-full bg-[var(--tov-herb)] text-[#FFFFFF] text-[12.5px] sm:text-[13px] font-semibold shrink-0 cursor-pointer text-center">
              {photoBusy ? 'Đang đọc...' : '📷 Chụp tủ lạnh'}
              <input type="file" accept="image/*" multiple onChange={handleFridgePhotos} className="hidden" />
            </label>
          </div>
        </form>

        {/* Native Mobile Segmented Switch */}
        <div className="lg:hidden grid grid-cols-2 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
          <button
            type="button"
            onClick={() => setMobileTab('inventory')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileTab === 'inventory' ? 'bg-[var(--tov-espresso)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            🧊 Trong tủ ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('cook')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileTab === 'cook' ? 'bg-[var(--tov-brand-primary)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            🍳 Gợi ý nấu & Quét mã
          </button>
        </div>
      </div>

      {/* Viral Fridge Survival Score Banner — Shareable 9:16 Story Card */}
      <div className="mt-4 p-4 rounded-[20px] bg-gradient-to-r from-[#1D1613] to-[#2B201A] text-white flex flex-wrap items-center justify-between gap-3 border border-white/10">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-[14px] bg-[#E8452C]/25 border border-[#E8452C]/50 flex flex-col items-center justify-center shrink-0">
            <span className="font-editorial font-bold text-[19px] leading-none text-[#FDBA74]">{fridgeSurvival.score}/10</span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-white/75">ĐIỂM</span>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#F59E0B]">
              🧪 CHẤM ĐIỂM SINH TỒN TỦ LẠNH · {fridgeSurvival.badge}
            </div>
            <div className="text-[13px] text-white/85 mt-0.5 leading-snug">{fridgeSurvival.verdict}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            const rescueNames = suggestions.slice(0, 3).map((s) => `${s.name}${s.prep_minutes ? ` (${s.prep_minutes}p)` : ''}`);
            const itemNames = items.slice(0, 3).map((i) => i.name);
            const res = await exportOrShareStoryCard({
              eyebrow: 'CHẤM ĐIỂM SINH TỒN TỦ LẠNH',
              badgeText: fridgeSurvival.badge,
              emoji: '🧊',
              bigNumber: `${fridgeSurvival.score}/10`,
              headline: items.length > 0 ? `Tủ lạnh còn ${items.length} món — Măm cứu đói ngay!` : 'Tủ lạnh trống trơn cuối tháng!',
              quote: fridgeSurvival.verdict,
              bullets: rescueNames.length > 0 ? rescueNames : itemNames,
              ctaLine: 'Chụp tủ lạnh nhà bạn để Măm AI chấm điểm!',
              filename: `tu-lanh-sinh-ton-${fridgeSurvival.score}diem.png`,
            });
            toast(res === 'shared' ? 'Đã mở chia sẻ ảnh Story!' : 'Đã tải ảnh Story 9:16 Chấm điểm Tủ lạnh!', 'herb');
          }}
          className="px-4 py-2 rounded-full bg-[#FAF5EE] hover:bg-white text-[#18120F] text-[12.5px] font-bold cursor-pointer shrink-0"
        >
          📸 Khoe Story 9:16
        </button>
      </div>

      {loadError && (
        <div className="mt-4 p-4 rounded-[18px] bg-[var(--tov-danger-soft)] border border-[var(--tov-danger)]/25 flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-[var(--tov-danger)]">{loadError}</span>
          <button
            type="button"
            onClick={loadFridge}
            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-danger)] text-white text-[12px] font-semibold shrink-0 cursor-pointer"
          >
            ↻ Thử lại
          </button>
        </div>
      )}

      {/* Priority Rescue Banner for Expiring Ingredients (Backlog-1) */}
      {expiring.length > 0 && (
        <div className="mt-5 p-4 lg:p-5 rounded-[20px] bg-[var(--tov-brand-soft)] border border-[var(--tov-brand-primary)]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">
              SẮP HẾT HẠN — ƯU TIÊN NẤU NGAY ({expiring.length} MÓN)
            </div>
            <div className="text-[13.5px] font-semibold text-[var(--tov-text-primary)] mt-0.5">
              {expiring.slice(0, 4).map((x) => x.name).join(', ')}
              {expiring.length > 4 ? ` và ${expiring.length - 4} món khác` : ''} sắp đến hạn sử dụng.
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onNavigate('mam', {
                prompt: `Dùng nguyên liệu sắp hết hạn trong tủ lạnh (${expiring
                  .slice(0, 3)
                  .map((x) => x.name)
                  .join(', ')}) để nấu nhanh hôm nay`,
              })
            }
            className="px-4 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold shrink-0 cursor-pointer hover:opacity-95 transition-opacity"
          >
            Hỏi Măm nấu món cứu tủ →
          </button>
        </div>
      )}

        {/* Fridge Photo AI Review Table (M18-S01-CAM: Review & Edit before saving) */}
        {photoDrafts.length > 0 && (
          <div className="mt-5 p-5 rounded-[22px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/30 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                XEM LẠI NGUYÊN LIỆU TỪ ẢNH (KHÔNG LƯU ẢNH · SỬA TRƯỚC KHI LƯU)
              </div>
              <button type="button" onClick={() => setPhotoDrafts([])} className="text-[12px] font-semibold text-[var(--tov-text-muted)] cursor-pointer">
                Hủy
              </button>
            </div>
            <div className="space-y-2">
              {photoDrafts.map((dr, i) => (
                <div key={i} className="p-3 rounded-[14px] bg-[var(--tov-bg-surface)] flex flex-wrap items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={dr.keep}
                    onChange={(e) => setPhotoDrafts((p) => p.map((x, xi) => (xi === i ? { ...x, keep: e.target.checked } : x)))}
                  />
                  <input
                    value={dr.name}
                    onChange={(e) => setPhotoDrafts((p) => p.map((x, xi) => (xi === i ? { ...x, name: e.target.value } : x)))}
                    placeholder="Tên nguyên liệu"
                    className="flex-1 min-w-[130px] px-3 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
                  />
                  <input
                    type="number"
                    min={1}
                    value={dr.qty}
                    onChange={(e) => setPhotoDrafts((p) => p.map((x, xi) => (xi === i ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))}
                    aria-label="Số lượng"
                    className="w-16 px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                  />
                  <select
                    value={dr.unit}
                    onChange={(e) => setPhotoDrafts((p) => p.map((x, xi) => (xi === i ? { ...x, unit: e.target.value } : x)))}
                    className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    {FRIDGE_UNITS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                  <select
                    value={dr.compartment}
                    onChange={(e) => setPhotoDrafts((p) => p.map((x, xi) => (xi === i ? { ...x, compartment: e.target.value } : x)))}
                    className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    <option value="chill">Ngăn mát</option>
                    <option value="freeze">Ngăn đá</option>
                    <option value="vegetable">Ngăn rau củ</option>
                    <option value="door">Cánh tủ</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={dr.expires_in_days ?? ''}
                    onChange={(e) =>
                      setPhotoDrafts((p) =>
                        p.map((x, xi) => (xi === i ? { ...x, expires_in_days: e.target.value === '' ? undefined : Number(e.target.value) } : x))
                      )
                    }
                    placeholder="HSD (ngày)"
                    className="w-24 px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                  />
                  {dr.allergyWarn && <span className="text-[11.5px] font-semibold text-[var(--tov-danger)]">⚠ {dr.allergyWarn}</span>}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={confirmSavePhotoDrafts}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-herb)] text-white text-[13px] font-semibold cursor-pointer"
            >
              Xác nhận lưu {photoDrafts.filter((x) => x.keep).length} nguyên liệu vào Tủ lạnh
            </button>
          </div>
        )}

        {unknownBarcode && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!unknownBarcode.name.trim()) return;
              try {
                await apiPost('/fridge/scan', { barcode: unknownBarcode.code, name: unknownBarcode.name.trim(), expires_in_days: 7 });
                toast(`Đã lưu "${unknownBarcode.name.trim()}" (${unknownBarcode.code}) vào tủ lạnh!`, 'herb');
                setUnknownBarcode(null);
                await loadFridge();
              } catch (err) {
                toast((err as Error).message || 'Không thể lưu mã vạch này', 'danger');
              }
            }}
            className="mt-4 p-4 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/35 flex flex-wrap items-center gap-2 text-[13px]"
          >
            <span className="text-[12px] font-semibold text-[var(--tov-text-secondary)]">Mã GS1 {unknownBarcode.code}:</span>
            <input
              required
              value={unknownBarcode.name}
              onChange={(e) => setUnknownBarcode({ ...unknownBarcode, name: e.target.value })}
              placeholder="Nhập tên sản phẩm để lưu vào tủ lạnh..."
              className="flex-1 min-w-[180px] px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
            />
            <button type="submit" className="px-4 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer">
              Lưu vào tủ
            </button>
            <button type="button" onClick={() => setUnknownBarcode(null)} className="text-[12px] text-[var(--tov-text-muted)] cursor-pointer">
              Đóng
            </button>
          </form>
        )}

        {scanMsg && (
          <div className="mt-3 p-3 rounded-[14px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 text-[12.5px] font-medium text-[var(--tov-herb)] flex items-center justify-between gap-2">
            <span>{scanMsg}</span>
            <button type="button" onClick={() => setScanMsg(null)} className="text-[11px] font-bold shrink-0 cursor-pointer">✕</button>
          </div>
        )}

      {/* Desktop 2-Col (Left Inventory + Right Soft-Rose Rescue & Bếp Suggestions) */}
      <div className="mt-4 lg:mt-6 grid grid-cols-1 lg:grid-cols-[1fr_440px] gap-5 lg:gap-[32px] items-start">
        {/* Left: Compartment Filter Tabs + Hairline Inventory Table */}
        <section className={mobileTab === 'inventory' ? 'block' : 'hidden lg:block'}>
          <div className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar">
            {COMPARTMENTS.map((c) => {
              const active = comp === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setComp(c.id)}
                  className={`px-3.5 py-2 rounded-full text-[12.5px] font-medium border shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--tov-espresso)] text-[#FFFFFF] border-transparent font-semibold'
                      : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-[54px] rounded-[12px] bg-[var(--tov-bg-elevated)] animate-pulse" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-8 text-center text-[13.5px] text-[var(--tov-text-muted)]">
                Ngăn này chưa có nguyên liệu nào.
              </div>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {filtered.map((item) => {
                  const expired = Boolean((item as FridgeItem & { is_expired?: boolean }).is_expired) || (item.expires_in_days != null && item.expires_in_days < 0);
                  const urgent = expired || item.is_expiring_soon || (item.expires_in_days != null && item.expires_in_days <= 2);
                  return (
                    <div key={item.id} className="px-4 sm:px-5 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[15px] text-[var(--tov-text-primary)]">
                            {item.name}
                          </span>
                          {item.is_demo && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] shrink-0">
                              Dữ liệu demo
                            </span>
                          )}
                        </div>
                        <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
                          {item.compartment_label || 'Ngăn mát'} · {item.quantity_label || `${item.quantity || 1} ${item.unit || ''}`}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                        <span
                          className={`px-3 py-1 rounded-full text-[11.5px] font-semibold ${
                            expired
                              ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                              : urgent
                                ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                                : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                          }`}
                        >
                          {item.expires_in_days != null
                            ? item.expires_in_days < 0
                              ? `Đã quá hạn ${Math.abs(item.expires_in_days)} ngày`
                              : item.expires_in_days === 0
                                ? 'Dùng hôm nay'
                                : `Còn ${item.expires_in_days} ngày`
                            : 'Còn tươi'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingItem({
                              id: item.id,
                              name: item.name,
                              quantity: String(item.quantity ?? 1),
                              unit: item.unit || 'g',
                              compartment: item.compartment || 'chill',
                              expires_in_days: item.expires_in_days != null ? String(item.expires_in_days) : '3',
                            })
                          }
                          title="Chỉnh sửa nguyên liệu"
                          className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConsumePartial(item)}
                          title="Dùng một phần nguyên liệu"
                          className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-herb)] cursor-pointer"
                        >
                          Dùng ½
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          title="Đánh dấu đã dùng / Xóa khỏi tủ lạnh"
                          className="px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-text-muted)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                        >
                          Hết
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <MobileSheet
            open={Boolean(editingItem)}
            onClose={() => setEditingItem(null)}
            eyebrow="TỦ LẠNH THÔNG MINH"
            title="Chỉnh sửa nguyên liệu"
            maxWidthClass="sm:max-w-[500px]"
          >
            {editingItem && (
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Tên nguyên liệu</span>
                  <input
                    value={editingItem.name}
                    onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                    placeholder="Tên nguyên liệu"
                    className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                  />
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <label className="block space-y-1 min-w-0">
                    <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] block truncate">Số lượng</span>
                    <input
                      type="number"
                      step="0.1"
                      min={0.1}
                      value={editingItem.quantity}
                      onChange={(e) => setEditingItem({ ...editingItem, quantity: e.target.value })}
                      className="w-full min-w-0 px-2 sm:px-3 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                    />
                  </label>
                  <label className="block space-y-1 min-w-0">
                    <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] block truncate">Đơn vị</span>
                    <input
                      value={editingItem.unit}
                      onChange={(e) => setEditingItem({ ...editingItem, unit: e.target.value })}
                      className="w-full min-w-0 px-2 sm:px-3 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                    />
                  </label>
                  <label className="block space-y-1 min-w-0">
                    <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] block truncate">Hạn (ngày)</span>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={editingItem.expires_in_days}
                      onChange={(e) => setEditingItem({ ...editingItem, expires_in_days: e.target.value })}
                      className="w-full min-w-0 px-2 sm:px-3 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Ngăn bảo quản</span>
                  <select
                    value={editingItem.compartment}
                    onChange={(e) => setEditingItem({ ...editingItem, compartment: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
                  >
                    {COMPARTMENTS.filter((c) => c.id !== 'all').map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </form>
            )}
          </MobileSheet>
        </section>

        {/* Right: Soft-Rose Expiry Rescue Card + Bếp Ceramic Chef Suggestions (Exact Figma 26:112) */}
        <aside className={`${mobileTab === 'cook' ? 'block' : 'hidden lg:block'} space-y-4`}>
          <div className="p-6 rounded-[24px] bg-[var(--tov-brand-soft)] border border-[var(--tov-brand-primary)]/20">
            <div className="flex items-center gap-3">
              <MascotAvatar who="bep" size="w-[52px] h-[52px]" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                  BẾP GIẢI CỨU HẠN DÙNG
                </div>
                <h2 className="font-editorial font-semibold text-[22px] leading-[26px] text-[var(--tov-text-primary)]">
                  {expiring.length > 0 ? `${expiring.length} nguyên liệu cần nấu sớm` : 'Tủ lạnh đều còn tươi'}
                </h2>
              </div>
            </div>
            {expiring.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {expiring.map((e) => (
                  <span
                    key={e.id}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] text-[12px] font-semibold text-[var(--tov-brand-primary)] border border-[var(--tov-brand-primary)]/20"
                  >
                    {e.name} · {e.expires_in_days != null ? `${e.expires_in_days} ngày` : 'Gấp'}
                  </span>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                const names = expiring.length ? expiring.map((e) => e.name) : items.slice(0, 5).map((e) => e.name);
                onNavigate('mam', {
                  prompt: names.length
                    ? `Tủ lạnh còn ${names.join(', ')}, nấu món gì ngon tối nay?`
                    : 'Dùng đồ đang có trong tủ lạnh của tôi gợi ý 3 món nấu nhanh',
                });
              }}
              className="mt-4 w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold hover:opacity-95 transition-opacity cursor-pointer"
            >
              Nhờ Măm AI lên món giải cứu ngay
            </button>
          </div>

          {/* GS1 EAN-13 Barcode Scanner Card (M18-S02) */}
          <form
            onSubmit={handleBarcodeScan}
            className="p-5 rounded-[22px] bg-[var(--tov-espresso)] text-[#FFFFFF] space-y-3"
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6BD095]">
              QUÉT MÃ VẠCH GS1 EAN-13 · TỦ LẠNH AI
            </div>
            <div className="text-[13.5px] text-[#CFC5BA]">
              Nhập hoặc quét mã vạch sản phẩm Việt (đầu 893) để tự nhận diện hạn dùng & ngăn bảo quản.
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="8934673100124"
                className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-white/10 border border-white/15 text-[13px] text-white placeholder:text-white/50 focus:outline-none"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-full bg-[#6BD095] text-[#13110F] text-[12.5px] font-semibold shrink-0 whitespace-nowrap cursor-pointer"
              >
                Quét GS1
              </button>
            </div>
            {scanMsg && <div className="text-[12px] text-[#6BD095]">{scanMsg}</div>}
          </form>

          <div className="p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                NẤU NGAY TỪ NGUYÊN LIỆU SẴN CÓ · 3 TẦNG KHỚP TỦ
              </div>
              <h3 className="font-editorial font-semibold text-[21px] text-[var(--tov-text-primary)] mt-0.5">
                Món khớp tủ lạnh nhất
              </h3>
            </div>

            {(() => {
              const tierExpiring = suggestions.filter((s) => (s.uses_expiring?.length || 0) > 0);
              const tierReady = suggestions.filter((s) => (s.missing_count ?? 0) === 0);
              const tierAlmost = suggestions.filter((s) => (s.missing_count ?? 0) >= 1 && (s.missing_count ?? 0) <= 2);
              const shown =
                matchTier === 'expiring'
                  ? tierExpiring
                  : matchTier === 'ready'
                    ? tierReady
                    : matchTier === 'almost'
                      ? tierAlmost
                      : suggestions;
              return (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['all', `Tất cả (${suggestions.length})`],
                        ['expiring', `⏰ Cứu sắp hết hạn (${tierExpiring.length})`],
                        ['ready', `✅ Đủ nấu ngay (${tierReady.length})`],
                        ['almost', `🟡 Thiếu 1–2 món (${tierAlmost.length})`],
                      ] as const
                    ).map(([tid, lbl]) => (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => setMatchTier(tid)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                          matchTier === tid
                            ? 'bg-[var(--tov-text-primary)] text-[var(--tov-bg-canvas)] border-transparent'
                            : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  {shown.length === 0 ? (
                    <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-subtle)] text-[12.5px] text-[var(--tov-text-muted)]">
                      {suggestions.length === 0
                        ? 'Thêm 2–3 nguyên liệu vào tủ lạnh để Măm ghép món chính xác theo dị ứng Lá Guard.'
                        : 'Chưa có món nào thuộc tầng lọc này — thử chuyển sang "Tất cả" hoặc thêm nguyên liệu.'}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {shown.slice(0, 6).map((s) => {
                        const missCount = s.missing_count ?? (s.missing?.length || 0);
                        const hasExpiring = (s.uses_expiring?.length || 0) > 0;
                        const isReady = missCount === 0;
                        const isAlmost = missCount >= 1 && missCount <= 2;
                        const missingPreview = (s.missing || []).slice(0, 3).join(', ');
                        const alreadyBought = Boolean(boughtMissingIds[s.dish_id]);
                        return (
                          <div
                            key={s.dish_id}
                            className="p-3 rounded-[16px] bg-[var(--tov-bg-canvas)]/70 border border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)]/40 transition-colors space-y-2"
                          >
                            <button
                              type="button"
                              onClick={() => onNavigate('dish', { dishId: s.dish_id })}
                              className="w-full text-left flex items-center gap-3 cursor-pointer"
                            >
                              <img
                                src={getDishImage(s.img_key || undefined, s.dish_id, s.name)}
                                alt={s.name}
                                className="w-[60px] h-[60px] rounded-[12px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                              />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      hasExpiring
                                        ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                                        : isReady
                                          ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                                          : isAlmost
                                            ? 'bg-[#FEF3C7] dark:bg-[#3B2E12] text-[#B45309] dark:text-[#FBBF24]'
                                            : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                                    }`}
                                  >
                                    {hasExpiring
                                      ? `⏰ Cứu ${s.uses_expiring!.slice(0, 2).join(', ')}`
                                      : isReady
                                        ? '✅ Đủ nấu ngay'
                                        : isAlmost
                                          ? `🟡 Thiếu ${missCount} món`
                                          : `Khớp ${s.coverage_pct ?? 0}%`}
                                  </span>
                                  {s.prep_minutes ? (
                                    <span className="text-[11px] text-[var(--tov-text-muted)]">{s.prep_minutes}p</span>
                                  ) : null}
                                </div>
                                <div className="font-editorial font-semibold text-[16px] leading-[20px] text-[var(--tov-text-primary)] truncate">
                                  {s.name}
                                </div>
                                <div className="text-[11.5px] text-[var(--tov-herb)] font-medium truncate">
                                  Có sẵn: {s.matched?.slice(0, 3).join(', ') || 'nguyên liệu tủ lạnh'}
                                </div>
                                {missCount > 0 && missingPreview && (
                                  <div className="text-[11.5px] text-[#B45309] dark:text-[#FBBF24] truncate">
                                    Thiếu: {missingPreview}
                                    {(s.missing?.length || 0) > 3 ? ` (+${(s.missing?.length || 0) - 3})` : ''}
                                  </div>
                                )}
                              </div>
                              <VnIcon name="chevronRight" className="w-4 h-4 text-[var(--tov-text-muted)] shrink-0" />
                            </button>
                            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
                              {missCount > 0 && (s.missing?.length || 0) > 0 && (
                                <button
                                  type="button"
                                  disabled={buyingMissingId === s.dish_id || alreadyBought}
                                  onClick={() => addMissingToGroceries(s.dish_id, s.name, s.missing)}
                                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                                    alreadyBought
                                      ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                                      : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-primary)] hover:text-white'
                                  }`}
                                >
                                  {alreadyBought
                                    ? '✓ Đã vào giỏ chợ'
                                    : buyingMissingId === s.dish_id
                                      ? 'Đang thêm...'
                                      : `🛒 Mua nốt (${Math.min(s.missing!.length, 8)})`}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={deductingId === s.dish_id}
                                onClick={() => deductAfterCooking(s.dish_id, s.name, s.matched)}
                                className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] hover:bg-[var(--tov-herb)] hover:text-white text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {deductingId === s.dish_id ? 'Đang trừ...' : '🍳 Đã nấu → Trừ tủ'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          {/* Instant Cook-From-Ingredients Picker (POST /api/v1/dishes/by-ingredients · Lá Guard 100%) */}
          <div className="p-5 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
                TÌM NHANH KHÔNG CẦN KHAI TỦ
              </div>
              <h3 className="font-editorial font-semibold text-[19px] text-[var(--tov-text-primary)] mt-0.5">
                Chọn 1–3 nguyên liệu có sẵn
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PANTRY_CHIPS.map((ing) => {
                const on = quickPantry.includes(ing);
                return (
                  <button
                    key={ing}
                    type="button"
                    onClick={() => runPantryMatch(on ? quickPantry.filter((x) => x !== ing) : [...quickPantry, ing])}
                    className={`px-3 py-1 rounded-full text-[12px] font-semibold border cursor-pointer transition-colors ${
                      on
                        ? 'bg-[var(--tov-brand-primary)] text-white border-transparent'
                        : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
                    }`}
                  >
                    {on ? '✓ ' : '+ '}
                    {ing}
                  </button>
                );
              })}
            </div>
            {pantryBusy ? (
              <p className="text-[12px] text-[var(--tov-text-muted)]">Đang tìm món hợp khẩu vị & Lá Guard...</p>
            ) : pantryMatches.length > 0 ? (
              <div className="space-y-1.5 pt-1 border-t border-[var(--tov-border-hairline)]">
                {pantryMatches.map((m) => {
                  const did = m.dish_id || m.id || '';
                  const missList = Array.isArray(m.missing) ? m.missing : [];
                  const miss = missList.length || (m.missing_count || 0);
                  const bought = Boolean(boughtMissingIds[did]);
                  return (
                    <div
                      key={did}
                      className="p-2 rounded-[12px] hover:bg-[var(--tov-bg-elevated)] flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => onNavigate('dish', { dishId: did })}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="text-[13px] font-semibold truncate">{m.name}</div>
                        <div className="text-[11.5px] text-[var(--tov-herb)] truncate">
                          Khớp {m.matched?.length || m.matched_count || quickPantry.length} nguyên liệu
                          {miss > 0 ? ` · Thiếu ${miss}` : ' · Nấu ngay'}
                        </div>
                        {missList.length > 0 && (
                          <div className="text-[11px] text-[#B45309] dark:text-[#FBBF24] truncate">
                            Thiếu: {missList.slice(0, 3).join(', ')}
                            {missList.length > 3 ? ` (+${missList.length - 3})` : ''}
                          </div>
                        )}
                      </button>
                      {missList.length > 0 && (
                        <button
                          type="button"
                          disabled={buyingMissingId === did || bought}
                          onClick={() => addMissingToGroceries(did, m.name, missList)}
                          className="px-2.5 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10.5px] font-semibold shrink-0 cursor-pointer disabled:opacity-55"
                        >
                          {bought ? '✓ Đã thêm' : `🛒 +${Math.min(missList.length, 6)}`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate('dish', { dishId: did })}
                        aria-label={`Xem món ${m.name}`}
                        className="cursor-pointer shrink-0"
                      >
                        <VnIcon name="chevronRight" className="w-4 h-4 text-[var(--tov-text-muted)]" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : quickPantry.length > 0 ? (
              <p className="text-[12px] text-[var(--tov-text-muted)]">Chưa có món khớp nhóm nguyên liệu này — thử bỏ bớt 1 mục nhé.</p>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
