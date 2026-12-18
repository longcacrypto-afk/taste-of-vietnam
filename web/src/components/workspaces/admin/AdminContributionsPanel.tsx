import React, { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost } from '../../../lib/api';
import { useAppUi } from '../../../lib/i18n';

type SubTab = 'places' | 'dishes' | 'cooksnaps' | 'feedbacks';

export function AdminContributionsPanel({ onMutated }: { onMutated?: () => void }) {
  const { toast } = useAppUi();
  const [sub, setSub] = useState<SubTab>('places');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [data, setData] = useState<{
    counts: { place_pending: number; dish_pending: number; cooksnaps_total: number; cooksnaps_featured: number; feedbacks_open: number; total_pending: number };
    place_suggestions: any[];
    dish_edits: any[];
    cooksnaps: any[];
    feedbacks: any[];
  } | null>(null);

  const [decisionNote, setDecisionNote] = useState<Record<string, string>>({});
  const [bonusPts, setBonusPts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<any>(`/admin/contributions?status=${encodeURIComponent(statusFilter)}`);
      setData(res);
    } catch (e) {
      toast((e as Error).message || 'Không tải được Trung tâm Đóng góp', 'danger');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => { load(); }, [load]);

  const decideProposal = async (id: string, decision: 'approve' | 'reject') => {
    const reason = (decisionNote[id] || '').trim() || (decision === 'approve' ? 'Đã kiểm tra thông tin hợp lệ và duyệt đăng' : 'Thông tin chưa đủ cơ sở xác minh');
    setBusyId(id);
    try {
      const res = await apiPost<any>(`/admin/contributions/${encodeURIComponent(id)}/decide`, {
        decision,
        reason,
        bonus_points: decision === 'approve' ? Number(bonusPts[id] || 0) : 0,
      });
      toast(
        decision === 'approve'
          ? `Đã duyệt & gửi thông báo cho người đóng góp${res?.bonus_awarded ? ` (+${res.bonus_awarded}đ thưởng thêm)` : ''}`
          : 'Đã từ chối đóng góp và gửi phản hồi cho thành viên',
        decision === 'approve' ? 'herb' : 'default'
      );
      await load();
      onMutated?.();
    } catch (e) {
      toast((e as Error).message || 'Xử lý đóng góp thất bại', 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const moderateCooksnap = async (id: string, action: 'feature' | 'unfeature' | 'hide' | 'restore') => {
    const defaultReason: Record<string, string> = {
      feature: 'Ảnh nấu thử sắc nét, hữu ích cho cộng đồng',
      unfeature: 'Bỏ ghim nổi bật theo rà soát biên tập',
      hide: 'Ảnh không phù hợp hoặc nghi spam',
      restore: 'Khôi phục hiển thị ảnh Cooksnap hợp lệ',
    };
    const reason = (decisionNote[id] || '').trim() || defaultReason[action];
    setBusyId(id);
    try {
      await apiPost(`/admin/cooksnaps/${encodeURIComponent(id)}/moderate`, { action, reason });
      toast(action === 'feature' ? 'Đã chọn Cooksnap nổi bật & thưởng điểm!' : 'Đã cập nhật trạng thái Cooksnap', 'herb');
      await load();
      onMutated?.();
    } catch (e) {
      toast((e as Error).message || 'Không cập nhật được Cooksnap', 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const updateFeedback = async (id: string, status: 'reviewed' | 'implemented' | 'closed') => {
    const reason = (decisionNote[id] || '').trim() || (status === 'implemented' ? 'Đã tiếp thu và cập nhật vào ứng dụng' : 'Đã ghi nhận góp ý');
    setBusyId(id);
    try {
      await apiPost(`/admin/feedbacks/${encodeURIComponent(id)}/status`, {
        status,
        reason,
        reward_points: Number(bonusPts[id] || 0),
      });
      toast('Đã cập nhật trạng thái góp ý & phản hồi người dùng', 'herb');
      await load();
      onMutated?.();
    } catch (e) {
      toast((e as Error).message || 'Cập nhật góp ý thất bại', 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const counts = data?.counts || { place_pending: 0, dish_pending: 0, cooksnaps_total: 0, cooksnaps_featured: 0, feedbacks_open: 0, total_pending: 0 };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[22px] font-bold text-[var(--tov-text-primary)]">Trung tâm Đóng góp Cộng đồng</h2>
          <p className="text-[13px] text-[var(--tov-text-muted)]">
            Hàng đợi duyệt hợp nhất: Đề xuất quán mới, Góp ý sửa món/báo ảnh sai, Ảnh nấu thử Cooksnap & Góp ý ứng dụng — tự động thưởng điểm & báo tin M8.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px]"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="pending_review">Chờ duyệt</option>
            <option value="approved">Đã duyệt</option>
            <option value="rejected">Đã từ chối</option>
            <option value="open">Góp ý đang mở</option>
            <option value="featured">Cooksnap nổi bật</option>
          </select>
          <button
            type="button"
            onClick={load}
            className="h-9 px-3.5 rounded-[10px] bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer"
          >
            Làm mới
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { k: 'places' as SubTab, label: 'Đề xuất quán chờ duyệt', value: counts.place_pending, sub: `${data?.place_suggestions?.length || 0} bản ghi`, tone: 'text-[var(--tov-brand-primary)]' },
          { k: 'dishes' as SubTab, label: 'Góp ý sửa món chờ duyệt', value: counts.dish_pending, sub: `${data?.dish_edits?.length || 0} bản ghi`, tone: 'text-amber-600' },
          { k: 'cooksnaps' as SubTab, label: 'Ảnh Cooksnap nổi bật', value: `${counts.cooksnaps_featured}/${counts.cooksnaps_total}`, sub: 'Thành phẩm nấu thật', tone: 'text-emerald-600' },
          { k: 'feedbacks' as SubTab, label: 'Góp ý ứng dụng đang mở', value: counts.feedbacks_open, sub: `${data?.feedbacks?.length || 0} phản hồi`, tone: 'text-sky-600' },
        ].map((c) => (
          <button
            key={c.k}
            type="button"
            onClick={() => setSub(c.k)}
            className={`p-4 rounded-[16px] text-left border transition-all cursor-pointer ${
              sub === c.k
                ? 'bg-[var(--tov-bg-surface)] border-[var(--tov-brand-primary)] shadow-sm'
                : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-text-muted)]'
            }`}
          >
            <div className="text-[12px] font-semibold text-[var(--tov-text-muted)]">{c.label}</div>
            <div className={`text-[24px] font-bold mt-1 ${c.tone}`}>{c.value}</div>
            <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-0.5">{c.sub}</div>
          </button>
        ))}
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--tov-border-hairline)] pb-3">
        {[
          ['places', `🏪 Đề xuất quán (${data?.place_suggestions?.length || 0})`],
          ['dishes', `🍜 Sửa món & Ảnh sai (${data?.dish_edits?.length || 0})`],
          ['cooksnaps', `📸 Ảnh Cooksnap (${data?.cooksnaps?.length || 0})`],
          ['feedbacks', `💬 Góp ý ứng dụng (${data?.feedbacks?.length || 0})`],
        ].map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSub(k as SubTab)}
            className={`px-3.5 py-2 rounded-full text-[13px] font-semibold cursor-pointer transition-colors ${
              sub === k
                ? 'bg-[var(--tov-ink)] text-[var(--tov-bg-canvas)]'
                : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-8 text-center text-[14px] text-[var(--tov-text-muted)]">Đang tải dữ liệu đóng góp...</div>
      ) : (
        <div className="space-y-3">
          {sub === 'places' && (
            (data?.place_suggestions || []).length === 0 ? (
              <div className="p-8 rounded-[16px] border border-dashed border-[var(--tov-border-hairline)] text-center text-[14px] text-[var(--tov-text-muted)]">
                Chưa có đề xuất quán nào khớp bộ lọc hiện tại.
              </div>
            ) : (
              data!.place_suggestions.map((p) => (
                <div key={p.id} className="p-4 sm:p-5 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[16px] text-[var(--tov-text-primary)]">{p.name}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          p.status === 'approved' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' :
                          p.status === 'rejected' ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300' :
                          'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}>
                          {p.status === 'approved' ? 'Đã duyệt' : p.status === 'rejected' ? 'Từ chối' : 'Chờ duyệt'}
                        </span>
                        {p.missing_coordinates && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-700">Thiếu GPS</span>
                        )}
                        {p.duplicate_warning && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-700">
                            Nghi trùng: {p.duplicate_warning.name} ({Math.round(p.duplicate_warning.similarity * 100)}%)
                          </span>
                        )}
                      </div>
                      <div className="text-[13px] text-[var(--tov-text-secondary)] mt-1">📍 {p.address}</div>
                      {p.prompt && <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-1">{p.prompt}</div>}
                    </div>
                    <div className="text-right text-[12px] text-[var(--tov-text-muted)]">
                      <div>Người gửi: <strong className="text-[var(--tov-text-primary)]">{p.submitted_by_name}</strong></div>
                      <div>{p.matched_menu_count} món khớp · {p.created_at ? new Date(p.created_at).toLocaleDateString('vi-VN') : ''}</div>
                    </div>
                  </div>
                  {p.status === 'pending_review' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--tov-border-hairline)]">
                      <input
                        value={decisionNote[p.id] || ''}
                        onChange={(e) => setDecisionNote((s) => ({ ...s, [p.id]: e.target.value }))}
                        placeholder="Ghi chú duyệt / lý do từ chối (gửi vào hộp thư thành viên)..."
                        className="flex-1 min-w-[200px] h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                      />
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={bonusPts[p.id] || ''}
                        onChange={(e) => setBonusPts((s) => ({ ...s, [p.id]: e.target.value }))}
                        placeholder="+Thưởng thêm"
                        className="w-28 h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                      />
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => decideProposal(p.id, 'approve')}
                        className="h-9 px-4 rounded-[10px] bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        ✓ Duyệt & Thưởng
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => decideProposal(p.id, 'reject')}
                        className="h-9 px-3.5 rounded-[10px] bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        ✕ Từ chối
                      </button>
                    </div>
                  )}
                </div>
              ))
            )
          )}

          {sub === 'dishes' && (
            (data?.dish_edits || []).length === 0 ? (
              <div className="p-8 rounded-[16px] border border-dashed border-[var(--tov-border-hairline)] text-center text-[14px] text-[var(--tov-text-muted)]">
                Chưa có góp ý sửa món / báo ảnh sai nào khớp bộ lọc.
              </div>
            ) : (
              data!.dish_edits.map((d) => (
                <div key={d.id} className="p-4 sm:p-5 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[15.5px]">{d.dish_name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--tov-bg-elevated)]">{d.feedback_type}</span>
                        {d.wrong_image_report && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-700">🖼 Báo ảnh chưa đúng</span>
                        )}
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          d.status === 'approved' ? 'bg-emerald-500/15 text-emerald-700' :
                          d.status === 'rejected' ? 'bg-rose-500/15 text-rose-700' :
                          'bg-amber-500/15 text-amber-700'
                        }`}>
                          {d.status === 'approved' ? 'Đã áp dụng' : d.status === 'rejected' ? 'Từ chối' : 'Chờ duyệt'}
                        </span>
                      </div>
                      <p className="text-[13px] text-[var(--tov-text-secondary)] mt-1">{d.prompt}</p>
                      {d.allergen_warnings?.length > 0 && (
                        <div className="text-[12px] text-amber-700 mt-1">⚠️ Đề xuất bổ sung dị ứng (chỉ thêm): {d.allergen_warnings.join(', ')}</div>
                      )}
                    </div>
                    <div className="text-right text-[12px] text-[var(--tov-text-muted)]">
                      <div>Người góp ý: <strong className="text-[var(--tov-text-primary)]">{d.submitted_by_name}</strong></div>
                      <div>{d.created_at ? new Date(d.created_at).toLocaleDateString('vi-VN') : ''}</div>
                    </div>
                  </div>
                  {d.status === 'pending_review' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--tov-border-hairline)]">
                      <input
                        value={decisionNote[d.id] || ''}
                        onChange={(e) => setDecisionNote((s) => ({ ...s, [d.id]: e.target.value }))}
                        placeholder="Ghi chú duyệt hoặc lý do từ chối..."
                        className="flex-1 min-w-[200px] h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                      />
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => decideProposal(d.id, 'approve')}
                        className="h-9 px-4 rounded-[10px] bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        ✓ Duyệt & Cập nhật món
                      </button>
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => decideProposal(d.id, 'reject')}
                        className="h-9 px-3.5 rounded-[10px] bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        ✕ Từ chối
                      </button>
                    </div>
                  )}
                </div>
              ))
            )
          )}

          {sub === 'cooksnaps' && (
            (data?.cooksnaps || []).length === 0 ? (
              <div className="p-8 rounded-[16px] border border-dashed border-[var(--tov-border-hairline)] text-center text-[14px] text-[var(--tov-text-muted)]">
                Chưa có ảnh thành phẩm Cooksnap nào.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {data!.cooksnaps.map((c) => (
                  <div key={c.id} className="rounded-[18px] overflow-hidden bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-col">
                    <div className="relative aspect-[16/10] bg-[var(--tov-bg-elevated)]">
                      <img src={c.photo_url} alt={c.dish_name} className="w-full h-full object-cover" />
                      <div className="absolute top-2 left-2 flex gap-1.5">
                        {c.featured && <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500 text-white shadow">🌟 Nổi bật</span>}
                        {c.admin_hidden && <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-600 text-white shadow">Đã ẩn</span>}
                      </div>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="font-semibold text-[15px]">{c.dish_name} · {c.rating}★</div>
                        <div className="text-[12px] text-[var(--tov-text-muted)]">Bởi {c.author_name} · {c.helpful_count} hữu ích</div>
                        {c.comment && <p className="text-[13px] text-[var(--tov-text-secondary)] mt-1.5 line-clamp-2">{c.comment}</p>}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--tov-border-hairline)]">
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => moderateCooksnap(c.id, c.featured ? 'unfeature' : 'feature')}
                          className="flex-1 h-8 px-2.5 rounded-[10px] bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-[12px] font-semibold cursor-pointer"
                        >
                          {c.featured ? 'Bỏ nổi bật' : '🌟 Chọn nổi bật'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => moderateCooksnap(c.id, c.admin_hidden ? 'restore' : 'hide')}
                          className="h-8 px-3 rounded-[10px] bg-[var(--tov-bg-elevated)] hover:bg-rose-500/20 text-[12px] font-semibold cursor-pointer"
                        >
                          {c.admin_hidden ? 'Khôi phục' : 'Ẩn ảnh'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {sub === 'feedbacks' && (
            (data?.feedbacks || []).length === 0 ? (
              <div className="p-8 rounded-[16px] border border-dashed border-[var(--tov-border-hairline)] text-center text-[14px] text-[var(--tov-text-muted)]">
                Chưa có góp ý ứng dụng nào từ người dùng.
              </div>
            ) : (
              data!.feedbacks.map((f) => (
                <div key={f.id} className="p-4 sm:p-5 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[15px]">{f.subject}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          f.status === 'implemented' ? 'bg-emerald-500/15 text-emerald-700' :
                          f.status === 'open' ? 'bg-amber-500/15 text-amber-700' :
                          'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'
                        }`}>
                          {f.status}
                        </span>
                      </div>
                      <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-1">{f.detail}</p>
                      {f.admin_note && <p className="text-[12px] text-emerald-700 mt-1">Phản hồi Admin: {f.admin_note}</p>}
                    </div>
                    <div className="text-right text-[12px] text-[var(--tov-text-muted)]">
                      <div>{f.created_by_name}</div>
                      <div>{f.created_at ? new Date(f.created_at).toLocaleDateString('vi-VN') : ''}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--tov-border-hairline)]">
                    <input
                      value={decisionNote[f.id] || ''}
                      onChange={(e) => setDecisionNote((s) => ({ ...s, [f.id]: e.target.value }))}
                      placeholder="Ghi chú phản hồi gửi lại người góp ý..."
                      className="flex-1 min-w-[200px] h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={bonusPts[f.id] || ''}
                      onChange={(e) => setBonusPts((s) => ({ ...s, [f.id]: e.target.value }))}
                      placeholder="+Điểm cảm ơn"
                      className="w-32 h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
                    />
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={() => updateFeedback(f.id, 'implemented')}
                      className="h-9 px-3.5 rounded-[10px] bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-semibold cursor-pointer"
                    >
                      ✓ Đã cập nhật
                    </button>
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={() => updateFeedback(f.id, 'reviewed')}
                      className="h-9 px-3 rounded-[10px] bg-[var(--tov-bg-elevated)] text-[12.5px] font-semibold cursor-pointer"
                    >
                      Đã tiếp thu
                    </button>
                  </div>
                </div>
              ))
            )
          )}
        </div>
      )}
    </div>
  );
}
