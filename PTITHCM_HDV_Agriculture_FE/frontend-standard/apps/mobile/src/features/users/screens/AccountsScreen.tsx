import { useState } from 'react';
import { Alert, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { colors, radius, shadows, spacing } from '@agri/design-tokens';
import { useSafeAreaEdges } from '../../../shared/layouts/MobileTabBar';
import {
  accountStatusLabels,
  accountStatusSchema,
  roleSchema,
  userRoleLabels,
  emptyRegistration,
  registrationRequest,
  type AccountFilters,
  type AccountStatus,
} from '@agri/contracts';
import {
  Action,
  Banner,
  BrandHeader,
  EmptyState,
  Failure,
  Field,
  FilterChip,
  Loading,
  PressableCard,
  RoleCard,
  Screen,
  StatusBadge,
  ui,
} from '../../../shared/ui/Screen';
import { formatDate } from '../../../shared/utils/formatters';
import { useAccount, useAccounts, useManageAccount, useSession } from '../hooks/useUsers';
import { ProfileEditor } from '../components/ProfileEditor';
import { statusTone } from './ProfileScreen';

function initialsOf(name: string) {
  return name.trim().slice(0, 2).toUpperCase() || 'TK';
}

export function AccountsScreen() {
  const session = useSession();
  const edges = useSafeAreaEdges();
  const [filters, setFilters] = useState<AccountFilters>({ page: 0 });
  const [search, setSearch] = useState('');
  const query = useAccounts(filters);

  const normalizedSearch = search.trim().toLowerCase();
  const visibleItems = (query.data?.items ?? []).filter((item) => {
    if (!normalizedSearch) return true;
    return (
      item.username.toLowerCase().includes(normalizedSearch) ||
      (item.email ?? '').toLowerCase().includes(normalizedSearch) ||
      item.accountId.toLowerCase().includes(normalizedSearch)
    );
  });

  if (!session?.tokens) return <Redirect href="/" />;
  if (session.role !== 'ADMIN') {
    return (
      <Screen
        title="Không có quyền truy cập"
        subtitle="Chức năng này chỉ dành cho quản trị viên."
        backLabel="Hồ sơ"
        onBack={() => router.replace('/tai-khoan')}
      >
        <Action title="Về hồ sơ cá nhân" onPress={() => router.replace('/tai-khoan')} />
      </Screen>
    );
  }

  return (
    <SafeAreaView style={ui.screen} edges={edges}>
      <FlatList
        contentContainerStyle={ui.content}
        showsVerticalScrollIndicator={false}
        data={visibleItems}
        keyExtractor={(item) => item.accountId}
        refreshing={query.isFetching}
        onRefresh={() => void query.refetch()}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <BrandHeader
              rightSlot={
                <Action title="Tạo mới" compact onPress={() => router.push('/tao-tai-khoan')} />
              }
            />
            <View style={styles.heading}>
              <Text style={ui.title}>Quản lý tài khoản</Text>
              {query.data && (
                <Text style={[ui.caption, ui.tabular]}>{query.data.totalElements} tài khoản</Text>
              )}
            </View>

            <Field
              label="Tìm trên trang này"
              placeholder="Tên đăng nhập, email hoặc mã TK…"
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
            />

            <View style={styles.filterBlock}>
              <Text style={ui.caption}>Vai trò</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                <FilterChip
                  label="Tất cả"
                  active={!filters.role}
                  onPress={() => setFilters({ ...filters, role: undefined, page: 0 })}
                />
                {roleSchema.options.map((role) => (
                  <FilterChip
                    key={role}
                    label={userRoleLabels[role]}
                    active={filters.role === role}
                    onPress={() => setFilters({ ...filters, role, page: 0 })}
                  />
                ))}
              </ScrollView>
            </View>

            <Field
              label="Tìm trên trang này"
              placeholder="Tên đăng nhập, email hoặc mã TK…"
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
            />

            <View style={styles.filterBlock}>
              <Text style={ui.caption}>Trạng thái</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                <FilterChip
                  label="Tất cả"
                  active={!filters.status}
                  onPress={() => setFilters({ ...filters, status: undefined, page: 0 })}
                />
                {accountStatusSchema.options.map((status) => (
                  <FilterChip
                    key={status}
                    label={accountStatusLabels[status]}
                    active={filters.status === status}
                    onPress={() => setFilters({ ...filters, status, page: 0 })}
                  />
                ))}
              </ScrollView>
            </View>

            {query.isPending && <Loading label="Đang tải danh sách…" />}
            {query.error && <Failure error={query.error} retry={() => void query.refetch()} />}
          </View>
        }
        renderItem={({ item, index }) => (
          <PressableCard
            index={index}
            accessibilityLabel={`Xem chi tiết ${item.username}`}
            onPress={() =>
              router.push({
                pathname: '/chi-tiet-tai-khoan',
                params: { accountId: item.accountId },
              })
            }
            style={styles.accountRow}
          >
            <View style={styles.rowAvatar}>
              <Text style={styles.rowAvatarText}>{initialsOf(item.username)}</Text>
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {item.username}
              </Text>
              <Text style={ui.caption} numberOfLines={1}>
                {item.email ?? 'Chưa có email'} · {formatDate(item.createdAt)}
              </Text>
              <View style={ui.row}>
                <StatusBadge label={userRoleLabels[item.role]} tone="brand" />
                <StatusBadge
                  label={accountStatusLabels[item.status]}
                  tone={statusTone(item.status)}
                  dot
                />
              </View>
            </View>
            <View style={styles.chevronRight} accessibilityElementsHidden />
          </PressableCard>
        )}
        ListEmptyComponent={
          !query.isPending && !query.error ? (
            <EmptyState
              title="Không có tài khoản phù hợp"
              description="Thử xóa bộ lọc vai trò hoặc trạng thái để xem thêm tài khoản."
              actionLabel="Xóa bộ lọc"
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
              disabled={filters.page === 0 || query.isFetching}
              onPress={() => setFilters({ ...filters, page: filters.page - 1 })}
            />
            <Text style={[ui.caption, ui.tabular]}>
              Trang {filters.page + 1} / {Math.max(1, query.data?.totalPages ?? 0)}
            </Text>
            <Action
              title="Sau"
              secondary
              compact
              disabled={filters.page + 1 >= (query.data?.totalPages ?? 0) || query.isFetching}
              onPress={() => setFilters({ ...filters, page: filters.page + 1 })}
            />
          </View>
        }
      />
    </SafeAreaView>
  );
}

export function AccountDetailScreen() {
  const { accountId = '' } = useLocalSearchParams<{ accountId: string }>();
  const session = useSession();
  const query = useAccount(accountId);

  if (!session?.tokens) return <Redirect href="/" />;
  if (session.role !== 'ADMIN') return <Redirect href="/tai-khoan" />;

  return (
    <Screen
      title="Chi tiết tài khoản"
      backLabel="Danh sách"
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/quan-ly-tai-khoan'))}
    >
      {query.isPending ? (
        <Loading label="Đang tải tài khoản…" />
      ) : query.error ? (
        <Failure error={query.error} retry={() => void query.refetch()} />
      ) : (
        query.data && (
          <>
            <View style={ui.card}>
              <View style={styles.detailHead}>
                <View style={[styles.rowAvatar, styles.detailAvatar]}>
                  <Text style={[styles.rowAvatarText, { fontSize: 18 }]}>
                    {initialsOf(query.data.username)}
                  </Text>
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.detailName}>{query.data.username}</Text>
                  <Text style={ui.caption}>{query.data.email ?? 'Chưa có email'}</Text>
                  <View style={ui.row}>
                    <StatusBadge label={userRoleLabels[query.data.role]} tone="brand" />
                    <StatusBadge
                      label={accountStatusLabels[query.data.status]}
                      tone={statusTone(query.data.status)}
                      dot
                    />
                  </View>
                </View>
              </View>
              <View style={ui.divider} />
              <Text style={[ui.caption, ui.tabular]} selectable>
                Mã TK: {query.data.accountId}
              </Text>
              <Text style={[ui.caption, ui.tabular]}>
                Ngày tạo: {formatDate(query.data.createdAt)} · Xác minh email:{' '}
                {query.data.emailVerifiedAt
                  ? formatDate(query.data.emailVerifiedAt)
                  : 'Chưa xác minh'}
              </Text>
            </View>

            <ProfileEditor key={query.data.accountId} account={query.data} targetId={accountId} />

            <AccountStatusSection
              key={`${query.data.accountId}-${query.data.status}`}
              accountId={accountId}
              currentStatus={query.data.status}
              isSelf={accountId === session.accountId}
            />
          </>
        )
      )}
    </Screen>
  );
}

