import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, shadows } from '@agri/design-tokens';
import type { Role } from '@agri/contracts';
import { useSession } from '../../features/users/hooks/useUsers';
import { useUnreadChatCount } from '../../features/chat/hooks/useChat';
import { useUnreadCount } from '../../features/notifications/hooks/useNotifications';

export type TabIconName =
  'home' | 'leaf' | 'bag' | 'store' | 'tag' | 'chat' | 'users' | 'shield' | 'bell' | 'user';

type TabItem = {
  key: string;
  label: string;
  href: string;
  icon: TabIconName;
  match: readonly string[];
  badge?: 'chat' | 'notifications';
};

export const TOP_LEVEL_TAB_ROUTES = new Set<string>([
  '/tong-quan',
  '/ruong-vu',
  '/nhat-ky',
  '/chi-phi',
  '/bai-dang',
  '/thi-truong',
  '/bao-gia',
  '/chat',
  '/thanh-toan',
  '/thong-bao',
  '/tai-khoan',
  '/quan-ly-tai-khoan',
]);

const TABS_BY_ROLE: Record<Role, readonly TabItem[]> = {
  FARMER: [
    { key: 'home', label: 'Tổng quan', href: '/tong-quan', icon: 'home', match: ['/tong-quan'] },
    {
      key: 'farming',
      label: 'Ruộng lúa',
      href: '/ruong-vu',
      icon: 'leaf',
      match: ['/ruong-vu', '/nhat-ky', '/chi-phi'],
    },
    {
      key: 'listings',
      label: 'Bán lúa',
      href: '/bai-dang',
      icon: 'bag',
      match: ['/bai-dang', '/bao-gia'],
    },
    {
      key: 'chat',
      label: 'Tin nhắn',
      href: '/chat',
      icon: 'chat',
      match: ['/chat'],
      badge: 'chat',
    },
    {
      key: 'profile',
      label: 'Hồ sơ',
      href: '/tai-khoan',
      icon: 'user',
      match: ['/tai-khoan', '/thong-bao', '/thanh-toan'],
    },
  ],
  TRADER: [
    { key: 'home', label: 'Tổng quan', href: '/tong-quan', icon: 'home', match: ['/tong-quan'] },
    {
      key: 'market',
      label: 'Thị trường',
      href: '/thi-truong',
      icon: 'store',
      match: ['/thi-truong'],
    },
    { key: 'offers', label: 'Báo giá', href: '/bao-gia', icon: 'tag', match: ['/bao-gia'] },
    {
      key: 'chat',
      label: 'Tin nhắn',
      href: '/chat',
      icon: 'chat',
      match: ['/chat'],
      badge: 'chat',
    },
    {
      key: 'profile',
      label: 'Hồ sơ',
      href: '/tai-khoan',
      icon: 'user',
      match: ['/tai-khoan', '/thong-bao', '/thanh-toan'],
    },
  ],
  ADMIN: [
    { key: 'home', label: 'Tổng quan', href: '/tong-quan', icon: 'home', match: ['/tong-quan'] },
    {
      key: 'accounts',
      label: 'Tài khoản',
      href: '/quan-ly-tai-khoan',
      icon: 'users',
      match: ['/quan-ly-tai-khoan'],
    },
    {
      key: 'disputes',
      label: 'Tranh chấp',
      href: '/thanh-toan',
      icon: 'shield',
      match: ['/thanh-toan'],
    },
    {
      key: 'notifications',
      label: 'Thông báo',
      href: '/thong-bao',
      icon: 'bell',
      match: ['/thong-bao'],
      badge: 'notifications',
    },
    { key: 'profile', label: 'Hồ sơ', href: '/tai-khoan', icon: 'user', match: ['/tai-khoan'] },
  ],
};

function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1);
  return pathname;
}

export function isTabBarVisible(pathname: string, authenticated: boolean): boolean {
  if (!authenticated) return false;
  return TOP_LEVEL_TAB_ROUTES.has(normalizePath(pathname));
}

export function useSafeAreaEdges(): readonly ('top' | 'bottom' | 'left' | 'right')[] {
  const pathname = usePathname();
  const session = useSession();
  const tabVisible = isTabBarVisible(pathname, Boolean(session?.tokens));
  return tabVisible ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right'];
}

