import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import {
  AssignmentSchema,
  CalendarEventSchema,
  ClubSchema,
  ClubTaskSchema,
  ExamSchema,
  ExamTopicSchema,
  FocusSessionSchema,
  ProfileSchema,
  StudySessionSchema,
  SubjectSchema,
  UserPreferencesSchema,
} from '@campuspilot/shared';
import { UserDataset } from '../db/demoSeed.js';
import { dataStore } from '../db/store.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { calculateSubjectAttendance } from '../services/attendanceEngine.js';
import { detectScheduleConflicts } from '../services/conflictEngine.js';
import { generateICSCalendar } from '../services/icsExport.js';

const router = Router();
router.use(requireAuth);

function paramId(req: AuthenticatedRequest): string {
  const value = req.params.id;
  return Array.isArray(value) ? value[0] : String(value);
}

const AchievementSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  key: z.string().min(1),
  title: z.string().min(1),
  description: z.string().default(''),
  category: z.enum(['focus', 'academics', 'attendance', 'planning', 'consistency']).default('academics'),
  icon: z.string().default('trophy'),
  xp: z.number().int().min(0).default(50),
  unlocked_at: z.string(),
});
type Achievement = z.infer<typeof AchievementSchema>;

type DatasetWithAchievements = UserDataset & { achievements?: Achievement[] };

function computeDynamicAchievements(ds: DatasetWithAchievements): Achievement[] {
  const now = new Date().toISOString();
  const stored = Array.isArray(ds.achievements) ? ds.achievements : [];
  const byKey = new Map<string, Achievement>(stored.map((a) => [a.key, a]));

  const addIfMissing = (
    condition: boolean,
    key: string,
    title: string,
    description: string,
    category: Achievement['category'],
    icon: string,
    xp: number
  ) => {
    if (condition && !byKey.has(key)) {
      byKey.set(key, {
        id: `ach-${key}`,
        user_id: ds.profile.id,
        key,
        title,
        description,
        category,
        icon,
        xp,
        unlocked_at: now,
      });
    }
  };

  const completedAssignments = ds.assignments.filter((a) => a.status === 'completed').length;
  const completedFocus = ds.focusSessions.filter((f) => f.mode === 'focus' && f.completed);
  const totalFocusMins = completedFocus.reduce((s, f) => s + f.duration_minutes, 0);
  const attendanceStats = ds.subjects.map(calculateSubjectAttendance);
  const allAttendanceSafe =
    attendanceStats.length > 0 && attendanceStats.every((s) => s.status !== 'at_risk');

  addIfMissing(
    completedFocus.length >= 1,
    'first_focus_sprint',
    'Deep Work Initiated',
    'Completed your first Pomodoro focus session.',
    'focus',
    'flame',
    50
  );
  addIfMissing(
    totalFocusMins >= 90,
    'focus_90_club',
    '90-Minute Focus Streak',
    'Logged 90+ minutes of focused study.',
    'focus',
    'zap',
    100
  );
  addIfMissing(
    completedAssignments >= 1,
    'first_task_done',
    'Deadline Crusher',
    'Completed your first assignment on CampusPilot AI.',
    'academics',
    'check-circle',
    75
  );
  addIfMissing(
    ds.calendarEvents.length >= 4,
    'schedule_architect',
    'Schedule Architect',
    'Organized 4+ blocks on your weekly academic calendar.',
    'planning',
    'calendar',
    60
  );
  addIfMissing(
    allAttendanceSafe,
    'attendance_guardian',
    'Attendance Guardian',
    'All enrolled subjects are above their minimum attendance target.',
    'attendance',
    'shield',
    120
  );

  return Array.from(byKey.values());
}

// ============================================================================
// PROFILE
// ============================================================================

router.get('/profile', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    res.json({ profile: ds.profile });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load profile.' });
  }
});

async function updateProfile(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const updateSchema = ProfileSchema.partial().omit({
      id: true,
      email: true,
      is_demo: true,
      created_at: true,
      updated_at: true,
    });
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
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
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update profile.' });
  }
}

router.put('/profile', updateProfile);
router.patch('/profile', updateProfile);

// ============================================================================
// PREFERENCES
// ============================================================================

router.get('/preferences', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    res.json({ preferences: ds.preferences });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load preferences.' });
  }
});

async function updatePreferences(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const parsed = UserPreferencesSchema.partial()
      .omit({ id: true, user_id: true, updated_at: true })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid preferences payload.' });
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
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update preferences.' });
  }
}

router.put('/preferences', updatePreferences);
router.patch('/preferences', updatePreferences);

// ============================================================================
// SUBJECTS
// ============================================================================

