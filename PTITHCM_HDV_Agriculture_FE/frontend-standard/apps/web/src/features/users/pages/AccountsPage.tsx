import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  accountStatusLabels,
  accountStatusSchema,
  userRoleLabels,
  roleSchema,
  registrationRequest,
  emptyRegistration,
  type AccountFilters,
  type AccountStatus,
} from '@agri/contracts';
import { EASE_OUT, MotionTabPill } from '../../../shared/motion/primitives';
import { UiIcon } from '../../../shared/ui/UiIcon';
import { formatDate } from '../../../shared/utils/formatters';
import { Avatar } from '../components/Avatar';
import { UserError, UserLayout } from '../components/UserLayout';
import { ProfileEditor } from '../components/ProfileEditor';
import { useAccount, useAccounts, useManageAccount, useSession } from '../hooks/useUsers';

function statusClass(status: AccountStatus): string {
  if (status === 'ACTIVE') return 'is-active';
  if (status === 'UNVERIFIED') return 'is-unverified';
  if (status === 'LOCKED') return 'is-locked';
  return 'is-inactive';
}

export function AccountsPage() {
  const session = useSession();
  const reduce = useReducedMotion();
  const [filters, setFilters] = useState<AccountFilters>({ page: 0 });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const [create, setCreate] = useState(false);

  const list = useAccounts(filters);
  const allStats = useAccounts({ page: 0, size: 1 });
  const activeStats = useAccounts({ page: 0, size: 1, status: 'ACTIVE' });
  const lockedStats = useAccounts({ page: 0, size: 1, status: 'LOCKED' });
  const unverifiedStats = useAccounts({ page: 0, size: 1, status: 'UNVERIFIED' });

  const normalizedSearch = search.trim().toLowerCase();
  const visibleItems = (list.data?.items ?? []).filter((account) => {
    if (!normalizedSearch) return true;
    return (
      account.username.toLowerCase().includes(normalizedSearch) ||
      (account.email ?? '').toLowerCase().includes(normalizedSearch) ||
      account.accountId.toLowerCase().includes(normalizedSearch)
    );
  });

  const hasPanel = create || Boolean(selected && session?.role === 'ADMIN');

  const kpiTiles: {
    label: string;
    value: string;
    status?: AccountStatus;
    tone?: string;
  }[] = [
    {
      label: 'Tổng tài khoản',
      value: allStats.data ? allStats.data.totalElements.toLocaleString('vi-VN') : '…',
    },
    {
      label: 'Đang hoạt động',
      value: activeStats.data ? activeStats.data.totalElements.toLocaleString('vi-VN') : '…',
      status: 'ACTIVE',
    },
    {
      label: 'Đã khóa',
      value: lockedStats.data ? lockedStats.data.totalElements.toLocaleString('vi-VN') : '…',
      status: 'LOCKED',
      tone: 'is-danger',
    },
    {
      label: 'Chưa xác minh',
      value: unverifiedStats.data
        ? unverifiedStats.data.totalElements.toLocaleString('vi-VN')
        : '…',
      status: 'UNVERIFIED',
      tone: 'is-warning',
    },
  ];

  return (
    <UserLayout admin>
      <header className="user-page-heading">
        <h1>Quản lý tài khoản</h1>
        <button
          className="user-primary"
          onClick={() => {
            setCreate(true);
            setSelected('');
          }}
        >
          + Tạo tài khoản
        </button>
      </header>

      <section className="user-kpi-strip" aria-label="Thống kê tài khoản">
        {kpiTiles.map((tile) => {
          const isSelected = (tile.status ?? undefined) === filters.status;
          return (
            <button
              key={tile.label}
              type="button"
              className={`user-kpi-tile${tile.tone ? ` ${tile.tone}` : ''}${isSelected ? ' is-selected' : ''}`}
              aria-pressed={isSelected}
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  page: 0,
                  status: tile.status,
                }))
              }
            >
              <small>{tile.label}</small>
              <strong>{tile.value}</strong>
              {isSelected && (
                <MotionTabPill layoutId="admin-accounts-kpi-active" className="motion-kpi-pill" />
              )}
            </button>
          );
        })}
      </section>

      <div className="user-toolbar">
        <label className="user-toolbar-search">
          Tìm trên trang này
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tên đăng nhập, email hoặc mã TK…"
          />
        </label>
        <label>
          Vai trò
          <select
            value={filters.role ?? ''}
            onChange={(e) =>
              setFilters({ ...filters, page: 0, role: roleSchema.safeParse(e.target.value).data })
            }
          >
            <option value="">Tất cả vai trò</option>
            {roleSchema.options.map((role) => (
              <option key={role} value={role}>
                {userRoleLabels[role]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Trạng thái
          <select
            value={filters.status ?? ''}
            onChange={(e) =>
              setFilters({
                ...filters,
                page: 0,
                status: accountStatusSchema.safeParse(e.target.value).data,
              })
            }
          >
            <option value="">Tất cả trạng thái</option>
            {accountStatusSchema.options.map((status) => (
              <option key={status} value={status}>
                {accountStatusLabels[status]}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => void list.refetch()} disabled={list.isFetching}>
          Làm mới
        </button>
      </div>

      <div className={`user-admin-grid${hasPanel ? ' has-panel' : ''}`}>
        <div>
          {list.isPending ? (
            <p role="status">Đang tải tài khoản…</p>
          ) : list.error ? (
            <UserError error={list.error} retry={() => void list.refetch()} />
          ) : (
            <section className="user-card">
              <div className="user-table-wrap">
                <table className="user-table">
                  <thead>
                    <tr>
                      <th>Tài khoản</th>
                      <th>Vai trò</th>
                      <th>Trạng thái</th>
                      <th>Ngày tạo</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleItems.map((account) => {
                      const isRowSelected = selected === account.accountId;
                      return (
                        <tr
                          key={account.accountId}
                          className={isRowSelected ? 'is-selected' : undefined}
                        >
                          <td data-label="Tài khoản">
                            <div className="user-account-cell">
                              <span className="user-row-avatar" aria-hidden="true">
                                {account.username.trim().slice(0, 2).toUpperCase() || 'TK'}
                              </span>
                              <div>
                                <strong>{account.username}</strong>
                                <small>{account.email ?? 'Chưa có email'}</small>
                              </div>
                            </div>
                          </td>
                          <td data-label="Vai trò">
                            <span className="user-role-pill">{userRoleLabels[account.role]}</span>
                          </td>
                          <td data-label="Trạng thái">
                            <span className={`user-badge ${statusClass(account.status)}`}>
                              {accountStatusLabels[account.status]}
                            </span>
                          </td>
                          <td data-label="Ngày tạo" className="tabular-nums">
                            {formatDate(account.createdAt)}
                          </td>
                          <td data-label="Thao tác">
                            <button
                              onClick={() => {
                                setSelected(account.accountId);
                                setCreate(false);
                              }}
                            >
                              {isRowSelected ? 'Đang xem' : 'Xem chi tiết'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {visibleItems.length === 0 && (
                <p className="user-empty">
                  {normalizedSearch
                    ? 'Không tìm thấy tài khoản khớp từ khóa trên trang này.'
                    : 'Không có tài khoản khớp bộ lọc.'}
                </p>
              )}
              <div className="user-pagination">
                <button
                  disabled={filters.page === 0 || list.isFetching}
                  onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
                >
                  ← Trước
                </button>
                <span className="tabular-nums">
                  Trang {filters.page + 1} / {Math.max(1, list.data?.totalPages ?? 0)} ·{' '}
                  {list.data?.totalElements ?? 0} tài khoản
                </span>
                <button
                  disabled={filters.page + 1 >= (list.data?.totalPages ?? 0) || list.isFetching}
                  onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
                >
                  Sau →
                </button>
              </div>
            </section>
          )}
        </div>

        <AnimatePresence mode="wait">
          {create ? (
            <motion.section
              key="create"
              className="user-card user-detail-panel"
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: 10 }}
              transition={{ duration: reduce ? 0.12 : 0.21, ease: EASE_OUT }}
            >
              <div className="user-page-heading">
                <h2>Tạo tài khoản</h2>
                <button onClick={() => setCreate(false)}>Đóng</button>
              </div>
              <CreateAccountForm />
            </motion.section>
          ) : selected && session?.role === 'ADMIN' ? (
            <motion.div
              key={selected}
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: 10 }}
              transition={{ duration: reduce ? 0.12 : 0.21, ease: EASE_OUT }}
            >
              <AccountDetail id={selected} close={() => setSelected('')} />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </UserLayout>
  );
}

function AccountDetail({ id, close }: { id: string; close: () => void }) {
  const query = useAccount(id);
  const [copied, setCopied] = useState(false);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard?.writeText(id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="user-card user-detail-panel">
      <div className="user-page-heading">
        <h2>Chi tiết tài khoản</h2>
        <button onClick={close}>Đóng</button>
      </div>
      {query.isPending ? (
        <p role="status">Đang tải…</p>
      ) : query.error ? (
        <UserError error={query.error} retry={() => void query.refetch()} />
      ) : (
        query.data && (
          <>
            <div className="user-detail-head">
              <Avatar
                path={query.data.profile?.avatarUrl ?? null}
                name={query.data.username}
                editable={false}
              />
              <div className="user-detail-meta">
                <h3>{query.data.username}</h3>
                <p>{query.data.email ?? 'Chưa có email'}</p>
                <div className="user-detail-badges">
                  <span className="user-role-pill">{userRoleLabels[query.data.role]}</span>
                  <span className={`user-badge ${statusClass(query.data.status)}`}>
                    {accountStatusLabels[query.data.status]}
                  </span>
                </div>
              </div>
            </div>

            <dl className="user-detail-dl">
              <dt>Mã tài khoản</dt>
              <dd>
                <span className="user-id-copy">
                  <code>{query.data.accountId}</code>
                  <button type="button" onClick={() => void handleCopyId()}>
                    <UiIcon name={copied ? 'check' : 'copy'} size={14} />
                    {copied ? 'Đã sao chép' : 'Sao chép'}
                  </button>
                </span>
              </dd>
              <dt>Ngày tạo</dt>
              <dd>{formatDate(query.data.createdAt)}</dd>
              <dt>Xác minh email</dt>
              <dd>
                {query.data.emailVerifiedAt
                  ? formatDate(query.data.emailVerifiedAt)
                  : 'Chưa xác minh'}
              </dd>
            </dl>

            {query.data.role !== 'ADMIN' && query.data.status === 'ACTIVE' && (
              <Link className="user-public-link" to={`/nguoi-dung/${query.data.accountId}`}>
                Xem hồ sơ công khai →
              </Link>
            )}

            <ProfileEditor key={query.data.accountId} account={query.data} targetId={id} />
            <hr />
            <AccountStatusForm
              key={`${query.data.accountId}-${query.data.status}`}
              id={id}
              username={query.data.username}
              currentStatus={query.data.status}
            />
          </>
        )
      )}
    </section>
  );
}

function AccountStatusForm({
  id,
  username,
  currentStatus,
}: {
  id: string;
  username: string;
  currentStatus: AccountStatus;
}) {
  const session = useSession();
  const mutation = useManageAccount();
  const defaultNext: Exclude<AccountStatus, 'UNVERIFIED'> =
    currentStatus === 'LOCKED' || currentStatus === 'INACTIVE' ? 'ACTIVE' : 'LOCKED';
  const [status, setStatus] = useState<Exclude<AccountStatus, 'UNVERIFIED'>>(defaultNext);
  const [reason, setReason] = useState('');

  return (
    <>
      <h3>Trạng thái hoạt động</h3>
      <p className="user-muted">
        Tài khoản chưa xác minh cần hoàn tất OTP trước khi kích hoạt. Không thể khóa hoặc ngừng tài
        khoản của chính bạn.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate({ id, status, reason });
        }}
      >
        <div className="user-form-grid">
          <label>
            Trạng thái mới
            <select
              value={status}
              onChange={(e) => {
                if (
                  e.target.value === 'ACTIVE' ||
                  e.target.value === 'LOCKED' ||
                  e.target.value === 'INACTIVE'
                )
                  setStatus(e.target.value);
              }}
            >
              <option value="ACTIVE">Đang hoạt động</option>
              <option value="LOCKED">Đã khóa</option>
              <option value="INACTIVE">Ngừng hoạt động</option>
            </select>
          </label>
          <label>
            Lý do
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              required
            />
          </label>
        </div>
        <button
          className="user-primary"
          disabled={mutation.isPending || (id === session?.accountId && status !== 'ACTIVE')}
        >
          Cập nhật trạng thái
        </button>
      </form>
      <button
        className="user-danger"
        disabled={mutation.isPending || id === session?.accountId || currentStatus === 'INACTIVE'}
        onClick={() => {
          if (window.confirm(`Ngừng hoạt động tài khoản ${username}?`))
            mutation.mutate({ id, remove: true });
        }}
      >
        Ngừng hoạt động tài khoản
      </button>
      {mutation.error && (
        <p className="user-alert" role="alert">
          {mutation.error.message}
        </p>
      )}
      {mutation.isSuccess && (
        <p className="user-success" role="status">
          Đã cập nhật tài khoản.
        </p>
      )}
    </>
  );
}

function CreateAccountForm() {
  const [form, setForm] = useState({ ...emptyRegistration });
  const [error, setError] = useState('');
  const mutation = useManageAccount();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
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
    >
      <fieldset disabled={mutation.isPending} className="user-form-grid">
        <label>
          Vai trò
          <select
            value={form.role}
            onChange={(e) =>
              setForm({ ...form, role: e.target.value === 'TRADER' ? 'TRADER' : 'FARMER' })
            }
          >
            <option value="FARMER">Nhà nông</option>
            <option value="TRADER">Thương lái</option>
          </select>
        </label>
        {(['name', 'phone', 'email', 'password', 'confirmPassword'] as const).map((key) => (
          <label key={key}>
            {
              {
                name: 'Họ tên / Doanh nghiệp',
                phone: 'Số điện thoại',
                email: 'Email',
                password: 'Mật khẩu',
                confirmPassword: 'Nhập lại mật khẩu',
              }[key]
            }
            <input
              required={key !== 'phone' && key !== 'email'}
              type={key.includes('assword') ? 'password' : key === 'email' ? 'email' : 'text'}
              value={form[key]}
              onChange={(e) => {
                mutation.reset();
                setForm({ ...form, [key]: e.target.value });
              }}
              maxLength={key === 'name' ? 150 : key === 'phone' ? 20 : key === 'email' ? 254 : 72}
            />
          </label>
        ))}
      </fieldset>
      <button className="user-primary" disabled={mutation.isPending}>
        Tạo và gửi mã xác minh
      </button>
      {(error || mutation.error) && (
        <p className="user-alert" role="alert">
          {error || mutation.error?.message}
        </p>
      )}
      {mutation.isSuccess && (
        <p className="user-success" role="status">
          {mutation.data &&
          'verificationEmailStatus' in mutation.data &&
          mutation.data.verificationEmailStatus === 'FAILED'
            ? 'Đã tạo tài khoản nhưng gửi mã xác minh thất bại. Người dùng có thể gửi lại OTP tại trang đăng nhập.'
            : 'Đã tạo tài khoản. Người dùng cần xác minh OTP (SMS / email) để hoạt động.'}
        </p>
      )}
    </form>
  );
}
