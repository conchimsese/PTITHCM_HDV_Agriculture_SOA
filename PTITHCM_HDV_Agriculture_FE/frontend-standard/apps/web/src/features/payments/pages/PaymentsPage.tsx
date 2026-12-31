import { tradingApi } from '../../../shared/api/runtime';
import { useConversations } from '../../chat/hooks/useConversations';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError, type DisputeDecisionBody } from '@agri/api-client';
import type { DepositItem, DisputeItem } from '@agri/contracts';
import { paymentsApi } from '../../../shared/api/modules';
import { useAccount } from '../../../shared/hooks/useAccount';
import { MotionDisclosure, MotionTabPill } from '../../../shared/motion/primitives';
import { PrivateImage } from '../../../shared/ui/PrivateImage';
import { UiIcon } from '../../../shared/ui/UiIcon';
import { formatDate, formatVND, humanizeSystemText } from '../../../shared/utils/formatters';

function calcSimulatedDeposit5Percent(totalAmount: string): string {
  const clean = totalAmount.trim();
  const match = clean.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return formatVND(0);
  const whole = BigInt(match[1]);
  const frac = BigInt((match[2] ?? '00').padEnd(2, '0'));
  const totalCents = whole * 100n + frac;
  const depositCents = (totalCents * 5n) / 100n;
  const depositWhole = depositCents / 100n;
  return `${depositWhole.toLocaleString('vi-VN')} ₫`;
}

function depositStatusTone(status: string): string {
  if (['LOCKED', 'RELEASABLE', 'RELEASED', 'ACTIVE', 'COMPLETED', 'RESOLVED'].includes(status)) {
    return 'is-success';
  }
  if (['FORFEITED', 'CANCELLED'].includes(status)) {
    return 'is-danger';
  }
  return 'is-warning';
}

const contractStepLabels = [
  { id: 1, label: 'Tạo hợp đồng' },
  { id: 2, label: 'Nông dân duyệt' },
  { id: 3, label: 'Cọc mô phỏng 5%' },
  { id: 4, label: 'Hoàn tất' },
];

function getContractStepProgress(status: string): { current: number; cancelled: boolean } {
  if (status === 'CANCELLED') return { current: 1, cancelled: true };
  if (status === 'CREATED') return { current: 2, cancelled: false };
  if (status === 'PENDING_DEPOSIT') return { current: 3, cancelled: false };
  if (status === 'ACTIVE') return { current: 4, cancelled: false };
  if (status === 'COMPLETED') return { current: 5, cancelled: false };
  return { current: 1, cancelled: false };
}

const contractStatusLabels: Record<string, string> = {
  CREATED: 'Mới tạo · chờ nông dân duyệt',
  PENDING_DEPOSIT: 'Chờ nạp cọc',
  ACTIVE: 'Đang hiệu lực',
  COMPLETED: 'Đã hoàn tất giao dịch',
  CANCELLED: 'Đã hủy',
};

const depositStatusLabels: Record<string, string> = {
  PENDING: 'Chờ nạp cọc',
  LOCKED: 'Đang giữ cọc mô phỏng',
  RELEASABLE: 'Có thể rút',
  RELEASED: 'Đã rút',
  REFUNDED: 'Đã hoàn',
  FORFEITED: 'Tịch thu cọc',
};

const disputeStatusLabels: Record<string, string> = {
  OPEN: 'Mới mở · chờ Admin tiếp nhận',
  UNDER_REVIEW: 'Đang xem xét',
  RESOLVED: 'Đã giải quyết',
};

const disputeReasonLabels: Record<string, string> = {
  DELIVERY_ISSUE: 'Chậm lịch thu hoạch / giao nhận lúa',
  QUALITY_MISMATCH: 'Chất lượng / độ ẩm lúa không đúng thỏa thuận',
  QUANTITY_SHORTAGE: 'Sản lượng cân thực tế lệch thỏa thuận',
  PAYMENT_ISSUE: 'Vấn đề tiền cọc / thanh toán',
  LATE_DELIVERY: 'Giao nhận trễ hạn',
  OTHER: 'Lý do khác',
};

const disputeOutcomeLabels: Record<string, string> = {
  NO_VIOLATION: 'Không vi phạm',
  INSUFFICIENT_EVIDENCE: 'Chưa đủ bằng chứng',
  FARMER_VIOLATION: 'Nông dân vi phạm',
  TRADER_VIOLATION: 'Thương lái vi phạm',
  MUTUAL_CANCEL: 'Đôi bên đồng thuận hủy',
};

const depositDispositionLabels: Record<string, string> = {
  NONE: 'Không thay đổi cọc',
  KEEP_HELD: 'Tiếp tục giữ cọc mô phỏng',
  RELEASE_TO_FARMER: 'Giải phóng cọc mô phỏng cho nông dân',
  FORFEIT_TO_FARMER: 'Chuyển cọc mô phỏng cho nông dân',
  REFUND_TO_TRADER: 'Hoàn cọc mô phỏng cho thương lái',
};

export function formatPaymentActionError(
  error: unknown,
  context: 'create' | 'accept' | 'pay' | 'complete' | 'release' | 'edit',
): string {
  if (error instanceof ApiError) {
    if (error.code === 'LISTING_NOT_AVAILABLE') {
      return 'Bài bán lúa này đã có thương lái đặt cọc hoặc không còn mở nhận hợp đồng. Vui lòng tải lại để xem trạng thái mới nhất.';
    }
    if (error.code === 'OFFER_NOT_ACCEPTED') {
      return 'Báo giá chưa được nông dân chấp nhận nên chưa thể lập hợp đồng.';
    }
    if (error.code === 'OFFER_PARTICIPANT_MISMATCH') {
      return 'Thông tin nông dân hoặc thương lái không khớp với báo giá.';
    }
    if (error.status === 409) {
      if (context === 'create') {
        return 'Không thể tạo hợp đồng: bài đăng lúa đã được thương lái khác đặt cọc hoặc cuộc trò chuyện này đã có hợp đồng.';
      }
      if (context === 'pay') {
        return 'Không thể nạp cọc mô phỏng: bài đăng lúa đã được chốt cọc bởi giao dịch khác hoặc hợp đồng đã thay đổi trạng thái. Đã tải lại dữ liệu mới nhất.';
      }
      if (context === 'release') {
        return 'Chưa đủ điều kiện rút cọc mô phỏng: cần thương lái xác nhận hoàn tất giao dịch hoặc qua 24 giờ sau ngày giao dự kiến (không có tranh chấp).';
      }
      return 'Trạng thái hợp đồng đã thay đổi trước đó. Hệ thống đã tải lại dữ liệu mới nhất.';
    }
    if (error.status === 503) {
      return 'Dịch vụ liên quan đang tạm gián đoạn nên chưa xác nhận được kết quả. Vui lòng tải lại và kiểm tra trạng thái trước khi thử lại.';
    }
    return humanizeSystemText(error.message);
  }
  if (error instanceof Error) {
    return humanizeSystemText(error.message);
  }
  return 'Không thực hiện được thao tác. Vui lòng thử lại.';
}

function getNextActorNotice(params: {
  status: string;
  depositStatus?: string;
  isFarmerParticipant: boolean;
  isTraderParticipant: boolean;
  disputeStatus?: string;
  depositHold?: boolean;
}): {
  tone: 'is-action' | 'is-waiting' | 'is-success' | 'is-danger';
  title: string;
  detail: string;
} {
  const {
    status,
    depositStatus,
    isFarmerParticipant,
    isTraderParticipant,
    disputeStatus,
    depositHold,
  } = params;

  if (status === 'CANCELLED') {
    return {
      tone: 'is-danger',
      title: 'Hợp đồng đã hủy',
      detail: 'Giao dịch này đã bị hủy và không thể tiếp tục thao tác.',
    };
  }
  if (depositHold || (disputeStatus && disputeStatus !== 'RESOLVED')) {
    return {
      tone: 'is-danger',
      title: 'Đang tạm giữ cọc để xử lý tranh chấp',
      detail:
        'Hợp đồng đang có hồ sơ tranh chấp mở. Không thể hoàn tất hoặc rút cọc mô phỏng trong thời gian quản trị viên xem xét.',
    };
  }
  if (status === 'CREATED') {
    if (isFarmerParticipant) {
      return {
        tone: 'is-action',
        title: 'Cần thao tác của bạn',
        detail:
          'Hãy kiểm tra giá trị, ngày giao và điều khoản rồi bấm "Chấp nhận điều khoản" để mở bước nạp cọc mô phỏng 5%.',
      };
    }
    return {
      tone: 'is-waiting',
      title: 'Đang chờ Nông dân chấp nhận',
      detail: isTraderParticipant
        ? 'Nông dân cần duyệt điều khoản trước khi bạn nạp cọc mô phỏng 5%. Bạn vẫn có thể sửa dự thảo trong lúc chờ.'
        : 'Hợp đồng mới tạo, đang chờ nông dân duyệt điều khoản.',
    };
  }
  if (status === 'PENDING_DEPOSIT') {
    if (isTraderParticipant) {
      return {
        tone: 'is-action',
        title: 'Cần thao tác của bạn',
        detail:
          'Đang chờ Thương lái nạp cọc mô phỏng 5% (môi trường thử) để kích hoạt hợp đồng và chốt giữ độc quyền lô lúa.',
      };
    }
    return {
      tone: 'is-waiting',
      title: 'Đang chờ Thương lái nạp cọc mô phỏng 5%',
      detail:
        'Bài đăng lúa chỉ chốt độc quyền sau khi thương lái thực hiện bước nạp cọc mô phỏng 5% thành công.',
    };
  }
  if (status === 'ACTIVE') {
    if (depositStatus === 'RELEASABLE') {
      return isFarmerParticipant
        ? {
            tone: 'is-action',
            title: 'Cần thao tác của bạn',
            detail:
              'Khoản cọc mô phỏng 5% đã đủ điều kiện rút. Bạn có thể bấm "Yêu cầu rút cọc mô phỏng".',
          }
        : {
            tone: 'is-waiting',
            title: 'Cọc mô phỏng đã sẵn sàng cho Nông dân rút',
            detail:
              'Nông dân có thể yêu cầu rút cọc mô phỏng hoặc bạn xác nhận hoàn tất giao dịch.',
          };
    }
    if (isTraderParticipant) {
      return {
        tone: 'is-action',
        title: 'Cần thao tác của bạn khi nhận hàng',
        detail:
          'Hợp đồng đang hiệu lực (đã giữ cọc mô phỏng 5%). Khi giao nhận lúa xong, hãy nhấn "Xác nhận đã hoàn tất giao dịch".',
      };
    }
    return {
      tone: 'is-waiting',
      title: 'Đang chờ Thương lái xác nhận hoàn tất',
      detail:
        'Tiền cọc mô phỏng 5% đang được giữ. Có thể rút sau khi thương lái xác nhận hoàn tất hoặc sau 24 giờ kể từ ngày giao dự kiến.',
    };
  }
  if (status === 'COMPLETED') {
    if (depositStatus === 'RELEASABLE') {
      return isFarmerParticipant
        ? {
            tone: 'is-action',
            title: 'Cần thao tác của bạn',
            detail:
              'Giao dịch đã hoàn tất — nhấn "Yêu cầu rút cọc mô phỏng" để hoàn tất giải phóng cọc.',
          }
        : {
            tone: 'is-waiting',
            title: 'Đang chờ Nông dân rút cọc mô phỏng',
            detail: 'Giao dịch đã hoàn tất và khoản cọc mô phỏng đang chờ nông dân xác nhận rút.',
          };
    }
    if (depositStatus === 'RELEASED') {
      return {
        tone: 'is-success',
        title: 'Đã hoàn tất & đã rút cọc mô phỏng',
        detail: 'Hợp đồng đã hoàn tất và khoản cọc mô phỏng 5% đã được rút thành công.',
      };
    }
    if (depositStatus === 'REFUNDED') {
      return {
        tone: 'is-success',
        title: 'Đã hoàn tất · đã hoàn cọc mô phỏng',
        detail: 'Khoản cọc mô phỏng 5% đã được hoàn lại cho thương lái theo quyết định xử lý.',
      };
    }
    if (depositStatus === 'FORFEITED') {
      return {
        tone: 'is-success',
        title: 'Đã hoàn tất · đã chuyển cọc mô phỏng',
        detail: 'Khoản cọc mô phỏng 5% đã được xử lý chuyển cho nông dân theo quyết định.',
      };
    }
    return {
      tone: 'is-success',
      title: 'Đã hoàn tất giao dịch',
      detail: 'Giao dịch mua bán lúa đã được xác nhận hoàn tất.',
    };
  }
  return {
    tone: 'is-waiting',
    title: contractStatusLabels[status] ?? status,
    detail: 'Kiểm tra trạng thái hợp đồng và tiền cọc bên dưới.',
  };
}

