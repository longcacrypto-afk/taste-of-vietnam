import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, setAuthToken } from '../lib/api';
import { useAppUi } from '../lib/i18n';
import { useBodyScrollLock } from './MobileSheet';

export interface AuthConfig {
  password: boolean;
  otp_sms: boolean;
  otp_sandbox: boolean;
  google: boolean;
  has_super_admin: boolean;
  storage: 'postgres' | 'local_file' | 'memory' | string;
  postgres_connected: boolean;
}

export interface AuthMe {
  id?: string;
  role?: string;
  guest?: boolean;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  has_password?: boolean;
  storage?: string;
  postgres_connected?: boolean;
}

export interface AuthPanelProps {
  defaultTab?: 'login' | 'register';
  defaultAccountType?: 'user' | 'merchant' | 'admin';
  title?: string;
  subtitle?: string;
  onSuccess?: (res: { role?: string; access_token?: string }) => void;
}

export function AuthPanel({
  defaultTab = 'login',
  defaultAccountType = 'user',
  title,
  subtitle,
  onSuccess,
}: AuthPanelProps) {
  const { toast } = useAppUi();
  const [tab, setTab] = useState<'login' | 'register' | 'forgot'>(defaultTab);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [showPw, setShowPw] = useState(false);

  // Forgot / Reset password fields
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetRequested, setResetRequested] = useState(false);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [accountType, setAccountType] = useState<'user' | 'merchant' | 'admin'>(defaultAccountType);

  useEffect(() => {
    apiGet<AuthConfig>('/auth/config')
      .then((c) => {
        setConfig(c);
        if (defaultAccountType === 'admin' && !c.has_super_admin) {
          setTab('register');
          setAccountType('admin');
        } else if (defaultAccountType === 'admin' && c.has_super_admin) {
          setAccountType('user');
        }
      })
      .catch(() => {});
  }, [defaultAccountType]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !loginPassword) {
      setError('Vui lòng nhập Email hoặc Số điện thoại và mật khẩu');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<{ access_token?: string; role?: string; user?: { name?: string } }>('/auth/login/password', {
        identifier: identifier.trim(),
        password: loginPassword,
      });
      if (res.access_token) setAuthToken(res.access_token);
      toast(`Chào mừng trở lại${res.user?.name ? `, ${res.user.name}` : ''}!`, 'herb');
      onSuccess?.(res);
    } catch (err) {
      setError((err as Error).message || 'Email/Số điện thoại hoặc mật khẩu không đúng');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (regName.trim().length < 2) {
      setError('Vui lòng nhập họ và tên (tối thiểu 2 ký tự)');
      return;
    }
    if (!regEmail.trim() && !regPhone.trim()) {
      setError('Cần nhập ít nhất Email hoặc Số điện thoại');
      return;
    }
    if (regPassword.length < 8) {
      setError('Mật khẩu cần tối thiểu 8 ký tự để bảo mật');
      return;
    }
    if (regPassword !== regConfirm) {
      setError('Mật khẩu nhập lại không khớp');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<{ access_token?: string; role?: string; user?: { name?: string } }>('/auth/register', {
        name: regName.trim(),
        email: regEmail.trim() || undefined,
        phone: regPhone.trim() || undefined,
        password: regPassword,
        account_type: accountType,
      });
      if (res.access_token) setAuthToken(res.access_token);
      toast(
        res.role === 'super_admin'
          ? 'Đã khởi tạo tài khoản Quản trị viên cấp cao (Super Admin) & lưu vào CSDL!'
          : `Đăng ký tài khoản "${regName.trim()}" thành công!`,
        'herb'
      );
      onSuccess?.(res);
    } catch (err) {
      setError((err as Error).message || 'Không thể đăng ký tài khoản');
    } finally {
      setBusy(false);
    }
  };

  const storageLabel = config?.postgres_connected
    ? 'PostgreSQL + PostGIS (Bền vững)'
    : config?.storage === 'local_file'
    ? 'Local Persistent DB (Lưu đĩa)'
    : 'CSDL đang hoạt động';

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--tov-brand-primary)]">
            TASTE OF VIETNAM · TÀI KHOẢN THẬT
          </span>
          {config && (
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
              {storageLabel}
            </span>
          )}
        </div>
        <h2 className="font-editorial font-semibold text-[26px] leading-tight text-[var(--tov-text-primary)]">
          {title || (tab === 'forgot' ? 'Khôi phục mật khẩu' : tab === 'login' ? 'Đăng nhập tài khoản' : 'Tạo tài khoản mới')}
        </h2>
        <p className="text-[13px] text-[var(--tov-text-secondary)]">
          {subtitle ||
            (tab === 'forgot'
              ? 'Nhập Email đã đăng ký để nhận mã xác thực 6 số đặt lại mật khẩu mới.'
              : tab === 'login'
              ? 'Đăng nhập bằng Email hoặc Số điện thoại đã đăng ký để đồng bộ hồ sơ khẩu vị, Lá Guard dị ứng, thực đơn tuần và lịch sử ăn.'
              : 'Mọi dữ liệu món yêu thích, dị ứng Lá Guard và thực đơn tuần của bạn sẽ được lưu vĩnh viễn vào cơ sở dữ liệu.')}
        </p>
      </div>

      {/* Mode Switch Tabs */}
      <div className="grid grid-cols-2 p-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
        <button
          type="button"
          onClick={() => { setTab('login'); setError(null); }}
          className={`py-2 rounded-full text-[13px] font-semibold transition-colors cursor-pointer ${
            tab === 'login'
              ? 'bg-[var(--tov-espresso)] text-white'
              : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
          }`}
        >
          Đăng nhập
        </button>
        <button
          type="button"
          onClick={() => { setTab('register'); setError(null); }}
          className={`py-2 rounded-full text-[13px] font-semibold transition-colors cursor-pointer ${
            tab === 'register'
              ? 'bg-[var(--tov-brand-primary)] text-white'
              : 'text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)]'
          }`}
        >
          Đăng ký mới
        </button>
      </div>

      {error && (
        <div className="px-4 py-2.5 rounded-[14px] bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[13px] font-medium">
          {error}
        </div>
      )}

      {info && (
        <div className="px-4 py-2.5 rounded-[14px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] font-medium">
          {info}
        </div>
      )}

      {tab === 'forgot' ? (
        <div className="space-y-3.5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              setInfo(null);
              setBusy(true);
              try {
                const res = await apiPost<{ message?: string; email_delivery?: boolean; ok?: boolean }>('/auth/forgot-password', {
                  email: resetEmail.trim(),
                });
                setInfo(res.message || 'Đã gửi yêu cầu khôi phục mật khẩu.');
                if (res.email_delivery || res.ok) setResetRequested(true);
              } catch (err) {
                setError((err as Error).message || 'Không thể gửi yêu cầu khôi phục mật khẩu');
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">
                Email tài khoản cần khôi phục
              </label>
              <input
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="ban@domain.vn"
                className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-full bg-[var(--tov-espresso)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Đang xử lý...' : 'Gửi mã khôi phục 6 số qua Email'}
            </button>
          </form>

          {resetRequested && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                setInfo(null);
                setBusy(true);
                try {
                  const res = await apiPost<{ message?: string }>('/auth/reset-password', {
                    email: resetEmail.trim(),
                    code: resetCode.trim(),
                    new_password: resetNewPw,
                  });
                  toast(res.message || 'Đã đặt lại mật khẩu thành công!', 'herb');
                  setIdentifier(resetEmail.trim());
                  setResetCode('');
                  setResetNewPw('');
                  setResetRequested(false);
                  setTab('login');
                  setInfo('Đã đặt lại mật khẩu mới — mời bạn đăng nhập.');
                } catch (err) {
                  setError((err as Error).message || 'Mã khôi phục không hợp lệ');
                } finally {
                  setBusy(false);
                }
              }}
              className="pt-3 border-t border-[var(--tov-border-hairline)] space-y-2.5"
            >
              <input
                required
                maxLength={6}
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
                placeholder="Mã 6 số từ email"
                className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px] tracking-[0.2em]"
              />
              <input
                type="password"
                required
                minLength={8}
                value={resetNewPw}
                onChange={(e) => setResetNewPw(e.target.value)}
                placeholder="Mật khẩu mới (≥ 8 ký tự)"
                className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-full bg-[var(--tov-herb)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Xác nhận đổi mật khẩu mới
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={() => { setTab('login'); setError(null); setInfo(null); }}
            className="w-full text-center text-[12.5px] font-semibold text-[var(--tov-text-muted)] hover:text-[var(--tov-text-primary)] cursor-pointer"
          >
            ← Quay lại Đăng nhập
          </button>
        </div>
      ) : tab === 'login' ? (
        <form onSubmit={handleLogin} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">
              Email hoặc Số điện thoại
            </label>
            <input
              type="text"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="ten@email.com hoặc 0912345678"
              className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Mật khẩu</label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="text-[11.5px] font-semibold text-[var(--tov-text-secondary)] cursor-pointer"
                >
                  {showPw ? 'Ẩn' : 'Hiện'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(identifier.includes('@') ? identifier.trim() : '');
                    setError(null);
                    setInfo(null);
                    setTab('forgot');
                  }}
                  className="text-[11.5px] font-semibold text-[var(--tov-brand-primary)] cursor-pointer"
                >
                  Quên mật khẩu?
                </button>
              </div>
            </div>
            <input
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Nhập mật khẩu..."
              className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-white text-[14px] font-semibold hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Đang xác thực...' : 'Đăng nhập'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleRegister} className="space-y-3">
          {config && !config.has_super_admin && (
            <div className="p-3.5 rounded-[14px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/30 text-[12.5px] text-[var(--tov-herb)] font-medium">
              🛡 Hệ thống chưa có Quản trị viên cấp cao (Super Admin). Bạn có thể chọn <strong>Quản trị viên đầu tiên</strong> bên dưới để thiết lập tài khoản quản trị thật ngay bây giờ.
            </div>
          )}

          <div>
            <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">Họ và tên *</label>
            <input
              type="text"
              required
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              placeholder="Nguyễn Văn Minh"
              className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">Email (hoặc dùng SĐT)</label>
              <input
                type="email"
                autoComplete="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="ban@domain.vn"
                className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">Số điện thoại (VN)</label>
              <input
                type="tel"
                autoComplete="tel"
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                placeholder="0912345678"
                className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[12px] font-semibold text-[var(--tov-text-muted)]">Mật khẩu (≥ 8 ký tự) *</label>
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="text-[11px] font-semibold text-[var(--tov-text-secondary)] cursor-pointer"
                >
                  {showPw ? 'Ẩn' : 'Hiện'}
                </button>
              </div>
              <input
                type={showPw ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="Tối thiểu 8 ký tự"
                className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1">Nhập lại mật khẩu *</label>
              <input
                type={showPw ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={regConfirm}
                onChange={(e) => setRegConfirm(e.target.value)}
                placeholder="Xác nhận mật khẩu"
                className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[14px]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[var(--tov-text-muted)] mb-1.5">Loại tài khoản</label>
            <div className="flex flex-wrap gap-2">
              {([
                ['user', 'Người dùng thực khách'],
                ['merchant', 'Chủ quán ăn / Đối tác'],
                ...(!config?.has_super_admin ? ([['admin', '🛡 Quản trị viên đầu tiên (Super Admin)']] as const) : []),
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAccountType(val)}
                  className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold border cursor-pointer ${
                    accountType === val
                      ? 'bg-[var(--tov-espresso)] text-white border-[var(--tov-espresso)]'
                      : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-white text-[14px] font-semibold hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Đang tạo tài khoản...' : accountType === 'admin' ? 'Khởi tạo Super Admin & Vào hệ thống' : 'Tạo tài khoản ngay'}
          </button>
        </form>
      )}
    </div>
  );
}

export function AuthModal({
  open,
  mode = 'login',
  onClose,
  onSuccess,
}: {
  open: boolean;
  mode?: 'login' | 'register';
  onClose: () => void;
  onSuccess?: (res: { role?: string; access_token?: string }) => void;
}) {
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Đăng nhập và Đăng ký Taste of Vietnam"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="tov-sheet-up relative w-full max-w-[480px] max-h-[92dvh] overflow-y-auto px-5 pt-3 pb-[max(24px,env(safe-area-inset-bottom))] sm:p-7 rounded-t-[28px] sm:rounded-[26px] bg-[var(--tov-bg-surface)] border-t sm:border border-[var(--tov-border-hairline)] shadow-2xl">
        <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--tov-border-strong)] mx-auto mb-3" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng hộp thoại"
          className="absolute top-3.5 right-4 w-9 h-9 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] flex items-center justify-center text-[14px] font-bold cursor-pointer"
        >
          ✕
        </button>
        <AuthPanel
          key={mode}
          defaultTab={mode}
          onSuccess={(r) => {
            onSuccess?.(r);
            onClose();
          }}
        />
      </div>
    </div>
  );
}
