import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { colors } from '@agri/design-tokens';
import { accountStatusLabels, userRoleLabels, type AccountStatus } from '@agri/contracts';
import {
  Action,
  Failure,
  Loading,
  Screen,
  StatusBadge,
  ui,
  type BadgeTone,
} from '../../../shared/ui/Screen';
import { logoutUser, useMyProfile, usePublicProfile, useSession } from '../hooks/useUsers';
import { ProfileEditor } from '../components/ProfileEditor';
import { Avatar } from '../components/Avatar';

export function statusTone(status: AccountStatus): BadgeTone {
  if (status === 'ACTIVE') return 'success';
  if (status === 'UNVERIFIED') return 'warning';
  if (status === 'LOCKED') return 'danger';
  return 'neutral';
}

export function ProfileScreen() {
  const session = useSession();
  const query = useMyProfile();
  const [busy, setBusy] = useState(false);

  if (!session?.tokens) return <Redirect href="/" />;

  const profile = query.data?.profile;
  const displayName =
    (profile ? ('fullName' in profile ? profile.fullName : profile.businessName) : '') ||
    query.data?.username ||
    'Tài khoản';

  return (
    <Screen title="Hồ sơ" refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      {query.isPending ? (
        <Loading label="Đang tải hồ sơ…" />
      ) : query.error ? (
        <Failure error={query.error} retry={() => void query.refetch()} />
      ) : (
        query.data && (
          <>
            <View style={ui.card}>
              <View style={styles.identityRow}>
                <Avatar path={query.data.profile?.avatarUrl ?? null} name={displayName} size={68} />
                <View style={styles.identityMeta}>
                  <Text style={styles.displayName} numberOfLines={2}>
                    {displayName}
                  </Text>
                  <Text style={ui.caption} numberOfLines={1}>
                    {query.data.email || query.data.username}
                  </Text>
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
              {query.data.role !== 'ADMIN' && (
                <>
                  <View style={ui.divider} />
                  <Avatar
                    path={query.data.profile?.avatarUrl ?? null}
                    name={displayName}
                    editable
                    hideImage
                  />
                </>
              )}
              <View style={ui.divider} />
              <View style={ui.rowBetween}>
                <Text style={ui.caption}>Ngày tham gia</Text>
                <Text style={[styles.metaValue, ui.tabular]}>
                  {new Date(query.data.createdAt).toLocaleDateString('vi-VN')}
                </Text>
              </View>
            </View>

            <ProfileEditor key={query.data.accountId} account={query.data} />
          </>
        )
      )}

      <Action
        title={busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
        secondary
        busy={busy}
        onPress={() => {
          setBusy(true);
          void logoutUser()
            .catch(() => undefined)
            .finally(() => setBusy(false));
        }}
      />
    </Screen>
  );
}

export function PublicProfileScreen() {
  const { accountId } = useLocalSearchParams<{ accountId: string }>();
  const session = useSession();
  const query = usePublicProfile(accountId ?? '');

  if (!session?.tokens) return <Redirect href="/" />;

  return (
    <Screen
      title="Hồ sơ đối tác"
      backLabel="Hồ sơ"
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/tai-khoan'))}
    >
      {query.isPending ? (
        <Loading label="Đang tải hồ sơ đối tác…" />
      ) : query.error ? (
        <Failure error={query.error} retry={() => void query.refetch()} />
      ) : (
        query.data && (
          <View style={ui.card}>
            <View style={styles.identityRow}>
              <Avatar path={query.data.avatarUrl} name={query.data.displayName} size={68} />
              <View style={styles.identityMeta}>
                <Text style={styles.displayName}>{query.data.displayName}</Text>
                <Text style={ui.subtitle}>
                  {[query.data.district, query.data.province].filter(Boolean).join(', ') ||
                    'Chưa cập nhật khu vực'}
                </Text>
              </View>
            </View>
            <View style={ui.divider} />
            <View style={ui.rowBetween}>
              <Text style={ui.caption}>Ngày tham gia</Text>
              <Text style={[styles.metaValue, ui.tabular]}>
                {new Date(query.data.joinedAt).toLocaleDateString('vi-VN')}
              </Text>
            </View>
          </View>
        )
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  identityMeta: { flex: 1, gap: 6 },
  displayName: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: colors.brand900,
  },
  metaValue: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
});