const farmerViolations: { code: string; points: string; label: string }[] = [
  { code: 'F01', points: '1', label: 'F01 (1 điểm) · Giao trễ nhẹ' },
  { code: 'F02', points: '2', label: 'F02 (2 điểm) · Giao thiếu số lượng' },
  { code: 'F03', points: '2', label: 'F03 (2 điểm) · Sai lệch chất lượng vừa' },
  {
    code: 'F04',
    points: '3',
    label: 'F04 (3 điểm / 2 điểm nếu tiếp tục) · Vi phạm điều khoản giao nhận',
  },
  { code: 'F05', points: '2', label: 'F05 (2 điểm) · Chậm phối hợp đối soát' },
  { code: 'F06', points: '3', label: 'F06 (3 điểm) · Sai lệch chất lượng nghiêm trọng' },
  { code: 'F07', points: '3', label: 'F07 (3 điểm) · Không giao hàng đúng cam kết' },
  { code: 'F08', points: '5', label: 'F08 (5 điểm) · Hủy giao dịch đơn phương / gian lận' },
];

const traderViolations: { code: string; points: string; label: string }[] = [
  { code: 'T01', points: '1', label: 'T01 (1 điểm) · Chậm tiếp nhận nhẹ' },
  { code: 'T02', points: '2', label: 'T02 (2 điểm) · Trì hoãn xác nhận' },
  { code: 'T03', points: '2', label: 'T03 (2 điểm) · Thay đổi điều kiện thu mua sai hẹn' },
  { code: 'T04', points: '3', label: 'T04 (3 điểm) · Không nhận hàng đúng thỏa thuận' },
  { code: 'T05', points: '3', label: 'T05 (3 điểm) · Chậm nghĩa vụ đối soát thanh toán' },
  { code: 'T06', points: '3', label: 'T06 (3 điểm) · Vi phạm nghiêm trọng quy trình nhận hàng' },
  {
    code: 'T07',
    points: '5',
    label: 'T07 (5 điểm) · Đơn phương bỏ cọc / không thực hiện hợp đồng',
  },
  { code: 'T08', points: '2', label: 'T08 (2 điểm) · Khiếu nại sai sự thật' },
];

export function PaymentsPage() {
  const session = useAccount();
  const [searchParams] = useSearchParams();
  const conversations = useConversations();
  const linkedContracts = [
    ...new Set(
      conversations.data?.pages
        .flatMap((page) => page.data)
        .map((room) => room.contractId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const view = searchParams.get('view') === 'disputes' ? 'disputes' : 'contracts';
  const [lookup, setLookup] = useState('');
  const [lookupKind, setLookupKind] = useState<'contract' | 'dispute'>(
    view === 'disputes' ? 'dispute' : 'contract',
  );
  const [adminStatus, setAdminStatus] = useState<string>('');
  const nav = useNavigate();
  const [invalidLookup, setInvalidLookup] = useState(false);
  const isAdmin = session?.role === 'ADMIN';

  const deposits = useDisputeDeposits();

  const adminDisputes = useInfiniteQuery({
    queryKey: ['payments', session?.accountId, 'admin-disputes', adminStatus],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      paymentsApi.adminDisputes(adminStatus || undefined, pageParam, 20, signal),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
    enabled: !!session?.tokens && isAdmin,
  });

  const depositItems = deposits.data?.pages.flatMap((page) => page.data) ?? [];
  const depositByContract = new Map<string, DepositItem>(
    depositItems.map((item) => [item.contractId, item]),
  );
  const contractIds =
    !isAdmin && view === 'contracts'
      ? [...new Set([...linkedContracts, ...depositItems.map((item) => item.contractId)])]
      : [];
  const contractResults = usePaymentContracts(contractIds);

  const pageTitle = isAdmin
    ? 'Quản lý tranh chấp & quyết định'
    : view === 'disputes'
      ? 'Tranh chấp hợp đồng'
      : 'Hợp đồng';

  return (
    <>
      <h1>{pageTitle}</h1>
      <div className="sim-notice" role="note">
        <UiIcon name="info" size={18} />
        <div>
          <strong>Cọc mô phỏng (môi trường thử):</strong>{' '}
          {isAdmin
            ? 'Tài khoản quản trị xem xét hồ sơ tranh chấp độc lập và quyết định điểm uy tín cùng hướng xử lý khoản cọc mô phỏng 5%.'
            : view === 'disputes'
              ? 'Khi mở tranh chấp trên hợp đồng đang hiệu lực hoặc đã hoàn tất, khoản cọc mô phỏng 5% sẽ tạm giữ để quản trị viên xem xét.'
              : 'Khoản cọc 5% trên ứng dụng chỉ mang tính mô phỏng phục vụ kiểm thử; tiền mua lúa được hai bên thanh toán trực tiếp ngoài ứng dụng. Thao tác duyệt và nạp cọc thực hiện trong hộp thoại hợp đồng ở Tin nhắn.'}
        </div>
      </div>

      {isAdmin ? (
        <AdminDisputesWorkspace
          sessionAccountId={session?.accountId}
          adminStatus={adminStatus}
          setAdminStatus={setAdminStatus}
          adminDisputes={adminDisputes}
        />
      ) : view === 'disputes' ? (
        <DisputeWorkspace deposits={deposits} />
      ) : (
        <section className="panel">
          <div
            className="actions"
            style={{ justifyContent: 'space-between', marginBottom: '12px' }}
          >
            <h2 style={{ margin: 0 }}>Lịch sử hợp đồng</h2>
            <button
              type="button"
              className="secondary"
              disabled={deposits.isFetching || conversations.isFetching}
              onClick={() => {
                void deposits.refetch();
                void conversations.refetch();
                contractResults.forEach((result) => {
                  void result.refetch();
                });
              }}
            >
              Làm mới
            </button>
          </div>
          {(deposits.isPending ||
            conversations.isPending ||
            contractResults.some((result) => result.isPending)) && (
            <p role="status">Đang tải hợp đồng…</p>
          )}
          {(deposits.isError ||
            conversations.isError ||
            contractResults.some((result) => result.isError)) && (
            <div className="error" role="alert" style={{ marginBottom: '12px' }}>
              <p style={{ margin: '0 0 8px' }}>Không tải được đầy đủ hợp đồng.</p>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  void deposits.refetch();
                  void conversations.refetch();
                  contractResults.forEach((result) => {
                    if (result.isError) void result.refetch();
                  });
                }}
              >
                Thử lại
              </button>
            </div>
          )}
          {deposits.isSuccess && conversations.isSuccess && !contractIds.length && (
            <p className="muted">
              Chưa có hợp đồng. Bạn có thể soạn hợp đồng trong cuộc trò chuyện sau khi báo giá được
              chấp nhận.
            </p>
          )}
          <div className="contract-history-list">
            {contractResults.map(({ data: contract }) => {
              if (!contract) return null;
              const matchedDeposit = depositByContract.get(contract.contractId);
              const progress = getContractStepProgress(contract.status);
              const actorSummary = getNextActorNotice({
                status: contract.status,
                depositStatus: matchedDeposit?.status,
                isFarmerParticipant:
                  session?.role === 'FARMER' && session.accountId === contract.farmerId,
                isTraderParticipant:
                  session?.role === 'TRADER' && session.accountId === contract.traderId,
                disputeStatus: contract.disputeSummary?.status,
                depositHold: contract.disputeSummary?.depositHold,
              });
              return (
                <article className="contract-history-card" key={contract.contractId}>
                  <div className="actions" style={{ justifyContent: 'space-between' }}>
                    <Link
                      className="contract-history-title"
                      to={'/payments/contracts/' + contract.contractId}
                    >
                      Hợp đồng HĐ-{contract.contractId.slice(-6).toUpperCase()}
                    </Link>
                    <span className={`status-pill ${depositStatusTone(contract.status)}`}>
                      {contractStatusLabels[contract.status] ?? contract.status}
                    </span>
                  </div>
                  <div className="contract-history-meta tabular-nums">
                    <span>
                      Giá trị: <strong>{formatVND(contract.totalAmount)}</strong>
                    </span>
                    <span>
                      Dự kiến giao:{' '}
                      <strong>{new Date(contract.deliveryDate).toLocaleDateString('vi-VN')}</strong>
                    </span>
                    <span>
                      Cọc mô phỏng 5%:{' '}
                      <strong>
                        {matchedDeposit
                          ? formatVND(matchedDeposit.depositAmount)
                          : calcSimulatedDeposit5Percent(contract.totalAmount)}
                      </strong>
                    </span>
                  </div>
                  <div className="contract-history-deposit">
                    <span
                      className={`status-pill ${
                        matchedDeposit ? depositStatusTone(matchedDeposit.status) : 'is-warning'
                      }`}
                    >
                      {matchedDeposit
                        ? (depositStatusLabels[matchedDeposit.status] ?? matchedDeposit.status)
                        : contract.status === 'CREATED'
                          ? 'Chờ nông dân duyệt để tạo lệnh cọc'
                          : 'Đang cập nhật cọc'}
                    </span>
                    {matchedDeposit?.paidAt && (
                      <small className="muted tabular-nums">
                        Đã nạp cọc: {formatDate(matchedDeposit.paidAt)}
                      </small>
                    )}
                    {matchedDeposit?.releasedAt && (
                      <small className="muted tabular-nums">
                        Đã rút cọc: {formatDate(matchedDeposit.releasedAt)}
                      </small>
                    )}
                  </div>
                  <ol
                    className="contract-stepper compact"
                    aria-label={`Tiến độ hợp đồng HĐ-${contract.contractId.slice(-6).toUpperCase()}`}
                  >
                    {contractStepLabels.map((step) => {
                      const done = !progress.cancelled && step.id < progress.current;
                      const current = !progress.cancelled && step.id === progress.current;
                      return (
                        <li
                          key={step.id}
                          className={`contract-step ${
                            progress.cancelled
                              ? 'is-cancelled'
                              : done
                                ? 'is-done'
                                : current
                                  ? 'is-current'
                                  : ''
                          }`}
                        >
                          <span className="step-badge" aria-hidden="true">
                            {done ? <UiIcon name="check" size={12} /> : step.id}
                          </span>
                          <span>{step.label}</span>
                        </li>
                      );
                    })}
                  </ol>
                  <p className="contract-history-next">
                    <strong>{actorSummary.title}:</strong> {actorSummary.detail}
                  </p>
                  <div className="actions">
                    <Link to={'/payments/contracts/' + contract.contractId}>
                      Xem chi tiết hợp đồng →
                    </Link>
                    <Link to={'/chat/' + contract.conversationId}>Mở phòng chat →</Link>
                  </div>
                </article>
              );
            })}
          </div>
          {(conversations.hasNextPage || deposits.hasNextPage) && (
            <button
              type="button"
              className="secondary"
              style={{ marginTop: '12px' }}
              disabled={conversations.isFetchingNextPage || deposits.isFetchingNextPage}
              onClick={() => {
                if (conversations.hasNextPage) void conversations.fetchNextPage();
                if (deposits.hasNextPage) void deposits.fetchNextPage();
              }}
            >
              Xem thêm hợp đồng
            </button>
          )}
        </section>
      )}
      {isAdmin && (
        <details className="lookup-details" open={invalidLookup || undefined}>
          <summary className="lookup-summary">
            <span className="lookup-summary-left">
              <UiIcon name="search" size={16} />
              {isAdmin
                ? 'Mở nhanh theo mã hồ sơ tranh chấp'
                : 'Tra cứu nhanh theo mã hợp đồng hoặc tranh chấp'}
            </span>
            <UiIcon name="chevron" size={16} />
          </summary>
          <form
            className="lookup-inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              const id = lookup.trim();
              if (!z.uuid().safeParse(id).success) {
                setInvalidLookup(true);
                return;
              }
              const target =
                isAdmin || lookupKind === 'dispute'
                  ? '/payments/disputes/'
                  : '/payments/contracts/';
              void nav(target + id);
            }}
          >
            {!isAdmin && view === 'disputes' && (
              <label style={{ flex: '0 0 180px' }}>
                Loại hồ sơ
                <select
                  value={lookupKind}
                  onChange={(e) => setLookupKind(e.target.value as 'contract' | 'dispute')}
                >
                  <option value="dispute">Tranh chấp</option>
                  <option value="contract">Hợp đồng</option>
                </select>
              </label>
            )}
            <label>
              {isAdmin || (!isAdmin && lookupKind === 'dispute') ? 'Mã tranh chấp' : 'Mã hợp đồng'}
              <input
                value={lookup}
                placeholder="Ví dụ: 3fa85f64-5717-4562-b3fc-2c963f66afa6"
                onChange={(e) => {
                  setLookup(e.target.value);
                  setInvalidLookup(false);
                }}
                required
                aria-invalid={invalidLookup}
                aria-describedby={invalidLookup ? 'payment-lookup-error' : undefined}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <button type="submit">Mở hồ sơ</button>
          </form>
          {invalidLookup && (
            <p
              id="payment-lookup-error"
              className="error"
              role="alert"
              style={{ marginTop: '10px' }}
            >
              Mã chưa đúng định dạng. Kiểm tra mã rồi thử lại.
            </p>
          )}
        </details>
      )}
    </>
  );
}

