import { Router } from 'express';
import multer from 'multer';
import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import {
  AssignmentSchema,
  CalendarEventSchema,
  ClubSchema,
  ClubTaskSchema,
  ExamSchema,
  ExamTopicSchema,
  FocusSessionSchema,
  SubjectSchema,
  TimetableEntrySchema,
  UserPreferencesSchema,
} from '@campuspilot/shared';
import { env } from '../config/env.js';
import { dataStore } from '../db/store.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { computeDashboardAndAnalytics } from '../services/analyticsEngine.js';
import { generateCampusAssistantReply } from '../services/assistantEngine.js';
import { calculateSubjectAttendance } from '../services/attendanceEngine.js';
import {
  analyzeWorkloadAndBurnout,
  detectScheduleConflicts,
  findFreeSlotForEvent,
} from '../services/conflictEngine.js';
import { generateICSCalendar } from '../services/icsExport.js';
import {
  buildExamPreparationPlan,
  generateWeeklySchedule,
  replanMyWeek,
} from '../services/schedulingEngine.js';
import { parseSmartInboxMessage } from '../services/smartInboxEngine.js';
import { extractTimetableFromFileOrText } from '../services/timetableScanner.js';

const router = Router();
router.use(requireAuth);

const aiRateLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.aiRateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI rate limit exceeded. Please wait a moment and try again.' },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/pdf',
      'text/plain',
      'text/csv',
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Upload PNG, JPEG, WebP, PDF, or TXT.'));
    }
  },
});

// =========================================================================
// DASHBOARD & ANALYTICS
// =========================================================================

router.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  const computed = computeDashboardAndAnalytics(ds);
  res.json({
    profile: ds.profile,
    preferences: ds.preferences,
    subjects: ds.subjects,
    clubs: ds.clubs,
    notifications: ds.notifications,
    ...computed,
  });
});

// =========================================================================
// ASSIGNMENTS CRUD
// =========================================================================

router.get('/assignments', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  const nowMs = Date.now();
  const list = ds.assignments.map((a) =>
    a.status !== 'completed' && new Date(a.deadline).getTime() < nowMs
      ? { ...a, status: 'overdue' as const }
      : a
  );
  res.json({ assignments: list });
});

router.post('/assignments', async (req: AuthenticatedRequest, res) => {
  const schema = AssignmentSchema.omit({
    id: true,
    user_id: true,
    created_at: true,
    updated_at: true,
  }).partial({ status: true, priority: true, estimated_minutes: true, description: true, source: true });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid assignment data' });
    return;
  }
  const now = new Date().toISOString();
  const record = AssignmentSchema.parse({
    ...parsed.data,
    id: uuid(),
    user_id: req.userId!,
    created_at: now,
    updated_at: now,
  });
  await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.assignments.push(record);
  });
  await dataStore.upsertSupabaseRecord(req.userId!, 'assignments', record);
  res.status(201).json({ assignment: record });
});

router.patch('/assignments/:id', async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const ds = await dataStore.getUserDataset(req.userId!);
  const existing = ds.assignments.find((a) => a.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Assignment not found' });
    return;
  }

  const updateSchema = AssignmentSchema.partial().omit({ id: true, user_id: true, created_at: true });
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload' });
    return;
  }

  const now = new Date().toISOString();
  const updated = {
    ...existing,
    ...parsed.data,
    completed_at:
      parsed.data.status === 'completed'
        ? existing.completed_at || now
        : parsed.data.status
          ? null
          : existing.completed_at,
    updated_at: now,
  };

  await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.assignments = draft.assignments.map((a) => (a.id === id ? updated : a));
  });
  await dataStore.upsertSupabaseRecord(req.userId!, 'assignments', updated);
  res.json({ assignment: updated });
});

router.delete('/assignments/:id', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.assignments = ds.assignments.filter((a) => a.id !== id);
  });
  await dataStore.deleteSupabaseRecord(req.userId!, 'assignments', id);
  res.json({ deleted: true });
});

// =========================================================================
// CALENDAR EVENTS + ICS EXPORT + CONFLICT DETECTION
// =========================================================================

