import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import {
  Assignment,
  CalendarEvent,
  ClubTask,
  DayOfWeek,
  Exam,
  ExamTopic,
  Priority,
  StudySession,
  TimetableEntry,
  UnscheduledTask,
  UserPreferences,
} from '@campuspilot/shared';
import { callStructuredAI } from './aiAdapter.js';
import { detectScheduleConflicts } from './conflictEngine.js';

const PRIORITY_WEIGHT: Record<Priority, number> = {
  critical: 40,
  high: 28,
  medium: 16,
  low: 8,
};

const DAYS_LIST: DayOfWeek[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function parseHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function setMinutesOnDate(base: Date, minutes: number): Date {
  const d = new Date(base);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d;
}

interface TimeSlot {
  start: Date;
  end: Date;
  isPreferredStudy: boolean;
}

function subtractBusyInterval(slots: TimeSlot[], busyStart: Date, busyEnd: Date): TimeSlot[] {
  const next: TimeSlot[] = [];
  const bS = busyStart.getTime();
  const bE = busyEnd.getTime();

  for (const slot of slots) {
    const sS = slot.start.getTime();
    const sE = slot.end.getTime();
    if (bE <= sS || bS >= sE) {
      next.push(slot);
    } else {
      if (bS > sS) {
        next.push({ start: slot.start, end: new Date(bS), isPreferredStudy: slot.isPreferredStudy });
      }
      if (bE < sE) {
        next.push({ start: new Date(bE), end: slot.end, isPreferredStudy: slot.isPreferredStudy });
      }
    }
  }
  return next;
}

function buildRecurringClassEvents(
  timetable: TimetableEntry[],
  weekStart: Date,
  existingEvents: CalendarEvent[],
  userId: string
): CalendarEvent[] {
  const generated: CalendarEvent[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const dayDate = new Date(weekStart);
    dayDate.setDate(dayDate.getDate() + offset);
    const dayName = DAYS_LIST[dayDate.getDay()];

    for (const entry of timetable) {
      if (entry.day_of_week !== dayName) continue;
      const start = setMinutesOnDate(dayDate, parseHHMM(entry.start_time));
      const end = setMinutesOnDate(dayDate, parseHHMM(entry.end_time));
      if (end <= start) continue;

      // Avoid duplicating an existing class event at same time & subject
      const alreadyExists = existingEvents.some(
        (ev) =>
          ev.category === 'class' &&
          Math.abs(new Date(ev.start_time).getTime() - start.getTime()) < 60000 &&
          ev.title.toLowerCase().includes(entry.subject_name.toLowerCase().slice(0, 8))
      );
      if (!alreadyExists) {
        generated.push({
          id: uuid(),
          user_id: userId,
          title: entry.subject_name,
          category: 'class',
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          location: entry.classroom || '',
          description: entry.faculty_name ? `Faculty: ${entry.faculty_name}` : 'Recurring lecture',
          is_locked: true,
          is_completed: false,
          is_recurring: true,
          linked_subject_id: entry.subject_id || null,
          source: 'timetable',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }
    }
  }
  return generated;
}

interface SchedulableUnit {
  id: string;
  sourceType: 'assignment' | 'exam_prep' | 'club_task';
  title: string;
  category: 'study' | 'exam' | 'club';
  durationMinutes: number;
  deadlineMs: number;
  score: number;
  linkedAssignmentId?: string;
  linkedExamId?: string;
  linkedSubjectId?: string | null;
  linkedClubTaskId?: string;
  description: string;
}

export interface GeneratedScheduleResult {
  events: CalendarEvent[];
  unscheduledTasks: UnscheduledTask[];
  conflicts: ReturnType<typeof detectScheduleConflicts>;
  rationale: string;
  mode: 'live_ai' | 'rule_fallback';
  provider: string;
}

const AIOrderSchema = z.object({
  ordered_ids: z.array(z.string()),
  rationale: z.string(),
});

export async function generateWeeklySchedule(params: {
  userId: string;
  weekStart: Date;
  preferences: UserPreferences;
  timetable: TimetableEntry[];
  assignments: Assignment[];
  exams: Exam[];
  examTopics: ExamTopic[];
  clubTasks: ClubTask[];
  existingEvents: CalendarEvent[];
  preserveExistingFlexible?: boolean;
}): Promise<GeneratedScheduleResult> {
  const {
    userId,
    weekStart,
    preferences,
    timetable,
    assignments,
    exams,
    examTopics,
    clubTasks,
    existingEvents,
    preserveExistingFlexible = false,
  } = params;

  const nowIso = new Date().toISOString();
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);

  // 1. Keep locked events, completed events, fixed classes, exams, and optionally flexible manual events
  const fixedEvents = existingEvents.filter((ev) => {
    if (ev.is_locked || ev.is_completed || ev.category === 'class' || ev.category === 'exam') {
      return true;
    }
    if (preserveExistingFlexible && ev.source !== 'ai_planner' && ev.source !== 'reschedule') {
      return true;
    }
    return false;
  });

  // Add recurring timetable classes for the week
  const recurringClasses = buildRecurringClassEvents(timetable, weekStart, fixedEvents, userId);
  const anchoredEvents: CalendarEvent[] = [...fixedEvents, ...recurringClasses];

  // 2. Build free availability slots across 7 days respecting wake/sleep & meal breaks & anchored events
  const wakeMin = parseHHMM(preferences.wake_time);
  const sleepMin = parseHHMM(preferences.sleep_time);
  const prefStartMin = parseHHMM(preferences.preferred_study_start);
  const prefEndMin = parseHHMM(preferences.preferred_study_end);
  let daySlots: TimeSlot[] = [];

  for (let d = 0; d < 7; d++) {
    const dayDate = new Date(weekStart);
    dayDate.setDate(dayDate.getDate() + d);
    const dayName = DAYS_LIST[dayDate.getDay()];
    if (preferences.daily_availability[dayName] === false) continue;

    // Split day into preferred-study and standard daytime slots
    const dayStart = setMinutesOnDate(dayDate, wakeMin);
    const dayEnd = setMinutesOnDate(dayDate, sleepMin);
    if (dayEnd <= new Date()) continue;

    const effectiveStart = dayStart < new Date() ? new Date(Math.ceil(Date.now() / 1800000) * 1800000) : dayStart;
    if (effectiveStart >= dayEnd) continue;

    let slotsForDay: TimeSlot[] = [
      { start: effectiveStart, end: dayEnd, isPreferredStudy: false },
    ];

    // Subtract meal breaks
    for (const meal of preferences.meal_breaks) {
      const mS = setMinutesOnDate(dayDate, parseHHMM(meal.start));
      const mE = setMinutesOnDate(dayDate, parseHHMM(meal.end));
      slotsForDay = subtractBusyInterval(slotsForDay, mS, mE);
    }

    // Subtract anchored events
    for (const ev of anchoredEvents) {
      slotsForDay = subtractBusyInterval(
        slotsForDay,
        new Date(ev.start_time),
        new Date(ev.end_time)
      );
    }

    // Tag slots overlapping preferred study window
    const prefS = setMinutesOnDate(dayDate, prefStartMin).getTime();
    const prefE = setMinutesOnDate(dayDate, prefEndMin).getTime();
    slotsForDay = slotsForDay.map((s) => ({
      ...s,
      isPreferredStudy: s.start.getTime() < prefE && prefS < s.end.getTime(),
    }));

    daySlots.push(...slotsForDay);
  }

  // 3. Collect all pending work units (assignments + exam prep + pending club prep)
  const units: SchedulableUnit[] = [];
  const nowMs = Date.now();
  const blockMax = Math.max(30, preferences.study_session_duration_min);

  for (const asgn of assignments) {
    if (asgn.status === 'completed') continue;
    const deadlineMs = new Date(asgn.deadline).getTime();
    const daysLeft = Math.max(0.2, (deadlineMs - nowMs) / 86400000);
    const urgencyScore = Math.min(60, 45 / daysLeft);
    const baseScore = PRIORITY_WEIGHT[asgn.priority] + urgencyScore;

    // Split into manageable study blocks
    let remaining = asgn.estimated_minutes;
    let part = 1;
    while (remaining > 0) {
      const chunk = Math.min(blockMax, remaining);
      units.push({
        id: `${asgn.id}__part${part}`,
        sourceType: 'assignment',
        title:
          asgn.estimated_minutes > blockMax
            ? `Study: ${asgn.title} (Part ${part})`
            : `Study: ${asgn.title}`,
        category: 'study',
        durationMinutes: Math.max(25, chunk),
        deadlineMs,
        score: baseScore - (part - 1) * 2,
        linkedAssignmentId: asgn.id,
        linkedSubjectId: asgn.subject_id || null,
        description: `${asgn.subject_name} • Due ${new Date(asgn.deadline).toLocaleString()}`,
      });
      remaining -= chunk;
      part++;
    }
  }

  // Exam preparation blocks for upcoming exams
  for (const exam of exams) {
    const examMs = new Date(exam.exam_date).getTime();
    if (examMs < nowMs) continue;
    const topics = examTopics.filter((t) => t.exam_id === exam.id && t.status !== 'mastered');
    const daysLeft = Math.max(0.5, (examMs - nowMs) / 86400000);

    if (topics.length > 0) {
      for (const topic of topics.slice(0, 4)) {
        const rem = Math.max(30, topic.estimated_minutes - topic.completed_minutes);
        const dur = Math.min(blockMax, rem);
        units.push({
          id: `topic__${topic.id}`,
          sourceType: 'exam_prep',
          title: `Exam Prep (${exam.subject_name}): ${topic.title}`,
          category: 'study',
          durationMinutes: dur,
          deadlineMs: examMs,
          score: 35 / daysLeft + (topic.is_weak ? 22 : 10),
          linkedExamId: exam.id,
          linkedSubjectId: exam.subject_id || null,
          description: `${exam.title} • ${topic.is_weak ? 'Weak topic priority' : 'Revision'}`,
        });
      }
    } else {
      units.push({
        id: `exam__${exam.id}`,
        sourceType: 'exam_prep',
        title: `Exam Revision: ${exam.title}`,
        category: 'study',
        durationMinutes: Math.min(blockMax, exam.available_daily_minutes),
        deadlineMs: examMs,
        score: 32 / daysLeft + 15,
        linkedExamId: exam.id,
        linkedSubjectId: exam.subject_id || null,
        description: exam.syllabus_summary || 'Targeted exam review',
      });
    }
  }

  // Pending club tasks without an active calendar event
  for (const ct of clubTasks) {
    if (ct.status === 'completed') continue;
    const hasEvent = anchoredEvents.some((e) => e.linked_club_task_id === ct.id);
    if (!hasEvent) {
      const dur = Math.max(
        30,
        Math.round((new Date(ct.end_time).getTime() - new Date(ct.start_time).getTime()) / 60000)
      );
      units.push({
        id: `club__${ct.id}`,
        sourceType: 'club_task',
        title: `${ct.club_name ? `${ct.club_name}: ` : ''}${ct.title}`,
        category: 'club',
        durationMinutes: Math.min(120, dur),
        deadlineMs: new Date(ct.end_time).getTime(),
        score: PRIORITY_WEIGHT[ct.priority] + 10,
        linkedClubTaskId: ct.id,
        description: ct.notes || 'Club responsibility',
      });
    }
  }

  // Default deterministic sort by score desc, then earlier deadline
  units.sort((a, b) => b.score - a.score || a.deadlineMs - b.deadlineMs);

  // 4. Optional AI prioritization ordering when runtime AI is configured
  let mode: 'live_ai' | 'rule_fallback' = 'rule_fallback';
  let provider = 'deterministic-scheduler-v1';
  let rationale =
    'Scheduled deterministically by deadline urgency, task priority, weak exam topics, and preferred study hours with zero overlaps.';

  if (units.length > 1) {
    const aiRes = await callStructuredAI({
      systemPrompt:
        'You are CampusPilot AI Scheduling Strategist. Return JSON { "ordered_ids": string[], "rationale": string } ordering the given study/task IDs for optimal student productivity without dropping any ID.',
      userPrompt: JSON.stringify({
        tasks: units.map((u) => ({
          id: u.id,
          title: u.title,
          minutes: u.durationMinutes,
          deadline: new Date(u.deadlineMs).toISOString(),
          heuristic_score: Number(u.score.toFixed(1)),
        })),
        preferred_study_window: `${preferences.preferred_study_start}-${preferences.preferred_study_end}`,
      }),
      schema: AIOrderSchema,
      maxTokens: 700,
    });

    if (aiRes.ok) {
      mode = 'live_ai';
      provider = `${aiRes.provider}:${aiRes.model}`;
      rationale = aiRes.data.rationale;
      const rank = new Map(aiRes.data.ordered_ids.map((id, idx) => [id, idx]));
      units.sort(
        (a, b) =>
          (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999) || b.score - a.score
      );
    }
  }

  // 5. Deterministic placement engine: slot each unit before its deadline without any overlap
  const scheduledEvents: CalendarEvent[] = [...anchoredEvents];
  const unscheduledTasks: UnscheduledTask[] = [];
  const breakGapMs = preferences.break_duration_min * 60000;

  // Sort slots: prefer slots matching preferred study hours when deadlines allow, chronologically
  for (const unit of units) {
    const reqMs = unit.durationMinutes * 60000;
    const candidateSlots = daySlots
      .filter((s) => s.end.getTime() - s.start.getTime() >= reqMs)
      .filter((s) => s.start.getTime() + reqMs <= Math.max(unit.deadlineMs, nowMs + 86400000 * 7))
      .sort((a, b) => {
        // Place urgent tasks (< 48h) earliest; otherwise favor preferred study slots first
        const isUrgent = unit.deadlineMs - nowMs < 48 * 3600000;
        if (!isUrgent && a.isPreferredStudy !== b.isPreferredStudy) {
          return a.isPreferredStudy ? -1 : 1;
        }
        return a.start.getTime() - b.start.getTime();
      });

    // Enforce deadline strictly if deadline is within this week and in the future
    const strictSlot = candidateSlots.find(
      (s) => s.start.getTime() + reqMs <= unit.deadlineMs || unit.deadlineMs < nowMs
    );
    const chosenSlot = strictSlot;

    if (!chosenSlot) {
      unscheduledTasks.push({
        id: unit.id,
        title: unit.title,
        type: unit.sourceType,
        remaining_minutes: unit.durationMinutes,
        deadline: new Date(unit.deadlineMs).toISOString(),
        reason:
          unit.deadlineMs < nowMs
            ? 'Deadline has already passed; needs manual override or extension.'
            : 'No conflict-free study slot available before the deadline within wake/sleep hours.',
      });
      continue;
    }

    const evStart = new Date(chosenSlot.start);
    const evEnd = new Date(evStart.getTime() + reqMs);
    const newEvent: CalendarEvent = {
      id: uuid(),
      user_id: userId,
      title: unit.title,
      category: unit.category,
      start_time: evStart.toISOString(),
      end_time: evEnd.toISOString(),
      location: unit.category === 'study' ? 'Study Desk / Library' : '',
      description: unit.description,
      is_locked: false,
      is_completed: false,
      is_recurring: false,
      linked_assignment_id: unit.linkedAssignmentId || null,
      linked_exam_id: unit.linkedExamId || null,
      linked_club_task_id: unit.linkedClubTaskId || null,
      linked_subject_id: unit.linkedSubjectId || null,
      source: 'ai_planner',
      created_at: nowIso,
      updated_at: nowIso,
    };

    scheduledEvents.push(newEvent);
    // Reserve break buffer after each placed study block
    daySlots = subtractBusyInterval(
      daySlots,
      evStart,
      new Date(evEnd.getTime() + breakGapMs)
    );
  }

  scheduledEvents.sort(
    (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
  );

  const conflicts = detectScheduleConflicts({
    events: scheduledEvents,
    assignments,
    exams,
    preferences,
  });

  return {
    events: scheduledEvents,
    unscheduledTasks,
    conflicts,
    rationale,
    mode,
    provider,
  };
}

export async function replanMyWeek(params: {
  userId: string;
  preferences: UserPreferences;
  timetable: TimetableEntry[];
  assignments: Assignment[];
  exams: Exam[];
  examTopics: ExamTopic[];
  clubTasks: ClubTask[];
  existingEvents: CalendarEvent[];
  studySessions: StudySession[];
}): Promise<{
  originalEvents: CalendarEvent[];
  proposedEvents: CalendarEvent[];
  unscheduledTasks: UnscheduledTask[];
  changes: string[];
  mode: 'live_ai' | 'rule_fallback';
}> {
  const {
    userId,
    preferences,
    timetable,
    assignments,
    exams,
    examTopics,
    clubTasks,
    existingEvents,
    studySessions,
  } = params;

  const now = new Date();
  const missedSessions = studySessions.filter((s) => s.status === 'missed');
  const unfinishedAssignments = assignments.filter(
    (a) => a.status === 'overdue' || a.status === 'pending' || a.status === 'in_progress'
  );

  // Preserve locked/fixed/completed events, keep future manually-added commitments
  // (manual, smart_inbox, club, exam_planner), and drop past uncompleted AI study blocks
  // so missed work gets cleanly redistributed.
  const preservedEvents = existingEvents.filter((ev) => {
    if (ev.is_locked || ev.is_completed || ev.category === 'class' || ev.category === 'exam') {
      return true;
    }
    const isPastUncompleted =
      new Date(ev.end_time).getTime() < now.getTime() && !ev.is_completed;
    if (isPastUncompleted) {
      return false;
    }
    // Future flexible blocks that were AI-generated get re-optimized; anything a human
    // or the Smart Inbox explicitly added is treated as a fixed commitment.
    return ev.source !== 'ai_planner' && ev.source !== 'reschedule';
  });

  const plan = await generateWeeklySchedule({
    userId,
    weekStart: now,
    preferences,
    timetable,
    assignments: unfinishedAssignments,
    exams,
    examTopics,
    clubTasks,
    existingEvents: preservedEvents,
    preserveExistingFlexible: true,
  });

  // Mark rescheduled events with source: 'reschedule'
  const proposedEvents = plan.events.map((ev) =>
    ev.source === 'ai_planner' ? { ...ev, source: 'reschedule' as const } : ev
  );

  const changes: string[] = [];
  if (missedSessions.length > 0) {
    changes.push(
      `Recovered ${missedSessions.length} missed study session(s): ${missedSessions
        .map((m) => m.title)
        .join(', ')}.`
    );
  }
  const lockedCount = existingEvents.filter((e) => e.is_locked || e.category === 'class').length;
  changes.push(`Preserved ${lockedCount} locked/fixed class & exam commitment(s).`);
  changes.push(
    `Redistributed ${proposedEvents.filter((e) => e.source === 'reschedule').length} flexible study/prep block(s) into conflict-free slots.`
  );
  if (plan.unscheduledTasks.length > 0) {
    changes.push(
      `Flagged ${plan.unscheduledTasks.length} task(s) that could not fit before their deadline (listed in Unscheduled Tasks).`
    );
  }

  return {
    originalEvents: existingEvents,
    proposedEvents,
    unscheduledTasks: plan.unscheduledTasks,
    changes,
    mode: plan.mode,
  };
}

export function buildExamPreparationPlan(params: {
  userId: string;
  exam: Exam;
  topics: ExamTopic[];
  preferences: UserPreferences;
  existingEvents: CalendarEvent[];
}): {
  sessions: StudySession[];
  events: CalendarEvent[];
  summary: string;
} {
  const { userId, exam, topics, preferences, existingEvents } = params;
  const now = new Date();
  const examDate = new Date(exam.exam_date);
  const daysAvailable = Math.max(
    1,
    Math.floor((examDate.getTime() - now.getTime()) / 86400000)
  );

  // Prioritize weak topics and hard difficulty first
  const orderedTopics = [...topics]
    .filter((t) => t.status !== 'mastered')
    .sort((a, b) => {
      if (a.is_weak !== b.is_weak) return a.is_weak ? -1 : 1;
      const diffScore = { hard: 3, medium: 2, easy: 1 };
      return diffScore[b.difficulty] - diffScore[a.difficulty];
    });

  const sessions: StudySession[] = [];
  const events: CalendarEvent[] = [];
  const dailyMins = Math.min(exam.available_daily_minutes, 150);
  const prefStartMin = parseHHMM(preferences.preferred_study_start);

  const itemsToSchedule: Array<{ title: string; topicId?: string; minutes: number; kind: string }> =
    orderedTopics.map((t) => ({
      title: `${exam.subject_name}: ${t.title}${t.is_weak ? ' (Weak Topic Focus)' : ''}`,
      topicId: t.id,
      minutes: Math.min(dailyMins, Math.max(35, t.estimated_minutes - t.completed_minutes)),
      kind: 'concept',
    }));

  // Append practice & mock test sessions before exam day
  itemsToSchedule.push({
    title: `${exam.subject_name}: Timed Practice & Past Paper Set`,
    minutes: Math.min(dailyMins, 75),
    kind: 'practice',
  });
  itemsToSchedule.push({
    title: `${exam.subject_name}: Full Mock Test & Final Formula Revision`,
    minutes: Math.min(dailyMins, 90),
    kind: 'mock',
  });

  const busy = existingEvents.map((e) => ({
    start: new Date(e.start_time).getTime(),
    end: new Date(e.end_time).getTime(),
  }));

  itemsToSchedule.forEach((item, idx) => {
    const dayOffset = Math.min(daysAvailable - 1, Math.floor((idx * daysAvailable) / itemsToSchedule.length));
    const targetDate = new Date(now);
    targetDate.setDate(targetDate.getDate() + dayOffset + (dayOffset === 0 && now.getHours() >= 21 ? 1 : 0));

    // Find non-overlapping window near preferred study start
    let startMin = prefStartMin;
    while (startMin + item.minutes <= parseHHMM(preferences.sleep_time)) {
      const s = setMinutesOnDate(targetDate, startMin);
      const e = new Date(s.getTime() + item.minutes * 60000);
      const overlaps = busy.some((b) => s.getTime() < b.end && b.start < e.getTime());
      if (!overlaps && e.getTime() < examDate.getTime()) {
        busy.push({ start: s.getTime(), end: e.getTime() });
        sessions.push({
          id: uuid(),
          user_id: userId,
          title: item.title,
          subject_id: exam.subject_id || null,
          subject_name: exam.subject_name,
          exam_topic_id: item.topicId || null,
          planned_start: s.toISOString(),
          planned_end: e.toISOString(),
          actual_minutes: 0,
          status: 'scheduled',
          notes: `Auto-planned for ${exam.title}`,
          created_at: now.toISOString(),
        });
        events.push({
          id: uuid(),
          user_id: userId,
          title: item.title,
          category: 'study',
          start_time: s.toISOString(),
          end_time: e.toISOString(),
          location: 'Exam Prep Desk',
          description: `${exam.title} preparation (${item.kind})`,
          is_locked: false,
          is_completed: false,
          is_recurring: false,
          linked_exam_id: exam.id,
          linked_subject_id: exam.subject_id || null,
          source: 'exam_planner',
          created_at: now.toISOString(),
          updated_at: now.toISOString(),
        });
        break;
      }
      startMin += 30;
    }
  });

  return {
    sessions,
    events,
    summary: `Distributed ${orderedTopics.length} syllabus topic(s) plus practice & mock test sessions across ${daysAvailable} day(s) before ${exam.title}.`,
  };
}
