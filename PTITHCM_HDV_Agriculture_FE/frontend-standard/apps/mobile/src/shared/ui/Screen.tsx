import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, shadows, spacing } from '@agri/design-tokens';
import { useSafeAreaEdges } from '../layouts/MobileTabBar';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const STAGGER_DELAYS = [0, 35, 65, 90, 115, 135] as const;

export function useReduceMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduced(enabled);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    paddingHorizontal: spacing.xl - 4,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
    flexGrow: 1,
  },
  brand: {
    color: colors.brand900,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  title: {
    fontSize: 25,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: colors.brand900,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: colors.ink,
  },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  caption: { color: colors.muted, fontSize: 12.5, lineHeight: 18 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg + 2,
    gap: spacing.md + 2,
    ...shadows.card,
  },
  label: { color: colors.ink, fontWeight: '600', fontSize: 13.5, marginBottom: 6 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.control,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    backgroundColor: colors.card,
    fontSize: 15,
  },
  inputFocused: {
    borderColor: colors.brand700,
    borderWidth: 1.5,
  },
  button: {
    minHeight: 48,
    borderRadius: radius.control,
    backgroundColor: colors.brand700,
    paddingHorizontal: 18,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonCompact: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.control - 2,
  },
  buttonText: { color: colors.card, fontWeight: '600', fontSize: 14.5 },
  buttonTextCompact: { fontSize: 13.5 },
  secondary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.inputBorder,
  },
  secondaryText: { color: colors.brand900 },
  ghost: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 8,
  },
  ghostText: { color: colors.brand700, fontWeight: '600' },
  danger: { backgroundColor: colors.danger, borderWidth: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  flex: { flex: 1 },
  error: {
    color: '#8C2626',
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.control,
    fontSize: 13.5,
    lineHeight: 20,
  },
  success: {
    color: colors.brand900,
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.control,
    fontSize: 13.5,
    lineHeight: 20,
  },
  badge: {
    color: colors.brand900,
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    fontSize: 12,
    fontWeight: '600',
    overflow: 'hidden',
    alignSelf: 'flex-start',
  },
  tabular: { fontVariant: ['tabular-nums'] },
  divider: { height: 1, backgroundColor: colors.hairline },
});

function usePressScale(target = 0.97) {
  const scale = useRef(new Animated.Value(1)).current;
  const onPressIn = () => {
    Animated.timing(scale, {
      toValue: target,
      duration: 100,
      easing: EASE_OUT,
      useNativeDriver: true,
    }).start();
  };
  const onPressOut = () => {
    Animated.timing(scale, {
      toValue: 1,
      duration: 160,
      easing: EASE_OUT,
      useNativeDriver: true,
    }).start();
  };
  return { scale, onPressIn, onPressOut };
}

