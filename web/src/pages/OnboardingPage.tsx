import React, { useState } from 'react';
import { ALLERGY_LABEL, apiPost, apiPut, Profile, REGION_LABEL, setAuthToken } from '../lib/api';
import { useAppUi } from '../lib/i18n';
import { MascotAvatar, VnIcon } from '../lib/icons';
import { RouteId } from '../components/Shell';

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

const AREAS = [
  'Biên Hòa · Trung tâm (Bán kính 3km)',
  'TP. Hồ Chí Minh · Quận 1 / Bình Thạnh',
  'Hà Nội · Hoàn Kiếm / Cầu Giấy',
  'Đà Nẵng · Hải Châu / Sơn Trà',
];

export function OnboardingPage({ profile, onProfileChange, onNavigate }: OnboardingPageProps) {
  const { toast } = useAppUi();
  const [step, setStep] = useState(0); // 0: Auth OTP, 1..5: Taste steps, 6: Location
  const [phone, setPhone] = useState('0900000002');
  const [otp, setOtp] = useState('');
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [otpSent, setOtpSent] = useState(false);

  const requestRealOtp = async () => {
    try {
      const res = await apiPost<{ dev_code?: string; dev_otp?: string; otp?: string; code?: string; message?: string }>('/auth/otp/request', { phone: phone.replace(/\s+/g, '') });
      const devCode = res.dev_code || res.dev_otp || res.otp || res.code || '';
      if (devCode) {
        setOtp(devCode);
        setOtpHint(`Mã OTP Sandbox: ${devCode} (mô phỏng SMS — chưa gửi tin nhắn thật)`);
      } else {
        setOtpHint('Đã gửi mã OTP qua SMS.');
      }
      setOtpSent(true);
      toast('Đã tạo mã OTP xác thực', 'herb');
    } catch (e) {
      setOtpHint((e as Error).message || 'Không gửi được mã OTP — vui lòng kiểm tra lại số điện thoại.');
    }
  };

  const verifyRealOtp = async () => {
    try {
      const res = await apiPost<{ access_token?: string; token?: string; role?: string; user?: Profile; profile?: Profile }>('/auth/otp/verify', {
        phone: phone.replace(/\s+/g, ''),
        code: otp.trim(),
      });
      const tok = res.access_token || res.token;
      if (tok) setAuthToken(tok);
      const prof = res.user || res.profile;
      if (prof) onProfileChange(prof);
      toast(`Đăng nhập OTP thành công${res.role ? ` (${res.role})` : ''}!`, 'herb');
      setStep(1);
    } catch (e) {
      toast((e as Error).message || 'Mã OTP chưa đúng hoặc đã hết hạn.', 'danger');
    }
  };
  const [regions, setRegions] = useState<string[]>(profile?.regions?.length ? profile.regions : ['nam', 'bac']);
  const [spice, setSpice] = useState<number>(profile?.spice_level ?? 1);
  const [allergies, setAllergies] = useState<string[]>(profile?.hard_allergies || []);
  const [diet, setDiet] = useState<string>(profile?.diet_mode || 'balanced');
  const [budgetIdx, setBudgetIdx] = useState(1);
  const [area, setArea] = useState(AREAS[0]);
  const [saving, setSaving] = useState(false);

  const toggleRegion = (r: string) =>
    setRegions((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));

  const addAllergy = (a: string) => {
    if (!allergies.includes(a)) setAllergies((prev) => [...prev, a]);
  };

  const finishOnboarding = async () => {
    setSaving(true);
    const b = BUDGET_OPTIONS[budgetIdx] || BUDGET_OPTIONS[1];
    try {
      const updated = await apiPut<Profile>('/me/profile', {
        regions,
        spice_level: spice,
        hard_allergies: allergies,
        diet_mode: diet === 'low_gi' ? 'low_carb' : diet,
        budget_min: b.min,
        budget_max: b.max,
        area_name: area,
        location_source: 'area',
      });
      if (diet === 'low_carb' || diet === 'low_gi') {
        await apiPut('/health/profile', { low_gi: true }).catch(() => {});
      }
      onProfileChange({ ...(profile || {}), ...updated });
      toast('Đã lưu hồ sơ khẩu vị & Lá Guard an toàn dị ứng!', 'herb');
    } catch {
      // keep local updates
    } finally {
      setSaving(false);
      onNavigate('home');
    }
  };

  const progress = Math.round(((step + 1) / 7) * 100);

  return (
    <div className="max-w-[920px] mx-auto px-5 pt-6 pb-12 lg:py-12">
      {/* Progress Bar */}
      <div className="flex items-center justify-between text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)] mb-2">
        <span>{step === 0 ? 'ĐĂNG NHẬP OTP SANDBOX' : `THIẾT LẬP KHẨU VỊ · BƯỚC ${step}/6`}</span>
        <span>{progress}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-[var(--tov-bg-elevated)] overflow-hidden mb-8">
        <div
          className="h-full rounded-full bg-[var(--tov-brand-primary)] transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="p-6 lg:p-10 rounded-[28px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
        {step === 0 && (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr] gap-8 items-center">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <MascotAvatar who="mam" size="w-[56px] h-[56px]" />
                <span className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold">
                  SMS OTP Sandbox
                </span>
              </div>
              <h1 className="font-editorial font-semibold text-[32px] leading-[38px] text-[var(--tov-text-primary)]">
                Hôm nay ăn gì, để Măm lo trọn vẹn.
              </h1>
              <p className="text-[14px] text-[var(--tov-text-secondary)]">
                Đăng nhập nhanh bằng số điện thoại (chế độ mô phỏng Sandbox — mã OTP 6 số hiển thị & tự điền ngay sau khi nhấn) hoặc trải nghiệm ngay với tư cách Khách.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPhone('0900000002');
                    setOtpSent(false);
                    setOtp('');
                  }}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] cursor-pointer"
                >
                  SĐT Thành viên: 0900000002
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhone('0900000001');
                    setOtpSent(false);
                    setOtp('');
                  }}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[12px] font-semibold text-[var(--tov-brand-primary)] cursor-pointer"
                >
                  SĐT Quản trị: 0900000001
                </button>
              </div>
            </div>

            <div className="space-y-3.5">
              <label className="block">
                <span className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Số điện thoại</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1.5 w-full px-4 py-3 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14.5px] text-[var(--tov-text-primary)] focus:outline-none focus:border-[var(--tov-brand-primary)]"
                />
              </label>

              {otpSent && (
                <label className="block">
                  <span className="text-[12px] font-semibold text-[var(--tov-herb)]">
                    {otpHint || 'Mã OTP 6 số'}
                  </span>
                  <input
                    type="text"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    maxLength={6}
                    className="mt-1.5 w-full px-4 py-3 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-herb)] text-[18px] font-semibold tracking-[0.35em] text-center text-[var(--tov-text-primary)]"
                  />
                </label>
              )}

              <button
                type="button"
                onClick={() => (otpSent ? verifyRealOtp() : requestRealOtp())}
                className="w-full py-3.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[14px] font-semibold hover:opacity-95 cursor-pointer"
              >
                {otpSent ? 'Xác nhận OTP & Thiết lập khẩu vị' : 'Nhận mã OTP (Dev / Sandbox)'}
              </button>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-full py-3 rounded-full border border-[var(--tov-border-hairline)] text-[13.5px] font-medium text-[var(--tov-text-secondary)] hover:border-[var(--tov-brand-primary)] cursor-pointer"
              >
                Bỏ qua OTP · Thiết lập khẩu vị khách
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <h2 className="font-editorial font-semibold text-[30px] text-[var(--tov-text-primary)]">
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
          <div className="space-y-5">
            <h2 className="font-editorial font-semibold text-[30px] text-[var(--tov-text-primary)]">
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
                  LÁ GUARD · LỌC CỨNG DỊ ỨNG 100%
                </div>
                <div className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)]">
                  Chọn nguyên liệu bạn bị dị ứng
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(ALLERGY_LABEL).map(([k, lbl]) => {
                const on = allergies.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => addAllergy(k)}
                    className={`px-4 py-2.5 rounded-full text-[13px] border inline-flex items-center gap-1.5 cursor-pointer ${
                      on
                        ? 'bg-[var(--tov-herb)] text-[#FFFFFF] border-transparent font-semibold'
                        : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] hover:border-[var(--tov-herb)]'
                    }`}
                  >
                    <VnIcon name={on ? 'check' : 'shield'} className="w-3.5 h-3.5" />
                    <span>{lbl}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <h2 className="font-editorial font-semibold text-[30px] text-[var(--tov-text-primary)]">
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
          <div className="space-y-5">
            <h2 className="font-editorial font-semibold text-[30px] text-[var(--tov-text-primary)]">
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
          <div className="space-y-5">
            <h2 className="font-editorial font-semibold text-[30px] text-[var(--tov-text-primary)]">
              Chọn khu vực gợi ý quán gần bạn
            </h2>
            <p className="text-[14px] text-[var(--tov-text-muted)]">
              Ưu tiên dữ liệu quán đã xác minh tại Biên Hòa và các thành phố lớn.
            </p>
            <div className="space-y-2.5">
              {AREAS.map((a) => {
                const on = area === a;
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setArea(a)}
                    className={`w-full p-4 rounded-[16px] border text-left flex items-center justify-between cursor-pointer ${
                      on
                        ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)] font-semibold text-[var(--tov-herb)]'
                        : 'bg-[var(--tov-bg-canvas)] border-[var(--tov-border-hairline)] text-[var(--tov-text-primary)]'
                    }`}
                  >
                    <span>{a}</span>
                    {on && <VnIcon name="check" className="w-4 h-4" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Controls */}
        {step > 0 && (
          <div className="mt-8 pt-5 border-t border-[var(--tov-border-hairline)] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="px-5 py-2.5 rounded-full border border-[var(--tov-border-hairline)] text-[13.5px] font-medium text-[var(--tov-text-secondary)] cursor-pointer"
            >
              ← Quay lại
            </button>
            {step < 6 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
              >
                Tiếp tục →
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={finishOnboarding}
                className="px-6 py-2.5 rounded-full bg-[var(--tov-herb)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
              >
                {saving ? 'Đang lưu khẩu vị...' : 'Hoàn tất & Vào Hôm nay'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
