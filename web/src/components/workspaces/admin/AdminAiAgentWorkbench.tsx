import React, { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../../../lib/api';
import { dishImageUrl, handleFoodImgError } from '../../../lib/imageMap';
import { useAppUi } from '../../../lib/i18n';

interface AgentRun {
  id: string;
  agent_type: string;
  entity_type?: string;
  input_summary?: string;
  fetched?: number;
  staged?: number;
  duplicates?: number;
  confidence_score?: number;
  critical_count?: number;
  duration_ms?: number;
  ran_at?: string;
}

interface VenueAuditItem {
  place_id: string;
  name: string;
  address: string;
  is_verified: boolean;
  is_paused: boolean;
  verified_age_days: number | null;
  health_score: number;
  status: 'healthy' | 'warning' | 'critical';
  issues: Array<{ code: string; severity: string; message: string }>;
  open_reports_count: number;
}

interface VenueAuditRes {
  summary: {
    total_audited: number;
    healthy: number;
    warning: number;
    critical: number;
    stale_count: number;
    placeholder_coords_count: number;
    duplicate_pairs_count: number;
    staged_update_proposals: number;
  };
  duplicate_pairs: Array<{ place_a: { id: string; name: string }; place_b: { id: string; name: string }; distance_m: number | null; signals: string[] }>;
  places: VenueAuditItem[];
}

interface DishImageAuditItem {
  dish_id: string;
  dish_name: string;
  img_key?: string;
  status: string;
  matches_dish: boolean | null;
  accuracy_score: number | null;
  detected_subject_vi: string | null;
  issue_vi: string | null;
  recommendation: string;
  verified_badge?: boolean;
  model?: string | null;
}

interface DishImageAuditRes {
  sandbox?: boolean;
  summary: {
    total_audited: number;
    matched: number;
    mismatch: number;
    missing_or_broken: number;
    verified_badge_granted: number;
    staged_fix_proposals: number;
    vision_online: boolean;
  };
  items: DishImageAuditItem[];
}

export const AdminAiAgentWorkbench: React.FC<{ onProposalsChanged: () => void }> = ({ onProposalsChanged }) => {
  const { toast } = useAppUi();
  const [tab, setTab] = useState<'geo' | 'verify' | 'dish_images' | 'url' | 'vision' | 'mcp'>('dish_images');
  const [busy, setBusy] = useState(false);

  // Dish Image Accuracy Audit
  const [imgDishId, setImgDishId] = useState('');
  const [imgLimit, setImgLimit] = useState(6);
  const [imgAutoVerify, setImgAutoVerify] = useState(true);
  const [imgStageFixes, setImgStageFixes] = useState(true);
  const [imgAuditRes, setImgAuditRes] = useState<DishImageAuditRes | null>(null);

  // 1) URL Reader
  const [urlInput, setUrlInput] = useState('');
  const [urlEntityType, setUrlEntityType] = useState<'dish' | 'place'>('dish');
  const [urlResult, setUrlResult] = useState<string | null>(null);

  // 2) Vision Menu OCR
  const [visionPlaceName, setVisionPlaceName] = useState('');
  const [visionAddress, setVisionAddress] = useState('');
  const [visionPreview, setVisionPreview] = useState<string | null>(null);
  const [visionRes, setVisionRes] = useState<{
    sandbox?: boolean;
    message?: string;
    model?: string;
    matched_items?: Array<{ name: string; matched_dish_name: string; price: number }>;
    unmatched_items?: Array<{ name: string; price_vnd?: number | null }>;
  } | null>(null);

  // 3) Geo Discovery (OSM Overpass + Google Maps Link)
  const [geoCity, setGeoCity] = useState('Biên Hòa');
  const [geoQuery, setGeoQuery] = useState('');
  const [geoRadius, setGeoRadius] = useState(2500);
  const [geoLimit, setGeoLimit] = useState(6);
  const [mapsUrl, setMapsUrl] = useState('');
  const [geoSummary, setGeoSummary] = useState<string | null>(null);

  // 4) Venue Verification Agent
  const [auditData, setAuditData] = useState<VenueAuditRes | null>(null);

  // 5) MCP Sync & Agent Runs
  const [mcpEndpoint, setMcpEndpoint] = useState('');
  const [mcpToken, setMcpToken] = useState('');
  const [mcpQuery, setMcpQuery] = useState('món ăn Việt Nam công thức');
  const [mcpLimit, setMcpLimit] = useState(5);
  const [mcpResult, setMcpResult] = useState<string | null>(null);
  const [runs, setRuns] = useState<AgentRun[]>([]);

  const loadRuns = () => {
    apiGet<{ items?: AgentRun[] }>('/admin/agent/runs?limit=20')
      .then((r) => setRuns(r.items || []))
      .catch(() => {});
  };

  useEffect(() => {
    if (tab === 'mcp') loadRuns();
  }, [tab]);

  const runUrlReader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || busy) return;
    setBusy(true);
    setUrlResult(null);
    try {
      const res = await apiPost<{ proposal?: { id: string; payload?: { name?: string } }; rubric?: { confidence_score: number }; extractor?: string }>(
        '/admin/agent/ingest-url',
        { url: urlInput.trim(), entity_type: urlEntityType }
      );
      const msg = `Đã bóc tách "${res.proposal?.payload?.name || res.proposal?.id}" (${res.extractor}) · Độ tin cậy tất định: ${res.rubric?.confidence_score ?? 0}/100 → Đã đưa vào hàng đợi duyệt!`;
      setUrlResult(msg);
      toast(msg, 'herb');
      setUrlInput('');
      onProposalsChanged();
    } catch (err) {
      const msg = (err as Error).message || 'Không đọc được URL này';
      setUrlResult(`Lỗi: ${msg}`);
      toast(msg, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const runVisionOcr = async () => {
    if (!visionPreview || busy) return;
    setBusy(true);
    setVisionRes(null);
    try {
      const res = await apiPost<typeof visionRes>('/admin/agent/ocr-vision', {
        image_data_url: visionPreview,
        place_name: visionPlaceName.trim() || undefined,
        address: visionAddress.trim() || undefined,
        create_proposal: true,
      });
      setVisionRes(res);
      if (res?.sandbox) {
        toast(res.message || 'Chưa cấu hình Vision LLM', 'espresso');
      } else {
        toast(`Đã quét ảnh thực đơn (${res?.matched_items?.length || 0} món khớp catalog) và đưa vào hàng đợi duyệt!`, 'herb');
        onProposalsChanged();
      }
    } catch (err) {
      toast((err as Error).message || 'Lỗi Vision OCR', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const runGeoDiscovery = async (mode: 'osm' | 'maps') => {
    if (busy) return;
    if (mode === 'maps' && !mapsUrl.trim()) {
      toast('Hãy dán link Google Maps quán cần thu thập', 'danger');
      return;
    }
    setBusy(true);
    setGeoSummary(null);
    try {
      const payload =
        mode === 'maps'
          ? { maps_url: mapsUrl.trim() }
          : { city: geoCity, query: geoQuery.trim() || undefined, radius_m: geoRadius, limit: geoLimit };
      const res = await apiPost<{ source: string; area?: string; fetched: number; staged: number; skipped_duplicates: number }>(
        '/admin/agent/discover-places',
        payload
      );
      const msg =
        mode === 'maps'
          ? `Đã tách tọa độ GPS thật & đưa ${res.staged} quán vào hàng đợi duyệt!`
          : `OSM Overpass (${res.area || geoCity}): tìm thấy ${res.fetched} quán thật → đưa ${res.staged} quán mới vào hàng đợi duyệt (bỏ qua ${res.skipped_duplicates} quán trùng).`;
      setGeoSummary(msg);
      toast(msg, 'herb');
      if (mode === 'maps') setMapsUrl('');
      onProposalsChanged();
    } catch (err) {
      const msg = (err as Error).message || 'Không thể tìm quán thật lúc này';
      setGeoSummary(`Lỗi: ${msg}`);
      toast(msg, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const runVenueVerify = async (createProposals: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiPost<VenueAuditRes>('/admin/agent/verify-places', { create_update_proposals: createProposals });
      setAuditData(res);
      if (createProposals) {
        toast(`Đã quét ${res.summary.total_audited} quán & tạo ${res.summary.staged_update_proposals} đề xuất cập nhật (place_update)!`, 'herb');
        onProposalsChanged();
      } else {
        toast(`Đã hoàn tất kiểm chứng ${res.summary.total_audited} quán (${res.summary.critical} cần xử lý gấp)`, 'espresso');
      }
    } catch (err) {
      toast((err as Error).message || 'Không chạy được kiểm chứng quán', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const runDishImageAudit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiPost<DishImageAuditRes>(
        '/admin/agent/audit-dish-images',
        {
          dish_id: imgDishId.trim() || undefined,
          limit: imgLimit,
          apply_verified: imgAutoVerify,
          stage_fix_proposals: imgStageFixes,
        },
        { timeoutMs: 60000 }
      );
      setImgAuditRes(res);
      toast(
        `Đã quét ảnh ${res.summary.total_audited} món: ${res.summary.matched} khớp chuẩn · ${res.summary.mismatch} sai lệch · ${res.summary.missing_or_broken} thiếu ảnh`,
        res.summary.mismatch > 0 ? 'espresso' : 'herb'
      );
      if (res.summary.staged_fix_proposals > 0) onProposalsChanged();
    } catch (err) {
      toast((err as Error).message || 'Không chạy được AI kiểm tra ảnh món', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const toggleDishVerifiedBadge = async (dishId: string, enable: boolean) => {
    try {
      await apiPost(`/admin/dishes/${encodeURIComponent(dishId)}/verify-badge`, {
        verified: enable,
        image_verified: enable,
      });
      setImgAuditRes((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((it) => (it.dish_id === dishId ? { ...it, verified_badge: enable } : it)),
            }
          : prev
      );
      toast(enable ? 'Đã cấp huy hiệu "✓ Đã kiểm duyệt" cho món ăn!' : 'Đã gỡ huy hiệu kiểm duyệt', 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không cập nhật được trạng thái kiểm duyệt', 'danger');
    }
  };

  const runMcpSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMcpResult(null);
    try {
      const res = await apiPost<{ fetched: number; staged: number; skipped_duplicates: number }>('/admin/agent/sync-mcp', {
        endpoint: mcpEndpoint.trim() || undefined,
        token: mcpToken.trim() || undefined,
        query: mcpQuery.trim(),
        limit: mcpLimit,
      });
      const msg = `MCP gbrain: lấy ${res.fetched} bài → đưa ${res.staged} món mới vào hàng đợi duyệt (bỏ qua ${res.skipped_duplicates} trùng).`;
      setMcpResult(msg);
      toast(msg, 'herb');
      onProposalsChanged();
      loadRuns();
    } catch (err) {
      const msg = (err as Error).message || 'Không đồng bộ được từ MCP';
      setMcpResult(`Lỗi: ${msg}`);
      toast(msg, 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/30 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
            AI DATA & VENUE VERIFICATION AGENT (HUMAN-IN-THE-LOOP)
          </div>
          <h3 className="font-editorial font-semibold text-[20px] mt-0.5">
            Thu thập đa nguồn, Đọc thực đơn Vision & Kiểm chứng Quán thật
          </h3>
          <p className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
            Mọi dữ liệu Agent gom được đều chấm điểm tin cậy tất định, lưu nguồn trích dẫn và nằm ở hàng đợi chờ Admin duyệt — không bao giờ tự công khai hay bịa quán.
          </p>
        </div>
      </div>

      {/* 6 Agent Tool Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(
          [
            ['dish_images', '🖼 Kiểm tra ảnh món AI'],
            ['geo', '📍 Tìm quán thật (OSM / Maps)'],
            ['verify', '🛡️ Xác thực & Quét quán'],
            ['url', '🌐 Đọc từ URL'],
            ['vision', '📸 Vision OCR Thực đơn'],
            ['mcp', '🧠 MCP gbrain & Nhật ký'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-2 rounded-full text-[12.5px] font-semibold shrink-0 cursor-pointer transition-colors ${
              tab === k
                ? 'bg-[var(--tov-espresso)] text-white'
                : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 0: AI VISION DISH IMAGE ACCURACY AUDIT & VERIFIED BADGE */}
      {tab === 'dish_images' && (
        <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-bold text-[var(--tov-text-primary)]">
                AI Vision kiểm tra độ chính xác ảnh món &amp; Cấp huy hiệu “✓ Đã kiểm duyệt”
              </div>
              <div className="text-[12px] text-[var(--tov-text-muted)]">
                Đối chiếu ảnh đang hiển thị của từng món với tên món và nguyên liệu chính bằng Vision LLM. Ảnh khớp ≥ 75% được gắn huy hiệu kiểm duyệt; ảnh lệch sẽ cảnh báo sửa ngay.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={imgDishId}
              onChange={(e) => setImgDishId(e.target.value)}
              placeholder="Mã món cụ thể (vd: DISH-101) — bỏ trống để quét hàng loạt..."
              className="flex-1 min-w-[220px] px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
            />
            <select
              value={imgLimit}
              onChange={(e) => setImgLimit(Number(e.target.value) || 6)}
              className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
            >
              {[3, 6, 10, 15].map((n) => (
                <option key={n} value={n}>Quét {n} món</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={runDishImageAudit}
              className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Đang quét Vision AI...' : '🔍 Chạy AI Kiểm tra ảnh món'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[12px] text-[var(--tov-text-secondary)]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={imgAutoVerify} onChange={(e) => setImgAutoVerify(e.target.checked)} />
              <span>Tự cấp huy hiệu <strong>✓ Đã kiểm duyệt</strong> khi khớp ≥ 75%</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={imgStageFixes} onChange={(e) => setImgStageFixes(e.target.checked)} />
              <span>Tự tạo cảnh báo sửa ảnh nếu sai lệch</span>
            </label>
          </div>

          {imgAuditRes && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="p-2.5 rounded-[12px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]">
                  <div className="text-[18px] font-bold tabular-nums">{imgAuditRes.summary.matched}</div>
                  <div className="text-[11px] font-semibold">Ảnh khớp chuẩn</div>
                </div>
                <div className="p-2.5 rounded-[12px] bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]">
                  <div className="text-[18px] font-bold tabular-nums">{imgAuditRes.summary.mismatch}</div>
                  <div className="text-[11px] font-semibold">Ảnh sai lệch</div>
                </div>
                <div className="p-2.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]">
                  <div className="text-[18px] font-bold tabular-nums">{imgAuditRes.summary.missing_or_broken}</div>
                  <div className="text-[11px] font-semibold">Thiếu / hỏng ảnh</div>
                </div>
                <div className="p-2.5 rounded-[12px] bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]">
                  <div className="text-[18px] font-bold tabular-nums">{imgAuditRes.summary.verified_badge_granted}</div>
                  <div className="text-[11px] font-semibold">✓ Đã kiểm duyệt</div>
                </div>
              </div>

              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {imgAuditRes.items.map((it) => {
                  const ok = it.status === 'verified_match';
                  const warn = it.status === 'mismatch' || it.status === 'missing_image' || it.status === 'broken_image';
                  return (
                    <div
                      key={it.dish_id}
                      className="p-3 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col sm:flex-row sm:items-center gap-3"
                    >
                      <img
                        src={dishImageUrl(it.img_key, it.dish_id, it.dish_name)}
                        alt={it.dish_name}
                        onError={(e) => handleFoodImgError(e, it.dish_id, it.dish_name)}
                        className="w-16 h-12 rounded-[10px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]"
                      />
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[13px] text-[var(--tov-text-primary)]">{it.dish_name}</span>
                          <span className="text-[11px] text-[var(--tov-text-muted)] font-mono">{it.dish_id}</span>
                          {it.accuracy_score !== null && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                                ok
                                  ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                                  : warn
                                    ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                                    : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                              }`}
                            >
                              {ok ? `✓ Khớp ${it.accuracy_score}%` : `⚠ ${it.accuracy_score}%`}
                            </span>
                          )}
                          {it.verified_badge && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb)] text-white text-[10.5px] font-bold">
                              ✓ Đã kiểm duyệt
                            </span>
                          )}
                        </div>
                        {it.detected_subject_vi && (
                          <div className="text-[11.5px] text-[var(--tov-text-secondary)]">
                            Vision nhận diện: <strong>{it.detected_subject_vi}</strong>
                          </div>
                        )}
                        {it.issue_vi && (
                          <div className="text-[11.5px] text-[var(--tov-danger)] font-medium">
                            ⚠ {it.issue_vi}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleDishVerifiedBadge(it.dish_id, !it.verified_badge)}
                          className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                            it.verified_badge
                              ? 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'
                              : 'bg-[var(--tov-herb)] text-white'
                          }`}
                        >
                          {it.verified_badge ? 'Gỡ duyệt' : '✓ Duyệt món'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: GEO DISCOVERY (OSM OVERPASS + GOOGLE MAPS) */}
      {tab === 'geo' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="text-[12.5px] font-bold text-[var(--tov-text-primary)]">
              1. Quét quán thật qua OpenStreetMap Overpass (Miễn phí · GPS thật)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={geoCity}
                onChange={(e) => setGeoCity(e.target.value)}
                className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
              >
                {['Biên Hòa', 'TP.HCM', 'Hà Nội', 'Đà Nẵng', 'Huế', 'Cần Thơ', 'Nha Trang', 'Vũng Tàu'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                value={geoQuery}
                onChange={(e) => setGeoQuery(e.target.value)}
                placeholder="Lọc món (vd: phở, cơm tấm, bún)..."
                className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <label className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                <span className="text-[var(--tov-text-muted)]">Bán kính (m)</span>
                <input
                  type="number"
                  min={500}
                  max={8000}
                  step={500}
                  value={geoRadius}
                  onChange={(e) => setGeoRadius(Number(e.target.value) || 2500)}
                  className="w-20 text-right font-semibold bg-transparent focus:outline-none"
                />
              </label>
              <label className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                <span className="text-[var(--tov-text-muted)]">Số quán tối đa</span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={geoLimit}
                  onChange={(e) => setGeoLimit(Number(e.target.value) || 6)}
                  className="w-16 text-right font-semibold bg-transparent focus:outline-none"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => runGeoDiscovery('osm')}
              className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Đang quét bản đồ OSM...' : '📍 Tìm quán thật & đưa vào hàng đợi'}
            </button>
          </div>

          <div className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="text-[12.5px] font-bold text-[var(--tov-text-primary)]">
              2. Nhập trực tiếp từ Link Google Maps (Tách tọa độ + Reverse Geocode)
            </div>
            <input
              value={mapsUrl}
              onChange={(e) => setMapsUrl(e.target.value)}
              placeholder="Dán link https://www.google.com/maps/place/... hoặc maps.app.goo.gl/..."
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <p className="text-[11.5px] text-[var(--tov-text-muted)]">
              Agent tự giải link rút gọn, tách `@lat,lng` chính xác, tra địa chỉ thực qua Nominatim và đối chiếu trùng lặp đa tín hiệu.
            </p>
            <button
              type="button"
              disabled={busy || !mapsUrl.trim()}
              onClick={() => runGeoDiscovery('maps')}
              className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Đang tách tọa độ...' : '🔗 Tách quán từ Google Maps'}
            </button>
          </div>

          {geoSummary && (
            <div className="lg:col-span-2 p-3 rounded-[14px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12.5px] font-medium">
              {geoSummary}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VENUE VERIFICATION & FRESHNESS AGENT */}
      {tab === 'verify' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => runVenueVerify(false)}
              className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Đang kiểm chứng toàn bộ quán...' : '🛡️ Quét sức khỏe & độ tươi 90 ngày'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runVenueVerify(true)}
              className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              ⚡ Quét & tự tạo đề xuất vá (place_update)
            </button>
          </div>

          {auditData && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12px]">
                <div className="p-3 rounded-[14px] bg-[var(--tov-herb-soft)]/70">
                  <div className="text-[var(--tov-text-muted)]">Quán đạt chuẩn</div>
                  <div className="text-[20px] font-bold text-[var(--tov-herb)] tabular-nums">{auditData.summary.healthy}/{auditData.summary.total_audited}</div>
                </div>
                <div className="p-3 rounded-[14px] bg-[var(--tov-danger-soft)]/70">
                  <div className="text-[var(--tov-text-muted)]">Cần xử lý gấp</div>
                  <div className="text-[20px] font-bold text-[var(--tov-danger)] tabular-nums">{auditData.summary.critical}</div>
                </div>
                <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[var(--tov-text-muted)]">Quá hạn 90 ngày</div>
                  <div className="text-[20px] font-bold tabular-nums">{auditData.summary.stale_count}</div>
                </div>
                <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <div className="text-[var(--tov-text-muted)]">Cặp nghi trùng</div>
                  <div className="text-[20px] font-bold tabular-nums">{auditData.summary.duplicate_pairs_count}</div>
                </div>
              </div>

              <div className="max-h-[300px] overflow-y-auto space-y-2 pr-1">
                {auditData.places.slice(0, 20).map((pl) => (
                  <div
                    key={pl.place_id}
                    className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-start justify-between gap-2 text-[12.5px]"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-semibold flex flex-wrap items-center gap-2">
                        <span>{pl.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums ${
                            pl.status === 'healthy'
                              ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                              : pl.status === 'warning'
                                ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                                : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                          }`}
                        >
                          {pl.health_score}/100
                        </span>
                      </div>
                      <div className="text-[11.5px] text-[var(--tov-text-muted)]">{pl.address}</div>
                      {pl.issues.length > 0 && (
                        <ul className="text-[11.5px] text-[var(--tov-text-secondary)] list-disc pl-4 space-y-0.5">
                          {pl.issues.map((iss, idx) => (
                            <li key={idx} className={iss.severity === 'high' ? 'text-[var(--tov-danger)] font-medium' : ''}>
                              {iss.message}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: URL READER */}
      {tab === 'url' && (
        <form onSubmit={runUrlReader} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              value={urlEntityType}
              onChange={(e) => setUrlEntityType(e.target.value as 'dish' | 'place')}
              className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] font-semibold"
            >
              <option value="dish">Bóc tách Món ăn / Công thức (schema.org/Recipe + LLM)</option>
              <option value="place">Bóc tách Quán ăn (schema.org/Restaurant + LLM)</option>
            </select>
            <input
              type="url"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://... (bài công thức nấu ăn hoặc trang thông tin quán)"
              className="flex-1 min-w-[240px] px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Đang đọc URL...' : '🌐 Đọc & chuẩn hóa'}
            </button>
          </div>
          {urlResult && (
            <div className={`p-3 rounded-[14px] text-[12.5px] font-medium ${urlResult.startsWith('Lỗi') ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'}`}>
              {urlResult}
            </div>
          )}
        </form>
      )}

      {/* TAB 4: VISION MENU & SIGNAGE OCR */}
      {tab === 'vision' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={visionPlaceName}
              onChange={(e) => setVisionPlaceName(e.target.value)}
              placeholder="Tên quán (tùy chọn, AI tự đọc từ biển hiệu)"
              className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <input
              value={visionAddress}
              onChange={(e) => setVisionAddress(e.target.value)}
              placeholder="Địa chỉ quán (nếu biết)"
              className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <label className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-dashed border-[var(--tov-brand-primary)]/50 text-[12.5px] font-semibold text-center cursor-pointer">
              📸 {visionPreview ? 'Đổi ảnh thực đơn' : 'Chọn ảnh menu / biển hiệu'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => setVisionPreview(String(reader.result || ''));
                  reader.readAsDataURL(f);
                }}
              />
            </label>
          </div>
          {visionPreview && (
            <div className="flex flex-wrap items-center gap-3">
              <img src={visionPreview} alt="Menu preview" className="w-24 h-24 rounded-[14px] object-cover border border-[var(--tov-border-hairline)]" />
              <button
                type="button"
                disabled={busy}
                onClick={runVisionOcr}
                className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Vision AI đang đọc thực đơn...' : '✨ Quét ảnh bằng Vision LLM & tạo đề xuất'}
              </button>
            </div>
          )}
          {visionRes && (
            <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] space-y-1.5">
              {visionRes.sandbox ? (
                <div className="text-[var(--tov-danger)] font-medium">{visionRes.message}</div>
              ) : (
                <>
                  <div className="font-semibold text-[var(--tov-herb)]">
                    ✓ Model {visionRes.model} đã đọc xong · Khớp {visionRes.matched_items?.length || 0} món danh mục · {visionRes.unmatched_items?.length || 0} món mới chưa có trong catalog
                  </div>
                  {(visionRes.matched_items || []).slice(0, 6).map((m, i) => (
                    <div key={i} className="text-[12px]">
                      • {m.name} → <strong>{m.matched_dish_name}</strong> ({m.price.toLocaleString('vi-VN')}đ)
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: MCP SYNC & AGENT RUNS HISTORY */}
      {tab === 'mcp' && (
        <div className="space-y-4">
          <form onSubmit={runMcpSync} className="p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5">
            <div className="text-[12.5px] font-bold">Đồng bộ công thức từ MCP Server (Streamable HTTP · gbrain)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={mcpEndpoint}
                onChange={(e) => setMcpEndpoint(e.target.value)}
                placeholder="MCP Endpoint URL (để trống nếu dùng env MCP_GBRAIN_URL)"
                className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
              />
              <input
                type="password"
                value={mcpToken}
                onChange={(e) => setMcpToken(e.target.value)}
                placeholder="Bearer Token (không lưu vào mã nguồn)"
                className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={mcpQuery}
                onChange={(e) => setMcpQuery(e.target.value)}
                placeholder="Từ khóa tìm món trên MCP..."
                className="flex-1 min-w-[200px] px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
              />
              <input
                type="number"
                min={1}
                max={12}
                value={mcpLimit}
                onChange={(e) => setMcpLimit(Number(e.target.value) || 5)}
                className="w-20 px-3 py-2 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Đang kéo từ MCP...' : '🧠 Kéo dữ liệu MCP'}
              </button>
            </div>
            {mcpResult && <div className="text-[12px] font-medium text-[var(--tov-herb)]">{mcpResult}</div>}
          </form>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                Nhật ký các đợt chạy Agent ({runs.length})
              </div>
              <button type="button" onClick={loadRuns} className="text-[12px] font-semibold text-[var(--tov-brand-primary)] cursor-pointer">
                Làm mới
              </button>
            </div>
            {runs.length === 0 ? (
              <p className="text-[12.5px] text-[var(--tov-text-muted)]">Chưa có đợt chạy Agent nào được ghi nhận.</p>
            ) : (
              <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                {runs.map((r) => (
                  <div key={r.id} className="p-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--tov-brand-primary)]">{r.agent_type}</span>
                      <span className="text-[var(--tov-text-muted)]"> · {r.input_summary}</span>
                    </div>
                    <div className="text-[11.5px] text-[var(--tov-text-secondary)] tabular-nums shrink-0">
                      Lấy {r.fetched ?? 0} · Đưa duyệt {r.staged ?? 0} · Trùng {r.duplicates ?? 0}
                      {r.duration_ms ? ` · ${r.duration_ms}ms` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
