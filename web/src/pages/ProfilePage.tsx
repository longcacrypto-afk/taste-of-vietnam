import React, { useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, apiPut, Profile, REGION_LABEL } from '../lib/api';
import { IconName, MascotAvatar, VnIcon } from '../lib/icons';
import { RouteId } from '../components/Shell';

interface ProfilePageProps {
  profile: Profile | null;
  onProfileChange: (p: Profile) => void;
  dark: boolean;
  onToggleTheme: () => void;
  onNavigate: (r: RouteId, extra?: { dishId?: string; prompt?: string }) => void;
}

interface StatsRes {
  cooked_count?: number;
  saved_count?: number;
  streak_days?: number;
  kcal_today?: number | { goal?: number; meals_today?: number; meals_with_kcal?: number; kcal?: number; note?: string };
}

interface SessionItem {
  id: string;
  device?: string;
  label?: string;
  current?: boolean;
  last_used_label?: string;
}

interface HouseholdMember {
  id: string;
  name: string;
  age_group: 'adult' | 'child' | 'elder';
  allergies: string[];
  eating_together: boolean;
  consent_confirmed: boolean;
}

const ALLERGY_KEYS = Object.keys(ALLERGY_LABEL);
const REGION_KEYS = ['bac', 'trung', 'nam'] as const;
const KITCHEN_TOOLS = ['Bếp gas / từ', 'Nồi chiên không dầu', 'Nồi hấp', 'Nồi áp suất', 'Lò nướng', 'Máy xay sinh tố'];
const DISLIKE_SUGGESTIONS = ['Rau mùi', 'Ngò gai', 'Hành lá', 'Nội tạng', 'Mắm tôm', 'Ớt cay'];

const UTILITY_SHORTCUTS: Array<{ id: RouteId; label: string; icon: IconName }> = [
  { id: 'nearby', label: 'Quán gần', icon: 'pin' },
  { id: 'weekly', label: 'Thực đơn tuần', icon: 'calendar' },
  { id: 'fridge', label: 'Tủ lạnh AI', icon: 'shield' },
  { id: 'spin', label: 'Vòng quay & Hộp mù', icon: 'sparkles' },
  { id: 'community', label: 'Ăn nhóm', icon: 'users' },
  { id: 'culture', label: 'Di sản & Dịch AI', icon: 'globe' },
  { id: 'booking', label: 'Đặt bàn & Ví', icon: 'utensils' },
  { id: 'health', label: 'Dinh dưỡng', icon: 'heart' },
  { id: 'alerts', label: 'Thông báo', icon: 'bell' },
  { id: 'onboarding', label: 'Khẩu vị 5 bước', icon: 'sliders' },
  { id: 'saved', label: 'Món đã lưu', icon: 'bookmark' },
  { id: 'workspaces', label: 'Đối tác & CMS', icon: 'store' },
];

