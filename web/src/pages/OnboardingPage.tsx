import React, { useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiGet, apiPut, Profile, REGION_LABEL } from '../lib/api';
import { useAppUi } from '../lib/i18n';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { RouteId } from '../components/Shell';
import { AuthMe, AuthPanel } from '../components/AuthModal';

interface OnboardingPageProps {
  profile: Profile | null;
  onProfileChange: (p: Profile) => void;
  onNavigate: (r: RouteId) => void;
}

const SPICE_OPTIONS = [
  { level: 0, title: 'Không ăn cay', desc: 'Ưu tiên món thanh đạm, phù hợp trẻ nhỏ' },
  { level: 1, title: 'Cay nhẹ vừa phải', desc: 'Có chút tiêu / ớt thơm dịu (Phổ biến)' },
  { level: 2, title: 'Cay đậm vị Huế', desc: 'Sa tế, bún bò, ớt xiêm xanh đậm đà' },
  { level: 3, title: 'Siêu cay thách thức', desc: 'Mì cay, lẩu Thái, ớt hiểm tươi' },
];

const DIET_OPTIONS = [
  { id: 'balanced', title: 'Cân bằng truyền thống', desc: 'Đủ đạm, rau xanh, tinh bột hợp lý' },
  { id: 'eat_clean', title: 'Eat Clean · Ít dầu mỡ', desc: 'Ưu tiên hấp, luộc, nướng nồi chiên' },
  { id: 'low_carb', title: 'Low-Carb / Low-GI · Kiểm soát đường', desc: 'Hạn chế tinh bột nhanh, giàu chất xơ' },
  { id: 'vegetarian', title: 'Ăn chay / Chay kỳ', desc: '100% thực vật, đậu hũ, nấm, rau củ' },
];

const BUDGET_OPTIONS = [
  { min: 15000, max: 35000, title: 'Tiết kiệm · Dưới 35.000đ', desc: 'Bánh mì, xôi, cơm bình dân, tự nấu' },
  { min: 35000, max: 65000, title: 'Vừa túi · 35.000đ – 65.000đ', desc: 'Phở, bún bò, cơm tấm, mâm cơm nhà' },
  { min: 65000, max: 150000, title: 'Thoải mái · 65.000đ – 150.000đ', desc: 'Nhà hàng gia đình, lẩu, có máy lạnh' },
];

interface AreaOption {
  id: string;
  name: string;
  lat: number;
  lng: number;
  place_count?: number;
}

const FALLBACK_AREAS: AreaOption[] = [
  { id: 'bien-hoa', name: 'Biên Hòa · Trung tâm (Bán kính 3km)', lat: 10.9574, lng: 106.8426 },
  { id: 'tphcm-q1', name: 'TP. Hồ Chí Minh · Quận 1 / Bình Thạnh', lat: 10.7769, lng: 106.7009 },
  { id: 'ha-noi', name: 'Hà Nội · Hoàn Kiếm / Cầu Giấy', lat: 21.0285, lng: 105.8542 },
  { id: 'da-nang', name: 'Đà Nẵng · Hải Châu / Sơn Trà', lat: 16.0544, lng: 108.2022 },
];