function useDisputeDeposits() {
  const session = useAccount();
  return useInfiniteQuery({
    queryKey: ['payments', session?.accountId, 'deposits'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => paymentsApi.deposits(pageParam, signal),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
    enabled: !!session?.tokens && session.role !== 'ADMIN',
  });
}

function depositContractIds(deposits: ReturnType<typeof useDisputeDeposits>) {
  return deposits.data?.pages.flatMap((page) => page.data.map((item) => item.contractId)) ?? [];
}

function usePaymentContracts(ids: string[]) {
  const session = useAccount();
  return useQueries({
    queries: [...new Set(ids)].map((id) => ({
      queryKey: ['payments', session?.accountId, id],
      queryFn: ({ signal }: { signal: AbortSignal }) => paymentsApi.contract(id, signal),
    })),
  });
}

function DisputeWorkspace({ deposits }: { deposits: ReturnType<typeof useDisputeDeposits> }) {
  const session = useAccount();
  const cache = useQueryClient();
  const nav = useNavigate();
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');
  const contractSelectRef = useRef<HTMLSelectElement>(null);
  const reasonSelectRef = useRef<HTMLSelectElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const results = usePaymentContracts(depositContractIds(deposits));
  const contracts = results.flatMap((result) => (result.data ? [result.data] : []));
  const eligible = contracts.filter(
    (contract) => ['ACTIVE', 'COMPLETED'].includes(contract.status) && !contract.disputeSummary,
  );
  const disputes = contracts.flatMap((contract) =>
    contract.disputeSummary
      ? [{ contractId: contract.contractId, summary: contract.disputeSummary }]
      : [],
  );
  const loading = deposits.isPending || results.some((result) => result.isPending);
  const failed = deposits.isError || results.some((result) => result.isError);
  const open = useMutation({
    mutationFn: ({
      id,
      reason,
      description,
    }: {
      id: string;
      reason: string;
      description: string;
    }) => paymentsApi.open(id, reason, description, []),
    onSuccess: (data) => {
      void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] });
      void nav('/payments/disputes/' + data.disputeId);
    },
  });

  return (
    <section className="panel">
      <div className="actions" style={{ justifyContent: 'space-between', marginBottom: '12px' }}>
        <h2 style={{ margin: 0 }}>Hồ sơ tranh chấp</h2>
        <div className="actions">
          <button
            type="button"
            className="secondary"
            disabled={deposits.isFetching}
            onClick={() => {
              void deposits.refetch();
              void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] });
            }}
          >
            Làm mới
          </button>
          <button
            type="button"
            onClick={() => {
              open.reset();
              setFormError('');
              setCreating(true);
            }}
            disabled={creating}
          >
            + Tạo tranh chấp
          </button>
        </div>
      </div>
      {creating && (
        <form
          noValidate
          style={{ marginBottom: '18px' }}
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            const values = new FormData(event.currentTarget);
            const contractId = String(values.get('contract') ?? '').trim();
            const reason = String(values.get('reason') ?? '').trim();
            const description = String(values.get('description') ?? '').trim();

            if (!z.uuid().safeParse(contractId).success) {
              setFormError('Vui lòng chọn hợp đồng cần mở tranh chấp.');
              contractSelectRef.current?.focus();
              return;
            }
            if (!reason) {
              setFormError('Vui lòng chọn lý do tranh chấp.');
              reasonSelectRef.current?.focus();
              return;
            }
            if (!description) {
              setFormError('Vui lòng nhập mô tả rõ vấn đề phát sinh.');
              descriptionRef.current?.focus();
              return;
            }
            open.mutate({ id: contractId, reason, description });
          }}
        >
          <label>
            Hợp đồng đủ điều kiện tranh chấp
            <select
              ref={contractSelectRef}
              name="contract"
              required
              defaultValue=""
              onChange={() => setFormError('')}
            >
              <option value="" disabled>
                Chọn hợp đồng
              </option>
              {eligible.map((contract) => (
                <option key={contract.contractId} value={contract.contractId}>
                  HĐ-{contract.contractId.slice(-6).toUpperCase()} ·{' '}
                  {formatVND(contract.totalAmount)} ·{' '}
                  {contractStatusLabels[contract.status] ?? contract.status}
                </option>
              ))}
            </select>
          </label>
          {!loading && !failed && !eligible.length && (
            <p className="muted">
              Chưa có hợp đồng đang hiệu lực hoặc đã hoàn tất đủ điều kiện mở tranh chấp trong danh
              sách đã tải.
            </p>
          )}
          <label>
            Lý do tranh chấp
            <select
              ref={reasonSelectRef}
              name="reason"
              required
              defaultValue="DELIVERY_ISSUE"
              onChange={() => setFormError('')}
            >
              <option value="DELIVERY_ISSUE">Chậm lịch thu hoạch / giao nhận lúa</option>
              <option value="QUALITY_MISMATCH">Chất lượng / độ ẩm lúa không đúng thỏa thuận</option>
              <option value="QUANTITY_SHORTAGE">Sản lượng cân thực tế lệch thỏa thuận</option>
              <option value="PAYMENT_ISSUE">Vấn đề tiền cọc / thanh toán</option>
              <option value="OTHER">Lý do khác</option>
            </select>
          </label>
          <label>
            Mô tả vấn đề phát sinh
            <textarea
              ref={descriptionRef}
              name="description"
              required
              rows={3}
              maxLength={5000}
              placeholder="Mô tả rõ thời gian, sự việc và yêu cầu xử lý…"
              onChange={() => setFormError('')}
            />
          </label>

          {(formError || open.error) && (
            <p className="error" role="alert">
              {formError || humanizeSystemText(open.error?.message ?? '')}
            </p>
          )}
          <div className="actions">
            <button type="submit" disabled={open.isPending || !eligible.length}>
              {open.isPending ? 'Đang tạo hồ sơ…' : 'Tạo hồ sơ tranh chấp'}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={open.isPending}
              onClick={() => {
                setFormError('');
                setCreating(false);
              }}
            >
              Hủy
            </button>
          </div>
        </form>
      )}
      {loading && <p role="status">Đang tải hồ sơ tranh chấp…</p>}
      {failed && (
        <div className="error" role="alert" style={{ marginBottom: '12px' }}>
          <p style={{ margin: '0 0 8px' }}>
            Không tải được đầy đủ hồ sơ tranh chấp. Vui lòng thử lại.
          </p>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              void deposits.refetch();
              void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] });
            }}
          >
            Thử lại
          </button>
        </div>
      )}
      {!loading && !failed && !disputes.length && (
        <p className="muted">Chưa có hồ sơ tranh chấp trong danh sách đã tải.</p>
      )}
      {disputes.map(({ contractId, summary }) => (
        <article className="room-link" key={summary.disputeId} style={{ display: 'block' }}>
          <div className="actions" style={{ justifyContent: 'space-between' }}>
            <Link to={'/payments/disputes/' + summary.disputeId}>
              Hồ sơ TC-{summary.disputeId.slice(-6).toUpperCase()} · HĐ-
              {contractId.slice(-6).toUpperCase()}
            </Link>
            <span className={`status-pill ${depositStatusTone(summary.status)}`}>
              {disputeStatusLabels[summary.status] ?? summary.status}
            </span>
          </div>
          <small className="muted tabular-nums">
            {summary.depositHold ? 'Đang giữ cọc mô phỏng' : 'Không giữ cọc'}
            {summary.responseDueAt ? ` · Hạn phản hồi: ${formatDate(summary.responseDueAt)}` : ''}
          </small>
        </article>
      ))}
      {deposits.hasNextPage && (
        <button
          type="button"
          className="secondary"
          style={{ marginTop: '12px' }}
          disabled={deposits.isFetchingNextPage}
          onClick={() => void deposits.fetchNextPage()}
        >
          Tải thêm hồ sơ và hợp đồng
        </button>
      )}
    </section>
  );
}