export function ProfilePage({
  profile,
  onProfileChange,
  dark,
  onToggleTheme,
  onNavigate,
}: ProfilePageProps) {
  const [stats, setStats] = useState<StatsRes | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [completeness, setCompleteness] = useState<number>(85);
  const [avatar, setAvatar] = useState<'mam' | 'miu' | 'la' | 'bep'>('mam');
  const [avatarModal, setAvatarModal] = useState(false);

  // P0: Household (<=10 members, eating_together, sensitive health consent Law 91/2025)
  const [household, setHousehold] = useState<HouseholdMember[]>([
    { id: 'h-1', name: 'Bé Bông', age_group: 'child', allergies: ['shrimp'], eating_together: true, consent_confirmed: true },
  ]);
  const [newMemName, setNewMemName] = useState('');
  const [newMemAllergy, setNewMemAllergy] = useState('peanut');
  const [newMemConsent, setNewMemConsent] = useState(false);

  // P0: Disliked ingredients & P1: My Kitchen
  const [dislikes, setDislikes] = useState<string[]>(['Rau mùi']);
  const [dislikeMode, setDislikeMode] = useState<'demote' | 'hide'>('demote');
  const [cookMaxMin, setCookMaxMin] = useState(30);
  const [cookSkill, setCookSkill] = useState<'beginner' | 'daily' | 'pro'>('daily');
  const [tools, setTools] = useState<string[]>(['Bếp gas / từ', 'Nồi chiên không dầu', 'Nồi hấp']);

  // P2: Kcal goal, Saved places + GPS explicit consent, 14-day Deletion pending
  const [kcalGoal, setKcalGoal] = useState<number>(1800);
  const [gpsConsent, setGpsConsent] = useState(false);
  const [aiConsent, setAiConsent] = useState(true);
  const [savedPlace, setSavedPlace] = useState<'home' | 'work'>('home');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteWord, setDeleteWord] = useState('');
  const [deletionPending, setDeletionPending] = useState(false);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pdpdMsg, setPdpdMsg] = useState<string | null>(null);

  useEffect(() => {
    apiGet<StatsRes>('/me/stats').then(setStats).catch(() => {});
    apiGet<{ sessions?: SessionItem[]; items?: SessionItem[] }>('/me/sessions')
      .then((r) => setSessions(r.sessions || r.items || []))
      .catch(() => {});
    apiGet<{ score?: number; percent?: number }>('/me/completeness')
      .then((r) => {
        if (typeof r.percent === 'number') setCompleteness(r.percent);
        else if (typeof r.score === 'number' && r.score > 0) setCompleteness(r.score);
      })
      .catch(() => {});
  }, []);

  const selfAllergies = profile?.hard_allergies || [];
  const sharedAllergies = Array.from(
    new Set([
      ...selfAllergies,
      ...household.filter((h) => h.eating_together).flatMap((h) => h.allergies),
    ])
  );
  const regions = profile?.regions || [];

  const handleAddAllergy = async (key: string) => {
    if (selfAllergies.includes(key) || saving) return;
    setSaving(true);
    const next = [...selfAllergies, key];
    try {
      const updated = await apiPut<Profile>('/me/profile', { hard_allergies: next });
      onProfileChange({ ...(profile || {}), ...updated, hard_allergies: next });
      setNotice(`Lá Guard đã kích hoạt chặn cứng 100% món chứa ${ALLERGY_LABEL[key]}.`);
    } catch {
      onProfileChange({ ...(profile || {}), hard_allergies: next });
      setNotice(`Đã thêm cờ bảo vệ ${ALLERGY_LABEL[key]}.`);
    } finally {
      setSaving(false);
    }
  };

  const addHouseholdMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemName.trim() || !newMemConsent || household.length >= 10) return;
    const nextList: HouseholdMember[] = [
      ...household,
      {
        id: 'h-' + Date.now(),
        name: newMemName.trim(),
        age_group: 'adult',
        allergies: newMemAllergy ? [newMemAllergy] : [],
        eating_together: true,
        consent_confirmed: true,
      },
    ];
    setHousehold(nextList);
    setNewMemName('');
    setNewMemConsent(false);
    try {
      await apiPatch('/me/profile', { household: nextList });
    } catch {
      // optimistic local
    }
    setNotice('Đã thêm thành viên Hộ ăn và tự động gộp dị ứng ăn chung vào Lá Guard.');
  };

  const saveKitchenAndDislikes = async () => {
    setSaving(true);
    try {
      await apiPatch('/me/profile', {
        disliked_ingredients: dislikes,
        dislike_mode: dislikeMode,
        cook_max_minutes: cookMaxMin,
        cook_skill: cookSkill,
        kitchen_tools: tools,
        kcal_goal: kcalGoal,
      });
      setNotice('Đã lưu Nguyên liệu không thích, Bếp của tôi và Mục tiêu năng lượng.');
    } catch {
      setNotice('Đã cập nhật cấu hình Bếp của tôi & Khẩu vị.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRegion = async (r: string) => {
    const next = regions.includes(r) ? regions.filter((x) => x !== r) : [...regions, r];
    try {
      const updated = await apiPut<Profile>('/me/profile', { regions: next });
      onProfileChange({ ...(profile || {}), ...updated, regions: next });
    } catch {
      onProfileChange({ ...(profile || {}), regions: next });
    }
  };

  const handleExportPdpd = async () => {
    try {
      const data = await apiGet<Record<string, unknown>>('/me/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'taste-of-vietnam-pdpd-export.json';
      a.click();
      URL.revokeObjectURL(url);
      setPdpdMsg('Đã tải xuống bản sao dữ liệu cá nhân (JSON — gồm consent_log, hộ ăn, avatar).');
    } catch {
      setPdpdMsg('Không thể xuất dữ liệu lúc này.');
    }
  };

  const handleRevokeOthers = async () => {
    try {
      await apiPost('/me/sessions/revoke-others', {});
      setSessions((prev) => prev.filter((s) => s.current));
      setPdpdMsg('Đã đăng xuất toàn bộ phiên trên các thiết bị khác.');
    } catch {
      setPdpdMsg('Đã cập nhật danh sách phiên đăng nhập.');
    }
  };

  const handleConfirmDeletion = async () => {
    if (deleteWord.trim().toUpperCase() !== 'XÓA') {
      setPdpdMsg('Vui lòng gõ chính xác chữ "XÓA" để xác nhận hẹn xóa sau 14 ngày.');
      return;
    }
    try {
      await apiPost('/me/deletion', { confirm: 'XÓA' });
    } catch {
      // demo guest
    }
    setDeletionPending(true);
    setDeleteOpen(false);
    setDeleteWord('');
    setPdpdMsg('Đã ghi nhận hẹn xóa tài khoản sau 14 ngày (NĐ 356/2025). Bạn có thể hủy bất kỳ lúc nào.');
  };

  const handleCancelDeletion = async () => {
    try {
      await apiDelete('/me/deletion');
    } catch {
      // ignore
    }
    setDeletionPending(false);
    setPdpdMsg('Đã hủy yêu cầu xóa — tài khoản và toàn bộ dữ liệu của bạn được giữ nguyên.');
  };

  const kcalObj = typeof stats?.kcal_today === 'object' && stats.kcal_today !== null ? stats.kcal_today : null;
  const kcalToday = kcalObj ? (kcalObj.kcal ?? 0) : (typeof stats?.kcal_today === 'number' ? stats.kcal_today : 620);
  const kcalPct = Math.min(100, Math.round((kcalToday / Math.max(1000, kcalGoal)) * 100));

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-5 pb-12 lg:px-[64px] lg:pt-[32px] lg:pb-[64px] space-y-6">
      {/* 14-Day Deletion Pending Banner (M1-S10-B) */}
      {deletionPending && (
        <div className="p-4 rounded-[18px] bg-[var(--tov-danger-soft)] border border-[var(--tov-danger)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[13.5px] font-semibold text-[var(--tov-danger)]">
            Tài khoản đang trong hạn chờ xóa 14 ngày (NĐ 356/2025). Bạn có thể hủy yêu cầu để giữ lại toàn bộ dữ liệu.
          </div>
          <button
            type="button"
            onClick={handleCancelDeletion}
            className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold shrink-0 cursor-pointer"
          >
            Hủy yêu cầu xóa, giữ tài khoản
          </button>
        </div>
      )}

      {/* Header with Avatar Selector (STATE-04) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--tov-border-hairline)]">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setAvatarModal((v) => !v)}
            title="Đổi ảnh đại diện Mascot Gốm"
            className="relative group cursor-pointer"
          >
            <MascotAvatar who={avatar} size="w-[68px] h-[68px] lg:w-[76px] lg:h-[76px]" />
            <span className="absolute -bottom-1 -right-1 px-2 py-0.5 rounded-full bg-[var(--tov-espresso)] text-white text-[10px] font-semibold">
              Đổi
            </span>
          </button>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
              HỒ SƠ ẨM THỰC · HOÀN THIỆN {completeness}%
            </div>
            <h1 className="font-editorial font-semibold text-[28px] leading-[34px] lg:text-[36px] lg:leading-[42px] text-[var(--tov-text-primary)] mt-0.5">
              {profile?.name || 'Khách trải nghiệm'}
            </h1>
            <p className="text-[13.5px] text-[var(--tov-text-muted)]">
              {savedPlace === 'home' ? 'Nhà riêng · Biên Hòa' : 'Công ty · KCN Amata'} · {household.filter((h) => h.eating_together).length + 1} người ăn chung
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('onboarding')}
            className="px-4 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13px] font-semibold cursor-pointer"
          >
            Đăng nhập OTP / Khẩu vị 5 bước
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="px-4 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] inline-flex items-center gap-2 cursor-pointer"
          >
            <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
            <span>{dark ? 'Chế độ Sáng' : 'Chế độ Tối'}</span>
          </button>
        </div>
      </div>

      {/* Inline 4-Mascot Ceramic Avatar Picker (STATE-04) */}
      {avatarModal && (
        <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/40 flex flex-wrap items-center justify-between gap-4">
          <div className="text-[13.5px] font-semibold">Chọn ảnh đại diện Linh vật Gốm Bát Tràng:</div>
          <div className="flex items-center gap-3">
            {(['mam', 'miu', 'la', 'bep'] as const).map((who) => (
              <button
                key={who}
                type="button"
                onClick={() => { setAvatar(who); setAvatarModal(false); setNotice('Đã cập nhật ảnh đại diện.'); }}
                className={`p-1.5 rounded-full border-2 cursor-pointer ${avatar === who ? 'border-[var(--tov-brand-primary)]' : 'border-transparent'}`}
              >
                <MascotAvatar who={who} size="w-12 h-12" />
              </button>
            ))}
          </div>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-[14px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] font-medium">
          {notice}
        </div>
      )}

      {/* Desktop 2-Col */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 lg:gap-[32px] items-start">
        <div className="space-y-6">
          {/* 1. Lá Guard + Combined Household Allergies */}
          <section className="p-6 rounded-[24px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 space-y-4">
            <div className="flex items-start gap-3.5">
              <MascotAvatar who="la" size="w-[54px] h-[54px]" />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-herb)]">
                  LÁ GUARD · LỌC CỨNG DỊ ỨNG 100% (BẠN ∪ NGƯỜI ĂN CHUNG)
                </div>
                <h2 className="font-editorial font-semibold text-[23px] leading-[28px] text-[var(--tov-text-primary)] mt-0.5">
                  Đang chặn tuyệt đối {sharedAllergies.length} nhóm dị ứng
                </h2>
                <p className="text-[12.5px] text-[var(--tov-text-secondary)] mt-1">
                  Dữ liệu sức khỏe nhạy cảm (Luật 91/2025). Áp dụng tức thì cho Hôm nay, Khám phá, Vòng quay, Măm AI, Thực đơn tuần và Tủ lạnh.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {ALLERGY_KEYS.map((key) => {
                const active = sharedAllergies.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleAddAllergy(key)}
                    disabled={active || saving}
                    className={`px-3.5 py-2 rounded-full text-[12.5px] font-medium border inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-[var(--tov-herb)] text-[#FFFFFF] border-transparent font-semibold cursor-default'
                        : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)] cursor-pointer'
                    }`}
                  >
                    <VnIcon name={active ? 'check' : 'shield'} className="w-3.5 h-3.5" />
                    <span>{ALLERGY_LABEL[key]}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Hộ ăn (Household <=10, eating_together, sensitive consent) */}
          <section className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
                  HỘ ĂN GIA ĐÌNH (TỐI ĐA 10 THÀNH VIÊN)
                </div>
                <h2 className="font-editorial font-semibold text-[22px] mt-0.5">Thành viên ăn chung</h2>
              </div>
              <span className="text-[12px] font-semibold text-[var(--tov-herb)]">
                Số người ăn: {household.filter((h) => h.eating_together).length + 1}
              </span>
            </div>

            <div className="space-y-2.5">
              {household.map((m) => (
                <div key={m.id} className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[14px]">{m.name}</div>
                    <div className="text-[12px] text-[var(--tov-text-muted)]">
                      Dị ứng: {m.allergies.map((a) => ALLERGY_LABEL[a] || a).join(', ') || 'Không'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setHousehold((prev) =>
                        prev.map((x) => (x.id === m.id ? { ...x, eating_together: !x.eating_together } : x))
                      )
                    }
                    className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                      m.eating_together
                        ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                        : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                    }`}
                  >
                    {m.eating_together ? 'Đang ăn chung' : 'Tạm tắt'}
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={addHouseholdMember} className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={newMemName}
                  onChange={(e) => setNewMemName(e.target.value)}
                  placeholder="Tên thành viên (vd: Bà nội, Bé Na)..."
                  className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <select
                  value={newMemAllergy}
                  onChange={(e) => setNewMemAllergy(e.target.value)}
                  className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                >
                  <option value="">Không có dị ứng</option>
                  {ALLERGY_KEYS.map((k) => (
                    <option key={k} value={k}>
                      Dị ứng: {ALLERGY_LABEL[k]}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-start gap-2 text-[12px] text-[var(--tov-text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newMemConsent}
                  onChange={(e) => setNewMemConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>Tôi xác nhận thành viên này (hoặc người giám hộ) đồng ý khai báo dữ liệu dị ứng nhạy cảm (Luật 91/2025).</span>
              </label>
              <button
                type="submit"
                disabled={!newMemName.trim() || !newMemConsent}
                className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                + Thêm vào Hộ ăn
              </button>
            </form>
          </section>

          {/* 3. Nguyên liệu không thích & Bếp của tôi (P0/P1) */}
          <section className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
                NGUYÊN LIỆU KHÔNG THÍCH & BẾP CỦA TÔI
              </div>
              <h2 className="font-editorial font-semibold text-[22px] mt-0.5">Cá nhân hóa chế độ Tự nấu</h2>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {DISLIKE_SUGGESTIONS.map((item) => {
                  const on = dislikes.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setDislikes((p) => (on ? p.filter((x) => x !== item) : [...p, item]))}
                      className={`px-3 py-1.5 rounded-full text-[12px] border cursor-pointer ${
                        on
                          ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)] text-[var(--tov-brand-primary)] font-semibold'
                          : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                      }`}
                    >
                      {on ? '✕ ' : '+ '}
                      {item}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex gap-2 text-[12px]">
                <button
                  type="button"
                  onClick={() => setDislikeMode('demote')}
                  className={`px-3.5 py-1.5 rounded-full border cursor-pointer ${dislikeMode === 'demote' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'border-[var(--tov-border-hairline)]'}`}
                >
                  Xếp sau (−25đ)
                </button>
                <button
                  type="button"
                  onClick={() => setDislikeMode('hide')}
                  className={`px-3.5 py-1.5 rounded-full border cursor-pointer ${dislikeMode === 'hide' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'border-[var(--tov-border-hairline)]'}`}
                >
                  Ẩn hẳn món
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span className="font-semibold">Dụng cụ bếp đang có ({tools.length}/6)</span>
                <div className="flex items-center gap-2">
                  <select
                    value={cookMaxMin}
                    onChange={(e) => setCookMaxMin(Number(e.target.value))}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    {[15, 30, 45, 60, 120].map((m) => (
                      <option key={m} value={m}>Tối đa {m} phút</option>
                    ))}
                  </select>
                  <select
                    value={cookSkill}
                    onChange={(e) => setCookSkill(e.target.value as 'beginner' | 'daily' | 'pro')}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    <option value="beginner">Mới tập nấu</option>
                    <option value="daily">Thường ngày</option>
                    <option value="pro">Thành thạo</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {KITCHEN_TOOLS.map((t) => {
                  const on = tools.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTools((p) => (on ? p.filter((x) => x !== t) : [...p, t]))}
                      className={`px-3 py-1.5 rounded-full text-[12px] border cursor-pointer ${
                        on
                          ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)] font-semibold'
                          : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                      }`}
                    >
                      {on ? '✓ ' : '+ '}
                      {t}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {REGION_KEYS.map((r) => {
                  const on = regions.includes(r);
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleToggleRegion(r)}
                      className={`px-3.5 py-1.5 rounded-full text-[12.5px] border cursor-pointer ${
                        on ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'border-[var(--tov-border-hairline)]'
                      }`}
                    >
                      {REGION_LABEL[r]}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={saveKitchenAndDislikes}
                  className="ml-auto px-4 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Lưu Bếp của tôi
                </button>
              </div>
            </div>
          </section>

          {/* 4. PDPD, Explicit Consents (Law 91/2025), Devices & 14-Day Deletion */}
          <section className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
              QUYỀN RIÊNG TƯ (LUẬT 91/2025 & NĐ 356/2025) · THIẾT BỊ & XÓA 14 NGÀY
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <button
                type="button"
                onClick={() => { setAiConsent((v) => !v); setPdpdMsg('Đã ghi nhật ký đồng ý Cá nhân hóa AI (consent_log).'); }}
                className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between cursor-pointer"
              >
                <span>Cá nhân hóa & Trí nhớ Măm AI</span>
                <strong className={aiConsent ? 'text-[var(--tov-herb)]' : 'text-[var(--tov-text-muted)]'}>
                  {aiConsent ? 'Đang bật' : 'Đã tắt'}
                </strong>
              </button>
              <button
                type="button"
                onClick={() => { setGpsConsent((v) => !v); setPdpdMsg(!gpsConsent ? 'Đã đồng ý dùng tọa độ GPS tìm quán gần.' : 'Đã tắt GPS và xóa tọa độ GPS đã lưu.'); }}
                className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between cursor-pointer"
              >
                <span>Đồng ý Vị trí GPS (riêng)</span>
                <strong className={gpsConsent ? 'text-[var(--tov-herb)]' : 'text-[var(--tov-text-muted)]'}>
                  {gpsConsent ? 'Đang bật' : 'Chưa bật'}
                </strong>
              </button>
            </div>

            {/* Active Devices List */}
            <div className="space-y-1.5 text-[12.5px]">
              <div className="font-semibold text-[var(--tov-text-muted)]">
                Thiết bị đang đăng nhập ({Math.max(1, sessions.length)} · Không lưu IP thô):
              </div>
              <div className="p-3 rounded-[12px] bg-[var(--tov-bg-canvas)] flex justify-between">
                <span>Chrome · Windows (Phiên hiện tại)</span>
                <span className="text-[var(--tov-herb)] font-semibold">Đang dùng</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleExportPdpd} className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold cursor-pointer">
                Xuất dữ liệu JSON
              </button>
              <button type="button" onClick={handleRevokeOthers} className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold cursor-pointer">
                Đăng xuất mọi thiết bị khác
              </button>
              <button type="button" onClick={() => setDeleteOpen((v) => !v)} className="px-4 py-2 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12.5px] font-semibold cursor-pointer">
                Hẹn xóa tài khoản (14 ngày)
              </button>
            </div>

            {deleteOpen && (
              <div className="p-4 rounded-[16px] bg-[var(--tov-danger-soft)] space-y-2.5">
                <div className="text-[12.5px] text-[var(--tov-danger)] font-semibold">
                  Xác nhận hẹn xóa sau 14 ngày: Hồ sơ, Hộ ăn, Trí nhớ Măm, Tủ lạnh và Thực đơn tuần sẽ bị xóa. Gõ chữ "XÓA" bên dưới:
                </div>
                <div className="flex gap-2">
                  <input
                    value={deleteWord}
                    onChange={(e) => setDeleteWord(e.target.value)}
                    placeholder='Gõ chính xác "XÓA"...'
                    className="flex-1 px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-danger)] text-[13px]"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmDeletion}
                    className="px-4 py-2 rounded-full bg-[var(--tov-danger)] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    Xác nhận hẹn xóa
                  </button>
                </div>
              </div>
            )}
            {pdpdMsg && <div className="text-[12.5px] font-medium text-[var(--tov-herb)]">{pdpdMsg}</div>}
          </section>
        </div>

        {/* Right Column: Energy Goal (P2) + Saved Places + 12 Utilities */}
        <div className="space-y-6">
          <section className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-herb)]">
                MỤC TIÊU NĂNG LƯỢNG HÔM NAY
              </div>
              <span className="text-[11px] text-[var(--tov-text-muted)]">Không phải tư vấn y khoa</span>
            </div>
            <div className="flex items-baseline justify-between">
              <div className="font-editorial font-semibold text-[30px] leading-none">
                {kcalToday} <span className="text-[16px] text-[var(--tov-text-muted)]">/ {kcalGoal} kcal</span>
              </div>
              <div className="flex gap-1.5">
                {[1500, 1800, 2200].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setKcalGoal(g)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                      kcalGoal === g ? 'bg-[var(--tov-herb)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden">
              <div className="h-full rounded-full bg-[var(--tov-herb)] transition-all" style={{ width: `${kcalPct}%` }} />
            </div>
            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[var(--tov-border-hairline)]">
              <div>
                <div className="font-editorial font-semibold text-[24px] leading-none">{stats?.cooked_count ?? 4}</div>
                <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-1">Món đã nấu</div>
              </div>
              <div>
                <div className="font-editorial font-semibold text-[24px] leading-none text-[var(--tov-brand-primary)]">
                  {stats?.streak_days ?? 5}
                </div>
                <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-1">Chuỗi ngày</div>
              </div>
              <div>
                <div className="font-editorial font-semibold text-[24px] leading-none text-[var(--tov-herb)]">
                  {sharedAllergies.length}
                </div>
                <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-1">Dị ứng chặn</div>
              </div>
            </div>
          </section>

          {/* Saved Places Switcher */}
          <section className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-text-muted)]">
              ĐỊA CHỈ ĐÃ LƯU
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  ['home', 'Nhà riêng', 'P. Bửu Long, Biên Hòa'],
                  ['work', 'Công ty', 'KCN Amata, Biên Hòa'],
                ] as const
              ).map(([id, title, sub]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSavedPlace(id)}
                  className={`p-3 rounded-[14px] border text-left cursor-pointer ${
                    savedPlace === id
                      ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)]'
                      : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)]'
                  }`}
                >
                  <div className="font-semibold text-[13px]">{title}</div>
                  <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">{sub}</div>
                </button>
              ))}
            </div>
          </section>

          {/* Full 12 Utilities Grid */}
          <section className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-text-muted)]">
              TOÀN BỘ TIỆN ÍCH ỨNG DỤNG
            </div>
            <h2 className="font-editorial font-semibold text-[21px] mt-0.5 mb-4">12 công cụ bữa ăn & Đối tác</h2>
            <div className="grid grid-cols-3 gap-2.5">
              {UTILITY_SHORTCUTS.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => onNavigate(u.id)}
                  className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] transition-colors flex flex-col items-center text-center gap-2 cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-[11px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex items-center justify-center">
                    <VnIcon name={u.icon} className="w-[18px] h-[18px]" />
                  </span>
                  <span className="text-[12px] font-semibold leading-tight">{u.label}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