router.get('/subjects', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    res.json({
      subjects: ds.subjects,
      insights: ds.subjects.map(calculateSubjectAttendance),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch subjects.' });
  }
});

router.post('/subjects', async (req: AuthenticatedRequest, res) => {
  try {
    const createSchema = SubjectSchema.omit({ id: true, user_id: true, created_at: true }).partial({
      code: true,
      color: true,
      faculty_name: true,
      required_attendance_pct: true,
      total_lectures: true,
      attended_lectures: true,
    });
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid subject data.' });
      return;
    }

    const subject = SubjectSchema.parse({
      ...parsed.data,
      id: uuid(),
      user_id: req.userId!,
      created_at: new Date().toISOString(),
    });
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.subjects.push(subject);
    });
    await dataStore.upsertSupabaseRecord(req.userId!, 'subjects', subject);
    res.status(201).json({ subject, insight: calculateSubjectAttendance(subject) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create subject.' });
  }
});

async function updateSubject(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const parsed = SubjectSchema.partial()
      .omit({ id: true, user_id: true, created_at: true })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid subject update.' });
      return;
    }

    const id = paramId(req);
    let updated: ReturnType<typeof SubjectSchema.parse> | null = null;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.subjects = ds.subjects.map((s) => {
        if (s.id !== id) return s;
        updated = { ...s, ...parsed.data };
        return updated;
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'subjects', updated);
    res.json({ subject: updated, insight: calculateSubjectAttendance(updated) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update subject.' });
  }
}

router.put('/subjects/:id', updateSubject);
router.patch('/subjects/:id', updateSubject);

router.delete('/subjects/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const id = paramId(req);
    let found = false;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      const before = ds.subjects.length;
      ds.subjects = ds.subjects.filter((s) => s.id !== id);
      found = ds.subjects.length < before;
    });
    if (!found) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    await dataStore.deleteSupabaseRecord(req.userId!, 'subjects', id);
    res.json({ deleted: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete subject.' });
  }
});

// ============================================================================
// ASSIGNMENTS
// ============================================================================

router.get('/assignments', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const nowMs = Date.now();
    const assignments = ds.assignments.map((a) =>
      a.status !== 'completed' && new Date(a.deadline).getTime() < nowMs
        ? { ...a, status: 'overdue' as const }
        : a
    );
    res.json({ assignments });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch assignments.' });
  }
});

router.post('/assignments', async (req: AuthenticatedRequest, res) => {
  try {
    const createSchema = AssignmentSchema.omit({
      id: true,
      user_id: true,
      created_at: true,
      updated_at: true,
    }).partial({
      subject_name: true,
      description: true,
      estimated_minutes: true,
      priority: true,
      status: true,
      source: true,
    });

    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid assignment data.' });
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
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create assignment.' });
  }
});

async function updateAssignment(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const id = paramId(req);
    const ds = await dataStore.getUserDataset(req.userId!);
    const existing = ds.assignments.find((a) => a.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }

    const updateSchema = AssignmentSchema.partial().omit({
      id: true,
      user_id: true,
      created_at: true,
    });
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid assignment update.' });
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
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update assignment.' });
  }
}

router.put('/assignments/:id', updateAssignment);
router.patch('/assignments/:id', updateAssignment);

router.delete('/assignments/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const id = paramId(req);
    let found = false;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      const before = ds.assignments.length;
      ds.assignments = ds.assignments.filter((a) => a.id !== id);
      found = ds.assignments.length < before;
    });
    if (!found) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }
    await dataStore.deleteSupabaseRecord(req.userId!, 'assignments', id);
    res.json({ deleted: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete assignment.' });
  }
});

// ============================================================================
// EXAMS
// ============================================================================

router.get('/exams', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    res.json({ exams: ds.exams, topics: ds.examTopics });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch exams.' });
  }
});

