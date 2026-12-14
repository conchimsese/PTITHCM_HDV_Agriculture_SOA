import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { authApi } from '../../../shared/api/runtime';
import './auth.css';

const normalizePhone = (value: string) => value.replace(/[\s().-]/g, '').replace(/^\+84/, '0');
const isPhone = (value: string) => /^0[35789]\d{8}$/.test(normalizePhone(value));
const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const normalizeDestination = (value: string) => {
  const trimmed = value.trim();
  return isPhone(trimmed) ? normalizePhone(trimmed) : trimmed.toLowerCase();
};

export function VerifyEmailPage() {
  const [contact, setContact] = useState('');
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const trimmedContact = contact.trim();
  const validContact = isPhone(trimmedContact) || isEmail(trimmedContact);
  const destination = normalizeDestination(contact);

  const verify = useMutation({
    mutationFn: () => authApi.verifyOtp(destination, otp),
  });
  const resend = useMutation({
    mutationFn: () => authApi.resendOtp(destination, isPhone(trimmedContact) ? 'SMS' : 'EMAIL'),
    onSuccess: () => setCooldown(60),
  });
  const busy = verify.isPending || resend.isPending;
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  return (
    <main className="auth-main" style={{ minHeight: '100dvh' }}>
      <section className="auth-card">
        <div className="card-kicker">RUỘNG LÚA VIỆT</div>
        <h2>Xác minh tài khoản</h2>
        <p className="auth-description">
          Nhập số điện thoại hoặc email và mã OTP 6 chữ số đã nhận qua SMS / email. Mã có hiệu lực
          10 phút.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy) verify.mutate();
          }}
        >
          <fieldset disabled={busy || verify.isSuccess}>
            <label className="form-field">
              Số điện thoại hoặc Email
              <input
                type="text"
                required
                maxLength={254}
                placeholder="0912345678 hoặc ban@gmail.com"
                value={contact}
                onChange={(event) => {
                  resend.reset();
                  setContact(event.target.value);
                }}
              />
            </label>
            <label className="form-field">
              Mã OTP
              <input
                required
                pattern="[0-9]{6}"
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={otp}
                onChange={(event) => setOtp(event.target.value)}
              />
            </label>
            <button className="primary-button">
              {verify.isPending ? 'Đang xác minh…' : 'Xác minh tài khoản'}
            </button>
          </fieldset>
        </form>
        <button
          className="text-button resend-button"
          disabled={busy || !validContact || cooldown > 0 || verify.isSuccess}
          onClick={() => resend.mutate()}
        >
          {cooldown ? `Gửi lại sau ${cooldown}s` : 'Gửi lại mã OTP'}
        </button>
        {(verify.error || resend.error) && (
          <p className="alert alert-error" role="alert">
            {verify.error?.message || resend.error?.message}
          </p>
        )}
        {resend.isSuccess && (
          <p className="alert alert-success" role="status">
            Nếu thông tin liên hệ hợp lệ, mã OTP mới sẽ được gửi qua{' '}
            {isPhone(trimmedContact) ? 'SMS' : 'email'}.
          </p>
        )}
        {verify.isSuccess && (
          <p className="alert alert-success" role="status">
            Đã xác minh tài khoản. Bạn có thể đăng nhập.
          </p>
        )}
        <Link className="primary-button button-link" to="/dang-nhap">
          Về đăng nhập
        </Link>
      </section>
    </main>
  );
}