export function ContractPage({ embeddedId }: { embeddedId?: string }) {
  const route = useParams();
  const contractId = embeddedId ?? route.contractId ?? '';
  const session = useAccount();
  const cache = useQueryClient();
  const isAdmin = session?.role === 'ADMIN';
  const contract = useQuery({
    queryKey: ['payments', session?.accountId, contractId],
    queryFn: ({ signal }) => paymentsApi.contract(contractId, signal),
    enabled: Boolean(session?.tokens && contractId),
  });
  const c = contract.data;
  const deposit = useQuery({
    queryKey: ['payments', session?.accountId, 'deposit', contractId],
    queryFn: ({ signal }) => paymentsApi.deposit(contractId, signal),
    enabled: Boolean(session?.tokens && !isAdmin && c && c.status !== 'CREATED'),
    retry: false,
  });
  const [editing, setEditing] = useState(false);
  const action = useMutation({
    mutationFn: (kind: 'accept' | 'pay' | 'complete' | 'release') => paymentsApi[kind](contractId),
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        void contract.refetch();
        void deposit.refetch();
      }
    },
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] });
      void cache.invalidateQueries({ queryKey: ['chat', session?.accountId] });
      void cache.invalidateQueries({ queryKey: ['notifications', session?.accountId] });
      void cache.invalidateQueries({ queryKey: ['listings'] });
      void cache.invalidateQueries({ queryKey: ['listing'] });
      void cache.invalidateQueries({ queryKey: ['offers'] });
    },
  });
  if (contract.isPending) return <p role="status">Đang tải hợp đồng…</p>;
  if (contract.error || !c) {
    return (
      <div className="panel">
        <p className="error" role="alert">
          {contract.error?.message ?? 'Không tìm thấy hợp đồng.'}
        </p>
        <div className="actions">
          <button type="button" onClick={() => void contract.refetch()}>
            Thử lại
          </button>
          {!embeddedId && <Link to="/payments">← Quay lại danh sách</Link>}
        </div>
      </div>
    );
  }

  const isFarmerParticipant = session?.role === 'FARMER' && session.accountId === c.farmerId;
  const isTraderParticipant = session?.role === 'TRADER' && session.accountId === c.traderId;
  const farmer = Boolean(embeddedId) && isFarmerParticipant;
  const trader = Boolean(embeddedId) && isTraderParticipant;
  const stepProgress = getContractStepProgress(c.status);
  const depositRecord = deposit.data;
  const isDepositNotFound = deposit.error instanceof ApiError && deposit.error.status === 404;
  const showDepositError = Boolean(
    !isAdmin && c.status !== 'CREATED' && deposit.error && !isDepositNotFound,
  );
  const nextActor = getNextActorNotice({
    status: c.status,
    depositStatus: depositRecord?.status,
    isFarmerParticipant,
    isTraderParticipant,
    disputeStatus: c.disputeSummary?.status,
    depositHold: c.disputeSummary?.depositHold,
  });
  const canReleaseDeposit =
    farmer && depositRecord?.status === 'RELEASABLE' && !c.disputeSummary?.depositHold;
  const releaseUnlockTime = new Date(
    new Date(c.deliveryDate).getTime() + 24 * 60 * 60 * 1000,
  ).toISOString();
  const showLockedReleaseGuidance =
    ['ACTIVE', 'COMPLETED'].includes(c.status) &&
    !c.disputeSummary?.depositHold &&
    depositRecord?.status === 'LOCKED';

  return (
    <>
      {!embeddedId && (
        <div className="actions" style={{ marginBottom: '14px' }}>
          <Link to="/payments">← Danh sách hợp đồng &amp; cọc</Link>
        </div>
      )}
      <section className="panel">
        <div
          className="actions"
          style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}
        >
          <div>
            {embeddedId ? (
              <h2 style={{ marginBottom: '4px' }}>
                Hợp đồng HĐ-{c.contractId.slice(-6).toUpperCase()}
              </h2>
            ) : (
              <h1 style={{ marginBottom: '4px' }}>
                Hợp đồng HĐ-{c.contractId.slice(-6).toUpperCase()}
              </h1>
            )}
          </div>
          <span className={`status-pill ${depositStatusTone(c.status)}`}>
            {contractStatusLabels[c.status] ?? c.status}
          </span>
        </div>

        <ol className="contract-stepper" aria-label="Tiến độ hợp đồng">
          {contractStepLabels.map((step) => {
            const done = !stepProgress.cancelled && step.id < stepProgress.current;
            const current = !stepProgress.cancelled && step.id === stepProgress.current;
            return (
              <li
                key={step.id}
                className={`contract-step ${
                  stepProgress.cancelled
                    ? 'is-cancelled'
                    : done
                      ? 'is-done'
                      : current
                        ? 'is-current'
                        : ''
                }`}
              >
                <span className="step-badge" aria-hidden="true">
                  {done ? <UiIcon name="check" size={13} /> : step.id}
                </span>
                <span>{step.label}</span>
              </li>
            );
          })}
        </ol>

        <div className={`contract-next-actor ${nextActor.tone}`} role="status">
          <strong>{nextActor.title}</strong>
          <p>{nextActor.detail}</p>
        </div>

        <div className="contract-kpi-grid">
          <div className="contract-kpi-card">
            <small>Tổng giá trị hợp đồng</small>
            <strong>{formatVND(c.totalAmount)}</strong>
          </div>
          <div className="contract-kpi-card">
            <small>Cọc mô phỏng 5% (môi trường thử)</small>
            <strong>
              {depositRecord
                ? formatVND(depositRecord.depositAmount)
                : calcSimulatedDeposit5Percent(c.totalAmount)}
            </strong>
          </div>
          <div className="contract-kpi-card">
            <small>Ngày giao dự kiến</small>
            <strong>{new Date(c.deliveryDate).toLocaleDateString('vi-VN')}</strong>
          </div>
        </div>

        {showDepositError && (
          <div className="error" role="alert" style={{ marginBottom: '14px' }}>
            <p style={{ margin: '0 0 8px' }}>
              Không tải được trạng thái tiền cọc mô phỏng ({deposit.error?.message}).
            </p>
            <button type="button" className="secondary" onClick={() => void deposit.refetch()}>
              Tải lại trạng thái cọc
            </button>
          </div>
        )}

        <dl>
          <dt>Trạng thái hợp đồng</dt>
          <dd>{contractStatusLabels[c.status] ?? c.status}</dd>
          <dt>Trạng thái cọc mô phỏng</dt>
          <dd>
            {depositRecord ? (
              <span className={`status-pill ${depositStatusTone(depositRecord.status)}`}>
                {depositStatusLabels[depositRecord.status] ?? depositRecord.status}
              </span>
            ) : c.status === 'CREATED' ? (
              'Chờ nông dân chấp nhận để tạo lệnh cọc 5%'
            ) : deposit.isPending && !isAdmin ? (
              'Đang tải trạng thái cọc…'
            ) : isAdmin ? (
              'Xem theo hồ sơ tranh chấp quản trị'
            ) : (
              'Chưa có bản ghi cọc'
            )}
          </dd>
          {depositRecord && (
            <>
              <dt>Thời điểm nạp cọc</dt>
              <dd className="tabular-nums">
                {depositRecord.paidAt ? formatDate(depositRecord.paidAt) : 'Chưa nạp cọc'}
              </dd>
              <dt>Mốc mở rút cọc</dt>
              <dd className="tabular-nums">
                {depositRecord.releaseAt
                  ? formatDate(depositRecord.releaseAt)
                  : `Khi thương lái xác nhận hoàn tất hoặc sau ${formatDate(releaseUnlockTime)}`}
              </dd>
              <dt>Thời điểm đã rút cọc</dt>
              <dd className="tabular-nums">
                {depositRecord.releasedAt ? formatDate(depositRecord.releasedAt) : 'Chưa rút'}
              </dd>
            </>
          )}
          <dt>Tổng giá trị</dt>
          <dd className="tabular-nums">{formatVND(c.totalAmount)}</dd>
          <dt>Ngày giao dự kiến</dt>
          <dd className="tabular-nums">{formatDate(c.deliveryDate)}</dd>
          <dt>Điều khoản</dt>
          <dd style={{ whiteSpace: 'pre-wrap' }}>{c.terms}</dd>
        </dl>

        {c.disputeSummary && (
          <div className="error" role="note" style={{ marginTop: '14px' }}>
            <p style={{ margin: '0 0 8px' }}>
              Hợp đồng đang liên kết hồ sơ tranh chấp TC-
              {c.disputeSummary.disputeId.slice(-6).toUpperCase()} (
              {disputeStatusLabels[c.disputeSummary.status] ?? c.disputeSummary.status} ·{' '}
              {c.disputeSummary.depositHold ? 'đang giữ cọc mô phỏng' : 'không giữ cọc'}).
            </p>
            <Link to={'/payments/disputes/' + c.disputeSummary.disputeId}>
              Xem hồ sơ tranh chấp →
            </Link>
          </div>
        )}

        {showLockedReleaseGuidance && (
          <p className="muted" style={{ marginTop: '14px' }}>
            Tiền cọc mô phỏng đang được giữ (chưa đủ điều kiện rút).{' '}
            {isFarmerParticipant
              ? `Bạn có thể yêu cầu rút cọc sau khi thương lái xác nhận hoàn tất giao dịch hoặc sau mốc ${formatDate(releaseUnlockTime)} (24 giờ sau ngày giao dự kiến) nếu không có tranh chấp.`
              : 'Khoản cọc mô phỏng sẽ mở rút khi bạn xác nhận hoàn tất giao dịch hoặc sau 24 giờ kể từ ngày giao dự kiến.'}
          </p>
        )}

        {!embeddedId && (
          <div className="actions" style={{ marginTop: '16px' }}>
            <Link to={'/chat/' + c.conversationId}>
              {(isFarmerParticipant &&
                (c.status === 'CREATED' || depositRecord?.status === 'RELEASABLE')) ||
              (isTraderParticipant && ['CREATED', 'PENDING_DEPOSIT', 'ACTIVE'].includes(c.status))
                ? 'Mở hộp thoại hợp đồng trong Tin nhắn để thao tác →'
                : 'Trao đổi trong phòng chat →'}
            </Link>
          </div>
        )}
        {action.error && (
          <p className="error" role="alert" style={{ marginTop: '12px' }}>
            {formatPaymentActionError(action.error, action.variables ?? 'pay')}
          </p>
        )}
        <div className="actions" style={{ marginTop: '16px' }}>
          {farmer && c.status === 'CREATED' && (
            <button disabled={action.isPending} onClick={() => action.mutate('accept')}>
              {action.isPending && action.variables === 'accept'
                ? 'Đang chấp nhận…'
                : 'Chấp nhận điều khoản'}
            </button>
          )}
          {trader && c.status === 'CREATED' && (
            <button type="button" className="secondary" onClick={() => setEditing(!editing)}>
              {editing ? 'Đóng chỉnh sửa' : 'Sửa dự thảo'}
            </button>
          )}
          {trader && c.status === 'PENDING_DEPOSIT' && (
            <button disabled={action.isPending} onClick={() => action.mutate('pay')}>
              {action.isPending && action.variables === 'pay'
                ? 'Đang nạp cọc mô phỏng…'
                : 'Nạp cọc mô phỏng 5%'}
            </button>
          )}
          {trader && c.status === 'ACTIVE' && !c.disputeSummary && (
            <button disabled={action.isPending} onClick={() => action.mutate('complete')}>
              {action.isPending && action.variables === 'complete'
                ? 'Đang xác nhận…'
                : 'Xác nhận đã hoàn tất giao dịch'}
            </button>
          )}
          {canReleaseDeposit && (
            <button disabled={action.isPending} onClick={() => action.mutate('release')}>
              {action.isPending && action.variables === 'release'
                ? 'Đang xử lý rút cọc…'
                : 'Yêu cầu rút cọc mô phỏng'}
            </button>
          )}
        </div>

        {editing && (
          <div style={{ marginTop: '18px' }}>
            <ContractForm
              initial={c}
              onSave={async (values) => {
                try {
                  await paymentsApi.edit(contractId, values);
                  setEditing(false);
                  await contract.refetch();
                } catch (err) {
                  throw new Error(formatPaymentActionError(err, 'edit'), { cause: err });
                } finally {
                  void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] });
                  void cache.invalidateQueries({ queryKey: ['chat', session?.accountId] });
                  void cache.invalidateQueries({ queryKey: ['notifications', session?.accountId] });
                }
              }}
            />
          </div>
        )}
      </section>
    </>
  );
}

