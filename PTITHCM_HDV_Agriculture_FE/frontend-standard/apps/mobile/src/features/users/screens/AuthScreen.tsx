import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { colors, radius } from '@agri/design-tokens';
import { emptyRegistration, normalizeLogin, registrationRequest } from '@agri/contracts';
import { setTokenPair } from '@agri/api-client';
import { authApi } from '../../../shared/api/runtime';
import {
  Action,
  Banner,
  BrandMark,
  Field,
  RoleCard,
  Screen,
  SegmentedControl,
  ui,
  useReduceMotion,
} from '../../../shared/ui/Screen';
import { useSession } from '../hooks/useUsers';

const MODE_OPTIONS = [
  { label: 'Đăng nhập', value: 'login' as const },
  { label: 'Đăng ký', value: 'register' as const },
];
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

function passwordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: colors.border };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const labels = ['', 'Yếu', 'Trung bình', 'Khá', 'Mạnh'];
  const palette = [colors.border, '#C94040', '#D48C1C', '#2D8A56', '#166534'];
  return { score, label: labels[score], color: palette[score] };
}

function AmbientHero({ title }: { title: string }) {
  const reduced = useReduceMotion();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 4200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 4200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);

  const orb1Scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  const orb1Opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.22, 0.38] });
  const orb2Scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1.14, 0.96] });

  return (
    <View style={styles.heroCard}>
      <Animated.View
        pointerEvents="none"
        style={[styles.heroOrbGold, { opacity: orb1Opacity, transform: [{ scale: orb1Scale }] }]}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.heroOrbGreen, { transform: [{ scale: orb2Scale }] }]}
      />
      <View style={styles.heroTop}>
        <BrandMark size={34} />
        <Text style={styles.heroBrand}>Ruộng Lúa Việt</Text>
      </View>
      <Text style={styles.heroTitle}>{title}</Text>
    </View>
  );
}

function AuthStage({ direction, children }: { direction: 1 | -1; children: ReactNode }) {
  const reduced = useReduceMotion();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(reduced ? 0 : direction * 20)).current;

  useEffect(() => {
    if (reduced) {
      translateX.setValue(0);
      Animated.timing(opacity, { toValue: 1, duration: 140, useNativeDriver: true }).start();
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        easing: EASE_OUT,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 0,
        duration: 260,
        easing: EASE_OUT,
        useNativeDriver: true,
      }),
    ]).start();
  }, [direction, opacity, reduced, translateX]);

  return (
    <Animated.View style={{ gap: 14, opacity, transform: [{ translateX }] }}>
      {children}
    </Animated.View>
  );
}

function ShakeView({ trigger, children }: { trigger: number; children: ReactNode }) {
  const reduced = useReduceMotion();
  const x = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (trigger <= 0 || reduced) return;
    x.setValue(0);
    Animated.sequence([
      Animated.timing(x, { toValue: -7, duration: 48, useNativeDriver: true }),
      Animated.timing(x, { toValue: 7, duration: 56, useNativeDriver: true }),
      Animated.timing(x, { toValue: -4, duration: 52, useNativeDriver: true }),
      Animated.timing(x, { toValue: 3, duration: 48, useNativeDriver: true }),
      Animated.timing(x, { toValue: 0, duration: 44, useNativeDriver: true }),
    ]).start();
  }, [reduced, trigger, x]);

  return <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>;
}

function OtpSlots({
  value,
  onChangeText,
  editable,
}: {
  value: string;
  onChangeText: (next: string) => void;
  editable: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <View style={styles.otpWrap}>
      <Text style={ui.label}>Mã OTP</Text>
      <Pressable
        onPress={() => inputRef.current?.focus()}
        accessibilityRole="none"
        style={styles.otpRow}
      >
        {Array.from({ length: 6 }).map((_, idx) => {
          const digit = value[idx] ?? '';
          const active = focused && (idx === value.length || (idx === 5 && value.length === 6));
          return (
            <View
              key={idx}
              style={[
                styles.otpSlot,
                Boolean(digit) && styles.otpSlotFilled,
                active && styles.otpSlotActive,
              ]}
            >
              <Text style={[styles.otpDigit, ui.tabular]}>{digit}</Text>
            </View>
          );
        })}
        <TextInput
          ref={inputRef}
          accessibilityLabel="Mã OTP 6 chữ số"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          maxLength={6}
          editable={editable}
          value={value}
          onChangeText={(next) => onChangeText(next.replace(/\D/g, '').slice(0, 6))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.otpHiddenInput}
        />
      </Pressable>
      <Text style={ui.caption}>Hiệu lực 10 phút.</Text>
    </View>
  );
}