router.get('/events', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  const conflicts = detectScheduleConflicts({
    events: ds.calendarEvents,
    assignments: ds.assignments,
    exams: ds.exams,
    preferences: ds.preferences,
  });
  const burnout = analyzeWorkloadAndBurnout({
    events: ds.calendarEvents,
    assignments: ds.assignments,
    preferences: ds.preferences,
  });
  res.json({ events: ds.calendarEvents, conflicts, burnout });
});

router.post('/events', async (req: AuthenticatedRequest, res) => {
  const schema = CalendarEventSchema.omit({
    id: true,
    user_id: true,
    created_at: true,
    updated_at: true,
  }).partial({
    location: true,
    description: true,
    is_locked: true,
    is_completed: true,
    is_recurring: true,
    source: true,
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid event data' });
    return;
  }
  if (new Date(parsed.data.end_time) <= new Date(parsed.data.start_time)) {
    res.status(400).json({ error: 'End time must be after start time.' });
    return;
  }

  const now = new Date().toISOString();
  const record = CalendarEventSchema.parse({
    ...parsed.data,
    id: uuid(),
    user_id: req.userId!,
    created_at: now,
    updated_at: now,
  });

  const ds = await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.calendarEvents.push(record);
  });
  await dataStore.upsertSupabaseRecord(req.userId!, 'calendar_events', record);
  const conflicts = detectScheduleConflicts({
    events: ds.calendarEvents,
    assignments: ds.assignments,
    exams: ds.exams,
    preferences: ds.preferences,
  });
  res.status(201).json({ event: record, conflicts });
});

router.patch('/events/:id', async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const ds = await dataStore.getUserDataset(req.userId!);
  const existing = ds.calendarEvents.find((e) => e.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }

  const parsed = CalendarEventSchema.partial()
    .omit({ id: true, user_id: true, created_at: true })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid event update' });
    return;
  }

  const updated = {
    ...existing,
    ...parsed.data,
    updated_at: new Date().toISOString(),
  };

  if (new Date(updated.end_time) <= new Date(updated.start_time)) {
    res.status(400).json({ error: 'End time must be after start time.' });
    return;
  }

  const nextDs = await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.calendarEvents = draft.calendarEvents.map((e) => (e.id === id ? updated : e));
    // Auto-update exam topic or assignment progress if linked event is completed
    if (parsed.data.is_completed && updated.linked_assignment_id) {
      draft.assignments = draft.assignments.map((a) =>
        a.id === updated.linked_assignment_id
          ? { ...a, status: 'completed', completed_at: new Date().toISOString() }
          : a
      );
    }
  });
  await dataStore.upsertSupabaseRecord(req.userId!, 'calendar_events', updated);

  const conflicts = detectScheduleConflicts({
    events: nextDs.calendarEvents,
    assignments: nextDs.assignments,
    exams: nextDs.exams,
    preferences: nextDs.preferences,
  });
  res.json({ event: updated, conflicts });
});

router.delete('/events/:id', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.calendarEvents = ds.calendarEvents.filter((e) => e.id !== id);
  });
  await dataStore.deleteSupabaseRecord(req.userId!, 'calendar_events', id);
  res.json({ deleted: true });
});

router.get('/events/export.ics', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  const ics = generateICSCalendar(ds.calendarEvents, `${ds.profile.full_name} - CampusPilot AI`);
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="campuspilot-schedule.ics"');
  res.send(ics);
});

// =========================================================================
// AI WEEKLY PLANNER, CONFLICT RESOLUTION & DYNAMIC RESCHEDULING
// =========================================================================

router.post('/planner/generate', aiRateLimiter, async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  const weekStart = req.body?.weekStart ? new Date(req.body.weekStart) : new Date();

  const plan = await generateWeeklySchedule({
    userId: req.userId!,
    weekStart,
    preferences: ds.preferences,
    timetable: ds.timetable,
    assignments: ds.assignments,
    exams: ds.exams,
    examTopics: ds.examTopics,
    clubTasks: ds.clubTasks,
    existingEvents: ds.calendarEvents,
  });

  if (req.body?.apply !== false) {
    await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.calendarEvents = plan.events;
    });
  }

  res.json(plan);
});