export async function createContractFromOffer(input: Parameters<typeof paymentsApi.create>[0]) {
  const offer = await tradingApi.getOfferDetail(input.offerId);
  if (offer.status !== 'ACCEPTED') {
    throw new Error('Báo giá này chưa được chấp nhận hoặc đã thay đổi trạng thái.');
  }
  const listing = await tradingApi.getListingDetail(offer.listingId);
  if (listing.status !== 'OPEN') {
    throw new Error('Bài bán lúa này đã có thương lái đặt cọc hoặc không còn mở nhận hợp đồng.');
  }
  return paymentsApi.create(input);
}

export function CreateContractPage() {
  const [params] = useSearchParams();
  const session = useAccount();
  const cache = useQueryClient();
  const nav = useNavigate();
  if (session?.role !== 'TRADER') return <p>Chỉ thương lái được soạn hợp đồng.</p>;
  return (
    <section className="panel">
      <h1>Soạn hợp đồng mùa vụ</h1>
      <p className="muted">Đọc và thống nhất điều khoản với nông dân trước khi gửi dự thảo.</p>
      <ContractForm
        onSave={async (values) => {
          const fields = {
            offerId: params.get('offerId') ?? '',
            conversationId: params.get('conversationId') ?? '',
            farmerId: params.get('farmerId') ?? '',
          };
          for (const value of Object.values(fields))
            if (!z.uuid().safeParse(value).success)
              throw Error('Hãy mở soạn hợp đồng từ một cuộc trò chuyện hợp lệ.');
          try {
            const c = await createContractFromOffer({ ...fields, ...values });
            void nav('/payments/contracts/' + c.contractId);
          } catch (err) {
            throw new Error(formatPaymentActionError(err, 'create'), { cause: err });
          } finally {
            void cache.invalidateQueries({ queryKey: ['chat', session.accountId] });
            void cache.invalidateQueries({ queryKey: ['payments', session.accountId] });
            void cache.invalidateQueries({ queryKey: ['notifications', session.accountId] });
          }
        }}
      />
    </section>
  );
}

export function ContractForm({
  submitLabel = 'Lưu hợp đồng',
  initial,
  onSave,
}: {
  submitLabel?: string;
  initial?: { totalAmount: string; deliveryDate: string; terms: string };
  onSave: (values: { totalAmount: string; deliveryDate: string; terms: string }) => Promise<void>;
}) {
  const [formError, setFormError] = useState('');
  const amountRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const termsRef = useRef<HTMLTextAreaElement>(null);
  const mutation = useMutation({ mutationFn: onSave });
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setFormError('');
        const data = new FormData(e.currentTarget);
        const rawAmount = String(data.get('amount') ?? '').trim();
        const normalizedAmount = /^\d{1,13}$/.test(rawAmount) ? `${rawAmount}.00` : rawAmount;
        const date = new Date(String(data.get('date') ?? ''));
        const terms = String(data.get('terms') ?? '').trim();

        if (!/^\d{1,13}\.\d{2}$/.test(normalizedAmount) || /^0+\.00$/.test(normalizedAmount)) {
          setFormError(
            'Tổng giá trị phải lớn hơn 0 và đúng định dạng tiền tệ (ví dụ: 92000000 hoặc 92000000.00).',
          );
          amountRef.current?.focus();
          return;
        }
        if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
          setFormError('Ngày giao hàng dự kiến phải là thời điểm ở tương lai.');
          dateRef.current?.focus();
          return;
        }
        if (!terms) {
          setFormError('Vui lòng nhập nội dung điều khoản hợp đồng.');
          termsRef.current?.focus();
          return;
        }
        mutation.mutate({ totalAmount: normalizedAmount, deliveryDate: date.toISOString(), terms });
      }}
    >
      <label>
        Tổng giá trị (đồng)
        <input
          ref={amountRef}
          name="amount"
          required
          defaultValue={initial?.totalAmount}
          placeholder="Ví dụ: 92000000"
          onChange={() => setFormError('')}
        />
      </label>
      <label>
        Ngày giao dự kiến
        <input
          ref={dateRef}
          name="date"
          type="datetime-local"
          required
          defaultValue={
            initial
              ? new Date(
                  new Date(initial.deliveryDate).getTime() - new Date().getTimezoneOffset() * 60000,
                )
                  .toISOString()
                  .slice(0, 16)
              : undefined
          }
          onChange={() => setFormError('')}
        />
      </label>
      <label>
        Điều khoản giao nhận
        <textarea
          ref={termsRef}
          name="terms"
          required
          rows={4}
          defaultValue={initial?.terms}
          onChange={() => setFormError('')}
        />
      </label>
      {formError && (
        <p className="error" role="alert">
          {formError}
        </p>
      )}
      {mutation.error && (
        <p className="error" role="alert">
          {humanizeSystemText(mutation.error.message)}
        </p>
      )}
      <button disabled={mutation.isPending}>
        {mutation.isPending ? 'Đang lưu hợp đồng…' : submitLabel}
      </button>
    </form>
  );
}

