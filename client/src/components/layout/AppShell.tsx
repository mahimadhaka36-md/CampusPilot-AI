import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Bot,
  CalendarClock,
  CalendarDays,
  CheckCheck,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { api, DeadlineReminder } from '../../lib/api';
import { cn } from '../../lib/utils';
import { Badge } from '../ui/primitives';
import { Button } from '../ui/button';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/planner', label: 'Weekly Planner', icon: CalendarClock },
  { to: '/smart-inbox', label: 'Smart Inbox', icon: Inbox },
  { to: '/timetable', label: 'Timetable', icon: CalendarDays },
  { to: '/assignments', label: 'Assignments', icon: CheckSquare },
  { to: '/exams', label: 'Examinations', icon: GraduationCap },
  { to: '/clubs', label: 'Club Activities', icon: Users },
  { to: '/attendance', label: 'Attendance', icon: Clock },
  { to: '/focus', label: 'Focus Mode', icon: Timer },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/assistant', label: 'AI Assistant', icon: Bot },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell() {
  const { user, isDemo, status, logout, enterDemoMode } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [reminders, setReminders] = useState<DeadlineReminder[]>([]);
  const [unread, setUnread] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.notifications
      .list()
      .then((r) => setUnread(r.unreadCount))
      .catch(() => {});
    api.reminders
      .list()
      .then((r) => setReminders(r.reminders))
      .catch(() => {});
  }, []);

  const toggleNotif = async () => {
    setNotifOpen((o) => !o);
    if (!notifOpen) {
      setNotifLoading(true);
      try {
        const [r, n] = await Promise.all([api.reminders.list(), api.notifications.list()]);
        setReminders(r.reminders);
        setUnread(n.unreadCount);
      } catch {
        // ignore transient failures
      } finally {
        setNotifLoading(false);
      }
    }
  };

  const markAllRead = async () => {
    await api.notifications.markAllRead();
    setUnread(0);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col border-r border-border bg-card/60 backdrop-blur-md transition-all duration-200 sticky top-0 h-screen z-30',
          collapsed ? 'w-[76px]' : 'w-64'
        )}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-border">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shrink-0 shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="leading-tight">
                <span className="font-display font-bold text-base tracking-tight block">
                  CampusPilot
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                  AI Companion
                </span>
              </div>
            )}
          </div>
          <button
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                    isActive
                      ? 'bg-gradient-to-r from-indigo-600/15 to-violet-600/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-border space-y-2">
          {!collapsed && user && (
            <div className="rounded-xl bg-secondary/70 p-2.5">
              <p className="text-xs font-semibold truncate">{user.full_name}</p>
              <p className="text-[11px] text-muted-foreground truncate">
                {user.degree || 'University Student'}
              </p>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            {!collapsed && (
              <Button variant="ghost" className="w-full justify-start text-xs" onClick={handleLogout}>
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-card border-r border-border flex flex-col h-full z-10">
            <div className="h-16 flex items-center justify-between px-4 border-b border-border">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white">
                  <Sparkles className="h-4 w-4" />
                </div>
                <span className="font-display font-bold">CampusPilot AI</span>
              </div>
              <button onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium',
                        isActive
                          ? 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-300'
                          : 'text-muted-foreground hover:bg-secondary'
                      )
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-3 border-t border-border flex gap-2">
              <Button variant="outline" size="icon" onClick={toggleTheme}>
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <Button variant="ghost" className="flex-1 justify-start" onClick={handleLogout}>
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="h-16 border-b border-border bg-card/50 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-secondary"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            {isDemo ? (
              <div className="flex items-center gap-2 flex-wrap">
                <Badge className="bg-violet-600 text-white border-none">
                  Buildathon Demo Mode
                </Badge>
                <span className="text-xs text-muted-foreground hidden sm:inline">
                  Sample B.Tech CSE data (isolated from real accounts)
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => enterDemoMode().then(() => window.location.reload())}
                  className="text-xs h-7"
                >
                  Reset Demo
                </Button>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground truncate">
                {user?.university ? `${user.university} • ${user.semester}` : 'CampusPilot Workspace'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Notification & Deadline Reminder Centre */}
            <div className="relative">
              <Button
                variant="outline"
                size="icon"
                className="relative"
                onClick={toggleNotif}
                aria-label="Notifications and reminders"
              >
                <Bell className="h-4 w-4" />
                {unread > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 h-4 min-w-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </Button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card shadow-2xl z-50 overflow-hidden animate-slide-up">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                    <p className="text-sm font-semibold">Reminders & Alerts</p>
                    <Button variant="ghost" size="sm" onClick={markAllRead} disabled={unread === 0}>
                      <CheckCheck className="h-3.5 w-3.5" /> Mark read
                    </Button>
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-border/60">
                    {notifLoading ? (
                      <p className="text-xs text-muted-foreground p-4">Loading reminders…</p>
                    ) : reminders.length === 0 ? (
                      <p className="text-xs text-muted-foreground p-4">
                        No upcoming deadlines. You are all caught up!
                      </p>
                    ) : (
                      reminders.map((r) => (
                        <div key={r.id} className="px-4 py-2.5 flex items-start gap-2.5">
                          <span
                            className={cn(
                              'mt-1.5 h-2 w-2 rounded-full shrink-0',
                              r.urgency === 'overdue'
                                ? 'bg-rose-500'
                                : r.urgency === 'critical'
                                  ? 'bg-amber-500'
                                  : r.urgency === 'soon'
                                    ? 'bg-indigo-500'
                                    : 'bg-emerald-500'
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold truncate">{r.title}</p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {r.subject_name} • {r.kind.replace('_', ' ')}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'text-[11px] font-medium shrink-0',
                              r.urgency === 'overdue' || r.urgency === 'critical'
                                ? 'text-rose-600 dark:text-rose-300'
                                : 'text-muted-foreground'
                            )}
                          >
                            {r.message}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="px-3 py-2 border-t border-border">
                    <Link
                      to="/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-indigo-600 dark:text-indigo-300 hover:underline"
                    >
                      View all notifications →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <Badge
              variant="outline"
              className="hidden md:inline-flex text-[11px] gap-1.5"
              title="AI inference mode"
            >
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  status?.aiConfigured ? 'bg-emerald-500' : 'bg-amber-500'
                )}
              />
              {status?.aiConfigured ? `AI Live (${status.aiProvider})` : 'Deterministic Fallback Mode'}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/smart-inbox')}
              className="hidden sm:inline-flex"
            >
              <Inbox className="h-3.5 w-3.5" />
              Smart Inbox
            </Button>
            <Button size="sm" onClick={() => navigate('/planner')}>
              <Sparkles className="h-3.5 w-3.5" />
              Plan Week
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
