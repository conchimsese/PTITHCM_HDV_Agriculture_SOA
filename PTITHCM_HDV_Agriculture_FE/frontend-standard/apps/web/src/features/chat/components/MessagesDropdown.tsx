import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ChatMessage } from '@agri/contracts';
import { chatApi } from '../../../shared/api/modules';
import { useAccount } from '../../../shared/hooks/useAccount';
import { UiIcon } from '../../../shared/ui/UiIcon';
import { formatRelativeTime } from '../../../shared/utils/formatters';
import { usersApi } from '../../users/hooks/useUsers';
import type { useConversations } from '../hooks/useConversations';

type FilterTab = 'all' | 'unread';

type DemoPreviewRoom = {
  conversationId: string;
  title: string;
  initials: string;
  preview: string;
  timeLabel: string;
  offerCode: string;
  unreadCount: number;
};

const demoRooms: readonly DemoPreviewRoom[] = [
  {
    conversationId: 'demo-st25',
    title: 'Lúa ST25',
    initials: 'ST',
    preview: 'Mình dự kiến thu hoạch vào thứ Sáu.',
    timeLabel: 'Mẫu',
    offerCode: 'BG-01',
    unreadCount: 0,
  },
  {
    conversationId: 'demo-om18',
    title: 'Lúa OM18',
    initials: 'OM',
    preview: 'Khoảng hai tuần nữa bạn nhé.',
    timeLabel: 'Mẫu',
    offerCode: 'BG-02',
    unreadCount: 0,
  },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatMessagePreview(message: ChatMessage | undefined, currentAccountId?: string): string {
  if (!message) return '';
  const prefix = message.senderId === currentAccountId ? 'Bạn: ' : '';
  if (message.messageType === 'IMAGE') return `${prefix}Đã gửi hình ảnh`;
  if (message.messageType === 'CONTRACT') return 'Cập nhật hợp đồng';
  const content = message.content?.trim();
  return content ? `${prefix}${content}` : '';
}

function pickLatestMessage(messages: readonly ChatMessage[] | undefined): ChatMessage | undefined {
  if (!messages || messages.length === 0) return undefined;
  return messages.reduce((latest, current) => {
    const latestTs = Date.parse(latest.createdAt);
    const currentTs = Date.parse(current.createdAt);
    if (currentTs > latestTs) return current;
    if (currentTs === latestTs && current.messageId.localeCompare(latest.messageId) > 0) {
      return current;
    }
    return latest;
  });
}

type MessagesPopoverContentProps = {
  activeConversationId?: string;
  unreadTotal: number;
  rooms: ReturnType<typeof useConversations>;
  onClose: () => void;
};

export function MessagesPopoverContent({
  activeConversationId,
  unreadTotal,
  rooms,
  onClose,
}: MessagesPopoverContentProps) {
  const session = useAccount();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [moreOpen, setMoreOpen] = useState(false);

  const roomItems = useMemo(
    () => rooms.data?.pages.flatMap((page) => page.data) ?? [],
    [rooms.data],
  );

  const peerIds = useMemo(
    () =>
      roomItems.map((room) => room.participantIds.find((id) => id !== session?.accountId) ?? ''),
    [roomItems, session?.accountId],
  );

  const uniquePeerIds = useMemo(() => [...new Set(peerIds.filter(Boolean))], [peerIds]);

  const profileQueries = useQueries({
    queries: uniquePeerIds.map((peerId) => ({
      queryKey: ['users', session?.accountId, 'public', peerId],
      enabled: Boolean(session?.tokens) && !session?.isDemo,
      staleTime: 5 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) => usersApi.publicProfile(peerId, signal),
    })),
  });

  const peerNameById = useMemo(() => {
    const map = new Map<string, string>();
    uniquePeerIds.forEach((peerId, index) => {
      const displayName = profileQueries[index]?.data?.displayName?.trim();
      if (displayName) map.set(peerId, displayName);
    });
    return map;
  }, [uniquePeerIds, profileQueries]);

  const needle = search.trim().toLowerCase();

  const filteredDemoRooms = useMemo(() => {
    return demoRooms.filter((room) => {
      if (filterTab === 'unread' && room.unreadCount <= 0) return false;
      if (!needle) return true;
      return (
        room.title.toLowerCase().includes(needle) ||
        room.offerCode.toLowerCase().includes(needle) ||
        room.preview.toLowerCase().includes(needle)
      );
    });
  }, [needle, filterTab]);

  const filteredRooms = useMemo(() => {
    return roomItems.filter((room, index) => {
      if (filterTab === 'unread' && (room.unreadCount ?? 0) <= 0) return false;
      if (!needle) return true;
      const peerId = peerIds[index];
      const peerName = peerId ? (peerNameById.get(peerId) ?? '') : '';
      const shortCode = room.offerId.slice(-4).toLowerCase();
      return (
        peerName.toLowerCase().includes(needle) ||
        shortCode.includes(needle) ||
        room.offerId.toLowerCase().includes(needle)
      );
    });
  }, [roomItems, peerIds, peerNameById, needle, filterTab]);

  const handleCloseAndReset = () => {
    setSearch('');
    setMoreOpen(false);
    onClose();
  };

  const handleSelectConversation = (conversationId: string) => {
    handleCloseAndReset();
    navigate(`/chat/${encodeURIComponent(conversationId)}`);
  };

  return (
    <>
      <div className="workspace-popover-head">
        <h2>
          Tin nhắn
          {unreadTotal > 0 && <span className="visually-hidden"> ({unreadTotal} chưa đọc)</span>}
        </h2>
        <div className="workspace-popover-head-actions">
          <button
            type="button"
            className="workspace-popover-icon-btn"
            aria-label="Mở trang Tin nhắn đầy đủ"
            title="Mở trang Tin nhắn đầy đủ"
            onClick={() => {
              handleCloseAndReset();
              navigate('/chat');
            }}
          >
            <UiIcon name="maximize" size={17} />
          </button>
          <div className="workspace-popover-more">
            <button
              type="button"
              className={
                moreOpen ? 'workspace-popover-icon-btn is-open' : 'workspace-popover-icon-btn'
              }
              aria-label="Tùy chọn tin nhắn"
              aria-expanded={moreOpen}
              title="Tùy chọn"
              onClick={() => setMoreOpen((prev) => !prev)}
            >
              <UiIcon name="moreHorizontal" size={18} />
            </button>
            {moreOpen && (
              <div className="workspace-popover-submenu" role="menu">
                {!session?.isDemo && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={rooms.isFetching}
                    onClick={() => {
                      setMoreOpen(false);
                      void rooms.refetch();
                    }}
                  >
                    <UiIcon name="refresh" size={15} />
                    <span>Làm mới danh sách</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleCloseAndReset();
                    navigate('/chat');
                  }}
                >
                  <UiIcon name="maximize" size={15} />
                  <span>Mở toàn màn hình</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="workspace-popover-search-wrap">
        <div className="workspace-popover-search">
          <UiIcon name="search" size={15} />
          <input
            type="search"
            placeholder="Tìm kiếm tin nhắn..."
            aria-label="Tìm kiếm tin nhắn"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      <div className="workspace-popover-tabs" role="tablist" aria-label="Lọc hội thoại">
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

      <div className="workspace-popover-list">
        {session?.isDemo ? (
          filteredDemoRooms.length > 0 ? (
            filteredDemoRooms.map((room) => (
              <button
                key={room.conversationId}
                type="button"
                className={
                  activeConversationId === room.conversationId
                    ? 'workspace-msg-row active'
                    : 'workspace-msg-row'
                }
                onClick={() => handleSelectConversation(room.conversationId)}
              >
                <span className="workspace-msg-avatar" aria-hidden="true">
                  {room.initials}
                </span>
                <span className="workspace-msg-body">
                  <span className="workspace-msg-top">
                    <strong>{room.title}</strong>
                  </span>
                  <span className="workspace-msg-meta-row">
                    <span className="workspace-msg-preview">{room.preview}</span>
                    <span className="workspace-msg-sep" aria-hidden="true">
                      ·
                    </span>
                    <span className="workspace-msg-time">{room.timeLabel}</span>
                  </span>
                </span>
              </button>
            ))
          ) : (
            <div className="workspace-popover-empty">
              <UiIcon name="chat" size={24} />
              <p>
                {filterTab === 'unread'
                  ? 'Không có tin nhắn chưa đọc'
                  : 'Không tìm thấy cuộc trò chuyện phù hợp'}
              </p>
            </div>
          )
        ) : rooms.isPending ? (
          <div className="workspace-popover-skeletons" role="status" aria-label="Đang tải…">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="workspace-popover-skeleton">
                <span className="workspace-skel-circle" />
                <span className="workspace-skel-lines">
                  <span className="workspace-skel-line short" />
                  <span className="workspace-skel-line long" />
                </span>
              </div>
            ))}
          </div>
        ) : rooms.error ? (
          <div className="workspace-popover-empty" role="alert">
            <p>{rooms.error.message}</p>
            <button
              type="button"
              className="workspace-popover-retry"
              onClick={() => void rooms.refetch()}
            >
              Thử lại
            </button>
          </div>
        ) : roomItems.length === 0 ? (
          <div className="workspace-popover-empty">
            <UiIcon name="chat" size={24} />
            <p>Chưa có cuộc trò chuyện nào</p>
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="workspace-popover-empty">
            <UiIcon name="chat" size={24} />
            <p>
              {filterTab === 'unread' && !needle
                ? 'Không có tin nhắn chưa đọc'
                : 'Không tìm thấy cuộc trò chuyện phù hợp'}
            </p>
          </div>
        ) : (
          filteredRooms.map((room) => {
            const peerId = room.participantIds.find((id) => id !== session?.accountId);
            const peerName = peerId ? peerNameById.get(peerId) : undefined;
            const displayName = peerName || `Giao dịch #${room.offerId.slice(-4).toUpperCase()}`;
            const initials = peerName
              ? getInitials(peerName)
              : room.offerId.slice(-2).toUpperCase();
            return (
              <ConnectedConversationRow
                key={room.conversationId}
                conversationId={room.conversationId}
                accountId={session?.accountId}
                hasToken={Boolean(session?.tokens)}
                isSelected={activeConversationId === room.conversationId}
                displayName={displayName}
                initials={initials}
                unreadCount={room.unreadCount ?? 0}
                fallbackPreview={room.contractId ? 'Đã có hợp đồng' : 'Chưa có tin nhắn'}
                onSelect={() => handleSelectConversation(room.conversationId)}
              />
            );
          })
        )}
      </div>

      <div className="workspace-popover-foot">
        <Link to="/chat" className="workspace-popover-see-all" onClick={handleCloseAndReset}>
          Xem tất cả trong Tin nhắn
        </Link>
      </div>
    </>
  );
}

