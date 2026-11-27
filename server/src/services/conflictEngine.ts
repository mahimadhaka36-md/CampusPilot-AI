import {
  Assignment,
  BurnoutAlert,
  CalendarEvent,
  ConflictResolution,
  Exam,
  ScheduleConflict,
  UserPreferences,
} from '@campuspilot/shared';

function parseHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesOfDay(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

function dateKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function eventsOverlap(a: CalendarEvent, b: CalendarEvent): boolean {
  const sA = new Date(a.start_time).getTime();
  const eA = new Date(a.end_time).getTime();
  const sB = new Date(b.start_time).getTime();
  const eB = new Date(b.end_time).getTime();
  return sA < eB && sB < eA;
}

export function findFreeSlotForEvent(
  event: CalendarEvent,
  allEvents: CalendarEvent[],
  preferences: UserPreferences
): { start: string; end: string } | null {
  const durationMs = new Date(event.end_time).getTime() - new Date(event.start_time).getTime();
  const wakeMin = parseHHMM(preferences.wake_time);
  const sleepMin = parseHHMM(preferences.sleep_time);
  const baseDate = new Date(event.start_time);

  // Search same day first, then next 5 days
  for (let dayOffset = 0; dayOffset <= 5; dayOffset++) {
    const candidateDay = new Date(baseDate);
    candidateDay.setDate(candidateDay.getDate() + dayOffset);

    for (let min = wakeMin; min + durationMs / 60000 <= sleepMin; min += 30) {
      const start = new Date(candidateDay);
      start.setHours(Math.floor(min / 60), min % 60, 0, 0);
      if (start.getTime() < Date.now() - 60000) continue;
      const end = new Date(start.getTime() + durationMs);

      // Avoid meal breaks
      const hitsMeal = preferences.meal_breaks.some((mb) => {
        const mbStart = parseHHMM(mb.start);
        const mbEnd = parseHHMM(mb.end);
        const candEndMin = min + durationMs / 60000;
        return min < mbEnd && mbStart < candEndMin;
      });
      if (hitsMeal) continue;

      const collides = allEvents.some((other) => {
        if (other.id === event.id) return false;
        const oS = new Date(other.start_time).getTime();
        const oE = new Date(other.end_time).getTime();
        return start.getTime() < oE && oS < end.getTime();
      });

      if (!collides) {
        return { start: start.toISOString(), end: end.toISOString() };
      }
    }
  }
  return null;
}

export function detectScheduleConflicts(params: {
  events: CalendarEvent[];
  assignments: Assignment[];
  exams: Exam[];
  preferences: UserPreferences;
}): ScheduleConflict[] {
  const { events, assignments, exams, preferences } = params;
  const conflicts: ScheduleConflict[] = [];
  const sorted = [...events].sort(
    (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
  );

  // 1. Overlapping events (including class vs club, simultaneous meetings, exam conflicts)
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if (new Date(b.start_time).getTime() >= new Date(a.end_time).getTime()) break;

      if (eventsOverlap(a, b)) {
        const isClassClub =
          (a.category === 'class' && b.category === 'club') ||
          (b.category === 'class' && a.category === 'club');
        const isExamConflict = a.category === 'exam' || b.category === 'exam';
        const movable = !b.is_locked ? b : !a.is_locked ? a : b;
        const altSlot = findFreeSlotForEvent(movable, sorted, preferences);

        const resolutions: ConflictResolution[] = [];
        if (altSlot) {
          resolutions.push({
            id: `res-${a.id}-${b.id}-move`,
            label: `Move "${movable.title}" to ${new Date(altSlot.start).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
            })} (${new Date(altSlot.start).toLocaleDateString('en-IN', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            })})`,
            description: `Automatically shifts the flexible block into your next conflict-free slot.`,
            event_id: movable.id,
            proposed_start: altSlot.start,
            proposed_end: altSlot.end,
            action: 'move_event',
          });
        }

        conflicts.push({
          id: `conf-overlap-${a.id}-${b.id}`,
          type: isExamConflict
            ? 'exam_conflict'
            : isClassClub
              ? 'class_club_clash'
              : 'overlapping_events',
          severity: isExamConflict || isClassClub ? 'critical' : 'warning',
          title: isClassClub
            ? `Class vs. Club Clash: ${a.title} & ${b.title}`
            : isExamConflict
              ? `Exam Time Conflict: ${a.title} & ${b.title}`
              : `Overlapping Events: ${a.title} & ${b.title}`,
          description: `"${a.title}" (${new Date(a.start_time).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}–${new Date(a.end_time).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}) overlaps with "${b.title}" (${new Date(b.start_time).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}–${new Date(b.end_time).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}).`,
          affected_event_ids: [a.id, b.id],
          suggested_resolutions: resolutions,
        });
      }
    }
  }

  // 2. Events outside preferred wake/sleep availability
  const wakeMin = parseHHMM(preferences.wake_time);
  const sleepMin = parseHHMM(preferences.sleep_time);
  for (const ev of sorted) {
    const startM = minutesOfDay(ev.start_time);
    const endM = minutesOfDay(ev.end_time);
    if (startM < wakeMin || endM > sleepMin) {
      const altSlot = findFreeSlotForEvent(ev, sorted, preferences);
      conflicts.push({
        id: `conf-avail-${ev.id}`,
        type: 'outside_availability',
        severity: 'warning',
        title: `Outside Wake/Sleep Window: ${ev.title}`,
        description: `Scheduled outside your ${preferences.wake_time}–${preferences.sleep_time} window.`,
        affected_event_ids: [ev.id],
        suggested_resolutions: altSlot
          ? [
              {
                id: `res-avail-${ev.id}`,
                label: `Shift inside active hours (${new Date(altSlot.start).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })})`,
                description: 'Protects your sleep window.',
                event_id: ev.id,
                proposed_start: altSlot.start,
                proposed_end: altSlot.end,
                action: 'move_event',
              },
            ]
          : [],
      });
    }
  }

  // 3. Excessive daily workload (> 9 hours of scheduled commitments/study)
  const dayMinutes = new Map<string, { total: number; eventIds: string[] }>();
  for (const ev of sorted) {
    if (ev.category === 'break') continue;
    const key = dateKey(ev.start_time);
    const mins = (new Date(ev.end_time).getTime() - new Date(ev.start_time).getTime()) / 60000;
    const cur = dayMinutes.get(key) || { total: 0, eventIds: [] };
    cur.total += mins;
    cur.eventIds.push(ev.id);
    dayMinutes.set(key, cur);
  }
  for (const [day, info] of dayMinutes.entries()) {
    if (info.total > 540) {
      conflicts.push({
        id: `conf-workload-${day}`,
        type: 'excessive_workload',
        severity: 'warning',
        title: `Heavy Daily Workload on ${day}`,
        description: `${(info.total / 60).toFixed(1)} hours of scheduled commitments on ${day} exceeds the sustainable 9.0h daily cap.`,
        affected_event_ids: info.eventIds,
        suggested_resolutions: [],
      });
    }
  }

  // 4. Insufficient assignment preparation time before deadline
  const now = Date.now();
  for (const asgn of assignments) {
    if (asgn.status === 'completed') continue;
    const deadlineMs = new Date(asgn.deadline).getTime();
    const hoursUntil = (deadlineMs - now) / 3600000;
    if (hoursUntil > 0 && hoursUntil < asgn.estimated_minutes / 60) {
      conflicts.push({
        id: `conf-prep-${asgn.id}`,
        type: 'insufficient_prep_time',
        severity: 'critical',
        title: `Tight Deadline Buffer: ${asgn.title}`,
        description: `Only ${hoursUntil.toFixed(1)}h left until deadline, while estimated work is ${(
          asgn.estimated_minutes / 60
        ).toFixed(1)}h.`,
        affected_event_ids: [],
        suggested_resolutions: [],
      });
    }
  }

  // 5. Exam preparation conflicts (e.g., club event within 24h before an exam)
  for (const exam of exams) {
    const examMs = new Date(exam.exam_date).getTime();
    for (const ev of sorted) {
      if (ev.category === 'club') {
        const diffHours = (examMs - new Date(ev.end_time).getTime()) / 3600000;
        if (diffHours >= 0 && diffHours <= 18) {
          conflicts.push({
            id: `conf-examprep-${exam.id}-${ev.id}`,
            type: 'exam_conflict',
            severity: 'warning',
            title: `Pre-Exam Club Commitment: ${ev.title}`,
            description: `Club activity ends just ${diffHours.toFixed(1)}h before "${exam.title}".`,
            affected_event_ids: [ev.id],
            suggested_resolutions: [],
          });
        }
      }
    }
  }

  return conflicts;
}

