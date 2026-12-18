import React, { useCallback, useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../../../lib/api';
import { useAppUi } from '../../../lib/i18n';

type GamifTab = 'rules' | 'quests' | 'rewards' | 'leaderboard';

const POINT_LABELS: Record<string, string> = {
  eaten: 'Ghi nhận 1 bữa đã ăn',
  review_gps: 'Đánh giá quán xác thực GPS',
  dish_rating: 'Đánh giá món (sao/nhận xét)',
  cooksnap: 'Đăng ảnh nấu thử (Cooksnap)',
  cooksnap_featured: 'Thưởng thêm Cooksnap Nổi bật',
  recipe: 'Chia sẻ công thức cộng đồng',
  approved_suggestion: 'Đề xuất quán / sửa món được duyệt',
  resolved_report: 'Báo lỗi quán được xác nhận',
  helpful_received: 'Nhận 1 lượt "Hữu ích"',
  minigame_commit: 'Chốt ăn món từ Mini-game',
  poll_vote: 'Tham gia bình chọn nhóm',
  referral_bonus: 'Thưởng giới thiệu bạn bè 2 chiều (mỗi bên)',
};

const QUEST_METRICS = [
  ['eaten_today', 'Số bữa ăn hôm nay'],
  ['eaten_week', 'Số bữa ăn trong tuần'],
  ['minigame_commits_today', 'Lượt chốt món Mini-game hôm nay'],
  ['minigame_commits_week', 'Lượt chốt món Mini-game trong tuần'],
  ['cooksnaps_week', 'Ảnh Cooksnap trong tuần'],
  ['reviews_week', 'Đánh giá GPS trong tuần'],
  ['regions_week', 'Số miền ẩm thực khám phá trong tuần'],
  ['streak_days', 'Chuỗi ngày Streak liên tiếp'],
];

export function AdminGamificationPanel({ onMutated }: { onMutated?: () => void }) {
  const { toast } = useAppUi();
  const [tab, setTab] = useState<GamifTab>('rules');
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [cfg, setCfg] = useState<any>(null);
  const [quests, setQuests] = useState<any[]>([]);
  const [leaderboard, setLeaderboard] = useState<any>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [redemptions, setRedemptions] = useState<any[]>([]);
  const [vouchers, setVouchers] = useState<Array<{ id: string; code: string; title: string }>>([]);
  const [summary, setSummary] = useState<any>(null);
  const [reason, setReason] = useState('');

  // New Quest form
  const [qTitle, setQTitle] = useState('');
  const [qDesc, setQDesc] = useState('');
  const [qPeriod, setQPeriod] = useState<'daily' | 'weekly' | 'event'>('daily');
  const [qMetric, setQMetric] = useState('eaten_today');
  const [qGoal, setQGoal] = useState('1');
  const [qReward, setQReward] = useState('15');
  const [qIcon, setQIcon] = useState('🎯');

  // New Reward form
  const [rwType, setRwType] = useState<'voucher' | 'title'>('title');
  const [rwName, setRwName] = useState('');
  const [rwCost, setRwCost] = useState('50');
  const [rwVoucherId, setRwVoucherId] = useState('');
  const [rwTitleText, setRwTitleText] = useState('');
  const [rwIcon, setRwIcon] = useState('🏅');

  // Manual Point Adjust / Badge Grant
  const [adjUserId, setAdjUserId] = useState('');
  const [adjDelta, setAdjDelta] = useState('30');
  const [adjBadgeId, setAdjBadgeId] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<any>(`/admin/gamification/overview?period=${encodeURIComponent(period)}`);
      setCfg(res.config);
      setQuests(res.quests || []);
      setLeaderboard(res.leaderboard);
      setLedger(res.recent_ledger || []);
      setRedemptions(res.recent_redemptions || []);
      setVouchers(res.available_vouchers || []);
      setSummary(res.summary);
    } catch (e) {
      toast((e as Error).message || 'Không tải được cấu hình Gamification', 'danger');
    } finally {
      setLoading(false);
    }
  }, [period, toast]);

  useEffect(() => { load(); }, [load]);

  const saveConfig = async (overrideCfg?: any, customReason?: string) => {
    const payload = overrideCfg || cfg;
    if (!payload) return;
    setSaving(true);
    try {
      const res = await apiPut<any>('/admin/gamification/config', {
        ...payload,
        reason: (customReason || reason).trim() || 'Cập nhật cấu hình Gamification từ Admin Panel',
      });
      setCfg(res.config);
      setReason('');
      toast('Đã lưu cấu hình Gamification & ghi Nhật ký Kiểm toán!', 'herb');
      onMutated?.();
    } catch (e) {
      toast((e as Error).message || 'Lưu cấu hình thất bại', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const createQuest = async () => {
    if (qTitle.trim().length < 3) { toast('Nhập tên nhiệm vụ (tối thiểu 3 ký tự)', 'danger'); return; }
    setSaving(true);
    try {
      await apiPost('/admin/gamification/quests', {
        title: qTitle.trim(),
        description: qDesc.trim(),
        period: qPeriod,
        metric: qMetric,
        goal: Number(qGoal) || 1,
        reward_points: Number(qReward) || 15,
        icon: qIcon.trim() || '🎯',
        reason: `Tạo nhiệm vụ mới: ${qTitle.trim()}`,
      });
      setQTitle('');
      setQDesc('');
      toast('Đã tạo nhiệm vụ mới!', 'herb');
      await load();
      onMutated?.();
    } catch (e) {
      toast((e as Error).message || 'Tạo nhiệm vụ thất bại', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const toggleQuest = async (q: any) => {
    try {
      await apiPatch(`/admin/gamification/quests/${encodeURIComponent(q.id)}`, {
        active: q.active === false,
        reason: q.active === false ? `Bật lại nhiệm vụ ${q.title}` : `Tạm tắt nhiệm vụ ${q.title}`,
      });
      toast('Đã cập nhật trạng thái nhiệm vụ', 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Cập nhật thất bại', 'danger');
    }
  };

  const removeQuest = async (q: any) => {
    try {
      await apiDelete(`/admin/gamification/quests/${encodeURIComponent(q.id)}`, { reason: `Xóa nhiệm vụ ${q.title}` });
      toast('Đã xóa nhiệm vụ', 'default');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Xóa nhiệm vụ thất bại', 'danger');
    }
  };

  const addReward = async () => {
    if (!cfg) return;
    if (rwName.trim().length < 3) { toast('Nhập tên phần thưởng', 'danger'); return; }
    if (rwType === 'voucher' && !rwVoucherId) { toast('Chọn 1 Voucher thật từ kho M13', 'danger'); return; }
    const nextItem = {
      id: `RWD-${Date.now().toString(36).toUpperCase()}`,
      type: rwType,
      name: rwName.trim(),
      description: rwType === 'voucher' ? 'Đổi điểm nhận ngay mã Voucher thật vào Ví M13.' : 'Mở khóa và gắn danh hiệu nổi bật trên hồ sơ.',
      cost_points: Math.max(1, Number(rwCost) || 50),
      title_text: rwType === 'title' ? (rwTitleText.trim() || rwName.trim()) : null,
      icon: rwIcon.trim() || (rwType === 'voucher' ? '🎟️' : '🏅'),
      voucher_id: rwType === 'voucher' ? rwVoucherId : null,
      limit_per_user: 1,
      active: true,
    };
    const nextCfg = { ...cfg, reward_catalog: [...(cfg.reward_catalog || []), nextItem] };
    await saveConfig(nextCfg, `Thêm phần thưởng đổi điểm: ${nextItem.name}`);
    setRwName('');
    setRwTitleText('');
  };

  const adjustUserPoints = async () => {
    if (!adjUserId.trim()) { toast('Nhập User ID hoặc chọn từ Bảng xếp hạng', 'danger'); return; }
    if (adjReason.trim().length < 3) { toast('Cần ghi rõ lý do điều chỉnh điểm', 'danger'); return; }
    setSaving(true);
    try {
      await apiPost(`/admin/gamification/users/${encodeURIComponent(adjUserId.trim())}/adjust-points`, {
        delta: Number(adjDelta) || 0,
        grant_badge_id: adjBadgeId || null,
        reason: adjReason.trim(),
      });
      toast('Đã cập nhật điểm / huy hiệu & gửi thông báo cho thành viên!', 'herb');
      setAdjReason('');
      await load();
      onMutated?.();
    } catch (e) {
      toast((e as Error).message || 'Điều chỉnh điểm thất bại', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const toggleLeaderboardVisibility = async (userId: string, hide: boolean) => {
    try {
      await apiPost(`/admin/gamification/leaderboard/${encodeURIComponent(userId)}/visibility`, {
        hidden: hide,
        reason: hide ? 'Ẩn tài khoản khỏi Bảng xếp hạng (chống spam/test)' : 'Khôi phục hiển thị trên Bảng xếp hạng',
      });
      toast(hide ? 'Đã ẩn tài khoản khỏi Bảng xếp hạng công khai' : 'Đã hiện lại tài khoản trên Bảng xếp hạng', 'herb');
      await load();
    } catch (e) {
      toast((e as Error).message || 'Cập nhật BXH thất bại', 'danger');
    }
  };

  if (loading || !cfg) {
    return <div className="p-8 text-center text-[14px] text-[var(--tov-text-muted)]">Đang tải Gamification Engine...</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[22px] font-bold text-[var(--tov-text-primary)]">Gamification, Nhiệm vụ & Đổi thưởng</h2>
          <p className="text-[13px] text-[var(--tov-text-muted)]">
            Tùy chỉnh điểm thưởng, hạn mức chống farm, Nhiệm vụ Ngày/Tuần, Kho đổi điểm (Voucher M13 + Danh hiệu), Bảng xếp hạng & Sổ cái điểm có Audit.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="h-9 px-3.5 rounded-[10px] bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer"
        >
          Làm mới
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          { label: 'Nhiệm vụ đang mở', value: summary?.active_quests ?? 0 },
          { label: 'Phần thưởng đổi điểm', value: summary?.active_rewards ?? 0 },
          { label: 'Lượt đổi thưởng thật', value: summary?.total_redemptions ?? 0 },
          { label: 'Thành viên trên BXH', value: summary?.ranked_users ?? 0 },
          { label: 'Giới thiệu 2 chiều', value: summary?.total_referrals ?? 0 },
          { label: 'Thẻ Hợp gu (Match)', value: summary?.taste_matches ?? 0 },
        ].map((k) => (
          <div key={k.label} className="p-4 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[12px] font-semibold text-[var(--tov-text-muted)]">{k.label}</div>
            <div className="text-[22px] font-bold mt-1">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--tov-border-hairline)] pb-3">
        {[
          ['rules', '⚙️ Điểm, Hạn mức & Hạng'],
          ['quests', `🎯 Nhiệm vụ (${quests.length})`],
          ['rewards', `🎁 Kho Đổi điểm (${cfg.reward_catalog?.length || 0})`],
          ['leaderboard', '🏆 Bảng xếp hạng & Sổ cái'],
        ].map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k as GamifTab)}
            className={`px-3.5 py-2 rounded-full text-[13px] font-semibold cursor-pointer transition-colors ${
              tab === k
                ? 'bg-[var(--tov-ink)] text-[var(--tov-bg-canvas)]'
                : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* TAB 1: Points Rules, Daily Caps & Ranks */}
      {tab === 'rules' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <h3 className="font-semibold text-[16px]">Hệ số điểm từng hành động</h3>
              <div className="space-y-2">
                {Object.entries(POINT_LABELS).map(([k, lbl]) => (
                  <div key={k} className="flex items-center justify-between gap-3">
                    <span className="text-[13px] text-[var(--tov-text-secondary)]">{lbl}</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={cfg.points?.[k] ?? 0}
                        onChange={(e) => setCfg((c: any) => ({ ...c, points: { ...c.points, [k]: Number(e.target.value) } }))}
                        className="w-20 h-8 px-2 rounded-[8px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-right text-[13px] font-bold"
                      />
                      <span className="text-[12px] text-[var(--tov-text-muted)] w-8">điểm</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <h3 className="font-semibold text-[16px]">Hạn mức chống spam / farm điểm</h3>
                {[
                  ['eaten_per_day', 'Số bữa "Đã ăn" tính điểm tối đa / ngày'],
                  ['minigame_reward_per_day', 'Lượt thưởng Mini-game tối đa / ngày'],
                  ['contribution_submit_per_day', 'Đóng góp quán/sửa món tối đa / ngày'],
                ].map(([k, lbl]) => (
                  <div key={k} className="flex items-center justify-between gap-3">
                    <span className="text-[13px] text-[var(--tov-text-secondary)]">{lbl}</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={cfg.daily_caps?.[k] ?? 3}
                      onChange={(e) => setCfg((c: any) => ({ ...c, daily_caps: { ...c.daily_caps, [k]: Number(e.target.value) } }))}
                      className="w-20 h-8 px-2 rounded-[8px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-right text-[13px] font-bold"
                    />
                  </div>
                ))}
              </div>

              <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <h3 className="font-semibold text-[16px]">Cấu hình Hạng thành viên (theo Tổng điểm tích lũy)</h3>
                <div className="space-y-2">
                  {(cfg.ranks || []).map((r: any, idx: number) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        value={r.icon}
                        onChange={(e) => setCfg((c: any) => ({ ...c, ranks: c.ranks.map((x: any, i: number) => i === idx ? { ...x, icon: e.target.value } : x) }))}
                        className="col-span-2 h-8 text-center rounded-[8px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)]"
                      />
                      <input
                        value={r.title}
                        onChange={(e) => setCfg((c: any) => ({ ...c, ranks: c.ranks.map((x: any, i: number) => i === idx ? { ...x, title: e.target.value } : x) }))}
                        className="col-span-6 h-8 px-2.5 rounded-[8px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px] font-semibold"
                      />
                      <input
                        type="number"
                        min={0}
                        value={r.min}
                        onChange={(e) => setCfg((c: any) => ({ ...c, ranks: c.ranks.map((x: any, i: number) => i === idx ? { ...x, min: Number(e.target.value) } : x) }))}
                        className="col-span-4 h-8 px-2.5 rounded-[8px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-right text-[13px] font-bold"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center gap-3">
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Lý do điều chỉnh quy tắc điểm & hạng (ghi Audit)..."
              className="flex-1 min-w-[220px] h-10 px-3.5 rounded-[12px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13.5px]"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => saveConfig()}
              className="h-10 px-5 rounded-[12px] bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : 'Lưu bảng điểm & hạng'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: Quests CRUD */}
      {tab === 'quests' && (
        <div className="space-y-4">
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-semibold text-[16px]">Tạo Nhiệm vụ mới (Ngày / Tuần / Sự kiện)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <input value={qIcon} onChange={(e) => setQIcon(e.target.value)} className="h-9 text-center rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)]" placeholder="🎯" />
              <input value={qTitle} onChange={(e) => setQTitle(e.target.value)} className="sm:col-span-2 h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" placeholder="Tên nhiệm vụ (vd: Ăn 2 món miền Trung)" />
              <select value={qPeriod} onChange={(e) => setQPeriod(e.target.value as any)} className="h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]">
                <option value="daily">Hàng ngày</option>
                <option value="weekly">Hàng tuần</option>
                <option value="event">Sự kiện</option>
              </select>
              <select value={qMetric} onChange={(e) => setQMetric(e.target.value)} className="sm:col-span-2 h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]">
                {QUEST_METRICS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <input value={qDesc} onChange={(e) => setQDesc(e.target.value)} className="sm:col-span-3 h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" placeholder="Mô tả hướng dẫn người dùng..." />
              <input type="number" min={1} max={100} value={qGoal} onChange={(e) => setQGoal(e.target.value)} className="h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" placeholder="Mục tiêu" />
              <input type="number" min={1} max={500} value={qReward} onChange={(e) => setQReward(e.target.value)} className="h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" placeholder="+Điểm" />
              <button type="button" disabled={saving} onClick={createQuest} className="h-9 px-4 rounded-[10px] bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
                + Tạo nhiệm vụ
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {quests.map((q) => (
              <div key={q.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="text-[22px]">{q.icon || '🎯'}</span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[15px]">{q.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--tov-bg-elevated)]">{q.period === 'daily' ? 'Hàng ngày' : q.period === 'weekly' ? 'Hàng tuần' : 'Sự kiện'}</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700">+{q.reward_points}đ</span>
                      {q.active === false && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-700">Đang tắt</span>}
                    </div>
                    <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">{q.description} · Điều kiện: {q.metric} ≥ {q.goal}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => toggleQuest(q)} className="h-8 px-3 rounded-[10px] bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer">
                    {q.active === false ? 'Bật lại' : 'Tạm tắt'}
                  </button>
                  <button type="button" onClick={() => removeQuest(q)} className="h-8 px-3 rounded-[10px] bg-rose-500/12 text-rose-600 text-[12px] font-semibold cursor-pointer">
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Rewards Shop (M13 Vouchers + Titles) */}
      {tab === 'rewards' && (
        <div className="space-y-4">
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-semibold text-[16px]">Thêm phần thưởng đổi điểm mới</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <select value={rwType} onChange={(e) => setRwType(e.target.value as any)} className="h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]">
                <option value="title">🏅 Danh hiệu Cộng đồng</option>
                <option value="voucher">🎟️ Voucher thật (Kho M13)</option>
              </select>
              <input value={rwIcon} onChange={(e) => setRwIcon(e.target.value)} className="h-9 text-center rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)]" placeholder="🏅" />
              <input value={rwName} onChange={(e) => setRwName(e.target.value)} className="sm:col-span-2 h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" placeholder="Tên phần thưởng hiển thị" />
              <input type="number" min={1} value={rwCost} onChange={(e) => setRwCost(e.target.value)} className="h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" placeholder="Giá điểm" />
              <button type="button" disabled={saving} onClick={addReward} className="h-9 px-4 rounded-[10px] bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
                + Thêm thưởng
              </button>
            </div>
            {rwType === 'voucher' ? (
              <select value={rwVoucherId} onChange={(e) => setRwVoucherId(e.target.value)} className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]">
                <option value="">-- Chọn Voucher M13 liên kết --</option>
                {vouchers.map((v) => <option key={v.id} value={v.id}>[{v.code}] {v.title}</option>)}
              </select>
            ) : (
              <input value={rwTitleText} onChange={(e) => setRwTitleText(e.target.value)} className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" placeholder="Chữ danh hiệu gắn cạnh tên (vd: Thổ Địa Biên Hòa ★)" />
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(cfg.reward_catalog || []).map((r: any) => (
              <div key={r.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="text-[22px]">{r.icon || '🎁'}</span>
                  <div>
                    <div className="font-semibold text-[14.5px]">{r.name}</div>
                    <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">{r.description}</div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700">{r.cost_points} điểm</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--tov-bg-elevated)]">
                        {r.type === 'voucher' ? `Voucher M13: ${r.voucher_id}` : `Danh hiệu: ${r.title_text}`}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextCfg = { ...cfg, reward_catalog: cfg.reward_catalog.filter((x: any) => x.id !== r.id) };
                    saveConfig(nextCfg, `Xóa phần thưởng ${r.name}`);
                  }}
                  className="h-8 px-2.5 rounded-[8px] bg-rose-500/12 text-rose-600 text-[12px] font-semibold cursor-pointer shrink-0"
                >
                  Xóa
                </button>
              </div>
            ))}
          </div>

          {redemptions.length > 0 && (
            <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
              <h3 className="font-semibold text-[15px]">Lịch sử đổi thưởng gần đây</h3>
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {redemptions.slice(0, 15).map((r) => (
                  <div key={r.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <span><strong>{r.user_name}</strong> đổi <strong>{r.reward_name}</strong></span>
                    <span className="text-[12px] text-[var(--tov-text-muted)]">-{r.cost_points}đ · {r.redeemed_at ? new Date(r.redeemed_at).toLocaleString('vi-VN') : ''}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Leaderboard, Manual Adjustment & Points Ledger */}
      {tab === 'leaderboard' && (
        <div className="space-y-5">
          {/* Manual Point Grant / Deduct / Badge Grant */}
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <h3 className="font-semibold text-[16px]">Cộng / Trừ điểm thủ công & Trao huy hiệu đặc biệt (có Audit + Thông báo M8)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input value={adjUserId} onChange={(e) => setAdjUserId(e.target.value)} placeholder="User ID (bấm Chọn ở BXH)" className="h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" />
              <input type="number" value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} placeholder="Số điểm (+ hoặc -)" className="h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px] font-bold" />
              <select value={adjBadgeId} onChange={(e) => setAdjBadgeId(e.target.value)} className="h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]">
                <option value="">-- Không trao huy hiệu --</option>
                {[...(cfg.eating_badges || []), ...(cfg.contrib_badges || []), ...(cfg.custom_badges || [])].map((b: any) => (
                  <option key={b.id} value={b.id}>{b.icon} {b.name}</option>
                ))}
              </select>
              <input value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="Lý do bắt buộc..." className="h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]" />
              <button type="button" disabled={saving} onClick={adjustUserPoints} className="h-9 px-4 rounded-[10px] bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer">
                Thực hiện
              </button>
            </div>
          </div>

          {/* Leaderboard Table */}
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-[16px]">Bảng xếp hạng thành viên ({leaderboard?.total || 0})</h3>
              <div className="flex gap-1.5">
                {(['week', 'month', 'all'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer ${
                      period === p ? 'bg-[var(--tov-ink)] text-[var(--tov-bg-canvas)]' : 'bg-[var(--tov-bg-elevated)]'
                    }`}
                  >
                    {p === 'week' ? '7 ngày' : p === 'month' ? '30 ngày' : 'Toàn thời gian'}
                  </button>
                ))}
              </div>
            </div>
            {(leaderboard?.items || []).length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)] py-4 text-center">Chưa có thành viên nào phát sinh điểm trong kỳ này.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left">
                  <thead className="text-[11.5px] uppercase text-[var(--tov-text-muted)] border-b border-[var(--tov-border-hairline)]">
                    <tr>
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Thành viên</th>
                      <th className="py-2 pr-3">Hạng</th>
                      <th className="py-2 pr-3">Điểm</th>
                      <th className="py-2 pr-3">Hoạt động</th>
                      <th className="py-2 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--tov-border-hairline)]">
                    {leaderboard.items.map((u: any) => (
                      <tr key={u.user_id} className={u.hidden_from_leaderboard ? 'opacity-55' : ''}>
                        <td className="py-2.5 pr-3 font-bold">{u.position}</td>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold">{u.display_name}</div>
                          {u.equipped_title && <span className="text-[11px] text-amber-600">{u.equipped_title.icon} {u.equipped_title.title}</span>}
                          {u.hidden_from_leaderboard && <span className="ml-1.5 text-[11px] text-rose-600 font-semibold">(Đang ẩn khỏi BXH)</span>}
                        </td>
                        <td className="py-2.5 pr-3">{u.rank?.icon} {u.rank?.title}</td>
                        <td className="py-2.5 pr-3 font-bold text-[var(--tov-brand-primary)]">{u.points}đ</td>
                        <td className="py-2.5 pr-3 text-[12px] text-[var(--tov-text-muted)]">
                          {u.approved_suggestions_count} duyệt · {u.cooksnaps_count} cooksnap · {u.minigame_commits_count} game
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap space-x-1.5">
                          <button type="button" onClick={() => setAdjUserId(u.user_id)} className="px-2.5 py-1 rounded-[8px] bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer">
                            Chọn +/- điểm
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleLeaderboardVisibility(u.user_id, !u.hidden_from_leaderboard)}
                            className="px-2.5 py-1 rounded-[8px] bg-rose-500/12 text-rose-600 text-[12px] font-semibold cursor-pointer"
                          >
                            {u.hidden_from_leaderboard ? 'Hiện lại' : 'Ẩn BXH'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Points Ledger */}
          <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-2.5">
            <h3 className="font-semibold text-[16px]">Sổ cái Điểm (Points Ledger — 40 giao dịch gần nhất)</h3>
            {ledger.length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)] py-3">Chưa có giao dịch sổ cái điểm nào.</p>
            ) : (
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {ledger.map((l) => (
                  <div key={l.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div>
                      <strong>{l.user_name}</strong> · <span className="text-[var(--tov-text-secondary)]">{l.note || l.source}</span>
                      <span className="ml-2 px-2 py-0.5 rounded-full text-[10.5px] bg-[var(--tov-bg-elevated)]">{l.source}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`font-bold ${l.delta > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {l.delta > 0 ? `+${l.delta}đ` : `${l.delta}đ`}
                      </span>
                      <span className="text-[11.5px] text-[var(--tov-text-muted)]">{l.created_at ? new Date(l.created_at).toLocaleString('vi-VN') : ''}</span>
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
}