router.post('/planner/replan', aiRateLimiter, async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  const apply = Boolean(req.body?.apply);
  const customProposed = Array.isArray(req.body?.proposedEvents) ? req.body.proposedEvents : null;

  if (apply && customProposed) {
    const validated = z.array(CalendarEventSchema).safeParse(customProposed);
    if (!validated.success) {
      res.status(400).json({ error: 'Invalid proposed schedule payload.' });
      return;
    }
    await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.calendarEvents = validated.data;
      draft.studySessions = draft.studySessions.map((s) =>
        s.status === 'missed' ? { ...s, status: 'rescheduled' } : s
      );
      draft.assignments = draft.assignments.map((a) =>
        a.status === 'overdue' ? { ...a, status: 'in_progress' } : a
      );
    });
    const refreshed = await dataStore.getUserDataset(req.userId!);
    res.json({
      applied: true,
      events: refreshed.calendarEvents,
      conflicts: detectScheduleConflicts({
        events: refreshed.calendarEvents,
        assignments: refreshed.assignments,
        exams: refreshed.exams,
        preferences: refreshed.preferences,
      }),
    });
    return;
  }

  const proposal = await replanMyWeek({
    userId: req.userId!,
    preferences: ds.preferences,
    timetable: ds.timetable,
    assignments: ds.assignments,
    exams: ds.exams,
    examTopics: ds.examTopics,
    clubTasks: ds.clubTasks,
    existingEvents: ds.calendarEvents,
    studySessions: ds.studySessions,
  });

  res.json({ applied: false, ...proposal });
});

router.post('/conflicts/resolve', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    event_id: z.string(),
    proposed_start: z.string().optional(),
    proposed_end: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conflict resolution payload.' });
    return;
  }

  const ds = await dataStore.getUserDataset(req.userId!);
  const ev = ds.calendarEvents.find((e) => e.id === parsed.data.event_id);
  if (!ev) {
    res.status(404).json({ error: 'Target event not found.' });
    return;
  }

  let nextStart = parsed.data.proposed_start;
  let nextEnd = parsed.data.proposed_end;
  if (!nextStart || !nextEnd) {
    const slot = findFreeSlotForEvent(ev, ds.calendarEvents, ds.preferences);
    if (!slot) {
      res.status(409).json({ error: 'No conflict-free alternative slot found within the next 5 days.' });
      return;
    }
    nextStart = slot.start;
    nextEnd = slot.end;
  }

  const updatedEv = {
    ...ev,
    start_time: nextStart,
    end_time: nextEnd,
    updated_at: new Date().toISOString(),
  };

  const nextDs = await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.calendarEvents = draft.calendarEvents.map((e) => (e.id === ev.id ? updatedEv : e));
    if (updatedEv.linked_club_task_id) {
      draft.clubTasks = draft.clubTasks.map((ct) =>
        ct.id === updatedEv.linked_club_task_id
          ? { ...ct, start_time: nextStart!, end_time: nextEnd! }
          : ct
      );
    }
  });
  await dataStore.upsertSupabaseRecord(req.userId!, 'calendar_events', updatedEv);

  const conflicts = detectScheduleConflicts({
    events: nextDs.calendarEvents,
    assignments: nextDs.assignments,
    exams: nextDs.exams,
    preferences: nextDs.preferences,
  });

  res.json({ resolvedEvent: updatedEv, conflicts });
});

// =========================================================================
// SMART INBOX (AI MESSAGE-TO-TASK CONVERTER)
// =========================================================================

router.post('/smart-inbox/extract', aiRateLimiter, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ message: z.string().min(4).max(4000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please paste a message with at least 4 characters.' });
    return;
  }

  const ds = await dataStore.getUserDataset(req.userId!);
  const result = await parseSmartInboxMessage({
    rawMessage: parsed.data.message,
    timezone: ds.preferences.timezone,
    knownSubjects: ds.subjects.map((s) => s.name),
  });
  res.json(result);
});