export function DisputePage() {
  const { disputeId = '' } = useParams();
  const session = useAccount();
  const cache = useQueryClient();
  const isAdmin = session?.role === 'ADMIN';

  const [reviewNote, setReviewNote] = useState('Tiếp nhận xem xét hồ sơ tranh chấp');
  const [outcome, setOutcome] = useState<DisputeDecisionBody['outcome']>('NO_VIOLATION');
  const [violationCode, setViolationCode] = useState('F01');
  const [depositDisposition, setDepositDisposition] =
    useState<DisputeDecisionBody['depositDisposition']>('NONE');
  const [liableAccountId, setLiableAccountId] = useState('');
  const [decisionReason, setDecisionReason] = useState('');
  const [selectedEvidenceIds, setSelectedEvidenceIds] = useState<string[]>([]);
  const [decisionFormError, setDecisionFormError] = useState('');
  const [statement, setStatement] = useState('');
  const [statementError, setStatementError] = useState('');
  const [adminEvidenceSource, setAdminEvidenceSource] = useState<'farmer' | 'trader'>('farmer');
  const [adminEvidenceDesc, setAdminEvidenceDesc] = useState('');
  const [adminEvidenceError, setAdminEvidenceError] = useState('');
  const [reversalReason, setReversalReason] = useState('');
  const [reversalEvidenceIds, setReversalEvidenceIds] = useState<string[]>([]);
  const [reversalError, setReversalError] = useState('');
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completeReason, setCompleteReason] = useState('');
  const [completeExpectedVersion, setCompleteExpectedVersion] = useState('3');
  const [completeEvidenceIds, setCompleteEvidenceIds] = useState<string[]>([]);
  const [completeError, setCompleteError] = useState('');
  const statementRef = useRef<HTMLTextAreaElement>(null);

  const query = useQuery({
    queryKey: ['payments', session?.accountId, 'dispute', disputeId],
    queryFn: ({ signal }) => paymentsApi.dispute(disputeId, signal),
  });

  const canViewEvidence = Boolean(
    query.data && (!isAdmin || query.data.assignedAdminId === session?.accountId),
  );

  const evidence = useInfiniteQuery({
    queryKey: ['payments', session?.accountId, 'evidence', disputeId],
    initialPageParam: undefined as string | undefined,
    enabled: canViewEvidence,
    queryFn: ({ pageParam, signal }) => paymentsApi.evidenceList(disputeId, pageParam, signal),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });

  const upload = useMutation({
    mutationFn: ({
      file,
      description,
      sourceAccountId,
    }: {
      file: File;
      description?: string;
      sourceAccountId?: string;
    }) => paymentsApi.uploadEvidence(disputeId, file, description, sourceAccountId),
    onSuccess: () => {
      setAdminEvidenceDesc('');
      setAdminEvidenceError('');
      void cache.invalidateQueries({
        queryKey: ['payments', session?.accountId, 'evidence', disputeId],
      });
    },
  });

  const response = useMutation({
    mutationFn: (text: string) => paymentsApi.respond(disputeId, text, []),
    onSuccess: () => {
      setStatement('');
      setStatementError('');
      void cache.invalidateQueries({
        queryKey: ['payments', session?.accountId, 'dispute', disputeId],
      });
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (expectedVersion: number | null) =>
      paymentsApi.reviewDispute(disputeId, reviewNote.trim(), expectedVersion),
    onSuccess: () => void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] }),
  });

  const decideMutation = useMutation({
    mutationFn: (body: DisputeDecisionBody) => paymentsApi.decideDispute(disputeId, body),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] });
      void cache.invalidateQueries({ queryKey: ['listings'] });
      void cache.invalidateQueries({ queryKey: ['listing'] });
      void cache.invalidateQueries({ queryKey: ['offers'] });
    },
  });

  const reverseMutation = useMutation({
    mutationFn: (params: { decisionId: string; reason: string; evidenceRefs: string[] }) =>
      paymentsApi.reverseDecision(params.decisionId, {
        reversalDecisionId: crypto.randomUUID(),
        reason: params.reason,
        evidenceRefs: params.evidenceRefs,
      }),
    onSuccess: () => {
      setReversalReason('');
      setReversalEvidenceIds([]);
      setReversalError('');
      void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] });
    },
  });

  const forceCompleteMutation = useMutation({
    mutationFn: (params: {
      contractId: string;
      reason: string;
      evidenceRefs: string[];
      expectedVersion: number;
    }) =>
      paymentsApi.adminCompleteContract(params.contractId, {
        reason: params.reason,
        evidenceRefs: params.evidenceRefs,
        expectedVersion: params.expectedVersion,
      }),
    onSuccess: () => {
      setCompleteError('');
      void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] });
      void cache.invalidateQueries({ queryKey: ['listings'] });
      void cache.invalidateQueries({ queryKey: ['listing'] });
    },
  });

  if (query.isPending) return <p role="status">Đang tải hồ sơ tranh chấp…</p>;
  if (query.error) {
    return (
      <section className="panel">
        <p className="error" role="alert">
          {query.error.message}
        </p>
        <div className="actions">
          <button type="button" onClick={() => void query.refetch()}>
            Thử lại
          </button>
          <Link to={isAdmin ? '/payments' : '/payments?view=disputes'}>← Quay lại danh sách</Link>
        </div>
      </section>
    );
  }

  const d = query.data;
  const evidenceItems = evidence.data?.pages.flatMap((p) => p.items) ?? [];
  const canDecide =
    isAdmin && d.status === 'UNDER_REVIEW' && d.assignedAdminId === session?.accountId;
  const canReviewOrHandover =
    isAdmin &&
    (d.status === 'OPEN' ||
      (d.status === 'UNDER_REVIEW' && d.assignedAdminId !== session?.accountId));
  const canShowReversalSection =
    isAdmin &&
    d.status === 'RESOLVED' &&
    Boolean(d.decision) &&
    !d.reversal &&
    (d.decisionVersion ?? 1) === 1;
  const canForceComplete =
    isAdmin &&
    d.status === 'RESOLVED' &&
    d.outcome === 'NO_VIOLATION' &&
    d.assignedAdminId === session?.accountId;
  const activeViolations =
    outcome === 'FARMER_VIOLATION'
      ? farmerViolations
      : outcome === 'TRADER_VIOLATION'
        ? traderViolations
        : [];
  const autoLiableId =
    outcome === 'FARMER_VIOLATION'
      ? (d.farmerId ?? '')
      : outcome === 'TRADER_VIOLATION'
        ? (d.traderId ?? '')
        : '';
  const resolvedLiableId = (liableAccountId || autoLiableId).trim();

  const toggleEvidenceRef = (id: string) => {
    setSelectedEvidenceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };
  const toggleReversalEvidenceRef = (id: string) => {
    setReversalEvidenceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };
  const toggleCompleteEvidenceRef = (id: string) => {
    setCompleteEvidenceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <>
      <div className="actions" style={{ justifyContent: 'space-between', marginBottom: '14px' }}>
        <div className="actions">
          {isAdmin ? (
            <Link to="/payments">← Danh sách tranh chấp</Link>
          ) : (
            <>
              <Link to="/payments?view=disputes">← Danh sách tranh chấp</Link>
              <Link to={'/payments/contracts/' + d.contractId}>Xem hợp đồng →</Link>
            </>
          )}
        </div>
        <button
          type="button"
          className="secondary"
          disabled={query.isFetching}
          onClick={() => {
            void query.refetch();
            if (canViewEvidence) void evidence.refetch();
          }}
        >
          Làm mới
        </button>
      </div>

      <section className="panel">
        <div
          className="actions"
          style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}
        >
          <h1 style={{ margin: 0 }}>Hồ sơ tranh chấp</h1>
          <span className={`status-pill ${depositStatusTone(d.status)}`}>
            {disputeStatusLabels[d.status] ?? d.status}
          </span>
        </div>
        <dl>
          <dt>Mã tranh chấp</dt>
          <dd className="tabular-nums">TC-{d.disputeId.slice(-6).toUpperCase()}</dd>
          <dt>Mã hợp đồng</dt>
          <dd className="tabular-nums">HĐ-{d.contractId.slice(-6).toUpperCase()}</dd>
          <dt>Trạng thái</dt>
          <dd>{disputeStatusLabels[d.status] ?? d.status}</dd>
          <dt>Lý do</dt>
          <dd>{disputeReasonLabels[d.reasonCode] ?? humanizeSystemText(d.reasonCode)}</dd>
          <dt>Cọc mô phỏng 5%</dt>
          <dd>{d.depositHold ? 'Tiền cọc mô phỏng đang được giữ chờ xử lý' : 'Không giữ cọc'}</dd>
          <dt>Quản trị viên phụ trách</dt>
          <dd>
            {!d.assignedAdminId
              ? 'Chưa phân công'
              : d.assignedAdminId === session?.accountId
                ? 'Bạn đang phụ trách'
                : `Admin (${d.assignedAdminId.slice(-6).toUpperCase()})`}
          </dd>
          {d.farmerId && (
            <>
              <dt>Nông dân</dt>
              <dd>
                <Link to={`/nguoi-dung/${d.farmerId}`}>
                  Xem hồ sơ ({d.farmerId.slice(-6).toUpperCase()})
                </Link>
              </dd>
            </>
          )}
          {d.traderId && (
            <>
              <dt>Thương lái</dt>
              <dd>
                <Link to={`/nguoi-dung/${d.traderId}`}>
                  Xem hồ sơ ({d.traderId.slice(-6).toUpperCase()})
                </Link>
              </dd>
            </>
          )}
          {d.openedBy && (
            <>
              <dt>Người mở hồ sơ</dt>
              <dd>
                {d.openedBy === d.farmerId
                  ? 'Nông dân'
                  : d.openedBy === d.traderId
                    ? 'Thương lái'
                    : d.openedBy.slice(-6).toUpperCase()}
              </dd>
            </>
          )}
          {d.responseDueAt && (
            <>
              <dt>Hạn phản hồi</dt>
              <dd className="tabular-nums">{formatDate(d.responseDueAt)}</dd>
            </>
          )}
          {d.resolvedAt && (
            <>
              <dt>Thời điểm giải quyết</dt>
              <dd className="tabular-nums">{formatDate(d.resolvedAt)}</dd>
            </>
          )}
          {d.outcome && (
            <>
              <dt>Kết quả xử lý</dt>
              <dd>{disputeOutcomeLabels[d.outcome] ?? humanizeSystemText(d.outcome)}</dd>
            </>
          )}
        </dl>
        <p style={{ whiteSpace: 'pre-wrap', marginTop: '14px' }}>{d.description}</p>
        {d.adminFiling && (
          <div className="sim-notice" role="note" style={{ marginTop: '12px' }}>
            <UiIcon name="info" size={18} />
            <div>
              <strong>Hồ sơ do Admin mở thay mặt:</strong> Đại diện tài khoản{' '}
              <code>{d.adminFiling.onBehalfOfAccountId.slice(-6).toUpperCase()}</code> · Ghi nhận{' '}
              {formatDate(d.adminFiling.createdAt)}. Ghi chú xác minh:{' '}
              {d.adminFiling.verificationNote}
            </div>
          </div>
        )}
        {d.decision && (
          <div className="success-banner" style={{ marginTop: '12px' }}>
            <strong>
              Quyết định chính thức (
              {disputeOutcomeLabels[d.decision.outcome] ?? humanizeSystemText(d.decision.outcome)}):
            </strong>{' '}
            {d.decision.reason} · Xử lý cọc:{' '}
            {depositDispositionLabels[d.decision.depositDisposition] ??
              humanizeSystemText(d.decision.depositDisposition)}
          </div>
        )}
        {d.reversal && (
          <div className="sim-notice" role="note" style={{ marginTop: '12px' }}>
            <UiIcon name="disputes" size={18} />
            <div>
              <strong>Quyết định đã được đảo ngược ({formatDate(d.reversal.createdAt)}):</strong>{' '}
              {d.reversal.reason} · Căn cứ {d.reversal.evidenceRefs.length} bằng chứng.
            </div>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>Bằng chứng đã nộp ({canViewEvidence ? evidenceItems.length : 'Chờ tiếp nhận'})</h2>
        {evidence.error && (
          <div className="error" role="alert" style={{ marginBottom: '12px' }}>
            <p style={{ margin: '0 0 8px' }}>{evidence.error.message}</p>
            <button type="button" className="secondary" onClick={() => void evidence.refetch()}>
              Tải lại bằng chứng
            </button>
          </div>
        )}
        {!canViewEvidence ? (
          <p className="muted">
            Bằng chứng chỉ khả dụng sau khi quản trị viên tiếp nhận xem xét hồ sơ tranh chấp này.
          </p>
        ) : (
          <>
            {evidence.isPending && <p role="status">Đang tải danh sách bằng chứng…</p>}
            {!evidence.isPending && evidenceItems.length === 0 && (
              <p className="muted">Chưa có bằng chứng nào được tải lên cho hồ sơ này.</p>
            )}
          </>
        )}
        {evidenceItems.map((item) => (
          <article className="evidence-card" key={item.evidenceId}>
            <div className="evidence-card-header">
              <strong>{item.description || 'Tệp bằng chứng'}</strong>
              <small className="muted tabular-nums">{formatDate(item.createdAt)}</small>
            </div>
            <PrivateImage path={item.downloadUrl} />
          </article>
        ))}
        {evidence.hasNextPage && (
          <button
            type="button"
            className="secondary"
            disabled={evidence.isFetchingNextPage}
            onClick={() => void evidence.fetchNextPage()}
          >
            Xem thêm bằng chứng
          </button>
        )}

        {d.status !== 'RESOLVED' && !isAdmin && (
          <div style={{ display: 'grid', gap: '16px', marginTop: '16px' }}>
            <label className="file-upload-btn">
              <UiIcon name="camera" size={18} />
              <span>
                {upload.isPending
                  ? 'Đang tải ảnh bằng chứng…'
                  : 'Nộp ảnh bằng chứng (PNG/JPG/WebP)'}
              </span>
              <input
                className="visually-hidden"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={upload.isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (upload.error) upload.reset();
                  if (file) upload.mutate({ file });
                  e.target.value = '';
                }}
              />
            </label>
            {upload.error && (
              <p className="error" role="alert">
                {humanizeSystemText(upload.error.message)}
              </p>
            )}
            {upload.isSuccess && (
              <p className="success-banner" role="status">
                Đã tải ảnh bằng chứng lên hồ sơ.
              </p>
            )}
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                setStatementError('');
                const trimmed = statement.trim();
                if (!trimmed) {
                  setStatementError('Vui lòng nhập nội dung ý kiến phản hồi trước khi gửi.');
                  statementRef.current?.focus();
                  return;
                }
                response.mutate(trimmed);
              }}
            >
              <label>
                Ý kiến phản hồi gửi Admin
                <textarea
                  ref={statementRef}
                  name="statement"
                  required
                  rows={3}
                  maxLength={5000}
                  value={statement}
                  placeholder="Trình bày thêm thông tin hoặc giải trình cho quản trị viên…"
                  onChange={(e) => {
                    if (statementError) setStatementError('');
                    setStatement(e.target.value);
                  }}
                />
              </label>
              {(statementError || response.error) && (
                <p className="error" role="alert">
                  {statementError || humanizeSystemText(response.error?.message ?? '')}
                </p>
              )}
              <button disabled={response.isPending}>
                {response.isPending ? 'Đang gửi…' : 'Gửi phản hồi'}
              </button>
              {response.isSuccess && (
                <p className="success-banner" role="status" style={{ marginTop: '10px' }}>
                  Đã ghi nhận phản hồi của bạn.
                </p>
              )}
            </form>
          </div>
        )}
        {canDecide && (d.farmerId || d.traderId) && (
          <div
            style={{
              display: 'grid',
              gap: '12px',
              marginTop: '16px',
              paddingTop: '14px',
              borderTop: '1px solid #dce6dd',
            }}
          >
            <h3 style={{ margin: 0 }}>Admin bổ sung bằng chứng</h3>
            <label>
              Nguồn bằng chứng từ bên
              <select
                value={adminEvidenceSource}
                onChange={(e) =>
                  setAdminEvidenceSource(e.target.value === 'trader' ? 'trader' : 'farmer')
                }
              >
                {d.farmerId && (
                  <option value="farmer">Nông dân ({d.farmerId.slice(-6).toUpperCase()})</option>
                )}
                {d.traderId && (
                  <option value="trader">Thương lái ({d.traderId.slice(-6).toUpperCase()})</option>
                )}
              </select>
            </label>
            <label>
              Mô tả bằng chứng (không bắt buộc)
              <input
                value={adminEvidenceDesc}
                maxLength={500}
                onChange={(e) => setAdminEvidenceDesc(e.target.value)}
                placeholder="Ví dụ: Biên bản cân thực tế do nông dân cung cấp"
              />
            </label>
            <label className="file-upload-btn">
              <UiIcon name="camera" size={18} />
              <span>
                {upload.isPending
                  ? 'Đang tải ảnh bằng chứng…'
                  : 'Tải lên ảnh bằng chứng (PNG/JPG/WebP)'}
              </span>
              <input
                className="visually-hidden"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={upload.isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  setAdminEvidenceError('');
                  if (upload.error) upload.reset();
                  const sourceId = adminEvidenceSource === 'trader' ? d.traderId : d.farmerId;
                  if (!sourceId) {
                    setAdminEvidenceError('Không xác định được tài khoản nguồn của bằng chứng.');
                    e.target.value = '';
                    return;
                  }
                  if (file) {
                    upload.mutate({
                      file,
                      description: adminEvidenceDesc.trim() || undefined,
                      sourceAccountId: sourceId,
                    });
                  }
                  e.target.value = '';
                }}
              />
            </label>
            {(adminEvidenceError || upload.error) && (
              <p className="error" role="alert">
                {adminEvidenceError || humanizeSystemText(upload.error?.message ?? '')}
              </p>
            )}
            {upload.isSuccess && (
              <p className="success-banner" role="status">
                Đã bổ sung bằng chứng vào hồ sơ.
              </p>
            )}
          </div>
        )}
      </section>

      {canReviewOrHandover && (
        <section className="panel">
          <h2>
            {d.status === 'OPEN' ? 'Tiếp nhận xem xét tranh chấp' : 'Nhận bàn giao xem xét hồ sơ'}
          </h2>
          <p className="muted">
            {d.status === 'OPEN'
              ? 'Chuyển hồ sơ sang trạng thái Đang xem xét để khóa phân công cho bạn.'
              : 'Hồ sơ hiện do quản trị viên khác phụ trách. Bạn có thể nhận bàn giao để tiếp tục xem xét.'}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              reviewMutation.mutate(d.stateVersion);
            }}
          >
            <label>
              Ghi chú {d.status === 'OPEN' ? 'tiếp nhận' : 'bàn giao'}
              <textarea
                rows={2}
                required
                maxLength={2000}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
              />
            </label>
            {reviewMutation.error && (
              <p className="error" role="alert">
                {humanizeSystemText(reviewMutation.error.message)}
              </p>
            )}
            <button disabled={reviewMutation.isPending || !reviewNote.trim()}>
              {reviewMutation.isPending
                ? 'Đang cập nhật…'
                : d.status === 'OPEN'
                  ? 'Nhận xem xét hồ sơ này'
                  : 'Nhận bàn giao hồ sơ'}
            </button>
          </form>
        </section>
      )}

      {canDecide && (
        <section className="panel">
          <h2>Ra quyết định xử lý tranh chấp &amp; cọc mô phỏng</h2>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              setDecisionFormError('');
              const reason = decisionReason.trim();
              if (!reason) {
                setDecisionFormError('Vui lòng nhập lý do quyết định.');
                return;
              }
              const isViolation = outcome === 'FARMER_VIOLATION' || outcome === 'TRADER_VIOLATION';
              if (isViolation && selectedEvidenceIds.length === 0) {
                setDecisionFormError(
                  'Quyết định xử phạt yêu cầu chọn ít nhất 1 bằng chứng thuộc hồ sơ.',
                );
                return;
              }
              if (outcome === 'MUTUAL_CANCEL' && selectedEvidenceIds.length < 2) {
                setDecisionFormError('Hủy thỏa thuận đôi bên yêu cầu chọn tối thiểu 2 bằng chứng.');
                return;
              }
              if (isViolation && !z.uuid().safeParse(resolvedLiableId).success) {
                setDecisionFormError('Chưa xác định được tài khoản bên vi phạm từ hợp đồng.');
                return;
              }
              const selectedRule = activeViolations.find((v) => v.code === violationCode);
              decideMutation.mutate({
                decisionId: crypto.randomUUID(),
                expectedVersion: d.stateVersion,
                outcome,
                liableAccountId: isViolation ? resolvedLiableId : null,
                violationCode: isViolation ? violationCode : null,
                penaltyPoints: isViolation ? (selectedRule?.points ?? '1') : null,
                depositDisposition:
                  outcome === 'NO_VIOLATION' || outcome === 'INSUFFICIENT_EVIDENCE'
                    ? 'NONE'
                    : depositDisposition,
                reason,
                evidenceRefs: selectedEvidenceIds,
              });
            }}
          >
            <label>
              Kết luận xử lý
              <select
                value={outcome}
                onChange={(e) => {
                  const next = e.target.value as DisputeDecisionBody['outcome'];
                  setOutcome(next);
                  setLiableAccountId('');
                  if (next === 'FARMER_VIOLATION') {
                    setViolationCode('F01');
                    setDepositDisposition('REFUND_TO_TRADER');
                  } else if (next === 'TRADER_VIOLATION') {
                    setViolationCode('T01');
                    setDepositDisposition('FORFEIT_TO_FARMER');
                  } else {
                    setDepositDisposition('NONE');
                  }
                }}
              >
                <option value="NO_VIOLATION">Không vi phạm</option>
                <option value="INSUFFICIENT_EVIDENCE">Chưa đủ bằng chứng</option>
                <option value="FARMER_VIOLATION">Nông dân vi phạm</option>
                <option value="TRADER_VIOLATION">Thương lái vi phạm</option>
                <option value="MUTUAL_CANCEL">Đôi bên đồng thuận hủy</option>
              </select>
            </label>

            {(outcome === 'FARMER_VIOLATION' || outcome === 'TRADER_VIOLATION') && (
              <>
                <label>
                  Mã vi phạm &amp; điểm uy tín trừ
                  <select value={violationCode} onChange={(e) => setViolationCode(e.target.value)}>
                    {activeViolations.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                {autoLiableId ? (
                  <p className="muted" style={{ margin: '8px 0' }}>
                    Bên chịu trách nhiệm:{' '}
                    <strong>
                      {outcome === 'FARMER_VIOLATION'
                        ? 'Nông dân của hợp đồng'
                        : 'Thương lái của hợp đồng'}
                    </strong>
                  </p>
                ) : (
                  <label>
                    Tài khoản chịu trách nhiệm (
                    {outcome === 'FARMER_VIOLATION' ? 'Nông dân' : 'Thương lái'})
                    <input
                      value={resolvedLiableId}
                      onChange={(e) => setLiableAccountId(e.target.value)}
                      required
                      placeholder="Mã tài khoản vi phạm"
                    />
                  </label>
                )}
              </>
            )}

            {outcome !== 'NO_VIOLATION' && outcome !== 'INSUFFICIENT_EVIDENCE' && (
              <label>
                Xử lý cọc mô phỏng 5%
                <select
                  value={depositDisposition}
                  onChange={(e) =>
                    setDepositDisposition(
                      e.target.value as DisputeDecisionBody['depositDisposition'],
                    )
                  }
                >
                  <option value="REFUND_TO_TRADER">Hoàn cọc mô phỏng cho thương lái</option>
                  <option value="FORFEIT_TO_FARMER">Chuyển cọc mô phỏng cho nông dân</option>
                  <option value="NONE">Không thay đổi cọc</option>
                </select>
              </label>
            )}

            {evidenceItems.length > 0 && (
              <fieldset
                style={{
                  border: '1px solid #dce6dd',
                  borderRadius: '12px',
                  padding: '12px',
                  margin: '10px 0',
                }}
              >
                <legend style={{ fontWeight: 600, padding: '0 6px' }}>
                  Chọn bằng chứng căn cứ ({selectedEvidenceIds.length} đã chọn)
                </legend>
                <div style={{ display: 'grid', gap: '8px' }}>
                  {evidenceItems.map((item) => (
                    <label
                      key={item.evidenceId}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}
                    >
                      <input
                        type="checkbox"
                        style={{ width: '20px', minHeight: '20px' }}
                        checked={selectedEvidenceIds.includes(item.evidenceId)}
                        onChange={() => toggleEvidenceRef(item.evidenceId)}
                      />
                      <span>{item.description || 'Ảnh bằng chứng'}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <label>
              Lý do quyết định
              <textarea
                rows={3}
                required
                maxLength={5000}
                value={decisionReason}
                onChange={(e) => setDecisionReason(e.target.value)}
                placeholder="Nêu rõ căn cứ, đối chiếu bằng chứng và kết luận…"
              />
            </label>

            {(decisionFormError || decideMutation.error) && (
              <p className="error" role="alert">
                {decisionFormError || humanizeSystemText(decideMutation.error?.message ?? '')}
              </p>
            )}
            <button disabled={decideMutation.isPending}>
              {decideMutation.isPending ? 'Đang lưu quyết định…' : 'Ban hành quyết định giải quyết'}
            </button>
          </form>
        </section>
      )}

      {canShowReversalSection && d.decision && (
        <section className="panel">
          <h2>Đảo ngược quyết định xử lý</h2>
          {d.decision.adminId === session?.accountId ? (
            <p className="muted">
              Cần một quản trị viên độc lập khác thực hiện đảo ngược quyết định do chính bạn ban
              hành.
            </p>
          ) : (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                setReversalError('');
                if (reversalEvidenceIds.length < 1 || reversalEvidenceIds.length > 20) {
                  setReversalError('Đảo ngược quyết định yêu cầu chọn từ 1 đến 20 bằng chứng.');
                  return;
                }
                if (!reversalReason.trim()) {
                  setReversalError('Vui lòng nhập lý do đảo ngược quyết định.');
                  return;
                }
                reverseMutation.mutate({
                  decisionId: d.decision!.decisionId,
                  reason: reversalReason.trim(),
                  evidenceRefs: reversalEvidenceIds,
                });
              }}
            >
              <p className="muted">
                Áp dụng khi có bằng chứng mới chứng minh quyết định trước đó chưa phù hợp. Lịch sử
                quyết định cũ vẫn được lưu giữ.
              </p>
              {evidenceItems.length > 0 && (
                <fieldset
                  style={{
                    border: '1px solid #dce6dd',
                    borderRadius: '12px',
                    padding: '12px',
                    margin: '10px 0',
                  }}
                >
                  <legend style={{ fontWeight: 600, padding: '0 6px' }}>
                    Chọn bằng chứng căn cứ ({reversalEvidenceIds.length} đã chọn)
                  </legend>
                  <div style={{ display: 'grid', gap: '8px' }}>
                    {evidenceItems.map((item) => (
                      <label
                        key={item.evidenceId}
                        style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}
                      >
                        <input
                          type="checkbox"
                          style={{ width: '20px', minHeight: '20px' }}
                          checked={reversalEvidenceIds.includes(item.evidenceId)}
                          onChange={() => toggleReversalEvidenceRef(item.evidenceId)}
                        />
                        <span>{item.description || 'Ảnh bằng chứng'}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <label>
                Lý do đảo ngược
                <textarea
                  rows={3}
                  required
                  maxLength={5000}
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  placeholder="Nêu rõ căn cứ đảo ngược quyết định ban đầu…"
                />
              </label>
              {(reversalError || reverseMutation.error) && (
                <p className="error" role="alert">
                  {reversalError || humanizeSystemText(reverseMutation.error?.message ?? '')}
                </p>
              )}
              <button disabled={reverseMutation.isPending}>
                {reverseMutation.isPending ? 'Đang đảo ngược…' : 'Xác nhận đảo ngược quyết định'}
              </button>
            </form>
          )}
        </section>
      )}

      {canForceComplete && (
        <section className="panel">
          <div className="actions" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>Hoàn tất hợp đồng thay mặt (sau kết luận không vi phạm)</h2>
            <button
              type="button"
              className="secondary"
              onClick={() => setCompleteOpen((open) => !open)}
            >
              {completeOpen ? 'Thu gọn' : 'Mở biểu mẫu'}
            </button>
          </div>
          {forceCompleteMutation.isSuccess && forceCompleteMutation.data && (
            <p className="success-banner" role="status" style={{ marginTop: '12px' }}>
              Đã hoàn tất hợp đồng HĐ-
              {forceCompleteMutation.data.contractId.slice(-6).toUpperCase()} · Trạng thái cọc:{' '}
              {depositStatusLabels[forceCompleteMutation.data.depositStatus] ??
                forceCompleteMutation.data.depositStatus}
              .
            </p>
          )}
          <MotionDisclosure open={completeOpen} panelKey="admin-complete-form">
            <form
              noValidate
              style={{ marginTop: '14px' }}
              onSubmit={(e) => {
                e.preventDefault();
                setCompleteError('');
                const version = Number.parseInt(completeExpectedVersion, 10);
                if (!Number.isInteger(version) || version < 1) {
                  setCompleteError('Phiên bản hợp đồng (expectedVersion) phải là số nguyên >= 1.');
                  return;
                }
                if (completeEvidenceIds.length < 1 || completeEvidenceIds.length > 20) {
                  setCompleteError('Yêu cầu chọn từ 1 đến 20 bằng chứng thuộc hồ sơ tranh chấp.');
                  return;
                }
                if (!completeReason.trim()) {
                  setCompleteError('Vui lòng nhập lý do hoàn tất hợp đồng.');
                  return;
                }
                forceCompleteMutation.mutate({
                  contractId: d.contractId,
                  reason: completeReason.trim(),
                  evidenceRefs: completeEvidenceIds,
                  expectedVersion: version,
                });
              }}
            >
              <label>
                Phiên bản hợp đồng dự kiến (expectedVersion)
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={completeExpectedVersion}
                  onChange={(e) => setCompleteExpectedVersion(e.target.value)}
                />
              </label>
              {evidenceItems.length > 0 && (
                <fieldset
                  style={{
                    border: '1px solid #dce6dd',
                    borderRadius: '12px',
                    padding: '12px',
                    margin: '10px 0',
                  }}
                >
                  <legend style={{ fontWeight: 600, padding: '0 6px' }}>
                    Chọn bằng chứng xác nhận hoàn tất ({completeEvidenceIds.length} đã chọn)
                  </legend>
                  <div style={{ display: 'grid', gap: '8px' }}>
                    {evidenceItems.map((item) => (
                      <label
                        key={item.evidenceId}
                        style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}
                      >
                        <input
                          type="checkbox"
                          style={{ width: '20px', minHeight: '20px' }}
                          checked={completeEvidenceIds.includes(item.evidenceId)}
                          onChange={() => toggleCompleteEvidenceRef(item.evidenceId)}
                        />
                        <span>{item.description || 'Ảnh bằng chứng'}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <label>
                Lý do hoàn tất hợp đồng
                <textarea
                  rows={3}
                  required
                  maxLength={5000}
                  value={completeReason}
                  onChange={(e) => setCompleteReason(e.target.value)}
                  placeholder="Nêu căn cứ xác nhận giao dịch đã hoàn tất…"
                />
              </label>
              {(completeError || forceCompleteMutation.error) && (
                <p className="error" role="alert">
                  {completeError || humanizeSystemText(forceCompleteMutation.error?.message ?? '')}
                </p>
              )}
              <button disabled={forceCompleteMutation.isPending}>
                {forceCompleteMutation.isPending ? 'Đang hoàn tất…' : 'Xác nhận hoàn tất hợp đồng'}
              </button>
            </form>
          </MotionDisclosure>
        </section>
      )}
    </>
  );
}

function AdminDisputesWorkspace({
  sessionAccountId,
  adminStatus,
  setAdminStatus,
  adminDisputes,
}: {
  sessionAccountId?: string;
  adminStatus: string;
  setAdminStatus: (next: string) => void;
  adminDisputes: {
    isPending: boolean;
    isFetching: boolean;
    isFetchingNextPage: boolean;
    hasNextPage: boolean;
    error: Error | null;
    data?: { pages: { items: DisputeItem[] }[] };
    refetch: () => Promise<unknown>;
    fetchNextPage: () => Promise<unknown>;
  };
}) {
  const nav = useNavigate();
  const cache = useQueryClient();
  const [lookupId, setLookupId] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [openFiling, setOpenFiling] = useState(false);
  const [contractId, setContractId] = useState('');
  const [onBehalfOfAccountId, setOnBehalfOfAccountId] = useState('');
  const [reasonCode, setReasonCode] = useState('DELIVERY_ISSUE');
  const [description, setDescription] = useState('');
  const [verificationNote, setVerificationNote] = useState('');
  const [filingError, setFilingError] = useState('');

  const filingMutation = useMutation({
    mutationFn: () =>
      paymentsApi.adminOpenDispute(contractId.trim(), {
        onBehalfOfAccountId: onBehalfOfAccountId.trim(),
        reasonCode,
        description: description.trim(),
        verificationNote: verificationNote.trim(),
      }),
    onSuccess: (created) => {
      setFilingError('');
      setOpenFiling(false);
      setContractId('');
      setOnBehalfOfAccountId('');
      setDescription('');
      setVerificationNote('');
      void cache.invalidateQueries({ queryKey: ['payments', sessionAccountId] });
      void nav(`/payments/disputes/${created.disputeId}`);
    },
  });

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <section className="panel">
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Tra cứu &amp; mở tranh chấp thay mặt</h2>
          <button
            type="button"
            className={openFiling ? 'secondary' : ''}
            onClick={() => setOpenFiling((open) => !open)}
          >
            {openFiling ? 'Đóng biểu mẫu mở hộ' : '+ Mở tranh chấp thay mặt người dùng'}
          </button>
        </div>
        <form
          style={{ marginTop: '12px' }}
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = lookupId.trim();
            if (!z.uuid().safeParse(trimmed).success) {
              setLookupError('Mã hồ sơ tranh chấp phải là UUID hợp lệ.');
              return;
            }
            setLookupError('');
            void nav(`/payments/disputes/${trimmed}`);
          }}
        >
          <div className="actions" style={{ alignItems: 'end', flexWrap: 'wrap' }}>
            <label style={{ flex: '1 1 260px', margin: 0 }}>
              Tra cứu nhanh hồ sơ tranh chấp (UUID)
              <input
                value={lookupId}
                onChange={(e) => {
                  setLookupId(e.target.value);
                  if (lookupError) setLookupError('');
                }}
                placeholder="Dán mã UUID hồ sơ tranh chấp…"
              />
            </label>
            <button type="submit" className="secondary">
              Mở hồ sơ
            </button>
          </div>
          {lookupError && (
            <p className="error" role="alert">
              {lookupError}
            </p>
          )}
        </form>

        <MotionDisclosure open={openFiling} panelKey="admin-open-filing-form">
          <form
            noValidate
            style={{
              marginTop: '16px',
              paddingTop: '14px',
              borderTop: '1px solid #dce6dd',
              display: 'grid',
              gap: '10px',
            }}
            onSubmit={(e) => {
              e.preventDefault();
              setFilingError('');
              if (!z.uuid().safeParse(contractId.trim()).success) {
                setFilingError('Mã hợp đồng phải là UUID hợp lệ.');
                return;
              }
              if (!z.uuid().safeParse(onBehalfOfAccountId.trim()).success) {
                setFilingError('Mã tài khoản người được đại diện phải là UUID hợp lệ.');
                return;
              }
              if (!description.trim() || !verificationNote.trim()) {
                setFilingError('Vui lòng nhập đầy đủ mô tả tranh chấp và ghi chú xác minh.');
                return;
              }
              filingMutation.mutate();
            }}
          >
            <label>
              Mã hợp đồng (UUID)
              <input
                required
                value={contractId}
                onChange={(e) => setContractId(e.target.value)}
                placeholder="UUID hợp đồng cần mở tranh chấp"
              />
            </label>
            <label>
              Tài khoản được đại diện (UUID nông dân hoặc thương lái)
              <input
                required
                value={onBehalfOfAccountId}
                onChange={(e) => setOnBehalfOfAccountId(e.target.value)}
                placeholder="UUID người yêu cầu mở tranh chấp"
              />
            </label>
            <label>
              Lý do tranh chấp
              <select value={reasonCode} onChange={(e) => setReasonCode(e.target.value)}>
                {Object.entries(disputeReasonLabels).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Mô tả chi tiết tranh chấp
              <textarea
                rows={3}
                required
                maxLength={5000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tóm tắt sự cố và yêu cầu xử lý…"
              />
            </label>
            <label>
              Ghi chú xác minh danh tính người yêu cầu
              <textarea
                rows={2}
                required
                maxLength={5000}
                value={verificationNote}
                onChange={(e) => setVerificationNote(e.target.value)}
                placeholder="Ví dụ: Đã xác minh qua số điện thoại đăng ký lúc 10:30…"
              />
            </label>
            {(filingError || filingMutation.error) && (
              <p className="error" role="alert">
                {filingError || humanizeSystemText(filingMutation.error?.message ?? '')}
              </p>
            )}
            <button disabled={filingMutation.isPending}>
              {filingMutation.isPending ? 'Đang mở hồ sơ…' : 'Tạo hồ sơ tranh chấp thay mặt'}
            </button>
          </form>
        </MotionDisclosure>
      </section>

      <section className="panel">
        <div className="actions" style={{ justifyContent: 'space-between', marginBottom: '14px' }}>
          <h2 style={{ margin: 0 }}>Danh sách hồ sơ tranh chấp</h2>
          <button
            type="button"
            className="secondary"
            disabled={adminDisputes.isFetching}
            onClick={() => void adminDisputes.refetch()}
          >
            Làm mới
          </button>
        </div>
        <div
          className="actions"
          style={{ marginBottom: '14px', flexWrap: 'wrap' }}
          role="tablist"
          aria-label="Lọc trạng thái tranh chấp"
        >
          {[
            { value: '', label: 'Tất cả' },
            { value: 'OPEN', label: 'Chờ tiếp nhận' },
            { value: 'UNDER_REVIEW', label: 'Đang xem xét' },
            { value: 'RESOLVED', label: 'Đã giải quyết' },
          ].map((tab) => {
            const active = adminStatus === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                className={`admin-dispute-tab${active ? ' is-active' : ''}`}
                onClick={() => setAdminStatus(tab.value)}
              >
                {active && (
                  <MotionTabPill
                    layoutId="admin-disputes-status-tab"
                    className="motion-dispute-tab-pill"
                  />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>

        {adminDisputes.isPending && <p role="status">Đang tải danh sách tranh chấp…</p>}
        {adminDisputes.error && (
          <div className="error" role="alert">
            <p style={{ margin: '0 0 8px' }}>{adminDisputes.error.message}</p>
            <button type="button" onClick={() => void adminDisputes.refetch()}>
              Thử lại
            </button>
          </div>
        )}
        {adminDisputes.data?.pages[0]?.items.length === 0 && (
          <p className="muted">Không có hồ sơ tranh chấp nào phù hợp bộ lọc hiện tại.</p>
        )}
        {adminDisputes.data?.pages
          .flatMap((p) => p.items)
          .map((item) => {
            const assignmentLabel =
              item.status === 'OPEN'
                ? 'Chờ tiếp nhận'
                : item.assignedAdminId === sessionAccountId
                  ? 'Bạn đang phụ trách'
                  : 'Admin khác phụ trách';
            return (
              <article className="room-link" key={item.disputeId} style={{ display: 'block' }}>
                <div className="actions" style={{ justifyContent: 'space-between' }}>
                  <Link to={'/payments/disputes/' + item.disputeId}>
                    Hồ sơ TC-{item.disputeId.slice(-6).toUpperCase()} ·{' '}
                    {disputeReasonLabels[item.reasonCode] ?? humanizeSystemText(item.reasonCode)}
                  </Link>
                  <span className={`status-pill ${depositStatusTone(item.status)}`}>
                    {disputeStatusLabels[item.status] ?? item.status}
                  </span>
                </div>
                <p style={{ margin: '6px 0' }}>{item.description}</p>
                <small className="muted tabular-nums">
                  Hợp đồng HĐ-{item.contractId.slice(-6).toUpperCase()} ·{' '}
                  {item.depositHold ? 'Đang giữ cọc mô phỏng' : 'Không giữ cọc'} · {assignmentLabel}
                  {item.createdAt ? ` · Mở lúc ${formatDate(item.createdAt)}` : ''}
                  {item.outcome
                    ? ` · Kết quả: ${disputeOutcomeLabels[item.outcome] ?? humanizeSystemText(item.outcome)}`
                    : ''}
                </small>
              </article>
            );
          })}
        {adminDisputes.hasNextPage && (
          <button
            type="button"
            style={{ marginTop: '12px' }}
            disabled={adminDisputes.isFetchingNextPage}
            onClick={() => void adminDisputes.fetchNextPage()}
          >
            Xem thêm hồ sơ
          </button>
        )}
      </section>
    </div>
  );
}
