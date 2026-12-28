import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { z } from 'zod';
import { colors, radius, spacing } from '@agri/design-tokens';
import type { DisputeDecisionBody } from '@agri/api-client';
import type { DepositItem } from '@agri/contracts';
import { AuthenticatedImage } from '../../../shared/ui/AuthenticatedImage';
import {
  Action,
  Banner,
  EmptyState,
  Failure,
  Field,
  FilterChip,
  Loading,
  PressableCard,
  Screen,
  SegmentedControl,
  StatusBadge,
  ui,
  type BadgeTone,
} from '../../../shared/ui/Screen';
import { formatDate, formatDateTime, formatVND, shortCode } from '../../../shared/utils/formatters';
import { useSession } from '../../users/hooks/useUsers';
import { useConversations } from '../../chat/hooks/useChat';
import {
  useAcceptContract,
  useAdminCompleteContract,
  useAdminDisputes,
  useAdminOpenDispute,
  useCompleteContract,
  useContract,
  useContractsByIds,
  useDecideDispute,
  useDeposits,
  useDispute,
  useDisputeEvidence,
  useOpenDispute,
  usePayDeposit,
  useReleaseDeposit,
  useRespondDispute,
  useReverseDecision,
  useReviewDispute,
} from '../hooks/usePayments';

const CONTRACT_LABELS: Record<string, string> = {
  CREATED: 'Chờ nông dân duyệt',
  PENDING_DEPOSIT: 'Chờ nạp cọc',
  ACTIVE: 'Đang hiệu lực',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
};

const DEPOSIT_LABELS: Record<string, string> = {
  PENDING: 'Chờ nạp cọc',
  LOCKED: 'Đang giữ cọc',
  RELEASABLE: 'Có thể rút',
  RELEASED: 'Đã rút',
  REFUNDED: 'Đã hoàn',
  FORFEITED: 'Chuyển cho nông dân',
};

const DISPUTE_LABELS: Record<string, string> = {
  OPEN: 'Chờ tiếp nhận',
  UNDER_REVIEW: 'Đang xem xét',
  RESOLVED: 'Đã giải quyết',
};

const REASON_LABELS: Record<string, string> = {
  DELIVERY_ISSUE: 'Chậm lịch giao nhận',
  QUALITY_MISMATCH: 'Chất lượng không đúng',
  QUANTITY_SHORTAGE: 'Thiếu sản lượng',
  PAYMENT_ISSUE: 'Vấn đề tiền cọc',
  OTHER: 'Lý do khác',
};

const OUTCOME_LABELS: Record<DisputeDecisionBody['outcome'], string> = {
  NO_VIOLATION: 'Không vi phạm',
  INSUFFICIENT_EVIDENCE: 'Thiếu bằng chứng',
  FARMER_VIOLATION: 'Nông dân vi phạm',
  TRADER_VIOLATION: 'Thương lái vi phạm',
  MUTUAL_CANCEL: 'Đồng thuận hủy',
};

const DEPOSIT_DISPOSITION_LABELS: Record<string, string> = {
  NONE: 'Không đổi cọc',
  REFUND_TO_TRADER: 'Hoàn thương lái',
  FORFEIT_TO_FARMER: 'Chuyển nông dân',
  KEEP_HELD: 'Giữ cọc',
  RELEASE_TO_FARMER: 'Giải phóng cọc',
};

const FARMER_VIOLATIONS = [
  { code: 'F01', points: '1', label: 'F01 (1đ) Giao trễ nhẹ' },
  { code: 'F02', points: '2', label: 'F02 (2đ) Thiếu số lượng' },
  { code: 'F03', points: '2', label: 'F03 (2đ) Sai chất lượng vừa' },
  { code: 'F04', points: '3', label: 'F04 (3đ) Vi phạm giao nhận' },
  { code: 'F05', points: '2', label: 'F05 (2đ) Chậm đối soát' },
  { code: 'F06', points: '3', label: 'F06 (3đ) Sai chất lượng nặng' },
  { code: 'F07', points: '3', label: 'F07 (3đ) Không giao hàng' },
  { code: 'F08', points: '5', label: 'F08 (5đ) Hủy đơn phương / gian lận' },
] as const;

const TRADER_VIOLATIONS = [
  { code: 'T01', points: '1', label: 'T01 (1đ) Chậm tiếp nhận nhẹ' },
  { code: 'T02', points: '2', label: 'T02 (2đ) Trì hoãn xác nhận' },
  { code: 'T03', points: '2', label: 'T03 (2đ) Đổi điều kiện sai hẹn' },
  { code: 'T04', points: '3', label: 'T04 (3đ) Không nhận hàng' },
  { code: 'T05', points: '3', label: 'T05 (3đ) Chậm đối soát' },
  { code: 'T06', points: '3', label: 'T06 (3đ) Vi phạm nghiêm trọng' },
  { code: 'T07', points: '5', label: 'T07 (5đ) Bỏ cọc / không thực hiện' },
  { code: 'T08', points: '2', label: 'T08 (2đ) Khiếu nại sai sự thật' },
] as const;

function makeUuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function toneOf(status: string): BadgeTone {
  if (['ACTIVE', 'COMPLETED', 'LOCKED', 'RELEASABLE', 'RELEASED', 'RESOLVED'].includes(status)) {
    return 'success';
  }
  if (['FORFEITED', 'CANCELLED'].includes(status)) return 'danger';
  return 'warning';
}