router.post('/smart-inbox/confirm', async (req: AuthenticatedRequest, res) => {
  const itemSchema = z.object({
    title: z.string().min(1),
    kind: z.enum(['assignment', 'exam', 'meeting', 'event', 'task']),
    category: z.enum(['academic', 'exam', 'club', 'personal', 'break', 'study', 'class']),
    subject_name: z.string().default('General'),
    due_or_start: z.string().nullable(),
    end_time: z.string().nullable().optional(),
    estimated_minutes: z.number().int().min(15).max(600).default(60),
    priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
    location: z.string().default(''),
    notes: z.string().default(''),
  });

  const parsed = z.object({ items: z.array(itemSchema).min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid confirmed items payload.' });
    return;
  }

  const now = new Date().toISOString();
  const createdAssignments: unknown[] = [];
  const createdEvents: unknown[] = [];
  const createdExams: unknown[] = [];

  await dataStore.saveUserDataset(req.userId!, (ds) => {
    for (const item of parsed.data.items) {
      const startIso = item.due_or_start || new Date(Date.now() + 86400000).toISOString();
      const matchedSubj = ds.subjects.find(
        (s) =>
          s.name.toLowerCase().includes(item.subject_name.toLowerCase()) ||
          s.code.toLowerCase() === item.subject_name.toLowerCase()
      );

      if (item.kind === 'assignment' || item.kind === 'task') {
        const asgn = AssignmentSchema.parse({
          id: uuid(),
          user_id: req.userId!,
          subject_id: matchedSubj?.id || null,
          subject_name: matchedSubj?.name || item.subject_name,
          title: item.title,
          description: item.notes,
          deadline: startIso,
          estimated_minutes: item.estimated_minutes,
          priority: item.priority,
          status: 'pending',
          source: 'smart_inbox',
          created_at: now,
          updated_at: now,
        });
        ds.assignments.push(asgn);
        createdAssignments.push(asgn);
      } else if (item.kind === 'exam') {
        const exam = ExamSchema.parse({
          id: uuid(),
          user_id: req.userId!,
          subject_id: matchedSubj?.id || null,
          subject_name: matchedSubj?.name || item.subject_name,
          title: item.title,
          exam_date: startIso,
          venue: item.location,
          syllabus_summary: item.notes,
          available_daily_minutes: 90,
          difficulty: 'medium',
          created_at: now,
        });
        ds.exams.push(exam);
        createdExams.push(exam);

        const endIso =
          item.end_time || new Date(new Date(startIso).getTime() + 60 * 60000).toISOString();
        const ev = CalendarEventSchema.parse({
          id: uuid(),
          user_id: req.userId!,
          title: item.title,
          category: 'exam',
          start_time: startIso,
          end_time: endIso,
          location: item.location,
          description: item.notes,
          is_locked: true,
          linked_exam_id: exam.id,
          linked_subject_id: matchedSubj?.id || null,
          source: 'smart_inbox',
          created_at: now,
          updated_at: now,
        });
        ds.calendarEvents.push(ev);
        createdEvents.push(ev);
      } else {
        const endIso =
          item.end_time ||
          new Date(new Date(startIso).getTime() + item.estimated_minutes * 60000).toISOString();
        const ev = CalendarEventSchema.parse({
          id: uuid(),
          user_id: req.userId!,
          title: item.title,
          category: item.category,
          start_time: startIso,
          end_time: endIso,
          location: item.location,
          description: item.notes,
          source: 'smart_inbox',
          created_at: now,
          updated_at: now,
        });
        ds.calendarEvents.push(ev);
        createdEvents.push(ev);
      }
    }
  });

  res.status(201).json({
    savedCount: parsed.data.items.length,
    createdAssignments,
    createdEvents,
    createdExams,
  });
});

// =========================================================================
// TIMETABLE & SMART TIMETABLE SCANNER
// =========================================================================

router.get('/timetable', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  res.json({ timetable: ds.timetable });
});

router.post(
  '/timetable/scan',
  aiRateLimiter,
  upload.single('file'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const pastedText = typeof req.body?.text === 'string' ? req.body.text : undefined;
      if (!req.file && (!pastedText || pastedText.trim().length < 4)) {
        res.status(400).json({
          error: 'Upload a timetable image/PDF or paste timetable text to scan.',
        });
        return;
      }
      const result = await extractTimetableFromFileOrText({
        fileBuffer: req.file?.buffer,
        mimeType: req.file?.mimetype,
        originalName: req.file?.originalname,
        pastedText,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to extract timetable from upload.',
      });
    }
  }
);