export function FadeSlideIn({
  children,
  delay = 0,
  offset = 10,
  style,
}: {
  children: ReactNode;
  delay?: number;
  offset?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReduceMotion();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(reduced ? 0 : offset)).current;

  useEffect(() => {
    if (reduced) {
      translateY.setValue(0);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }).start();
      return;
    }
    const clampedDelay = Math.min(Math.max(delay, 0), 180);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 240,
        delay: clampedDelay,
        easing: EASE_OUT,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 260,
        delay: clampedDelay,
        easing: EASE_OUT,
        useNativeDriver: true,
      }),
    ]).start();
  }, [delay, opacity, reduced, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

export function PressableCard({
  children,
  onPress,
  index,
  accessibilityLabel,
  style,
}: {
  children: ReactNode;
  onPress: () => void;
  index?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const press = usePressScale(0.98);
  const delay =
    index !== undefined ? STAGGER_DELAYS[Math.min(index, STAGGER_DELAYS.length - 1)] : 0;
  const card = (
    <Animated.View style={{ transform: [{ scale: press.scale }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        pressRetentionOffset={{ top: 10, bottom: 10, left: 10, right: 10 }}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
  return index !== undefined ? (
    <FadeSlideIn delay={delay} offset={8}>
      {card}
    </FadeSlideIn>
  ) : (
    card
  );
}

export function BrandMark({ size = 32 }: { size?: number }) {
  const leafW = Math.round(size * 0.28);
  const leafH = Math.round(size * 0.16);
  const stemH = Math.round(size * 0.5);
  return (
    <View
      style={[
        styles.brandMark,
        { width: size, height: size, borderRadius: Math.round(size * 0.28) },
      ]}
      accessibilityElementsHidden
    >
      <View style={[styles.stem, { height: stemH }]} />
      <View
        style={[
          styles.leafLeft,
          { width: leafW, height: leafH, left: size * 0.24, top: size * 0.36 },
        ]}
      />
      <View
        style={[
          styles.leafRight,
          { width: leafW, height: leafH, right: size * 0.24, top: size * 0.26 },
        ]}
      />
    </View>
  );
}

export function BrandHeader({
  backLabel,
  onBack,
  rightSlot,
}: {
  backLabel?: string;
  onBack?: () => void;
  rightSlot?: ReactNode;
}) {
  const press = usePressScale(0.96);
  return (
    <View style={styles.header}>
      {backLabel && onBack ? (
        <Animated.View style={{ transform: [{ scale: press.scale }] }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Quay lại ${backLabel}`}
            onPress={onBack}
            onPressIn={press.onPressIn}
            onPressOut={press.onPressOut}
            hitSlop={8}
            pressRetentionOffset={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.backPill}
          >
            <View style={styles.chevronLeft} accessibilityElementsHidden />
            <Text style={styles.backText}>{backLabel}</Text>
          </Pressable>
        </Animated.View>
      ) : (
        <View style={styles.brandRow}>
          <BrandMark size={30} />
          <Text style={ui.brand}>Ruộng Lúa Việt</Text>
        </View>
      )}
      {rightSlot}
    </View>
  );
}

export function Screen({
  title,
  subtitle,
  backLabel,
  onBack,
  headerRight,
  refreshing,
  onRefresh,
  children,
}: {
  title: string;
  subtitle?: string;
  backLabel?: string;
  onBack?: () => void;
  headerRight?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  children: ReactNode;
}) {
  const edges = useSafeAreaEdges();
  return (
    <SafeAreaView style={ui.screen} edges={edges}>
      <KeyboardAvoidingView style={ui.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={ui.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={Boolean(refreshing)}
                onRefresh={onRefresh}
                tintColor={colors.brand700}
                colors={[colors.brand700]}
              />
            ) : undefined
          }
        >
          <BrandHeader backLabel={backLabel} onBack={onBack} rightSlot={headerRight} />
          <FadeSlideIn offset={8} style={styles.body}>
            <View style={styles.headingBlock}>
              <Text style={ui.title} accessibilityRole="header">
                {title}
              </Text>
              {subtitle && <Text style={ui.subtitle}>{subtitle}</Text>}
            </View>
            {children}
          </FadeSlideIn>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Action({
  title,
  onPress,
  disabled = false,
  secondary = false,
  danger = false,
  ghost = false,
  compact = false,
  busy = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  danger?: boolean;
  ghost?: boolean;
  compact?: boolean;
  busy?: boolean;
}) {
  const press = usePressScale(0.97);
  const isDisabled = disabled || busy;
  return (
    <Animated.View style={{ transform: [{ scale: press.scale }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isDisabled, busy }}
        accessibilityLabel={title}
        disabled={isDisabled}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        hitSlop={compact ? 6 : 2}
        pressRetentionOffset={{ top: 12, bottom: 12, left: 12, right: 12 }}
        style={[
          ui.button,
          compact && ui.buttonCompact,
          secondary && ui.secondary,
          ghost && ui.ghost,
          danger && ui.danger,
          isDisabled && styles.disabled,
        ]}
      >
        <View style={styles.actionInner}>
          {busy && (
            <ActivityIndicator
              size="small"
              color={secondary || ghost ? colors.brand700 : colors.card}
            />
          )}
          <Text
            style={[
              ui.buttonText,
              compact && ui.buttonTextCompact,
              secondary && ui.secondaryText,
              ghost && ui.ghostText,
            ]}
          >
            {title}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export function Field({
  label,
  hint,
  rightAction,
  numeric = false,
  style,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & {
  label: string;
  hint?: string;
  rightAction?: ReactNode;
  numeric?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <Text style={ui.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor="#6B7D72"
          selectionColor={colors.brand700}
          style={[
            ui.input,
            focused && ui.inputFocused,
            rightAction ? styles.inputWithRight : undefined,
            numeric ? ui.tabular : undefined,
            style,
          ]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...props}
        />
        {rightAction && <View style={styles.inputRight}>{rightAction}</View>}
      </View>
      {hint && <Text style={ui.caption}>{hint}</Text>}
    </View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
}: {
  options: readonly { label: string; value: T }[];
  value: T;
  onChange: (next: T) => void;
  disabled?: boolean;
}) {
  const reduced = useReduceMotion();
  const [trackWidth, setTrackWidth] = useState(0);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const segWidth = trackWidth > 8 ? (trackWidth - 8) / options.length : 0;
  const translateX = useRef(new Animated.Value(0)).current;
  const initialized = useRef(false);

  useEffect(() => {
    if (segWidth <= 0) return;
    const toValue = activeIndex * segWidth;
    if (!initialized.current || reduced) {
      translateX.setValue(toValue);
      initialized.current = true;
      return;
    }
    Animated.spring(translateX, {
      toValue,
      damping: 22,
      stiffness: 260,
      mass: 0.85,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, reduced, segWidth, translateX]);

  const onLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  };

  return (
    <View style={styles.segmented} accessibilityRole="tablist" onLayout={onLayout}>
      {segWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[styles.segmentIndicator, { width: segWidth, transform: [{ translateX }] }]}
        />
      )}
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [styles.segment, pressed && !active && styles.segmentPressed]}
          >
            <Text
              numberOfLines={1}
              style={[styles.segmentText, active && styles.segmentTextActive]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FilterChip({
  label,
  active,
  onPress,
  disabled = false,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const press = usePressScale(0.96);
  return (
    <Animated.View style={{ transform: [{ scale: press.scale }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active, disabled }}
        disabled={disabled}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
        style={[styles.chip, active && styles.chipActive, disabled && styles.disabled]}
      >
        <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function RoleCard({
  title,
  description,
  selected,
  disabled = false,
  onPress,
}: {
  title: string;
  description: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const press = usePressScale(0.97);
  return (
    <Animated.View style={[ui.flex, { transform: [{ scale: press.scale }] }]}>
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: selected, disabled }}
        disabled={disabled}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        style={[styles.roleCard, selected && styles.roleCardSelected, disabled && styles.disabled]}
      >
        <View style={styles.roleCardTop}>
          <Text style={[styles.roleTitle, selected && styles.roleTitleSelected]}>{title}</Text>
          <View style={[styles.radioDot, selected && styles.radioDotSelected]}>
            {selected && <View style={styles.radioInner} />}
          </View>
        </View>
        <Text style={styles.roleDesc}>{description}</Text>
      </Pressable>
    </Animated.View>
  );
}

export type BadgeTone = 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const badgePalette: Record<BadgeTone, { bg: string; border: string; ink: string; dot: string }> = {
  brand: {
    bg: colors.brandSoft,
    border: colors.brandBorder,
    ink: colors.brand900,
    dot: colors.brand700,
  },
  success: { bg: '#EAF5EC', border: '#C1DFC8', ink: '#144D2D', dot: '#1E7A44' },
  warning: {
    bg: colors.warningSoft,
    border: colors.warningBorder,
    ink: colors.warning,
    dot: colors.harvest,
  },
  danger: {
    bg: colors.dangerSoft,
    border: colors.dangerBorder,
    ink: '#8C2626',
    dot: colors.danger,
  },
  info: { bg: colors.infoSoft, border: colors.infoBorder, ink: colors.info, dot: colors.info },
  neutral: {
    bg: colors.surfaceSubtle,
    border: colors.border,
    ink: colors.inkSecondary,
    dot: colors.muted,
  },
};

export function StatusBadge({
  label,
  tone = 'brand',
  dot = false,
}: {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
}) {
  const pal = badgePalette[tone];
  return (
    <View style={[styles.statusBadge, { backgroundColor: pal.bg, borderColor: pal.border }]}>
      {dot && <View style={[styles.statusDot, { backgroundColor: pal.dot }]} />}
      <Text style={[styles.statusBadgeText, { color: pal.ink }]}>{label}</Text>
    </View>
  );
}

export function Banner({
  message,
  tone = 'info',
}: {
  message: string;
  tone?: 'error' | 'success' | 'info';
}) {
  const style =
    tone === 'error'
      ? styles.bannerError
      : tone === 'success'
        ? styles.bannerSuccess
        : styles.bannerInfo;
  const textStyle =
    tone === 'error'
      ? styles.bannerErrorText
      : tone === 'success'
        ? styles.bannerSuccessText
        : styles.bannerInfoText;
  return (
    <FadeSlideIn offset={4}>
      <View
        accessibilityRole={tone === 'error' ? 'alert' : undefined}
        accessibilityLiveRegion={tone === 'success' ? 'polite' : undefined}
        style={[styles.banner, style]}
      >
        <Text style={[styles.bannerText, textStyle]}>{message}</Text>
      </View>
    </FadeSlideIn>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={[ui.card, styles.emptyCard]}>
      <Text style={ui.sectionTitle}>{title}</Text>
      <Text style={[ui.subtitle, styles.emptyText]}>{description}</Text>
      {actionLabel && onAction && (
        <Action title={actionLabel} onPress={onAction} secondary compact />
      )}
    </View>
  );
}

export function Loading({ label = 'Đang tải…' }: { label?: string }) {
  return (
    <View style={[ui.card, styles.loadingCard]}>
      <ActivityIndicator color={colors.brand700} />
      <Text style={ui.subtitle}>{label}</Text>
    </View>
  );
}

export function Failure({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={ui.card}>
      <Banner message={error.message} tone="error" />
      <Action title="Thử lại" onPress={retry} secondary />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 40,
  },
  body: { gap: spacing.lg },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: {
    backgroundColor: colors.brand900,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  stem: {
    width: 2,
    borderRadius: 1,
    backgroundColor: '#E7C86A',
  },
  leafLeft: {
    position: 'absolute',
    backgroundColor: '#E7C86A',
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
    transform: [{ rotate: '28deg' }],
  },
  leafRight: {
    position: 'absolute',
    backgroundColor: '#E7C86A',
    borderTopLeftRadius: 8,
    borderBottomRightRadius: 8,
    transform: [{ rotate: '-28deg' }],
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chevronLeft: {
    width: 8,
    height: 8,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderColor: colors.brand900,
    transform: [{ rotate: '45deg' }, { translateX: 1 }],
  },
  backText: { fontSize: 13.5, fontWeight: '600', color: colors.brand900 },
  headingBlock: { gap: 4 },
  disabled: { opacity: 0.55 },
  actionInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldWrap: { gap: 2 },
  inputRow: { position: 'relative', justifyContent: 'center' },
  inputWithRight: { paddingRight: 64 },
  inputRight: { position: 'absolute', right: 8, top: 0, bottom: 0, justifyContent: 'center' },
  segmented: {
    position: 'relative',
    flexDirection: 'row',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    padding: 4,
  },
  segmentIndicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: radius.sm + 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.brandBorder,
    elevation: 0,
    zIndex: 0,
  },
  segment: {
    flex: 1,
    zIndex: 1,
    minHeight: 40,
    borderRadius: radius.sm + 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  segmentPressed: { opacity: 0.72 },
  segmentText: { fontSize: 13.5, fontWeight: '600', color: colors.muted },
  segmentTextActive: { color: colors.brand900, fontWeight: '700' },
  chip: {
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipActive: {
    backgroundColor: colors.brand900,
    borderColor: colors.brand900,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.inkSecondary },
  chipTextActive: { color: colors.card },
  roleCard: {
    padding: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    backgroundColor: colors.card,
    gap: 4,
    minHeight: 72,
    justifyContent: 'center',
  },
  roleCardSelected: {
    backgroundColor: colors.brandSoft,
    borderColor: colors.brand700,
    borderWidth: 1.5,
  },
  roleCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  roleTitle: { fontSize: 14.5, fontWeight: '700', color: colors.ink },
  roleTitleSelected: { color: colors.brand900 },
  roleDesc: { fontSize: 12, lineHeight: 16, color: colors.muted },
  radioDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.inputBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  radioDotSelected: { borderColor: colors.brand700 },
  radioInner: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: colors.brand700 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusBadgeText: { fontSize: 12, fontWeight: '600' },
  banner: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.control,
    borderWidth: 1,
  },
  bannerError: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder },
  bannerSuccess: { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
  bannerInfo: { backgroundColor: colors.infoSoft, borderColor: colors.infoBorder },
  bannerText: { fontSize: 13.5, lineHeight: 20, fontWeight: '500' },
  bannerErrorText: { color: '#8C2626' },
  bannerSuccessText: { color: colors.brand900 },
  bannerInfoText: { color: colors.info },
  emptyCard: { alignItems: 'center', paddingVertical: spacing.xxl - 4 },
  emptyText: { textAlign: 'center', maxWidth: 280 },
  loadingCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
