import React, { useCallback, useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, formatVnd } from '../../../lib/api';
import { useAppUi } from '../../../lib/i18n';

const ALLERGEN_KEYS = Object.keys(ALLERGY_LABEL);

const AREA_PRESETS = [
  { label: 'P. Thảo Điền, TP. Thủ Đức', lat: 10.8038, lng: 106.7336 },
  { label: 'P. Bến Nghé, Quận 1, TP.HCM', lat: 10.7769, lng: 106.7009 },
  { label: 'P. Hàng Trống, Hoàn Kiếm, Hà Nội', lat: 21.0285, lng: 105.8542 },
  { label: 'P. Hải Châu 1, Hải Châu, Đà Nẵng', lat: 16.0678, lng: 108.2208 },
  { label: 'P. Thắng Tam, TP. Vũng Tàu', lat: 10.346, lng: 107.0843 },
  { label: 'P. Ninh Kiều, TP. Cần Thơ', lat: 10.0342, lng: 105.7875 },
];

export function AdminToolsPanel({
  mode,
  onMutated,
}: {
  mode: 'areas' | 'allergen_rules' | 'simulator';
  onMutated?: () => void;
}) {
  const { toast } = useAppUi();
  const [busy, setBusy] = useState(false);

  // ── 1. Areas CMS state ─────────────────────────────────────────────────────
  const [areasData, setAreasData] = useState<{ derived: any[]; custom: any[] }>({ derived: [], custom: [] });
  const [areaName, setAreaName] = useState('');
  const [areaLat, setAreaLat] = useState('10.8038');
  const [areaLng, setAreaLng] = useState('106.7336');
  const [areaRadius, setAreaRadius] = useState('3500');
  const [areaNote, setAreaNote] = useState('');

  // ── 2. Custom Lá Guard Allergen Rules state ────────────────────────────────
  const [rulesData, setRulesData] = useState<{ builtin: any[]; custom: any[]; test_result: any }>({
    builtin: [],
    custom: [],
    test_result: null,
  });
  const [ruleKeyword, setRuleKeyword] = useState('');
  const [ruleTags, setRuleTags] = useState<string[]>([]);
  const [ruleNote, setRuleNote] = useState('');
  const [testPhrase, setTestPhrase] = useState('Bún riêu cua đồng mắm tôm chả lụa');
  const [showBuiltin, setShowBuiltin] = useState(false);

  // ── 3. Recommender & Lá Guard Simulator state ──────────────────────────────
  const [simMode, setSimMode] = useState<'eat_out' | 'cook'>('eat_out');
  const [simSlot, setSimSlot] = useState<'breakfast' | 'lunch' | 'snack' | 'dinner'>('lunch');
  const [simWeather, setSimWeather] = useState<'any' | 'rain' | 'hot' | 'cool'>('any');
  const [simBudget, setSimBudget] = useState('100000');
  const [simRegion, setSimRegion] = useState('');
  const [simAllergies, setSimAllergies] = useState<string[]>(['shrimp']);
  const [simResult, setSimResult] = useState<any>(null);

  const loadAreas = useCallback(async () => {
    try {
      const res = await apiGet<{ derived?: any[]; custom?: any[] }>('/admin/areas');
      setAreasData({ derived: res.derived || [], custom: res.custom || [] });
    } catch {
      /* ignore */
    }
  }, []);

  const loadRules = useCallback(async (probe = '') => {
    try {
      const qs = probe.trim() ? `?test=${encodeURIComponent(probe.trim())}` : '';
      const res = await apiGet<{ builtin?: any[]; custom?: any[]; test_result?: any }>(`/admin/allergen-rules${qs}`);
      setRulesData({ builtin: res.builtin || [], custom: res.custom || [], test_result: res.test_result || null });
    } catch {
      /* ignore */
    }
  }, []);

  const runSimulation = useCallback(async () => {
    setBusy(true);
    try {
      const res = await apiPost<any>('/admin/recommender/simulate', {
        mode: simMode,
        meal_slot: simSlot,
        weather: simWeather,
        budget_vnd: Number(simBudget) || 100000,
        region: simRegion || undefined,
        hard_allergies: simAllergies,
      });
      setSimResult(res);
    } catch (err) {
      toast((err as Error).message || 'Không chạy được giả lập gợi ý', 'danger');
    } finally {
      setBusy(false);
    }
  }, [simMode, simSlot, simWeather, simBudget, simRegion, simAllergies, toast]);

  useEffect(() => {
    if (mode === 'areas') loadAreas();
    if (mode === 'allergen_rules') loadRules(testPhrase);
    if (mode === 'simulator' && !simResult) runSimulation();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // ═══════════════════════════════════════════════════════════════════════════
  // MODE 1: AREAS CMS
  // ═══════════════════════════════════════════════════════════════════════════
  if (mode === 'areas') {
    return (
      <div className="space-y-5">
        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
              QUẢN LÝ ĐỊA BÀN PHỦ SÓNG · /API/V1/AREAS
            </div>
            <h2 className="font-editorial font-semibold text-[22px] mt-0.5">
              + Mở rộng Khu vực / Phường / Thành phố mới
            </h2>
            <p className="text-[12.5px] text-[var(--tov-text-muted)] mt-1">
              Khu vực tùy chỉnh đang bật sẽ hiển thị ngay trong bộ chọn khu vực ở Onboarding & Hồ sơ thực khách.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {AREA_PRESETS.map((pr) => (
              <button
                key={pr.label}
                type="button"
                onClick={() => {
                  setAreaName(pr.label);
                  setAreaLat(String(pr.lat));
                  setAreaLng(String(pr.lng));
                }}
                className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]/50 text-[11.5px] font-medium cursor-pointer"
              >
                📍 {pr.label}
              </button>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (areaName.trim().length < 3) {
                toast('Nhập tên khu vực tối thiểu 3 ký tự', 'danger');
                return;
              }
              setBusy(true);
              try {
                await apiPost('/admin/areas', {
                  name: areaName.trim(),
                  lat: Number(areaLat),
                  lng: Number(areaLng),
                  radius_m: Number(areaRadius) || 3500,
                  note: areaNote.trim(),
                });
                toast(`Đã thêm khu vực "${areaName.trim()}"`, 'herb');
                setAreaName('');
                setAreaNote('');
                await loadAreas();
                onMutated?.();
              } catch (err) {
                toast((err as Error).message || 'Không thêm được khu vực', 'danger');
              } finally {
                setBusy(false);
              }
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5"
          >
            <input
              value={areaName}
              onChange={(e) => setAreaName(e.target.value)}
              placeholder="Tên khu vực (vd: P. Thảo Điền, TP. Thủ Đức) *"
              className="md:col-span-5 px-4 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <input
              type="number"
              step="0.0001"
              value={areaLat}
              onChange={(e) => setAreaLat(e.target.value)}
              placeholder="Vĩ độ (Lat)"
              className="md:col-span-2 px-3 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <input
              type="number"
              step="0.0001"
              value={areaLng}
              onChange={(e) => setAreaLng(e.target.value)}
              placeholder="Kinh độ (Lng)"
              className="md:col-span-2 px-3 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <input
              type="number"
              min={500}
              max={25000}
              value={areaRadius}
              onChange={(e) => setAreaRadius(e.target.value)}
              placeholder="Bán kính (m)"
              className="md:col-span-3 px-3 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <input
              value={areaNote}
              onChange={(e) => setAreaNote(e.target.value)}
              placeholder="Ghi chú triển khai (tùy chọn)..."
              className="md:col-span-9 px-4 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <button
              type="submit"
              disabled={busy}
              className="md:col-span-3 px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              + Lưu khu vực
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-editorial font-semibold text-[19px]">
              Khu vực Admin mở rộng ({areasData.custom.length})
            </h3>
            {areasData.custom.length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)]">
                Chưa có khu vực mở rộng thủ công nào. Dùng form phía trên để bổ sung địa bàn mới.
              </p>
            ) : (
              <div className="space-y-2">
                {areasData.custom.map((a) => (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
                  >
                    <div>
                      <div className="font-semibold flex items-center gap-2">
                        <span>{a.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            a.active
                              ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                              : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                          }`}
                        >
                          {a.active ? 'Đang bật' : 'Tạm ẩn'}
                        </span>
                      </div>
                      <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-0.5">
                        ({a.lat}, {a.lng}) · Bán kính {a.radius_m}m {a.note ? `· ${a.note}` : ''}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPatch(`/admin/areas/${encodeURIComponent(a.id)}`, { active: !a.active });
                            await loadAreas();
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {a.active ? 'Ẩn' : 'Bật'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiDelete(`/admin/areas/${encodeURIComponent(a.id)}`);
                            toast(`Đã xóa khu vực ${a.name}`, 'espresso');
                            await loadAreas();
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-editorial font-semibold text-[19px]">
              Khu vực tự suy ra từ Quán xác minh ({areasData.derived.length})
            </h3>
            {areasData.derived.length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có khu vực nào có quán xác minh đủ tọa độ.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)] text-[12.5px]">
                {areasData.derived.map((a) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold">{a.name}</div>
                      <div className="text-[11px] text-[var(--tov-text-muted)]">
                        Tâm ({a.lat}, {a.lng})
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-bold">
                      {a.place_count} quán
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MODE 2: CUSTOM LÁ GUARD ALLERGEN RULES
  // ═══════════════════════════════════════════════════════════════════════════
  if (mode === 'allergen_rules') {
    return (
      <div className="space-y-5">
        {/* Live Allergen Phrase Tester */}
        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
            KIỂM THỬ BỘ LỌC CỨNG LÁ GUARD (QUY TẮC 4)
          </div>
          <h2 className="font-editorial font-semibold text-[22px]">Kiểm tra Nhận diện Dị nguyên theo Tên món / Nguyên liệu</h2>
          <div className="flex flex-wrap gap-2">
            <input
              value={testPhrase}
              onChange={(e) => setTestPhrase(e.target.value)}
              placeholder="Nhập tên món hoặc nguyên liệu (vd: Bún riêu cua mắm tôm)..."
              className="w-full sm:w-auto sm:flex-1 sm:min-w-[220px] px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <button
              type="button"
              onClick={() => loadRules(testPhrase)}
              className="px-5 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer"
            >
              🔍 Kiểm tra ngay
            </button>
          </div>
          {rulesData.test_result && (
            <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center gap-2 text-[12.5px]">
              <span className="font-semibold text-[var(--tov-text-secondary)]">Kết quả suy luận:</span>
              {rulesData.test_result.allergen_tags.length === 0 ? (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-semibold text-[11.5px]">
                  ✓ Không phát hiện dị nguyên phổ biến
                </span>
              ) : (
                rulesData.test_result.allergen_tags.map((tag: string) => (
                  <span
                    key={tag}
                    className="px-2.5 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] font-bold text-[11.5px]"
                  >
                    🔒 {ALLERGY_LABEL[tag] || tag}
                  </span>
                ))
              )}
              {rulesData.test_result.custom_hits?.length > 0 && (
                <span className="text-[11px] text-[var(--tov-herb)] font-semibold">
                  (Khớp từ khóa tùy chỉnh: {rulesData.test_result.custom_hits.join(', ')})
                </span>
              )}
            </div>
          )}
        </div>

        {/* Add Custom Allergen Keyword */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (ruleKeyword.trim().length < 2 || ruleTags.length === 0) {
              toast('Cần nhập từ khóa (≥2 ký tự) và chọn ít nhất 1 nhãn dị ứng', 'danger');
              return;
            }
            setBusy(true);
            try {
              await apiPost('/admin/allergen-rules', {
                keyword: ruleKeyword.trim(),
                allergen_tags: ruleTags,
                note: ruleNote.trim(),
              });
              toast(`Đã thêm từ khóa Lá Guard "${ruleKeyword.trim()}"`, 'herb');
              setRuleKeyword('');
              setRuleTags([]);
              setRuleNote('');
              await loadRules(testPhrase);
              onMutated?.();
            } catch (err) {
              toast((err as Error).message || 'Không thêm được quy tắc', 'danger');
            } finally {
              setBusy(false);
            }
          }}
          className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3"
        >
          <h3 className="font-editorial font-semibold text-[19px]">+ Bổ sung Từ khóa Đặc sản / Địa phương vào Từ điển Lá Guard</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input
              value={ruleKeyword}
              onChange={(e) => setRuleKeyword(e.target.value)}
              placeholder="Từ khóa nguyên liệu (vd: mắm cáy, tép riu, bột mì nguyên cám) *"
              className="px-4 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <input
              value={ruleNote}
              onChange={(e) => setRuleNote(e.target.value)}
              placeholder="Ghi chú nguồn gốc / lý do gắn cờ..."
              className="px-4 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ALLERGEN_KEYS.map((k) => {
              const on = ruleTags.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setRuleTags((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer border ${
                    on
                      ? 'bg-[var(--tov-danger)] text-white border-[var(--tov-danger)]'
                      : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                  }`}
                >
                  {on ? '✓ ' : '+ '}
                  {ALLERGY_LABEL[k]}
                </button>
              );
            })}
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            + Lưu quy tắc Lá Guard
          </button>
        </form>

        {/* Custom Rules List */}
        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-editorial font-semibold text-[19px]">
              Từ khóa Tùy chỉnh ({rulesData.custom.length}) · Bộ lõi Hệ thống ({rulesData.builtin.length} quy tắc)
            </h3>
            <button
              type="button"
              onClick={() => setShowBuiltin((v) => !v)}
              className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
            >
              {showBuiltin ? 'Ẩn bộ lõi' : `Xem ${rulesData.builtin.length} quy tắc lõi (chỉ đọc)`}
            </button>
          </div>
          {rulesData.custom.length === 0 ? (
            <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có từ khóa mở rộng nào ngoài 13 nhóm quy tắc lõi.</p>
          ) : (
            <div className="space-y-2">
              {rulesData.custom.map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>"{r.keyword}"</strong>
                    <span>→</span>
                    {(r.allergen_tags || []).map((t: string) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11px] font-bold"
                      >
                        {ALLERGY_LABEL[t] || t}
                      </span>
                    ))}
                    {r.note && <span className="text-[11.5px] text-[var(--tov-text-muted)]">· {r.note}</span>}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await apiDelete(`/admin/allergen-rules/${encodeURIComponent(r.id)}`);
                        toast(`Đã xóa từ khóa "${r.keyword}"`, 'espresso');
                        await loadRules(testPhrase);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </div>
          )}

          {showBuiltin && (
            <div className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-1.5 text-[11.5px]">
              {rulesData.builtin.map((b) => (
                <div key={b.id} className="p-2.5 rounded-[10px] bg-[var(--tov-bg-canvas)] flex flex-wrap items-center justify-between gap-2">
                  <code className="text-[11px] text-[var(--tov-text-secondary)] break-all max-w-[75%]">{b.pattern}</code>
                  <div className="flex flex-wrap gap-1">
                    {b.allergen_tags.map((t: string) => (
                      <span key={t} className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-bold text-[10px]">
                        {ALLERGY_LABEL[t] || t}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MODE 3: LIVE RECOMMENDER & LÁ GUARD SIMULATOR
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-5">
      <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
              KIỂM CHỨNG THUẬT TOÁN GỢI Ý & AN TOÀN LÁ GUARD
            </div>
            <h2 className="font-editorial font-semibold text-[22px] mt-0.5">Giả lập Ngữ cảnh Thực khách theo Thời gian thực</h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={runSimulation}
            className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Đang tính toán...' : '▶ Chạy giả lập gợi ý'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[12.5px]">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Chế độ ăn</span>
            <select
              value={simMode}
              onChange={(e) => setSimMode(e.target.value as any)}
              className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
            >
              <option value="eat_out">Đi ăn quán</option>
              <option value="cook">Tự nấu tại nhà</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Khung bữa</span>
            <select
              value={simSlot}
              onChange={(e) => setSimSlot(e.target.value as any)}
              className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
            >
              <option value="breakfast">Bữa sáng</option>
              <option value="lunch">Bữa trưa</option>
              <option value="snack">Bữa xế</option>
              <option value="dinner">Bữa tối</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Thời tiết</span>
            <select
              value={simWeather}
              onChange={(e) => setSimWeather(e.target.value as any)}
              className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
            >
              <option value="any">Bất kỳ</option>
              <option value="rain">Trời mưa</option>
              <option value="hot">Nắng nóng</option>
              <option value="cool">Mát mẻ</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Ngân sách (VNĐ)</span>
            <input
              type="number"
              step={10000}
              value={simBudget}
              onChange={(e) => setSimBudget(e.target.value)}
              className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Vùng miền</span>
            <select
              value={simRegion}
              onChange={(e) => setSimRegion(e.target.value)}
              className="w-full px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
            >
              <option value="">Toàn quốc</option>
              <option value="bac">Miền Bắc</option>
              <option value="trung">Miền Trung</option>
              <option value="nam">Miền Nam</option>
            </select>
          </label>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Giả lập dị ứng cứng Lá Guard:</div>
          <div className="flex flex-wrap gap-1.5">
            {ALLERGEN_KEYS.map((k) => {
              const on = simAllergies.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSimAllergies((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer border ${
                    on
                      ? 'bg-[var(--tov-danger)] text-white border-[var(--tov-danger)]'
                      : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                  }`}
                >
                  {on ? '🚫 ' : ''}
                  {ALLERGY_LABEL[k]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {simResult && (
        <>
          <div
            className={`p-4 rounded-[18px] border flex flex-wrap items-center justify-between gap-2 text-[12.5px] ${
              simResult.safety_checks?.passed_all
                ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)]/30 text-[var(--tov-herb)]'
                : 'bg-[var(--tov-danger-soft)] border-[var(--tov-danger)]/30 text-[var(--tov-danger)]'
            }`}
          >
            <div className="font-semibold">
              {simResult.safety_checks?.passed_all ? '✓ Đạt chuẩn 100% Quy tắc 4 & Quy tắc 5' : '⚠ Phát hiện bất thường cần kiểm tra'}
            </div>
            <div className="flex flex-wrap gap-3 text-[12px] font-medium">
              <span>Ứng viên hợp lệ: <strong>{simResult.eligible_count}/{simResult.total_dishes_in_db}</strong></span>
              <span>Rò rỉ dị ứng: <strong>{simResult.safety_checks?.allergen_leaks ?? 0}</strong></span>
              <span>Rò rỉ đồ uống: <strong>{simResult.safety_checks?.drink_leaks ?? 0}</strong></span>
              <span>Tài trợ: <strong>{Math.round((simResult.sponsored_ratio || 0) * 100)}%</strong> (≤33%)</span>
              <span>Độ trễ: <strong>{simResult.latency_ms}ms</strong></span>
            </div>
          </div>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-editorial font-semibold text-[19px]">Top 3 Gợi ý hiển thị cho thực khách ({simResult.top3?.length || 0})</h3>
            {simResult.top3?.length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)]">
                Không có món phù hợp với bộ điều kiện này. {simResult.reasons?.join(' · ')}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {simResult.top3.map((it: any, idx: number) => (
                  <div
                    key={it.dish_id}
                    className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1.5 text-[12.5px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--tov-text-muted)]">#{idx + 1}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          it.is_sponsored
                            ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                            : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                        }`}
                      >
                        {it.badge_label || (it.is_sponsored ? 'Tài trợ' : 'Gợi ý tự nhiên')}
                      </span>
                    </div>
                    <div className="font-semibold text-[14.5px]">{it.name}</div>
                    <div className="text-[var(--tov-brand-primary)] font-bold tabular-nums">
                      {it.price_vnd ? formatVnd(it.price_vnd) : 'Theo công thức'} · Điểm {it.score}
                    </div>
                    <div className="text-[11.5px] text-[var(--tov-text-muted)]">{it.reason}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {simResult.top10?.length > 0 && (
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-editorial font-semibold text-[19px]">Bảng xếp hạng Top 10 ứng viên vượt qua Bộ lọc</h3>
              <div className="divide-y divide-[var(--tov-border-hairline)] text-[12.5px]">
                {simResult.top10.map((row: any) => (
                  <div key={row.dish_id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-[var(--tov-text-muted)] mr-2">#{row.rank}</span>
                      <strong>{row.name}</strong>{' '}
                      <span className="text-[11.5px] text-[var(--tov-text-muted)]">({row.dish_id})</span>
                      {row.nearest_place_name && (
                        <span className="text-[11.5px] text-[var(--tov-herb)] ml-2">· {row.nearest_place_name}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11.5px]">
                      <span>{row.price_vnd ? formatVnd(row.price_vnd) : '—'}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] font-bold tabular-nums">
                        Điểm {row.score}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