router.post('/timetable/confirm', async (req: AuthenticatedRequest, res) => {
  const rowSchema = TimetableEntrySchema.omit({
    id: true,
    user_id: true,
    created_at: true,
  }).partial({ subject_id: true, classroom: true, faculty_name: true, is_recurring: true });

  const parsed = z.object({ rows: z.array(rowSchema).min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid timetable rows' });
    return;
  }

  const now = new Date().toISOString();
  const savedRows: unknown[] = [];

  await dataStore.saveUserDataset(req.userId!, (ds) => {
    for (const row of parsed.data.rows) {
      let subj = ds.subjects.find(
        (s) => s.name.toLowerCase() === row.subject_name.toLowerCase()
      );
      if (!subj) {
        subj = SubjectSchema.parse({
          id: uuid(),
          user_id: req.userId!,
          name: row.subject_name,
          faculty_name: row.faculty_name || '',
          created_at: now,
        });
        ds.subjects.push(subj);
      }

      const entry = TimetableEntrySchema.parse({
        ...row,
        id: uuid(),
        user_id: req.userId!,
        subject_id: subj.id,
        is_recurring: true,
        created_at: now,
      });
      ds.timetable.push(entry);
      savedRows.push(entry);
    }
  });

  // Also regenerate class blocks in current week
  const refreshed = await dataStore.getUserDataset(req.userId!);
  const schedule = await generateWeeklySchedule({
    userId: req.userId!,
    weekStart: new Date(),
    preferences: refreshed.preferences,
    timetable: refreshed.timetable,
    assignments: refreshed.assignments,
    exams: refreshed.exams,
    examTopics: refreshed.examTopics,
    clubTasks: refreshed.clubTasks,
    existingEvents: refreshed.calendarEvents,
    preserveExistingFlexible: true,
  });
  await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.calendarEvents = schedule.events;
  });

  res.status(201).json({ savedRows, calendarEvents: schedule.events });
});

router.delete('/timetable/:id', async (req: AuthenticatedRequest, res) => {
  await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.timetable = ds.timetable.filter((t) => t.id !== req.params.id);
  });
  res.json({ deleted: true });
});

// =========================================================================
// EXAMINATION PREPARATION PLANNER
// =========================================================================

router.get('/exams', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  res.json({ exams: ds.exams, topics: ds.examTopics });
});

router.post('/exams', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    subject_name: z.string().min(1),
    title: z.string().min(1),
    exam_date: z.string(),
    venue: z.string().default(''),
    syllabus_summary: z.string().default(''),
    available_daily_minutes: z.number().int().min(30).max(600).default(90),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
    topics: z
      .array(
        z.object({
          title: z.string().min(1),
          chapter: z.string().default(''),
          difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
          is_weak: z.boolean().default(false),
          estimated_minutes: z.number().int().min(15).max(600).default(60),
        })
      )
      .default([]),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid exam payload' });
    return;
  }

  const now = new Date().toISOString();
  const ds = await dataStore.getUserDataset(req.userId!);
  const matchedSubj = ds.subjects.find(
    (s) => s.name.toLowerCase() === parsed.data.subject_name.toLowerCase()
  );

  const exam = ExamSchema.parse({
    id: uuid(),
    user_id: req.userId!,
    subject_id: matchedSubj?.id || null,
    subject_name: parsed.data.subject_name,
    title: parsed.data.title,
    exam_date: parsed.data.exam_date,
    venue: parsed.data.venue,
    syllabus_summary: parsed.data.syllabus_summary,
    available_daily_minutes: parsed.data.available_daily_minutes,
    difficulty: parsed.data.difficulty,
    created_at: now,
  });

  const topics = parsed.data.topics.map((t) =>
    ExamTopicSchema.parse({
      id: uuid(),
      exam_id: exam.id,
      user_id: req.userId!,
      ...t,
      status: 'not_started',
      completed_minutes: 0,
      created_at: now,
    })
  );

  await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.exams.push(exam);
    draft.examTopics.push(...topics);
    draft.calendarEvents.push(
      CalendarEventSchema.parse({
        id: uuid(),
        user_id: req.userId!,
        title: exam.title,
        category: 'exam',
        start_time: exam.exam_date,
        end_time: new Date(new Date(exam.exam_date).getTime() + 120 * 60000).toISOString(),
        location: exam.venue,
        description: exam.syllabus_summary,
        is_locked: true,
        linked_exam_id: exam.id,
        linked_subject_id: exam.subject_id,
        source: 'exam_planner',
        created_at: now,
        updated_at: now,
      })
    );
  });

  res.status(201).json({ exam, topics });
});