export function OnboardingPage({ profile, onProfileChange, onNavigate }: OnboardingPageProps) {
  const { toast } = useAppUi();
  const [step, setStep] = useState(0); // 0: Real Account Register/Login, 1..5: Taste steps, 6: Location
  const [areaOptions, setAreaOptions] = useState<AreaOption[]>(FALLBACK_AREAS);

  useEffect(() => {
    apiGet<AuthMe>('/auth/me')
      .then((me) => {
        if (me && !me.guest) setStep((s) => (s === 0 ? 1 : s));
      })
      .catch(() => {});
    apiGet<{ items?: AreaOption[] }>('/areas')
      .then((res) => {
        const list = (res.items || []).filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lng));
        if (list.length > 0) {
          setAreaOptions(list);
          setSelectedArea((prev) => list.find((a) => a.id === prev?.id) || list[0]);
        }
      })
      .catch(() => {});
  }, []);

  const lockedAllergies = Array.isArray(profile?.hard_allergies) ? profile.hard_allergies : [];
  const [regions, setRegions] = useState<string[]>(profile?.regions?.length ? profile.regions : ['nam', 'bac']);
  const [spice, setSpice] = useState<number>(profile?.spice_level ?? 1);
  const [allergies, setAllergies] = useState<string[]>(lockedAllergies);
  const [diet, setDiet] = useState<string>(profile?.diet_mode || 'balanced');
  const [budgetIdx, setBudgetIdx] = useState(1);
  const [selectedArea, setSelectedArea] = useState<AreaOption>(FALLBACK_AREAS[0]);
  const [saving, setSaving] = useState(false);

  // Sync local state whenever profile loads or updates (e.g. after Step 0 login) — NEVER wipe existing allergies!
  useEffect(() => {
    if (!profile) return;
    if (Array.isArray(profile.regions) && profile.regions.length > 0) setRegions(profile.regions);
    if (typeof profile.spice_level === 'number') setSpice(profile.spice_level);
    if (Array.isArray(profile.hard_allergies) && profile.hard_allergies.length > 0) {
      setAllergies((prev) => Array.from(new Set([...profile.hard_allergies!, ...prev])));
    }
    if (profile.diet_mode) setDiet(profile.diet_mode);
    if (typeof profile.budget_max === 'number') {
      const idx = BUDGET_OPTIONS.findIndex((b) => profile.budget_max! <= b.max);
      if (idx >= 0) setBudgetIdx(idx);
    }
  }, [profile]);

  const toggleRegion = (r: string) =>
    setRegions((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));

  const toggleAllergy = (a: string) => {
    if (lockedAllergies.includes(a)) {
      toast('Dị ứng đã lưu được Lá Guard khóa cứng để đảm bảo an toàn.', 'espresso');
      return;
    }
    setAllergies((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const finishOnboarding = async () => {
    setSaving(true);
    const b = BUDGET_OPTIONS[budgetIdx] || BUDGET_OPTIONS[1];
    const safeAllergies = Array.from(new Set([...lockedAllergies, ...allergies]));
    const areaChoice = selectedArea || areaOptions[0] || FALLBACK_AREAS[0];
    try {
      const updated = await apiPut<Profile>('/me/profile', {
        regions,
        spice_level: spice,
        hard_allergies: safeAllergies,
        allergies_reviewed: true,
        diet_mode: diet === 'low_gi' ? 'low_carb' : diet,
        budget_min: b.min,
        budget_max: b.max,
        area_name: areaChoice.name,
        lat: areaChoice.lat,
        lng: areaChoice.lng,
        location_source: 'area',
        location_set: true,
      });
      if (diet === 'low_carb' || diet === 'low_gi') {
        await apiPut('/health/profile', { low_gi: true }).catch(() => {});
      }
      onProfileChange({ ...(profile || {}), ...updated });
      toast('Đã lưu hồ sơ khẩu vị & bộ lọc dị ứng Lá Guard!', 'herb');
      onNavigate('home');
    } catch (e) {
      toast((e as Error).message || 'Không lưu được hồ sơ khẩu vị — vui lòng thử lại.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const progress = Math.round(((step + 1) / 7) * 100);

  return (
    <div className="max-w-[920px] mx-auto px-4 pt-4 pb-10 sm:px-5 lg:py-12">
      {/* Progress Bar */}
      <div className="flex items-center justify-between text-[11px] sm:text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)] mb-2">
        <span>{step === 0 ? 'TÀI KHOẢN THẬT · ĐĂNG NHẬP / ĐĂNG KÝ' : `THIẾT LẬP KHẨU VỊ · BƯỚC ${step}/6`}</span>
        <span className="tabular-nums">{progress}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden mb-5 sm:mb-8">
        <div
          className="h-full rounded-full bg-[var(--tov-brand-primary)] transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="sm:p-6 lg:p-10 sm:rounded-[28px] sm:bg-[var(--tov-bg-surface)] sm:border sm:border-[var(--tov-border-hairline)]">
        {step === 0 && (
          <div className="grid grid-cols-1 md:grid-cols-[0.9fr_1.1fr] gap-5 sm:gap-8 items-start">
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center gap-3">
                <MascotAvatar who="mam" size="w-[48px] h-[48px] sm:w-[56px] sm:h-[56px]" />
                <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold">
                  Bộ lọc dị ứng Lá Guard theo khai báo
                </span>
              </div>
              <h1 className="font-editorial font-semibold text-[24px] sm:text-[30px] leading-[30px] sm:leading-[36px] text-[var(--tov-text-primary)]">
                Hôm nay ăn gì, để Măm lo trọn vẹn.
              </h1>
              <p className="hidden sm:block text-[14px] text-[var(--tov-text-secondary)]">
                Tạo tài khoản thật bằng Email hoặc Số điện thoại để lưu vĩnh viễn khẩu vị, dị ứng thực phẩm, tủ lạnh và thực đơn tuần trên cơ sở dữ liệu — hoặc bỏ qua để thiết lập nhanh ngay bây giờ.
              </p>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-full border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px] font-semibold text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] cursor-pointer text-center"
              >
                Bỏ qua bước này · Thiết lập khẩu vị trước →
              </button>
            </div>

            <div className="p-4 sm:p-5 rounded-[22px] bg-[var(--tov-bg-surface)] sm:bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
              <AuthPanel
                defaultTab="register"
                title="Đăng ký / Đăng nhập tài khoản"
                onSuccess={() => {
                  apiGet<Profile>('/me/profile').then((p) => onProfileChange(p)).catch(() => {});
                  setStep(1);
                }}
              />
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4 sm:space-y-5">
            <h2 className="font-editorial font-semibold text-[23px] sm:text-[30px] leading-tight text-[var(--tov-text-primary)]">
              Bạn yêu thích ẩm thực vùng miền nào?
            </h2>
            <p className="text-[14px] text-[var(--tov-text-muted)]">Chọn một hoặc nhiều vùng để ưu tiên gợi ý món hợp gu.</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['bac', 'trung', 'nam'] as const).map((r) => {
                const on = regions.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => toggleRegion(r)}
                    className={`p-5 rounded-[20px] border text-left transition-all cursor-pointer ${
                      on
                        ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)]'
                        : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    <div className="font-editorial font-semibold text-[21px] text-[var(--tov-text-primary)]">
                      {REGION_LABEL[r]}
                    </div>
                    <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-1">
                      {r === 'bac' ? 'Thanh nhẹ · Phở, Bún chả' : r === 'trung' ? 'Đậm đà · Bún bò, Mì Quảng' : 'Hài hòa · Cơm tấm, Canh chua'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 sm:space-y-5">
            <h2 className="font-editorial font-semibold text-[23px] sm:text-[30px] leading-tight text-[var(--tov-text-primary)]">
              Mức độ ăn cay của bạn?
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SPICE_OPTIONS.map((o) => {
                const on = spice === o.level;
                return (
                  <button
                    key={o.level}
                    type="button"
                    onClick={() => setSpice(o.level)}
                    className={`p-4 rounded-[18px] border text-left cursor-pointer ${
                      on
                        ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)]'
                        : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    <div className="font-semibold text-[15px] text-[var(--tov-text-primary)]">{o.title}</div>
                    <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">{o.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div className="p-4 rounded-[20px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/25 flex items-center gap-3.5">
              <MascotAvatar who="la" size="w-[52px] h-[52px]" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-herb)]">
                  LÁ GUARD · LỌC DỊ ỨNG THEO KHAI BÁO
                </div>
                <div className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)]">
                  Chọn nguyên liệu bạn bị dị ứng
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(ALLERGY_LABEL).map(([k, lbl]) => {
                const on = allergies.includes(k);
                const locked = lockedAllergies.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => toggleAllergy(k)}
                    className={`px-4 py-2.5 rounded-full text-[13px] border inline-flex items-center gap-1.5 cursor-pointer ${
                      on
                        ? 'bg-[var(--tov-herb)] text-[#FFFFFF] border-transparent font-semibold'
                        : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)]'
                    }`}
                  >
                    <VnIcon name={on ? 'check' : 'shield'} className="w-3.5 h-3.5" />
                    <span>{lbl}{locked ? ' (đã khóa)' : ''}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[12px] text-[var(--tov-text-muted)]">
              Bạn có thể bấm chọn/bỏ chọn trước khi bấm Hoàn tất. Sau khi lưu, Lá Guard sẽ tự động ẩn các món có khai báo thành phần trùng dị ứng. Lưu ý: bộ lọc chỉ dựa trên dữ liệu món đã khai báo, không thay thế tư vấn y tế — luôn hỏi lại quán nếu bạn dị ứng nặng.
            </p>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4 sm:space-y-5">
            <h2 className="font-editorial font-semibold text-[23px] sm:text-[30px] leading-tight text-[var(--tov-text-primary)]">
              Chế độ dinh dưỡng bạn đang theo?
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DIET_OPTIONS.map((o) => {
                const on = diet === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setDiet(o.id)}
                    className={`p-4 rounded-[18px] border text-left cursor-pointer ${
                      on
                        ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)]'
                        : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    <div className="font-semibold text-[15px] text-[var(--tov-text-primary)]">{o.title}</div>
                    <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">{o.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4 sm:space-y-5">
            <h2 className="font-editorial font-semibold text-[23px] sm:text-[30px] leading-tight text-[var(--tov-text-primary)]">
              Ngân sách trung bình mỗi bữa ăn?
            </h2>
            <div className="space-y-3">
              {BUDGET_OPTIONS.map((b, i) => {
                const on = budgetIdx === i;
                return (
                  <button
                    key={b.title}
                    type="button"
                    onClick={() => setBudgetIdx(i)}
                    className={`w-full p-4 rounded-[18px] border text-left cursor-pointer ${
                      on
                        ? 'bg-[var(--tov-brand-soft)] border-[var(--tov-brand-primary)]'
                        : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    <div className="font-semibold text-[15px] text-[var(--tov-text-primary)]">{b.title}</div>
                    <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">{b.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-4 sm:space-y-5">
            <h2 className="font-editorial font-semibold text-[23px] sm:text-[30px] leading-tight text-[var(--tov-text-primary)]">
              Chọn khu vực gợi ý quán gần bạn
            </h2>
            <p className="text-[14px] text-[var(--tov-text-muted)]">
              Ưu tiên dữ liệu quán đã xác minh tại Biên Hòa và các thành phố lớn.
            </p>
            <div className="space-y-2.5">
              {areaOptions.map((a) => {
                const on = selectedArea?.id === a.id || selectedArea?.name === a.name;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedArea(a)}
                    className={`w-full p-4 rounded-[16px] border text-left flex items-center justify-between cursor-pointer ${
                      on
                        ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] font-semibold text-[var(--tov-herb)]'
                        : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)]'
                    }`}
                  >
                    <span>
                      {a.name}
                      {a.place_count ? ` (${a.place_count} quán xác minh)` : ''}
                    </span>
                    {on && <VnIcon name="check" className="w-4 h-4" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Controls */}
        {step > 0 && (
          <div className="sticky bottom-[calc(var(--tov-mob-nav-h)+4px)] sm:static z-30 mt-6 sm:mt-8 py-3 sm:pt-5 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0 bg-[var(--tov-bg-canvas)]/95 sm:bg-transparent backdrop-blur-md border-t border-[var(--tov-border-hairline)] flex items-center justify-between gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="px-3.5 sm:px-5 py-2.5 rounded-full border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[12.5px] sm:text-[13.5px] font-medium text-[var(--tov-text-secondary)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              ← Quay lại
            </button>
            {step < 6 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="px-5 sm:px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[12.5px] sm:text-[13.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Tiếp tục →
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={finishOnboarding}
                className="px-4 sm:px-6 py-2.5 rounded-full bg-[var(--tov-herb)] text-[#FFFFFF] text-[12.5px] sm:text-[13.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {saving ? 'Đang lưu...' : 'Hoàn tất & Vào Hôm nay'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