router.post('/exams', async (req: AuthenticatedRequest, res) => {
  try {
    const createSchema = z.object({
      subject_id: z.string().nullable().optional(),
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

    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid exam payload.' });
      return;
    }

    const now = new Date().toISOString();
    const ds = await dataStore.getUserDataset(req.userId!);
    const matchedSubj = ds.subjects.find(
      (s) =>
        s.id === parsed.data.subject_id ||
        s.name.toLowerCase() === parsed.data.subject_name.toLowerCase()
    );

    const exam = ExamSchema.parse({
      id: uuid(),
      user_id: req.userId!,
      subject_id: matchedSubj?.id || parsed.data.subject_id || null,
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

    const examEvent = CalendarEventSchema.parse({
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
    });

    await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.exams.push(exam);
      draft.examTopics.push(...topics);
      draft.calendarEvents.push(examEvent);
    });

    await dataStore.upsertSupabaseRecord(req.userId!, 'exams', exam);
    for (const topic of topics) {
      await dataStore.upsertSupabaseRecord(req.userId!, 'exam_topics', topic);
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'calendar_events', examEvent);

    res.status(201).json({ exam, topics });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create exam.' });
  }
});

async function updateExam(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const parsed = ExamSchema.partial()
      .omit({ id: true, user_id: true, created_at: true })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid exam update.' });
      return;
    }

    const id = paramId(req);
    let updated: ReturnType<typeof ExamSchema.parse> | null = null;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.exams = ds.exams.map((ex) => {
        if (ex.id !== id) return ex;
        updated = { ...ex, ...parsed.data };
        return updated;
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Exam not found.' });
      return;
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'exams', updated);
    res.json({ exam: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update exam.' });
  }
}

router.put('/exams/:id', updateExam);
router.patch('/exams/:id', updateExam);

router.delete('/exams/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const id = paramId(req);
    let found = false;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      const before = ds.exams.length;
      ds.exams = ds.exams.filter((ex) => ex.id !== id);
      found = ds.exams.length < before;
      if (found) {
        ds.examTopics = ds.examTopics.filter((t) => t.exam_id !== id);
        ds.calendarEvents = ds.calendarEvents.filter((e) => e.linked_exam_id !== id);
      }
    });
    if (!found) {
      res.status(404).json({ error: 'Exam not found.' });
      return;
    }
    await dataStore.deleteSupabaseRecord(req.userId!, 'exams', id);
    res.json({ deleted: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete exam.' });
  }
});

// ============================================================================
// EXAM TOPICS
// ============================================================================

router.get('/exam-topics', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const examId = typeof req.query.exam_id === 'string' ? req.query.exam_id : undefined;
    const topics = examId ? ds.examTopics.filter((t) => t.exam_id === examId) : ds.examTopics;
    res.json({ examTopics: topics, topics });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch exam topics.' });
  }
});

router.post('/exam-topics', async (req: AuthenticatedRequest, res) => {
  try {
    const createSchema = ExamTopicSchema.omit({
      id: true,
      user_id: true,
      created_at: true,
    }).partial({
      chapter: true,
      difficulty: true,
      status: true,
      is_weak: true,
      estimated_minutes: true,
      completed_minutes: true,
    });
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid exam topic payload.' });
      return;
    }

    const ds = await dataStore.getUserDataset(req.userId!);
    const examExists = ds.exams.some((ex) => ex.id === parsed.data.exam_id);
    if (!examExists) {
      res.status(404).json({ error: 'Referenced exam not found.' });
      return;
    }

    const topic = ExamTopicSchema.parse({
      ...parsed.data,
      id: uuid(),
      user_id: req.userId!,
      created_at: new Date().toISOString(),
    });
    await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.examTopics.push(topic);
    });
    await dataStore.upsertSupabaseRecord(req.userId!, 'exam_topics', topic);
    res.status(201).json({ examTopic: topic, topic });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create exam topic.' });
  }
});

async function updateExamTopic(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const parsed = ExamTopicSchema.partial()
      .omit({ id: true, exam_id: true, user_id: true, created_at: true })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid exam topic update.' });
      return;
    }

    const id = paramId(req);
    let updated: ReturnType<typeof ExamTopicSchema.parse> | null = null;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.examTopics = ds.examTopics.map((t) => {
        if (t.id !== id) return t;
        updated = { ...t, ...parsed.data };
        return updated;
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Exam topic not found.' });
      return;
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'exam_topics', updated);
    res.json({ examTopic: updated, topic: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update exam topic.' });
  }
}

router.put('/exam-topics/:id', updateExamTopic);
router.patch('/exam-topics/:id', updateExamTopic);

router.delete('/exam-topics/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const id = paramId(req);
    let found = false;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      const before = ds.examTopics.length;
      ds.examTopics = ds.examTopics.filter((t) => t.id !== id);
      found = ds.examTopics.length < before;
    });
    if (!found) {
      res.status(404).json({ error: 'Exam topic not found.' });
      return;
    }
    await dataStore.deleteSupabaseRecord(req.userId!, 'exam_topics', id);
    res.json({ deleted: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete exam topic.' });
  }
});

// ============================================================================
// CLUBS
// ============================================================================

router.get('/clubs', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const conflicts = detectScheduleConflicts({
      events: ds.calendarEvents,
      assignments: ds.assignments,
      exams: ds.exams,
      preferences: ds.preferences,
    }).filter((c) => c.type === 'class_club_clash' || c.type === 'exam_conflict' || c.type === 'overlapping_events');
    res.json({ clubs: ds.clubs, tasks: ds.clubTasks, conflicts });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch clubs.' });
  }
});