function AccountStatusSection({
  accountId,
  currentStatus,
  isSelf,
}: {
  accountId: string;
  currentStatus: AccountStatus;
  isSelf: boolean;
}) {
  const mutation = useManageAccount();
  const defaultNext: Exclude<AccountStatus, 'UNVERIFIED'> =
    currentStatus === 'LOCKED' || currentStatus === 'INACTIVE' ? 'ACTIVE' : 'LOCKED';
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<Exclude<AccountStatus, 'UNVERIFIED'>>(defaultNext);
  const [error, setError] = useState('');

  return (
    <View style={ui.card}>
      <View style={{ gap: 4 }}>
        <Text style={ui.sectionTitle}>Trạng thái hoạt động</Text>
        <Text style={ui.caption}>
          Tài khoản chưa xác minh cần hoàn tất OTP trước khi kích hoạt.
        </Text>
      </View>
      <View style={ui.row}>
        {(['ACTIVE', 'LOCKED', 'INACTIVE'] as const).map((next) => (
          <FilterChip
            key={next}
            label={accountStatusLabels[next]}
            active={status === next}
            disabled={mutation.isPending || (isSelf && next !== 'ACTIVE')}
            onPress={() => setStatus(next)}
          />
        ))}
      </View>
      <Field
        label="Lý do thay đổi"
        placeholder="Ghi rõ lý do cập nhật trạng thái"
        value={reason}
        onChangeText={setReason}
        maxLength={500}
        editable={!mutation.isPending}
      />
      {error || mutation.error ? (
        <Banner message={error || mutation.error?.message || ''} tone="error" />
      ) : null}
      {mutation.isSuccess && <Banner message="Đã cập nhật tài khoản." tone="success" />}
      <Action
        title={mutation.isPending ? 'Đang cập nhật…' : 'Cập nhật trạng thái'}
        busy={mutation.isPending}
        disabled={isSelf && status !== 'ACTIVE'}
        onPress={() => {
          setError('');
          if (!reason.trim()) {
            setError('Vui lòng nhập lý do thay đổi.');
            return;
          }
          mutation.mutate({ id: accountId, status, reason });
        }}
      />
      <View style={ui.divider} />
      <Action
        title="Ngừng hoạt động tài khoản"
        danger
        disabled={mutation.isPending || isSelf || currentStatus === 'INACTIVE'}
        onPress={() =>
          Alert.alert(
            'Ngừng hoạt động tài khoản?',
            'Người dùng sẽ không thể tiếp tục sử dụng tài khoản.',
            [
              { text: 'Hủy', style: 'cancel' },
              {
                text: 'Ngừng hoạt động',
                style: 'destructive',
                onPress: () => mutation.mutate({ id: accountId, remove: true }),
              },
            ],
          )
        }
      />
    </View>
  );
}

