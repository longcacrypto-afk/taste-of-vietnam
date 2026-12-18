import React, { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, Dish, formatDistance, formatVnd, REGION_LABEL } from '../lib/api';
import { getDishImage, handleFoodImgError } from '../lib/imageMap';
import { VnIcon } from '../lib/icons';
import { useAppUi } from '../lib/i18n';
import { RouteId } from '../components/Shell';
import { MobileSheet } from '../components/MobileSheet';

interface SavedPageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string; placeId?: string; prompt?: string }) => void;
}

interface SavedPlaceRow {
  id: string;
  name: string;
  address?: string;
  img_key?: string;
  rating?: number;
  distance_m?: number | null;
  is_currently_open?: boolean;
  open_status?: string | { label?: string; open?: boolean; status?: string };
  has_ac?: boolean;
  saved_at?: string | null;
}

interface Collection {
  id: string;
  name: string;
  dish_ids?: string[];
  dish_count?: number;
}

export function SavedPage({ onNavigate }: SavedPageProps) {
  const { toast, confirm } = useAppUi();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlaceRow[]>([]);
  const [savedTab, setSavedTab] = useState<'dishes' | 'places'>('dishes');
  const [activeColId, setActiveColId] = useState<string>('all');
  const [newColName, setNewColName] = useState('');
  const [mobileCreateOpen, setMobileCreateOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [planDish, setPlanDish] = useState<Dish | null>(null);
  const [planDayOffset, setPlanDayOffset] = useState<number>(0);
  const [planSlot, setPlanSlot] = useState<'breakfast' | 'lunch' | 'dinner'>('lunch');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [colRes, spRes, d1, d2] = await Promise.all([
        apiGet<{ collections?: Collection[] }>('/me/collections').catch(() => ({ collections: [] })),
        apiGet<{ items?: SavedPlaceRow[] }>('/me/saved-places').catch(() => ({ items: [] as SavedPlaceRow[] })),
        apiGet<{ items?: Dish[]; dishes?: Dish[] }>('/dishes?limit=100&page=1').catch(
          (): { items?: Dish[]; dishes?: Dish[] } => ({ items: [] })
        ),
        apiGet<{ items?: Dish[]; dishes?: Dish[] }>('/dishes?limit=100&page=2').catch(
          (): { items?: Dish[]; dishes?: Dish[] } => ({ items: [] })
        ),
      ]);
      setCollections(colRes.collections || []);
      setSavedPlaces(spRes.items || []);
      const seen = new Set<string>();
      const merged: Dish[] = [];
      for (const d of [...(d1.items || d1.dishes || []), ...(d2.items || d2.dishes || [])]) {
        const id = d.id || d.dish_id;
        if (id && !seen.has(id)) {
          seen.add(id);
          merged.push(d);
        }
      }
      setDishes(merged);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const dishById = useMemo(() => {
    const map = new Map<string, Dish>();
    dishes.forEach((d) => map.set(d.id || d.dish_id || '', d));
    return map;
  }, [dishes]);

  const allSavedIds = useMemo(() => {
    const s = new Set<string>();
    collections.forEach((c) => (c.dish_ids || []).forEach((id) => s.add(id)));
    return Array.from(s);
  }, [collections]);

  const savedIds = useMemo(() => {
    if (activeColId === 'all') return allSavedIds;
    const col = collections.find((c) => c.id === activeColId);
    return col?.dish_ids || [];
  }, [collections, activeColId, allSavedIds]);

  const savedDishes = useMemo(
    () => savedIds.map((id) => dishById.get(id)).filter(Boolean) as Dish[],
    [savedIds, dishById]
  );

  const quickSuggest = useMemo(
    () => dishes.filter((d) => !savedIds.includes(d.id)).slice(0, 8),
    [dishes, savedIds]
  );

  const handleSaveDish = async (dishId: string) => {
    try {
      if (activeColId !== 'all') {
        await apiPost(`/me/collections/${encodeURIComponent(activeColId)}/dishes`, { dish_id: dishId });
      } else {
        await apiPost('/me/collections', { dish_id: dishId });
      }
      toast('Đã lưu món vào Bộ sưu tập cá nhân', 'herb');
      await loadAll();
    } catch (e) {
      toast((e as Error).message || 'Không lưu được món vào bộ sưu tập', 'danger');
    }
  };

  const handleRemoveDish = async (dishId: string) => {
    const ok = await confirm({
      title: 'Bỏ món khỏi danh sách đã lưu?',
      message: 'Bạn vẫn có thể lưu lại món này bất cứ lúc nào từ trang Khám phá.',
      confirmLabel: 'Bỏ lưu món',
    });
    if (!ok) return;
    try {
      if (activeColId !== 'all') {
        await apiDelete(`/me/collections/${encodeURIComponent(activeColId)}/dishes/${encodeURIComponent(dishId)}`);
      } else {
        await apiDelete(`/me/collections/${encodeURIComponent(dishId)}`);
      }
      toast('Đã bỏ món khỏi danh sách lưu', 'espresso');
      await loadAll();
    } catch (e) {
      toast((e as Error).message || 'Không bỏ lưu được món', 'danger');
    }
  };

  const handleRenameCol = async (id: string) => {
    const clean = renameText.trim();
    if (!clean) {
      setRenamingId(null);
      return;
    }
    try {
      await apiPatch(`/me/collections/${encodeURIComponent(id)}`, { name: clean });
      toast(`Đã đổi tên bộ sưu tập thành "${clean}"`, 'herb');
      setRenamingId(null);
      await loadAll();
    } catch (e) {
      toast((e as Error).message || 'Không đổi được tên bộ sưu tập', 'danger');
    }
  };

  const handleDeleteCol = async (col: Collection) => {
    const ok = await confirm({
      title: `Xóa bộ sưu tập "${col.name}"?`,
      message: 'Bộ sưu tập cá nhân này sẽ bị xóa vĩnh viễn.',
      confirmLabel: 'Xóa bộ sưu tập',
    });
    if (!ok) return;
    try {
      await apiDelete(`/me/collections/${encodeURIComponent(col.id)}`);
      toast(`Đã xóa bộ sưu tập "${col.name}"`, 'espresso');
      setActiveColId('all');
      await loadAll();
    } catch (e) {
      toast((e as Error).message || 'Không thể xóa bộ sưu tập mặc định', 'danger');
    }
  };

  const handleCreateCol = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    setCreating(true);
    try {
      await apiPost('/me/collections', { name: newColName.trim() });
      toast(`Đã tạo bộ sưu tập "${newColName.trim()}"`, 'herb');
      setNewColName('');
      await loadAll();
    } catch (err) {
      toast((err as Error).message || 'Không tạo được bộ sưu tập lúc này', 'danger');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-8 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      {/* Header — Desktop Editorial + Compact Mobile Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 lg:gap-4 pb-4 lg:pb-6 border-b border-[var(--tov-border-hairline)]">
        <div className="hidden lg:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            BỘ SƯU TẬP CÁ NHÂN · {savedDishes.length} MÓN ĐÃ LƯU
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] tracking-[-0.6px] text-[var(--tov-text-primary)] mt-1">
            Món ngon đã lưu
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1.5">
            Lưu lại những món ruột để nấu cuối tuần hoặc mở lại khi phân vân hôm nay ăn gì.
          </p>
        </div>

        <div className="lg:hidden flex items-center justify-between gap-2">
          <span className="text-[12.5px] font-semibold text-[var(--tov-text-secondary)]">
            {savedDishes.length} món đã lưu · {collections.length} bộ
          </span>
          <button
            type="button"
            onClick={() => setMobileCreateOpen((v) => !v)}
            className="px-3.5 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer"
          >
            {mobileCreateOpen ? 'Đóng' : '+ Tạo bộ mới'}
          </button>
        </div>

        <form onSubmit={handleCreateCol} className={`${mobileCreateOpen ? 'flex' : 'hidden lg:flex'} items-center gap-2`}>
          <input
            type="text"
            value={newColName}
            onChange={(e) => setNewColName(e.target.value)}
            placeholder="Tên bộ sưu tập mới (vd: Bữa sáng nhanh)..."
            className="flex-1 min-w-0 sm:w-[270px] px-4 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px] text-[var(--tov-text-primary)] placeholder:text-[var(--tov-text-muted)] focus:outline-none focus:border-[var(--tov-brand-primary)]"
          />
          <button
            type="submit"
            disabled={creating || !newColName.trim()}
            className="px-4 py-2.5 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[13px] font-semibold hover:opacity-95 disabled:opacity-50 shrink-0 whitespace-nowrap cursor-pointer"
          >
            + Tạo bộ
          </button>
        </form>
      </div>

      {/* Primary Switch: Món đã lưu vs Quán đã lưu */}
      <div className="mt-4 inline-grid grid-cols-2 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] w-full sm:w-auto">
        <button
          type="button"
          onClick={() => setSavedTab('dishes')}
          className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
            savedTab === 'dishes' ? 'bg-[var(--tov-espresso)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
          }`}
        >
          🍜 Món đã lưu ({allSavedIds.length})
        </button>
        <button
          type="button"
          onClick={() => setSavedTab('places')}
          className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
            savedTab === 'places' ? 'bg-[var(--tov-brand-primary)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
          }`}
        >
          🏪 Quán đã lưu ({savedPlaces.length})
        </button>
      </div>

      {savedTab === 'places' ? (
        <div className="mt-5">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[160px] rounded-[20px] bg-[var(--tov-bg-elevated)] animate-pulse" />
              ))}
            </div>
          ) : savedPlaces.length === 0 ? (
            <div className="p-8 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center space-y-3">
              <div className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)]">
                Bạn chưa lưu quán ăn nào
              </div>
              <p className="text-[13.5px] text-[var(--tov-text-muted)] max-w-[420px] mx-auto">
                Bấm nút ♡ Lưu quán ở trang Quán gần để gom danh sách các quán ruột quanh bạn.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('nearby')}
                className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer"
              >
                Khám phá Quán gần →
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedPlaces.map((p) => {
                const open =
                  typeof p.is_currently_open === 'boolean'
                    ? p.is_currently_open
                    : typeof p.open_status === 'object'
                      ? p.open_status?.open !== false
                      : p.open_status !== 'closed';
                const statusLbl =
                  typeof p.open_status === 'object' && p.open_status?.label
                    ? p.open_status.label
                    : open
                      ? 'Đang mở'
                      : 'Tạm nghỉ';
                return (
                  <article
                    key={p.id}
                    className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col justify-between gap-3"
                  >
                    <div className="flex gap-3.5 items-center">
                      <img
                        src={getDishImage(p.img_key, p.id, p.name)}
                        alt={p.name}
                        onError={(e) => handleFoodImgError(e, p.id, p.name)}
                        className="w-[76px] h-[76px] rounded-[14px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className={`text-[10.5px] font-semibold uppercase tracking-[0.08em] ${open ? 'text-[var(--tov-herb)]' : 'text-[var(--tov-text-muted)]'}`}>
                          {statusLbl}
                          {p.has_ac ? ' · Máy lạnh' : ''}
                        </div>
                        <h3 className="font-editorial font-semibold text-[18px] leading-snug text-[var(--tov-text-primary)] truncate mt-0.5">
                          {p.name}
                        </h3>
                        <p className="text-[12px] text-[var(--tov-text-muted)] truncate mt-0.5">
                          {p.address || 'Quán xác minh'}
                        </p>
                        <div className="text-[12px] text-[var(--tov-text-secondary)] mt-1 flex items-center gap-2">
                          {typeof p.rating === 'number' && p.rating > 0 && <span>★ {p.rating.toFixed(1)}</span>}
                          {typeof p.distance_m === 'number' && p.distance_m > 0 && <span>· {formatDistance(p.distance_m)}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-[var(--tov-border-hairline)]">
                      <button
                        type="button"
                        onClick={() => onNavigate('nearby', { placeId: p.id })}
                        className="flex-1 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer"
                      >
                        Xem bản đồ
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('booking', { placeId: p.id })}
                        className="flex-1 py-2 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer"
                      >
                        Đặt bàn
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiDelete(`/me/saved-places/${encodeURIComponent(p.id)}`);
                            setSavedPlaces((prev) => prev.filter((x) => x.id !== p.id));
                            toast(`Đã bỏ lưu ${p.name}`, 'espresso');
                          } catch (err) {
                            toast((err as Error).message || 'Không bỏ lưu được quán', 'danger');
                          }
                        }}
                        className="px-3 py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] hover:text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                      >
                        Bỏ lưu
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
      <>
      {/* Collection Pills */}
      <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveColId('all')}
          className={`px-4 py-2 rounded-full text-[13px] border shrink-0 cursor-pointer transition-colors ${
            activeColId === 'all'
              ? 'bg-[var(--tov-brand-primary)] text-[#FFFFFF] border-transparent font-semibold'
              : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
          }`}
        >
          Tất cả ({allSavedIds.length})
        </button>
        {collections.map((c) => {
          const active = activeColId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveColId(c.id)}
              className={`px-4 py-2 rounded-full text-[13px] border shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-[var(--tov-brand-primary)] text-[#FFFFFF] border-transparent font-semibold'
                  : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]'
              }`}
            >
              {c.name} ({c.dish_count ?? c.dish_ids?.length ?? 0})
            </button>
          );
        })}
      </div>

      {/* Active Custom Collection Manage Bar (Rename / Delete) */}
      {(() => {
        const activeCol = collections.find((c) => c.id === activeColId);
        if (!activeCol || activeCol.id === 'default') return null;
        return (
          <div className="mt-3 p-3 rounded-[16px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2">
            {renamingId === activeCol.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRenameCol(activeCol.id);
                }}
                className="flex items-center gap-2 flex-1 min-w-0"
              >
                <input
                  autoFocus
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  className="flex-1 min-w-0 max-w-[300px] px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)] text-[13px]"
                />
                <button type="submit" className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer">
                  Lưu tên
                </button>
                <button type="button" onClick={() => setRenamingId(null)} className="shrink-0 whitespace-nowrap text-[12px] text-[var(--tov-text-muted)] cursor-pointer">
                  Hủy
                </button>
              </form>
            ) : (
              <>
                <span className="text-[12.5px] font-semibold text-[var(--tov-text-secondary)]">
                  Đang xem bộ sưu tập: <strong className="text-[var(--tov-text-primary)]">{activeCol.name}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setRenamingId(activeCol.id); setRenameText(activeCol.name); }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
                  >
                    ✎ Đổi tên
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCol(activeCol)}
                    className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                  >
                    Xóa bộ này
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })()}

      {/* Saved Dishes Borderless 4-Col Grid */}
      {loading ? (
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[240px] rounded-[18px] bg-[var(--tov-bg-elevated)] animate-pulse" />
          ))}
        </div>
      ) : savedDishes.length > 0 ? (
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-7">
          {savedDishes.map((d) => (
            <article key={d.id} className="group">
              <div className="relative aspect-[4/3] rounded-[18px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                <button
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: d.id })}
                  className="block w-full h-full cursor-pointer"
                >
                  <img
                    src={getDishImage(d.img_key, d.id, d.name)}
                    alt={d.name}
                    onError={(e) => handleFoodImgError(e, d.id, d.name)}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveDish(d.id)}
                  aria-label="Bỏ lưu món"
                  title="Bỏ lưu"
                  className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-[var(--tov-bg-surface)]/90 backdrop-blur text-[var(--tov-brand-primary)] flex items-center justify-center shadow cursor-pointer"
                >
                  <VnIcon name="bookmark" className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 flex-wrap text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-brand-primary)]">
                <span>
                  {REGION_LABEL[d.region || ''] || 'Việt Nam'}
                  {d.prep_minutes ? ` · ${d.prep_minutes} phút` : ''}
                </span>
                {d.is_demo && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[9.5px] text-[var(--tov-text-muted)] normal-case">
                    Dữ liệu demo
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('dish', { dishId: d.id })}
                className="text-left font-editorial font-semibold text-[18px] leading-[23px] text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] transition-colors mt-0.5 line-clamp-2 cursor-pointer"
              >
                {d.name}
              </button>
              <div className="flex items-center justify-between gap-2 mt-1">
                <span className="text-[12.5px] text-[var(--tov-text-muted)]">
                  {formatVnd(d.ref_price || d.price_vnd)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPlanDish(d);
                    setPlanDayOffset(0);
                    setPlanSlot('lunch');
                  }}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-brand-soft)] hover:text-[var(--tov-brand-primary)] text-[12px] font-semibold text-[var(--tov-text-secondary)] cursor-pointer transition-colors"
                >
                  + Lịch tuần
                </button>
              </div>
              {collections.length > 1 && (
                <div className="mt-1.5">
                  <select
                    defaultValue=""
                    aria-label={`Thêm ${d.name} vào bộ sưu tập`}
                    onChange={async (e) => {
                      const colId = e.target.value;
                      e.target.value = '';
                      if (!colId) return;
                      try {
                        await apiPost(`/me/collections/${encodeURIComponent(colId)}/dishes`, { dish_id: d.id });
                        const colName = collections.find((c) => c.id === colId)?.name || 'bộ sưu tập';
                        toast(`Đã thêm "${d.name}" vào "${colName}"`, 'herb');
                        await loadAll();
                      } catch (err) {
                        toast((err as Error).message || 'Không thêm được vào bộ sưu tập', 'danger');
                      }
                    }}
                    className="w-full px-2.5 py-1 rounded-full bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] text-[11px] text-[var(--tov-text-secondary)] cursor-pointer"
                  >
                    <option value="">+ Gắn vào bộ sưu tập...</option>
                    {collections
                      .filter((c) => !(c.dish_ids || []).includes(d.id))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-6 p-7 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)]">
              Chưa có món nào trong bộ sưu tập này
            </h2>
            <p className="text-[13.5px] text-[var(--tov-text-muted)] mt-1">
              Chọn nhanh các món Việt nổi bật bên dưới để thêm ngay vào danh sách yêu thích của bạn.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13px] font-semibold shrink-0 cursor-pointer"
          >
            Khám phá kho món
          </button>
        </div>
      )}

      {/* Curated Quick-Save Shelf (Borderless 4-Col) */}
      {quickSuggest.length > 0 && (
        <section className="mt-12 pt-8 border-t border-[var(--tov-border-hairline)]">
          <div className="flex items-end justify-between mb-5">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-text-muted)]">
                GỢI Ý THÊM VÀO BỘ SƯU TẬP
              </div>
              <h2 className="font-editorial font-semibold text-[24px] text-[var(--tov-text-primary)] mt-0.5">
                Món Việt đáng thử tuần này
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-7">
            {quickSuggest.slice(0, 4).map((d) => (
              <article key={d.id} className="group">
                <div className="relative aspect-[4/3] rounded-[18px] overflow-hidden bg-[var(--tov-bg-elevated)]">
                  <button
                    type="button"
                    onClick={() => onNavigate('dish', { dishId: d.id })}
                    className="block w-full h-full cursor-pointer"
                  >
                    <img
                      src={getDishImage(d.img_key, d.id, d.name)}
                      alt={d.name}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveDish(d.id)}
                    className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)]/95 backdrop-blur text-[11.5px] font-semibold text-[var(--tov-text-primary)] hover:bg-[var(--tov-brand-primary)] hover:text-[#FFFFFF] transition-colors shadow cursor-pointer"
                  >
                    + Lưu món
                  </button>
                </div>
                <div className="mt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-text-muted)]">
                  {REGION_LABEL[d.region || ''] || 'Việt Nam'}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('dish', { dishId: d.id })}
                  className="text-left font-editorial font-semibold text-[18px] leading-[23px] text-[var(--tov-text-primary)] group-hover:text-[var(--tov-brand-primary)] transition-colors mt-0.5 line-clamp-1 cursor-pointer"
                >
                  {d.name}
                </button>
                <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
                  {formatVnd(d.ref_price || d.price_vnd)}
                  {d.prep_minutes ? ` · ${d.prep_minutes} phút` : ''}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Day & Meal-Slot Picker Bottom Sheet for "+ Lịch tuần" */}
      </>
      )}
      <MobileSheet
        open={Boolean(planDish)}
        onClose={() => setPlanDish(null)}
        eyebrow="THÊM VÀO THỰC ĐƠN TUẦN"
        title={planDish?.name || 'Chọn ngày & bữa'}
        maxWidthClass="sm:max-w-[420px]"
      >
        {planDish && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[var(--tov-text-secondary)]">Chọn ngày</div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  [0, 'Hôm nay'],
                  [1, 'Ngày mai'],
                  [2, 'Ngày kia'],
                ].map(([offset, label]) => (
                  <button
                    key={String(offset)}
                    type="button"
                    onClick={() => setPlanDayOffset(Number(offset))}
                    className={`py-2.5 rounded-full text-[12.5px] font-semibold border cursor-pointer ${
                      planDayOffset === offset
                        ? 'bg-[var(--tov-espresso)] text-white border-transparent'
                        : 'bg-[var(--tov-bg-subtle)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[var(--tov-text-secondary)]">Chọn bữa</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['breakfast', '☀ Sáng'],
                    ['lunch', '🍚 Trưa'],
                    ['dinner', '🌙 Tối'],
                  ] as const
                ).map(([sid, lbl]) => (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => setPlanSlot(sid)}
                    className={`py-2.5 rounded-full text-[12.5px] font-semibold border cursor-pointer ${
                      planSlot === sid
                        ? 'bg-[var(--tov-brand-primary)] text-white border-transparent'
                        : 'bg-[var(--tov-bg-subtle)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                const targetDate = new Date(Date.now() + 7 * 3600000 + planDayOffset * 86400000).toISOString().slice(0, 10);
                const slotVi = planSlot === 'breakfast' ? 'Bữa sáng' : planSlot === 'lunch' ? 'Bữa trưa' : 'Bữa tối';
                try {
                  await apiPut('/meal-plans/weekly', { days: [{ date: targetDate, meals: { [planSlot]: planDish.id } }] });
                  toast(`Đã thêm "${planDish.name}" vào ${slotVi} (${targetDate})!`, 'herb');
                  setPlanDish(null);
                } catch (e) {
                  toast((e as Error).message || 'Không thêm được vào thực đơn tuần', 'danger');
                }
              }}
              className="w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer"
            >
              ✓ Thêm vào thực đơn tuần
            </button>
          </div>
        )}
      </MobileSheet>
    </div>
  );
}