router.post('/clubs', async (req: AuthenticatedRequest, res) => {
  try {
    const createSchema = ClubSchema.omit({ id: true, user_id: true, created_at: true }).partial({
      role: true,
      color: true,
      description: true,
    });
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid club data.' });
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
    await dataStore.upsertSupabaseRecord(req.userId!, 'clubs', club);
    res.status(201).json({ club });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create club.' });
  }
});

async function updateClub(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const parsed = ClubSchema.partial()
      .omit({ id: true, user_id: true, created_at: true })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid club update.' });
      return;
    }

    const id = paramId(req);
    let updated: ReturnType<typeof ClubSchema.parse> | null = null;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.clubs = ds.clubs.map((c) => {
        if (c.id !== id) return c;
        updated = { ...c, ...parsed.data };
        return updated;
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Club not found.' });
      return;
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'clubs', updated);
    res.json({ club: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update club.' });
  }
}

router.put('/clubs/:id', updateClub);
router.patch('/clubs/:id', updateClub);

router.delete('/clubs/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const id = paramId(req);
    let found = false;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      const before = ds.clubs.length;
      ds.clubs = ds.clubs.filter((c) => c.id !== id);
      found = ds.clubs.length < before;
      if (found) {
        const removedTaskIds = new Set(ds.clubTasks.filter((t) => t.club_id === id).map((t) => t.id));
        ds.clubTasks = ds.clubTasks.filter((t) => t.club_id !== id);
        ds.calendarEvents = ds.calendarEvents.filter(
          (e) => !e.linked_club_task_id || !removedTaskIds.has(e.linked_club_task_id)
        );
      }
    });
    if (!found) {
      res.status(404).json({ error: 'Club not found.' });
      return;
    }
    await dataStore.deleteSupabaseRecord(req.userId!, 'clubs', id);
    res.json({ deleted: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete club.' });
  }
});

// ============================================================================
// CLUB TASKS
// ============================================================================

router.get('/club-tasks', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const clubId = typeof req.query.club_id === 'string' ? req.query.club_id : undefined;
    const clubTasks = clubId ? ds.clubTasks.filter((t) => t.club_id === clubId) : ds.clubTasks;
    res.json({ clubTasks, tasks: clubTasks });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch club tasks.' });
  }
});

router.post('/club-tasks', async (req: AuthenticatedRequest, res) => {
  try {
    const createSchema = ClubTaskSchema.omit({ id: true, user_id: true, created_at: true }).partial({
      club_name: true,
      task_type: true,
      location: true,
      priority: true,
      status: true,
      notes: true,
    });
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid club task data.' });
      return;
    }
    if (new Date(parsed.data.end_time) <= new Date(parsed.data.start_time)) {
      res.status(400).json({ error: 'End time must be after start time.' });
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

    await dataStore.upsertSupabaseRecord(req.userId!, 'club_tasks', task);
    await dataStore.upsertSupabaseRecord(req.userId!, 'calendar_events', calEvent);

    const conflicts = detectScheduleConflicts({
      events: nextDs.calendarEvents,
      assignments: nextDs.assignments,
      exams: nextDs.exams,
      preferences: nextDs.preferences,
    });

    res.status(201).json({ clubTask: task, task, event: calEvent, conflicts });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create club task.' });
  }
});

async function updateClubTask(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const parsed = ClubTaskSchema.partial()
      .omit({ id: true, user_id: true, created_at: true })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid club task update.' });
      return;
    }

    const id = paramId(req);
    let updated: ReturnType<typeof ClubTaskSchema.parse> | null = null;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.clubTasks = ds.clubTasks.map((ct) => {
        if (ct.id !== id) return ct;
        updated = { ...ct, ...parsed.data };
        return updated;
      });
      if (updated) {
        ds.calendarEvents = ds.calendarEvents.map((ev) =>
          ev.linked_club_task_id === updated!.id
            ? {
                ...ev,
                title: `${updated!.club_name}: ${updated!.title}`,
                start_time: updated!.start_time,
                end_time: updated!.end_time,
                location: updated!.location,
                is_completed: updated!.status === 'completed',
                updated_at: new Date().toISOString(),
              }
            : ev
        );
      }
    });

    if (!updated) {
      res.status(404).json({ error: 'Club task not found.' });
      return;
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'club_tasks', updated);
    res.json({ clubTask: updated, task: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update club task.' });
  }
}

router.put('/club-tasks/:id', updateClubTask);
router.patch('/club-tasks/:id', updateClubTask);