export function PaymentsScreen() {
  const session = useSession();
  const params = useLocalSearchParams<{ view?: string }>();
  const isAdmin = session?.role === 'ADMIN';
  const [segment, setSegment] = useState<'contracts' | 'disputes'>(
    params.view === 'disputes' ? 'disputes' : 'contracts',
  );
  const [adminFilter, setAdminFilter] = useState('');
  const [adminOpenFiling, setAdminOpenFiling] = useState(false);
  const [filingContractId, setFilingContractId] = useState('');
  const [filingOnBehalfId, setFilingOnBehalfId] = useState('');
  const [filingReasonCode, setFilingReasonCode] = useState('DELIVERY_ISSUE');
  const [filingDesc, setFilingDesc] = useState('');
  const [filingNote, setFilingNote] = useState('');
  const [filingError, setFilingError] = useState('');
  const adminOpenDispute = useAdminOpenDispute();

  useEffect(() => {
    setSegment(params.view === 'disputes' ? 'disputes' : 'contracts');
  }, [params.view]);

  const conversations = useConversations();
  const deposits = useDeposits(!isAdmin);
  const adminDisputes = useAdminDisputes(adminFilter);

  const roomContracts = (conversations.data?.pages.flatMap((p) => p.data) ?? [])
    .map((r) => r.contractId)
    .filter((id): id is string => Boolean(id));
  const depositItems = deposits.data?.pages.flatMap((p) => p.data) ?? [];
  const depositByContract = new Map<string, DepositItem>(
    depositItems.map((item) => [item.contractId, item]),
  );
  const allContractIds = [
    ...new Set([...roomContracts, ...depositItems.map((item) => item.contractId)]),
  ];
  const contractQueries = useContractsByIds(isAdmin ? [] : allContractIds);
  const contracts = contractQueries.flatMap((q) => (q.data ? [q.data] : []));
  const disputesList = contracts.filter((c) => c.disputeSummary);

  if (!session?.tokens) return <Redirect href="/" />;

  if (isAdmin) {
    const items = adminDisputes.data?.pages.flatMap((p) => p.items) ?? [];
    return (
      <Screen
        title="Tranh chấp"
        subtitle="Quản trị xem xét hồ sơ tranh chấp và xử lý cọc mô phỏng 5%."
        refreshing={adminDisputes.isRefetching}
        onRefresh={() => void adminDisputes.refetch()}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {[
            { value: '', label: 'Tất cả' },
            { value: 'OPEN', label: 'Chờ tiếp nhận' },
            { value: 'UNDER_REVIEW', label: 'Đang xem xét' },
            { value: 'RESOLVED', label: 'Đã giải quyết' },
          ].map((opt) => (
            <FilterChip
              key={opt.value || 'all'}
              label={opt.label}
              active={adminFilter === opt.value}
              onPress={() => setAdminFilter(opt.value)}
            />
          ))}
        </ScrollView>

        <Action
          title={adminOpenFiling ? 'Đóng biểu mẫu mở hộ' : '+ Mở tranh chấp thay mặt'}
          secondary={adminOpenFiling}
          compact
          onPress={() => setAdminOpenFiling((open) => !open)}
        />

        {adminOpenFiling && (
          <View style={ui.card}>
            <Text style={ui.sectionTitle}>Mở tranh chấp thay mặt người dùng</Text>
            <Field
              label="Mã hợp đồng (UUID)"
              placeholder="UUID hợp đồng"
              value={filingContractId}
              onChangeText={setFilingContractId}
              autoCapitalize="none"
            />
            <Field
              label="Tài khoản được đại diện (UUID)"
              placeholder="UUID nông dân hoặc thương lái"
              value={filingOnBehalfId}
              onChangeText={setFilingOnBehalfId}
              autoCapitalize="none"
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {Object.entries(REASON_LABELS).map(([code, label]) => (
                <FilterChip
                  key={code}
                  label={label}
                  active={filingReasonCode === code}
                  onPress={() => setFilingReasonCode(code)}
                />
              ))}
            </ScrollView>
            <Field
              label="Mô tả tranh chấp"
              placeholder="Nêu rõ sự cố và yêu cầu xử lý…"
              multiline
              value={filingDesc}
              onChangeText={setFilingDesc}
            />
            <Field
              label="Ghi chú xác minh danh tính"
              placeholder="Ví dụ: Đã xác minh qua hotline…"
              multiline
              value={filingNote}
              onChangeText={setFilingNote}
            />
            {filingError || adminOpenDispute.error ? (
              <Banner
                message={filingError || adminOpenDispute.error?.message || ''}
                tone="error"
              />
            ) : null}
            <Action
              title={adminOpenDispute.isPending ? 'Đang mở hồ sơ…' : 'Tạo hồ sơ thay mặt'}
              busy={adminOpenDispute.isPending}
              onPress={() => {
                setFilingError('');
                if (!z.uuid().safeParse(filingContractId.trim()).success) {
                  setFilingError('Mã hợp đồng phải là UUID hợp lệ.');
                  return;
                }
                if (!z.uuid().safeParse(filingOnBehalfId.trim()).success) {
                  setFilingError('Mã tài khoản được đại diện phải là UUID hợp lệ.');
                  return;
                }
                if (!filingDesc.trim() || !filingNote.trim()) {
                  setFilingError('Vui lòng nhập đầy đủ mô tả và ghi chú xác minh.');
                  return;
                }
                adminOpenDispute.mutate(
                  {
                    contractId: filingContractId.trim(),
                    body: {
                      onBehalfOfAccountId: filingOnBehalfId.trim(),
                      reasonCode: filingReasonCode,
                      description: filingDesc.trim(),
                      verificationNote: filingNote.trim(),
                    },
                  },
                  {
                    onSuccess: (created) => {
                      setAdminOpenFiling(false);
                      setFilingContractId('');
                      setFilingOnBehalfId('');
                      setFilingDesc('');
                      setFilingNote('');
                      router.push({
                        pathname: '/thanh-toan/tranh-chap/[disputeId]',
                        params: { disputeId: created.disputeId },
                      });
                    },
                    onError: (err) => setFilingError(err.message),
                  },
                );
              }}
            />
          </View>
        )}

        {adminDisputes.isPending ? (
          <Loading label="Đang tải hồ sơ tranh chấp…" />
        ) : adminDisputes.error ? (
          <Failure error={adminDisputes.error} retry={() => void adminDisputes.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title="Không có hồ sơ tranh chấp"
            description="Không có tranh chấp phù hợp bộ lọc hiện tại."
          />
        ) : (
          <>
            {items.map((item, idx) => {
              const assignmentLabel =
                item.status === 'OPEN'
                  ? 'Chờ tiếp nhận'
                  : item.assignedAdminId === session.accountId
                    ? 'Bạn phụ trách'
                    : 'Admin khác phụ trách';
              return (
                <PressableCard
                  key={item.disputeId}
                  index={idx}
                  onPress={() =>
                    router.push({
                      pathname: '/thanh-toan/tranh-chap/[disputeId]',
                      params: { disputeId: item.disputeId },
                    })
                  }
                  style={ui.card}
                >
                  <View style={ui.rowBetween}>
                    <Text style={styles.cardTitle}>TC-{shortCode(item.disputeId)}</Text>
                    <StatusBadge
                      label={DISPUTE_LABELS[item.status] ?? item.status}
                      tone={toneOf(item.status)}
                    />
                  </View>
                  <Text style={ui.subtitle}>{item.description}</Text>
                  <Text style={[ui.caption, ui.tabular]}>
                    Hợp đồng HĐ-{shortCode(item.contractId)} ·{' '}
                    {REASON_LABELS[item.reasonCode] ?? item.reasonCode} · {assignmentLabel}
                  </Text>
                </PressableCard>
              );
            })}
            {adminDisputes.hasNextPage && (
              <Action
                title={adminDisputes.isFetchingNextPage ? 'Đang tải thêm…' : 'Xem thêm hồ sơ'}
                secondary
                busy={adminDisputes.isFetchingNextPage}
                onPress={() => void adminDisputes.fetchNextPage()}
              />
            )}
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen
      title="Hợp đồng & Cọc"
      subtitle="Cọc 5% trên ứng dụng mang tính mô phỏng cho môi trường kiểm thử."
      refreshing={conversations.isRefetching || deposits.isRefetching}
      onRefresh={() => {
        void conversations.refetch();
        void deposits.refetch();
        contractQueries.forEach((q) => void q.refetch());
      }}
    >
      <SegmentedControl
        options={[
          { label: 'Hợp đồng & Cọc', value: 'contracts' as const },
          { label: 'Tranh chấp', value: 'disputes' as const },
        ]}
        value={segment}
        onChange={setSegment}
      />

      {deposits.error && <Failure error={deposits.error} retry={() => void deposits.refetch()} />}

      {segment === 'contracts' ? (
        conversations.isPending || deposits.isPending ? (
          <Loading label="Đang tải hợp đồng…" />
        ) : contracts.length === 0 ? (
          <EmptyState
            title="Chưa có hợp đồng"
            description="Sau khi báo giá được chấp nhận, thương lái có thể soạn hợp đồng ngay trong Tin nhắn."
            actionLabel="Mở tin nhắn"
            onAction={() => router.replace('/chat')}
          />
        ) : (
          contracts.map((contract, idx) => {
            const dep = depositByContract.get(contract.contractId);
            return (
              <PressableCard
                key={contract.contractId}
                index={idx}
                onPress={() =>
                  router.push({
                    pathname: '/thanh-toan/hop-dong/[contractId]',
                    params: { contractId: contract.contractId },
                  })
                }
                style={ui.card}
              >
                <View style={ui.rowBetween}>
                  <Text style={styles.cardTitle}>HĐ-{shortCode(contract.contractId)}</Text>
                  <StatusBadge
                    label={CONTRACT_LABELS[contract.status] ?? contract.status}
                    tone={toneOf(contract.status)}
                  />
                </View>
                <Text style={[styles.amountText, ui.tabular]}>
                  {formatVND(contract.totalAmount)}
                </Text>
                <View style={ui.row}>
                  <StatusBadge
                    label={dep ? (DEPOSIT_LABELS[dep.status] ?? dep.status) : 'Chờ tạo cọc'}
                    tone={dep ? toneOf(dep.status) : 'warning'}
                  />
                  <Text style={[ui.caption, ui.tabular]}>
                    Giao: {formatDate(contract.deliveryDate)}
                  </Text>
                </View>
              </PressableCard>
            );
          })
        )
      ) : conversations.isPending ||
        deposits.isPending ||
        contractQueries.some((q) => q.isPending) ? (
        <Loading label="Đang tải tranh chấp…" />
      ) : disputesList.length === 0 ? (
        <EmptyState
          title="Chưa có tranh chấp"
          description="Nếu có vấn đề giao nhận, bạn có thể mở tranh chấp trong chi tiết hợp đồng."
        />
      ) : (
        disputesList.map((contract, idx) => {
          const summary = contract.disputeSummary!;
          return (
            <PressableCard
              key={summary.disputeId}
              index={idx}
              onPress={() =>
                router.push({
                  pathname: '/thanh-toan/tranh-chap/[disputeId]',
                  params: { disputeId: summary.disputeId },
                })
              }
              style={ui.card}
            >
              <View style={ui.rowBetween}>
                <Text style={styles.cardTitle}>TC-{shortCode(summary.disputeId)}</Text>
                <StatusBadge
                  label={DISPUTE_LABELS[summary.status] ?? summary.status}
                  tone={toneOf(summary.status)}
                />
              </View>
              <Text style={[ui.caption, ui.tabular]}>
                Hợp đồng HĐ-{shortCode(contract.contractId)} ·{' '}
                {summary.depositHold ? 'Đang tạm giữ cọc' : 'Không giữ cọc'}
              </Text>
            </PressableCard>
          );
        })
      )}
    </Screen>
  );
}

export function ContractDetailScreen() {
  const { contractId = '' } = useLocalSearchParams<{ contractId: string }>();
  const session = useSession();
  const query = useContract(contractId);
  const deposits = useDeposits(session?.role !== 'ADMIN');
  const accept = useAcceptContract();
  const pay = usePayDeposit();
  const complete = useCompleteContract();
  const release = useReleaseDeposit();
  const openDispute = useOpenDispute();

  const [disputeOpen, setDisputeOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState('DELIVERY_ISSUE');
  const [description, setDescription] = useState('');
  const [feedback, setFeedback] = useState('');
  const [errorText, setErrorText] = useState('');

  if (!session?.tokens) return <Redirect href="/" />;

  const contract = query.data;
  const deposit = deposits.data?.pages
    .flatMap((p) => p.data)
    .find((d) => d.contractId === contractId);

  return (
    <Screen
      title="Chi tiết hợp đồng"
      backLabel="Hợp đồng"
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/thanh-toan'))}
      refreshing={query.isRefetching}
      onRefresh={() => {
        void query.refetch();
        void deposits.refetch();
      }}
    >
      {query.isPending ? (
        <Loading label="Đang tải hợp đồng…" />
      ) : query.error ? (
        <Failure error={query.error} retry={() => void query.refetch()} />
      ) : contract ? (
        <>
          <View style={ui.card}>
            <View style={ui.rowBetween}>
              <Text style={styles.cardTitle}>HĐ-{shortCode(contract.contractId)}</Text>
              <StatusBadge
                label={CONTRACT_LABELS[contract.status] ?? contract.status}
                tone={toneOf(contract.status)}
              />
            </View>
            <Text style={[styles.amountLarge, ui.tabular]}>{formatVND(contract.totalAmount)}</Text>
            <Text style={[ui.caption, ui.tabular]}>
              Ngày giao dự kiến: {formatDate(contract.deliveryDate)}
            </Text>
            <View style={ui.divider} />
            <Text style={ui.label}>Điều khoản</Text>
            <Text style={ui.subtitle}>{contract.terms}</Text>
            {deposit && (
              <>
                <View style={ui.divider} />
                <View style={ui.rowBetween}>
                  <Text style={ui.label}>Cọc mô phỏng 5%</Text>
                  <StatusBadge
                    label={DEPOSIT_LABELS[deposit.status] ?? deposit.status}
                    tone={toneOf(deposit.status)}
                  />
                </View>
                <Text style={[styles.amountText, ui.tabular]}>
                  {formatVND(deposit.depositAmount)}
                </Text>
              </>
            )}
          </View>

          {feedback ? <Banner message={feedback} tone="success" /> : null}
          {errorText ? <Banner message={errorText} tone="error" /> : null}

          <View style={ui.card}>
            <Text style={ui.sectionTitle}>Thao tác</Text>
            {session.role === 'FARMER' && contract.status === 'CREATED' && (
              <Action
                title="Chấp nhận điều khoản"
                busy={accept.isPending}
                onPress={() => {
                  setErrorText('');
                  accept.mutate(contract.contractId, {
                    onSuccess: () => setFeedback('Đã chấp nhận điều khoản hợp đồng.'),
                    onError: (err) => setErrorText(err.message),
                  });
                }}
              />
            )}
            {session.role === 'TRADER' && contract.status === 'PENDING_DEPOSIT' && deposit && (
              <Action
                title="Nạp cọc mô phỏng 5%"
                busy={pay.isPending}
                onPress={() => {
                  setErrorText('');
                  pay.mutate(deposit.paymentTrackingId, {
                    onSuccess: () => setFeedback('Đã nạp cọc mô phỏng 5%.'),
                    onError: (err) => setErrorText(err.message),
                  });
                }}
              />
            )}
            {session.role === 'TRADER' && contract.status === 'ACTIVE' && (
              <Action
                title="Xác nhận hoàn tất giao dịch"
                busy={complete.isPending}
                onPress={() => {
                  setErrorText('');
                  complete.mutate(contract.contractId, {
                    onSuccess: () => setFeedback('Đã xác nhận hoàn tất giao dịch.'),
                    onError: (err) => setErrorText(err.message),
                  });
                }}
              />
            )}
            {session.role === 'FARMER' && deposit?.status === 'RELEASABLE' && (
              <Action
                title="Yêu cầu rút cọc mô phỏng"
                busy={release.isPending}
                onPress={() => {
                  setErrorText('');
                  release.mutate(deposit.paymentTrackingId, {
                    onSuccess: () => setFeedback('Đã yêu cầu rút cọc mô phỏng.'),
                    onError: (err) => setErrorText(err.message),
                  });
                }}
              />
            )}
            <Action
              title="Mở phòng chat"
              secondary
              onPress={() =>
                router.push({
                  pathname: '/chat/[conversationId]',
                  params: { conversationId: contract.conversationId },
                })
              }
            />
            {contract.disputeSummary ? (
              <Action
                title="Xem hồ sơ tranh chấp"
                secondary
                onPress={() =>
                  router.push({
                    pathname: '/thanh-toan/tranh-chap/[disputeId]',
                    params: { disputeId: contract.disputeSummary!.disputeId },
                  })
                }
              />
            ) : (
              (contract.status === 'ACTIVE' || contract.status === 'COMPLETED') &&
              session.role !== 'ADMIN' && (
                <Action
                  title={disputeOpen ? 'Đóng biểu mẫu tranh chấp' : 'Mở tranh chấp'}
                  danger={!disputeOpen}
                  secondary={disputeOpen}
                  onPress={() => setDisputeOpen((open) => !open)}
                />
              )
            )}
          </View>

          {disputeOpen && (
            <View style={ui.card}>
              <Text style={ui.sectionTitle}>Mở hồ sơ tranh chấp</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {Object.entries(REASON_LABELS).map(([code, label]) => (
                  <FilterChip
                    key={code}
                    label={label}
                    active={reasonCode === code}
                    onPress={() => setReasonCode(code)}
                  />
                ))}
              </ScrollView>
              <Field
                label="Mô tả chi tiết"
                placeholder="Nêu rõ sự cố và yêu cầu xử lý…"
                multiline
                numberOfLines={3}
                value={description}
                onChangeText={setDescription}
              />
              <Action
                title={openDispute.isPending ? 'Đang gửi…' : 'Gửi tranh chấp'}
                danger
                busy={openDispute.isPending}
                onPress={() => {
                  setErrorText('');
                  if (!description.trim()) {
                    setErrorText('Vui lòng nhập mô tả tranh chấp.');
                    return;
                  }
                  openDispute.mutate(
                    {
                      contractId: contract.contractId,
                      reasonCode,
                      description: description.trim(),
                    },
                    {
                      onSuccess: (res) => {
                        setDisputeOpen(false);
                        setDescription('');
                        router.push({
                          pathname: '/thanh-toan/tranh-chap/[disputeId]',
                          params: { disputeId: res.disputeId },
                        });
                      },
                      onError: (err) => setErrorText(err.message),
                    },
                  );
                }}
              />
            </View>
          )}
        </>
      ) : null}
    </Screen>
  );
}

export function DisputeDetailScreen() {
  const { disputeId = '' } = useLocalSearchParams<{ disputeId: string }>();
  const session = useSession();
  const isAdmin = session?.role === 'ADMIN';
  const query = useDispute(disputeId);
  const dispute = query.data;
  const canViewEvidence = Boolean(
    dispute && (!isAdmin || dispute.assignedAdminId === session?.accountId),
  );
  const evidence = useDisputeEvidence(disputeId, canViewEvidence);
  const respond = useRespondDispute();
  const review = useReviewDispute();
  const decide = useDecideDispute();
  const reverse = useReverseDecision();
  const forceComplete = useAdminCompleteContract();

  const [statement, setStatement] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [decisionReason, setDecisionReason] = useState('');
  const [outcome, setOutcome] = useState<DisputeDecisionBody['outcome']>('NO_VIOLATION');
  const [violationCode, setViolationCode] = useState('F01');
  const [depositDisposition, setDepositDisposition] =
    useState<DisputeDecisionBody['depositDisposition']>('NONE');
  const [selectedEvidenceIds, setSelectedEvidenceIds] = useState<string[]>([]);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalEvidenceIds, setReversalEvidenceIds] = useState<string[]>([]);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completeReason, setCompleteReason] = useState('');
  const [completeVersion, setCompleteVersion] = useState('3');
  const [completeEvidenceIds, setCompleteEvidenceIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');
  const [errorText, setErrorText] = useState('');

  if (!session?.tokens) return <Redirect href="/" />;

  const evidenceItems = evidence.data?.pages.flatMap((p) => p.items) ?? [];
  const canReviewOrHandover = Boolean(
    isAdmin &&
      dispute &&
      (dispute.status === 'OPEN' ||
        (dispute.status === 'UNDER_REVIEW' && dispute.assignedAdminId !== session.accountId)),
  );
  const canDecide = Boolean(
    isAdmin &&
      dispute &&
      dispute.status === 'UNDER_REVIEW' &&
      dispute.assignedAdminId === session.accountId,
  );
  const canShowReversal = Boolean(
    isAdmin &&
      dispute &&
      dispute.status === 'RESOLVED' &&
      dispute.decision &&
      !dispute.reversal &&
      (dispute.decisionVersion ?? 1) === 1,
  );
  const canForceComplete = Boolean(
    isAdmin &&
      dispute &&
      dispute.status === 'RESOLVED' &&
      dispute.outcome === 'NO_VIOLATION' &&
      dispute.assignedAdminId === session.accountId,
  );
  const activeViolations =
    outcome === 'FARMER_VIOLATION'
      ? FARMER_VIOLATIONS
      : outcome === 'TRADER_VIOLATION'
        ? TRADER_VIOLATIONS
        : [];
  const toggleId = (list: string[], setter: (next: string[]) => void, id: string) => {
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  };

  return (
    <Screen
      title="Hồ sơ tranh chấp"
      backLabel="Tranh chấp"
      onBack={() =>
        router.canGoBack()
          ? router.back()
          : router.replace({ pathname: '/thanh-toan', params: { view: 'disputes' } })
      }
      refreshing={query.isRefetching}
      onRefresh={() => {
        void query.refetch();
        if (canViewEvidence) void evidence.refetch();
      }}
    >
      {query.isPending ? (
        <Loading label="Đang tải hồ sơ…" />
      ) : query.error ? (
        <Failure error={query.error} retry={() => void query.refetch()} />
      ) : dispute ? (
        <>
          <View style={ui.card}>
            <View style={ui.rowBetween}>
              <Text style={styles.cardTitle}>TC-{shortCode(dispute.disputeId)}</Text>
              <StatusBadge
                label={DISPUTE_LABELS[dispute.status] ?? dispute.status}
                tone={toneOf(dispute.status)}
              />
            </View>
            <Text style={ui.label}>{REASON_LABELS[dispute.reasonCode] ?? dispute.reasonCode}</Text>
            <Text style={ui.subtitle}>{dispute.description}</Text>
            <Text style={[ui.caption, ui.tabular]}>
              Hợp đồng HĐ-{shortCode(dispute.contractId)} ·{' '}
              {dispute.depositHold ? 'Đang giữ cọc mô phỏng' : 'Không giữ cọc'}
            </Text>
            <Text style={ui.caption}>
              Phụ trách:{' '}
              {!dispute.assignedAdminId
                ? 'Chưa phân công'
                : dispute.assignedAdminId === session.accountId
                  ? 'Bạn đang phụ trách'
                  : `Admin (${shortCode(dispute.assignedAdminId)})`}
            </Text>
            {dispute.adminFiling && (
              <>
                <View style={ui.divider} />
                <Text style={ui.label}>Mở thay mặt bởi Admin</Text>
                <Text style={ui.caption}>
                  Đại diện: {shortCode(dispute.adminFiling.onBehalfOfAccountId)} ·{' '}
                  {formatDateTime(dispute.adminFiling.createdAt)}
                </Text>
                <Text style={ui.subtitle}>{dispute.adminFiling.verificationNote}</Text>
              </>
            )}
            {dispute.decision && (
              <>
                <View style={ui.divider} />
                <Text style={ui.sectionTitle}>Quyết định xử lý</Text>
                <Text style={ui.subtitle}>{dispute.decision.reason}</Text>
                <Text style={ui.caption}>
                  Kết quả:{' '}
                  {OUTCOME_LABELS[dispute.decision.outcome as DisputeDecisionBody['outcome']] ??
                    dispute.decision.outcome}{' '}
                  · Cọc:{' '}
                  {DEPOSIT_DISPOSITION_LABELS[dispute.decision.depositDisposition] ??
                    dispute.decision.depositDisposition}
                </Text>
              </>
            )}
            {dispute.reversal && (
              <>
                <View style={ui.divider} />
                <Text style={ui.sectionTitle}>Quyết định đã được đảo ngược</Text>
                <Text style={ui.subtitle}>{dispute.reversal.reason}</Text>
                <Text style={[ui.caption, ui.tabular]}>
                  {formatDateTime(dispute.reversal.createdAt)} ·{' '}
                  {dispute.reversal.evidenceRefs.length} bằng chứng
                </Text>
              </>
            )}
          </View>

          {feedback ? <Banner message={feedback} tone="success" /> : null}
          {errorText ? <Banner message={errorText} tone="error" /> : null}

          <View style={ui.card}>
            <Text style={ui.sectionTitle}>
              Bằng chứng ({canViewEvidence ? evidenceItems.length : 'Chờ tiếp nhận'})
            </Text>
            {!canViewEvidence ? (
              <Text style={ui.caption}>
                Bằng chứng chỉ khả dụng sau khi bạn tiếp nhận xem xét hồ sơ này.
              </Text>
            ) : evidence.isPending ? (
              <Loading label="Đang tải bằng chứng…" />
            ) : evidence.error ? (
              <Failure error={evidence.error} retry={() => void evidence.refetch()} />
            ) : evidenceItems.length === 0 ? (
              <Text style={ui.caption}>Chưa có tệp bằng chứng đính kèm.</Text>
            ) : (
              evidenceItems.map((ev) => (
                <View key={ev.evidenceId} style={styles.evidenceItem}>
                  <Text style={ui.label}>{ev.description || ev.contentType}</Text>
                  <AuthenticatedImage
                    path={ev.downloadUrl}
                    retryable
                    resizeMode="cover"
                    style={styles.evidenceImage}
                    accessibilityLabel={ev.description || 'Ảnh bằng chứng'}
                  />
                  <Text style={[ui.caption, ui.tabular]}>{formatDateTime(ev.createdAt)}</Text>
                </View>
              ))
            )}
          </View>

          {!isAdmin && dispute.status !== 'RESOLVED' && (
            <View style={ui.card}>
              <Text style={ui.sectionTitle}>Gửi phản hồi</Text>
              <Field
                label="Nội dung giải trình"
                placeholder="Trình bày tình huống và đề xuất…"
                multiline
                value={statement}
                onChangeText={setStatement}
              />
              <Action
                title={respond.isPending ? 'Đang gửi…' : 'Gửi giải trình'}
                busy={respond.isPending}
                onPress={() => {
                  setErrorText('');
                  if (!statement.trim()) {
                    setErrorText('Vui lòng nhập nội dung phản hồi.');
                    return;
                  }
                  respond.mutate(
                    { disputeId: dispute.disputeId, statement: statement.trim() },
                    {
                      onSuccess: () => {
                        setStatement('');
                        setFeedback('Đã gửi phản hồi tranh chấp.');
                      },
                      onError: (err) => setErrorText(err.message),
                    },
                  );
                }}
              />
            </View>
          )}

          {canReviewOrHandover && (
            <View style={ui.card}>
              <Text style={ui.sectionTitle}>
                {dispute.status === 'OPEN' ? 'Tiếp nhận xem xét' : 'Nhận bàn giao xem xét'}
              </Text>
              <Field
                label={dispute.status === 'OPEN' ? 'Ghi chú tiếp nhận' : 'Ghi chú bàn giao'}
                placeholder="Đang đối chiếu bằng chứng hai bên"
                value={adminNote}
                onChangeText={setAdminNote}
              />
              <Action
                title={
                  review.isPending
                    ? 'Đang cập nhật…'
                    : dispute.status === 'OPEN'
                      ? 'Tiếp nhận hồ sơ'
                      : 'Nhận bàn giao hồ sơ'
                }
                busy={review.isPending}
                onPress={() => {
                  setErrorText('');
                  review.mutate(
                    {
                      disputeId: dispute.disputeId,
                      note:
                        adminNote.trim() ||
                        (dispute.status === 'OPEN'
                          ? 'Admin tiếp nhận xem xét.'
                          : 'Admin nhận bàn giao xem xét.'),
                      expectedVersion: dispute.stateVersion,
                    },
                    {
                      onSuccess: () => setFeedback('Đã chuyển hồ sơ sang quyền phụ trách của bạn.'),
                      onError: (err) => setErrorText(err.message),
                    },
                  );
                }}
              />
            </View>
          )}

          {canDecide && (
            <View style={ui.card}>
              <Text style={ui.sectionTitle}>Đưa ra quyết định</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {(
                  [
                    'NO_VIOLATION',
                    'INSUFFICIENT_EVIDENCE',
                    'FARMER_VIOLATION',
                    'TRADER_VIOLATION',
                    'MUTUAL_CANCEL',
                  ] as const
                ).map((id) => (
                  <FilterChip
                    key={id}
                    label={OUTCOME_LABELS[id]}
                    active={outcome === id}
                    onPress={() => {
                      setOutcome(id);
                      if (id === 'FARMER_VIOLATION') {
                        setViolationCode('F01');
                        setDepositDisposition('REFUND_TO_TRADER');
                      } else if (id === 'TRADER_VIOLATION') {
                        setViolationCode('T01');
                        setDepositDisposition('FORFEIT_TO_FARMER');
                      } else if (id === 'MUTUAL_CANCEL') {
                        setDepositDisposition('REFUND_TO_TRADER');
                      } else {
                        setDepositDisposition('NONE');
                      }
                    }}
                  />
                ))}
              </ScrollView>

              {activeViolations.length > 0 && (
                <>
                  <Text style={ui.caption}>Mã vi phạm & điểm trừ</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipRow}
                  >
                    {activeViolations.map((rule) => (
                      <FilterChip
                        key={rule.code}
                        label={rule.label}
                        active={violationCode === rule.code}
                        onPress={() => setViolationCode(rule.code)}
                      />
                    ))}
                  </ScrollView>
                </>
              )}

              {outcome !== 'NO_VIOLATION' && outcome !== 'INSUFFICIENT_EVIDENCE' && (
                <>
                  <Text style={ui.caption}>Xử lý cọc mô phỏng 5%</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipRow}
                  >
                    {(['REFUND_TO_TRADER', 'FORFEIT_TO_FARMER', 'NONE'] as const).map((disp) => (
                      <FilterChip
                        key={disp}
                        label={DEPOSIT_DISPOSITION_LABELS[disp]}
                        active={depositDisposition === disp}
                        onPress={() => setDepositDisposition(disp)}
                      />
                    ))}
                  </ScrollView>
                </>
              )}

              {evidenceItems.length > 0 && (
                <View style={styles.checkboxGroup}>
                  <Text style={ui.label}>
                    Chọn bằng chứng căn cứ ({selectedEvidenceIds.length} đã chọn)
                  </Text>
                  {evidenceItems.map((ev) => {
                    const checked = selectedEvidenceIds.includes(ev.evidenceId);
                    return (
                      <Pressable
                        key={ev.evidenceId}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked }}
                        onPress={() =>
                          toggleId(selectedEvidenceIds, setSelectedEvidenceIds, ev.evidenceId)
                        }
                        style={[styles.checkRow, checked && styles.checkRowActive]}
                      >
                        <View style={[styles.checkBox, checked && styles.checkBoxActive]}>
                          {checked && <Text style={styles.checkMark}>✓</Text>}
                        </View>
                        <Text style={ui.caption} numberOfLines={2}>
                          {ev.description || 'Ảnh bằng chứng'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <Field
                label="Lý do quyết định"
                placeholder="Nêu căn cứ giải quyết"
                multiline
                value={decisionReason}
                onChangeText={setDecisionReason}
              />
              <Action
                title={decide.isPending ? 'Đang lưu…' : 'Chốt quyết định'}
                busy={decide.isPending}
                onPress={() => {
                  setErrorText('');
                  const reason = decisionReason.trim();
                  if (!reason) {
                    setErrorText('Vui lòng nhập lý do quyết định.');
                    return;
                  }
                  const isViolation =
                    outcome === 'FARMER_VIOLATION' || outcome === 'TRADER_VIOLATION';
                  const liableId =
                    outcome === 'FARMER_VIOLATION'
                      ? (dispute.farmerId ?? '')
                      : outcome === 'TRADER_VIOLATION'
                        ? (dispute.traderId ?? '')
                        : '';
                  if (isViolation && selectedEvidenceIds.length === 0) {
                    setErrorText('Quyết định xử phạt yêu cầu chọn ít nhất 1 bằng chứng.');
                    return;
                  }
                  if (outcome === 'MUTUAL_CANCEL' && selectedEvidenceIds.length < 2) {
                    setErrorText('Đồng thuận hủy yêu cầu chọn tối thiểu 2 bằng chứng.');
                    return;
                  }
                  if (isViolation && !z.uuid().safeParse(liableId).success) {
                    setErrorText('Chưa xác định được tài khoản bên vi phạm.');
                    return;
                  }
                  const rule = activeViolations.find((r) => r.code === violationCode);
                  decide.mutate(
                    {
                      disputeId: dispute.disputeId,
                      body: {
                        decisionId: makeUuidV4(),
                        expectedVersion: dispute.stateVersion,
                        outcome,
                        liableAccountId: isViolation ? liableId : null,
                        violationCode: isViolation ? violationCode : null,
                        penaltyPoints: isViolation ? (rule?.points ?? '1') : null,
                        depositDisposition:
                          outcome === 'NO_VIOLATION' || outcome === 'INSUFFICIENT_EVIDENCE'
                            ? 'NONE'
                            : depositDisposition,
                        reason,
                        evidenceRefs: selectedEvidenceIds,
                      },
                    },
                    {
                      onSuccess: () => setFeedback('Đã chốt quyết định xử lý tranh chấp.'),
                      onError: (err) => setErrorText(err.message),
                    },
                  );
                }}
              />
            </View>
          )}

          {canShowReversal && dispute.decision && (
            <View style={ui.card}>
              <Text style={ui.sectionTitle}>Đảo ngược quyết định xử lý</Text>
              {dispute.decision.adminId === session.accountId ? (
                <Text style={ui.caption}>
                  Cần một quản trị viên độc lập khác thực hiện đảo ngược quyết định do chính bạn ban
                  hành.
                </Text>
              ) : (
                <>
                  {evidenceItems.length > 0 && (
                    <View style={styles.checkboxGroup}>
                      <Text style={ui.label}>
                        Bằng chứng căn cứ ({reversalEvidenceIds.length} đã chọn)
                      </Text>
                      {evidenceItems.map((ev) => {
                        const checked = reversalEvidenceIds.includes(ev.evidenceId);
                        return (
                          <Pressable
                            key={ev.evidenceId}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked }}
                            onPress={() =>
                              toggleId(reversalEvidenceIds, setReversalEvidenceIds, ev.evidenceId)
                            }
                            style={[styles.checkRow, checked && styles.checkRowActive]}
                          >
                            <View style={[styles.checkBox, checked && styles.checkBoxActive]}>
                              {checked && <Text style={styles.checkMark}>✓</Text>}
                            </View>
                            <Text style={ui.caption} numberOfLines={2}>
                              {ev.description || 'Ảnh bằng chứng'}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                  <Field
                    label="Lý do đảo ngược"
                    placeholder="Nêu rõ căn cứ đảo ngược…"
                    multiline
                    value={reversalReason}
                    onChangeText={setReversalReason}
                  />
                  <Action
                    title={reverse.isPending ? 'Đang đảo ngược…' : 'Xác nhận đảo ngược'}
                    busy={reverse.isPending}
                    onPress={() => {
                      setErrorText('');
                      if (reversalEvidenceIds.length < 1 || reversalEvidenceIds.length > 20) {
                        setErrorText('Đảo ngược quyết định yêu cầu chọn từ 1 đến 20 bằng chứng.');
                        return;
                      }
                      if (!reversalReason.trim()) {
                        setErrorText('Vui lòng nhập lý do đảo ngược.');
                        return;
                      }
                      reverse.mutate(
                        {
                          decisionId: dispute.decision!.decisionId,
                          body: {
                            reversalDecisionId: makeUuidV4(),
                            reason: reversalReason.trim(),
                            evidenceRefs: reversalEvidenceIds,
                          },
                        },
                        {
                          onSuccess: () => {
                            setReversalReason('');
                            setReversalEvidenceIds([]);
                            setFeedback('Đã đảo ngược quyết định xử lý.');
                          },
                          onError: (err) => setErrorText(err.message),
                        },
                      );
                    }}
                  />
                </>
              )}
            </View>
          )}

          {canForceComplete && (
            <View style={ui.card}>
              <Text style={ui.sectionTitle}>Hoàn tất hợp đồng thay mặt</Text>
              <Action
                title={completeOpen ? 'Thu gọn' : 'Mở biểu mẫu hoàn tất'}
                secondary
                compact
                onPress={() => setCompleteOpen((open) => !open)}
              />
              {completeOpen && (
                <>
                  <Field
                    label="Phiên bản hợp đồng (expectedVersion)"
                    value={completeVersion}
                    onChangeText={setCompleteVersion}
                    numeric
                    keyboardType="number-pad"
                  />
                  {evidenceItems.length > 0 && (
                    <View style={styles.checkboxGroup}>
                      <Text style={ui.label}>
                        Bằng chứng xác nhận ({completeEvidenceIds.length} đã chọn)
                      </Text>
                      {evidenceItems.map((ev) => {
                        const checked = completeEvidenceIds.includes(ev.evidenceId);
                        return (
                          <Pressable
                            key={ev.evidenceId}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked }}
                            onPress={() =>
                              toggleId(completeEvidenceIds, setCompleteEvidenceIds, ev.evidenceId)
                            }
                            style={[styles.checkRow, checked && styles.checkRowActive]}
                          >
                            <View style={[styles.checkBox, checked && styles.checkBoxActive]}>
                              {checked && <Text style={styles.checkMark}>✓</Text>}
                            </View>
                            <Text style={ui.caption} numberOfLines={2}>
                              {ev.description || 'Ảnh bằng chứng'}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                  <Field
                    label="Lý do hoàn tất hợp đồng"
                    placeholder="Nêu căn cứ xác nhận giao dịch đã hoàn tất…"
                    multiline
                    value={completeReason}
                    onChangeText={setCompleteReason}
                  />
                  <Action
                    title={forceComplete.isPending ? 'Đang hoàn tất…' : 'Xác nhận hoàn tất HĐ'}
                    busy={forceComplete.isPending}
                    onPress={() => {
                      setErrorText('');
                      const ver = Number.parseInt(completeVersion, 10);
                      if (!Number.isInteger(ver) || ver < 1) {
                        setErrorText('expectedVersion phải là số nguyên >= 1.');
                        return;
                      }
                      if (completeEvidenceIds.length < 1 || completeEvidenceIds.length > 20) {
                        setErrorText('Yêu cầu chọn từ 1 đến 20 bằng chứng.');
                        return;
                      }
                      if (!completeReason.trim()) {
                        setErrorText('Vui lòng nhập lý do hoàn tất hợp đồng.');
                        return;
                      }
                      forceComplete.mutate(
                        {
                          contractId: dispute.contractId,
                          body: {
                            reason: completeReason.trim(),
                            evidenceRefs: completeEvidenceIds,
                            expectedVersion: ver,
                          },
                        },
                        {
                          onSuccess: (res) => {
                            setCompleteOpen(false);
                            setFeedback(
                              `Đã hoàn tất HĐ-${shortCode(res.contractId)} (cọc: ${DEPOSIT_LABELS[res.depositStatus] ?? res.depositStatus}).`,
                            );
                          },
                          onError: (err) => setErrorText(err.message),
                        },
                      );
                    }}
                  />
                </>
              )}
            </View>
          )}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipRow: { gap: 8, paddingRight: 8 },
  cardTitle: { fontSize: 16.5, fontWeight: '700', color: colors.brand900 },
  amountText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  amountLarge: { fontSize: 22, fontWeight: '700', color: colors.brand900 },
  evidenceItem: {
    padding: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    gap: spacing.xs,
  },
  evidenceImage: {
    width: '100%',
    height: 180,
    borderRadius: radius.control,
    backgroundColor: colors.card,
  },
  checkboxGroup: {
    gap: spacing.xs,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  checkRowActive: {
    borderColor: colors.brand700,
    backgroundColor: colors.brandSoft,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.muted,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxActive: {
    backgroundColor: colors.brand700,
    borderColor: colors.brand700,
  },
  checkMark: {
    color: colors.card,
    fontSize: 13,
    fontWeight: '700',
  },
});
