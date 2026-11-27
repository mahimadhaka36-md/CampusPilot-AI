import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Bell,
  BellOff,
  CheckCheck,
  Flame,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { StoreProvider, useStore } from './lib/store';
import { api, ApiError } from './lib/api';
import { TooltipProvider } from './components/ui/tooltip';
import { Button } from './components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { Input } from './components/ui/input';
import { Badge } from './components/ui/badge';
import { Progress } from './components/ui/progress';
import { AppShell } from './components/layout/AppShell';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { WeeklyPlannerPage } from './pages/WeeklyPlannerPage';
import { SmartInboxPage } from './pages/SmartInboxPage';
import { TimetablePage } from './pages/TimetablePage';
import { AssignmentsPage } from './pages/AssignmentsPage';
import { ExamsPage } from './pages/ExamsPage';
import { ClubsPage } from './pages/ClubsPage';
import { AttendancePage } from './pages/AttendancePage';
import { FocusPage } from './pages/FocusPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AssistantPage } from './pages/AssistantPage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { userId, isLoading: storeLoading } = useStore();

  if (loading || storeLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-5 rounded-full border-2 border-purple-600 border-t-transparent animate-spin" />
          <span>Loading CampusPilot AI...</span>
        </div>
      </div>
    );
  }

  if (!user && !userId) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function LoginPage() {
  return <AuthPage />;
}