router.delete('/club-tasks/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const id = paramId(req);
    let found = false;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      const before = ds.clubTasks.length;
      ds.clubTasks = ds.clubTasks.filter((ct) => ct.id !== id);
      found = ds.clubTasks.length < before;
      if (found) {
        ds.calendarEvents = ds.calendarEvents.filter((e) => e.linked_club_task_id !== id);
      }
    });
    if (!found) {
      res.status(404).json({ error: 'Club task not found.' });
      return;
    }
    await dataStore.deleteSupabaseRecord(req.userId!, 'club_tasks', id);
    res.json({ deleted: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete club task.' });
  }
});

// ============================================================================
// CALENDAR EVENTS
// ============================================================================

router.get('/calendar-events', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    let events = ds.calendarEvents;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    if (category) {
      events = events.filter((e) => e.category === category);
    }
    const conflicts = detectScheduleConflicts({
      events: ds.calendarEvents,
      assignments: ds.assignments,
      exams: ds.exams,
      preferences: ds.preferences,
    });
    res.json({ events, calendarEvents: events, conflicts });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch calendar events.' });
  }
});

router.get('/calendar-events/export.ics', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const ics = generateICSCalendar(ds.calendarEvents, `${ds.profile.full_name} - CampusPilot AI`);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="campuspilot-schedule.ics"');
    res.send(ics);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to export calendar.' });
  }
});

router.post('/calendar-events', async (req: AuthenticatedRequest, res) => {
  try {
    const createSchema = CalendarEventSchema.omit({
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

    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid calendar event data.' });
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

    const nextDs = await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.calendarEvents.push(record);
    });
    await dataStore.upsertSupabaseRecord(req.userId!, 'calendar_events', record);

    const conflicts = detectScheduleConflicts({
      events: nextDs.calendarEvents,
      assignments: nextDs.assignments,
      exams: nextDs.exams,
      preferences: nextDs.preferences,
    });
    res.status(201).json({ event: record, calendarEvent: record, conflicts });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create calendar event.' });
  }
});

async function updateCalendarEvent(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const id = paramId(req);
    const ds = await dataStore.getUserDataset(req.userId!);
    const existing = ds.calendarEvents.find((e) => e.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Calendar event not found.' });
      return;
    }

    const parsed = CalendarEventSchema.partial()
      .omit({ id: true, user_id: true, created_at: true })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid calendar event update.' });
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
    res.json({ event: updated, calendarEvent: updated, conflicts });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update calendar event.' });
  }
}

router.put('/calendar-events/:id', updateCalendarEvent);
router.patch('/calendar-events/:id', updateCalendarEvent);

router.delete('/calendar-events/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const id = paramId(req);
    let found = false;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      const before = ds.calendarEvents.length;
      ds.calendarEvents = ds.calendarEvents.filter((e) => e.id !== id);
      found = ds.calendarEvents.length < before;
    });
    if (!found) {
      res.status(404).json({ error: 'Calendar event not found.' });
      return;
    }
    await dataStore.deleteSupabaseRecord(req.userId!, 'calendar_events', id);
    res.json({ deleted: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete calendar event.' });
  }
});

// ============================================================================
// STUDY SESSIONS
// ============================================================================

router.get('/study-sessions', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    res.json({ studySessions: ds.studySessions, sessions: ds.studySessions });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch study sessions.' });
  }
});

router.post('/study-sessions', async (req: AuthenticatedRequest, res) => {
  try {
    const createSchema = StudySessionSchema.omit({ id: true, user_id: true, created_at: true }).partial({
      subject_name: true,
      actual_minutes: true,
      status: true,
      notes: true,
    });
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid study session data.' });
      return;
    }
    if (new Date(parsed.data.planned_end) <= new Date(parsed.data.planned_start)) {
      res.status(400).json({ error: 'Planned end time must be after planned start time.' });
      return;
    }

    const session = StudySessionSchema.parse({
      ...parsed.data,
      id: uuid(),
      user_id: req.userId!,
      created_at: new Date().toISOString(),
    });
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.studySessions.push(session);
    });
    await dataStore.upsertSupabaseRecord(req.userId!, 'study_sessions', session);
    res.status(201).json({ studySession: session, session });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create study session.' });
  }
});

