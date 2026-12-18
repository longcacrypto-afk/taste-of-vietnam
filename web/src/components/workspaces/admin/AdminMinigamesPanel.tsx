import React, { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPut } from '../../../lib/api';
import { useAppUi } from '../../../lib/i18n';

export function AdminMinigamesPanel({ onMutated }: { onMutated?: () => void }) {
  const { toast } = useAppUi();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [stats, setStats] = useState<any>(null);
  const [vouchers, setVouchers] = useState<Array<{ id: string; code: string; title: string }>>([]);
  const [cfg, setCfg] = useState<any>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<any>('/admin/minigames');
      setCfg(res.config);
      setStats(res.stats);
      setVouchers(res.available_vouchers || []);
    } catch (e) {
      toast((e as Error).message || 'Không tải được Mini-game Studio', 'danger');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const saveConfig = async () => {
    if (!cfg) return;
    setSaving(true);
    try {
      const res = await apiPut<any>('/admin/minigames/config', {
        ...cfg,
        reason: reason.trim() || 'Cập nhật cấu hình Mini-game Studio từ Admin Panel',
      });
      setCfg(res.config);
      setReason('');
      toast('Đã lưu cấu hình Mini-game Studio & ghi Nhật ký Kiểm toán!', 'herb');
      onMutated?.();
    } catch (e) {
      toast((e as Error).message || 'Lưu cấu hình thất bại', 'danger');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !cfg) {
    return <div className="p-8 text-center text-[14px] text-[var(--tov-text-muted)]">Đang tải Mini-game Studio...</div>;
  }

  const modeKeys: Array<'wheel' | 'duel' | 'blindbox' | 'fortune'> = ['wheel', 'duel', 'blindbox', 'fortune'];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[22px] font-bold text-[var(--tov-text-primary)]">Mini-game Studio</h2>
          <p className="text-[13px] text-[var(--tov-text-muted)]">
            Quản trị 4 trò chơi chọn món (Vòng quay, Đấu cặp, Hộp mù, Quẻ bói), chiến dịch mùa vụ, lời chúc quẻ & thưởng điểm/Voucher thật M13.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="h-9 px-3.5 rounded-[10px] bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[13px] font-semibold cursor-pointer"
        >
          Làm mới số liệu
        </button>
      </div>

      {/* Real Mini-game Analytics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Tổng lượt chơi', value: stats?.total_plays ?? 0, sub: `${stats?.plays_today ?? 0} lượt hôm nay` },
          { label: 'Lượt chốt ăn món', value: stats?.total_commits ?? 0, sub: 'Chuyển đổi thực tế' },
          { label: 'Tỷ lệ chốt món', value: `${stats?.conversion_rate_pct ?? 0}%`, sub: 'Commits / Lượt chơi' },
          { label: 'Điểm đã thưởng', value: stats?.total_points_awarded ?? 0, sub: 'Từ Mini-game' },
          { label: 'Voucher M13 đã rơi', value: stats?.total_voucher_drops ?? 0, sub: 'Vào ví thật người chơi' },
        ].map((k) => (
          <div key={k.label} className="p-4 rounded-[16px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[12px] font-semibold text-[var(--tov-text-muted)]">{k.label}</div>
            <div className="text-[22px] font-bold text-[var(--tov-text-primary)] mt-1">{k.value}</div>
            <div className="text-[11.5px] text-[var(--tov-text-muted)]">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Top picked dishes if any */}
      {Array.isArray(stats?.top_dishes) && stats.top_dishes.length > 0 && (
        <div className="p-4 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
          <div className="text-[13px] font-bold mb-2.5">Món được chốt ăn nhiều nhất từ Mini-game</div>
          <div className="flex flex-wrap gap-2">
            {stats.top_dishes.map((d: any) => (
              <span key={d.dish_id} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12.5px]">
                <strong>{d.dish_name}</strong> · {d.commits} chốt / {d.plays} quay
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 1. 4 Modes & Daily Cap */}
      <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-[16px]">1. Chế độ chơi & Điểm thưởng khi chốt món</h3>
            <p className="text-[12.5px] text-[var(--tov-text-muted)]">Người dùng luôn có thể chơi giải trí không giới hạn; điểm chỉ thưởng khi bấm chốt ăn món (trong hạn mức ngày).</p>
          </div>
          <label className="flex items-center gap-2 text-[13px] font-semibold">
            <span>Hạn mức thưởng/ngày:</span>
            <input
              type="number"
              min={0}
              max={20}
              value={cfg.daily_reward_limit}
              onChange={(e) => setCfg((c: any) => ({ ...c, daily_reward_limit: Number(e.target.value) }))}
              className="w-20 h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-center font-bold"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {modeKeys.map((k) => {
            const m = cfg.modes[k];
            const stat = stats?.by_mode?.[k] || { plays: 0, commits: 0 };
            return (
              <div key={k} className="p-4 rounded-[16px] bg-[var(--tov-bg-elevated)]/60 border border-[var(--tov-border-hairline)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={m.enabled !== false}
                      onChange={(e) => setCfg((c: any) => ({
                        ...c,
                        modes: { ...c.modes, [k]: { ...c.modes[k], enabled: e.target.checked } },
                      }))}
                      className="w-4 h-4 accent-[var(--tov-brand-primary)]"
                    />
                    <span className="font-bold text-[14.5px]">{m.label}</span>
                  </label>
                  <span className="text-[11.5px] text-[var(--tov-text-muted)]">{stat.plays} lượt · {stat.commits} chốt</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={m.label}
                    onChange={(e) => setCfg((c: any) => ({ ...c, modes: { ...c.modes, [k]: { ...c.modes[k], label: e.target.value } } }))}
                    placeholder="Tên chế độ"
                    className="h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px]"
                  />
                  <input
                    value={m.subtitle || ''}
                    onChange={(e) => setCfg((c: any) => ({ ...c, modes: { ...c.modes, [k]: { ...c.modes[k], subtitle: e.target.value } } }))}
                    placeholder="Mô tả ngắn"
                    className="h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px]"
                  />
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={m.reward_points}
                      onChange={(e) => setCfg((c: any) => ({ ...c, modes: { ...c.modes, [k]: { ...c.modes[k], reward_points: Number(e.target.value) } } }))}
                      className="w-full h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px] font-semibold"
                    />
                    <span className="text-[12px] text-[var(--tov-text-muted)] shrink-0">điểm</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Seasonal Campaign & Real M13 Voucher Drop */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[16px]">2. Chiến dịch Mini-game theo mùa</h3>
            <label className="flex items-center gap-2 text-[13px] font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.campaign?.active === true}
                onChange={(e) => setCfg((c: any) => ({ ...c, campaign: { ...c.campaign, active: e.target.checked } }))}
                className="w-4 h-4 accent-[var(--tov-brand-primary)]"
              />
              <span>Đang bật</span>
            </label>
          </div>
          <input
            value={cfg.campaign?.title || ''}
            onChange={(e) => setCfg((c: any) => ({ ...c, campaign: { ...c.campaign, title: e.target.value } }))}
            placeholder="Tiêu đề banner (vd: Tuần lễ Món Ngon Miền Trung)"
            className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
          />
          <input
            value={cfg.campaign?.subtitle || ''}
            onChange={(e) => setCfg((c: any) => ({ ...c, campaign: { ...c.campaign, subtitle: e.target.value } }))}
            placeholder="Mô tả ngắn hiện trên màn /spin"
            className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={cfg.campaign?.region || ''}
              onChange={(e) => setCfg((c: any) => ({ ...c, campaign: { ...c.campaign, region: e.target.value } }))}
              className="h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
            >
              <option value="">Toàn bộ 3 miền</option>
              <option value="bac">Ưu tiên Miền Bắc</option>
              <option value="trung">Ưu tiên Miền Trung</option>
              <option value="nam">Ưu tiên Miền Nam</option>
            </select>
            <input
              type="number"
              value={cfg.campaign?.budget_max ?? ''}
              onChange={(e) => setCfg((c: any) => ({ ...c, campaign: { ...c.campaign, budget_max: e.target.value ? Number(e.target.value) : null } }))}
              placeholder="Ngân sách tối đa (đ)"
              className="h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
            />
          </div>
          <p className="text-[11.5px] text-[var(--tov-text-muted)]">Mọi chiến dịch vẫn luôn đi qua bộ lọc dị ứng theo khai báo của từng người dùng.</p>
        </div>

        <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[16px]">3. Thưởng rơi Voucher thật (Kho M13)</h3>
            <label className="flex items-center gap-2 text-[13px] font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.voucher_drop?.enabled === true}
                onChange={(e) => setCfg((c: any) => ({ ...c, voucher_drop: { ...c.voucher_drop, enabled: e.target.checked } }))}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Bật rơi Voucher</span>
            </label>
          </div>
          <select
            value={cfg.voucher_drop?.voucher_id || ''}
            onChange={(e) => setCfg((c: any) => ({ ...c, voucher_drop: { ...c.voucher_drop, voucher_id: e.target.value || null } }))}
            className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
          >
            <option value="">-- Chọn Voucher thật từ kho M13 --</option>
            {vouchers.map((v) => (
              <option key={v.id} value={v.id}>[{v.code}] {v.title}</option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-[12px]">
              <span className="text-[var(--tov-text-muted)]">Tỷ lệ rơi (% khi chốt món)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={cfg.voucher_drop?.drop_rate_pct ?? 15}
                onChange={(e) => setCfg((c: any) => ({ ...c, voucher_drop: { ...c.voucher_drop, drop_rate_pct: Number(e.target.value) } }))}
                className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px] font-semibold"
              />
            </label>
            <label className="space-y-1 text-[12px]">
              <span className="text-[var(--tov-text-muted)]">Giới hạn suất/ngày toàn hệ thống</span>
              <input
                type="number"
                min={1}
                max={200}
                value={cfg.voucher_drop?.daily_cap ?? 5}
                onChange={(e) => setCfg((c: any) => ({ ...c, voucher_drop: { ...c.voucher_drop, daily_cap: Number(e.target.value) } }))}
                className="w-full h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px] font-semibold"
              />
            </label>
          </div>
          <p className="text-[11.5px] text-[var(--tov-text-muted)]">Khi trúng, mã QR Voucher thật sẽ tự động được cấp thẳng vào Ví Voucher M13 của người chơi.</p>
        </div>
      </div>

      {/* 3. Blind Box 4 Themes Editor */}
      <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
        <h3 className="font-semibold text-[16px]">4. Tùy biến 4 Hộp mù (Blind Box)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(cfg.blind_boxes || []).map((box: any, idx: number) => (
            <div key={idx} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-elevated)]/60 border border-[var(--tov-border-hairline)] space-y-2">
              <div className="flex items-center gap-2">
                <input
                  value={box.emoji}
                  onChange={(e) => setCfg((c: any) => ({
                    ...c,
                    blind_boxes: c.blind_boxes.map((x: any, i: number) => i === idx ? { ...x, emoji: e.target.value } : x),
                  }))}
                  className="w-11 h-9 text-center rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[16px]"
                />
                <input
                  value={box.name}
                  onChange={(e) => setCfg((c: any) => ({
                    ...c,
                    blind_boxes: c.blind_boxes.map((x: any, i: number) => i === idx ? { ...x, name: e.target.value } : x),
                  }))}
                  className="flex-1 min-w-0 h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px] font-semibold"
                />
              </div>
              <input
                value={box.tag}
                onChange={(e) => setCfg((c: any) => ({
                  ...c,
                  blind_boxes: c.blind_boxes.map((x: any, i: number) => i === idx ? { ...x, tag: e.target.value } : x),
                }))}
                placeholder="Nhãn hương vị"
                className="w-full h-8 px-2.5 rounded-[8px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[12px]"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 4. Fortune Sticks Editor */}
      <div className="p-5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-[16px]">5. Bộ Quẻ bói ẩm thực ({cfg.fortune_sticks?.length || 0} quẻ)</h3>
          <button
            type="button"
            onClick={() => setCfg((c: any) => ({
              ...c,
              fortune_sticks: [...(c.fortune_sticks || []), { id: Date.now(), num: String((c.fortune_sticks?.length || 0) + 10), rank: 'ĐẠI CÁT', quote: 'Hôm nay ăn ngon gặp nhiều niềm vui!' }],
            }))}
            className="h-8 px-3 rounded-[10px] bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12.5px] font-semibold cursor-pointer"
          >
            + Thêm quẻ mới
          </button>
        </div>
        <div className="space-y-2">
          {(cfg.fortune_sticks || []).map((st: any, idx: number) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <input
                value={st.num}
                onChange={(e) => setCfg((c: any) => ({
                  ...c,
                  fortune_sticks: c.fortune_sticks.map((x: any, i: number) => i === idx ? { ...x, num: e.target.value } : x),
                }))}
                className="sm:col-span-1 h-9 px-2 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12.5px] text-center font-bold"
              />
              <input
                value={st.rank}
                onChange={(e) => setCfg((c: any) => ({
                  ...c,
                  fortune_sticks: c.fortune_sticks.map((x: any, i: number) => i === idx ? { ...x, rank: e.target.value } : x),
                }))}
                className="sm:col-span-2 h-9 px-2.5 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[12.5px] font-semibold"
              />
              <input
                value={st.quote || ''}
                onChange={(e) => setCfg((c: any) => ({
                  ...c,
                  fortune_sticks: c.fortune_sticks.map((x: any, i: number) => i === idx ? { ...x, quote: e.target.value } : x),
                }))}
                placeholder="Lời chúc quẻ ẩm thực..."
                className="sm:col-span-8 h-9 px-3 rounded-[10px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13px]"
              />
              <button
                type="button"
                disabled={(cfg.fortune_sticks?.length || 0) <= 3}
                onClick={() => setCfg((c: any) => ({ ...c, fortune_sticks: c.fortune_sticks.filter((_: any, i: number) => i !== idx) }))}
                className="sm:col-span-1 h-9 rounded-[10px] bg-rose-500/12 text-rose-600 text-[12px] font-semibold cursor-pointer disabled:opacity-30"
              >
                Xóa
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Save Bar */}
      <div className="p-4 rounded-[18px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center gap-3">
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Lý do cập nhật (ghi Nhật ký Kiểm toán)..."
          className="flex-1 min-w-[220px] h-10 px-3.5 rounded-[12px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13.5px]"
        />
        <button
          type="button"
          disabled={saving}
          onClick={saveConfig}
          className="h-10 px-5 rounded-[12px] bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-primary-hover)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
        >
          {saving ? 'Đang lưu...' : 'Lưu cấu hình Mini-game'}
        </button>
      </div>
    </div>
  );
}
