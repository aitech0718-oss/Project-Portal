import React, { useState, useEffect, useCallback } from 'react';
import { NavLink, useNavigate, useLocation, Outlet } from 'react-router-dom';
import {
  Menu,
  X,
  Bell,
  Search,
  LogOut,
  User,
  ChevronDown,
  AlertCircle,
  CheckCheck,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutGrid,
  RefreshCw,
  Download,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth, getRoleHomePath } from '@/contexts/AuthContext';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { getNotificationTargetRoute } from '@/lib/notificationRoute';
import { filterScopedNotifications } from '@/lib/notifications';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import type { NotificationItem, PortalRole } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { PortalAlertsBanner } from '@/components/PortalAlertsBanner';
import { MaintenanceScreen, type MaintenanceState } from '@/components/MaintenanceScreen';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  badge?: string;
  group?: string;
  matchPaths?: string[];
}

interface PortalLayoutProps {
  role: PortalRole;
  workspaceLabel: string;
  navItems: NavItem[];
}

export function PortalLayout({ role, workspaceLabel, navItems }: PortalLayoutProps) {
  const { profile, roles, activeRole, switchRole, signOut, sessionExpired, clearSessionExpired, user, teamId, faculty } = useAuth();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const navigate = useNavigate();
  const location = useLocation();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [maintenanceState, setMaintenanceState] = useState<MaintenanceState | null>(null);
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [installPrompt, setInstallPrompt] = useState<Event | null>(null);
  const [showFirstInstall, setShowFirstInstall] = useState<boolean>(() => {
    try {
      const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || (window.navigator as { standalone?: boolean }).standalone === true;
      return !isStandalone && localStorage.getItem('pap_install_prompt_seen') !== 'true';
    } catch {
      return false;
    }
  });

  // Desktop Sidebar Minimize state persisted in localStorage (scroll-locked via sticky h-screen + overscroll-contain)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('pap_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pap_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const loadNotifications = useCallback(async () => {
    if (!user || scopeLoading) return;
    let roleTeamIds: string[] | null = assignedTeamIds;
    if (role === 'supervisor' && faculty?.id) {
      const { data: supData } = await supabase.from('supervisor_allocations').select('team_id').eq('faculty_id', faculty.id);
      roleTeamIds = ((supData || []) as Array<{ team_id: string }>).map((r) => r.team_id);
    } else if (role === 'reviewer') {
      const { data: revData } = await supabase.from('reviewer_allocations').select('team_id').eq('reviewer_id', user.id);
      roleTeamIds = ((revData || []) as Array<{ team_id: string }>).map((r) => r.team_id);
    }
    const [{ data: notifs }, { data: reads }] = await Promise.all([
      supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(150),
      supabase.from('notification_reads').select('notification_id').eq('user_id', user.id),
    ]);
    const readSet = new Set(((reads || []) as Array<{ notification_id: string }>).map((r) => r.notification_id));
    const scoped = filterScopedNotifications((notifs || []) as NotificationItem[], {
      userId: user.id,
      role,
      teamId,
      assignedTeamIds: roleTeamIds,
      isCoordinatorScoped,
    }).slice(0, 15);
    setNotifications(
      scoped.map((n) => ({
        ...n,
        is_read: readSet.has(n.id),
      }))
    );
  }, [user, role, teamId, faculty?.id, assignedTeamIds, isCoordinatorScoped, scopeLoading]);

  const checkMaintenance = useCallback(async () => {
    if (!isSupabaseConfigured || !user?.id) return;
    const { data } = await supabase.rpc('get_effective_maintenance_state');
    if (data) setMaintenanceState(data as MaintenanceState);
  }, [user?.id]);

  useEffect(() => {
    checkMaintenance();
    const timer = window.setInterval(checkMaintenance, 10000);
    const onRealtime = (e: Event) => {
      const detail = (e as CustomEvent<{ table?: string }>).detail;
      if (detail?.table === 'maintenance_settings') {
        void checkMaintenance();
      }
    };
    window.addEventListener('portal:realtime-table', onRealtime);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('portal:realtime-table', onRealtime);
    };
  }, [checkMaintenance]);

  useRealtimeRefresh(['maintenance_settings'], checkMaintenance, 50);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useRealtimeRefresh(['notifications', 'notification_reads', 'coordinator_allocations'], loadNotifications);

  // Global multiplexed Supabase Realtime sync across all portal tables
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return;
    const channel = supabase.channel(`portal-global-sync-${user.id}`);
    channel
      .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => {
        const p = payload as {
          table?: string;
          eventType?: string;
          new?: Record<string, unknown>;
          old?: Record<string, unknown>;
        };
        window.dispatchEvent(
          new CustomEvent('portal:realtime-table', {
            detail: {
              table: p.table,
              eventType: p.eventType,
              newRow: p.new,
              oldRow: p.old,
            },
          })
        );
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user]);

  // PWA Service Worker update detection & first-login install prompt
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    let refreshing = false;
    const onControllerChange = () => {
      if (!refreshing) {
        refreshing = true;
        setSwUpdateAvailable(true);
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        reg.update().catch(() => {});
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
          setSwUpdateAvailable(true);
        }
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              setWaitingWorker(nw);
              setSwUpdateAvailable(true);
            }
          });
        });
      });
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
    };
  }, []);

  const handleApplySwUpdate = () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
  };

  const dismissInstallBanner = () => {
    setShowFirstInstall(false);
    try {
      localStorage.setItem('pap_install_prompt_seen', 'true');
    } catch {
      // ignore
    }
  };

  const handleInstallApp = async () => {
    const evt = installPrompt as { prompt?: () => Promise<void>; userChoice?: Promise<{ outcome: string }> } | null;
    if (evt?.prompt) {
      await evt.prompt();
      await evt.userChoice?.catch(() => {});
      setInstallPrompt(null);
      dismissInstallBanner();
    } else {
      dismissInstallBanner();
      navigate(`/${role}/profile`);
    }
  };

  useEffect(() => {
    setNotifMenuOpen(false);
    setProfileMenuOpen(false);
    setDrawerOpen(false);
  }, [location.pathname]);

  const handleOpenTopNotif = async (n: NotificationItem) => {
    if (user && !n.is_read) {
      await supabase
        .from('notification_reads')
        .upsert({ notification_id: n.id, user_id: user.id }, { onConflict: 'notification_id,user_id' });
      loadNotifications();
    }
    setNotifMenuOpen(false);
    navigate(getNotificationTargetRoute(n, activeRole || role));
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const markAllRead = async () => {
    if (!user) return;
    const unread = notifications.filter((n) => !n.is_read);
    if (!unread.length) return;
    await supabase.from('notification_reads').upsert(
      unread.map((n) => ({ notification_id: n.id, user_id: user.id })),
      { onConflict: 'notification_id,user_id' }
    );
    loadNotifications();
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const filteredNav = searchQuery.trim()
    ? navItems.filter((item) => item.label.toLowerCase().includes(searchQuery.toLowerCase()))
    : navItems;

  // Role-specific mobile bottom navigation
  const mobileNavByRole: Record<PortalRole, { items: Array<{ label: string; to: string; icon: LucideIcon; matchPaths?: string[] }>; showMore: boolean }> = {
    student: {
      items: [
        navItems.find((i) => i.to === '/student/dashboard') || navItems[0],
        { ...(navItems.find((i) => i.to === '/student/team-details') || navItems[1]), label: 'Team' },
        { ...(navItems.find((i) => i.to === '/student/reviews') || navItems[4]), label: 'Reviews' },
        { ...(navItems.find((i) => i.to === '/student/attendance') || navItems[2]), label: 'Attendance' },
      ].filter(Boolean),
      showMore: false,
    },
    supervisor: {
      items: [
        navItems.find((i) => i.to === '/supervisor/dashboard') || navItems[0],
        { ...(navItems.find((i) => i.to === '/supervisor/my-teams') || navItems[1]), label: 'Teams' },
        navItems.find((i) => i.to === '/supervisor/attendance') || navItems[2],
        { ...(navItems.find((i) => i.to === '/supervisor/marks') || navItems[5]), label: 'Marks' },
      ].filter(Boolean),
      showMore: false,
    },
    reviewer: {
      items: [
        navItems.find((i) => i.to === '/reviewer/dashboard') || navItems[0],
        { ...(navItems.find((i) => i.to === '/reviewer/allotted-teams') || navItems[1]), label: 'Teams' },
        navItems.find((i) => i.to === '/reviewer/attendance') || navItems[2],
        { ...(navItems.find((i) => i.to === '/reviewer/evaluation') || navItems[4]), label: 'Marks' },
      ].filter(Boolean),
      showMore: false,
    },
    admin: {
      items: navItems.slice(0, 3),
      showMore: true,
    },
    coordinator: {
      items: navItems.slice(0, 3),
      showMore: true,
    },
    super_coordinator: {
      items: navItems.slice(0, 3),
      showMore: true,
    },
  };
  const mobileConfig = mobileNavByRole[role];

  const sidebarContentEl = (onNavigate?: () => void, collapsed = false, showControls = false) => (
    <div className={`flex flex-col h-full justify-between ${collapsed ? 'p-2.5' : 'p-4'} bg-light-surface transition-all duration-150`}>
      <div className="flex flex-col gap-4 min-h-0">
        {/* Institutional Logo + Minimize Control */}
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between'} gap-2 px-1 py-1`}>
          {collapsed ? (
            <img
              src="/assets/favicon.png"
              alt="REC"
              title="Rajalakshmi Engineering College"
              className="w-9 h-9 object-contain mix-blend-multiply shrink-0"
            />
          ) : (
            <div className="min-w-0 flex flex-col">
              <img
                src="/assets/rec-logo.png"
                alt="Rajalakshmi Engineering College"
                className="h-9 w-auto object-contain object-left mix-blend-multiply"
              />
              <span className="font-body text-label-md text-light-primary block truncate mt-1">{workspaceLabel}</span>
            </div>
          )}

          {showControls && !collapsed && (
            <button
              type="button"
              onClick={toggleCollapse}
              title="Minimize sidebar"
              aria-label="Minimize sidebar"
              className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {showControls && collapsed && (
          <div className="flex items-center justify-center pb-1 border-b border-light-outline-variant/60">
            <button
              type="button"
              onClick={toggleCollapse}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        <nav aria-label={`${workspaceLabel} navigation`} style={{ overflowAnchor: 'none' }} className="flex flex-col gap-1 overflow-y-auto overscroll-contain pr-0.5">
          {navItems.map((item, idx) => {
            const Icon = item.icon;
            const prevGroup = idx > 0 ? navItems[idx - 1].group : undefined;
            const showGroup = !collapsed && item.group && item.group !== prevGroup;
            const isActive =
              location.pathname === item.to ||
              (item.matchPaths?.some(
                (p) => location.pathname === p || location.pathname.startsWith(`${p}/`)
              ) ?? false);
            return (
              <React.Fragment key={item.to}>
                {showGroup && (
                  <p className={`px-3 pt-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#6B6370] ${idx === 0 ? 'pt-0' : ''}`}>
                    {item.group}
                  </p>
                )}
                <NavLink
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  onClick={onNavigate}
                  className={`flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'} gap-3 py-2 rounded-lg font-body text-label-md transition-colors duration-state-change ease-state-change ${
                    isActive
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface'
                  }`}
                >
                  <span className={`flex items-center ${collapsed ? 'justify-center' : 'gap-3 min-w-0'}`}>
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.badge && (
                    <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-light-primary-container text-light-on-primary-container">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      <div className="pt-3 mt-3 border-t border-light-outline-variant flex flex-col gap-2">
        {!collapsed && roles.length > 1 && (
          <div className="px-1 flex flex-col gap-1.5">
            <label className="text-label-sm text-light-on-surface-variant block">Active Workspace</label>
            <button
              type="button"
              onClick={() => navigate('/select-role')}
              className="w-full text-left text-label-md rounded-lg border border-light-primary/30 bg-light-primary-container/40 px-3 py-2 text-light-primary hover:bg-light-primary-container transition-colors flex items-center justify-between"
            >
              <span className="capitalize">{(activeRole || role).replace('_', ' ')} Portal</span>
              <span className="text-[11px] underline">Switch</span>
            </button>
          </div>
        )}
        <button
          type="button"
          title={collapsed ? 'Sign Out' : undefined}
          onClick={handleLogout}
          className={`flex items-center ${collapsed ? 'justify-center px-2' : 'gap-3 px-3'} py-2.5 rounded text-light-error hover:bg-light-error-container/40 font-body text-label-md transition-colors w-full`}
        >
          <LogOut className="w-[18px] h-[18px] shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  const isMaintenanceExempt =
    role === 'admin' ||
    Boolean(maintenanceState?.is_exempt) ||
    Boolean(user?.id && Array.isArray(maintenanceState?.permitted_user_ids) && maintenanceState.permitted_user_ids.includes(user.id));

  if (maintenanceState?.effectively_active && !isMaintenanceExempt) {
    return <MaintenanceScreen state={maintenanceState} onRefresh={checkMaintenance} />;
  }

  return (
    <div className="min-h-screen flex bg-light-surface-container-low">
      {/* Desktop Persistent Sidebar (Fixed to viewport height - scroll-locked) */}
      <aside
        className={`hidden lg:flex ${
          sidebarCollapsed ? 'lg:w-20' : 'lg:w-64'
        } lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 border-r border-light-outline-variant bg-light-surface overflow-hidden transition-all duration-150`}
      >
        <div className="w-full h-full">
          {sidebarContentEl(undefined, sidebarCollapsed, true)}
        </div>
      </aside>

      {/* Mobile Slide-in Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-light-on-background/50 flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-72 max-w-[85vw] bg-light-surface h-full shadow-ambient flex flex-col relative">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute top-3 right-3 p-2 rounded hover:bg-light-surface-container text-light-on-surface-variant"
              aria-label="Close navigation drawer"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContentEl(() => setDrawerOpen(false), false, false)}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col min-w-0 ${sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'} transition-all duration-150`}>
        {/* Top Bar (Mobile-first sticky header from stitch mobile UI) */}
        <header className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden w-10 h-10 -ml-1.5 rounded-md flex items-center justify-center text-light-on-surface hover:bg-light-surface-container"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden flex items-center gap-2 min-w-0">
              <img
                src="/assets/favicon.png"
                alt="REC"
                className="w-7 h-7 object-contain mix-blend-multiply shrink-0"
              />
              <div className="min-w-0">
                <span className="font-headline text-label-lg text-light-on-surface block truncate">{workspaceLabel}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low text-body-md text-light-on-surface-variant hover:border-light-primary/50 w-64"
            >
              <Search className="w-4 h-4 text-light-outline" />
              <span>Quick jump to page...</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="sm:hidden p-2 rounded-full bg-light-surface-container text-light-on-surface hover:bg-light-surface-container-high"
              aria-label="Search pages"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifMenuOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                aria-label="Notifications"
                className="relative w-9 h-9 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface hover:bg-light-surface-container-high"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1.5 w-2 h-2 rounded-full bg-light-primary" />
                )}
              </button>

              {notifMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30 bg-black/20 sm:bg-transparent"
                    onClick={() => setNotifMenuOpen(false)}
                  />
                  <div className="fixed inset-x-3 top-16 sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 bg-white border border-[#E5E0EB] rounded-2xl shadow-ambient z-40 overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#E5E0EB] flex items-center justify-between">
                      <span className="text-label-lg text-[#3B0764] font-bold">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="inline-flex items-center gap-1 text-label-md text-light-primary hover:underline"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#E5E0EB]/60">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-body-md text-[#6B6370] text-center">No notifications yet.</p>
                      ) : (
                        notifications.slice(0, 6).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleOpenTopNotif(n)}
                            className={`w-full text-left px-4 py-3 transition-colors hover:bg-[#F3EFF6] ${
                              n.is_read ? 'bg-white' : 'bg-[#FAF6FD]'
                            }`}
                          >
                            <p className="text-label-md text-[#3B0764] font-semibold">{n.title}</p>
                            <p className="text-body-md text-[#6B6370] line-clamp-2 mt-0.5">{n.message}</p>
                          </button>
                        ))
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifMenuOpen(false);
                        navigate(`/${role}/notifications`);
                      }}
                      className="w-full py-2.5 text-center text-label-md font-bold text-[#681B91] bg-[#FAF8FC] border-t border-[#E5E0EB] hover:bg-[#F3EFF6]"
                    >
                      View all notifications
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setNotifMenuOpen(false);
                }}
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-full sm:rounded-md border border-light-outline-variant hover:bg-light-surface-container"
              >
                <div className="w-7 h-7 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center text-label-md">
                  {(profile?.full_name || 'U').charAt(0).toUpperCase()}
                </div>
                <span className="hidden sm:block text-label-md text-light-on-surface max-w-[140px] truncate">
                  {profile?.full_name || 'Portal User'}
                </span>
                <ChevronDown className="hidden sm:block w-4 h-4 text-light-on-surface-variant" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-light-surface border border-light-outline-variant rounded-md shadow-ambient z-40 py-1">
                  <div className="px-4 py-2.5 border-b border-light-outline-variant">
                    <p className="text-label-lg text-light-on-surface truncate">{profile?.full_name || 'User'}</p>
                    <p className="text-label-md text-light-on-surface-variant truncate">{profile?.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      navigate(`/${role}/profile`);
                    }}
                    className="w-full px-4 py-2 text-left text-body-md text-light-on-surface hover:bg-light-surface-container flex items-center gap-2.5"
                  >
                    <User className="w-4 h-4" />
                    My Profile
                  </button>
                  {roles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        navigate('/select-role');
                      }}
                      className="w-full px-4 py-2 text-left text-body-md text-light-primary hover:bg-light-surface-container flex items-center gap-2.5"
                    >
                      <LayoutGrid className="w-4 h-4" />
                      Switch Workspace
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full px-4 py-2 text-left text-body-md text-light-error hover:bg-light-error-container/30 flex items-center gap-2.5"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {swUpdateAvailable && (
          <div className="bg-[#681B91] text-white px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-2 text-label-md">
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>A new update for Project Portal is ready.</span>
            </div>
            <button
              type="button"
              onClick={handleApplySwUpdate}
              className="px-3.5 py-1 rounded-full bg-white text-[#681B91] text-label-sm font-bold hover:bg-[#F3E8FF] shrink-0"
            >
              Update &amp; Refresh
            </button>
          </div>
        )}

        {showFirstInstall && (
          <div className="bg-white border-b border-[#E5E0EB] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="/app-icon.png" alt="Project Portal" className="w-7 h-7 rounded-lg object-contain shrink-0" />
              <div className="min-w-0">
                <p className="text-label-md text-[#3B0764] font-bold truncate">Install Project Portal App</p>
                <p className="text-label-sm text-[#6B6370] truncate">Add to your home screen for quick one-tap access.</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={dismissInstallBanner}
                className="px-3 py-1 rounded-full border border-[#D9D2E3] text-[#6B6370] text-label-sm hover:bg-[#F3EFF6]"
              >
                Later
              </button>
              <button
                type="button"
                onClick={handleInstallApp}
                className="px-3.5 py-1 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                Install
              </button>
            </div>
          </div>
        )}

        {!isSupabaseConfigured && (
          <div className="bg-light-surface-container border-b border-light-outline-variant px-4 sm:px-6 py-2 flex items-center gap-2 text-light-on-surface-variant text-label-sm sm:text-label-md">
            <AlertCircle className="w-4 h-4 text-light-primary shrink-0" />
            <span>
              Local Interactive Mode &mdash; Add <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> in <code className="font-mono">.env</code> to connect live Supabase PostgreSQL.
            </span>
          </div>
        )}

        <main className="flex-1 p-4 pb-24 sm:p-6 lg:pb-6 max-w-[1440px] w-full mx-auto">
          <PortalAlertsBanner role={role} />
          <Outlet />
        </main>
      </div>

      {/* Sticky Bottom Mobile Navigation */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-light-surface border-t border-light-outline-variant px-2 py-1.5 grid grid-cols-4 gap-1"
      >
        {mobileConfig.items.map((item) => {
          const Icon = item.icon;
          const active =
            location.pathname === item.to ||
            Boolean(item.matchPaths?.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`)));
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={() =>
                `flex flex-col items-center justify-center py-1 rounded text-label-sm ${
                  active ? 'text-light-primary font-bold' : 'text-light-on-surface-variant'
                }`
              }
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[72px] mt-0.5">{item.label.split(' ')[0]}</span>
            </NavLink>
          );
        })}
        {mobileConfig.showMore && (
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex flex-col items-center justify-center py-1 rounded text-label-sm text-light-on-surface-variant"
          >
            <LayoutGrid className="w-5 h-5" />
            <span className="mt-0.5">More</span>
          </button>
        )}
      </nav>

      {/* Global Quick Search Modal */}
      <Modal open={searchOpen} onClose={() => setSearchOpen(false)} title="Quick Navigation" size="sm">
        <div className="flex flex-col gap-3">
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search portal pages..."
            className="w-full px-3.5 py-2.5 border border-light-outline-variant rounded text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary/30 focus:border-light-primary"
          />
          <div className="flex flex-col gap-1 max-h-72 overflow-y-auto">
            {filteredNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                    navigate(item.to);
                  }}
                  className="flex items-center gap-3 px-3 py-2.5 rounded text-left hover:bg-light-surface-container text-body-md text-light-on-surface"
                >
                  <Icon className="w-4 h-4 text-light-primary" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* Session Expired Dialog */}
      <Modal
        open={sessionExpired}
        onClose={() => {
          clearSessionExpired();
          navigate('/login');
        }}
        title="Session Expired"
        size="sm"
        footer={
          <button
            type="button"
            onClick={() => {
              clearSessionExpired();
              navigate('/login');
            }}
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-lg"
          >
            Return to Login
          </button>
        }
      >
        <p className="text-body-md text-light-on-surface-variant">
          Your institutional session has expired for security. Please sign in again to continue.
        </p>
      </Modal>
    </div>
  );
}
