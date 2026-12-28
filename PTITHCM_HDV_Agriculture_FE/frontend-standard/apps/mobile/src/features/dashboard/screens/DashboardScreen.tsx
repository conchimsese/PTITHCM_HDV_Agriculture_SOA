import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { colors, radius, shadows, spacing } from '@agri/design-tokens';
import { modulesForRole, roleLabels, type ModuleId } from '@agri/contracts';
import { TabGlyph, type TabIconName } from '../../../shared/layouts/MobileTabBar';
import { PressableCard, Screen, StatusBadge, ui } from '../../../shared/ui/Screen';
import { formatVND, formatYield, shortCode } from '../../../shared/utils/formatters';
import { useAccounts, useSession } from '../../users/hooks/useUsers';
import { useUnreadChatCount } from '../../chat/hooks/useChat';
import { useUnreadCount } from '../../notifications/hooks/useNotifications';
import { usePlots } from '../../farming/hooks/useFarming';
import { useListings, useOffers } from '../../trading/hooks/useTrading';
import { useAdminDisputes } from '../../payments/hooks/usePayments';

const MODULE_META: Record<ModuleId, { route: string; icon: TabIconName; description: string }> = {
  dashboard: { route: '/tong-quan', icon: 'home', description: 'Tổng quan hoạt động' },
  plots: { route: '/ruong-vu', icon: 'leaf', description: 'Quản lý thửa ruộng và mùa vụ' },
  journal: { route: '/nhat-ky', icon: 'leaf', description: 'Ghi chép công việc đồng áng' },
  costs: { route: '/chi-phi', icon: 'tag', description: 'Theo dõi chi phí và báo cáo vụ' },
  listings: { route: '/bai-dang', icon: 'bag', description: 'Đăng bán và quản lý lô lúa' },
  marketplace: { route: '/thi-truong', icon: 'store', description: 'Tìm nguồn lúa đang mở bán' },
  offers: { route: '/bao-gia', icon: 'tag', description: 'Xem và phản hồi báo giá' },
  chat: { route: '/chat', icon: 'chat', description: 'Trao đổi trực tiếp và lập hợp đồng' },
  contracts: { route: '/thanh-toan', icon: 'shield', description: 'Theo dõi hợp đồng giao dịch' },
  deposits: { route: '/thanh-toan', icon: 'shield', description: 'Trạng thái cọc mô phỏng 5%' },
  disputes: { route: '/thanh-toan', icon: 'shield', description: 'Hồ sơ tranh chấp và xử lý' },
  notifications: { route: '/thong-bao', icon: 'bell', description: 'Cập nhật hệ thống mới nhất' },
  profile: { route: '/tai-khoan', icon: 'user', description: 'Thông tin cá nhân và đăng xuất' },
  accounts: { route: '/quan-ly-tai-khoan', icon: 'users', description: 'Quản trị tài khoản' },
};

