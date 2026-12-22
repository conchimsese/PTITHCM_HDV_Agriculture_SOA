import { useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { colors, radius, shadows, spacing } from '@agri/design-tokens';
import { useSafeAreaEdges } from '../../../shared/layouts/MobileTabBar';
import {
  notificationDate,
  notificationIcons,
  notificationTypeLabels,
  notificationTypeSchema,
  type NotificationFilters,
} from '@agri/contracts';
import {
  Action,
  Banner,
  BrandHeader,
  EmptyState,
  Failure,
  FilterChip,
  Loading,
  PressableCard,
  Screen,
  SegmentedControl,
  StatusBadge,
  ui,
} from '../../../shared/ui/Screen';
import { useSession } from '../../users/hooks/useUsers';
import {
  useMarkRead,
  useNotification,
  useNotifications,
  useUnreadCount,
} from '../hooks/useNotifications';

type ReadTab = 'ALL' | 'UNREAD' | 'READ';

const READ_TABS: readonly { label: string; value: ReadTab }[] = [
  { label: 'Tất cả', value: 'ALL' },
  { label: 'Chưa đọc', value: 'UNREAD' },
  { label: 'Đã đọc', value: 'READ' },
];

export function NotificationsScreen() {
  const session = useSession();
  const edges = useSafeAreaEdges();
  const [filters, setFilters] = useState<NotificationFilters>({ page: 0 });
  const list = useNotifications(filters);
  const count = useUnreadCount();

  if (!session?.tokens) return <Redirect href="/" />;

  const readTab: ReadTab =
    filters.isRead === false ? 'UNREAD' : filters.isRead === true ? 'READ' : 'ALL';

  return (
    <SafeAreaView style={ui.screen} edges={edges}>
      <FlatList
        data={list.data?.items ?? []}
        keyExtractor={(item) => item.notificationId}
        contentContainerStyle={ui.content}
        showsVerticalScrollIndicator={false}
        refreshing={list.isFetching || count.isFetching}
        onRefresh={() => {
          void list.refetch();
          void count.refetch();
        }}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <BrandHeader
              backLabel={session.role === 'ADMIN' ? undefined : 'Tổng quan'}
              onBack={
                session.role === 'ADMIN'
                  ? undefined
                  : () => (router.canGoBack() ? router.back() : router.replace('/tong-quan'))
              }
              rightSlot={
                count.data && count.data.count > 0 ? (
                  <StatusBadge label={`${count.data.count} chưa đọc`} tone="brand" dot />
                ) : undefined
              }
            />
            <Text style={ui.title}>Thông báo</Text>
            {count.error && <Failure error={count.error} retry={() => void count.refetch()} />}

            <SegmentedControl
              options={READ_TABS}
              value={readTab}
              onChange={(next) =>
                setFilters({
                  ...filters,
                  isRead: next === 'ALL' ? undefined : next === 'READ',
                  page: 0,
                })
              }
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              <FilterChip
                label="Tất cả loại"
                active={!filters.type}
                onPress={() => setFilters({ ...filters, type: undefined, page: 0 })}
              />
              {notificationTypeSchema.options.map((type) => (
                <FilterChip
                  key={type}
                  label={notificationTypeLabels[type]}
                  active={filters.type === type}
                  onPress={() => setFilters({ ...filters, type, page: 0 })}
                />
              ))}
            </ScrollView>

            {list.isPending && <Loading label="Đang tải thông báo…" />}
            {list.error && <Failure error={list.error} retry={() => void list.refetch()} />}
          </View>
        }
        renderItem={({ item, index }) => {
          const unread = item.status === 'UNREAD';
          return (
            <PressableCard
              index={index}
              accessibilityLabel={`${unread ? 'Chưa đọc. ' : ''}${item.title}. ${notificationDate(item.createdAt)}`}
              onPress={() =>
                router.push({
                  pathname: '/thong-bao/[notificationId]',
                  params: { notificationId: item.notificationId },
                })
              }
              style={[styles.item, unread && styles.unread]}
            >
              <View style={[styles.iconTile, unread && styles.iconTileUnread]}>
                <Text style={styles.icon} accessibilityElementsHidden>
                  {notificationIcons[item.type]}
                </Text>
              </View>
              <View style={styles.itemBody}>
                <View style={styles.itemTitleRow}>
                  <Text
                    style={[styles.itemTitle, unread && styles.itemTitleUnread]}
                    numberOfLines={2}
                  >
                    {item.title}
                  </Text>
                  {unread && <View style={styles.dot} />}
                </View>
                <Text numberOfLines={2} style={styles.preview}>
                  {item.content}
                </Text>
                <Text style={[styles.date, ui.tabular]}>{notificationDate(item.createdAt)}</Text>
              </View>
            </PressableCard>
          );
        }}
        ListEmptyComponent={
          !list.isPending && !list.error ? (
            <EmptyState
              title="Chưa có thông báo"
              description="Các cập nhật phù hợp với bộ lọc sẽ hiển thị tại đây."
              actionLabel="Xem tất cả thông báo"
              onAction={() => setFilters({ page: 0 })}
            />
          ) : undefined
        }
        ListFooterComponent={
          <View style={styles.pagination}>
            <Action
              title="Trước"
              secondary
              compact
              disabled={filters.page === 0 || list.isFetching}
              onPress={() => setFilters({ ...filters, page: filters.page - 1 })}
            />
            <Text style={[ui.caption, ui.tabular]}>
              Trang {filters.page + 1} / {Math.max(1, list.data?.totalPages ?? 0)}
            </Text>
            <Action
              title="Sau"
              secondary
              compact
              disabled={filters.page + 1 >= (list.data?.totalPages ?? 0) || list.isFetching}
              onPress={() => setFilters({ ...filters, page: filters.page + 1 })}
            />
          </View>
        }
      />
    </SafeAreaView>
  );
}