async function updateStudySession(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const parsed = StudySessionSchema.partial()
      .omit({ id: true, user_id: true, created_at: true })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid study session update.' });
      return;
    }

    const id = paramId(req);
    let updated: ReturnType<typeof StudySessionSchema.parse> | null = null;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.studySessions = ds.studySessions.map((s) => {
        if (s.id !== id) return s;
        updated = { ...s, ...parsed.data };
        return updated;
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Study session not found.' });
      return;
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'study_sessions', updated);
    res.json({ studySession: updated, session: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update study session.' });
  }
}

router.put('/study-sessions/:id', updateStudySession);
router.patch('/study-sessions/:id', updateStudySession);

router.delete('/study-sessions/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const id = paramId(req);
    let found = false;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      const before = ds.studySessions.length;
      ds.studySessions = ds.studySessions.filter((s) => s.id !== id);
      found = ds.studySessions.length < before;
    });
    if (!found) {
      res.status(404).json({ error: 'Study session not found.' });
      return;
    }
    await dataStore.deleteSupabaseRecord(req.userId!, 'study_sessions', id);
    res.json({ deleted: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete study session.' });
  }
});

// ============================================================================
// ATTENDANCE
// ============================================================================

router.get('/attendance', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const records = ds.attendanceRecords.slice().reverse();
    res.json({
      subjects: ds.subjects.map(calculateSubjectAttendance),
      records,
      attendance: records,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch attendance.' });
  }
});

router.post('/attendance', async (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      subject_id: z.string().min(1),
      status: z.enum(['present', 'absent', 'cancelled']),
      date: z.string().optional(),
      notes: z.string().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid attendance payload.' });
      return;
    }

    const now = new Date().toISOString();
    const dateStr = parsed.data.date || now.slice(0, 10);
    let targetSubjectFound = false;
    let updatedSubject: Record<string, unknown> | null = null;
    const newRecord = {
      id: uuid(),
      user_id: req.userId!,
      subject_id: parsed.data.subject_id,
      date: dateStr,
      status: parsed.data.status,
      notes: parsed.data.notes,
      created_at: now,
    };

    const ds = await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.subjects = draft.subjects.map((s) => {
        if (s.id !== parsed.data.subject_id) return s;
        targetSubjectFound = true;
        if (parsed.data.status === 'cancelled') {
          updatedSubject = s;
          return s;
        }
        const nextSubj = {
          ...s,
          total_lectures: s.total_lectures + 1,
          attended_lectures:
            parsed.data.status === 'present' ? s.attended_lectures + 1 : s.attended_lectures,
        };
        updatedSubject = nextSubj;
        return nextSubj;
      });
      if (targetSubjectFound) {
        draft.attendanceRecords.push(newRecord);
      }
    });

    if (!targetSubjectFound) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    if (updatedSubject) {
      await dataStore.upsertSupabaseRecord(req.userId!, 'subjects', updatedSubject);
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'attendance_records', newRecord);

    res.status(201).json({
      record: newRecord,
      subjects: ds.subjects.map(calculateSubjectAttendance),
      records: ds.attendanceRecords.slice().reverse(),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to record attendance.' });
  }
});

async function updateAttendance(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const schema = z.object({
      status: z.enum(['present', 'absent', 'cancelled']).optional(),
      date: z.string().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid attendance update.' });
      return;
    }

    const id = paramId(req);
    const ds = await dataStore.getUserDataset(req.userId!);
    const existing = ds.attendanceRecords.find((r) => r.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }

    const nextRecord = { ...existing, ...parsed.data };
    let updatedSubject: Record<string, unknown> | null = null;

    const nextDs = await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.attendanceRecords = draft.attendanceRecords.map((r) =>
        r.id === id ? nextRecord : r
      );

      if (parsed.data.status && parsed.data.status !== existing.status) {
        draft.subjects = draft.subjects.map((s) => {
          if (s.id !== existing.subject_id) return s;
          let totalDelta = 0;
          let attendedDelta = 0;
          if (existing.status !== 'cancelled') totalDelta -= 1;
          if (existing.status === 'present') attendedDelta -= 1;
          if (parsed.data.status !== 'cancelled') totalDelta += 1;
          if (parsed.data.status === 'present') attendedDelta += 1;
          const nextSubj = {
            ...s,
            total_lectures: Math.max(0, s.total_lectures + totalDelta),
            attended_lectures: Math.max(0, s.attended_lectures + attendedDelta),
          };
          updatedSubject = nextSubj;
          return nextSubj;
        });
      }
    });

    if (updatedSubject) {
      await dataStore.upsertSupabaseRecord(req.userId!, 'subjects', updatedSubject);
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'attendance_records', nextRecord);

    res.json({
      record: nextRecord,
      subjects: nextDs.subjects.map(calculateSubjectAttendance),
      records: nextDs.attendanceRecords.slice().reverse(),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update attendance.' });
  }
}

router.put('/attendance/:id', updateAttendance);
router.patch('/attendance/:id', updateAttendance);

