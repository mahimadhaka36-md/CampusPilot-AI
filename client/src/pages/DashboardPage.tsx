import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Upload,
} from 'lucide-react';
import {
  Assignment,
  BurnoutAlert,
  CalendarEvent,
  ClubTask,
  Exam,
  Profile,
  ScheduleConflict,
} from '@campuspilot/shared';
import { apiRequest, api, PriorityEngineResponse } from '../lib/api';
import { CATEGORY_META, formatTimeRemaining, PRIORITY_BADGE } from '../lib/utils';
import { Button } from '../components/ui/button';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/primitives';

interface DashboardData {
  profile: Profile;
  dashboard: {
    currentDate: string;
    todaySchedule: CalendarEvent[];
    upcomingDeadlines: Assignment[];
    upcomingExams: Exam[];
    clubResponsibilities: ClubTask[];
    attendanceOverview: Array<{
      subject_id: string;
      subject_name: string;
      current_percentage: number;
      required_percentage: number;
      status: string;
      lectures_needed_for_target: number;
      safe_bunks_available: number;
    }>;
    weeklyProductivityScore: number;
    completedTasks: number;
    pendingTasks: number;
    overdueTasks: number;
    availableFreeMinutesToday: number;
    recommendations: string[];
    conflicts: ScheduleConflict[];
    burnout: {
      score: number;
      risk_level: string;
      alerts: BurnoutAlert[];
    };
  };
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [priority, setPriority] = useState<PriorityEngineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    api.ai
      .priorityEngine({ availableMinutes: 90, energyLevel: 'medium' })
      .then(setPriority)
      .catch(() => {});
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-secondary" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-secondary" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-6">
        <p className="text-sm text-rose-600">{error || 'Unable to load dashboard'}</p>
        <Button className="mt-3" onClick={load}>
          Retry
        </Button>
      </Card>
    );
  }

  const { profile, dashboard } = data;
  const freeHours = (dashboard.availableFreeMinutesToday / 60).toFixed(1);

  return (
    <div className="space-y-6">
      {/* Welcome Banner + Quick Actions */}
      <div className="rounded-2xl border border-border bg-gradient-to-br from-indigo-600/10 via-violet-600/5 to-background p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            {new Date(dashboard.currentDate).toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">
            Welcome back, {profile.full_name.split(' ')[0]}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {profile.degree || 'Student'} • {profile.semester || 'Active Term'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/assignments?new=1">
            <Button variant="outline" size="sm">
              <Plus className="h-3.5 w-3.5" /> Add Assignment
            </Button>
          </Link>
          <Link to="/planner?new=1">
            <Button variant="outline" size="sm">
              <CalendarPlus className="h-3.5 w-3.5" /> Create Event
            </Button>
          </Link>
          <Link to="/timetable">
            <Button variant="outline" size="sm">
              <Upload className="h-3.5 w-3.5" /> Upload Timetable
            </Button>
          </Link>
          <Link to="/planner">
            <Button size="sm">
              <Sparkles className="h-3.5 w-3.5" /> Generate Weekly Plan
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Metrics (100% real data) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Productivity Score</span>
              <Flame className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="text-2xl font-bold mt-2">{dashboard.weeklyProductivityScore}/100</p>
            <p className="text-xs text-muted-foreground mt-1">
              {dashboard.completedTasks} completed • {dashboard.pendingTasks} active
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Free Time Today</span>
              <Clock className="h-4 w-4 text-sky-500" />
            </div>
            <p className="text-2xl font-bold mt-2">{freeHours}h</p>
            <p className="text-xs text-muted-foreground mt-1">
              Outside classes & meal breaks
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Overdue Tasks</span>
              <AlertTriangle className="h-4 w-4 text-rose-500" />
            </div>
            <p className="text-2xl font-bold mt-2">{dashboard.overdueTasks}</p>
            <Link
              to="/planner?replan=1"
              className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline mt-1 inline-block"
            >
              {dashboard.overdueTasks > 0 ? 'Replan My Week →' : 'All caught up'}
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Schedule Conflicts</span>
              <CheckCircle2 className="h-4 w-4 text-amber-500" />
            </div>
            <p className="text-2xl font-bold mt-2">{dashboard.conflicts.length}</p>
            <Link
              to="/planner"
              className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline mt-1 inline-block"
            >
              {dashboard.conflicts.length > 0 ? 'Inspect & Resolve →' : 'Conflict-free'}
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* AI Priority Engine — What Should I Do Next? */}
      {priority?.recommendation && (
        <div className="rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-600/10 via-violet-600/5 to-background p-5 sm:p-6 animate-slide-up">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-300">
                <Target className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  AI Priority Engine
                </span>
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold mt-2 leading-snug">
                {priority.recommendation.headline}
              </h2>
              <p className="text-sm text-muted-foreground mt-1.5">
                {priority.recommendation.rationale}
              </p>
              {priority.recommendation.attendanceAlert && (
                <p className="text-xs text-rose-600 dark:text-rose-300 mt-2 font-medium">
                  ⚠ {priority.recommendation.attendanceAlert}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-3 shrink-0">
              <div className="rounded-xl bg-background/70 border border-border px-4 py-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Recommended Block
                </p>
                <p className="text-2xl font-bold text-indigo-600 dark:text-indigo-300">
                  {priority.recommendation.recommendedMinutes}m
                </p>
              </div>
              <Link to="/planner">
                <Button size="sm" className="w-full">
                  <Sparkles className="h-3.5 w-3.5" /> Open Planner
                </Button>
              </Link>
            </div>
          </div>

          {priority.rankedTasks.length > 1 && (
            <div className="mt-4 grid sm:grid-cols-3 gap-2.5">
              {priority.rankedTasks.slice(0, 3).map((task, idx) => (
                <div
                  key={task.id}
                  className={`rounded-xl border p-3 text-xs ${
                    idx === 0
                      ? 'border-indigo-500/30 bg-indigo-500/5'
                      : 'border-border bg-background/50'
                  }`}
                >
                  <p className="font-semibold flex items-center gap-1.5">
                    <span
                      className={`h-4 w-4 rounded-full flex items-center justify-center text-[10px] font-bold text-white ${
                        idx === 0 ? 'bg-indigo-600' : 'bg-slate-400'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="truncate">{task.title}</span>
                  </p>
                  <p className="text-muted-foreground mt-1 truncate">
                    {task.subjectName} • score {task.score}
                  </p>
                  {task.reasons[0] && (
                    <p className="text-indigo-600 dark:text-indigo-300 mt-1">{task.reasons[0]}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Today's Schedule + AI Recommendations */}
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Today's Schedule</CardTitle>
                <CardDescription>
                  {dashboard.todaySchedule.length} block(s) scheduled today
                </CardDescription>
              </div>
              <Link to="/planner">
                <Button variant="ghost" size="sm">Open Calendar</Button>
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {dashboard.todaySchedule.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  No events scheduled for today yet. Generate a weekly plan or add a study block.
                </p>
              ) : (
                dashboard.todaySchedule.map((ev) => {
                  const meta = CATEGORY_META[ev.category] || CATEGORY_META.academic;
                  return (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between rounded-xl border border-border p-3 bg-background/60"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`h-3 w-3 rounded-full shrink-0 ${meta.bgClass}`} />
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{ev.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(ev.start_time).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            –{' '}
                            {new Date(ev.end_time).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {ev.location ? ` • ${ev.location}` : ''}
                          </p>
                        </div>
                      </div>
                      <Badge variant="outline" className={meta.badgeClass}>
                        {meta.label}
                      </Badge>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                AI Daily Recommendations & Workload Guard
              </CardTitle>
              <CardDescription>
                Workload Risk: <strong className="uppercase">{dashboard.burnout.risk_level}</strong> ({dashboard.burnout.score}/100)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {dashboard.recommendations.map((rec, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 px-3.5 py-2.5 text-sm"
                >
                  {rec}
                </div>
              ))}
              {dashboard.burnout.alerts.slice(0, 2).map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 text-xs"
                >
                  <p className="font-semibold text-amber-700 dark:text-amber-300">{alert.title}</p>
                  <p className="text-muted-foreground mt-0.5">{alert.recommendation}</p>
                </div>
              ))}
              <div className="pt-1 flex gap-2">
                <Link to="/planner?replan=1">
                  <Button size="sm" variant="outline">
                    <RefreshCw className="h-3.5 w-3.5" /> Replan My Week
                  </Button>
                </Link>
                <Link to="/assistant">
                  <Button size="sm" variant="ghost">Ask AI Assistant →</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Deadlines, Exams, Clubs & Attendance */}
        <div className="lg:col-span-5 space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Upcoming Deadlines</CardTitle>
                <CardDescription>Pending & overdue assignments</CardDescription>
              </div>
              <Link to="/assignments">
                <Button variant="ghost" size="sm">View All</Button>
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {dashboard.upcomingDeadlines.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">No pending assignments.</p>
              ) : (
                dashboard.upcomingDeadlines.map((a) => {
                  const rem = formatTimeRemaining(a.deadline);
                  return (
                    <div
                      key={a.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-border p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{a.title}</p>
                        <p className="text-xs text-muted-foreground">{a.subject_name}</p>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <Badge className={PRIORITY_BADGE[a.priority]}>{a.priority}</Badge>
                        <p
                          className={`text-[11px] font-medium ${
                            rem.overdue || rem.urgent ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground'
                          }`}
                        >
                          {rem.label}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Attendance Overview</CardTitle>
                <CardDescription>Minimum threshold checks</CardDescription>
              </div>
              <Link to="/attendance">
                <Button variant="ghost" size="sm">Manage</Button>
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {dashboard.attendanceOverview.length === 0 ? (
                <p className="text-xs text-muted-foreground">No subjects configured yet.</p>
              ) : (
                dashboard.attendanceOverview.map((att) => (
                  <div key={att.subject_id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium truncate">{att.subject_name}</span>
                      <span
                        className={
                          att.status === 'at_risk'
                            ? 'text-rose-600 font-semibold'
                            : 'text-emerald-600 font-semibold'
                        }
                      >
                        {att.current_percentage}% / {att.required_percentage}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          att.status === 'at_risk' ? 'bg-rose-500' : 'bg-indigo-600'
                        }`}
                        style={{ width: `${Math.min(100, att.current_percentage)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-violet-500" />
                Exams & Club Responsibilities
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {dashboard.upcomingExams.map((ex) => (
                <div key={ex.id} className="flex items-center justify-between text-xs border border-border rounded-lg p-2.5">
                  <div>
                    <p className="font-semibold">{ex.title}</p>
                    <p className="text-muted-foreground">{ex.venue || ex.subject_name}</p>
                  </div>
                  <Badge variant="outline">{new Date(ex.exam_date).toLocaleDateString()}</Badge>
                </div>
              ))}
              {dashboard.clubResponsibilities.map((ct) => (
                <div key={ct.id} className="flex items-center justify-between text-xs border border-border rounded-lg p-2.5">
                  <div>
                    <p className="font-semibold">{ct.title}</p>
                    <p className="text-muted-foreground">{ct.club_name}</p>
                  </div>
                  <Badge className={CATEGORY_META.club.badgeClass}>Club</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