router.patch('/exam-topics/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = ExamTopicSchema.partial()
    .omit({ id: true, exam_id: true, user_id: true, created_at: true })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid topic update' });
    return;
  }
  let updatedTopic: unknown = null;
  await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.examTopics = ds.examTopics.map((t) => {
      if (t.id !== req.params.id) return t;
      updatedTopic = { ...t, ...parsed.data };
      return updatedTopic as typeof t;
    });
  });
  if (!updatedTopic) {
    res.status(404).json({ error: 'Exam topic not found' });
    return;
  }
  res.json({ topic: updatedTopic });
});

router.post('/exams/:id/generate-plan', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  const exam = ds.exams.find((e) => e.id === req.params.id);
  if (!exam) {
    res.status(404).json({ error: 'Exam not found' });
    return;
  }
  const topics = ds.examTopics.filter((t) => t.exam_id === exam.id);
  const plan = buildExamPreparationPlan({
    userId: req.userId!,
    exam,
    topics,
    preferences: ds.preferences,
    existingEvents: ds.calendarEvents,
  });

  await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.studySessions.push(...plan.sessions);
    draft.calendarEvents.push(...plan.events);
  });

  res.json(plan);
});

// =========================================================================
// CLUBS & EVENT MANAGEMENT
// =========================================================================

router.get('/clubs', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  const conflicts = detectScheduleConflicts({
    events: ds.calendarEvents,
    assignments: ds.assignments,
    exams: ds.exams,
    preferences: ds.preferences,
  }).filter((c) => c.type === 'class_club_clash' || c.type === 'exam_conflict' || c.type === 'overlapping_events');
  res.json({ clubs: ds.clubs, tasks: ds.clubTasks, conflicts });
});

router.post('/clubs', async (req: AuthenticatedRequest, res) => {
  const parsed = ClubSchema.omit({ id: true, user_id: true, created_at: true }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid club data' });
    return;
  }
  const club = ClubSchema.parse({
    ...parsed.data,
    id: uuid(),
    user_id: req.userId!,
    created_at: new Date().toISOString(),
  });
  await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.clubs.push(club);
  });
  res.status(201).json({ club });
});

router.post('/club-tasks', async (req: AuthenticatedRequest, res) => {
  const parsed = ClubTaskSchema.omit({ id: true, user_id: true, created_at: true }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid club task data' });
    return;
  }
  const now = new Date().toISOString();
  const ds = await dataStore.getUserDataset(req.userId!);
  const club = ds.clubs.find((c) => c.id === parsed.data.club_id);
  const task = ClubTaskSchema.parse({
    ...parsed.data,
    club_name: club?.name || parsed.data.club_name || 'Campus Club',
    id: uuid(),
    user_id: req.userId!,
    created_at: now,
  });

  const calEvent = CalendarEventSchema.parse({
    id: uuid(),
    user_id: req.userId!,
    title: `${task.club_name}: ${task.title}`,
    category: 'club',
    start_time: task.start_time,
    end_time: task.end_time,
    location: task.location,
    description: task.notes,
    linked_club_task_id: task.id,
    source: 'club',
    created_at: now,
    updated_at: now,
  });

  const nextDs = await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.clubTasks.push(task);
    draft.calendarEvents.push(calEvent);
  });

  const conflicts = detectScheduleConflicts({
    events: nextDs.calendarEvents,
    assignments: nextDs.assignments,
    exams: nextDs.exams,
    preferences: nextDs.preferences,
  });

  res.status(201).json({ task, event: calEvent, conflicts });
});

router.patch('/club-tasks/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = ClubTaskSchema.partial().omit({ id: true, user_id: true, created_at: true }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid club task update' });
    return;
  }
  let updated: unknown = null;
  await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.clubTasks = ds.clubTasks.map((ct) => {
      if (ct.id !== req.params.id) return ct;
      updated = { ...ct, ...parsed.data };
      return updated as typeof ct;
    });
  });
  if (!updated) {
    res.status(404).json({ error: 'Club task not found' });
    return;
  }
  res.json({ task: updated });
});

// =========================================================================
// ATTENDANCE TRACKER
// =========================================================================

router.get('/attendance', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  res.json({
    subjects: ds.subjects.map(calculateSubjectAttendance),
    records: ds.attendanceRecords.slice().reverse(),
  });
});

