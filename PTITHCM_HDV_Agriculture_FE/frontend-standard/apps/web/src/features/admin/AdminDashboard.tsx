import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { accountStatusLabels, userRoleLabels, type AccountStatus } from '@agri/contracts';
import { paymentsApi } from '../../shared/api/modules';
import { useSession } from '../../shared/hooks/useAuth';
import { UiIcon } from '../../shared/ui/UiIcon';
import { formatDate, humanizeSystemText } from '../../shared/utils/formatters';
import { useUnreadCount } from '../notifications/hooks/useNotifications';
import { useAccounts } from '../users/hooks/useUsers';
import '../users/pages/dashboard.css';
import './admin.css';

const DISPUTE_STATUS_LABELS: Record<string, string> = {
  OPEN: 'Chờ tiếp nhận',
  UNDER_REVIEW: 'Đang xem xét',
  RESOLVED: 'Đã giải quyết',
};

const DISPUTE_REASON_LABELS: Record<string, string> = {
  DELIVERY_ISSUE: 'Chậm lịch giao nhận lúa',
  QUALITY_MISMATCH: 'Chất lượng không đúng thỏa thuận',
  QUANTITY_SHORTAGE: 'Thiếu sản lượng thỏa thuận',
  PAYMENT_ISSUE: 'Vấn đề tiền cọc / thanh toán',
  LATE_DELIVERY: 'Giao nhận trễ hạn',
  OTHER: 'Lý do khác',
};

function accountStatusTone(status: AccountStatus): string {
  if (status === 'ACTIVE') return 'is-active';
  if (status === 'UNVERIFIED') return 'is-unverified';
  if (status === 'LOCKED') return 'is-locked';
  return 'is-inactive';
}

function disputeStatusTone(status: string): string {
  if (status === 'RESOLVED') return 'is-success';
  if (status === 'UNDER_REVIEW') return 'is-active';
  return 'is-warning';
}

