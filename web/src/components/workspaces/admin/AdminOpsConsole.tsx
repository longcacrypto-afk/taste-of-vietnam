import React, { useCallback, useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut, formatVnd } from '../../../lib/api';
import { useAppUi } from '../../../lib/i18n';

export function AdminOpsConsole({
  mode,
  onOpenRecipeEditor,
  onMutated,
}: {
  mode: 'mam_ops' | 'redirects' | 'reference';
  onOpenRecipeEditor?: (dish: { id: string; name: string }) => void;
  onMutated?: () => void;
}) {
  const { toast } = useAppUi();
  const [busy, setBusy] = useState(false);

  // M3 Măm AI & Vision Ops
  const [mamData, setMamData] = useState<any>(null);
  const [mamQuery, setMamQuery] = useState('');
  const [selectedConv, setSelectedConv] = useState<any>(null);
  const [loadingConv, setLoadingConv] = useState(false);

  // M5 Order Redirects Attribution Ledger
  const [redData, setRedData] = useState<any>(null);
  const [redPartner, setRedPartner] = useState('');
  const [redConfirmed, setRedConfirmed] = useState('');
  const [redQuery, setRedQuery] = useState('');

  // Reference Data CMS (M18 Barcodes, M16 FX & Glossary, M19 GI, M11 Completeness)
  const [refTab, setRefTab] = useState<'completeness' | 'barcodes' | 'fx' | 'glossary' | 'gi'>('completeness');
  const [glossaryRows, setGlossaryRows] = useState<any[]>([]);
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [glDrafts, setGlDrafts] = useState<Record<string, { en: string; ko: string; ja: string; zh: string }>>({});
  const [barcodes, setBarcodes] = useState<any[]>([]);
  const [bcCode, setBcCode] = useState('');
  const [bcName, setBcName] = useState('');
  const [bcBrand, setBcBrand] = useState('');
  const [bcComp, setBcComp] = useState('chill');
  const [bcDays, setBcDays] = useState('7');

  const [fxRates, setFxRates] = useState<{ USD: string; KRW: string; JPY: string; CNY: string }>({
    USD: '25400',
    KRW: '18.5',
    JPY: '168',
    CNY: '3500',
  });
  const [fxAsOf, setFxAsOf] = useState('');

  const [giRows, setGiRows] = useState<any[]>([]);
  const [giSearch, setGiSearch] = useState('');
  const [giDrafts, setGiDrafts] = useState<Record<string, { gi_level: string; gi_estimate: string; low_gi_tip: string }>>({});

  const [completeness, setCompleteness] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      if (mode === 'mam_ops') {
        const res = await apiGet<any>(`/admin/mam/overview?q=${encodeURIComponent(mamQuery)}`);
        setMamData(res);
      } else if (mode === 'redirects') {
        const qs = new URLSearchParams();
        if (redPartner) qs.set('partner', redPartner);
        if (redConfirmed) qs.set('confirmed', redConfirmed);
        if (redQuery.trim()) qs.set('q', redQuery.trim());
        const res = await apiGet<any>(`/admin/order-redirects?${qs.toString()}`);
        setRedData(res);
      } else if (mode === 'reference') {
        const [bRes, fRes, gRes, cRes, glRes] = await Promise.all([
          apiGet<{ items?: any[] }>('/admin/barcodes').catch(() => ({ items: [] })),
          apiGet<{ as_of?: string; rates?: Record<string, number> }>('/admin/fx-rates').catch(() => ({ as_of: '', rates: undefined })),
          apiGet<{ items?: any[] }>('/admin/nutrition-gi').catch(() => ({ items: [] })),
          apiGet<any>('/admin/catalog/completeness').catch(() => null),
          apiGet<{ items?: any[] }>(`/admin/glossary?q=${encodeURIComponent(glossaryQuery)}`).catch(() => ({ items: [] })),
        ]);
        setBarcodes(bRes.items || []);
        if (fRes.rates) {
          setFxRates({
            USD: String(fRes.rates.USD ?? 25400),
            KRW: String(fRes.rates.KRW ?? 18.5),
            JPY: String(fRes.rates.JPY ?? 168),
            CNY: String(fRes.rates.CNY ?? 3500),
          });
          setFxAsOf(fRes.as_of || '');
        }
        setGiRows(gRes.items || []);
        setCompleteness(cRes);
        setGlossaryRows(glRes.items || []);
      }
    } catch {
      // handled gracefully
    }
  }, [mode, mamQuery, redPartner, redConfirmed, redQuery, glossaryQuery]);

  useEffect(() => {
    const t = window.setTimeout(load, 180);
    return () => window.clearTimeout(t);
  }, [load]);

  // ── MODE 1: MĂM AI & VISION OPS (M3) ───────────────────────────────────────
  if (mode === 'mam_ops') {
    const sum = mamData?.summary || {};
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['Tổng hội thoại Măm', sum.total_conversations ?? 0, `${sum.total_messages ?? 0} tin nhắn đã lưu`],
            ['Ảnh Măm Vision hôm nay', sum.images_today ?? 0, `Giới hạn ${mamData?.daily_limit ?? 20} ảnh/người/ngày`],
            ['Tổng Token LLM', (sum.tokens_total ?? 0).toLocaleString('vi-VN'), 'Cộng dồn phiên chat thật'],
            ['Trí nhớ người dùng', sum.memory_facts ?? 0, 'M3/memory (khẩu vị & thói quen)'],
          ].map(([k, v, sub]) => (
            <div key={String(k)} className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-text-muted)]">{k}</div>
              <div className="font-editorial font-semibold text-[26px] mt-1 tabular-nums">{v}</div>
              <div className="text-[11.5px] text-[var(--tov-herb)] mt-0.5 truncate">{sub}</div>
            </div>
          ))}
        </div>

        {/* Vision Quota Leaderboard */}
        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                HẠN MỨC ẢNH MĂM VISION & TIÊU THỤ TOKEN HÔM NAY ({mamData?.day || ''})
              </div>
              <h2 className="font-editorial font-semibold text-[22px] mt-0.5">Giám sát Hạn mức AI theo Người dùng</h2>
            </div>
            <button type="button" onClick={load} className="px-3.5 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer">
              Làm mới
            </button>
          </div>
          {(mamData?.vision_usage || []).length === 0 ? (
            <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có phiên sử dụng Măm Vision / LLM nào được ghi nhận.</p>
          ) : (
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
              {(mamData.vision_usage || []).map((u: any) => (
                <div key={u.user_id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{u.user_name}</div>
                    <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                      Ảnh hôm nay: <strong>{u.images_today}/{mamData?.daily_limit ?? 20}</strong> · Token tích lũy: <strong>{(u.tokens_total || 0).toLocaleString('vi-VN')}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || u.images_today === 0}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await apiPost(`/admin/mam/users/${encodeURIComponent(u.user_id)}/reset-quota`, {
                          reason: 'Admin đặt lại hạn mức ảnh Măm Vision hôm nay',
                        });
                        toast(`Đã đặt lại hạn mức ảnh hôm nay cho ${u.user_name}`, 'herb');
                        await load();
                        onMutated?.();
                      } catch (err) {
                        toast((err as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer disabled:opacity-40"
                  >
                    ↺ Reset ảnh hôm nay
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Conversations QA Inspector */}
        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial font-semibold text-[22px]">Kiểm soát Chất lượng Hội thoại Măm AI</h2>
              <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                Đối chiếu câu trả lời của Măm AI đảm bảo Quy tắc 6 (chỉ lấy 3 phương án từ DB thật, không bịa tên quán/giá).
              </p>
            </div>
            <input
              value={mamQuery}
              onChange={(e) => setMamQuery(e.target.value)}
              placeholder="Tìm nội dung hội thoại, người dùng..."
              className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] w-full sm:w-[240px]"
            />
          </div>
          {(mamData?.conversations || []).length === 0 ? (
            <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có hội thoại nào khớp từ khóa.</p>
          ) : (
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
              {(mamData.conversations || []).map((c: any) => {
                const isOpen = selectedConv?.id === c.id;
                return (
                <div key={c.id} className="py-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold flex flex-wrap items-center gap-2">
                      <span>{c.title}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">
                        {c.message_count} tin nhắn ({c.user_messages} từ khách)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11.5px] text-[var(--tov-text-muted)]">
                        {c.user_name} {c.updated_at ? `· ${new Date(c.updated_at).toLocaleString('vi-VN')}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (isOpen) {
                            setSelectedConv(null);
                            return;
                          }
                          setLoadingConv(true);
                          try {
                            const detail = await apiGet<any>(`/admin/mam/conversations/${encodeURIComponent(c.id)}`);
                            setSelectedConv(detail);
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setLoadingConv(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11px] font-semibold cursor-pointer"
                      >
                        {isOpen ? 'Đóng hội thoại' : 'Xem toàn bộ →'}
                      </button>
                    </div>
                  </div>
                  {c.last_preview && !isOpen && (
                    <div className="text-[12px] text-[var(--tov-text-secondary)] line-clamp-2">
                      Tin gần nhất ({c.last_role}): {c.last_preview}
                    </div>
                  )}
                  {isOpen && (
                    <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2 max-h-[280px] overflow-y-auto">
                      {loadingConv ? (
                        <div className="text-[12px] text-[var(--tov-text-muted)]">Đang tải chi tiết hội thoại...</div>
                      ) : (
                        (selectedConv.messages || []).map((m: any) => (
                          <div key={m.idx} className={`p-2.5 rounded-[12px] text-[12px] ${m.role === 'user' ? 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]' : 'bg-[var(--tov-herb-soft)]/60'}`}>
                            <div className="text-[10.5px] font-bold uppercase text-[var(--tov-text-muted)] mb-0.5">
                              {m.role === 'user' ? 'Khách hàng' : 'Măm AI'} {m.options_count > 0 ? `· ${m.options_count} phương án DB` : ''}
                            </div>
                            <div className="whitespace-pre-wrap">{m.text}</div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── MODE 2: M5 GLOBAL ORDER REDIRECTS ATTRIBUTION LEDGER ───────────────────
  if (mode === 'redirects') {
    const byPartner: Record<string, number> = redData?.by_partner || {};
    const partnerEntries = Object.entries(byPartner).sort((a, b) => b[1] - a[1]);
    const totalRedirects = redData?.total || 0;

    const exportCsv = () => {
      const rows = redData?.items || [];
      const esc = (v: unknown) => {
        const s = String(v ?? '');
        return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const header = 'id,created_at,partner,place_name,dish_name,confirmed_eaten';
      const body = rows.map((r: any) =>
        [r.id, r.created_at || '', r.partner || '', r.place_name || r.place_id || '', r.dish_name || r.dish_id || '', r.loopback_confirmed_eaten || r.confirmed_at ? 'yes' : 'no']
          .map(esc)
          .join(',')
      );
      const blob = new Blob(['\uFEFF' + [header, ...body].join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'taste-of-vietnam-order-redirects.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(`Đã xuất ${rows.length} lượt chuyển đổi đối tác (CSV)`, 'herb');
    };

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-text-muted)]">TỔNG LƯỢT CHUYỂN QUÁN (M5)</div>
            <div className="font-editorial font-semibold text-[28px] mt-1 tabular-nums">{totalRedirects}</div>
            <div className="text-[11.5px] text-[var(--tov-text-muted)]">GrabFood / Shopee / Xanh SM / Maps / Gọi</div>
          </div>
          <div className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-herb)]">XÁC NHẬN ĐÃ ĂN (LOOPBACK)</div>
            <div className="font-editorial font-semibold text-[28px] mt-1 tabular-nums">{redData?.confirmed_eaten_total ?? 0}</div>
            <div className="text-[11.5px] text-[var(--tov-herb)]">Tỷ lệ xác nhận: {redData?.confirm_rate_pct ?? 0}%</div>
          </div>
          <div className="p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-brand-primary)]">KÊNH PHỔ BIẾN NHẤT</div>
            <div className="font-editorial font-semibold text-[24px] mt-1">{partnerEntries[0]?.[0] || 'Chưa có'}</div>
            <div className="text-[11.5px] text-[var(--tov-text-muted)]">
              {partnerEntries[0] ? `${partnerEntries[0][1]} lượt bấm` : 'Chờ dữ liệu chuyển đổi thật'}
            </div>
          </div>
        </div>

        {partnerEntries.length > 0 && (
          <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
            <div className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-text-muted)]">Phân bố theo Kênh Đối tác</div>
            <div className="space-y-2">
              {partnerEntries.map(([partner, cnt]) => {
                const pct = totalRedirects ? Math.round((cnt / totalRedirects) * 100) : 0;
                return (
                  <div key={partner} className="space-y-1">
                    <div className="flex justify-between text-[12.5px]">
                      <span className="font-semibold">{partner}</span>
                      <span className="tabular-nums text-[var(--tov-text-muted)]">{cnt} lượt ({pct}%)</span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
                      <div className="h-full rounded-full bg-[var(--tov-brand-primary)]" style={{ width: `${Math.max(4, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-editorial font-semibold text-[22px]">Sổ cái Chuyển đổi Đặt món ({redData?.filtered_total ?? 0})</h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={redQuery}
                onChange={(e) => setRedQuery(e.target.value)}
                placeholder="Tìm quán, món..."
                className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] w-full sm:w-[190px]"
              />
              <select value={redPartner} onChange={(e) => setRedPartner(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]">
                <option value="">Mọi đối tác</option>
                <option value="grabfood">GrabFood</option>
                <option value="shopeefood">ShopeeFood</option>
                <option value="xanhsm">Xanh SM</option>
                <option value="befood">BeFood</option>
                <option value="maps">Google Maps</option>
                <option value="phone">Gọi điện</option>
              </select>
              <select value={redConfirmed} onChange={(e) => setRedConfirmed(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]">
                <option value="">Mọi trạng thái ăn</option>
                <option value="yes">Đã xác nhận ăn</option>
                <option value="no">Chưa xác nhận</option>
              </select>
              <button type="button" onClick={exportCsv} className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer">
                ⬇ Xuất CSV
              </button>
            </div>
          </div>

          {(redData?.items || []).length === 0 ? (
            <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có lượt chuyển đổi nào khớp bộ lọc.</p>
          ) : (
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
              {(redData.items || []).map((r: any) => (
                <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10.5px] font-bold">
                        {r.partner}
                      </span>
                      <span>{r.place_name || r.place_id || 'Quán ăn'}</span>
                      {r.dish_name && <span className="text-[var(--tov-text-muted)] font-normal">· {r.dish_name}</span>}
                    </div>
                    <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                      {r.created_at ? new Date(r.created_at).toLocaleString('vi-VN') : ''}
                    </div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${r.loopback_confirmed_eaten || r.confirmed_at ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                    {r.loopback_confirmed_eaten || r.confirmed_at ? '✓ Đã xác nhận ăn' : 'Chưa xác nhận'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── MODE 3: REFERENCE DATA CMS (M11 / M18 / M16 / M19) ─────────────────────
  const filteredGi = giRows.filter((g) => !giSearch.trim() || g.dish_name.toLowerCase().includes(giSearch.trim().toLowerCase()));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {([
          ['completeness', `📋 Thiếu Giá & Công thức M11 (${completeness?.summary?.missing_market_cost ?? 0})`],
          ['barcodes', `🏷 Mã vạch Siêu thị M18 (${barcodes.length})`],
          ['fx', '💱 Tỷ giá Dịch Menu M16'],
          ['glossary', `🌐 Từ điển 4 Ngôn ngữ M16 (${glossaryRows.filter((x) => x.configured).length})`],
          ['gi', `🩺 Chỉ số GI Dinh dưỡng M19 (${giRows.filter((x) => x.gi_level).length}/${giRows.length})`],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setRefTab(id)}
            className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${
              refTab === id
                ? 'bg-[var(--tov-espresso)] text-white'
                : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {refTab === 'completeness' && completeness && (
        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
              KIỂM TOÁN CHẤT LƯỢNG KHO MÓN M11 & M2 ({completeness.total_food_dishes} MÓN ĂN)
            </div>
            <h2 className="font-editorial font-semibold text-[22px] mt-0.5">Món cần bổ sung Giá đi chợ / Công thức / Ảnh</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12.5px]">
            {[
              ['Thiếu giá đi chợ M11', completeness.summary?.missing_market_cost ?? 0],
              ['Thiếu bước nấu/NL', completeness.summary?.missing_recipe ?? 0],
              ['Thiếu ảnh bìa', completeness.summary?.missing_image ?? 0],
              ['Thiếu dinh dưỡng Macro', completeness.summary?.missing_macros ?? 0],
            ].map(([k, v]) => (
              <div key={String(k)} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                <div className="text-[11px] text-[var(--tov-text-muted)]">{k}</div>
                <div className="font-editorial font-semibold text-[22px] mt-0.5">{v}</div>
              </div>
            ))}
          </div>
          {(completeness.missing_market_cost || []).length === 0 ? (
            <p className="text-[13px] text-[var(--tov-herb)] font-medium">✓ Toàn bộ kho món ăn đã có đủ giá đi chợ cơ bản cho Thực đơn tuần M11!</p>
          ) : (
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
              {(completeness.missing_market_cost || []).slice(0, 25).map((d: any) => (
                <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{d.name} <span className="text-[11px] font-normal text-[var(--tov-text-muted)]">({d.id})</span></div>
                    <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                      {d.region} · Giá quán {formatVnd(d.ref_price)} · {d.steps_count} bước nấu · Chưa có giá đi chợ
                    </div>
                  </div>
                  {onOpenRecipeEditor && (
                    <button
                      type="button"
                      onClick={() => onOpenRecipeEditor({ id: d.id, name: d.name })}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold cursor-pointer"
                    >
                      📝 Bổ sung Giá & Công thức
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {refTab === 'barcodes' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiPost('/admin/barcodes', {
                  barcode: bcCode.trim(),
                  name: bcName.trim(),
                  brand: bcBrand.trim(),
                  compartment: bcComp,
                  shelf_life_days: Number(bcDays) || 7,
                });
                toast(`Đã thêm mã vạch EAN-13 ${bcCode.trim()}!`, 'herb');
                setBcCode('');
                setBcName('');
                setBcBrand('');
                await load();
              } catch (err) {
                toast((err as Error).message, 'danger');
              } finally {
                setBusy(false);
              }
            }}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3"
          >
            <h2 className="font-editorial font-semibold text-[20px]">+ Thêm Mã vạch Siêu thị EAN-13 (Tủ lạnh M18)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input required value={bcCode} onChange={(e) => setBcCode(e.target.value)} placeholder="Mã 13 số (vd: 8934673100119)" className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] font-mono" />
              <input required value={bcName} onChange={(e) => setBcName(e.target.value)} placeholder="Tên sản phẩm *" className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              <input value={bcBrand} onChange={(e) => setBcBrand(e.target.value)} placeholder="Thương hiệu (vd: Vinamilk)" className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              <select value={bcComp} onChange={(e) => setBcComp(e.target.value)} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                <option value="chill">Ngăn mát</option>
                <option value="freezer">Ngăn đá</option>
                <option value="veggie">Ngăn rau củ</option>
                <option value="door">Cánh tủ</option>
                <option value="pantry">Tủ khô</option>
              </select>
              <input type="number" min={1} max={730} value={bcDays} onChange={(e) => setBcDays(e.target.value)} placeholder="Hạn dùng (ngày)" className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
            </div>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
              Lưu mã vạch
            </button>
          </form>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
            <h3 className="font-editorial font-semibold text-[19px]">Danh mục Mã vạch EAN-13 ({barcodes.length})</h3>
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
              {barcodes.map((b) => (
                <div key={b.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[var(--tov-brand-primary)]">{b.barcode || b.code}</span>
                      <span>{b.name}</span>
                      {b.brand && <span className="text-[11.5px] text-[var(--tov-text-muted)]">· {b.brand}</span>}
                    </div>
                    <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                      Ngăn: {b.compartment || 'chill'} · Hạn mặc định: {b.shelf_life_days || 7} ngày
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await apiDelete(`/admin/barcodes/${encodeURIComponent(b.id)}`, { reason: `Xóa mã vạch ${b.barcode || b.id}` });
                        toast('Đã xóa mã vạch', 'espresso');
                        await load();
                      } catch (err) {
                        toast((err as Error).message, 'danger');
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
          </div>
        </div>
      )}

      {refTab === 'fx' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await apiPut('/admin/fx-rates', {
                rates: {
                  USD: Number(fxRates.USD),
                  KRW: Number(fxRates.KRW),
                  JPY: Number(fxRates.JPY),
                  CNY: Number(fxRates.CNY),
                },
                reason: 'Cập nhật tỷ giá quy đổi ngoại tệ M16',
              });
              toast('Đã cập nhật tỷ giá quy đổi Dịch Menu M16!', 'herb');
              await load();
            } catch (err) {
              toast((err as Error).message, 'danger');
            } finally {
              setBusy(false);
            }
          }}
          className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4"
        >
          <div>
            <h2 className="font-editorial font-semibold text-[22px]">Tỷ giá Quy đổi Giá Món ăn (Dịch Menu M16)</h2>
            <p className="text-[12.5px] text-[var(--tov-text-muted)]">
              Quy đổi VND sang ngoại tệ cho du khách nước ngoài. Cập nhật gần nhất: <strong>{fxAsOf || 'Chưa đặt'}</strong>.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(['USD', 'KRW', 'JPY', 'CNY'] as const).map((cur) => (
              <div key={cur}>
                <label className="block text-[11.5px] font-semibold text-[var(--tov-text-muted)] mb-1">1 {cur} = ? VND</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={fxRates[cur]}
                  onChange={(e) => setFxRates((prev) => ({ ...prev, [cur]: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] font-semibold tabular-nums"
                />
              </div>
            ))}
          </div>
          <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-full bg-[var(--tov-herb)] text-white text-[13px] font-semibold cursor-pointer">
            Lưu tỷ giá mới
          </button>
        </form>
      )}

      {refTab === 'glossary' && (
        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial font-semibold text-[22px]">Từ điển Dịch Menu Đa Ngôn Ngữ (M16 Glossary)</h2>
              <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                Bổ sung bản dịch chuẩn tiếng Anh (EN), Hàn (KO), Nhật (JA), Trung (ZH) cho mọi món ăn mới để phục vụ du khách.
              </p>
            </div>
            <input
              value={glossaryQuery}
              onChange={(e) => setGlossaryQuery(e.target.value)}
              placeholder="Tìm tên món ăn..."
              className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] w-full sm:w-[220px]"
            />
          </div>
          <div className="divide-y divide-[var(--tov-border-hairline)] text-[12.5px]">
            {glossaryRows.slice(0, 25).map((g) => {
              const dr = glDrafts[g.dish_id] || { en: g.en || '', ko: g.ko || '', ja: g.ja || '', zh: g.zh || '' };
              return (
                <div key={g.dish_id} className="py-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold flex items-center gap-2">
                      <span>{g.dish_name}</span>
                      <span className="text-[11px] font-normal text-[var(--tov-text-muted)]">({g.dish_id})</span>
                      {g.configured && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-bold">Đã dịch</span>}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await apiPut(`/admin/glossary/${encodeURIComponent(g.dish_id)}`, dr);
                          toast(`Đã lưu từ điển dịch cho "${g.dish_name}"`, 'herb');
                          await load();
                        } catch (err) {
                          toast((err as Error).message, 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                    >
                      Lưu bản dịch
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <input value={dr.en} onChange={(e) => setGlDrafts((m) => ({ ...m, [g.dish_id]: { ...dr, en: e.target.value } }))} placeholder="English (EN)" className="px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                    <input value={dr.ko} onChange={(e) => setGlDrafts((m) => ({ ...m, [g.dish_id]: { ...dr, ko: e.target.value } }))} placeholder="한국어 (KO)" className="px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                    <input value={dr.ja} onChange={(e) => setGlDrafts((m) => ({ ...m, [g.dish_id]: { ...dr, ja: e.target.value } }))} placeholder="日本語 (JA)" className="px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                    <input value={dr.zh} onChange={(e) => setGlDrafts((m) => ({ ...m, [g.dish_id]: { ...dr, zh: e.target.value } }))} placeholder="中文 (ZH)" className="px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {refTab === 'gi' && (
        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial font-semibold text-[22px]">Bảng Chỉ số Đường huyết GI (Dinh dưỡng M19)</h2>
              <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                Cấu hình mức GI (`low`/`medium`/`high`) và mẹo ăn lành mạnh để cảnh báo tinh bột nhanh chính xác.
              </p>
            </div>
            <input
              value={giSearch}
              onChange={(e) => setGiSearch(e.target.value)}
              placeholder="Tìm tên món ăn..."
              className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] w-full sm:w-[220px]"
            />
          </div>
          <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
            {filteredGi.slice(0, 30).map((g) => {
              const draft = giDrafts[g.dish_id] || {
                gi_level: g.gi_level || 'medium',
                gi_estimate: String(g.gi_estimate ?? 60),
                low_gi_tip: g.low_gi_tip || '',
              };
              return (
                <div key={g.dish_id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-[180px] flex-1">
                    <div className="font-semibold flex items-center gap-2">
                      <span>{g.dish_name}</span>
                      {g.gi_level && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${g.gi_level === 'low' ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : g.gi_level === 'high' ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' : 'bg-[#FEF3C7] text-[#92400E]'}`}>
                          GI {g.gi_level.toUpperCase()} ({g.gi_estimate})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={draft.gi_level}
                      onChange={(e) => setGiDrafts((m) => ({ ...m, [g.dish_id]: { ...draft, gi_level: e.target.value } }))}
                      className="px-2.5 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                    >
                      <option value="low">GI Thấp</option>
                      <option value="medium">GI Trung bình</option>
                      <option value="high">GI Cao</option>
                    </select>
                    <input
                      type="number"
                      min={10}
                      max={110}
                      value={draft.gi_estimate}
                      onChange={(e) => setGiDrafts((m) => ({ ...m, [g.dish_id]: { ...draft, gi_estimate: e.target.value } }))}
                      className="w-[62px] px-2 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                    />
                    <input
                      value={draft.low_gi_tip}
                      onChange={(e) => setGiDrafts((m) => ({ ...m, [g.dish_id]: { ...draft, low_gi_tip: e.target.value } }))}
                      placeholder="Mẹo giảm GI (vd: ăn kèm nhiều rau xanh)..."
                      className="flex-1 sm:flex-none min-w-0 sm:w-[220px] px-2.5 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await apiPut(`/admin/nutrition-gi/${encodeURIComponent(g.dish_id)}`, {
                            gi_level: draft.gi_level,
                            gi_estimate: Number(draft.gi_estimate) || 60,
                            low_gi_tip: draft.low_gi_tip,
                          });
                          toast(`Đã lưu chỉ số GI cho "${g.dish_name}"`, 'herb');
                          await load();
                        } catch (err) {
                          toast((err as Error).message, 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                    >
                      Lưu
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