router.post('/attendance/mark', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    subject_id: z.string(),
    status: z.enum(['present', 'absent', 'cancelled']),
    date: z.string().optional(),
    notes: z.string().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid attendance payload' });
    return;
  }

  const now = new Date().toISOString();
  const dateStr = parsed.data.date || now.slice(0, 10);
  let targetSubjectFound = false;

  const ds = await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.subjects = draft.subjects.map((s) => {
      if (s.id !== parsed.data.subject_id) return s;
      targetSubjectFound = true;
      if (parsed.data.status === 'cancelled') return s;
      return {
        ...s,
        total_lectures: s.total_lectures + 1,
        attended_lectures:
          parsed.data.status === 'present' ? s.attended_lectures + 1 : s.attended_lectures,
      };
    });
    if (targetSubjectFound) {
      draft.attendanceRecords.push({
        id: uuid(),
        user_id: req.userId!,
        subject_id: parsed.data.subject_id,
        date: dateStr,
        status: parsed.data.status,
        notes: parsed.data.notes,
        created_at: now,
      });
    }
  });

  if (!targetSubjectFound) {
    res.status(404).json({ error: 'Subject not found' });
    return;
  }

  res.status(201).json({
    subjects: ds.subjects.map(calculateSubjectAttendance),
    records: ds.attendanceRecords.slice().reverse(),
  });
});

router.patch('/subjects/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = SubjectSchema.partial()
    .omit({ id: true, user_id: true, created_at: true })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid subject update' });
    return;
  }
  let found = false;
  const ds = await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.subjects = draft.subjects.map((s) => {
      if (s.id !== req.params.id) return s;
      found = true;
      return { ...s, ...parsed.data };
    });
  });
  if (!found) {
    res.status(404).json({ error: 'Subject not found' });
    return;
  }
  res.json({ subjects: ds.subjects.map(calculateSubjectAttendance) });
});

router.post('/subjects', async (req: AuthenticatedRequest, res) => {
  const parsed = SubjectSchema.omit({ id: true, user_id: true, created_at: true })
    .partial({
      code: true,
      color: true,
      faculty_name: true,
      required_attendance_pct: true,
      total_lectures: true,
      attended_lectures: true,
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid subject data' });
    return;
  }
  const subj = SubjectSchema.parse({
    ...parsed.data,
    id: uuid(),
    user_id: req.userId!,
    created_at: new Date().toISOString(),
  });
  await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.subjects.push(subj);
  });
  res.status(201).json({ subject: subj, insight: calculateSubjectAttendance(subj) });
});

// =========================================================================
// FOCUS MODE (POMODORO)
// =========================================================================

router.get('/focus', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  res.json({ sessions: ds.focusSessions.slice().reverse() });
});

router.post('/focus', async (req: AuthenticatedRequest, res) => {
  const schema = FocusSessionSchema.omit({ id: true, user_id: true });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid focus session' });
    return;
  }

  const record = FocusSessionSchema.parse({
    ...parsed.data,
    id: uuid(),
    user_id: req.userId!,
  });

  const ds = await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.focusSessions.push(record);
  });

  res.status(201).json({ session: record, sessions: ds.focusSessions.slice().reverse() });
});

// =========================================================================
// AI CAMPUS ASSISTANT
// =========================================================================

router.get('/assistant/history', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.getUserDataset(req.userId!);
  res.json({ messages: ds.aiConversations });
});

router.post('/assistant/chat', aiRateLimiter, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ message: z.string().min(1).max(1500) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a message.' });
    return;
  }

  const ds = await dataStore.getUserDataset(req.userId!);
  const reply = await generateCampusAssistantReply(ds, parsed.data.message);
  const now = new Date().toISOString();

  const userMsg = {
    id: uuid(),
    user_id: req.userId!,
    role: 'user' as const,
    content: parsed.data.message,
    provider_mode: reply.mode,
    created_at: now,
  };
  const assistantMsg = {
    id: uuid(),
    user_id: req.userId!,
    role: 'assistant' as const,
    content: reply.message,
    proposed_actions: reply.proposed_actions,
    provider_mode: reply.mode,
    created_at: new Date(Date.now() + 5).toISOString(),
  };

  await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.aiConversations.push(userMsg, assistantMsg);
  });

  res.json({
    userMessage: userMsg,
    assistantMessage: assistantMsg,
    provider: reply.provider,
    mode: reply.mode,
  });
});

