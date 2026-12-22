import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { colors, radius, spacing } from '@agri/design-tokens';
import type { DepositItem } from '@agri/contracts';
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
  useAdminDisputes,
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
          items.map((item, idx) => (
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
                {REASON_LABELS[item.reasonCode] ?? item.reasonCode}
              </Text>
            </PressableCard>
          ))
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
  const query = useDispute(disputeId);
  const evidence = useDisputeEvidence(disputeId);
  const respond = useRespondDispute();
  const review = useReviewDispute();
  const decide = useDecideDispute();

  const [statement, setStatement] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [decisionReason, setDecisionReason] = useState('');
  const [outcome, setOutcome] = useState<
    'NO_VIOLATION' | 'INSUFFICIENT_EVIDENCE' | 'MUTUAL_CANCEL'
  >('NO_VIOLATION');
  const [feedback, setFeedback] = useState('');
  const [errorText, setErrorText] = useState('');

  if (!session?.tokens) return <Redirect href="/" />;

  const dispute = query.data;
  const evidenceItems = evidence.data?.pages.flatMap((p) => p.items) ?? [];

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
        void evidence.refetch();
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
            {dispute.decision && (
              <>
                <View style={ui.divider} />
                <Text style={ui.sectionTitle}>Quyết định xử lý</Text>
                <Text style={ui.subtitle}>{dispute.decision.reason}</Text>
                <Text style={ui.caption}>
                  Kết quả: {dispute.decision.outcome} · Cọc: {dispute.decision.depositDisposition}
                </Text>
              </>
            )}
          </View>

          {feedback ? <Banner message={feedback} tone="success" /> : null}
          {errorText ? <Banner message={errorText} tone="error" /> : null}

          <View style={ui.card}>
            <Text style={ui.sectionTitle}>Bằng chứng ({evidenceItems.length})</Text>
            {evidenceItems.length === 0 ? (
              <Text style={ui.caption}>Chưa có tệp bằng chứng đính kèm.</Text>
            ) : (
              evidenceItems.map((ev) => (
                <View key={ev.evidenceId} style={styles.evidenceItem}>
                  <Text style={ui.label}>{ev.description || ev.contentType}</Text>
                  <Text style={[ui.caption, ui.tabular]}>{formatDateTime(ev.createdAt)}</Text>
                </View>
              ))
            )}
          </View>

          {session.role !== 'ADMIN' && dispute.status !== 'RESOLVED' && (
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

          {session.role === 'ADMIN' && dispute.status === 'OPEN' && (
            <View style={ui.card}>
              <Text style={ui.sectionTitle}>Tiếp nhận xem xét</Text>
              <Field
                label="Ghi chú tiếp nhận"
                placeholder="Đang đối chiếu bằng chứng hai bên"
                value={adminNote}
                onChangeText={setAdminNote}
              />
              <Action
                title={review.isPending ? 'Đang cập nhật…' : 'Tiếp nhận hồ sơ'}
                busy={review.isPending}
                onPress={() => {
                  setErrorText('');
                  review.mutate(
                    {
                      disputeId: dispute.disputeId,
                      note: adminNote.trim() || 'Admin tiếp nhận xem xét.',
                      expectedVersion: dispute.stateVersion,
                    },
                    {
                      onSuccess: () => setFeedback('Đã chuyển hồ sơ sang trạng thái đang xem xét.'),
                      onError: (err) => setErrorText(err.message),
                    },
                  );
                }}
              />
            </View>
          )}

          {session.role === 'ADMIN' && dispute.status === 'UNDER_REVIEW' && (
            <View style={ui.card}>
              <Text style={ui.sectionTitle}>Đưa ra quyết định</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {[
                  { id: 'NO_VIOLATION' as const, label: 'Không vi phạm' },
                  { id: 'INSUFFICIENT_EVIDENCE' as const, label: 'Thiếu bằng chứng' },
                  { id: 'MUTUAL_CANCEL' as const, label: 'Đồng thuận hủy' },
                ].map((opt) => (
                  <FilterChip
                    key={opt.id}
                    label={opt.label}
                    active={outcome === opt.id}
                    onPress={() => setOutcome(opt.id)}
                  />
                ))}
              </ScrollView>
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
                  if (!decisionReason.trim()) {
                    setErrorText('Vui lòng nhập lý do quyết định.');
                    return;
                  }
                  const decisionId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
                    /[xy]/g,
                    (c) => {
                      const r = Math.floor(Math.random() * 16);
                      const v = c === 'x' ? r : (r & 0x3) | 0x8;
                      return v.toString(16);
                    },
                  );
                  decide.mutate(
                    {
                      disputeId: dispute.disputeId,
                      body: {
                        decisionId,
                        expectedVersion: dispute.stateVersion,
                        outcome,
                        liableAccountId: null,
                        violationCode: null,
                        penaltyPoints: null,
                        depositDisposition:
                          outcome === 'MUTUAL_CANCEL' ? 'REFUND_TO_TRADER' : 'NONE',
                        reason: decisionReason.trim(),
                        evidenceRefs: [],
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
});
