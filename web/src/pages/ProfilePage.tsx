import React, { useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, apiPut, Profile, REGION_LABEL } from '../lib/api';
import { compressImageToDataUrl } from '../lib/imageUpload';
import { IconName, MascotAvatar, VnIcon } from '../lib/icons';
import { RouteId } from '../components/Shell';
import { MyContributionsCard } from '../components/MyContributionsCard';
import { GamificationHubWidget } from '../components/GamificationHubWidget';
import type { AuthMe } from '../components/AuthModal';

interface ProfilePageProps {
  profile: Profile | null;
  onProfileChange: (p: Profile) => void;
  authMe?: AuthMe | null;
  onOpenAuth?: (mode: 'login' | 'register') => void;
  onLogout?: () => void;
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
  age_group: 'infant' | 'child' | 'teen' | 'adult' | 'senior';
  allergies: string[];
  eats_with: boolean;
  allergy_consent: boolean;
}

const ALLERGY_KEYS = Object.keys(ALLERGY_LABEL);
const AGE_GROUP_LABEL: Record<HouseholdMember['age_group'], string> = {
  infant: 'Trẻ sơ sinh',
  child: 'Trẻ nhỏ',
  teen: 'Thiếu niên',
  adult: 'Người lớn',
  senior: 'Người cao tuổi',
};
const REGION_KEYS = ['bac', 'trung', 'nam'] as const;
const KITCHEN_TOOLS: Array<{ id: string; label: string }> = [
  { id: 'air_fryer', label: 'Nồi chiên không dầu' },
  { id: 'steamer', label: 'Nồi hấp' },
  { id: 'pressure_cooker', label: 'Nồi áp suất' },
  { id: 'oven', label: 'Lò nướng' },
  { id: 'microwave', label: 'Lò vi sóng' },
  { id: 'blender', label: 'Máy xay sinh tố' },
];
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
  authMe,
  onOpenAuth,
  onLogout,
  dark,
  onToggleTheme,
  onNavigate,
}: ProfilePageProps) {
  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editAreaName, setEditAreaName] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [contactMsg, setContactMsg] = useState<string | null>(null);
  const isRealAccount = Boolean(authMe && !authMe.guest);
  const [stats, setStats] = useState<StatsRes | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [completeness, setCompleteness] = useState<number>(0);
  const [cookedDiary, setCookedDiary] = useState<{ total: number; streak_days: number; items: Array<{ id?: string; dish_id: string; dish_name?: string; servings?: number; est_cost_vnd?: number; cooked_at?: string; created_at?: string }> }>({ total: 0, streak_days: 0, items: [] });
  const [cooldowns, setCooldowns] = useState<Array<{ dish_id: string; dish_name?: string; cooldown_until?: string }>>([]);
  const [avatar, setAvatar] = useState<'mam' | 'miu' | 'la' | 'bep'>('mam');
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(null);
  const [avatarModal, setAvatarModal] = useState(false);
  const [mobileTab, setMobileTab] = useState<'overview' | 'taste' | 'family' | 'security'>('overview');

  // P0: Household (<=10 members, eats_with, allergy_consent Law 91/2025)
  const [household, setHousehold] = useState<HouseholdMember[]>([]);
  const [newMemName, setNewMemName] = useState('');
  const [newMemAgeGroup, setNewMemAgeGroup] = useState<HouseholdMember['age_group']>('adult');
  const [newMemAllergy, setNewMemAllergy] = useState('peanut');
  const [newMemConsent, setNewMemConsent] = useState(false);
  const [consentLogOpen, setConsentLogOpen] = useState(false);

  // P0: Disliked ingredients & P1: My Kitchen (strict profileService.js enums)
  const [dislikes, setDislikes] = useState<string[]>([]);
  const [dislikeMode, setDislikeMode] = useState<'soft' | 'hard'>('soft');
  const [cookMaxMin, setCookMaxMin] = useState(30);
  const [cookSkill, setCookSkill] = useState<'beginner' | 'home' | 'confident'>('home');
  const [tools, setTools] = useState<string[]>(['air_fryer', 'steamer']);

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
    if (!profile) return;
    const p = profile as Profile & {
      household?: HouseholdMember[];
      disliked_ingredients?: string[];
      dislike_mode?: 'soft' | 'hard';
      cook_max_minutes?: number;
      cook_skill?: 'beginner' | 'home' | 'confident';
      kcal_goal?: number;
      gps_consent?: boolean;
      pdpd_consent?: boolean;
    };
    if (Array.isArray(p.household)) setHousehold(p.household);
    if (Array.isArray(p.disliked_ingredients)) setDislikes(p.disliked_ingredients);
    if (p.dislike_mode === 'soft' || p.dislike_mode === 'hard') setDislikeMode(p.dislike_mode);
    if (typeof p.cook_max_minutes === 'number') setCookMaxMin(p.cook_max_minutes);
    if (p.cook_skill === 'beginner' || p.cook_skill === 'home' || p.cook_skill === 'confident') setCookSkill(p.cook_skill);
    if (Array.isArray(p.kitchen_tools)) setTools(p.kitchen_tools);
    if (typeof p.kcal_goal === 'number') setKcalGoal(p.kcal_goal);
    if (typeof p.gps_consent === 'boolean') setGpsConsent(p.gps_consent);
    if (typeof p.pdpd_consent === 'boolean') setAiConsent(p.pdpd_consent);
    const sp = (p as Profile & { saved_place?: string }).saved_place;
    if (sp === 'home' || sp === 'work') setSavedPlace(sp);
  }, [profile]);

  useEffect(() => {
    apiGet<StatsRes>('/me/stats').then(setStats).catch(() => {});
    apiGet<{ sessions?: SessionItem[]; items?: SessionItem[] }>('/me/sessions')
      .then((r) => setSessions(r.sessions || r.items || []))
      .catch(() => {});
    apiGet<{ pending?: boolean; status?: string }>('/me/deletion')
      .then((d) => {
        if (d?.pending || d?.status === 'pending') setDeletionPending(true);
      })
      .catch(() => {});
    apiGet<{ score?: number; percent?: number }>('/me/completeness')
      .then((r) => {
        if (typeof r.percent === 'number') setCompleteness(r.percent);
        else if (typeof r.score === 'number') setCompleteness(r.score);
      })
      .catch(() => {});
    apiGet<{ kind?: string; id?: string; preset?: string; image?: string; data_url?: string }>('/me/avatar')
      .then((a) => {
        if (a?.kind === 'upload' && (a.image || a.data_url)) {
          setCustomAvatarUrl(a.image || a.data_url || null);
          return;
        }
        const p = a?.kind === 'preset' ? a.id : a?.preset;
        if (p === 'mam' || p === 'miu' || p === 'la' || p === 'bep') {
          setAvatar(p);
          setCustomAvatarUrl(null);
        }
      })
      .catch(() => {});
    apiGet<{ total?: number; streak_days?: number; items?: Array<{ id?: string; dish_id: string; dish_name?: string; servings?: number; est_cost_vnd?: number; cooked_at?: string; created_at?: string }> }>('/me/cooked')
      .then((r) => setCookedDiary({ total: r.total || 0, streak_days: r.streak_days || 0, items: (r.items || []).slice(0, 5) }))
      .catch(() => {});
    apiGet<{ items?: Array<{ dish_id: string; dish_name?: string; action?: string; cooldown_until?: string }>; history?: Array<{ dish_id: string; dish_name?: string; action?: string; cooldown_until?: string }> }>('/suggestions/history')
      .then((r) => {
        const now = Date.now();
        const active = (r.items || r.history || []).filter((h) => h.cooldown_until && Date.parse(h.cooldown_until) > now);
        setCooldowns(active.slice(0, 6));
      })
      .catch(() => {});
  }, []);

  // Keep personal allergies separate from household union so adding a personal allergen never leaks member flags into self_allergies
  const householdAllergies = household.filter((h) => h.eats_with).flatMap((h) => h.allergies || []);
  const selfAllergies: string[] = (() => {
    const explicit = (profile as Profile & { self_allergies?: string[] })?.self_allergies;
    if (Array.isArray(explicit)) return explicit;
    const hSet = new Set(householdAllergies);
    return (profile?.hard_allergies || []).filter((k) => !hSet.has(k));
  })();
  const sharedAllergies = Array.from(new Set([...selfAllergies, ...householdAllergies]));
  const regions = profile?.regions || [];

  const handleAddAllergy = async (key: string) => {
    if (selfAllergies.includes(key) || saving) return;
    setSaving(true);
    const nextSelf = [...selfAllergies, key];
    const nextUnion = Array.from(new Set([...nextSelf, ...householdAllergies]));
    try {
      const updated = await apiPut<Profile>('/me/profile', { self_allergies: nextSelf, hard_allergies: nextSelf });
      onProfileChange({ ...(profile || {}), ...updated, hard_allergies: updated.hard_allergies || nextUnion });
      setNotice(`Lá Guard đã ẩn các món có khai báo chứa ${ALLERGY_LABEL[key]} khỏi gợi ý. Hãy luôn xác nhận lại với quán nếu bạn dị ứng nặng.`);
    } catch (err) {
      setNotice((err as Error).message || `Chưa lưu được dị ứng ${ALLERGY_LABEL[key]} — vui lòng thử lại.`);
    } finally {
      setSaving(false);
    }
  };

  const persistHousehold = async (nextList: HouseholdMember[], msg: string) => {
    setHousehold(nextList);
    try {
      const updated = await apiPatch<Profile>('/me/profile', { household: nextList });
      onProfileChange({ ...(profile || {}), ...updated });
      setNotice(msg);
    } catch (err) {
      setNotice((err as Error).message || 'Không lưu được thay đổi Hộ ăn.');
    }
  };

  const addHouseholdMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const needsConsent = Boolean(newMemAllergy);
    if (!newMemName.trim() || (needsConsent && !newMemConsent) || household.length >= 10) return;
    const suffix = Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'a');
    const nextList: HouseholdMember[] = [
      ...household,
      {
        id: `hh-${suffix}`,
        name: newMemName.trim(),
        age_group: newMemAgeGroup,
        allergies: newMemAllergy ? [newMemAllergy] : [],
        eats_with: true,
        allergy_consent: needsConsent ? true : newMemConsent,
      },
    ];
    setNewMemName('');
    setNewMemAgeGroup('adult');
    setNewMemConsent(false);
    await persistHousehold(nextList, 'Đã thêm thành viên Hộ ăn và tự động gộp dị ứng ăn chung vào Lá Guard.');
  };

  const saveKitchenAndDislikes = async () => {
    setSaving(true);
    try {
      const updated = await apiPatch<Profile>('/me/profile', {
        disliked_ingredients: dislikes,
        dislike_mode: dislikeMode,
        cook_max_minutes: cookMaxMin,
        cook_skill: cookSkill,
        kitchen_tools: tools,
        kcal_goal: kcalGoal,
      });
      onProfileChange({ ...(profile || {}), ...updated });
      setNotice('Đã lưu Nguyên liệu không thích, Bếp của tôi và Mục tiêu năng lượng.');
    } catch (err) {
      setNotice((err as Error).message || 'Không thể lưu cấu hình Bếp của tôi lúc này.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRegion = async (r: string) => {
    const next = regions.includes(r) ? regions.filter((x) => x !== r) : [...regions, r];
    try {
      const updated = await apiPut<Profile>('/me/profile', { regions: next });
      onProfileChange({ ...(profile || {}), ...updated, regions: next });
    } catch (err) {
      setNotice((err as Error).message || 'Không lưu được vùng miền yêu thích lúc này.');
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
    } catch (err) {
      setPdpdMsg((err as Error).message || 'Không thể đăng xuất các thiết bị khác lúc này.');
    }
  };

  const handleConfirmDeletion = async () => {
    if (deleteWord.trim().toUpperCase() !== 'XÓA') {
      setPdpdMsg('Vui lòng gõ chính xác chữ "XÓA" để xác nhận hẹn xóa sau 14 ngày.');
      return;
    }
    try {
      const res = await apiPost<{ deleted?: boolean; deleted_immediately?: boolean; pending?: boolean }>('/me/deletion', { confirm: 'XÓA' });
      setDeleteOpen(false);
      setDeleteWord('');
      if (res.deleted_immediately || (res.deleted && !res.pending)) {
        setDeletionPending(false);
        try {
          window.localStorage.removeItem('tov_auth_token');
          window.sessionStorage.clear();
        } catch {
          // ignore
        }
        setPdpdMsg('Đã xóa ngay phiên khách và toàn bộ dữ liệu tạm. Đang làm mới phiên...');
        window.setTimeout(() => window.location.reload(), 900);
      } else {
        setDeletionPending(true);
        setPdpdMsg('Đã ghi nhận hẹn xóa tài khoản sau 14 ngày (NĐ 356/2025). Bạn có thể hủy bất kỳ lúc nào.');
      }
    } catch (e) {
      setPdpdMsg((e as Error).message || 'Không thể tạo yêu cầu xóa tài khoản lúc này.');
    }
  };

  const handleCancelDeletion = async () => {
    try {
      await apiDelete('/me/deletion');
      setDeletionPending(false);
      setPdpdMsg('Đã hủy yêu cầu xóa — tài khoản và toàn bộ dữ liệu của bạn được giữ nguyên.');
    } catch (e) {
      setPdpdMsg((e as Error).message || 'Không thể hủy yêu cầu xóa lúc này.');
    }
  };

  const kcalObj = typeof stats?.kcal_today === 'object' && stats.kcal_today !== null ? stats.kcal_today : null;
  const kcalToday = kcalObj ? (kcalObj.kcal ?? 0) : (typeof stats?.kcal_today === 'number' ? stats.kcal_today : 0);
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
            title="Đổi ảnh đại diện"
            className="relative group cursor-pointer"
          >
            {customAvatarUrl ? (
              <img
                src={customAvatarUrl}
                alt="Ảnh đại diện cá nhân"
                className="w-[68px] h-[68px] lg:w-[76px] lg:h-[76px] rounded-full object-cover border-2 border-[var(--tov-border-hairline)]"
              />
            ) : (
              <MascotAvatar who={avatar} size="w-[68px] h-[68px] lg:w-[76px] lg:h-[76px]" />
            )}
            <span className="absolute -bottom-1 -right-1 px-2 py-0.5 rounded-full bg-[var(--tov-espresso)] text-white text-[10px] font-semibold">
              Đổi
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
              HỒ SƠ ẨM THỰC · HOÀN THIỆN {completeness}%
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <h1 className="font-editorial font-semibold text-[22px] leading-[28px] lg:text-[36px] lg:leading-[42px] text-[var(--tov-text-primary)] truncate">
                {profile?.name || 'Khách trải nghiệm'}
              </h1>
              <button
                type="button"
                onClick={() => {
                  setEditDisplayName(profile?.name || '');
                  setEditAreaName((profile as Profile & { area_name?: string })?.area_name || profile?.location_name || 'Biên Hòa');
                  setEditProfileOpen((v) => !v);
                }}
                className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[11.5px] font-sans font-semibold text-[var(--tov-text-secondary)] cursor-pointer"
              >
                {editProfileOpen ? 'Đóng' : 'Sửa tên'}
              </button>
            </div>
            <p className="text-[13px] lg:text-[13.5px] text-[var(--tov-text-muted)] truncate">
              {(profile as Profile & { area_name?: string })?.area_name || (savedPlace === 'home' ? 'Nhà riêng · Biên Hòa' : 'Công ty · KCN Amata')} · {household.filter((h) => h.eats_with).length + 1} người ăn chung
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {isRealAccount ? (
            <>
              <button
                type="button"
                onClick={() => { setPwOpen((v) => !v); setPwMsg(null); }}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[13px] font-semibold cursor-pointer text-center"
              >
                {pwOpen ? 'Đóng đổi mật khẩu' : 'Đổi mật khẩu'}
              </button>
              <button
                type="button"
                onClick={() => onLogout?.()}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[13px] font-semibold cursor-pointer text-center"
              >
                Đăng xuất
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth?.('login')}
              className="flex-1 sm:flex-none px-3 sm:px-4 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[12.5px] sm:text-[13px] font-semibold cursor-pointer text-center whitespace-nowrap"
            >
              <span className="sm:hidden">Đăng nhập</span>
              <span className="hidden sm:inline">Đăng nhập / Đăng ký</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('onboarding')}
            className="flex-1 sm:flex-none px-3 sm:px-4 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] sm:text-[13px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] cursor-pointer text-center whitespace-nowrap"
          >
            Khẩu vị 5 bước
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="hidden lg:inline-flex px-4 py-2.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px] font-medium text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] items-center gap-2 cursor-pointer"
          >
            <VnIcon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
            <span>{dark ? 'Chế độ Sáng' : 'Chế độ Tối'}</span>
          </button>
        </div>
      </div>

      {/* Inline Name & Area Editor */}
      {editProfileOpen && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!editDisplayName.trim()) return;
            setSaving(true);
            try {
              const updated = await apiPut<Profile>('/me/profile', {
                name: editDisplayName.trim(),
                area_name: editAreaName.trim() || undefined,
              });
              onProfileChange({ ...(profile || {}), ...updated });
              setEditProfileOpen(false);
              setNotice('Đã lưu tên hiển thị & khu vực vào cơ sở dữ liệu.');
            } catch (err) {
              setNotice((err as Error).message || 'Không thể lưu hồ sơ');
            } finally {
              setSaving(false);
            }
          }}
          className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/40 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
        >
          <div>
            <label className="block text-[11.5px] font-semibold text-[var(--tov-text-muted)] mb-1">Tên hiển thị</label>
            <input
              required
              value={editDisplayName}
              onChange={(e) => setEditDisplayName(e.target.value)}
              placeholder="Họ và tên..."
              className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[var(--tov-text-muted)] mb-1">Khu vực ưu tiên</label>
            <input
              value={editAreaName}
              onChange={(e) => setEditAreaName(e.target.value)}
              placeholder="vd: Biên Hòa, Đồng Nai"
              className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Đang lưu...' : 'Lưu thông tin'}
          </button>
        </form>
      )}

      {/* Native Mobile 4-Tab Switch so Stats, Cook Diary, Taste, Family & Security are 1 tap away */}
      <div className="lg:hidden grid grid-cols-4 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)]">
        {(
          [
            ['overview', 'Tổng quan'],
            ['taste', 'Khẩu vị'],
            ['family', 'Gia đình'],
            ['security', 'Bảo mật'],
          ] as const
        ).map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobileTab(id)}
            className={`py-2 px-1 rounded-full text-[11px] sm:text-[11.5px] font-semibold cursor-pointer transition-colors truncate ${
              mobileTab === id ? 'bg-[var(--tov-espresso)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Real Account Identity & Password Security Card */}
      <div className={`${mobileTab === 'overview' || mobileTab === 'security' ? 'block' : 'hidden lg:block'} p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                {isRealAccount ? 'TÀI KHOẢN ĐÃ XÁC THỰC' : 'ĐANG DÙNG CHẾ ĐỘ KHÁCH'}
              </span>
              {authMe?.role && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] font-bold text-[var(--tov-text-secondary)]">
                  {authMe.role === 'super_admin'
                    ? 'Quản trị cấp cao'
                    : authMe.role === 'admin' || authMe.role === 'ops_admin' || authMe.role === 'content_moderator'
                      ? 'Quản trị viên'
                      : authMe.role === 'merchant' || authMe.role === 'owner' || authMe.role === 'merchant_owner'
                        ? 'Chủ quán'
                        : authMe.role === 'merchant_staff'
                          ? 'Nhân viên quán'
                          : authMe.role === 'guest'
                            ? 'Chế độ khách'
                            : 'Thành viên'}
                </span>
              )}
              {authMe?.storage && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
                  {authMe.postgres_connected ? 'Đồng bộ PostgreSQL' : authMe.storage === 'local_file' ? 'Lưu tạm trên máy' : 'CSDL đang hoạt động'}
                </span>
              )}
            </div>
            <div className="text-[13.5px] text-[var(--tov-text-secondary)]">
              {isRealAccount ? (
                <>
                  <strong>{authMe?.email || authMe?.phone}</strong>
                  {authMe?.email && authMe?.phone ? ` · ${authMe.phone}` : ''} · Mọi dữ liệu cá nhân, dị ứng Lá Guard và thực đơn được đồng bộ trực tiếp trên cơ sở dữ liệu.
                </>
              ) : (
                'Đăng ký tài khoản miễn phí để lưu vĩnh viễn hồ sơ dị ứng, món đã lưu, thực đơn tuần và lịch sử ăn trên mọi thiết bị.'
              )}
            </div>
          </div>
          {isRealAccount ? (
            <button
              type="button"
              onClick={() => {
                setEditEmail(authMe?.email || '');
                setEditPhone(authMe?.phone || '');
                setContactMsg(null);
                setContactOpen((v) => !v);
              }}
              className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer shrink-0"
            >
              {contactOpen ? 'Đóng' : 'Cập nhật Email / SĐT'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth?.('register')}
              className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer shrink-0"
            >
              Tạo tài khoản ngay
            </button>
          )}
        </div>

        {isRealAccount && contactOpen && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setContactMsg(null);
              try {
                await apiPatch('/auth/me', {
                  email: editEmail.trim(),
                  phone: editPhone.trim(),
                });
                setContactMsg('Đã cập nhật Email / Số điện thoại trên CSDL!');
                window.dispatchEvent(new Event('tov-auth-changed'));
              } catch (err) {
                setContactMsg((err as Error).message || 'Không thể cập nhật thông tin liên hệ');
              }
            }}
            className="pt-3 border-t border-[var(--tov-border-hairline)] grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          >
            <input
              type="email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              placeholder="Email đăng nhập (vd: ten@domain.vn)"
              className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <input
              type="tel"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              placeholder="Số điện thoại VN (vd: 0912345678)"
              className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[13px] font-semibold cursor-pointer"
            >
              Lưu Email / SĐT
            </button>
            {contactMsg && <div className="sm:col-span-3 text-[12.5px] font-medium text-[var(--tov-brand-primary)]">{contactMsg}</div>}
          </form>
        )}

        {isRealAccount && pwOpen && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPwMsg(null);
              if (newPw.length < 8) {
                setPwMsg('Mật khẩu mới phải từ 8 ký tự trở lên.');
                return;
              }
              try {
                await apiPost('/auth/change-password', { current_password: curPw, new_password: newPw });
                setCurPw('');
                setNewPw('');
                setPwMsg('Đã đổi mật khẩu thành công!');
              } catch (err) {
                setPwMsg((err as Error).message || 'Không thể đổi mật khẩu');
              }
            }}
            className="pt-3 border-t border-[var(--tov-border-hairline)] grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          >
            {authMe?.has_password && (
              <input
                type="password"
                required
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
                placeholder="Mật khẩu hiện tại"
                className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
              />
            )}
            <input
              type="password"
              required
              minLength={8}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="Mật khẩu mới (≥ 8 ký tự)"
              className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[13px] font-semibold cursor-pointer"
            >
              Lưu mật khẩu mới
            </button>
            {pwMsg && <div className="sm:col-span-3 text-[12.5px] font-medium text-[var(--tov-brand-primary)]">{pwMsg}</div>}
          </form>
        )}
      </div>

      {/* Inline 4-Mascot Ceramic Avatar Picker + 256x256 Custom Upload (STATE-04) */}
      {avatarModal && (
        <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/40 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-[13.5px] font-semibold">Chọn biểu cảm Mascot Măm hoặc tải ảnh cá nhân:</div>
            <div className="text-[11.5px] text-[var(--tov-text-muted)]">Ảnh cá nhân tự nén 256×256px trước khi lưu.</div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {(['mam', 'miu', 'la', 'bep'] as const).map((who) => (
              <button
                key={who}
                type="button"
                onClick={async () => {
                  const prev = avatar;
                  const prevCustom = customAvatarUrl;
                  setAvatar(who);
                  setCustomAvatarUrl(null);
                  setAvatarModal(false);
                  try {
                    await apiPut('/me/avatar', { preset: who });
                    setNotice('Đã lưu ảnh đại diện Mascot Măm.');
                  } catch (e) {
                    setAvatar(prev);
                    setCustomAvatarUrl(prevCustom);
                    setNotice((e as Error).message || 'Không lưu được ảnh đại diện lúc này.');
                  }
                }}
                className={`p-1.5 rounded-full border-2 cursor-pointer ${!customAvatarUrl && avatar === who ? 'border-[var(--tov-brand-primary)]' : 'border-transparent'}`}
              >
                <MascotAvatar who={who} size="w-12 h-12" />
              </button>
            ))}
            <label className="px-3.5 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer">
              + Tải ảnh cá nhân
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setSaving(true);
                  try {
                    const dataUrl = await compressImageToDataUrl(f, { maxDim: 256, quality: 0.85, maxBytes: 190_000 });
                    await apiPut('/me/avatar', { image: dataUrl });
                    setCustomAvatarUrl(dataUrl);
                    setAvatarModal(false);
                    setNotice('Đã cập nhật ảnh đại diện cá nhân (256×256px).');
                  } catch (err) {
                    setNotice((err as Error).message || 'Không thể tải ảnh đại diện lúc này.');
                  } finally {
                    setSaving(false);
                  }
                }}
              />
            </label>
            {customAvatarUrl && (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await apiDelete('/me/avatar');
                    setCustomAvatarUrl(null);
                    setAvatarModal(false);
                    setNotice('Đã gỡ ảnh cá nhân, quay về Mascot Măm.');
                  } catch (err) {
                    setNotice((err as Error).message || 'Không thể gỡ ảnh đại diện.');
                  } finally {
                    setSaving(false);
                  }
                }}
                className="px-3 py-2 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
              >
                Gỡ ảnh
              </button>
            )}
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`p-3.5 rounded-[14px] text-[13px] font-medium ${
            /không|chưa|lỗi|vui lòng|thất bại/i.test(notice)
              ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
              : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
          }`}
        >
          {notice}
        </div>
      )}

      {/* Desktop 2-Col */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 lg:gap-[32px] items-start">
        <div className={`${mobileTab === 'taste' || mobileTab === 'family' || mobileTab === 'security' ? 'block' : 'hidden lg:block'} space-y-6`}>
          {/* 1. Lá Guard + Combined Household Allergies */}
          <section className={`${mobileTab === 'taste' ? 'block' : 'hidden lg:block'} p-5 lg:p-6 rounded-[24px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 space-y-4`}>
            <div className="flex items-start gap-3.5">
              <MascotAvatar who="la" size="w-[54px] h-[54px]" />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-herb)]">
                  LÁ GUARD · LỌC DỊ ỨNG THEO KHAI BÁO (BẠN ∪ NGƯỜI ĂN CHUNG)
                </div>
                <h2 className="font-editorial font-semibold text-[23px] leading-[28px] text-[var(--tov-text-primary)] mt-0.5">
                  Đang ẩn món có khai báo {sharedAllergies.length} nhóm dị ứng
                </h2>
                <p className="text-[12.5px] text-[var(--tov-text-secondary)] mt-1">
                  Dữ liệu sức khỏe nhạy cảm (Luật 91/2025). Áp dụng tức thì cho Hôm nay, Khám phá, Vòng quay, Măm AI, Thực đơn tuần và Tủ lạnh. <strong>Lưu ý:</strong> bộ lọc dựa trên thành phần đã khai báo và không đảm bảo tránh nhiễm chéo tại quán — luôn kiểm tra nhãn gia vị hoặc hỏi trực tiếp quán nếu dị ứng nặng.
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
          <section className={`${mobileTab === 'family' ? 'block' : 'hidden lg:block'} p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
                  HỘ ĂN GIA ĐÌNH (TỐI ĐA 10 THÀNH VIÊN)
                </div>
                <h2 className="font-editorial font-semibold text-[22px] mt-0.5">Thành viên ăn chung</h2>
              </div>
              <span className="text-[12px] font-semibold text-[var(--tov-herb)]">
                Số người ăn: {household.filter((h) => h.eats_with).length + 1}
              </span>
            </div>

            <div className="space-y-2.5">
              {household.length === 0 ? (
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                  Chưa có thành viên Hộ ăn nào. Thêm người ăn chung bên dưới để tự động gộp dị ứng vào Lá Guard.
                </p>
              ) : (
                household.map((m) => (
                  <div key={m.id} className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[14px] flex flex-wrap items-center gap-1.5">
                        <span>{m.name}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] font-medium text-[var(--tov-text-muted)]">
                          {AGE_GROUP_LABEL[m.age_group] || 'Người lớn'}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">
                        Dị ứng: {m.allergies.map((a) => ALLERGY_LABEL[a] || a).join(', ') || 'Không'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          persistHousehold(
                            household.map((x) => (x.id === m.id ? { ...x, eats_with: !x.eats_with } : x)),
                            `Đã cập nhật trạng thái ăn chung cho ${m.name}.`
                          )
                        }
                        className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                          m.eats_with
                            ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                            : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                        }`}
                      >
                        {m.eats_with ? 'Đang ăn chung' : 'Tạm tắt'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          persistHousehold(
                            household.filter((x) => x.id !== m.id),
                            `Đã xóa ${m.name} khỏi Hộ ăn.`
                          )
                        }
                        className="px-2.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] text-[var(--tov-text-muted)] hover:text-[var(--tov-brand-primary)] cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={addHouseholdMember} className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={newMemName}
                  onChange={(e) => setNewMemName(e.target.value)}
                  placeholder="Tên thành viên (vd: Bà nội, Bé Na)..."
                  className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <select
                  value={newMemAgeGroup}
                  onChange={(e) => setNewMemAgeGroup(e.target.value as HouseholdMember['age_group'])}
                  className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                >
                  {(Object.keys(AGE_GROUP_LABEL) as Array<HouseholdMember['age_group']>).map((ag) => (
                    <option key={ag} value={ag}>
                      Nhóm tuổi: {AGE_GROUP_LABEL[ag]}
                    </option>
                  ))}
                </select>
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
              {newMemAllergy && (
                <label className="flex items-start gap-2 text-[12px] text-[var(--tov-text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newMemConsent}
                    onChange={(e) => setNewMemConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>Tôi xác nhận thành viên này (hoặc người giám hộ) đồng ý khai báo dữ liệu dị ứng nhạy cảm (Luật 91/2025).</span>
                </label>
              )}
              <button
                type="submit"
                disabled={!newMemName.trim() || (Boolean(newMemAllergy) && !newMemConsent)}
                className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                + Thêm vào Hộ ăn
              </button>
            </form>
          </section>

          {/* 3. Nguyên liệu không thích & Bếp của tôi (P0/P1) */}
          <section className={`${mobileTab === 'taste' ? 'block' : 'hidden lg:block'} p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5`}>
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
                  onClick={() => setDislikeMode('soft')}
                  className={`px-3.5 py-1.5 rounded-full border cursor-pointer ${dislikeMode === 'soft' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'border-[var(--tov-border-hairline)]'}`}
                >
                  Xếp sau (−25đ)
                </button>
                <button
                  type="button"
                  onClick={() => setDislikeMode('hard')}
                  className={`px-3.5 py-1.5 rounded-full border cursor-pointer ${dislikeMode === 'hard' ? 'bg-[var(--tov-espresso)] text-white border-transparent font-semibold' : 'border-[var(--tov-border-hairline)]'}`}
                >
                  Ẩn hẳn món
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span className="font-semibold">Dụng cụ bếp đang có ({tools.length}/6)</span>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <select
                    value={cookMaxMin}
                    onChange={(e) => setCookMaxMin(Number(e.target.value))}
                    className="flex-1 sm:flex-none min-w-0 px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    {[15, 30, 45, 60, 120].map((m) => (
                      <option key={m} value={m}>Tối đa {m} phút</option>
                    ))}
                  </select>
                  <select
                    value={cookSkill}
                    onChange={(e) => setCookSkill(e.target.value as 'beginner' | 'home' | 'confident')}
                    className="flex-1 sm:flex-none min-w-0 px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    <option value="beginner">Mới tập nấu</option>
                    <option value="home">Thường ngày</option>
                    <option value="confident">Thành thạo</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {KITCHEN_TOOLS.map((t) => {
                  const on = tools.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTools((p) => (on ? p.filter((x) => x !== t.id) : [...p, t.id]))}
                      className={`px-3 py-1.5 rounded-full text-[12px] border cursor-pointer ${
                        on
                          ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] text-[var(--tov-herb)] font-semibold'
                          : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                      }`}
                    >
                      {on ? '✓ ' : '+ '}
                      {t.label}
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
          <section className={`${mobileTab === 'security' ? 'block' : 'hidden lg:block'} p-5 lg:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4`}>
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
              QUYỀN RIÊNG TƯ (LUẬT 91/2025 & NĐ 356/2025) · THIẾT BỊ & XÓA 14 NGÀY
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <button
                type="button"
                onClick={async () => {
                  const prev = aiConsent;
                  const next = !aiConsent;
                  setAiConsent(next);
                  try {
                    const updated = await apiPatch<Profile>('/me/profile', { pdpd_consent: next });
                    onProfileChange({ ...(profile || {}), ...updated });
                    setPdpdMsg(next ? 'Đã bật và ghi nhật ký đồng ý Cá nhân hóa AI (consent_log).' : 'Đã tắt đồng ý Cá nhân hóa AI.');
                  } catch (err) {
                    setAiConsent(prev);
                    setPdpdMsg((err as Error).message || 'Không cập nhật được đồng ý cá nhân hóa.');
                  }
                }}
                className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <span className="min-w-0">Cá nhân hóa & Trí nhớ Măm AI</span>
                <strong className={`shrink-0 whitespace-nowrap ${aiConsent ? 'text-[var(--tov-herb)]' : 'text-[var(--tov-text-muted)]'}`}>
                  {aiConsent ? 'Đang bật' : 'Đã tắt'}
                </strong>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const prev = gpsConsent;
                  const next = !gpsConsent;
                  setGpsConsent(next);
                  try {
                    const updated = await apiPatch<Profile>('/me/profile', { gps_consent: next });
                    onProfileChange({ ...(profile || {}), ...updated });
                    setPdpdMsg(next ? 'Đã đồng ý dùng tọa độ GPS tìm quán gần.' : 'Đã tắt GPS và xóa tọa độ GPS đã lưu.');
                  } catch (err) {
                    setGpsConsent(prev);
                    setPdpdMsg((err as Error).message || 'Không cập nhật được đồng ý vị trí GPS.');
                  }
                }}
                className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <span className="min-w-0">Đồng ý Vị trí GPS (riêng)</span>
                <strong className={`shrink-0 whitespace-nowrap ${gpsConsent ? 'text-[var(--tov-herb)]' : 'text-[var(--tov-text-muted)]'}`}>
                  {gpsConsent ? 'Đang bật' : 'Chưa bật'}
                </strong>
              </button>
            </div>

            {/* Active Devices List (real GET /me/sessions + per-session DELETE) */}
            <div className="space-y-1.5 text-[12.5px]">
              <div className="font-semibold text-[var(--tov-text-muted)]">
                Thiết bị đang đăng nhập ({Math.max(1, sessions.length)} · Không lưu IP thô):
              </div>
              {sessions.length > 0 ? (
                sessions.map((s) => (
                  <div key={s.id} className="p-3 rounded-[12px] bg-[var(--tov-bg-canvas)] flex items-center justify-between gap-2">
                    <span className="truncate">
                      {s.label || s.device || 'Thiết bị đăng nhập'} {s.last_used_label ? `· ${s.last_used_label}` : ''}
                    </span>
                    {s.current ? (
                      <span className="text-[var(--tov-herb)] font-semibold shrink-0">Đang dùng</span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiDelete(`/me/sessions/${encodeURIComponent(s.id)}`);
                            setSessions((prev) => prev.filter((x) => x.id !== s.id));
                            setPdpdMsg('Đã đăng xuất phiên thiết bị vừa chọn.');
                          } catch (err) {
                            setPdpdMsg((err as Error).message || 'Không đăng xuất được phiên thiết bị này.');
                          }
                        }}
                        className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold shrink-0 cursor-pointer"
                      >
                        Đăng xuất
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <div className="p-3 rounded-[12px] bg-[var(--tov-bg-canvas)] flex justify-between">
                  <span>Trình duyệt hiện tại</span>
                  <span className="text-[var(--tov-herb)] font-semibold">Đang dùng</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleExportPdpd} className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold cursor-pointer">
                Xuất dữ liệu JSON
              </button>
              <button type="button" onClick={() => setConsentLogOpen((v) => !v)} className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold cursor-pointer">
                {consentLogOpen ? 'Ẩn lịch sử đồng ý' : `Lịch sử đồng ý (${Array.isArray((profile as Profile & { consent_log?: unknown[] })?.consent_log) ? (profile as Profile & { consent_log?: unknown[] }).consent_log!.length : 0})`}
              </button>
              <button type="button" onClick={handleRevokeOthers} className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold cursor-pointer">
                Đăng xuất mọi thiết bị khác
              </button>
              <button type="button" onClick={() => setDeleteOpen((v) => !v)} className="px-4 py-2 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12.5px] font-semibold cursor-pointer">
                Hẹn xóa tài khoản (14 ngày)
              </button>
            </div>

            {consentLogOpen && (() => {
              const logs = ((profile as Profile & { consent_log?: Array<{ field?: string; value?: unknown; granted?: boolean; at?: string; version?: string; purpose?: string }> })?.consent_log || []).slice(-12).reverse();
              const PURPOSE_VI: Record<string, string> = {
                pdpd_consent: 'Cá nhân hóa & Trí nhớ Măm AI',
                personalization: 'Cá nhân hóa & Trí nhớ Măm AI',
                gps_consent: 'Vị trí GPS tìm quán gần',
                location: 'Vị trí GPS tìm quán gần',
                health: 'Dữ liệu dinh dưỡng & sức khỏe',
              };
              return (
                <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1.5 text-[12px]">
                  <div className="font-semibold text-[var(--tov-text-muted)]">
                    Nhật ký đồng ý dữ liệu cá nhân (Luật 91/2025)
                  </div>
                  {logs.length === 0 ? (
                    <div className="text-[var(--tov-text-muted)]">Chưa có bản ghi đồng ý nào. Bật/tắt các công tắc phía trên để ghi nhận.</div>
                  ) : (
                    logs.map((entry, idx) => {
                      const rawKey = entry.purpose || entry.field || 'pdpd_consent';
                      const grantedVal = entry.granted !== undefined ? entry.granted : entry.value;
                      return (
                        <div key={`${entry.at || idx}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 py-1 border-b last:border-b-0 border-[var(--tov-border-hairline)]">
                          <span>
                            <strong>{PURPOSE_VI[rawKey] || rawKey}</strong>:{' '}
                            <span className={grantedVal ? 'text-[var(--tov-herb)] font-semibold' : 'text-[var(--tov-text-muted)]'}>
                              {grantedVal === true ? 'Đồng ý' : grantedVal === false ? 'Đã rút lại' : String(grantedVal ?? '')}
                            </span>
                          </span>
                          <span className="text-[11px] text-[var(--tov-text-muted)] tabular-nums">
                            {entry.at ? new Date(entry.at).toLocaleString('vi-VN') : ''}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })()}

            {deleteOpen && (
              <div className="p-4 rounded-[16px] bg-[var(--tov-danger-soft)] space-y-2.5">
                <div className="text-[12.5px] text-[var(--tov-danger)] font-semibold">
                  Xác nhận hẹn xóa sau 14 ngày: Hồ sơ, Hộ ăn, Trí nhớ Măm, Tủ lạnh và Thực đơn tuần sẽ bị xóa. Gõ chữ "XÓA" bên dưới:
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={deleteWord}
                    onChange={(e) => setDeleteWord(e.target.value)}
                    placeholder='Gõ chính xác "XÓA"...'
                    className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-danger)] text-[13px]"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmDeletion}
                    className="shrink-0 whitespace-nowrap px-4 py-2 rounded-full bg-[var(--tov-danger)] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    Xác nhận hẹn xóa
                  </button>
                </div>
              </div>
            )}
            {pdpdMsg && (
              <div
                className={`text-[12.5px] font-medium ${
                  /không|chưa|lỗi|vui lòng|thất bại/i.test(pdpdMsg) ? 'text-[var(--tov-danger)]' : 'text-[var(--tov-herb)]'
                }`}
              >
                {pdpdMsg}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Energy Goal (P2) + Saved Places + 12 Utilities */}
        <div className={`${mobileTab === 'overview' ? 'block' : 'hidden lg:block'} space-y-6`}>
          <section className="p-4 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-herb)]">
                MỤC TIÊU NĂNG LƯỢNG HÔM NAY
              </div>
              <span className="text-[11px] text-[var(--tov-text-muted)]">Không phải tư vấn y khoa</span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2.5">
              <div className="font-editorial font-semibold text-[26px] sm:text-[30px] leading-none">
                {kcalToday} <span className="text-[14px] sm:text-[16px] text-[var(--tov-text-muted)]">/ {kcalGoal} kcal</span>
              </div>
              <div className="flex gap-1.5 shrink-0">
                {[1500, 1800, 2200].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={async () => {
                      setKcalGoal(g);
                      try {
                        const updated = await apiPatch<Profile>('/me/profile', { kcal_goal: g });
                        onProfileChange({ ...(profile || {}), ...updated });
                        setNotice(`Đã lưu mục tiêu năng lượng ${g} kcal/ngày.`);
                      } catch (e) {
                        setNotice((e as Error).message || 'Không lưu được mục tiêu năng lượng.');
                      }
                    }}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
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
                <div className="font-editorial font-semibold text-[24px] leading-none">
                  {(stats as { cooked?: number; cooked_count?: number } | null)?.cooked ?? stats?.cooked_count ?? 0}
                </div>
                <div className="text-[11.5px] text-[var(--tov-text-muted)] mt-1">Món đã nấu</div>
              </div>
              <div>
                <div className="font-editorial font-semibold text-[24px] leading-none text-[var(--tov-brand-primary)]">
                  {stats?.streak_days ?? 0}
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

          {/* M2 Home-Cooking Diary & M3 72h Cooldown History */}
          {(cookedDiary.total > 0 || cooldowns.length > 0) && (
            <section className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-herb)]">
                  🍳 BẾP NHÀ & CHỐNG LẶP 72 GIỜ
                </div>
                {cookedDiary.streak_days > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-bold">
                    🔥 Chuỗi nấu {cookedDiary.streak_days} ngày
                  </span>
                )}
              </div>
              {cookedDiary.items.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                    Món tự nấu gần đây ({cookedDiary.total} bữa):
                  </div>
                  {cookedDiary.items.map((c, idx) => (
                    <div key={(c.id || c.dish_id) + idx} className="flex items-center justify-between gap-2 text-[12.5px] py-1 border-b border-[var(--tov-border-hairline)] last:border-0">
                      <span className="font-medium truncate">{c.dish_name || c.dish_id}</span>
                      <span className="text-[11.5px] text-[var(--tov-text-muted)] shrink-0">
                        {c.servings ? `${c.servings} người` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {cooldowns.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[12px] font-semibold text-[var(--tov-text-secondary)]">
                    Đang tạm nghỉ gợi ý (72h chống trùng món):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {cooldowns.map((cd) => (
                      <span
                        key={cd.dish_id}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11.5px] text-[var(--tov-text-secondary)]"
                      >
                        ⏳ {cd.dish_name || cd.dish_id}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Saved Places Switcher (persists to /me/profile.area_name) */}
          <section className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-text-muted)]">
              ĐỊA CHỈ ĐÃ LƯU
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  ['home', 'Nhà riêng', 'P. Bửu Long, Biên Hòa', 10.9628, 106.8096],
                  ['work', 'Công ty', 'KCN Amata, Biên Hòa', 10.9465, 106.8852],
                ] as const
              ).map(([id, title, sub, lat, lng]) => (
                <button
                  key={id}
                  type="button"
                  onClick={async () => {
                    setSavedPlace(id);
                    try {
                      const updated = await apiPatch<Profile>('/me/profile', {
                        area_name: sub,
                        lat,
                        lng,
                        location_source: 'area',
                        location_set: true,
                      });
                      onProfileChange({ ...(profile || {}), ...updated });
                      setNotice(`Đã chuyển khu vực gợi ý sang ${title} (${sub}).`);
                    } catch (err) {
                      setNotice((err as Error).message || 'Không cập nhật được địa chỉ.');
                    }
                  }}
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

          {/* Quests, Rewards Shop, Leaderboard & Points Ledger */}
          <GamificationHubWidget onNavigate={(r) => onNavigate(r)} compact />

          {/* Personal Contributions & Local Guides Badges */}
          <MyContributionsCard onNavigate={(r, extra) => onNavigate(r, extra)} />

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