type ConnectedConversationRowProps = {
  conversationId: string;
  accountId?: string;
  hasToken: boolean;
  isSelected: boolean;
  displayName: string;
  initials: string;
  unreadCount: number;
  fallbackPreview: string;
  onSelect: () => void;
};

function ConnectedConversationRow({
  conversationId,
  accountId,
  hasToken,
  isSelected,
  displayName,
  initials,
  unreadCount,
  fallbackPreview,
  onSelect,
}: ConnectedConversationRowProps) {
  // Separate query key ('preview') from useChatRoom's infinite query ('history') to avoid cache mismatch.
  const previewQuery = useQuery({
    queryKey: ['chat', accountId, conversationId, 'preview'],
    enabled: hasToken,
    staleTime: 30_000,
    queryFn: ({ signal }) => chatApi.history(conversationId, undefined, signal),
  });

  const latestMessage = pickLatestMessage(previewQuery.data?.data);
  const previewText = formatMessagePreview(latestMessage, accountId) || fallbackPreview;
  const timeLabel = formatRelativeTime(latestMessage?.createdAt);
  const hasUnread = unreadCount > 0;

  return (
    <button
      type="button"
      className={['workspace-msg-row', hasUnread ? 'unread' : '', isSelected ? 'active' : '']
        .filter(Boolean)
        .join(' ')}
      onClick={onSelect}
    >
      <span className="workspace-msg-avatar" aria-hidden="true">
        {initials}
      </span>
      <span className="workspace-msg-body">
        <span className="workspace-msg-top">
          <strong>{displayName}</strong>
        </span>
        <span className="workspace-msg-meta-row">
          <span className="workspace-msg-preview">{previewText}</span>
          {timeLabel && (
            <>
              <span className="workspace-msg-sep" aria-hidden="true">
                ·
              </span>
              <span className="workspace-msg-time">{timeLabel}</span>
            </>
          )}
        </span>
      </span>
      {hasUnread && (
        <span className="workspace-popover-unread-dot" aria-label={`${unreadCount} tin chưa đọc`} />
      )}
    </button>
  );
}