router.delete('/attendance/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const id = paramId(req);
    const ds = await dataStore.getUserDataset(req.userId!);
    const existing = ds.attendanceRecords.find((r) => r.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }

    let updatedSubject: Record<string, unknown> | null = null;
    const nextDs = await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.attendanceRecords = draft.attendanceRecords.filter((r) => r.id !== id);
      draft.subjects = draft.subjects.map((s) => {
        if (s.id !== existing.subject_id || existing.status === 'cancelled') return s;
        const nextSubj = {
          ...s,
          total_lectures: Math.max(0, s.total_lectures - 1),
          attended_lectures:
            existing.status === 'present'
              ? Math.max(0, s.attended_lectures - 1)
              : s.attended_lectures,
        };
        updatedSubject = nextSubj;
        return nextSubj;
      });
    });

    if (updatedSubject) {
      await dataStore.upsertSupabaseRecord(req.userId!, 'subjects', updatedSubject);
    }
    await dataStore.deleteSupabaseRecord(req.userId!, 'attendance_records', id);

    res.json({
      deleted: true,
      id,
      subjects: nextDs.subjects.map(calculateSubjectAttendance),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete attendance.' });
  }
});

// ============================================================================
// FOCUS SESSIONS
// ============================================================================

router.get('/focus-sessions', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const sessions = ds.focusSessions.slice().reverse();
    res.json({ focusSessions: sessions, sessions });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch focus sessions.' });
  }
});

router.post('/focus-sessions', async (req: AuthenticatedRequest, res) => {
  try {
    const schema = FocusSessionSchema.omit({ id: true, user_id: true }).partial({
      subject_name: true,
      mode: true,
      completed: true,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid focus session data.' });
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
    await dataStore.upsertSupabaseRecord(req.userId!, 'focus_sessions', record);

    const sessions = ds.focusSessions.slice().reverse();
    res.status(201).json({ focusSession: record, session: record, sessions });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to log focus session.' });
  }
});

// ============================================================================
// NOTIFICATIONS
// ============================================================================

router.get('/notifications', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const unreadCount = ds.notifications.filter((n) => !n.is_read).length;
    res.json({ notifications: ds.notifications, unreadCount });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch notifications.' });
  }
});

router.put('/notifications', async (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      ids: z.array(z.string()).optional(),
      is_read: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notification update payload.' });
      return;
    }

    const targetIds = parsed.data.ids ? new Set(parsed.data.ids) : null;
    const nextDs = await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.notifications = ds.notifications.map((n) =>
        !targetIds || targetIds.has(n.id) ? { ...n, is_read: parsed.data.is_read } : n
      );
    });
    for (const notif of nextDs.notifications) {
      if (!targetIds || targetIds.has(notif.id)) {
        await dataStore.upsertSupabaseRecord(req.userId!, 'notifications', notif);
      }
    }

    const unreadCount = nextDs.notifications.filter((n) => !n.is_read).length;
    res.json({ notifications: nextDs.notifications, unreadCount });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update notifications.' });
  }
});

