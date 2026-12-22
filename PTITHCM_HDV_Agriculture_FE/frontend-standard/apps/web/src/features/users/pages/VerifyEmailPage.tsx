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
  const [contactError, setContactError] = useState('');
  const trimmedContact = contact.trim();
  const validContact = isPhone(trimmedContact) || isEmail(trimmedContact);
  const contactChannel: 'SMS' | 'EMAIL' = isPhone(trimmedContact) ? 'SMS' : 'EMAIL';
  const destination = normalizeDestination(contact);

  const verify = useMutation({
    mutationFn: () => authApi.verifyOtp(destination, otp),
  });
  const resend = useMutation({
    mutationFn: () => authApi.resendOtp(destination, contactChannel),
    onSuccess: () => setCooldown(60),
  });
  const busy = verify.isPending || resend.isPending;
  const shouldShowOtp = validContact || verify.isSuccess;

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  return (
    <main className="auth-main" style={{ minHeight: '100dvh' }}>
      <section className="auth-card">
        <h2 className="auth-heading">Xác minh tài khoản</h2>
        <p className="auth-description">
          Nhập số điện thoại hoặc email đã đăng ký để xác minh mã OTP 6 số.
        </p>
        {(contactError || verify.error || resend.error) && (
          <p className="alert alert-error" role="alert">
            {contactError || verify.error?.message || resend.error?.message}
          </p>
        )}
        {resend.isSuccess && (
          <p className="alert alert-success" role="status">
            Nếu thông tin liên hệ hợp lệ, mã OTP mới sẽ được gửi qua{' '}
            {contactChannel === 'SMS' ? 'SMS' : 'email'}.
          </p>
        )}
        {verify.isSuccess && (
          <p className="alert alert-success" role="status">
            Đã xác minh tài khoản. Bạn có thể đăng nhập.
          </p>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || verify.isSuccess) return;
            if (!validContact) {
              setContactError(
                'Vui lòng nhập số điện thoại (ví dụ: 0912345678) hoặc địa chỉ email hợp lệ.',
              );
              return;
            }
            setContactError('');
            verify.mutate();
          }}
        >
          <fieldset disabled={busy || verify.isSuccess}>
            <label className="form-field">
              SĐT hoặc Email
              <input
                name="contact"
                type="text"
                required
                maxLength={254}
                placeholder="0912345678 hoặc ban@gmail.com"
                value={contact}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  const nextTrimmed = nextValue.trim();
                  const nextValid = isPhone(nextTrimmed) || isEmail(nextTrimmed);
                  setContact(nextValue);
                  setContactError('');
                  if (resend.isSuccess || resend.isError) resend.reset();
                  if (verify.isError) verify.reset();
                  if (!nextValid) {
                    setOtp('');
                    setCooldown(0);
                  }
                }}
              />
            </label>
            {shouldShowOtp ? (
              <div className="verify-otp-section">
                <p className="verify-channel-hint">
                  Mã OTP 6 số (hiệu lực 10 phút) — kênh{' '}
                  <strong>{contactChannel === 'SMS' ? 'SMS' : 'Email'}</strong>.
                </p>
                <label className="form-field">
                  Mã OTP
                  <input
                    name="otp"
                    required
                    pattern="[0-9]{6}"
                    maxLength={6}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="Nhập 6 chữ số OTP"
                    value={otp}
                    onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                </label>
                <button className="primary-button" type="submit">
                  {verify.isPending ? 'Đang xác minh…' : 'Xác minh'}
                </button>
              </div>
            ) : (
              <p className="field-hint">
                Nhập số điện thoại hoặc email hợp lệ để hiện ô nhập mã OTP.
              </p>
            )}
          </fieldset>
        </form>
        {shouldShowOtp && (
          <button
            type="button"
            className="text-button resend-button"
            disabled={busy || !validContact || cooldown > 0 || verify.isSuccess}
            onClick={() => resend.mutate()}
          >
            {cooldown ? `Gửi lại sau ${cooldown}s` : 'Gửi lại mã OTP'}
          </button>
        )}
        {verify.isSuccess ? (
          <Link className="primary-button button-link" to="/dang-nhap">
            Đăng nhập ngay
          </Link>
        ) : (
          <p className="auth-switch">
            <Link to="/dang-nhap">← Về đăng nhập</Link>
          </p>
        )}
      </section>
    </main>
  );
}
