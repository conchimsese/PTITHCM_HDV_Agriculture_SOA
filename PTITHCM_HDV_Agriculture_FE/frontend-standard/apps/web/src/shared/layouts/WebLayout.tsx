import { AnimatePresence, motion } from 'motion/react';
import { useConversations } from '../../features/chat/hooks/useConversations';
import { EASE_OUT, MotionTabPill } from '../motion/primitives';
import { UiIcon } from '../ui/UiIcon';
import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { modulesForRole, roleLabels } from '@agri/contracts';
import { useLogout, useSession } from '../hooks/useAuth';
import { useUnreadCount } from '../../features/notifications/hooks/useNotifications';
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

const primaryByRole = {
  FARMER: ['dashboard', 'plots', 'listings', 'chat', 'profile'],
  TRADER: ['dashboard', 'marketplace', 'offers', 'chat', 'profile'],
  ADMIN: ['dashboard', 'accounts', 'disputes', 'notifications', 'profile'],
};

const primaryLabels: Record<string, string> = {
  dashboard: 'Trang chủ',
  plots: 'Ruộng lúa',
  listings: 'Bán lúa',
  marketplace: 'Bảng tin',
  offers: 'Báo giá',
  chat: 'Tin nhắn',
  profile: 'Hồ sơ',
  accounts: 'Quản lý TK',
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

export function WebLayout() {
  const session = useSession();
  const logout = useLogout();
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

  const role = session?.role;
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
  }, [pathname, search]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  if (!session || !role) return <Outlet />;

  const isFullFrameChat = pathname.startsWith('/chat') && role !== 'ADMIN';
  const unreadCount = !session.isDemo ? (unread.data?.count ?? 0) : 0;
  const primary = primaryByRole[role].filter((id) => modules.some((item) => item.id === id));

  const renderPrimaryLinks = (pillLayoutId?: string) =>
    primary.map((id) => {
      const active = isModuleActive(id, role, pathname, search);
      return (
        <Link
          key={id}
          to={modulePathMap[id]}
          aria-current={active ? 'page' : undefined}
          className={active ? 'active' : undefined}
        >
          {active && pillLayoutId && (
            <MotionTabPill layoutId={pillLayoutId} className="motion-nav-pill" />
          )}
          <UiIcon name={id} />
          <span>{primaryLabels[id]}</span>
          {id === 'chat' && hasUnreadChat && (
            <span
              className="chat-unread-dot"
              aria-label={`${unreadChatTotal} tin nhắn chưa đọc`}
              title={`${unreadChatTotal} tin nhắn chưa đọc`}
            />
          )}
          {id === 'notifications' && unreadCount > 0 && (
            <span className="nav-unread-pill" aria-label={`${unreadCount} thông báo chưa đọc`}>
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </Link>
      );
    });

  return (
    <div className={isFullFrameChat ? 'workspace-shell workspace-shell--chat' : 'workspace-shell'}>
      <a className="skip-link" href="#main-content">
        Chuyển đến nội dung chính
      </a>
      <header className="workspace-top">
        <div className="workspace-top-inner">
          <Link className="workspace-brand" to="/">
            <span className="brand-leaf" aria-hidden="true">
              <UiIcon name="rice" size={22} />
            </span>
            <div>
              <strong>Ruộng Lúa Việt</strong>
            </div>
          </Link>
          <nav className="workspace-top-nav" aria-label="Điều hướng chính">
            {renderPrimaryLinks('web-top-nav-pill')}
          </nav>
          <div className="workspace-session">
            {!session.isDemo && (
              <Link
                className="workspace-bell"
                to="/thong-bao"
                aria-label={unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : 'Thông báo'}
                title="Thông báo"
              >
                <UiIcon name="notifications" />
                {unreadCount > 0 && (
                  <span className="nav-unread-pill">{unreadCount > 99 ? '99+' : unreadCount}</span>
                )}
              </Link>
            )}
            <details
              className="workspace-account"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget))
                  event.currentTarget.open = false;
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !event.currentTarget.open) return;
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }}
            >
              <summary aria-label="Tài khoản">
                <UiIcon name="profile" />
                <span>Tài khoản</span>
              </summary>
              <div className="workspace-account-panel">
                <span>
                  {roleLabels[role]}
                  {session.isDemo && ' · Bản dùng thử'}
                </span>
                <Link
                  to="/tai-khoan"
                  onClick={(event) => {
                    const menu = event.currentTarget.closest('details');
                    if (menu) menu.open = false;
                  }}
                >
                  Hồ sơ cá nhân
                </Link>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => {
                    setSigningOut(true);
                    void logout();
                  }}
                >
                  {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
                </button>
              </div>
            </details>
            <button
              type="button"
              className="workspace-menu-button"
              aria-expanded={menuOpen}
              aria-controls="workspace-menu"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? 'Đóng' : 'Menu'}
            </button>
          </div>
        </div>
      </header>
      <div
        className={isFullFrameChat ? 'workspace-frame workspace-frame--chat' : 'workspace-frame'}
      >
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
        <aside id="workspace-menu" className={menuOpen ? 'workspace-menu open' : 'workspace-menu'}>
          <nav aria-label="Khu vực làm việc">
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
                        onClick={() => setMenuOpen(false)}
                      >
                        {active && (
                          <MotionTabPill
                            layoutId="web-sidebar-active-pill"
                            className="motion-sidebar-pill"
                          />
                        )}
                        <UiIcon name={id} />
                        <span>{label}</span>
                        {id === 'chat' && hasUnreadChat && (
                          <span
                            className="chat-unread-dot"
                            aria-label={`${unreadChatTotal} tin nhắn chưa đọc`}
                            title={`${unreadChatTotal} tin nhắn chưa đọc`}
                          />
                        )}
                        {id === 'notifications' && unreadCount > 0 && (
                          <span className="nav-unread-pill">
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
        <main id="main-content" className="workspace-content" tabIndex={-1}>
          <div
            key={pathname}
            className={
              isFullFrameChat ? 'page-transition page-transition--chat' : 'page-transition'
            }
          >
            <Outlet />
          </div>
        </main>
      </div>
      <nav className="workspace-mobile-nav" aria-label="Điều hướng điện thoại">
        {renderPrimaryLinks()}
      </nav>
    </div>
  );
}