export function TabGlyph({
  name,
  color,
  size = 20,
}: {
  name: TabIconName;
  color: string;
  size?: number;
}) {
  const s = size;
  const stroke = 1.8;
  switch (name) {
    case 'home':
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.56,
              height: s * 0.56,
              borderTopWidth: stroke,
              borderLeftWidth: stroke,
              borderColor: color,
              transform: [{ rotate: '45deg' }, { translateY: s * 0.14 }],
              position: 'absolute',
              top: s * 0.08,
            }}
          />
          <View
            style={{
              width: s * 0.58,
              height: s * 0.44,
              borderWidth: stroke,
              borderTopWidth: 0,
              borderBottomLeftRadius: 2,
              borderBottomRightRadius: 2,
              borderColor: color,
              position: 'absolute',
              bottom: s * 0.1,
            }}
          />
        </View>
      );
    case 'leaf':
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.64,
              height: s * 0.64,
              borderWidth: stroke,
              borderColor: color,
              borderTopLeftRadius: s * 0.5,
              borderBottomRightRadius: s * 0.5,
              borderTopRightRadius: 2,
              borderBottomLeftRadius: s * 0.5,
              transform: [{ rotate: '45deg' }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              width: stroke,
              height: s * 0.5,
              backgroundColor: color,
              transform: [{ rotate: '45deg' }],
            }}
          />
        </View>
      );
    case 'bag':
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.42,
              height: s * 0.24,
              borderWidth: stroke,
              borderBottomWidth: 0,
              borderTopLeftRadius: s * 0.21,
              borderTopRightRadius: s * 0.21,
              borderColor: color,
              position: 'absolute',
              top: s * 0.1,
            }}
          />
          <View
            style={{
              width: s * 0.72,
              height: s * 0.56,
              borderWidth: stroke,
              borderRadius: 3,
              borderColor: color,
              position: 'absolute',
              bottom: s * 0.12,
            }}
          />
        </View>
      );
    case 'store':
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.82,
              height: s * 0.26,
              borderWidth: stroke,
              borderTopLeftRadius: 3,
              borderTopRightRadius: 3,
              borderColor: color,
              position: 'absolute',
              top: s * 0.14,
            }}
          />
          <View
            style={{
              width: s * 0.68,
              height: s * 0.42,
              borderWidth: stroke,
              borderTopWidth: 0,
              borderBottomLeftRadius: 2,
              borderBottomRightRadius: 2,
              borderColor: color,
              position: 'absolute',
              bottom: s * 0.16,
            }}
          />
        </View>
      );
    case 'tag':
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.72,
              height: s * 0.52,
              borderWidth: stroke,
              borderRadius: 3,
              borderColor: color,
              transform: [{ rotate: '-25deg' }],
              justifyContent: 'center',
              paddingLeft: s * 0.12,
            }}
          >
            <View
              style={{
                width: 3,
                height: 3,
                borderRadius: 1.5,
                backgroundColor: color,
              }}
            />
          </View>
        </View>
      );
    case 'chat':
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.78,
              height: s * 0.58,
              borderWidth: stroke,
              borderRadius: 5,
              borderColor: color,
              position: 'absolute',
              top: s * 0.14,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 2.5,
            }}
          >
            <View style={{ width: 2.2, height: 2.2, borderRadius: 1.1, backgroundColor: color }} />
            <View style={{ width: 2.2, height: 2.2, borderRadius: 1.1, backgroundColor: color }} />
            <View style={{ width: 2.2, height: 2.2, borderRadius: 1.1, backgroundColor: color }} />
          </View>
          <View
            style={{
              width: s * 0.22,
              height: s * 0.22,
              borderRightWidth: stroke,
              borderBottomWidth: stroke,
              borderColor: color,
              backgroundColor: colors.card,
              position: 'absolute',
              bottom: s * 0.18,
              left: s * 0.24,
              transform: [{ rotate: '45deg' }],
            }}
          />
        </View>
      );
    case 'users':
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.34,
              height: s * 0.34,
              borderRadius: s * 0.17,
              borderWidth: stroke,
              borderColor: color,
              position: 'absolute',
              top: s * 0.14,
              left: s * 0.18,
            }}
          />
          <View
            style={{
              width: s * 0.54,
              height: s * 0.28,
              borderWidth: stroke,
              borderBottomWidth: 0,
              borderTopLeftRadius: s * 0.27,
              borderTopRightRadius: s * 0.27,
              borderColor: color,
              position: 'absolute',
              bottom: s * 0.14,
              left: s * 0.08,
            }}
          />
          <View
            style={{
              width: s * 0.24,
              height: s * 0.24,
              borderRadius: s * 0.12,
              borderWidth: stroke,
              borderColor: color,
              position: 'absolute',
              top: s * 0.22,
              right: s * 0.14,
            }}
          />
        </View>
      );
    case 'shield':
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.66,
              height: s * 0.76,
              borderWidth: stroke,
              borderColor: color,
              borderTopLeftRadius: 3,
              borderTopRightRadius: 3,
              borderBottomLeftRadius: s * 0.38,
              borderBottomRightRadius: s * 0.38,
            }}
          />
        </View>
      );
    case 'bell':
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.58,
              height: s * 0.54,
              borderWidth: stroke,
              borderColor: color,
              borderTopLeftRadius: s * 0.29,
              borderTopRightRadius: s * 0.29,
              borderBottomLeftRadius: 2,
              borderBottomRightRadius: 2,
              position: 'absolute',
              top: s * 0.14,
            }}
          />
          <View
            style={{
              width: s * 0.74,
              height: stroke,
              backgroundColor: color,
              position: 'absolute',
              bottom: s * 0.28,
              borderRadius: 1,
            }}
          />
          <View
            style={{
              width: s * 0.2,
              height: s * 0.12,
              borderBottomLeftRadius: s * 0.1,
              borderBottomRightRadius: s * 0.1,
              backgroundColor: color,
              position: 'absolute',
              bottom: s * 0.12,
            }}
          />
        </View>
      );
    case 'user':
    default:
      return (
        <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: s * 0.36,
              height: s * 0.36,
              borderRadius: s * 0.18,
              borderWidth: stroke,
              borderColor: color,
              position: 'absolute',
              top: s * 0.12,
            }}
          />
          <View
            style={{
              width: s * 0.68,
              height: s * 0.32,
              borderWidth: stroke,
              borderBottomWidth: 0,
              borderTopLeftRadius: s * 0.34,
              borderTopRightRadius: s * 0.34,
              borderColor: color,
              position: 'absolute',
              bottom: s * 0.12,
            }}
          />
        </View>
      );
  }
}