router.post('/assistant/confirm-action', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    messageId: z.string(),
    actionId: z.string(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid action confirmation' });
    return;
  }

  const ds = await dataStore.getUserDataset(req.userId!);
  const msg = ds.aiConversations.find((m) => m.id === parsed.data.messageId);
  const action = msg?.proposed_actions?.find((a) => a.id === parsed.data.actionId);
  if (!action) {
    res.status(404).json({ error: 'Proposed action not found.' });
    return;
  }

  let outcomeSummary = '';
  if (action.action_type === 'reschedule_week') {
    const proposal = await replanMyWeek({
      userId: req.userId!,
      preferences: ds.preferences,
      timetable: ds.timetable,
      assignments: ds.assignments,
      exams: ds.exams,
      examTopics: ds.examTopics,
      clubTasks: ds.clubTasks,
      existingEvents: ds.calendarEvents,
      studySessions: ds.studySessions,
    });
    await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.calendarEvents = proposal.proposedEvents;
      draft.studySessions = draft.studySessions.map((s) =>
        s.status === 'missed' ? { ...s, status: 'rescheduled' } : s
      );
      draft.aiConversations = draft.aiConversations.map((m) =>
        m.id === parsed.data.messageId
          ? {
              ...m,
              proposed_actions: m.proposed_actions?.map((a) =>
                a.id === parsed.data.actionId ? { ...a, applied: true } : a
              ),
            }
          : m
      );
    });
    outcomeSummary = proposal.changes.join(' ');
  } else if (action.action_type === 'generate_exam_plan') {
    const examId = String(action.payload?.examId || '');
    const exam = ds.exams.find((e) => e.id === examId) || ds.exams[0];
    if (exam) {
      const topics = ds.examTopics.filter((t) => t.exam_id === exam.id);
      const plan = buildExamPreparationPlan({
        userId: req.userId!,
        exam,
        topics,
        preferences: ds.preferences,
        existingEvents: ds.calendarEvents,
      });
      await dataStore.saveUserDataset(req.userId!, (draft) => {
        draft.studySessions.push(...plan.sessions);
        draft.calendarEvents.push(...plan.events);
        draft.aiConversations = draft.aiConversations.map((m) =>
          m.id === parsed.data.messageId
            ? {
                ...m,
                proposed_actions: m.proposed_actions?.map((a) =>
                  a.id === parsed.data.actionId ? { ...a, applied: true } : a
                ),
              }
            : m
        );
      });
      outcomeSummary = plan.summary;
    }
  }

  res.json({ applied: true, summary: outcomeSummary });
});

// =========================================================================
// SETTINGS & PREFERENCES
// =========================================================================

router.patch('/preferences', async (req: AuthenticatedRequest, res) => {
  const parsed = UserPreferencesSchema.partial()
    .omit({ id: true, user_id: true, updated_at: true })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid preferences' });
    return;
  }

  const nextDs = await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.preferences = {
      ...ds.preferences,
      ...parsed.data,
      updated_at: new Date().toISOString(),
    };
  });
  await dataStore.upsertSupabaseRecord(req.userId!, 'user_preferences', nextDs.preferences);
  res.json({ preferences: nextDs.preferences });
});

router.patch('/profile', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    full_name: z.string().min(1).optional(),
    university: z.string().optional(),
    degree: z.string().optional(),
    semester: z.string().optional(),
    academic_goals: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update' });
    return;
  }

  const nextDs = await dataStore.saveUserDataset(req.userId!, (ds) => {
    ds.profile = {
      ...ds.profile,
      ...parsed.data,
      updated_at: new Date().toISOString(),
    };
  });
  await dataStore.upsertSupabaseRecord(req.userId!, 'profiles', nextDs.profile);
  res.json({ profile: nextDs.profile });
});

router.post('/notifications/read-all', async (req: AuthenticatedRequest, res) => {
  const ds = await dataStore.saveUserDataset(req.userId!, (draft) => {
    draft.notifications = draft.notifications.map((n) => ({ ...n, is_read: true }));
  });
  res.json({ notifications: ds.notifications });
});

export default router;
