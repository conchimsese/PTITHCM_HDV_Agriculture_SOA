import type { RegisterRequest, VerificationChannel } from './auth';
export const normalizeLogin = (text: string) =>
  /^\+?\d[\d\s().+-]+$/.test(text.trim())
    ? text.replace(/[\s().-]/g, '').replace(/^\+84/, '0')
    : text.trim().toLowerCase();
export type RegistrationForm = {
  name: string;
  phone: string;
  email: string;
  verificationChannel?: VerificationChannel;
  password: string;
  confirmPassword: string;
  role: 'FARMER' | 'TRADER';
};
export const emptyRegistration: RegistrationForm = {
  name: '',
  phone: '',
  email: '',
  password: '',
  confirmPassword: '',
  role: 'FARMER',
};
export function registrationRequest(form: RegistrationForm): RegisterRequest {
  const rawPhone = form.phone.trim();
  const rawEmail = form.email.trim().toLowerCase();
  const phone = rawPhone ? normalizeLogin(rawPhone) : '';
  if (!form.name.trim()) throw new Error('Vui lòng nhập họ tên hoặc tên doanh nghiệp.');
  if (!phone && !rawEmail)
    throw new Error('Vui lòng nhập ít nhất số điện thoại hoặc địa chỉ email.');
  if (phone && !/^0[35789]\d{8}$/.test(phone))
    throw new Error('Số điện thoại không hợp lệ. Ví dụ: 0912345678.');
  if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail))
    throw new Error('Địa chỉ email không hợp lệ.');
  if (
    !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/s.test(form.password) ||
    new TextEncoder().encode(form.password).length > 72
  )
    throw new Error(
      'Mật khẩu cần 8 ký tự trở lên, có chữ hoa, chữ thường, số, ký tự đặc biệt và tối đa 72 byte.',
    );
  if (form.password !== form.confirmPassword) throw new Error('Mật khẩu nhập lại chưa khớp.');
  const verificationChannel: VerificationChannel =
    phone && rawEmail ? (form.verificationChannel ?? 'SMS') : phone ? 'SMS' : 'EMAIL';
  return {
    username: phone || rawEmail,
    ...(rawEmail ? { email: rawEmail } : {}),
    ...(phone ? { phone } : {}),
    verificationChannel,
    password: form.password,
    role: form.role,
    profile: {
      ...(phone ? { phone } : {}),
      ...(form.role === 'FARMER'
        ? { fullName: form.name.trim() }
        : { businessName: form.name.trim() }),
    },
  };
}