export function CreateAccountScreen() {
  const session = useSession();
  const [form, setForm] = useState({ ...emptyRegistration });
  const [error, setError] = useState('');
  const mutation = useManageAccount();

  if (!session?.tokens) return <Redirect href="/" />;
  if (session.role !== 'ADMIN') return <Redirect href="/tai-khoan" />;

  return (
    <Screen
      title="Tạo tài khoản"
      backLabel="Danh sách"
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/quan-ly-tai-khoan'))}
    >
      <View style={ui.card}>
        <View style={styles.roleRow}>
          <RoleCard
            title="Nhà nông"
            description="Sản xuất & đăng bán lúa"
            selected={form.role === 'FARMER'}
            disabled={mutation.isPending}
            onPress={() => setForm({ ...form, role: 'FARMER' })}
          />
          <RoleCard
            title="Thương lái"
            description="Thu mua & gửi báo giá"
            selected={form.role === 'TRADER'}
            disabled={mutation.isPending}
            onPress={() => setForm({ ...form, role: 'TRADER' })}
          />
        </View>
        {(['name', 'phone', 'email', 'password', 'confirmPassword'] as const).map((key) => (
          <Field
            key={key}
            label={
              {
                name: 'Họ tên / Doanh nghiệp',
                phone: 'Số điện thoại',
                email: 'Email',
                password: 'Mật khẩu',
                confirmPassword: 'Nhập lại mật khẩu',
              }[key]
            }
            value={form[key]}
            onChangeText={(value) => {
              mutation.reset();
              setForm({ ...form, [key]: value });
            }}
            editable={!mutation.isPending}
            maxLength={key === 'name' ? 150 : key === 'phone' ? 20 : key === 'email' ? 254 : 72}
            secureTextEntry={key.includes('assword')}
            autoCapitalize={key === 'name' ? 'words' : 'none'}
            numeric={key === 'phone'}
            keyboardType={
              key === 'email' ? 'email-address' : key === 'phone' ? 'phone-pad' : 'default'
            }
          />
        ))}
        {error || mutation.error ? (
          <Banner message={error || mutation.error?.message || ''} tone="error" />
        ) : null}
        {mutation.isSuccess && (
          <Banner
            message={
              mutation.data &&
              'verificationEmailStatus' in mutation.data &&
              mutation.data.verificationEmailStatus === 'FAILED'
                ? 'Đã tạo tài khoản nhưng gửi email thất bại. Người dùng có thể gửi lại OTP tại màn hình đăng nhập.'
                : 'Đã tạo tài khoản. Người dùng cần xác minh OTP để hoạt động.'
            }
            tone="success"
          />
        )}
        <Action
          title={mutation.isPending ? 'Đang tạo…' : 'Tạo và gửi xác minh'}
          busy={mutation.isPending}
          onPress={() => {
            setError('');
            try {
              mutation.mutate(
                { create: registrationRequest(form) },
                { onSuccess: () => setForm({ ...emptyRegistration }) },
              );
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : 'Dữ liệu không hợp lệ.');
            }
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  listHeader: { gap: spacing.lg, marginBottom: spacing.xs },
  heading: { gap: 4 },
  filterBlock: { gap: 6 },
  chipRow: { gap: 8, paddingRight: 8 },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    padding: 14,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.subtle,
  },
  accountRowPressed: { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder },
  rowAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailAvatar: { width: 56, height: 56, borderRadius: 28 },
  rowAvatarText: { color: colors.brand900, fontWeight: '700', fontSize: 14 },
  rowBody: { flex: 1, gap: 5 },
  rowTitle: { fontSize: 15.5, fontWeight: '700', color: colors.ink },
  detailHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  detailName: { fontSize: 18, fontWeight: '700', color: colors.brand900 },
  roleRow: { flexDirection: 'row', gap: 10 },
  chevronRight: {
    width: 8,
    height: 8,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderColor: colors.muted,
    transform: [{ rotate: '45deg' }],
  },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: spacing.xs,
  },
});