export function MobileTabBar() {
  const pathname = usePathname();
  const session = useSession();
  const insets = useSafeAreaInsets();
  const chatBadge = useUnreadChatCount();
  const notifBadge = useUnreadCount();

  if (!session?.tokens || !isTabBarVisible(pathname, true)) return null;

  const normalized = normalizePath(pathname);
  const tabs = TABS_BY_ROLE[session.role] ?? TABS_BY_ROLE.FARMER;
  const unreadChat = chatBadge.count;
  const unreadNotif = notifBadge.data?.count ?? 0;

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}
    >
      {tabs.map((tab) => {
        const active = tab.match.includes(normalized);
        const badgeCount =
          tab.badge === 'chat' ? unreadChat : tab.badge === 'notifications' ? unreadNotif : 0;
        const iconColor = active ? colors.brand900 : colors.muted;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={badgeCount > 0 ? `${tab.label}, ${badgeCount} chưa đọc` : tab.label}
            onPress={() => {
              if (normalized !== tab.href) router.replace(tab.href);
            }}
            style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
          >
            <View style={[styles.iconWrap, active && styles.iconWrapActive]}>
              <TabGlyph name={tab.icon} color={iconColor} size={20} />
              {badgeCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
                </View>
              )}
            </View>
            <Text
              numberOfLines={1}
              style={[styles.label, active && styles.labelActive]}
              allowFontScaling={false}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 6,
    paddingHorizontal: 4,
    ...shadows.card,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 50,
    paddingVertical: 2,
  },
  tabPressed: { opacity: 0.72 },
  iconWrap: {
    minWidth: 44,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  iconWrapActive: {
    backgroundColor: colors.brandSoft,
  },
  label: {
    fontSize: 10.5,
    fontWeight: '500',
    color: colors.muted,
    textAlign: 'center',
  },
  labelActive: {
    fontWeight: '700',
    color: colors.brand900,
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: 2,
    minWidth: 17,
    height: 17,
    borderRadius: 8.5,
    paddingHorizontal: 4,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.card,
  },
  badgeText: {
    color: colors.card,
    fontSize: 9.5,
    fontWeight: '700',
    lineHeight: 11,
  },
});