export function AdminDashboard({ demo }: { demo: boolean }) {
  if (demo) {
    return (
      <div className="admin-dashboard">
        <div className="admin-dashboard-main">
          <header>
            <div className="dash-title-row">
              <h1>Trung tâm quản trị</h1>
              <span className="dash-mode-badge">Demo</span>
            </div>
          </header>
          <section className="dash-card admin-hero">
            <div className="admin-hero-body">
              <h2>Chế độ xem thử cục bộ</h2>
              <p>
                Đăng nhập bằng tài khoản quản trị trên máy chủ để quản lý tài khoản, tiếp nhận tranh
                chấp và theo dõi thông báo hệ thống.
              </p>
              <div className="admin-hero-actions">
                <Link className="admin-btn-primary" to="/dang-nhap">
                  <UiIcon name="profile" size={18} />
                  Đăng nhập máy chủ
                </Link>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  return <LiveAdminDashboard />;
}

function LiveAdminDashboard() {
  const session = useSession();
  const recentAccounts = useAccounts({ page: 0, size: 5 });
  const lockedAccounts = useAccounts({ page: 0, size: 1, status: 'LOCKED' });
  const unverifiedAccounts = useAccounts({ page: 0, size: 1, status: 'UNVERIFIED' });
  const unreadNotifications = useUnreadCount();

  const openDisputes = useQuery({
    queryKey: ['payments', session?.accountId, 'admin-disputes', 'dashboard-open'],
    enabled: Boolean(session?.tokens && session.role === 'ADMIN'),
    queryFn: ({ signal }) => paymentsApi.adminDisputes('OPEN', undefined, 5, signal),
  });

  const reviewDisputes = useQuery({
    queryKey: ['payments', session?.accountId, 'admin-disputes', 'dashboard-review'],
    enabled: Boolean(session?.tokens && session.role === 'ADMIN'),
    queryFn: ({ signal }) => paymentsApi.adminDisputes('UNDER_REVIEW', undefined, 5, signal),
  });

  const openItems = openDisputes.data?.items ?? [];
  const reviewItems = reviewDisputes.data?.items ?? [];
  const priorityQueue = [...openItems, ...reviewItems].slice(0, 5);
  const disputesLoading = openDisputes.isPending || reviewDisputes.isPending;
  const disputesError = openDisputes.error ?? reviewDisputes.error;

  const openCountLabel = openDisputes.data
    ? `${openItems.length}${openDisputes.data.nextCursor ? '+' : ''}`
    : openDisputes.isPending
      ? '…'
      : '—';
  const reviewCountLabel = reviewDisputes.data
    ? `${reviewItems.length}${reviewDisputes.data.nextCursor ? '+' : ''}`
    : reviewDisputes.isPending
      ? '…'
      : '—';

  const lockedCount = lockedAccounts.data?.totalElements ?? 0;
  const unverifiedCount = unverifiedAccounts.data?.totalElements ?? 0;

  return (
    <div className="admin-dashboard">
      <div className="admin-dashboard-main">
        <header>
          <h1>Trung tâm quản trị</h1>
        </header>

        <section className="dash-card admin-hero">
          <div className="admin-hero-body">
            <h2>Trung tâm quản trị Ruộng Lúa Việt</h2>
            <p>
              Điều phối tài khoản người dùng, xử lý hồ sơ tranh chấp độc lập và giám sát hoạt động
              trên thị trường lúa.
            </p>
            <div className="admin-hero-actions">
              <Link className="admin-btn-secondary" to="/quan-ly-tai-khoan">
                <UiIcon name="accounts" size={18} />
                Quản lý tài khoản
              </Link>
              <Link className="admin-btn-secondary" to="/payments?view=disputes">
                <UiIcon name="disputes" size={18} />
                Hồ sơ tranh chấp
              </Link>
              <Link className="admin-btn-secondary" to="/thi-truong">
                <UiIcon name="listings" size={18} />
                Giám sát thị trường
              </Link>
            </div>
          </div>
        </section>

        <div className="admin-kpi-grid" aria-label="Chỉ số tổng quan quản trị">
          <Link className="admin-kpi-card" to="/quan-ly-tai-khoan">
            <small>Tổng tài khoản</small>
            <strong>
              {recentAccounts.data
                ? recentAccounts.data.totalElements.toLocaleString('vi-VN')
                : recentAccounts.isPending
                  ? '…'
                  : '—'}
            </strong>
            <span className="admin-kpi-meta">
              <span className={`admin-kpi-chip${lockedCount > 0 ? ' is-danger' : ''}`}>
                {lockedCount} đã khóa
              </span>
              <span className={`admin-kpi-chip${unverifiedCount > 0 ? ' is-warning' : ''}`}>
                {unverifiedCount} chờ OTP
              </span>
            </span>
          </Link>

          <Link className="admin-kpi-card is-warning" to="/payments?view=disputes">
            <small>Tranh chấp chờ tiếp nhận</small>
            <strong>{openCountLabel}</strong>
            <span className="admin-kpi-meta">Ưu tiên phân công xem xét</span>
          </Link>

          <Link className="admin-kpi-card" to="/payments?view=disputes">
            <small>Tranh chấp đang xem xét</small>
            <strong>{reviewCountLabel}</strong>
            <span className="admin-kpi-meta">Đang đối chiếu bằng chứng</span>
          </Link>

          <Link className="admin-kpi-card" to="/thong-bao">
            <small>Thông báo chưa đọc</small>
            <strong>
              {unreadNotifications.data
                ? unreadNotifications.data.count.toLocaleString('vi-VN')
                : unreadNotifications.isPending
                  ? '…'
                  : '—'}
            </strong>
            <span className="admin-kpi-meta">Cập nhật hệ thống</span>
          </Link>
        </div>

        <section className="dash-card">
          <div className="admin-card-header">
            <h2>Tranh chấp cần xử lý</h2>
            <Link to="/payments?view=disputes">Xem tất cả →</Link>
          </div>
          {disputesLoading ? (
            <p className="admin-empty" role="status">
              Đang tải hàng đợi tranh chấp…
            </p>
          ) : disputesError ? (
            <div className="admin-error-row" role="alert">
              <span>{humanizeSystemText(disputesError.message)}</span>
              <button
                type="button"
                onClick={() => {
                  void openDisputes.refetch();
                  void reviewDisputes.refetch();
                }}
              >
                Thử lại
              </button>
            </div>
          ) : priorityQueue.length === 0 ? (
            <p className="admin-empty">Hiện chưa có hồ sơ tranh chấp nào cần xử lý.</p>
          ) : (
            <div className="admin-list">
              {priorityQueue.map((item) => {
                const assignmentLabel =
                  item.status === 'OPEN'
                    ? 'Chưa phân công'
                    : item.assignedAdminId === session?.accountId
                      ? 'Bạn đang phụ trách'
                      : 'Admin khác phụ trách';
                return (
                  <Link
                    key={item.disputeId}
                    className="admin-list-item"
                    to={`/payments/disputes/${item.disputeId}`}
                  >
                    <div className="admin-list-main">
                      <strong>
                        TC-{item.disputeId.slice(-6).toUpperCase()} ·{' '}
                        {DISPUTE_REASON_LABELS[item.reasonCode] ??
                          humanizeSystemText(item.reasonCode)}
                      </strong>
                      <small>
                        HĐ-{item.contractId.slice(-6).toUpperCase()} ·{' '}
                        {item.depositHold ? 'Đang giữ cọc mô phỏng' : 'Không giữ cọc'} ·{' '}
                        {assignmentLabel}
                      </small>
                    </div>
                    <span className={`admin-status-pill ${disputeStatusTone(item.status)}`}>
                      {DISPUTE_STATUS_LABELS[item.status] ?? item.status}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="dash-card">
          <div className="admin-card-header">
            <h2>Tài khoản gần đây</h2>
            <Link to="/quan-ly-tai-khoan">Mở quản lý tài khoản →</Link>
          </div>
          {recentAccounts.isPending ? (
            <p className="admin-empty" role="status">
              Đang tải danh sách tài khoản…
            </p>
          ) : recentAccounts.error ? (
            <div className="admin-error-row" role="alert">
              <span>{humanizeSystemText(recentAccounts.error.message)}</span>
              <button type="button" onClick={() => void recentAccounts.refetch()}>
                Thử lại
              </button>
            </div>
          ) : (recentAccounts.data?.items.length ?? 0) === 0 ? (
            <p className="admin-empty">Chưa có tài khoản nào trên hệ thống.</p>
          ) : (
            <div className="admin-list">
              {recentAccounts.data?.items.map((account) => (
                <div key={account.accountId} className="admin-list-item">
                  <div className="admin-account-lead">
                    <span className="admin-avatar-initials" aria-hidden="true">
                      {account.username.trim().slice(0, 2).toUpperCase() || 'TK'}
                    </span>
                    <div className="admin-list-main">
                      <strong>{account.username}</strong>
                      <small>
                        {account.email ?? 'Chưa có email'} · {userRoleLabels[account.role]} ·{' '}
                        {formatDate(account.createdAt)}
                      </small>
                    </div>
                  </div>
                  <span className={`admin-status-pill ${accountStatusTone(account.status)}`}>
                    {accountStatusLabels[account.status]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <aside className="admin-dashboard-aside" aria-label="Điều hành nhanh">
        <section className="dash-card">
          <h2>Điều hành nhanh</h2>
          <div className="admin-side-links">
            <Link to="/quan-ly-tai-khoan">
              <UiIcon name="accounts" size={18} />
              Quản lý tài khoản
            </Link>
            <Link to="/payments?view=disputes">
              <UiIcon name="disputes" size={18} />
              Hồ sơ tranh chấp
            </Link>
            <Link to="/thi-truong">
              <UiIcon name="listings" size={18} />
              Thị trường lúa
            </Link>
            <Link to="/thong-bao">
              <UiIcon name="notifications" size={18} />
              Thông báo hệ thống
            </Link>
            <Link to="/tai-khoan">
              <UiIcon name="profile" size={18} />
              Hồ sơ cá nhân
            </Link>
          </div>
        </section>
      </aside>
    </div>
  );
}