export function analyzeWorkloadAndBurnout(params: {
  events: CalendarEvent[];
  assignments: Assignment[];
  preferences: UserPreferences;
}): {
  score: number;
  risk_level: 'balanced' | 'moderate' | 'high';
  alerts: BurnoutAlert[];
} {
  const { events, assignments, preferences } = params;
  const alerts: BurnoutAlert[] = [];
  const wakeMin = parseHHMM(preferences.wake_time);
  const sleepMin = parseHHMM(preferences.sleep_time);
  const sleepHours = 24 - (sleepMin - wakeMin) / 60;

  if (sleepHours < 6.5) {
    alerts.push({
      id: 'burn-sleep',
      category: 'insufficient_sleep',
      severity: 'high',
      title: 'Sleep Window Below 6.5 Hours',
      explanation: `Your configured wake/sleep window leaves only ${sleepHours.toFixed(1)}h for sleep.`,
      recommendation: 'Move sleep time 45–60 minutes earlier to protect memory consolidation and focus.',
    });
  }

  const byDay = new Map<string, CalendarEvent[]>();
  for (const ev of events) {
    if (ev.category === 'break') continue;
    const key = dateKey(ev.start_time);
    const list = byDay.get(key) || [];
    list.push(ev);
    byDay.set(key, list);
  }

  let heavyDays = 0;
  let consecutiveCount = 0;
  for (const [day, dayEvents] of byDay.entries()) {
    const sorted = [...dayEvents].sort(
      (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
    );
    const studyMins = sorted
      .filter((e) => e.category === 'study' || e.category === 'academic')
      .reduce(
        (acc, e) => acc + (new Date(e.end_time).getTime() - new Date(e.start_time).getTime()) / 60000,
        0
      );

    if (studyMins > preferences.daily_study_hours_target * 60 + 90) {
      heavyDays++;
      alerts.push({
        id: `burn-study-${day}`,
        category: 'excessive_study_hours',
        severity: 'warning',
        title: `High Study Load on ${day}`,
        explanation: `${(studyMins / 60).toFixed(1)}h of study planned vs your ${preferences.daily_study_hours_target}h target.`,
        recommendation: 'Shift one study block to a lighter day or reduce session length to 45 minutes.',
      });
    }

    // Check back-to-back streaks > 3 hours with < 10 min gap
    let streakMins = 0;
    for (let i = 0; i < sorted.length; i++) {
      const dur =
        (new Date(sorted[i].end_time).getTime() - new Date(sorted[i].start_time).getTime()) / 60000;
      if (i === 0) {
        streakMins = dur;
      } else {
        const gap =
          (new Date(sorted[i].start_time).getTime() - new Date(sorted[i - 1].end_time).getTime()) /
          60000;
        if (gap < 10) {
          streakMins += dur;
        } else {
          streakMins = dur;
        }
      }
      if (streakMins >= 210) {
        consecutiveCount++;
        alerts.push({
          id: `burn-streak-${day}-${i}`,
          category: 'consecutive_tasks',
          severity: 'warning',
          title: `Long Unbroken Block on ${day}`,
          explanation: `${Math.round(streakMins)} minutes scheduled back-to-back without a 10+ minute recovery break.`,
          recommendation: 'Insert a 15-minute hydration/walk break between afternoon and evening sessions.',
        });
        break;
      }
    }
  }

  const overdueOrTight = assignments.filter((a) => {
    if (a.status === 'completed') return false;
    const leftH = (new Date(a.deadline).getTime() - Date.now()) / 3600000;
    return leftH < 12;
  });
  if (overdueOrTight.length > 0) {
    alerts.push({
      id: 'burn-deadlines',
      category: 'unrealistic_deadline',
      severity: 'high',
      title: `${overdueOrTight.length} Urgent/Overdue Deadline(s)`,
      explanation: `Pending deliverables within 12 hours or overdue can compress rest blocks.`,
      recommendation: 'Prioritize critical deliverables first and defer low-priority tasks via Replan My Week.',
    });
  }

  const rawScore = Math.min(100, alerts.length * 18 + heavyDays * 10 + consecutiveCount * 8);
  const risk_level = rawScore >= 60 ? 'high' : rawScore >= 30 ? 'moderate' : 'balanced';

  return { score: rawScore, risk_level, alerts };
}