export function DashboardScreen() {
  const session = useSession();
  const isFarmer = session?.role === 'FARMER';
  const isTrader = session?.role === 'TRADER';
  const isAdmin = session?.role === 'ADMIN';

  const chatBadge = useUnreadChatCount();
  const notifBadge = useUnreadCount();
  const plots = usePlots(Boolean(isFarmer));
  const myListings = useListings({ farmerId: session?.accountId, size: 3 }, Boolean(isFarmer));
  const openMarket = useListings({ status: 'OPEN', size: 3 }, Boolean(isTrader));
  const offers = useOffers(
    isFarmer
      ? { farmerId: session?.accountId, size: 3 }
      : { traderId: session?.accountId, size: 3 },
    Boolean(isFarmer || isTrader),
  );
  const accounts = useAccounts({ page: 0 });
  const disputes = useAdminDisputes('UNDER_REVIEW');
  const openDisputes = useAdminDisputes('OPEN');

  if (!session?.tokens) return <Redirect href="/" />;

  const unreadChat = chatBadge.count;
  const unreadNotif = notifBadge.data?.count ?? 0;
  const roleModules = modulesForRole(session.role).filter((m) => m.id !== 'dashboard');
  const openDisputeItems = openDisputes.data?.pages.flatMap((p) => p.items) ?? [];
  const reviewDisputeItems = disputes.data?.pages.flatMap((p) => p.items) ?? [];
  const priorityDisputes = [...openDisputeItems, ...reviewDisputeItems].slice(0, 3);
  const openHasMore = Boolean(openDisputes.data?.pages.at(-1)?.nextCursor);
  const reviewHasMore = Boolean(disputes.data?.pages.at(-1)?.nextCursor);

  const kpis: { label: string; value: string; href: string }[] = isFarmer
    ? [
        { label: 'Thửa ruộng', value: String(plots.data?.items.length ?? 0), href: '/ruong-vu' },
        {
          label: 'Bài đăng',
          value: String(myListings.data?.totalElements ?? 0),
          href: '/bai-dang',
        },
        { label: 'Báo giá nhận', value: String(offers.data?.totalElements ?? 0), href: '/bao-gia' },
        { label: 'Tin chưa đọc', value: String(unreadChat), href: '/chat' },
      ]
    : isTrader
      ? [
          {
            label: 'Nguồn lúa mở',
            value: String(openMarket.data?.totalElements ?? 0),
            href: '/thi-truong',
          },
          {
            label: 'Báo giá gửi',
            value: String(offers.data?.totalElements ?? 0),
            href: '/bao-gia',
          },
          { label: 'Tin chưa đọc', value: String(unreadChat), href: '/chat' },
          { label: 'Thông báo mới', value: String(unreadNotif), href: '/thong-bao' },
        ]
      : [
          {
            label: 'Tài khoản',
            value: String(accounts.data?.totalElements ?? 0),
            href: '/quan-ly-tai-khoan',
          },
          {
            label: 'Chờ tiếp nhận',
            value: `${openDisputeItems.length}${openHasMore ? '+' : ''}`,
            href: '/thanh-toan',
          },
          {
            label: 'Đang xem xét',
            value: `${reviewDisputeItems.length}${reviewHasMore ? '+' : ''}`,
            href: '/thanh-toan',
          },
          { label: 'Thông báo mới', value: String(unreadNotif), href: '/thong-bao' },
        ];

  return (
    <Screen
      title="Tổng quan"
      subtitle={`Xin chào · Vai trò ${roleLabels[session.role]}`}
      headerRight={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Thông báo${unreadNotif > 0 ? `, ${unreadNotif} chưa đọc` : ''}`}
          onPress={() => router.push('/thong-bao')}
          style={styles.bellBtn}
        >
          <TabGlyph name="bell" color={colors.brand900} size={19} />
          {unreadNotif > 0 && (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>{unreadNotif > 99 ? '99+' : unreadNotif}</Text>
            </View>
          )}
        </Pressable>
      }
      refreshing={
        chatBadge.query.isRefetching ||
        notifBadge.isRefetching ||
        plots.isRefetching ||
        myListings.isRefetching ||
        openMarket.isRefetching ||
        offers.isRefetching ||
        accounts.isRefetching ||
        disputes.isRefetching ||
        openDisputes.isRefetching
      }
      onRefresh={() => {
        void notifBadge.refetch();
        if (!isAdmin) void chatBadge.query.refetch();
        if (isFarmer) {
          void plots.refetch();
          void myListings.refetch();
          void offers.refetch();
        }
        if (isTrader) {
          void openMarket.refetch();
          void offers.refetch();
        }
        if (isAdmin) {
          void accounts.refetch();
          void disputes.refetch();
          void openDisputes.refetch();
        }
      }}
    >
      <View style={styles.kpiGrid}>
        {kpis.map((item) => (
          <PressableCard
            key={item.label}
            onPress={() => router.push(item.href)}
            style={styles.kpiCard}
          >
            <Text style={ui.caption}>{item.label}</Text>
            <Text style={[styles.kpiValue, ui.tabular]}>{item.value}</Text>
          </PressableCard>
        ))}
      </View>

      {isTrader && (openMarket.data?.items.length ?? 0) > 0 && (
        <View style={ui.card}>
          <View style={ui.rowBetween}>
            <Text style={ui.sectionTitle}>Nguồn lúa đang mở</Text>
            <Pressable onPress={() => router.push('/thi-truong')}>
              <Text style={styles.linkText}>Xem tất cả →</Text>
            </Pressable>
          </View>
          {openMarket.data?.items.map((listing) => (
            <PressableCard
              key={listing.listingId}
              onPress={() =>
                router.push({
                  pathname: '/bai-dang/[listingId]',
                  params: { listingId: listing.listingId },
                })
              }
              style={styles.previewRow}
            >
              <View style={ui.flex}>
                <Text style={styles.previewTitle}>{listing.seedType}</Text>
                <Text style={[ui.caption, ui.tabular]}>
                  {formatYield(listing.estimatedYield)} · {formatVND(listing.expectedPrice)}
                </Text>
              </View>
              <StatusBadge label="Đang mở" tone="success" />
            </PressableCard>
          ))}
        </View>
      )}

      {isAdmin && priorityDisputes.length > 0 && (
        <View style={ui.card}>
          <View style={ui.rowBetween}>
            <Text style={ui.sectionTitle}>Tranh chấp cần xử lý</Text>
            <Pressable onPress={() => router.push('/thanh-toan')}>
              <Text style={styles.linkText}>Xem tất cả →</Text>
            </Pressable>
          </View>
          {priorityDisputes.map((item) => (
            <PressableCard
              key={item.disputeId}
              onPress={() =>
                router.push({
                  pathname: '/thanh-toan/tranh-chap/[disputeId]',
                  params: { disputeId: item.disputeId },
                })
              }
              style={styles.previewRow}
            >
              <View style={ui.flex}>
                <Text style={styles.previewTitle}>TC-{shortCode(item.disputeId)}</Text>
                <Text style={[ui.caption, ui.tabular]} numberOfLines={1}>
                  HĐ-{shortCode(item.contractId)} ·{' '}
                  {item.depositHold ? 'Đang giữ cọc' : 'Không giữ cọc'}
                </Text>
              </View>
              <StatusBadge
                label={item.status === 'OPEN' ? 'Chờ tiếp nhận' : 'Đang xem xét'}
                tone={item.status === 'OPEN' ? 'warning' : 'brand'}
              />
            </PressableCard>
          ))}
        </View>
      )}

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Tính năng</Text>
        <View style={styles.moduleList}>
          {roleModules.map((mod, idx) => {
            const meta = MODULE_META[mod.id];
            const badgeCount =
              mod.id === 'chat' ? unreadChat : mod.id === 'notifications' ? unreadNotif : 0;
            return (
              <PressableCard
                key={mod.id}
                index={idx}
                accessibilityLabel={mod.label}
                onPress={() => {
                  if (mod.id === 'disputes') {
                    router.push({ pathname: '/thanh-toan', params: { view: 'disputes' } });
                  } else {
                    router.push(meta.route);
                  }
                }}
                style={[styles.moduleRow, mod.id === 'chat' && styles.moduleRowHighlight]}
              >
                <View style={[styles.moduleIcon, mod.id === 'chat' && styles.moduleIconHighlight]}>
                  <TabGlyph name={meta.icon} color={colors.brand900} size={19} />
                </View>
                <View style={styles.moduleBody}>
                  <Text style={styles.moduleTitle}>{mod.label}</Text>
                  <Text style={ui.caption} numberOfLines={1}>
                    {meta.description}
                  </Text>
                </View>
                {badgeCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={[styles.badgeText, ui.tabular]}>
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </Text>
                  </View>
                )}
                <View style={styles.chevronRight} accessibilityElementsHidden />
              </PressableCard>
            );
          })}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: { color: colors.card, fontSize: 10, fontWeight: '700' },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  kpiCard: {
    minWidth: '46%',
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 4,
    ...shadows.subtle,
  },
  kpiValue: { fontSize: 22, fontWeight: '700', color: colors.brand900 },
  linkText: { fontSize: 13.5, fontWeight: '600', color: colors.brand700 },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  previewTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  moduleList: { gap: spacing.sm },
  moduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 58,
  },
  moduleRowHighlight: {
    backgroundColor: '#F2F8F3',
    borderColor: colors.brandBorder,
  },
  moduleIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moduleIconHighlight: {
    backgroundColor: colors.brandSoft,
    borderColor: colors.brandBorder,
  },
  moduleBody: { flex: 1, gap: 2 },
  moduleTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 7,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.card, fontSize: 12, fontWeight: '700' },
  chevronRight: {
    width: 8,
    height: 8,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderColor: colors.muted,
    transform: [{ rotate: '45deg' }],
  },
});