export function NotificationDetailScreen() {
  const { notificationId = '' } = useLocalSearchParams<{ notificationId: string }>();
  const session = useSession();
  const query = useNotification(notificationId);
  const mark = useMarkRead();
  const item = query.data;

  if (!session?.tokens) return <Redirect href="/" />;

  return (
    <Screen
      title="Chi tiết thông báo"
      backLabel="Thông báo"
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/thong-bao'))}
    >
      {query.isPending ? (
        <Loading label="Đang tải nội dung…" />
      ) : query.error ? (
        <Failure error={query.error} retry={() => void query.refetch()} />
      ) : (
        item && (
          <View style={ui.card}>
            <View style={styles.detailTop}>
              <View style={[styles.iconTile, styles.detailIconTile]}>
                <Text style={styles.detailIcon} accessibilityElementsHidden>
                  {notificationIcons[item.type]}
                </Text>
              </View>
              <StatusBadge
                label={notificationTypeLabels[item.type]}
                tone={item.status === 'UNREAD' ? 'brand' : 'neutral'}
              />
            </View>

            <Text style={styles.detailTitle}>{item.title}</Text>
            <Text style={[styles.date, ui.tabular]}>{notificationDate(item.createdAt)}</Text>
            <View style={ui.divider} />
            <Text style={styles.content}>{item.content}</Text>

            {item.status === 'UNREAD' ? (
              <Action
                title={mark.isPending ? 'Đang cập nhật…' : 'Đánh dấu đã đọc'}
                busy={mark.isPending}
                onPress={() => mark.mutate(notificationId)}
              />
            ) : (
              <Banner
                message={`Đã đọc${item.readAt ? ` lúc ${notificationDate(item.readAt)}` : ''}.`}
                tone="success"
              />
            )}
            {mark.error && <Banner message={mark.error.message} tone="error" />}
            {mark.isSuccess && <Banner message="Đã đánh dấu thông báo đã đọc." tone="success" />}
            {item.referenceType === 'ACCOUNT' && (
              <Action
                title="Xem tài khoản của tôi"
                secondary
                onPress={() => router.push('/tai-khoan')}
              />
            )}
          </View>
        )
      )}
    </Screen>
  );
}

export function NotificationEntry() {
  const count = useUnreadCount();
  const unread = count.data?.count ?? 0;
  return (
    <PressableCard
      accessibilityLabel={`Thông báo${unread > 0 ? `, ${unread} chưa đọc` : ''}`}
      onPress={() => router.push('/thong-bao')}
      style={styles.entryRow}
    >
      <Text style={styles.entryTitle}>Thông báo</Text>
      <View style={styles.entryRight}>
        {unread > 0 && (
          <View style={styles.unreadPill}>
            <Text style={[styles.unreadPillText, ui.tabular]}>{unread > 99 ? '99+' : unread}</Text>
          </View>
        )}
        <View style={styles.chevronRight} accessibilityElementsHidden />
      </View>
    </PressableCard>
  );
}

const styles = StyleSheet.create({
  listHeader: { gap: spacing.lg, marginBottom: spacing.xs },
  heading: { gap: 4 },
  chipRow: { gap: 8, paddingRight: 8 },
  item: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.card,
    padding: 15,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.subtle,
  },
  unread: {
    backgroundColor: '#F2F8F3',
    borderColor: '#C5DFCC',
  },
  itemPressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileUnread: {
    backgroundColor: colors.brandSoft,
    borderColor: colors.brandBorder,
  },
  detailIconTile: { width: 48, height: 48, borderRadius: 14 },
  icon: { fontSize: 19, color: colors.brand700 },
  itemBody: { flex: 1, gap: 4 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  itemTitle: { flex: 1, fontSize: 14.5, lineHeight: 20, color: colors.ink, fontWeight: '600' },
  itemTitleUnread: { fontWeight: '700', color: colors.brand900 },
  preview: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  date: { color: colors.muted, fontSize: 12, lineHeight: 16, marginTop: 2 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.brand700,
    marginTop: 6,
  },
  detailTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailIcon: { color: colors.brand700, fontSize: 22 },
  detailTitle: {
    fontSize: 20,
    lineHeight: 27,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: colors.brand900,
  },
  content: { color: colors.ink, fontSize: 15.5, lineHeight: 25, paddingVertical: 4 },
  footer: { gap: spacing.sm, paddingTop: spacing.xs },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  footerHint: { textAlign: 'center' },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  entryRowPressed: { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
  entryTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  entryRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  unreadPill: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 7,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadPillText: { color: colors.card, fontSize: 12, fontWeight: '700' },
  chevronRight: {
    width: 8,
    height: 8,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderColor: colors.muted,
    transform: [{ rotate: '45deg' }],
  },
});
