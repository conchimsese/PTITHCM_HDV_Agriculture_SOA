import { useEffect, useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { getSession, setSession, setTokenPair, subscribeSession } from '@agri/api-client';
import type { VerificationChannel } from '@agri/contracts';
import { authApi, queryClient } from '../../../shared/api/runtime';
import { MotionModal } from '../../../shared/motion/primitives';
import { UiIcon } from '../../../shared/ui/UiIcon';
import { GoogleSignIn } from '../components/GoogleSignIn';
import './auth.css';

const normalizePhone = (value: string) => value.replace(/[\s().-]/g, '').replace(/^\+84/, '0');
const isPhone = (value: string) => /^0[35789]\d{8}$/.test(normalizePhone(value));
const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Có lỗi xảy ra. Vui lòng thử lại.';

function passwordStrength(pw: string): { score: number; label: string } {
  if (!pw) return { score: 0, label: '' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const labels = ['', 'Yếu', 'Trung bình', 'Khá', 'Mạnh'];
  return { score, label: labels[score] };
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  return <AuthScreen mode={mode} />;
}

function AuthScreen({ mode }: { mode: 'login' | 'register' }) {
  const register = mode === 'register';
  const navigate = useNavigate();
  const session = useSyncExternalStore(subscribeSession, getSession);
  const [prevMode, setPrevMode] = useState<'login' | 'register'>(mode);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [roleChoice, setRoleChoice] = useState<'FARMER' | 'TRADER'>('FARMER');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpFocused, setOtpFocused] = useState(false);
  const [preferredChannel, setPreferredChannel] = useState<VerificationChannel>('SMS');
  const [verification, setVerification] = useState<{
    destination: string;
    channel: VerificationChannel;
  } | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [verified, setVerified] = useState(false);

  // Reset transient state smoothly during render when switching /dang-nhap <-> /dang-ky
  // without remounting the shell so the curved overlay panel slides continuously.
  if (prevMode !== mode) {
    setPrevMode(mode);
    setError('');
    setNotice('');
    setVerification(null);
    setVerified(false);
    setShowPassword(false);
    setCooldown(0);
    setForgotOpen(false);
    setLoginPassword('');
    setPasswordInput('');
    setOtpInput('');
  }

  const showError = (msg: string) => {
    setError(msg);
    setErrorKey((k) => k + 1);
  };

  const hasValidPhone = isPhone(phoneInput);
  const hasValidEmail = isEmail(emailInput.trim());
  const effectiveChannel: VerificationChannel =
    hasValidPhone && hasValidEmail
      ? preferredChannel
      : hasValidEmail && !hasValidPhone
        ? 'EMAIL'
        : 'SMS';
  const strength = passwordStrength(passwordInput);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function submit(event: FormEvent<HTMLFormElement>, targetMode: 'login' | 'register') {
    event.preventDefault();
    if (busy) return;
    const isRegisterSubmit = targetMode === 'register';
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    setError('');
    setNotice('');
    const password = String(form.get('password') ?? '');
    const identifier = value('identifier');
    if (
      !verification &&
      !isRegisterSubmit &&
      !isEmail(identifier) &&
      !isPhone(identifier) &&
      !/^[a-zA-Z0-9_.-]{3,100}$/.test(identifier)
    ) {
      showError('Vui lòng nhập tên đăng nhập, số điện thoại hoặc địa chỉ email hợp lệ.');
      return;
    }
    if (isRegisterSubmit && !verification) {
      const rawPhone = phoneInput.trim();
      const rawEmail = emailInput.trim();
      if (!rawPhone && !rawEmail) {
        showError('Vui lòng nhập ít nhất số điện thoại hoặc địa chỉ email.');
        return;
      }
      if (rawPhone && !isPhone(rawPhone)) {
        showError('Số điện thoại không hợp lệ. Ví dụ: 0912345678.');
        return;
      }
      if (rawEmail && !isEmail(rawEmail)) {
        showError('Địa chỉ email không hợp lệ.');
        return;
      }
      if (
        !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/s.test(password) ||
        new TextEncoder().encode(password).length > 72
      ) {
        showError(
          'Mật khẩu cần ít nhất 8 ký tự, có chữ hoa, chữ thường, số, ký tự đặc biệt và tối đa 72 byte.',
        );
        return;
      }
      if (password !== String(form.get('confirmPassword') ?? '')) {
        showError('Mật khẩu nhập lại chưa khớp.');
        return;
      }
    }
    if (verification && !/^[0-9]{6}$/.test(otpInput)) {
      showError('Vui lòng nhập đủ 6 chữ số OTP.');
      return;
    }
    setBusy(true);
    try {
      if (verification) {
        await authApi.verifyOtp(verification.destination, otpInput);
        setVerified(true);
        setVerification(null);
        setOtpInput('');
        setNotice(
          verification.channel === 'SMS'
            ? 'Số điện thoại đã được xác minh. Bạn có thể đăng nhập ngay.'
            : 'Email đã được xác minh. Bạn có thể đăng nhập ngay.',
        );
      } else if (isRegisterSubmit) {
        const role = roleChoice;
        const phone = phoneInput.trim() ? normalizePhone(phoneInput) : '';
        const email = emailInput.trim().toLowerCase();
        const channel: VerificationChannel =
          phone && email ? preferredChannel : phone ? 'SMS' : 'EMAIL';
        const result = await authApi.register({
          username: phone || email,
          ...(email ? { email } : {}),
          ...(phone ? { phone } : {}),
          verificationChannel: channel,
          password,
          role,
          profile: {
            ...(phone ? { phone } : {}),
            ...(role === 'FARMER' ? { fullName: value('name') } : { businessName: value('name') }),
          },
        });
        const resolvedChannel = result.verificationChannel ?? channel;
        const resolvedDestination =
          result.verificationDestination ?? (resolvedChannel === 'SMS' ? phone : email);
        const deliveryStatus = result.verificationStatus ?? result.verificationEmailStatus;
        setVerification({ destination: resolvedDestination, channel: resolvedChannel });
        setOtpInput('');
        setCooldown(deliveryStatus === 'FAILED' ? 0 : 60);
        setNotice(
          deliveryStatus === 'FAILED'
            ? `Tài khoản đã tạo nhưng chưa gửi được mã OTP qua ${resolvedChannel === 'SMS' ? 'SMS' : 'email'}. Hãy thử gửi lại mã.`
            : resolvedChannel === 'SMS'
              ? 'Mã xác minh đã được gửi qua SMS đến số điện thoại của bạn.'
              : 'Mã xác minh đã được gửi đến email của bạn.',
        );
      } else {
        const username = isPhone(identifier)
          ? normalizePhone(identifier)
          : identifier.toLowerCase();
        setTokenPair(await authApi.login({ username, password }));
      }
    } catch (reason) {
      showError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!verification) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await authApi.resendOtp(verification.destination, verification.channel);
      setCooldown(60);
      setNotice(
        verification.channel === 'SMS'
          ? 'Nếu số điện thoại hợp lệ, mã xác minh SMS mới sẽ được gửi.'
          : 'Nếu email hợp lệ, mã xác minh mới sẽ được gửi.',
      );
    } catch (reason) {
      showError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError('');
    try {
      if (session?.tokens) await authApi.logout(session.tokens.refreshToken);
    } catch (reason) {
      showError(messageOf(reason));
    } finally {
      queryClient.clear();
      setSession(null);
      setBusy(false);
    }
  }

  if (session?.isDemo) return <Navigate to="/" replace />;
  if (session?.tokens) return <Navigate to="/" replace />;

  return (
    <main className="auth-layout auth-stage">
      <div className={`auth-shell${register ? ' is-register' : ''}`}>
        {/* ─── Login Panel ──────────────────────────────────────────── */}
        <section
          className="auth-form-box auth-form-login"
          aria-label="Đăng nhập"
          aria-hidden={register}
          inert={register}
        >
          <div className="auth-form-inner">
            <h2 className="auth-heading">{session ? 'Đã đăng nhập' : 'Đăng nhập'}</h2>
            {!register && error && (
              <div key={errorKey} className="alert alert-error" role="alert">
                {error}
              </div>
            )}
            {!register && notice && (
              <div className="alert alert-success" role="status">
                {notice}
              </div>
            )}
            {session ? (
              <div className="session-card">
                <Link className="primary-button button-link" to="/tai-khoan">
                  Đến hồ sơ cá nhân
                </Link>
                <span className="success-icon" aria-hidden="true">
                  <UiIcon name="check" size={24} />
                </span>
                <p>
                  Tài khoản{' '}
                  {session.role === 'FARMER'
                    ? 'Nhà nông'
                    : session.role === 'TRADER'
                      ? 'Thương lái'
                      : 'Quản trị viên'}
                </p>
                <button className="primary-button" disabled={busy} onClick={() => void logout()}>
                  {busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
                </button>
              </div>
            ) : (
              <>
                <form onSubmit={(event) => void submit(event, 'login')}>
                  <fieldset disabled={busy || register}>
                    <label className="form-field">
                      Tài khoản
                      <div className="input-with-icon">
                        <input
                          name="identifier"
                          autoComplete="username"
                          placeholder="SĐT, tên đăng nhập hoặc email"
                          maxLength={254}
                          value={loginIdentifier}
                          onChange={(event) => setLoginIdentifier(event.target.value)}
                          required
                        />
                        <span className="input-trailing-icon" aria-hidden="true">
                          <UiIcon name="user" size={18} />
                        </span>
                      </div>
                    </label>
                    <label className="form-field">
                      Mật khẩu
                      <div className="password-input">
                        <input
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="Nhập mật khẩu"
                          value={loginPassword}
                          onChange={(event) => setLoginPassword(event.target.value)}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                          aria-pressed={showPassword}
                        >
                          {showPassword ? 'Ẩn' : 'Hiện'}
                        </button>
                      </div>
                    </label>
                    <div className="forgot-password-row">
                      <button
                        type="button"
                        className="forgot-password-link"
                        onClick={() => {
                          setError('');
                          setNotice('');
                          setForgotOpen(true);
                        }}
                      >
                        Quên mật khẩu?
                      </button>
                    </div>
                    <button className="primary-button" type="submit">
                      {busy && !register && <span className="btn-spinner" aria-hidden="true" />}
                      <span>{busy && !register ? 'Đang xử lý…' : 'Đăng nhập'}</span>
                    </button>
                  </fieldset>
                </form>
                <div className="divider">
                  <span>hoặc</span>
                </div>
                <GoogleSignIn
                  onSuccess={setTokenPair}
                  disabled={busy}
                  mode="login"
                  role={roleChoice}
                  active={!register}
                />
              </>
            )}
          </div>
        </section>

        {/* ─── Register & OTP Verification Panel ────────────────────── */}
        <section
          className="auth-form-box auth-form-register"
          aria-label="Đăng ký tài khoản"
          aria-hidden={!register}
          inert={!register}
        >
          <div className="auth-form-inner">
            <h2 className="auth-heading">
              {verification
                ? verification.channel === 'SMS'
                  ? 'Xác minh SĐT'
                  : 'Xác minh email'
                : verified
                  ? 'Đã xác minh'
                  : 'Đăng ký'}
            </h2>
            {verification && (
              <p className="auth-description">
                Mã 6 số gửi đến {verification.destination} (hiệu lực 10 phút).
              </p>
            )}
            {register && error && (
              <div key={errorKey} className="alert alert-error" role="alert">
                {error}
              </div>
            )}
            {register && notice && (
              <div className="alert alert-success" role="status">
                {notice}
              </div>
            )}
            {verified ? (
              <Link className="primary-button button-link" to="/dang-nhap">
                Đăng nhập ngay
              </Link>
            ) : (
              <>
                <form onSubmit={(event) => void submit(event, 'register')}>
                  <fieldset disabled={busy || !register}>
                    {verification ? (
                      <div className="otp-field">
                        <label htmlFor="otp-input" className="otp-label">
                          Mã xác minh ({verification.channel === 'SMS' ? 'SMS' : 'Email'})
                        </label>
                        <div className={`otp-slots ${otpFocused ? 'is-focused' : ''}`}>
                          {Array.from({ length: 6 }).map((_, idx) => {
                            const digit = otpInput[idx] ?? '';
                            const isActive =
                              otpFocused &&
                              (idx === otpInput.length || (idx === 5 && otpInput.length === 6));
                            return (
                              <span
                                key={idx}
                                className={`otp-slot ${digit ? 'is-filled' : ''} ${isActive ? 'is-active' : ''}`}
                                aria-hidden="true"
                              >
                                {digit ? <span key={`${idx}-${digit}`}>{digit}</span> : null}
                              </span>
                            );
                          })}
                          <input
                            id="otp-input"
                            name="otp"
                            className="otp-native-input"
                            autoComplete="one-time-code"
                            inputMode="numeric"
                            pattern="[0-9]{6}"
                            maxLength={6}
                            value={otpInput}
                            onChange={(event) =>
                              setOtpInput(event.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            onFocus={() => setOtpFocused(true)}
                            onBlur={() => setOtpFocused(false)}
                            required
                            autoFocus
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        <div
                          className="role-options"
                          aria-label="Vai trò tài khoản"
                          data-selected={roleChoice}
                        >
                          <label>
                            <input
                              type="radio"
                              name="role"
                              value="FARMER"
                              checked={roleChoice === 'FARMER'}
                              onChange={() => setRoleChoice('FARMER')}
                            />
                            <span>
                              <UiIcon name="farmer" size={16} /> Nhà nông
                            </span>
                          </label>
                          <label>
                            <input
                              type="radio"
                              name="role"
                              value="TRADER"
                              checked={roleChoice === 'TRADER'}
                              onChange={() => setRoleChoice('TRADER')}
                            />
                            <span>
                              <UiIcon name="trader" size={16} /> Thương lái
                            </span>
                          </label>
                        </div>
                        <label className="form-field">
                          Họ tên / Doanh nghiệp
                          <div className="input-with-icon">
                            <input
                              name="name"
                              autoComplete="name"
                              placeholder="Nhập tên của bạn"
                              maxLength={150}
                              required
                            />
                            <span className="input-trailing-icon" aria-hidden="true">
                              <UiIcon name="user" size={18} />
                            </span>
                          </div>
                        </label>
                        <div className="form-row">
                          <label className="form-field">
                            Số điện thoại
                            <input
                              name="phone"
                              type="tel"
                              autoComplete="tel"
                              placeholder="0912 345 678"
                              maxLength={20}
                              value={phoneInput}
                              onChange={(event) => setPhoneInput(event.target.value)}
                            />
                          </label>
                          <label className="form-field">
                            Email
                            <input
                              name="email"
                              type="email"
                              autoComplete="email"
                              placeholder="ban@gmail.com"
                              maxLength={254}
                              value={emailInput}
                              onChange={(event) => setEmailInput(event.target.value)}
                            />
                          </label>
                        </div>
                        <p className="field-hint">Nhập SĐT hoặc email để nhận mã OTP.</p>
                        {hasValidPhone && hasValidEmail && (
                          <div
                            className="role-options role-options-compact"
                            aria-label="Kênh nhận mã xác minh OTP"
                            data-selected={effectiveChannel}
                          >
                            <label>
                              <input
                                type="radio"
                                name="otpChannel"
                                value="SMS"
                                checked={effectiveChannel === 'SMS'}
                                onChange={() => setPreferredChannel('SMS')}
                              />
                              <span>Nhận OTP qua SMS</span>
                            </label>
                            <label>
                              <input
                                type="radio"
                                name="otpChannel"
                                value="EMAIL"
                                checked={effectiveChannel === 'EMAIL'}
                                onChange={() => setPreferredChannel('EMAIL')}
                              />
                              <span>Nhận OTP qua Email</span>
                            </label>
                          </div>
                        )}
                        <label className="form-field">
                          Mật khẩu
                          <div className="password-input">
                            <input
                              name="password"
                              type={showPassword ? 'text' : 'password'}
                              autoComplete="new-password"
                              placeholder="Tạo mật khẩu của bạn"
                              value={passwordInput}
                              onChange={(event) => setPasswordInput(event.target.value)}
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                              aria-pressed={showPassword}
                            >
                              {showPassword ? 'Ẩn' : 'Hiện'}
                            </button>
                          </div>
                        </label>
                        {passwordInput ? (
                          <div className="pw-strength" data-score={strength.score}>
                            <div className="pw-strength-bars" aria-hidden="true">
                              {[1, 2, 3, 4].map((seg) => (
                                <span key={seg} className="pw-bar">
                                  <span
                                    className="pw-bar-fill"
                                    style={{
                                      transform: `scaleX(${strength.score >= seg ? 1 : 0})`,
                                    }}
                                  />
                                </span>
                              ))}
                            </div>
                            <span className="pw-strength-label">{strength.label}</span>
                          </div>
                        ) : (
                          <p className="field-hint">
                            Tối thiểu 8 ký tự gồm chữ hoa, thường, số và ký tự đặc biệt.
                          </p>
                        )}
                        <label className="form-field">
                          Nhập lại mật khẩu
                          <input
                            name="confirmPassword"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            placeholder="Nhập lại mật khẩu"
                            required
                          />
                        </label>
                      </>
                    )}
                    <button className="primary-button" type="submit">
                      {busy && register && <span className="btn-spinner" aria-hidden="true" />}
                      <span>
                        {busy && register
                          ? 'Đang xử lý…'
                          : verification
                            ? 'Xác minh'
                            : 'Tạo tài khoản'}
                      </span>
                    </button>
                  </fieldset>
                </form>
                {verification ? (
                  <button
                    className="text-button resend-button"
                    disabled={busy || cooldown > 0}
                    onClick={() => void resend()}
                  >
                    {cooldown > 0 ? `Gửi lại sau ${cooldown}s` : 'Gửi lại mã OTP'}
                  </button>
                ) : (
                  <>
                    <div className="divider">
                      <span>hoặc</span>
                    </div>
                    <GoogleSignIn
                      onSuccess={setTokenPair}
                      disabled={busy}
                      mode="register"
                      role={roleChoice}
                      active={register}
                    />
                  </>
                )}
              </>
            )}
          </div>
        </section>

        {/* ─── Sliding Colored Toggle Overlay ───────────────────────── */}
        <div className="auth-toggle-box">
          <div
            className="auth-toggle-panel auth-toggle-left"
            aria-hidden={register}
            inert={register}
          >
            <div className="toggle-brand">
              <span className="toggle-brand-mark" aria-hidden="true">
                <UiIcon name="rice" size={22} />
              </span>
              <span>Ruộng Lúa Việt</span>
            </div>
            <h1>Xin chào!</h1>
            <p className="toggle-subtitle">Gieo kết nối · Gặt thành công cùng nông nghiệp Việt.</p>
            <p className="toggle-prompt">Bạn chưa có tài khoản?</p>
            <button
              type="button"
              className="toggle-cta register-btn"
              disabled={busy}
              onClick={() => navigate('/dang-ky')}
            >
              Đăng ký
            </button>
          </div>

          <div
            className="auth-toggle-panel auth-toggle-right"
            aria-hidden={!register}
            inert={!register}
          >
            <div className="toggle-brand">
              <span className="toggle-brand-mark" aria-hidden="true">
                <UiIcon name="rice" size={22} />
              </span>
              <span>Ruộng Lúa Việt</span>
            </div>
            <h1>Chào mừng trở lại!</h1>
            <p className="toggle-subtitle">
              Kết nối trực tiếp nhà nông và thương lái, minh bạch từng mùa vụ.
            </p>
            <p className="toggle-prompt">Bạn đã có tài khoản?</p>
            <button
              type="button"
              className="toggle-cta login-btn"
              disabled={busy}
              onClick={() => navigate('/dang-nhap')}
            >
              Đăng nhập
            </button>
          </div>
        </div>
      </div>

      <ForgotPasswordModal
        open={forgotOpen}
        initialDestination={loginIdentifier}
        onClose={() => setForgotOpen(false)}
        onSuccess={(dest) => {
          setForgotOpen(false);
          setLoginIdentifier(dest);
          setLoginPassword('');
          setError('');
          setNotice('Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.');
        }}
      />
    </main>
  );
}

function ForgotPasswordModal({
  open,
  initialDestination,
  onClose,
  onSuccess,
}: {
  open: boolean;
  initialDestination: string;
  onClose: () => void;
  onSuccess: (destination: string) => void;
}) {
  const [wasOpen, setWasOpen] = useState(open);
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [destination, setDestination] = useState('');
  const [otp, setOtp] = useState('');
  const [otpFocused, setOtpFocused] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [cooldown, setCooldown] = useState(0);

  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setStep('request');
      setDestination(initialDestination.trim());
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPw(false);
      setError('');
      setNotice('');
      setCooldown(0);
    }
  }

  useEffect(() => {
    if (!open || cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [open, cooldown]);

  const strength = passwordStrength(newPassword);

  const showError = (msg: string) => {
    setError(msg);
    setErrorKey((k) => k + 1);
  };

  async function requestOtp(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    const raw = destination.trim();
    if (!isEmail(raw) && !isPhone(raw) && !/^[a-zA-Z0-9_.-]{3,100}$/.test(raw)) {
      showError('Vui lòng nhập số điện thoại, email hoặc tên đăng nhập hợp lệ.');
      return;
    }
    const normalized = isPhone(raw) ? normalizePhone(raw) : raw.toLowerCase();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await authApi.forgotPassword(normalized);
      setDestination(normalized);
      setStep('reset');
      setOtp('');
      setCooldown(60);
      setNotice(
        'Nếu tài khoản tồn tại và đang hoạt động, mã OTP 6 số đã được gửi (hiệu lực 10 phút).',
      );
    } catch (reason) {
      showError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function submitReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');
    if (!/^[0-9]{6}$/.test(otp)) {
      showError('Vui lòng nhập đủ 6 chữ số OTP.');
      return;
    }
    if (
      !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/s.test(newPassword) ||
      new TextEncoder().encode(newPassword).length > 72
    ) {
      showError(
        'Mật khẩu mới cần ít nhất 8 ký tự, có chữ hoa, chữ thường, số, ký tự đặc biệt và tối đa 72 byte.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      showError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    setBusy(true);
    try {
      await authApi.resetPassword(destination, otp, newPassword);
      onSuccess(destination);
    } catch (reason) {
      showError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <MotionModal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      backdropClassName="auth-modal-backdrop"
      containerClassName="auth-modal-card"
      ariaLabelledBy="forgot-password-title"
      closeOnBackdrop={!busy}
    >
      <div className="auth-modal-header">
        <div>
          <h3 id="forgot-password-title" className="auth-modal-title">
            {step === 'request' ? 'Quên mật khẩu' : 'Đặt lại mật khẩu'}
          </h3>
          <p className="auth-modal-subtitle">
            {step === 'request'
              ? 'Nhập SĐT hoặc email đã đăng ký để nhận mã OTP 6 số.'
              : 'Nhập mã xác minh và tạo mật khẩu mới cho tài khoản.'}
          </p>
        </div>
        <button
          type="button"
          className="auth-modal-close"
          aria-label="Đóng"
          disabled={busy}
          onClick={onClose}
        >
          ×
        </button>
      </div>

      {error && (
        <div key={errorKey} className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}

      {step === 'request' ? (
        <form onSubmit={(event) => void requestOtp(event)}>
          <fieldset disabled={busy}>
            <label className="form-field">
              SĐT, email hoặc tên đăng nhập
              <div className="input-with-icon">
                <input
                  name="resetDestination"
                  autoComplete="username"
                  placeholder="0912345678 hoặc ban@gmail.com"
                  maxLength={254}
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  required
                  autoFocus
                />
                <span className="input-trailing-icon" aria-hidden="true">
                  <UiIcon name="user" size={18} />
                </span>
              </div>
            </label>
            <button className="primary-button" type="submit">
              {busy && <span className="btn-spinner" aria-hidden="true" />}
              <span>{busy ? 'Đang gửi…' : 'Gửi mã OTP'}</span>
            </button>
          </fieldset>
        </form>
      ) : (
        <form onSubmit={(event) => void submitReset(event)}>
          <fieldset disabled={busy}>
            <div className="forgot-dest-bar">
              <span>{destination}</span>
              <button
                type="button"
                className="forgot-password-link"
                onClick={() => {
                  setStep('request');
                  setError('');
                  setNotice('');
                }}
              >
                Đổi tài khoản
              </button>
            </div>
            <div className="otp-field">
              <label htmlFor="reset-otp-input" className="otp-label">
                Mã OTP (6 chữ số)
              </label>
              <div className={`otp-slots ${otpFocused ? 'is-focused' : ''}`}>
                {Array.from({ length: 6 }).map((_, idx) => {
                  const digit = otp[idx] ?? '';
                  const isActive =
                    otpFocused && (idx === otp.length || (idx === 5 && otp.length === 6));
                  return (
                    <span
                      key={idx}
                      className={`otp-slot ${digit ? 'is-filled' : ''} ${isActive ? 'is-active' : ''}`}
                      aria-hidden="true"
                    >
                      {digit ? <span key={`${idx}-${digit}`}>{digit}</span> : null}
                    </span>
                  );
                })}
                <input
                  id="reset-otp-input"
                  name="otp"
                  className="otp-native-input"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  onFocus={() => setOtpFocused(true)}
                  onBlur={() => setOtpFocused(false)}
                  required
                  autoFocus
                />
              </div>
            </div>
            <label className="form-field">
              Mật khẩu mới
              <div className="password-input">
                <input
                  name="newPassword"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Tạo mật khẩu mới"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-pressed={showPw}
                >
                  {showPw ? 'Ẩn' : 'Hiện'}
                </button>
              </div>
            </label>
            {newPassword ? (
              <div className="pw-strength" data-score={strength.score}>
                <div className="pw-strength-bars" aria-hidden="true">
                  {[1, 2, 3, 4].map((seg) => (
                    <span key={seg} className="pw-bar">
                      <span
                        className="pw-bar-fill"
                        style={{ transform: `scaleX(${strength.score >= seg ? 1 : 0})` }}
                      />
                    </span>
                  ))}
                </div>
                <span className="pw-strength-label">{strength.label}</span>
              </div>
            ) : (
              <p className="field-hint">
                Tối thiểu 8 ký tự gồm chữ hoa, thường, số và ký tự đặc biệt.
              </p>
            )}
            <label className="form-field">
              Nhập lại mật khẩu mới
              <input
                name="confirmNewPassword"
                type={showPw ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Nhập lại mật khẩu mới"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
            </label>
            <button className="primary-button" type="submit">
              {busy && <span className="btn-spinner" aria-hidden="true" />}
              <span>{busy ? 'Đang cập nhật…' : 'Đặt lại mật khẩu'}</span>
            </button>
            <button
              type="button"
              className="text-button resend-button"
              disabled={busy || cooldown > 0}
              onClick={() => void requestOtp()}
            >
              {cooldown > 0 ? `Gửi lại sau ${cooldown}s` : 'Gửi lại mã OTP'}
            </button>
          </fieldset>
        </form>
      )}
    </MotionModal>
  );
}