export function AuthScreen() {
  const session = useSession();
  const [mode, setMode] = useState<'login' | 'register' | 'verify' | 'forgot'>('login');
  const [direction, setDirection] = useState<1 | -1>(1);
  const [form, setForm] = useState({ ...emptyRegistration });
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');
  const [forgotDest, setForgotDest] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotPassword, setForgotPassword] = useState('');
  const [forgotConfirm, setForgotConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (session?.tokens) return <Redirect href="/tong-quan" />;

  const showError = (msg: string) => {
    setError(msg);
    setErrorKey((k) => k + 1);
  };

  const changeMode = (next: typeof mode) => {
    const order = { login: 0, register: 1, verify: 2, forgot: 3 } as const;
    setDirection(order[next] >= order[mode] ? 1 : -1);
    setMode(next);
    setError('');
    setNotice('');
    if (next === 'forgot') {
      setForgotStep('request');
      setForgotDest((prev) => prev || identifier.trim());
      setForgotOtp('');
      setForgotPassword('');
      setForgotConfirm('');
      setCooldown(0);
    }
    setForm((current) => ({ ...current, password: '', confirmPassword: '' }));
  };

  async function submit() {
    if (busy) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'register') {
        const request = registrationRequest(form);
        const result = await authApi.register(request);
        const dest = result.verificationDestination ?? request.phone ?? request.email ?? '';
        const isSms = (result.verificationChannel ?? request.verificationChannel) === 'SMS';
        const deliveryStatus = result.verificationStatus ?? result.verificationEmailStatus;
        setForm({ ...emptyRegistration, email: dest });
        setDirection(1);
        setMode('verify');
        setOtp('');
        setCooldown(deliveryStatus === 'FAILED' ? 0 : 60);
        setNotice(
          deliveryStatus === 'FAILED'
            ? `Đã tạo tài khoản. Chưa gửi được mã qua ${isSms ? 'SMS' : 'email'}, vui lòng gửi lại mã.`
            : `Mã OTP đã gửi ${isSms ? 'qua SMS' : 'đến email'}, có hiệu lực 10 phút.`,
        );
      } else if (mode === 'verify') {
        if (!/^[0-9]{6}$/.test(otp)) throw new Error('Vui lòng nhập đủ 6 chữ số OTP.');
        await authApi.verifyOtp(normalizeLogin(form.email), otp);
        changeMode('login');
        setNotice('Xác minh thành công. Bạn có thể đăng nhập.');
        setOtp('');
      } else if (mode === 'forgot') {
        const dest = normalizeLogin(forgotDest);
        if (forgotStep === 'request') {
          if (dest.length < 3) throw new Error('Vui lòng nhập số điện thoại hoặc email hợp lệ.');
          await authApi.forgotPassword(dest);
          setForgotDest(dest);
          setForgotStep('reset');
          setForgotOtp('');
          setCooldown(60);
          setNotice(
            'Nếu tài khoản tồn tại và đang hoạt động, mã OTP 6 số đã được gửi (hiệu lực 10 phút).',
          );
        } else {
          if (!/^[0-9]{6}$/.test(forgotOtp)) throw new Error('Vui lòng nhập đủ 6 chữ số OTP.');
          if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/s.test(forgotPassword)) {
            throw new Error('Mật khẩu mới cần ≥8 ký tự gồm chữ hoa, thường, số và ký tự đặc biệt.');
          }
          if (forgotPassword !== forgotConfirm) throw new Error('Mật khẩu nhập lại chưa khớp.');
          await authApi.resetPassword(dest, forgotOtp, forgotPassword);
          setIdentifier(dest);
          changeMode('login');
          setNotice('Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.');
        }
      } else {
        const username = normalizeLogin(identifier);
        if (username.length < 3 || !form.password)
          throw new Error('Vui lòng nhập tài khoản và mật khẩu.');
        setTokenPair(await authApi.login({ username, password: form.password }));
        setForm({ ...emptyRegistration });
        router.replace('/tong-quan');
      }
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Có lỗi xảy ra. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (busy || cooldown) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'forgot') {
        await authApi.forgotPassword(normalizeLogin(forgotDest));
        setCooldown(60);
        setNotice('Nếu tài khoản hợp lệ, mã OTP mới sẽ được gửi.');
      } else {
        await authApi.resendOtp(normalizeLogin(form.email));
        setCooldown(60);
        setNotice('Nếu thông tin liên hệ hợp lệ, mã OTP mới sẽ được gửi.');
      }
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Không gửi được OTP.');
    } finally {
      setBusy(false);
    }
  }

  const strength = passwordStrength(mode === 'forgot' ? forgotPassword : form.password);

  const passwordToggle = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
      hitSlop={10}
      onPress={() => setShow(!show)}
      style={({ pressed }) => [styles.toggleBtn, pressed && { opacity: 0.6 }]}
    >
      <Text style={styles.toggleText}>{show ? 'Ẩn' : 'Hiện'}</Text>
    </Pressable>
  );

  return (
    <Screen
      title={
        mode === 'register'
          ? 'Đăng ký'
          : mode === 'verify'
            ? 'Xác minh OTP'
            : mode === 'forgot'
              ? forgotStep === 'request'
                ? 'Quên mật khẩu'
                : 'Đặt lại mật khẩu'
              : 'Đăng nhập'
      }
      subtitle={
        mode === 'verify'
          ? 'Nhập mã 6 số gửi qua SMS hoặc email.'
          : mode === 'forgot'
            ? forgotStep === 'request'
              ? 'Nhập SĐT hoặc email đã đăng ký để nhận mã OTP 6 số.'
              : `Mã 6 số gửi đến ${forgotDest}`
            : undefined
      }
      backLabel={mode === 'verify' || mode === 'forgot' ? 'Đăng nhập' : undefined}
      onBack={mode === 'verify' || mode === 'forgot' ? () => changeMode('login') : undefined}
    >
      {mode !== 'verify' && mode !== 'forgot' && (
        <AmbientHero
          title={mode === 'register' ? 'Tạo tài khoản mới.' : 'Gieo kết nối. Gặt thành công.'}
        />
      )}

      {mode !== 'verify' && mode !== 'forgot' && (
        <SegmentedControl
          options={MODE_OPTIONS}
          value={mode}
          disabled={busy}
          onChange={(next) => changeMode(next)}
        />
      )}

      <View style={ui.card}>
        <AuthStage key={mode === 'forgot' ? `forgot-${forgotStep}` : mode} direction={direction}>
          {mode === 'forgot' ? (
            forgotStep === 'request' ? (
              <Field
                label="SĐT hoặc email"
                placeholder="0912345678 hoặc ban@gmail.com"
                autoCapitalize="none"
                autoCorrect={false}
                value={forgotDest}
                onChangeText={setForgotDest}
                maxLength={254}
                editable={!busy}
              />
            ) : (
              <>
                <OtpSlots value={forgotOtp} onChangeText={setForgotOtp} editable={!busy} />
                <Field
                  label="Mật khẩu mới"
                  placeholder="Tạo mật khẩu mới"
                  hint={!forgotPassword ? '≥8 ký tự: hoa, thường, số, ký tự đặc biệt' : undefined}
                  secureTextEntry={!show}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={forgotPassword}
                  onChangeText={setForgotPassword}
                  editable={!busy}
                  rightAction={passwordToggle}
                />
                {Boolean(forgotPassword) && (
                  <View style={styles.strengthRow}>
                    <View style={styles.strengthBars}>
                      {[1, 2, 3, 4].map((seg) => (
                        <View
                          key={seg}
                          style={[
                            styles.strengthBar,
                            strength.score >= seg && { backgroundColor: strength.color },
                          ]}
                        />
                      ))}
                    </View>
                    <Text style={[styles.strengthLabel, { color: strength.color }]}>
                      {strength.label}
                    </Text>
                  </View>
                )}
                <Field
                  label="Nhập lại mật khẩu mới"
                  placeholder="Xác nhận mật khẩu mới"
                  secureTextEntry={!show}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={forgotConfirm}
                  onChangeText={setForgotConfirm}
                  editable={!busy}
                />
              </>
            )
          ) : (
            <>
              {mode === 'register' && (
                <>
                  <View style={styles.roleGroup}>
                    <Text style={ui.label}>Vai trò</Text>
                    <View style={styles.roleRow}>
                      <RoleCard
                        title="Nhà nông"
                        description="Quản lý & bán lúa"
                        selected={form.role === 'FARMER'}
                        disabled={busy}
                        onPress={() => setForm({ ...form, role: 'FARMER' })}
                      />
                      <RoleCard
                        title="Thương lái"
                        description="Tìm nguồn & báo giá"
                        selected={form.role === 'TRADER'}
                        disabled={busy}
                        onPress={() => setForm({ ...form, role: 'TRADER' })}
                      />
                    </View>
                  </View>
                  <Field
                    label="Họ tên"
                    placeholder="Nguyễn Văn An"
                    value={form.name}
                    onChangeText={(name) => setForm({ ...form, name })}
                    maxLength={150}
                    editable={!busy}
                  />
                  <Field
                    label="SĐT"
                    placeholder="0912345678"
                    keyboardType="phone-pad"
                    numeric
                    value={form.phone}
                    onChangeText={(phone) => setForm({ ...form, phone })}
                    maxLength={20}
                    editable={!busy}
                  />
                </>
              )}

              {mode !== 'login' ? (
                <Field
                  label={mode === 'verify' ? 'SĐT hoặc email' : 'Email'}
                  placeholder={
                    mode === 'verify' ? '0912345678 hoặc ban@gmail.com' : 'ban@gmail.com'
                  }
                  keyboardType={mode === 'verify' ? 'default' : 'email-address'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={form.email}
                  onChangeText={(email) => setForm({ ...form, email })}
                  maxLength={254}
                  editable={!busy}
                />
              ) : (
                <Field
                  label="Tài khoản"
                  placeholder="SĐT, tên đăng nhập hoặc email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={identifier}
                  onChangeText={setIdentifier}
                  editable={!busy}
                  maxLength={100}
                />
              )}

              {mode === 'verify' ? (
                <OtpSlots value={otp} onChangeText={setOtp} editable={!busy} />
              ) : (
                <>
                  <Field
                    label="Mật khẩu"
                    placeholder="Nhập mật khẩu"
                    hint={
                      mode === 'register' && !form.password
                        ? '≥8 ký tự: hoa, thường, số, ký tự đặc biệt'
                        : undefined
                    }
                    secureTextEntry={!show}
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={form.password}
                    onChangeText={(password) => setForm({ ...form, password })}
                    editable={!busy}
                    rightAction={passwordToggle}
                  />
                  {mode === 'login' && (
                    <View style={styles.forgotRow}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        hitSlop={8}
                        onPress={() => changeMode('forgot')}
                        style={({ pressed }) => [styles.forgotBtn, pressed && { opacity: 0.6 }]}
                      >
                        <Text style={styles.forgotText}>Quên mật khẩu?</Text>
                      </Pressable>
                    </View>
                  )}
                  {mode === 'register' && Boolean(form.password) && (
                    <View style={styles.strengthRow}>
                      <View style={styles.strengthBars}>
                        {[1, 2, 3, 4].map((seg) => (
                          <View
                            key={seg}
                            style={[
                              styles.strengthBar,
                              strength.score >= seg && { backgroundColor: strength.color },
                            ]}
                          />
                        ))}
                      </View>
                      <Text style={[styles.strengthLabel, { color: strength.color }]}>
                        {strength.label}
                      </Text>
                    </View>
                  )}
                  {mode === 'register' && (
                    <Field
                      label="Nhập lại mật khẩu"
                      placeholder="Xác nhận mật khẩu"
                      secureTextEntry={!show}
                      autoCapitalize="none"
                      autoCorrect={false}
                      value={form.confirmPassword}
                      onChangeText={(confirmPassword) => setForm({ ...form, confirmPassword })}
                      editable={!busy}
                    />
                  )}
                </>
              )}
            </>
          )}

          {error ? (
            <ShakeView trigger={errorKey}>
              <Banner message={error} tone="error" />
            </ShakeView>
          ) : null}
          {notice ? <Banner message={notice} tone="success" /> : null}

          <Action
            title={
              busy
                ? 'Đang xử lý…'
                : mode === 'register'
                  ? 'Tạo tài khoản'
                  : mode === 'verify'
                    ? 'Xác minh'
                    : mode === 'forgot'
                      ? forgotStep === 'request'
                        ? 'Gửi mã OTP'
                        : 'Đặt lại mật khẩu'
                      : 'Đăng nhập'
            }
            busy={busy}
            onPress={() => void submit()}
          />

          {mode === 'verify' ? (
            <Action
              title={cooldown ? `Gửi lại (${cooldown}s)` : 'Gửi lại OTP'}
              secondary
              disabled={busy || cooldown > 0}
              onPress={() => void resend()}
            />
          ) : mode === 'forgot' ? (
            forgotStep === 'reset' ? (
              <>
                <Action
                  title={cooldown ? `Gửi lại (${cooldown}s)` : 'Gửi lại OTP'}
                  secondary
                  disabled={busy || cooldown > 0}
                  onPress={() => void resend()}
                />
                <Action
                  title="Đổi SĐT hoặc email"
                  ghost
                  compact
                  disabled={busy}
                  onPress={() => {
                    setForgotStep('request');
                    setError('');
                    setNotice('');
                  }}
                />
              </>
            ) : null
          ) : (
            <Action
              title="Xác minh OTP"
              ghost
              compact
              disabled={busy}
              onPress={() => changeMode('verify')}
            />
          )}
        </AuthStage>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: colors.brand900,
    borderRadius: radius.card + 2,
    padding: 20,
    gap: 12,
  },
  heroOrbGold: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    top: -65,
    right: -45,
    backgroundColor: '#E7C86A',
  },
  heroOrbGreen: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    bottom: -75,
    left: -35,
    backgroundColor: '#2D8A56',
    opacity: 0.35,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroBrand: { color: '#F0D384', fontSize: 13.5, fontWeight: '700', letterSpacing: 0.2 },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  roleGroup: { gap: 4 },
  roleRow: { flexDirection: 'row', gap: 10 },
  toggleBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  toggleText: { fontSize: 13, fontWeight: '600', color: colors.brand700 },
  forgotRow: { alignItems: 'flex-end', marginTop: -8, marginBottom: -4 },
  forgotBtn: { paddingHorizontal: 8, paddingVertical: 6, minHeight: 40, justifyContent: 'center' },
  forgotText: { fontSize: 13, fontWeight: '600', color: colors.brand700 },
  strengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: -6,
  },
  strengthBars: { flex: 1, flexDirection: 'row', gap: 5 },
  strengthBar: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surfaceSubtle,
  },
  strengthLabel: { fontSize: 12, fontWeight: '700', minWidth: 68, textAlign: 'right' },
  otpWrap: { gap: 8 },
  otpRow: { position: 'relative', flexDirection: 'row', gap: 8 },
  otpSlot: {
    flex: 1,
    height: 52,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderColor: colors.inputBorder,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpSlotFilled: {
    backgroundColor: colors.brandSoft,
    borderColor: colors.brandBorder,
  },
  otpSlotActive: {
    borderColor: colors.brand700,
    borderWidth: 2,
  },
  otpDigit: { fontSize: 22, fontWeight: '700', color: colors.brand900 },
  otpHiddenInput: {
    position: 'absolute',
    inset: 0,
    opacity: 0.01,
  },
});
