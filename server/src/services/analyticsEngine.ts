import { UserDataset } from '../db/demoSeed.js';
import { calculateSubjectAttendance } from './attendanceEngine.js';
import { analyzeWorkloadAndBurnout, detectScheduleConflicts } from './conflictEngine.js';

export function computeDashboardAndAnalytics(ds: UserDataset) {
  const now = new Date();
  const todayStr = now.toDateString();

  // Synchronize overdue status dynamically without mutating original array unexpectedly
  const assignments = ds.assignments.map((a) => {
    if (a.status !== 'completed' && new Date(a.deadline).getTime() < now.getTime()) {
      return { ...a, status: 'overdue' as const };
    }
    return a;
  });

  const completedTasks = assignments.filter((a) => a.status === 'completed').length;
  const pendingTasks = assignments.filter(
    (a) => a.status === 'pending' || a.status === 'in_progress'
  ).length;
  const overdueTasks = assignments.filter((a) => a.status === 'overdue').length;
  const totalTasks = assignments.length;

  const todaySchedule = ds.calendarEvents
    .filter((ev) => new Date(ev.start_time).toDateString() === todayStr)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  const todayBusyMinutes = todaySchedule
    .filter((e) => e.category !== 'break')
    .reduce(
      (sum, e) => sum + (new Date(e.end_time).getTime() - new Date(e.start_time).getTime()) / 60000,
      0
    );

  const [wH, wM] = ds.preferences.wake_time.split(':').map(Number);
  const [sH, sM] = ds.preferences.sleep_time.split(':').map(Number);
  const awakeMinutes = Math.max(240, sH * 60 + sM - (wH * 60 + wM));
  const mealMinutes = ds.preferences.meal_breaks.reduce((sum, m) => {
    const [mh1, mm1] = m.start.split(':').map(Number);
    const [mh2, mm2] = m.end.split(':').map(Number);
    return sum + Math.max(0, mh2 * 60 + mm2 - (mh1 * 60 + mm1));
  }, 0);
  const availableFreeMinutesToday = Math.max(0, awakeMinutes - mealMinutes - todayBusyMinutes);

  const attendanceOverview = ds.subjects.map(calculateSubjectAttendance);
  const conflicts = detectScheduleConflicts({
    events: ds.calendarEvents,
    assignments,
    exams: ds.exams,
    preferences: ds.preferences,
  });
  const burnout = analyzeWorkloadAndBurnout({
    events: ds.calendarEvents,
    assignments,
    preferences: ds.preferences,
  });

  // Weekly productivity score (0-100) computed from real completions, focus minutes, and attendance
  const completedEventsCount = ds.calendarEvents.filter((e) => e.is_completed).length;
  const totalFocusMinutes = ds.focusSessions
    .filter((f) => f.mode === 'focus' && f.completed)
    .reduce((sum, f) => sum + f.duration_minutes, 0);

  const completionRatio = totalTasks > 0 ? completedTasks / totalTasks : 0.75;
  const focusBonus = Math.min(25, Math.round(totalFocusMinutes / 10));
  const penalty = Math.min(25, overdueTasks * 8 + conflicts.length * 4);
  const weeklyProductivityScore = Math.max(
    15,
    Math.min(100, Math.round(completionRatio * 55 + 25 + focusBonus - penalty))
  );

  // Subject-wise study hours (planned calendar study/class + logged focus sessions)
  const subjectHoursMap = new Map<string, { subject: string; plannedHours: number; actualHours: number; color: string }>();
  for (const s of ds.subjects) {
    subjectHoursMap.set(s.name, { subject: s.name, plannedHours: 0, actualHours: 0, color: s.color });
  }
  for (const ev of ds.calendarEvents) {
    if (ev.category !== 'study' && ev.category !== 'academic' && ev.category !== 'class') continue;
    const subj = ds.subjects.find(
      (s) => s.id === ev.linked_subject_id || ev.title.toLowerCase().includes(s.name.toLowerCase())
    );
    const key = subj?.name || 'General';
    const cur = subjectHoursMap.get(key) || {
      subject: key,
      plannedHours: 0,
      actualHours: 0,
      color: subj?.color || '#64748b',
    };
    const hrs = (new Date(ev.end_time).getTime() - new Date(ev.start_time).getTime()) / 3600000;
    cur.plannedHours = Number((cur.plannedHours + hrs).toFixed(2));
    if (ev.is_completed) cur.actualHours = Number((cur.actualHours + hrs).toFixed(2));
    subjectHoursMap.set(key, cur);
  }
  for (const fs of ds.focusSessions) {
    if (fs.mode !== 'focus') continue;
    const cur = subjectHoursMap.get(fs.subject_name) || {
      subject: fs.subject_name,
      plannedHours: 0,
      actualHours: 0,
      color: '#6366f1',
    };
    cur.actualHours = Number((cur.actualHours + fs.duration_minutes / 60).toFixed(2));
    subjectHoursMap.set(fs.subject_name, cur);
  }

  // Academic vs Extracurricular time distribution
  let academicMins = 0;
  let clubMins = 0;
  let personalMins = 0;
  for (const ev of ds.calendarEvents) {
    const mins = (new Date(ev.end_time).getTime() - new Date(ev.start_time).getTime()) / 60000;
    if (ev.category === 'club') clubMins += mins;
    else if (ev.category === 'personal' || ev.category === 'break') personalMins += mins;
    else academicMins += mins;
  }

  // Daily productivity trends across last 7 days
  const dailyTrends: Array<{ day: string; plannedHours: number; focusMinutes: number; completedCount: number }> = [];
  for (let offset = -5; offset <= 1; offset++) {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    const key = d.toDateString();
    const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const dayEvs = ds.calendarEvents.filter((e) => new Date(e.start_time).toDateString() === key);
    const plannedH = dayEvs
      .filter((e) => e.category !== 'break')
      .reduce((s, e) => s + (new Date(e.end_time).getTime() - new Date(e.start_time).getTime()) / 3600000, 0);
    const focusM = ds.focusSessions
      .filter((f) => new Date(f.started_at).toDateString() === key && f.mode === 'focus')
      .reduce((s, f) => s + f.duration_minutes, 0);
    const comp = dayEvs.filter((e) => e.is_completed).length;

    dailyTrends.push({
      day: label,
      plannedHours: Number(plannedH.toFixed(1)),
      focusMinutes: focusM,
      completedCount: comp,
    });
  }

  // Consecutive-day productivity streak (any completed focus session, assignment, or event)
  const localDayKey = (d: Date): string =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const activeDays = new Set<string>();
  for (const f of ds.focusSessions) {
    if (f.mode === 'focus' && f.completed) activeDays.add(localDayKey(new Date(f.started_at)));
  }
  for (const a of ds.assignments) {
    if (a.status === 'completed' && a.completed_at) activeDays.add(localDayKey(new Date(a.completed_at)));
  }
  for (const e of ds.calendarEvents) {
    if (e.is_completed) activeDays.add(localDayKey(new Date(e.start_time)));
  }
  let streakDays = 0;
  const cursor = new Date(now);
  if (!activeDays.has(localDayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (activeDays.has(localDayKey(cursor))) {
    streakDays++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // AI-generated daily recommendations derived strictly from live user state
  const recommendations: string[] = [];
  if (conflicts.length > 0) {
    recommendations.push(
      `Resolve ${conflicts.length} scheduling conflict(s): "${conflicts[0].title}".`
    );
  }
  const urgentAsgn = assignments
    .filter((a) => a.status !== 'completed')
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime())[0];
  if (urgentAsgn) {
    recommendations.push(
      `Tackle "${urgentAsgn.title}" (${urgentAsgn.subject_name}) next — est. ${urgentAsgn.estimated_minutes} min.`
    );
  }
  const lowAtt = attendanceOverview.find((a) => a.status === 'at_risk');
  if (lowAtt) {
    recommendations.push(
      `Do not miss ${lowAtt.subject_name} (${lowAtt.current_percentage}%): attend the next ${lowAtt.lectures_needed_for_target} lecture(s).`
    );
  }
  const missedCount = ds.studySessions.filter((s) => s.status === 'missed').length;
  if (missedCount > 0) {
    recommendations.push(
      `You have ${missedCount} missed study session(s) — click "Replan My Week" to recover without losing sleep.`
    );
  }

  return {
    dashboard: {
      currentDate: now.toISOString(),
      todaySchedule,
      upcomingDeadlines: assignments
        .filter((a) => a.status !== 'completed')
        .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime())
        .slice(0, 6),
      upcomingExams: ds.exams
        .filter((e) => new Date(e.exam_date).getTime() >= now.getTime() - 86400000)
        .sort((a, b) => new Date(a.exam_date).getTime() - new Date(b.exam_date).getTime()),
      clubResponsibilities: ds.clubTasks.filter((t) => t.status !== 'completed'),
      attendanceOverview,
      weeklyProductivityScore,
      completedTasks,
      pendingTasks,
      overdueTasks,
      completedEventsCount,
      availableFreeMinutesToday: Math.round(availableFreeMinutesToday),
      recommendations,
      conflicts,
      burnout,
    },
    analytics: {
      weeklyCompletionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
      totalFocusMinutes,
      missedDeadlines: overdueTasks,
      streakDays,
      subjectStudyHours: Array.from(subjectHoursMap.values()),
      timeDistribution: [
        { name: 'Academics & Study', value: Math.round(academicMins / 60 * 10) / 10, color: '#6366f1' },
        { name: 'Clubs & Events', value: Math.round(clubMins / 60 * 10) / 10, color: '#8b5cf6' },
        { name: 'Personal & Breaks', value: Math.round(personalMins / 60 * 10) / 10, color: '#06b6d4' },
      ],
      dailyTrends,
      attendanceTrends: attendanceOverview.map((a) => ({
        subject: a.code || a.subject_name.slice(0, 12),
        current: a.current_percentage,
        required: a.required_percentage,
      })),
      focusHistory: ds.focusSessions.slice().reverse(),
    },
  };
}
