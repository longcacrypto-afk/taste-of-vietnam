import React, { useCallback, useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost } from '../../../lib/api';
import { useAppUi } from '../../../lib/i18n';

export function AdminGrowthTicketsPanel({
  mode,
  dishes,
  onMutated,
}: {
  mode: 'growth' | 'tickets';
  dishes: Array<{ id: string; name: string }>;
  onMutated?: () => void;
}) {
  const { toast } = useAppUi();
  const [busy, setBusy] = useState(false);

  // Growth (M10 Experiments + M10 NLU Cases + M17 FMCG Campaigns)
  const [subTab, setSubTab] = useState<'experiments' | 'nlu' | 'fmcg'>('experiments');
  const [experiments, setExperiments] = useState<any[]>([]);
  const [nluCases, setNluCases] = useState<any[]>([]);
  const [fmcgList, setFmcgList] = useState<any[]>([]);

  // New Experiment form
  const [expName, setExpName] = useState('');
  const [expMetric, setExpMetric] = useState('conversion_rate');
  const [expA, setExpA] = useState('Bản hiện tại (A)');
  const [expB, setExpB] = useState('Bản thử nghiệm (B)');

  // New NLU Case form
  const [nluText, setNluText] = useState('');
  const [nluParty, setNluParty] = useState('2');
  const [nluBudget, setNluBudget] = useState('150000');
  const [nluSlot, setNluSlot] = useState('lunch');

  // New FMCG Campaign form
  const [fBrand, setFBrand] = useState('');
  const [fTitle, setFTitle] = useState('');
  const [fIng, setFIng] = useState('');
  const [fDishIds, setFDishIds] = useState<string[]>([]);

  // Ops Tickets (SYS/ticket)
  const [tickets, setTickets] = useState<any[]>([]);
  const [tStatusFilter, setTStatusFilter] = useState('all');
  const [tSubject, setTSubject] = useState('');
  const [tDetail, setTDetail] = useState('');
  const [tCategory, setTCategory] = useState<'merchant_support' | 'user_issue' | 'data_bug' | 'payment' | 'other'>('merchant_support');
  const [tPriority, setTPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [tTargetRef, setTTargetRef] = useState('');
  const [resNotes, setResNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      if (mode === 'growth') {
        const [eRes, nRes, fRes] = await Promise.all([
          apiGet<{ items?: any[] }>('/admin/experiments').catch(() => ({ items: [] })),
          apiGet<{ items?: any[] }>('/admin/nlu-cases').catch(() => ({ items: [] })),
          apiGet<{ items?: any[] }>('/admin/fmcg-campaigns').catch(() => ({ items: [] })),
        ]);
        setExperiments(eRes.items || []);
        setNluCases(nRes.items || []);
        setFmcgList(fRes.items || []);
      } else {
        const res = await apiGet<{ items?: any[] }>(`/admin/tickets?status=${encodeURIComponent(tStatusFilter)}`).catch(() => ({ items: [] }));
        setTickets(res.items || []);
      }
    } catch {
      // handled gracefully
    }
  }, [mode, tStatusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  if (mode === 'tickets') {
    return (
      <div className="space-y-5">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await apiPost('/admin/tickets', {
                subject: tSubject.trim(),
                detail: tDetail.trim(),
                category: tCategory,
                priority: tPriority,
                target_ref: tTargetRef.trim(),
              });
              toast('Đã tạo phiếu hỗ trợ vận hành & ghi Audit Log!', 'herb');
              setTSubject('');
              setTDetail('');
              setTTargetRef('');
              await load();
              onMutated?.();
            } catch (err) {
              toast((err as Error).message, 'danger');
            } finally {
              setBusy(false);
            }
          }}
          className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3.5"
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
              PHIẾU HỖ TRỢ & SỰ CỐ VẬN HÀNH NỘI BỘ (SYS/TICKET)
            </div>
            <h2 className="font-editorial font-semibold text-[22px] mt-0.5">+ Ghi nhận Yêu cầu Hỗ trợ Quán / Thực khách</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input required value={tSubject} onChange={(e) => setTSubject(e.target.value)} placeholder="Tiêu đề sự cố / yêu cầu hỗ trợ *" className="sm:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
            <select value={tCategory} onChange={(e) => setTCategory(e.target.value as any)} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
              <option value="merchant_support">Hỗ trợ Chủ quán</option>
              <option value="user_issue">Phản hồi Thực khách</option>
              <option value="data_bug">Sai lệch Dữ liệu</option>
              <option value="payment">Đối soát Thanh toán</option>
              <option value="other">Khác</option>
            </select>
            <select value={tPriority} onChange={(e) => setTPriority(e.target.value as any)} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
              <option value="high">Ưu tiên Cao</option>
              <option value="medium">Ưu tiên Trung bình</option>
              <option value="low">Ưu tiên Thấp</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input value={tDetail} onChange={(e) => setTDetail(e.target.value)} placeholder="Mô tả chi tiết tình huống cần xử lý..." className="sm:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
            <input value={tTargetRef} onChange={(e) => setTTargetRef(e.target.value)} placeholder="Mã liên quan (PLACE-..., DISH-..., BK-...)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
          </div>
          <button type="submit" disabled={busy} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
            Tạo phiếu hỗ trợ
          </button>
        </form>

        <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-editorial font-semibold text-[21px]">Danh sách Phiếu Vận hành ({tickets.length})</h3>
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', 'Tất cả'],
                ['open', 'Đang mở'],
                ['in_progress', 'Đang xử lý'],
                ['resolved', 'Đã xong'],
              ] as const).map(([st, lbl]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setTStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                    tStatusFilter === st
                      ? 'bg-[var(--tov-espresso)] text-white'
                      : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          {tickets.length === 0 ? (
            <p className="text-[13px] text-[var(--tov-text-muted)]">Không có phiếu hỗ trợ nào trong mục này.</p>
          ) : (
            <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
              {tickets.map((tk) => (
                <div key={tk.id} className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[var(--tov-brand-primary)]">{tk.id}</span>
                        <span>{tk.subject}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${tk.priority === 'high' ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' : tk.priority === 'medium' ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                          {tk.priority === 'high' ? 'Ưu tiên cao' : tk.priority === 'medium' ? 'Trung bình' : 'Thấp'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${tk.status === 'resolved' ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : tk.status === 'in_progress' ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]' : 'bg-[var(--tov-bg-elevated)]'}`}>
                          {tk.status === 'resolved' ? '✓ Đã xong' : tk.status === 'in_progress' ? 'Đang xử lý' : 'Mới mở'}
                        </span>
                      </div>
                      {tk.detail && <div className="text-[12.5px] text-[var(--tov-text-secondary)]">{tk.detail}</div>}
                      <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                        Phân loại: {tk.category} {tk.target_ref ? `· Liên quan: ${tk.target_ref}` : ''} · Phụ trách: {tk.assignee || 'Chưa gán'}
                        {tk.resolution_note ? ` · Kết quả: ${tk.resolution_note}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {tk.status !== 'resolved' && (
                        <>
                          <input
                            value={resNotes[tk.id] || ''}
                            onChange={(e) => setResNotes((m) => ({ ...m, [tk.id]: e.target.value }))}
                            placeholder="Ghi chú xử lý..."
                            className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11.5px] w-[150px]"
                          />
                          {tk.status === 'open' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await apiPatch(`/admin/tickets/${encodeURIComponent(tk.id)}`, { status: 'in_progress', resolution_note: resNotes[tk.id] || '' });
                                  toast('Đã chuyển sang Đang xử lý', 'herb');
                                  await load();
                                } catch (err) {
                                  toast((err as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-semibold cursor-pointer"
                            >
                              Nhận xử lý
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPatch(`/admin/tickets/${encodeURIComponent(tk.id)}`, { status: 'resolved', resolution_note: resNotes[tk.id] || 'Đã xử lý xong' });
                                toast(`Đã hoàn tất phiếu ${tk.id}`, 'herb');
                                await load();
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                          >
                            ✓ Hoàn tất
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiDelete(`/admin/tickets/${encodeURIComponent(tk.id)}`, { reason: `Xóa phiếu ${tk.id}` });
                            toast('Đã xóa phiếu hỗ trợ', 'espresso');
                            await load();
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── MODE: GROWTH, A/B EXPERIMENTS, NLU BENCHMARK (M10) & FMCG (M17) ────────
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {([
          ['experiments', `🧪 Thử nghiệm A/B M10 (${experiments.length})`],
          ['nlu', `🧠 Bộ câu test NLU tiếng Việt (${nluCases.length})`],
          ['fmcg', `🏭 Tài trợ Nguyên liệu FMCG M17 (${fmcgList.length})`],
        ] as const).map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${
              subTab === id
                ? 'bg-[var(--tov-espresso)] text-white'
                : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {subTab === 'experiments' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiPost('/admin/experiments', {
                  name: expName.trim(),
                  metric: expMetric,
                  variant_a: expA.trim(),
                  variant_b: expB.trim(),
                  status: 'running',
                });
                toast('Đã tạo thử nghiệm A/B mới!', 'herb');
                setExpName('');
                await load();
                onMutated?.();
              } catch (err) {
                toast((err as Error).message, 'danger');
              } finally {
                setBusy(false);
              }
            }}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3"
          >
            <h2 className="font-editorial font-semibold text-[21px]">+ Tạo Thử nghiệm A/B (M10 Experiment)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input required value={expName} onChange={(e) => setExpName(e.target.value)} placeholder="Tên thử nghiệm (vd: Nút Đặt bàn màu xanh vs cam)" className="sm:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              <select value={expMetric} onChange={(e) => setExpMetric(e.target.value)} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                <option value="conversion_rate">Tỷ lệ chuyển đổi</option>
                <option value="dish_view_rate">Tỷ lệ xem món</option>
                <option value="push_open_rate">Tỷ lệ mở thông báo</option>
                <option value="retention_7d">Quay lại 7 ngày</option>
              </select>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
                + Khởi chạy A/B
              </button>
              <input value={expA} onChange={(e) => setExpA(e.target.value)} placeholder="Nhánh A (Đối chứng)" className="sm:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
              <input value={expB} onChange={(e) => setExpB(e.target.value)} placeholder="Nhánh B (Thử nghiệm)" className="sm:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
            </div>
          </form>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] divide-y divide-[var(--tov-border-hairline)] text-[13px]">
            {experiments.map((ex) => (
              <div key={ex.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[var(--tov-brand-primary)]">{ex.id}</span>
                    <span>{ex.name}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${ex.status === 'running' ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)]'}`}>
                      {ex.status}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                    A: {ex.variants?.A || 'A'} · B: {ex.variants?.B || 'B'} · Chỉ số: {ex.metric_label || ex.metric}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await apiPatch(`/admin/experiments/${encodeURIComponent(ex.id)}`, { status: ex.status === 'running' ? 'paused' : 'running' });
                        toast('Đã cập nhật trạng thái thử nghiệm A/B', 'herb');
                        await load();
                      } catch (err) {
                        toast((err as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
                  >
                    {ex.status === 'running' ? 'Tạm dừng' : 'Chạy lại'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await apiDelete(`/admin/experiments/${encodeURIComponent(ex.id)}`, { reason: `Xóa A/B ${ex.id}` });
                        toast('Đã xóa thử nghiệm A/B', 'espresso');
                        await load();
                      } catch (err) {
                        toast((err as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'nlu' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiPost('/admin/nlu-cases', {
                  text: nluText.trim(),
                  party_size: Number(nluParty) || undefined,
                  total_budget_vnd: Number(nluBudget) || undefined,
                  meal_slot: nluSlot,
                });
                toast('Đã thêm câu kiểm thử NLU tiếng Việt!', 'herb');
                setNluText('');
                await load();
              } catch (err) {
                toast((err as Error).message, 'danger');
              } finally {
                setBusy(false);
              }
            }}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3"
          >
            <h2 className="font-editorial font-semibold text-[21px]">+ Thêm Câu Kiểm thử NLU Tiếng Việt (M10 Benchmark)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
              <input required value={nluText} onChange={(e) => setNluText(e.target.value)} placeholder="Câu chat mẫu (vd: Trưa nay 4 người ăn bún bò 200k)" className="sm:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              <input type="number" min={1} max={30} value={nluParty} onChange={(e) => setNluParty(e.target.value)} placeholder="Số người" className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              <input type="number" min={0} value={nluBudget} onChange={(e) => setNluBudget(e.target.value)} placeholder="Ngân sách (đ)" className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              <select value={nluSlot} onChange={(e) => setNluSlot(e.target.value)} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                <option value="breakfast">Bữa sáng</option>
                <option value="lunch">Bữa trưa</option>
                <option value="snack">Ăn xế</option>
                <option value="dinner">Bữa tối</option>
              </select>
            </div>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
              Lưu câu test NLU
            </button>
          </form>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] divide-y divide-[var(--tov-border-hairline)] text-[13px]">
            {nluCases.slice(0, 40).map((nc) => (
              <div key={nc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium">"{nc.text}"</div>
                  <div className="text-[11.5px] text-[var(--tov-text-muted)] font-mono">
                    Kỳ vọng: {JSON.stringify(nc.expected || {})}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await apiDelete(`/admin/nlu-cases/${encodeURIComponent(nc.id)}`, { reason: `Xóa câu NLU ${nc.id}` });
                      toast('Đã xóa câu test NLU', 'espresso');
                      await load();
                    } catch (err) {
                      toast((err as Error).message, 'danger');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                >
                  Xóa
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'fmcg' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiPost('/admin/fmcg-campaigns', {
                  brand: fBrand.trim(),
                  title: fTitle.trim(),
                  ingredient: fIng.trim(),
                  dish_ids: fDishIds,
                });
                toast('Đã tạo chiến dịch tài trợ nguyên liệu FMCG!', 'herb');
                setFBrand('');
                setFTitle('');
                setFIng('');
                setFDishIds([]);
                await load();
              } catch (err) {
                toast((err as Error).message, 'danger');
              } finally {
                setBusy(false);
              }
            }}
            className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3"
          >
            <h2 className="font-editorial font-semibold text-[21px]">+ Tạo Chiến dịch Nhãn hàng Nguyên liệu FMCG (M17)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input required value={fBrand} onChange={(e) => setFBrand(e.target.value)} placeholder="Tên nhãn hàng (vd: Nước Mắm Phú Quốc)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              <input required value={fTitle} onChange={(e) => setFTitle(e.target.value)} placeholder="Tiêu đề chiến dịch tài trợ *" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              <input value={fIng} onChange={(e) => setFIng(e.target.value)} placeholder="Nguyên liệu gắn (vd: Nước mắm)" className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
            </div>
            {dishes.length > 0 && (
              <div className="flex flex-wrap gap-1.5 max-h-[80px] overflow-y-auto">
                {dishes.slice(0, 20).map((d) => {
                  const sel = fDishIds.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setFDishIds((prev) => (sel ? prev.filter((x) => x !== d.id) : [...prev, d.id]))}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] border cursor-pointer ${sel ? 'bg-[var(--tov-herb)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)]'}`}
                    >
                      {sel ? '✓ ' : '+ '}{d.name}
                    </button>
                  );
                })}
              </div>
            )}
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
              + Tạo chiến dịch FMCG
            </button>
          </form>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] divide-y divide-[var(--tov-border-hairline)] text-[13px]">
            {fmcgList.map((fc) => (
              <div key={fc.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[var(--tov-brand-primary)]">{fc.id}</span>
                    <span>{fc.brand}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${fc.status === 'active' ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)]'}`}>
                      {fc.status === 'active' ? 'Đang chạy' : 'Tạm dừng'}
                    </span>
                  </div>
                  <div className="text-[12px] text-[var(--tov-text-muted)]">
                    {fc.title} · Nguyên liệu: {fc.ingredient} · {(fc.dish_ids || []).length} món gắn
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await apiPatch(`/admin/fmcg-campaigns/${encodeURIComponent(fc.id)}`, { status: fc.status === 'active' ? 'paused' : 'active' });
                        toast('Đã cập nhật trạng thái chiến dịch FMCG', 'herb');
                        await load();
                      } catch (err) {
                        toast((err as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
                  >
                    {fc.status === 'active' ? 'Tạm dừng' : 'Chạy lại'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await apiDelete(`/admin/fmcg-campaigns/${encodeURIComponent(fc.id)}`, { reason: `Xóa FMCG ${fc.id}` });
                        toast('Đã xóa chiến dịch FMCG', 'espresso');
                        await load();
                      } catch (err) {
                        toast((err as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
