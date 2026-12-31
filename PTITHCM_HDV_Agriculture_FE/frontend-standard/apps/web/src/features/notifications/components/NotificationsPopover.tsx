import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Notification } from '@agri/contracts';
import { UiIcon } from '../../../shared/ui/UiIcon';
import { formatRelativeTime, humanizeSystemText } from '../../../shared/utils/formatters';
import { useMarkPageRead, useMarkRead, useNotifications } from '../hooks/useNotifications';

type FilterTab = 'all' | 'unread';

function notificationCategoryIcon(type: string, referenceType?: string | null): string {
  if (referenceType === 'CONVERSATION') return 'chat';
  if (referenceType === 'CONTRACT') return 'contracts';
  if (referenceType === 'DEPOSIT') return 'deposits';
  if (referenceType === 'OFFER') return 'offers';
  if (referenceType === 'ACCOUNT') return 'accounts';
  if (type.includes('DISPUTE')) return 'disputes';
  if (type.includes('MESSAGE') || type.includes('CHAT')) return 'chat';
  if (type.includes('CONTRACT')) return 'contracts';
  if (type.includes('DEPOSIT')) return 'deposits';
  if (type.includes('OFFER')) return 'offers';
  return 'notifications';
}

function getNotificationBadgeClass(type: string, referenceType?: string | null): string {
  if (type.includes('DISPUTE') || type === 'ACCOUNT_LOCKED') return 'is-alert';
  if (referenceType === 'OFFER' || type.includes('OFFER')) return 'is-offer';
  if (referenceType === 'DEPOSIT' || type.includes('DEPOSIT')) return 'is-deposit';
  if (referenceType === 'CONTRACT' || type.includes('CONTRACT')) return 'is-contract';
  return 'is-default';
}

function getNotificationTarget(item: Notification): string {
  if (item.referenceType === 'ACCOUNT') return '/tai-khoan';
  if (item.referenceType === 'CONVERSATION') return `/chat/${item.referenceId}`;
  if (item.referenceType === 'CONTRACT') return `/payments/contracts/${item.referenceId}`;
  if (item.referenceType === 'OFFER') return '/bao-gia';
  // For DEPOSIT or other items, open detail view so deposit->contract lookup works cleanly.
  return `/thong-bao/${item.notificationId}`;
}

type NotificationsPopoverContentProps = {
  onClose: () => void;
};