async function updateNotificationById(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const schema = z.object({ is_read: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'is_read boolean is required.' });
      return;
    }

    const id = paramId(req);
    let updated: UserDataset['notifications'][number] | null = null;
    await dataStore.saveUserDataset(req.userId!, (ds) => {
      ds.notifications = ds.notifications.map((n) => {
        if (n.id !== id) return n;
        updated = { ...n, is_read: parsed.data.is_read };
        return updated;
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    await dataStore.upsertSupabaseRecord(req.userId!, 'notifications', updated);
    res.json({ notification: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update notification.' });
  }
}

router.put('/notifications/:id', updateNotificationById);
router.patch('/notifications/:id', updateNotificationById);

// ============================================================================
// SMART DEADLINE REMINDERS
// ============================================================================

type ReminderUrgency = 'overdue' | 'critical' | 'soon' | 'upcoming';

function reminderUrgency(dueIso: string, nowMs: number): {
  hours_until: number;
  urgency: ReminderUrgency;
} {
  const hours = (new Date(dueIso).getTime() - nowMs) / 3600000;
  const rounded = Math.round(hours);
  if (hours < 0) return { hours_until: rounded, urgency: 'overdue' };
  if (hours < 24) return { hours_until: rounded, urgency: 'critical' };
  if (hours < 48) return { hours_until: rounded, urgency: 'soon' };
  return { hours_until: rounded, urgency: 'upcoming' };
}

function reminderMessage(urgency: ReminderUrgency, hoursUntil: number): string {
  if (urgency === 'overdue') {
    const absH = Math.max(1, Math.abs(hoursUntil));
    return absH < 24 ? `Overdue by ${absH}h` : `Overdue by ${Math.round(absH / 24)}d`;
  }
  if (urgency === 'critical') return `Due in ${Math.max(1, hoursUntil)}h`;
  if (urgency === 'soon') return `Due in ${Math.max(1, hoursUntil)}h`;
  return `Due in ${Math.max(1, Math.round(hoursUntil / 24))}d`;
}

router.get('/reminders', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const nowMs = Date.now();
    const reminders: Array<{
      id: string;
      kind: 'assignment' | 'exam' | 'club_task' | 'study_session';
      title: string;
      subject_name: string;
      due_at: string;
      status: string;
      priority: string;
      hours_until: number;
      urgency: ReminderUrgency;
      message: string;
    }> = [];

    for (const a of ds.assignments) {
      if (a.status === 'completed') continue;
      const { hours_until, urgency } = reminderUrgency(a.deadline, nowMs);
      reminders.push({
        id: `rem-asgn-${a.id}`,
        kind: 'assignment',
        title: a.title,
        subject_name: a.subject_name,
        due_at: a.deadline,
        status: a.status,
        priority: a.priority,
        hours_until,
        urgency,
        message: reminderMessage(urgency, hours_until),
      });
    }

    for (const ex of ds.exams) {
      const { hours_until, urgency } = reminderUrgency(ex.exam_date, nowMs);
      reminders.push({
        id: `rem-exam-${ex.id}`,
        kind: 'exam',
        title: ex.title,
        subject_name: ex.subject_name,
        due_at: ex.exam_date,
        status: 'scheduled',
        priority: 'high',
        hours_until,
        urgency,
        message: reminderMessage(urgency, hours_until),
      });
    }

    for (const ct of ds.clubTasks) {
      if (ct.status === 'completed') continue;
      const { hours_until, urgency } = reminderUrgency(ct.end_time, nowMs);
      reminders.push({
        id: `rem-club-${ct.id}`,
        kind: 'club_task',
        title: ct.title,
        subject_name: ct.club_name || 'Club',
        due_at: ct.end_time,
        status: ct.status,
        priority: ct.priority,
        hours_until,
        urgency,
        message: reminderMessage(urgency, hours_until),
      });
    }

    for (const ss of ds.studySessions) {
      if (ss.status !== 'missed') continue;
      const { hours_until, urgency } = reminderUrgency(ss.planned_end, nowMs);
      reminders.push({
        id: `rem-study-${ss.id}`,
        kind: 'study_session',
        title: ss.title,
        subject_name: ss.subject_name,
        due_at: ss.planned_end,
        status: ss.status,
        priority: 'high',
        hours_until,
        urgency,
        message: 'Missed session — ready to reschedule',
      });
    }

    reminders.sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
    res.json({ reminders: reminders.slice(0, 20) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load reminders.' });
  }
});

// ============================================================================
// ACHIEVEMENTS
// ============================================================================

router.get('/achievements', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = (await dataStore.getUserDataset(req.userId!)) as DatasetWithAchievements;
    const achievements = computeDynamicAchievements(ds);
    const totalXp = achievements.reduce((sum, a) => sum + a.xp, 0);
    res.json({
      achievements,
      unlockedCount: achievements.length,
      totalXp,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch achievements.' });
  }
});

router.post('/achievements', async (req: AuthenticatedRequest, res) => {
  try {
    const createSchema = AchievementSchema.omit({
      id: true,
      user_id: true,
      unlocked_at: true,
    }).partial({
      key: true,
      description: true,
      category: true,
      icon: true,
      xp: true,
    });
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid achievement payload.' });
      return;
    }

    const key =
      parsed.data.key ||
      parsed.data.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');

    let savedAchievement: Achievement | null = null;
    const nextDs = (await dataStore.saveUserDataset(req.userId!, (ds) => {
      const ext = ds as DatasetWithAchievements;
      if (!Array.isArray(ext.achievements)) {
        ext.achievements = [];
      }
      const existing = ext.achievements.find((a) => a.key === key);
      if (existing) {
        savedAchievement = existing;
        return;
      }
      savedAchievement = AchievementSchema.parse({
        ...parsed.data,
        key,
        id: uuid(),
        user_id: req.userId!,
        unlocked_at: new Date().toISOString(),
      });
      ext.achievements.push(savedAchievement);
    })) as DatasetWithAchievements;

    const all = computeDynamicAchievements(nextDs);
    res.status(201).json({
      achievement: savedAchievement,
      achievements: all,
      totalXp: all.reduce((sum, a) => sum + a.xp, 0),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to record achievement.' });
  }
});

export default router;
