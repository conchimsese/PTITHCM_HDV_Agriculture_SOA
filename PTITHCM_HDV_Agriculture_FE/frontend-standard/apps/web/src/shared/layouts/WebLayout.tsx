import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { modulesForRole, roleLabels } from '@agri/contracts';
import { MessagesPopoverContent } from '../../features/chat/components/MessagesDropdown';
import { useConversations } from '../../features/chat/hooks/useConversations';
import { NotificationsPopoverContent } from '../../features/notifications/components/NotificationsPopover';
import { useUnreadCount } from '../../features/notifications/hooks/useNotifications';
import { useAvatarUrl, useMyProfile } from '../../features/users/hooks/useUsers';
import { useLogout, useSession } from '../hooks/useAuth';
import { EASE_OUT, MotionTabPill } from '../motion/primitives';
import { UiIcon } from '../ui/UiIcon';
import './web-layout.css';

const modulePathMap: Record<string, string> = {
  dashboard: '/',
  marketplace: '/thi-truong',
  listings: '/bai-dang',
  offers: '/bao-gia',
  plots: '/ruong-vu',
  journal: '/nhat-ky',
  costs: '/chi-phi',
  chat: '/chat',
  contracts: '/payments',
  disputes: '/payments?view=disputes',
  notifications: '/thong-bao',
  profile: '/tai-khoan',
  accounts: '/quan-ly-tai-khoan',
};

function isModuleActive(id: string, role: string, pathname: string, search: string): boolean {
  if (id === 'dashboard') return pathname === '/';
  if (id === 'marketplace') {
    if (pathname.startsWith('/thi-truong')) return true;
    return (
      role === 'TRADER' &&
      pathname.startsWith('/bai-dang/') &&
      !pathname.startsWith('/bai-dang/tao-moi') &&
      !pathname.endsWith('/bao-gia')
    );
  }
  if (id === 'listings') return pathname.startsWith('/bai-dang') && !pathname.endsWith('/bao-gia');
  if (id === 'offers') return pathname.startsWith('/bao-gia') || pathname.endsWith('/bao-gia');
  if (id === 'plots') return pathname.startsWith('/ruong-vu');
  if (id === 'journal') return pathname.startsWith('/nhat-ky');
  if (id === 'costs') return pathname.startsWith('/chi-phi');
  if (id === 'chat') return pathname.startsWith('/chat');
  if (id === 'notifications') return pathname.startsWith('/thong-bao');
  if (id === 'profile')
    return pathname.startsWith('/tai-khoan') || pathname.startsWith('/nguoi-dung');
  if (id === 'accounts') return pathname.startsWith('/quan-ly-tai-khoan');
  if (id === 'contracts' || id === 'disputes') {
    if (!pathname.startsWith('/payments')) return false;
    if (pathname.startsWith('/payments/disputes/')) return id === 'disputes';
    if (pathname.startsWith('/payments/contracts/') || pathname === '/payments/new') {
      return id === 'contracts';
    }
    const view = new URLSearchParams(search).get('view');
    if (view === 'disputes') return id === 'disputes';
    return role === 'ADMIN' ? id === 'disputes' : id === 'contracts';
  }
  return false;
}

const SIDEBAR_COLLAPSED_KEY = 'rlv.sidebar.collapsed';

const navbarCoreByRole: Record<
  'FARMER' | 'TRADER' | 'ADMIN',
  readonly { id: string; label: string }[]
> = {
  FARMER: [
    { id: 'dashboard', label: 'Tổng quan' },
    { id: 'plots', label: 'Ruộng & mùa vụ' },
    { id: 'journal', label: 'Nhật ký' },
    { id: 'listings', label: 'Bán lúa' },
  ],
  TRADER: [
    { id: 'dashboard', label: 'Tổng quan' },
    { id: 'marketplace', label: 'Thị trường' },
    { id: 'offers', label: 'Báo giá' },
    { id: 'contracts', label: 'Hợp đồng' },
  ],
  ADMIN: [
    { id: 'dashboard', label: 'Tổng quan' },
    { id: 'accounts', label: 'Tài khoản' },
    { id: 'disputes', label: 'Tranh chấp' },
    { id: 'marketplace', label: 'Thị trường' },
  ],
};