export function NotificationsPopoverContent({ onClose }: NotificationsPopoverContentProps) {
  const navigate = useNavigate();
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [moreOpen, setMoreOpen] = useState(false);

  const listQuery = useNotifications({
    page: 0,
    size: 15,
    isRead: filterTab === 'unread' ? false : undefined,
  });
  const markRead = useMarkRead();
  const markPageRead = useMarkPageRead();

  const items = listQuery.data?.items ?? [];
  const unreadItems = items.filter((item) => item.status === 'UNREAD');
  const readItems = items.filter((item) => item.status === 'READ');
  const unreadIds = unreadItems.map((item) => item.notificationId);

  const handleSelectNotification = (item: Notification) => {
    if (item.status === 'UNREAD') {
      markRead.mutate(item.notificationId);
    }
    setMoreOpen(false);
    onClose();
    navigate(getNotificationTarget(item));
  };

  const handleMarkAllRead = () => {
    if (unreadIds.length === 0 || markPageRead.isPending) return;
    setMoreOpen(false);
    markPageRead.mutate(unreadIds);
  };

  return (
    <>
      <div className="workspace-popover-head">
        <h2>Thông báo</h2>
        <div className="workspace-popover-head-actions">
          <div className="workspace-popover-more">
            <button
              type="button"
              className={
                moreOpen ? 'workspace-popover-icon-btn is-open' : 'workspace-popover-icon-btn'
              }
              aria-label="Tùy chọn thông báo"
              aria-expanded={moreOpen}
              title="Tùy chọn"
              onClick={() => setMoreOpen((prev) => !prev)}
            >
              <UiIcon name="moreHorizontal" size={18} />
            </button>
            {moreOpen && (
              <div className="workspace-popover-submenu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  disabled={unreadIds.length === 0 || markPageRead.isPending}
                  onClick={handleMarkAllRead}
                >
                  <UiIcon name="check" size={15} />
                  <span>
                    {markPageRead.isPending ? 'Đang cập nhật…' : 'Đánh dấu tất cả là đã đọc'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="workspace-popover-tabs" role="tablist" aria-label="Lọc thông báo">
        <button
          type="button"
          role="tab"
          aria-selected={filterTab === 'all'}
          className={filterTab === 'all' ? 'workspace-popover-tab active' : 'workspace-popover-tab'}
          onClick={() => setFilterTab('all')}
        >
          Tất cả
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filterTab === 'unread'}
          className={
            filterTab === 'unread' ? 'workspace-popover-tab active' : 'workspace-popover-tab'
          }
          onClick={() => setFilterTab('unread')}
        >
          Chưa đọc
        </button>
      </div>

      <div className="workspace-notif-subhead">
        <span>{unreadItems.length > 0 || filterTab === 'unread' ? 'Mới' : 'Trước đó'}</span>
        <Link
          to="/thong-bao"
          onClick={() => {
            setMoreOpen(false);
            onClose();
          }}
        >
          Xem tất cả
        </Link>
      </div>

      <div className="workspace-popover-list workspace-notif-list">
        {listQuery.isPending ? (
          <div className="workspace-popover-skeletons" role="status" aria-label="Đang tải…">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="workspace-popover-skeleton">
                <span className="workspace-skel-circle lg" />
                <span className="workspace-skel-lines">
                  <span className="workspace-skel-line long" />
                  <span className="workspace-skel-line short" />
                </span>
              </div>
            ))}
          </div>
        ) : listQuery.error ? (
          <div className="workspace-popover-empty" role="alert">
            <p>{listQuery.error.message}</p>
            <button
              type="button"
              className="workspace-popover-retry"
              onClick={() => void listQuery.refetch()}
            >
              Thử lại
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="workspace-popover-empty">
            <UiIcon name="notifications" size={24} />
            <p>
              {filterTab === 'unread' ? 'Không có thông báo chưa đọc' : 'Bạn chưa có thông báo nào'}
            </p>
          </div>
        ) : (
          <>
            {unreadItems.map((item) => (
              <NotificationRow
                key={item.notificationId}
                item={item}
                onSelect={() => handleSelectNotification(item)}
              />
            ))}
            {filterTab === 'all' && unreadItems.length > 0 && readItems.length > 0 && (
              <div className="workspace-notif-divider-label">Trước đó</div>
            )}
            {filterTab === 'all' &&
              readItems.map((item) => (
                <NotificationRow
                  key={item.notificationId}
                  item={item}
                  onSelect={() => handleSelectNotification(item)}
                />
              ))}
          </>
        )}
      </div>
    </>
  );
}

function NotificationRow({ item, onSelect }: { item: Notification; onSelect: () => void }) {
  const isUnread = item.status === 'UNREAD';
  const iconName = notificationCategoryIcon(item.type, item.referenceType);
  const badgeClass = getNotificationBadgeClass(item.type, item.referenceType);
  const title = humanizeSystemText(item.title);
  const content = humanizeSystemText(item.content);
  const timeLabel = formatRelativeTime(item.createdAt);

  return (
    <button
      type="button"
      className={isUnread ? 'workspace-notif-row unread' : 'workspace-notif-row'}
      onClick={onSelect}
    >
      <span className="workspace-notif-icon-wrap" aria-hidden="true">
        <span className="workspace-notif-avatar">
          <UiIcon name={iconName} size={20} />
        </span>
        <span className={`workspace-notif-type-badge ${badgeClass}`}>
          <UiIcon name={iconName} size={11} />
        </span>
      </span>
      <span className="workspace-notif-body">
        <span className="workspace-notif-text">
          <strong>{title}</strong>
          {content && content !== title ? ` — ${content}` : ''}
        </span>
        {timeLabel && <span className="workspace-notif-time">{timeLabel}</span>}
      </span>
      {isUnread && <span className="workspace-popover-unread-dot" aria-label="Chưa đọc" />}
    </button>
  );
}