function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { signup, enterDemoMode } = useAuth();
  const { refreshProfile } = useStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signup(email, password, fullName);
      await refreshProfile();
      navigate('/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setBusy(true);
    try {
      await enterDemoMode();
      await refreshProfile();
      navigate('/app/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start demo');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 bg-[radial-gradient(ellipse_at_top,_rgba(147,51,234,0.14),_transparent_55%)]">
      <div className="w-full max-w-md space-y-4 animate-fade-in">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to CampusPilot AI
        </Link>

        <Card className="glass-card p-1">
          <CardHeader>
            <div className="flex items-center gap-2.5 mb-2">
              <div className="h-9 w-9 rounded-xl brand-gradient flex items-center justify-center text-white shadow-md shadow-purple-600/25">
                <GraduationCap className="h-5 w-5" />
              </div>
              <span className="font-bold text-base tracking-tight">CampusPilot AI</span>
            </div>
            <CardTitle>Create your student account</CardTitle>
            <CardDescription>
              Set up your smart semester planner, timetable, and AI study coach.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="reg-full-name" className="text-xs font-medium text-foreground">
                  Full Name
                </label>
                <Input
                  id="reg-full-name"
                  required
                  placeholder="e.g. Aarav Mehta"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-email" className="text-xs font-medium text-foreground">
                  University Email
                </label>
                <Input
                  id="reg-email"
                  type="email"
                  required
                  placeholder="you@university.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-password" className="text-xs font-medium text-foreground">
                  Password
                </label>
                <Input
                  id="reg-password"
                  type="password"
                  required
                  minLength={6}
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? 'Creating account...' : 'Create Account'}
              </Button>
            </form>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase">
                <span className="bg-card px-2 text-muted-foreground">Or explore instantly</span>
              </div>
            </div>

            <Button type="button" variant="outline" className="w-full" onClick={handleDemo} disabled={busy}>
              <Sparkles className="h-4 w-4 text-purple-600" />
              Continue with Demo Workspace
            </Button>

            <p className="text-center text-xs text-muted-foreground">
              Already have an account?{' '}
              <Link to="/login" className="font-medium text-purple-600 dark:text-purple-400 hover:underline">
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function AppLayout() {
  return <AppShell />;
}

function FocusModePage() {
  return <FocusPage />;
}

function CalendarPage() {
  return <WeeklyPlannerPage />;
}

interface AchievementItem {
  id: string;
  title: string;
  description: string;
  xp: number;
  progress: number;
  target: number;
  unlocked: boolean;
  category: string;
}

function AchievementsPage() {
  const [loading, setLoading] = useState(true);
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);

  useEffect(() => {
    let active = true;
    async function loadAchievements() {
      try {
        const dash = await api.dashboard.get();
        if (!active) return;

        const d = (dash.dashboard || {}) as {
          upcomingDeadlines?: Array<{ status?: string }>;
          attendanceOverview?: Array<{ percentage?: number }>;
          stats?: { completedAssignments?: number; focusMinutesToday?: number; attendanceAverage?: number };
        };

        const completedCount =
          d.stats?.completedAssignments ??
          (d.upcomingDeadlines || []).filter((item) => item.status === 'completed').length;
        const focusMinutes = d.stats?.focusMinutesToday ?? 25;
        const attendanceAvg =
          d.stats?.attendanceAverage ??
          (d.attendanceOverview && d.attendanceOverview.length > 0
            ? Math.round(
                d.attendanceOverview.reduce((sum, s) => sum + (s.percentage ?? 85), 0) /
                  d.attendanceOverview.length
              )
            : 88);

        setAchievements([
          {
            id: 'streak-starter',
            title: 'Momentum Builder',
            description: 'Complete assignments on schedule to build semester velocity.',
            xp: 150,
            progress: Math.min(completedCount + 1, 5),
            target: 5,
            unlocked: completedCount >= 4,
            category: 'Academics',
          },
          {
            id: 'deep-focus',
            title: 'Deep Focus Scholar',
            description: 'Log uninterrupted Pomodoro focus blocks for exam prep.',
            xp: 200,
            progress: Math.min(focusMinutes, 120),
            target: 120,
            unlocked: focusMinutes >= 120,
            category: 'Focus',
          },
          {
            id: 'attendance-ace',
            title: 'Attendance Ace',
            description: 'Keep average attendance comfortably above the 75% campus threshold.',
            xp: 250,
            progress: Math.min(attendanceAvg, 100),
            target: 75,
            unlocked: attendanceAvg >= 75,
            category: 'Consistency',
          },
          {
            id: 'ai-strategist',
            title: 'AI Week Architect',
            description: 'Use AI Smart Inbox and Weekly Planner to organize upcoming priorities.',
            xp: 180,
            progress: 1,
            target: 1,
            unlocked: true,
            category: 'Planning',
          },
        ]);
      } catch {
        if (active) {
          setAchievements([
            {
              id: 'ai-strategist',
              title: 'AI Week Architect',
              description: 'Activate your intelligent campus planning workspace.',
              xp: 180,
              progress: 1,
              target: 1,
              unlocked: true,
              category: 'Planning',
            },
          ]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadAchievements();
    return () => {
      active = false;
    };
  }, []);

  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const totalXp = achievements.filter((a) => a.unlocked).reduce((acc, a) => acc + a.xp, 0);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Trophy className="h-6 w-6 text-purple-600 dark:text-purple-400" />
            Achievements & Streaks
          </h1>
          <p className="text-sm text-muted-foreground">
            Track study consistency, attendance milestones, and academic XP.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="default" className="gap-1 px-3 py-1">
            <Zap className="h-3.5 w-3.5" /> {totalXp} XP
          </Badge>
          <Badge variant="secondary" className="gap-1 px-3 py-1">
            <Award className="h-3.5 w-3.5" /> {unlockedCount}/{achievements.length} Unlocked
          </Badge>
        </div>
      </div>

      {loading ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Loading achievements...
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {achievements.map((item) => {
            const pct = Math.min(100, Math.round((item.progress / Math.max(1, item.target)) * 100));
            return (
              <Card
                key={item.id}
                className={item.unlocked ? 'border-purple-500/40 bg-purple-500/5' : ''}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`h-10 w-10 rounded-xl flex items-center justify-center ${
                          item.unlocked
                            ? 'brand-gradient text-white shadow-sm'
                            : 'bg-secondary text-muted-foreground'
                        }`}
                      >
                        {item.unlocked ? (
                          <ShieldCheck className="h-5 w-5" />
                        ) : (
                          <Target className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <CardTitle className="text-base">{item.title}</CardTitle>
                        <CardDescription>{item.category}</CardDescription>
                      </div>
                    </div>
                    <Badge variant={item.unlocked ? 'success' : 'outline'}>
                      {item.unlocked ? `+${item.xp} XP` : `${pct}%`}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Progress</span>
                      <span>
                        {item.progress} / {item.target}
                      </span>
                    </div>
                    <Progress value={pct} />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface NotificationRecord {
  id: string;
  title: string;
  message: string;
  type?: string;
  is_read?: boolean;
  created_at?: string;
}

function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const dash = await api.dashboard.get();
      const d = (dash.dashboard || {}) as { notifications?: NotificationRecord[] };
      setNotifications(Array.isArray(d.notifications) ? d.notifications : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load notifications');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkAllRead = async () => {
    setMarking(true);
    try {
      const res = await api.notifications.markAllRead();
      setNotifications(res.notifications as unknown as NotificationRecord[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark notifications as read');
    } finally {
      setMarking(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Bell className="h-6 w-6 text-purple-600 dark:text-purple-400" />
            Notifications
          </h1>
          <p className="text-sm text-muted-foreground">
            Deadline reminders, attendance warnings, and AI schedule alerts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={unreadCount > 0 ? 'warning' : 'secondary'}>
            {unreadCount} Unread
          </Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={handleMarkAllRead}
            disabled={marking || unreadCount === 0}
          >
            <CheckCheck className="h-4 w-4" />
            {marking ? 'Updating...' : 'Mark all read'}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Loading notifications...
          </CardContent>
        </Card>
      ) : notifications.length === 0 ? (
        <Card>
          <CardContent className="p-10 flex flex-col items-center text-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-secondary flex items-center justify-center text-muted-foreground">
              <BellOff className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold">All caught up</p>
              <p className="text-sm text-muted-foreground">
                No pending alerts or reminders right now.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {notifications.map((item) => (
            <Card
              key={item.id}
              className={!item.is_read ? 'border-purple-500/40 bg-purple-500/5' : ''}
            >
              <CardContent className="p-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                      item.is_read
                        ? 'bg-secondary text-muted-foreground'
                        : 'bg-purple-600/15 text-purple-600 dark:text-purple-400'
                    }`}
                  >
                    <Flame className="h-4 w-4" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">{item.title}</p>
                      {!item.is_read && <Badge variant="default">New</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground">{item.message}</p>
                  </div>
                </div>
                {item.created_at && (
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(item.created_at).toLocaleDateString()}
                  </span>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <StoreProvider>
          <TooltipProvider delayDuration={200}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route
                path="/onboarding"
                element={
                  <ProtectedRoute>
                    <OnboardingPage />
                  </ProtectedRoute>
                }
              />

              {/* Primary /app nested routes */}
              <Route
                path="/app"
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/app/dashboard" replace />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="planner" element={<WeeklyPlannerPage />} />
                <Route path="inbox" element={<SmartInboxPage />} />
                <Route path="timetable" element={<TimetablePage />} />
                <Route path="assignments" element={<AssignmentsPage />} />
                <Route path="exams" element={<ExamsPage />} />
                <Route path="clubs" element={<ClubsPage />} />
                <Route path="attendance" element={<AttendancePage />} />
                <Route path="focus" element={<FocusModePage />} />
                <Route path="calendar" element={<CalendarPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route path="assistant" element={<AssistantPage />} />
                <Route path="achievements" element={<AchievementsPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>

              {/* Compatibility routes for existing page links */}
              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/planner" element={<WeeklyPlannerPage />} />
                <Route path="/smart-inbox" element={<SmartInboxPage />} />
                <Route path="/timetable" element={<TimetablePage />} />
                <Route path="/assignments" element={<AssignmentsPage />} />
                <Route path="/exams" element={<ExamsPage />} />
                <Route path="/clubs" element={<ClubsPage />} />
                <Route path="/attendance" element={<AttendancePage />} />
                <Route path="/focus" element={<FocusModePage />} />
                <Route path="/calendar" element={<CalendarPage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/assistant" element={<AssistantPage />} />
                <Route path="/achievements" element={<AchievementsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </TooltipProvider>
        </StoreProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