const mobilePrimaryByRole = {
  FARMER: ['dashboard', 'plots', 'listings', 'chat', 'profile'],
  TRADER: ['dashboard', 'marketplace', 'offers', 'chat', 'profile'],
  ADMIN: ['dashboard', 'accounts', 'disputes', 'notifications', 'profile'],
};

const mobilePrimaryLabels: Record<string, string> = {
  dashboard: 'Tổng quan',
  plots: 'Ruộng lúa',
  listings: 'Bài đăng',
  marketplace: 'Thị trường',
  offers: 'Báo giá',
  chat: 'Tin nhắn',
  profile: 'Hồ sơ',
  accounts: 'Tài khoản',
  disputes: 'Tranh chấp',
  notifications: 'Thông báo',
};

const defaultSidebarGroups = [
  {
    key: 'farming',
    label: 'Canh tác',
    ids: ['dashboard', 'plots', 'journal', 'costs'],
  },
  {
    key: 'trade',
    label: 'Giao dịch',
    ids: ['marketplace', 'listings', 'offers', 'chat', 'contracts', 'disputes'],
  },
  {
    key: 'account',
    label: 'Hệ thống',
    ids: ['accounts', 'notifications'],
  },
] as const;

const adminSidebarGroups = [
  {
    key: 'admin-core',
    label: 'Quản trị',
    ids: ['dashboard', 'accounts', 'disputes'],
  },
  {
    key: 'admin-monitor',
    label: 'Giám sát & Hệ thống',
    ids: ['marketplace', 'notifications'],
  },
] as const;

function getDisplayInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function WebLayout() {
  const session = useSession();
  const logout = useLogout();
  const profileQuery = useMyProfile();
  const navAvatar = useAvatarUrl(profileQuery.data?.profile?.avatarUrl);
  const [signingOut, setSigningOut] = useState(false);
  const rooms = useConversations();
  const unreadChatTotal = (rooms.data?.pages.flatMap((page) => page.data) ?? []).reduce(
    (sum, room) => sum + (room.unreadCount ?? 0),
    0,
  );
  const hasUnreadChat = unreadChatTotal > 0;
  const unread = useUnreadCount();
  const { pathname, search } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'messages' | 'notifications' | 'account' | null>(null);
  const navbarRightRef = useRef<HTMLDivElement>(null);

  // Separate persisted user preference from route-driven auto-collapse (Chat page).
  const [userPreferredCollapsed, setUserPreferredCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [chatTempExpanded, setChatTempExpanded] = useState(false);

  const role = session?.role;
  const isFullFrameChat = Boolean(role && role !== 'ADMIN' && pathname.startsWith('/chat'));

  useEffect(() => {
    setChatTempExpanded(false);
  }, [isFullFrameChat]);

  const sidebarCollapsed = isFullFrameChat ? !chatTempExpanded : userPreferredCollapsed;

  const handleToggleSidebar = () => {
    if (isFullFrameChat) {
      // Allow temporary expansion on /chat without overwriting localStorage preference.
      setChatTempExpanded((prev) => !prev);
      return;
    }
    setUserPreferredCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        /* Ignore storage errors */
      }
      return next;
    });
  };

  const modules = session
    ? modulesForRole(session.role).filter(({ id }) => {
        if (!modulePathMap[id]) return false;
        if (!session.isDemo || id === 'dashboard' || (id === 'chat' && session.role !== 'ADMIN')) {
          return true;
        }
        if (session.role === 'FARMER')
          return ['plots', 'journal', 'costs', 'listings'].includes(id);
        return session.role === 'TRADER' && ['marketplace', 'offers'].includes(id);
      })
    : [];

  const activeModule = role
    ? modules.find(({ id }) => isModuleActive(id, role, pathname, search))
    : undefined;
  const pageTitle = activeModule
    ? `Ruộng Lúa Việt · ${activeModule.label}`
    : 'Ruộng Lúa Việt — Gắn mùa vụ · Nối giao thương';

  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  useEffect(() => {
    setMenuOpen(false);
    setOpenMenu(null);
  }, [pathname, search]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (navbarRightRef.current && !navbarRightRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  if (!session || !role) return <Outlet />;

  const unreadCount = !session.isDemo ? (unread.data?.count ?? 0) : 0;
  const isProfileActive = isModuleActive('profile', role, pathname, search);
  const isChatActive = isModuleActive('chat', role, pathname, search);
  const isNotificationsActive = isModuleActive('notifications', role, pathname, search);
  const activeConversationId = pathname.startsWith('/chat/')
    ? decodeURIComponent(pathname.slice('/chat/'.length).split('/')[0])
    : undefined;
  const hasChatModule = modules.some((item) => item.id === 'chat');
  const hasNotificationsModule =
    !session.isDemo && modules.some((item) => item.id === 'notifications');
  const navbarTabs = navbarCoreByRole[role].filter((item) => modules.some((m) => m.id === item.id));
  const mobilePrimary = mobilePrimaryByRole[role].filter((id) =>
    modules.some((item) => item.id === id),
  );

  const accountData = profileQuery.data;
  const profileName =
    accountData?.profile && 'fullName' in accountData.profile
      ? accountData.profile.fullName
      : accountData?.profile && 'businessName' in accountData.profile
        ? accountData.profile.businessName
        : undefined;
  const displayName = profileName || accountData?.username || roleLabels[role];
  const initials = getDisplayInitials(displayName);

  const shellClasses = [
    'workspace-shell',
    isFullFrameChat ? 'workspace-shell--chat' : '',
    sidebarCollapsed ? 'workspace-shell--collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleLogout = () => {
    setSigningOut(true);
    void logout();
  };

  return (
    <div className={shellClasses}>
      <a className="skip-link" href="#main-content">
        Chuyển đến nội dung chính
      </a>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            className="workspace-menu-backdrop"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            onClick={() => setMenuOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Left Column: Fixed Full-Height Sidebar (independent internal scroll) */}
      <aside id="workspace-menu" className={menuOpen ? 'workspace-menu open' : 'workspace-menu'}>
        <div className="workspace-sidebar-head">
          {/* Expanded state: Logo + Brand on left, collapse icon on right */}
          <div className="workspace-sidebar-expanded-head">
            <Link className="workspace-brand" to="/" onClick={() => setMenuOpen(false)}>
              <span className="brand-leaf" aria-hidden="true">
                <UiIcon name="rice" size={18} />
              </span>
              <strong>Ruộng Lúa Việt</strong>
            </Link>
            <button
              type="button"
              className="workspace-sidebar-toggle"
              aria-label="Thu gọn menu"
              title="Thu gọn menu"
              onClick={handleToggleSidebar}
            >
              <UiIcon name="panelLeftClose" size={18} />
            </button>
            <button
              type="button"
              className="workspace-drawer-close"
              aria-label="Đóng menu"
              onClick={() => setMenuOpen(false)}
            >
              <UiIcon name="close" size={18} />
            </button>
          </div>

          {/* Collapsed state: Leaf idle -> swaps to expand icon on hover */}
          <button
            type="button"
            className="workspace-collapse-logo-btn"
            aria-label="Mở rộng menu"
            title="Mở rộng menu"
            data-tooltip="Mở rộng menu"
            onClick={handleToggleSidebar}
          >
            <span className="collapse-logo-leaf" aria-hidden="true">
              <UiIcon name="rice" size={18} />
            </span>
            <span className="collapse-logo-expand" aria-hidden="true">
              <UiIcon name="panelLeftOpen" size={18} />
            </span>
          </button>
        </div>

        <nav className="workspace-sidebar-nav" aria-label="Khu vực làm việc">
          {(role === 'ADMIN' ? adminSidebarGroups : defaultSidebarGroups).map((group) => {
            const groupModules = modules.filter((m) =>
              (group.ids as readonly string[]).includes(m.id),
            );
            if (groupModules.length === 0) return null;
            return (
              <div key={group.key} className="workspace-menu-group">
                <p className="workspace-menu-group-label">{group.label}</p>
                {groupModules.map(({ id, label }) => {
                  const active = isModuleActive(id, role, pathname, search);
                  return (
                    <Link
                      key={id}
                      to={modulePathMap[id]}
                      aria-current={active ? 'page' : undefined}
                      className={active ? 'active' : undefined}
                      title={sidebarCollapsed ? label : undefined}
                      data-tooltip={sidebarCollapsed ? label : undefined}
                      onClick={() => setMenuOpen(false)}
                    >
                      {active && (
                        <MotionTabPill
                          layoutId="web-sidebar-active-pill"
                          className="motion-sidebar-pill"
                        />
                      )}
                      <UiIcon name={id} />
                      <span className="workspace-menu-label">{label}</span>
                      {id === 'chat' && hasUnreadChat && (
                        <span
                          className="chat-unread-dot"
                          aria-label={`${unreadChatTotal} tin nhắn chưa đọc`}
                          title={`${unreadChatTotal} tin nhắn chưa đọc`}
                        />
                      )}
                      {id === 'notifications' && unreadCount > 0 && (
                        <span
                          className="nav-unread-pill"
                          aria-label={`${unreadCount} thông báo chưa đọc`}
                        >
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Right Column: Fixed Navbar + Sole Scrollable <main> */}
      <div className="workspace-main-col">
        <header className="workspace-navbar">
          {/* Mobile-only left cluster (Desktop brand + toggle live in Sidebar Header) */}
          <div className="workspace-navbar-mobile-left">
            <button
              type="button"
              className="workspace-menu-button"
              aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
              aria-expanded={menuOpen}
              aria-controls="workspace-menu"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <UiIcon name={menuOpen ? 'close' : 'menu'} size={20} />
            </button>
            <Link className="workspace-brand" to="/" onClick={() => setMenuOpen(false)}>
              <span className="brand-leaf" aria-hidden="true">
                <UiIcon name="rice" size={18} />
              </span>
              <strong>Ruộng Lúa Việt</strong>
            </Link>
          </div>

          <div className="workspace-navbar-spacer" aria-hidden="true" />

          <nav className="workspace-navbar-center" aria-label="Điều hướng chính">
            {navbarTabs.map(({ id, label }) => {
              const active = isModuleActive(id, role, pathname, search);
              return (
                <Link
                  key={id}
                  to={modulePathMap[id]}
                  aria-current={active ? 'page' : undefined}
                  className={active ? 'workspace-nav-tab active' : 'workspace-nav-tab'}
                >
                  <UiIcon name={id} size={18} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Shared anchor for all 3 right-cluster controls & popovers */}
          <div className="workspace-navbar-right" ref={navbarRightRef}>
            {hasChatModule && (
              <button
                type="button"
                className={[
                  'workspace-nav-circle',
                  openMenu === 'messages' || isChatActive ? 'active' : '',
                  openMenu === 'messages' ? 'is-open' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-haspopup="dialog"
                aria-expanded={openMenu === 'messages'}
                aria-label={
                  unreadChatTotal > 0 ? `Tin nhắn (${unreadChatTotal} chưa đọc)` : 'Tin nhắn'
                }
                title="Tin nhắn"
                onClick={() => setOpenMenu((prev) => (prev === 'messages' ? null : 'messages'))}
              >
                <UiIcon name="chat" size={19} />
                {unreadChatTotal > 0 && (
                  <span className="nav-unread-pill">
                    {unreadChatTotal > 9 ? '9+' : unreadChatTotal}
                  </span>
                )}
              </button>
            )}

            {hasNotificationsModule && (
              <button
                type="button"
                className={[
                  'workspace-nav-circle',
                  openMenu === 'notifications' || isNotificationsActive ? 'active' : '',
                  openMenu === 'notifications' ? 'is-open' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-haspopup="dialog"
                aria-expanded={openMenu === 'notifications'}
                aria-label={unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : 'Thông báo'}
                title="Thông báo"
                onClick={() =>
                  setOpenMenu((prev) => (prev === 'notifications' ? null : 'notifications'))
                }
              >
                <UiIcon name="notifications" size={19} />
                {unreadCount > 0 && (
                  <span className="nav-unread-pill">{unreadCount > 9 ? '9+' : unreadCount}</span>
                )}
              </button>
            )}

            <button
              type="button"
              className={[
                'workspace-nav-avatar-btn',
                isProfileActive ? 'active' : '',
                openMenu === 'account' ? 'is-open' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'account'}
              aria-label="Tài khoản"
              title="Tài khoản"
              onClick={() => setOpenMenu((prev) => (prev === 'account' ? null : 'account'))}
            >
              {navAvatar.url ? (
                <img
                  src={navAvatar.url}
                  alt={`Ảnh đại diện ${displayName}`}
                  className="workspace-nav-avatar-img"
                />
              ) : (
                initials
              )}
            </button>

            {/* Single persistent Popover shell: switching Messages <-> Notifications keeps exact coordinates */}
            {(openMenu === 'messages' || openMenu === 'notifications') && (
              <div
                className="workspace-popover"
                role="dialog"
                aria-label={openMenu === 'messages' ? 'Danh sách hội thoại' : 'Danh sách thông báo'}
              >
                {openMenu === 'messages' ? (
                  <MessagesPopoverContent
                    key="messages"
                    activeConversationId={activeConversationId}
                    unreadTotal={unreadChatTotal}
                    rooms={rooms}
                    onClose={() => setOpenMenu(null)}
                  />
                ) : (
                  <NotificationsPopoverContent
                    key="notifications"
                    onClose={() => setOpenMenu(null)}
                  />
                )}
              </div>
            )}

            {openMenu === 'account' && (
              <div className="workspace-account-dropdown" role="menu">
                <div className="workspace-account-dropdown-head">
                  <strong>{displayName}</strong>
                  <span>
                    {roleLabels[role]}
                    {session.isDemo ? ' · Demo' : ''}
                  </span>
                </div>
                <Link
                  to="/tai-khoan"
                  role="menuitem"
                  className="workspace-account-dropdown-item"
                  onClick={() => setOpenMenu(null)}
                >
                  <UiIcon name="profile" size={16} />
                  <span>Xem hồ sơ</span>
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  className="workspace-account-dropdown-logout"
                  disabled={signingOut}
                  onClick={() => {
                    setOpenMenu(null);
                    handleLogout();
                  }}
                >
                  <UiIcon name="logout" size={16} />
                  <span>{signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main id="main-content" className="workspace-content" tabIndex={-1}>
          <div
            key={isFullFrameChat ? '/chat' : pathname}
            className={
              isFullFrameChat ? 'page-transition page-transition--chat' : 'page-transition'
            }
          >
            <Outlet />
          </div>
        </main>
      </div>

      <nav className="workspace-mobile-nav" aria-label="Điều hướng điện thoại">
        {mobilePrimary.map((id) => {
          const active = isModuleActive(id, role, pathname, search);
          return (
            <Link
              key={id}
              to={modulePathMap[id]}
              aria-current={active ? 'page' : undefined}
              className={active ? 'active' : undefined}
            >
              <UiIcon name={id} />
              <span>{mobilePrimaryLabels[id]}</span>
              {id === 'chat' && hasUnreadChat && (
                <span
                  className="chat-unread-dot"
                  aria-label={`${unreadChatTotal} tin nhắn chưa đọc`}
                />
              )}
              {id === 'notifications' && unreadCount > 0 && (
                <span className="nav-unread-pill" aria-label={`${unreadCount} thông báo chưa đọc`}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
