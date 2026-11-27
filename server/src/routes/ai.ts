import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import { CalendarEventSchema, Priority } from '@campuspilot/shared';
import { env } from '../config/env.js';
import { UserDataset } from '../db/demoSeed.js';
import { dataStore } from '../db/store.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { callConversationalAI, sanitizeUntrustedText } from '../services/aiAdapter.js';
import { generateCampusAssistantReply } from '../services/assistantEngine.js';
import { calculateSubjectAttendance } from '../services/attendanceEngine.js';
import { analyzeWorkloadAndBurnout, detectScheduleConflicts } from '../services/conflictEngine.js';
import {
  buildExamPreparationPlan,
  generateWeeklySchedule,
  replanMyWeek,
} from '../services/schedulingEngine.js';
import { parseSmartInboxMessage } from '../services/smartInboxEngine.js';
import { extractTimetableFromFileOrText } from '../services/timetableScanner.js';

const router = Router();
router.use(requireAuth);

export const aiRateLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.aiRateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI rate limit exceeded. Please wait a moment and try again.' },
});

router.use(aiRateLimiter);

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
      cb(new Error('Unsupported file type. Upload PNG, JPEG, WebP, PDF, CSV, or TXT.'));
    }
  },
});

function buildStudentAIContext(ds: UserDataset): string {
  const now = Date.now();
  const pendingAssignments = ds.assignments
    .filter((a) => a.status !== 'completed')
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime());

  const attendance = ds.subjects.map(calculateSubjectAttendance);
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

  const todayEvents = ds.calendarEvents
    .filter((e) => new Date(e.start_time).toDateString() === new Date().toDateString())
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  const tomorrow = new Date(now + 86400000);
  const tomorrowEvents = ds.calendarEvents
    .filter((e) => new Date(e.start_time).toDateString() === tomorrow.toDateString())
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  return JSON.stringify({
    current_time: new Date().toISOString(),
    timezone: ds.preferences.timezone,
    degree: ds.profile.degree,
    semester: ds.profile.semester,
    wake_sleep: `${ds.preferences.wake_time}-${ds.preferences.sleep_time}`,
    preferred_study_window: `${ds.preferences.preferred_study_start}-${ds.preferences.preferred_study_end}`,
    today_events: todayEvents.map((e) => ({
      title: e.title,
      category: e.category,
      start: e.start_time,
      end: e.end_time,
    })),
    tomorrow_events: tomorrowEvents.map((e) => ({
      title: e.title,
      category: e.category,
      start: e.start_time,
      end: e.end_time,
    })),
    pending_assignments: pendingAssignments.map((a) => ({
      id: a.id,
      title: a.title,
      subject: a.subject_name,
      priority: a.priority,
      status: a.status,
      deadline: a.deadline,
      estimated_minutes: a.estimated_minutes,
    })),
    exams: ds.exams.map((ex) => ({
      id: ex.id,
      title: ex.title,
      subject: ex.subject_name,
      date: ex.exam_date,
      weak_topics: ds.examTopics.filter((t) => t.exam_id === ex.id && t.is_weak).map((t) => t.title),
    })),
    club_tasks: ds.clubTasks
      .filter((t) => t.status !== 'completed')
      .map((t) => ({
        title: t.title,
        club: t.club_name,
        priority: t.priority,
        start: t.start_time,
        end: t.end_time,
      })),
    attendance: attendance.map((a) => ({
      subject: a.subject_name,
      pct: a.current_percentage,
      required: a.required_percentage,
      status: a.status,
      safe_bunks: a.safe_bunks_available,
      needed: a.lectures_needed_for_target,
    })),
    missed_study_sessions: ds.studySessions
      .filter((s) => s.status === 'missed')
      .map((s) => ({ title: s.title, subject: s.subject_name })),
    conflicts: conflicts.map((c) => ({ title: c.title, severity: c.severity })),
    workload_risk: {
      score: burnout.score,
      level: burnout.risk_level,
      alerts: burnout.alerts.map((a) => a.title),
    },
  });
}

// ============================================================================
// POST /api/ai/generate-schedule
// ============================================================================

router.post('/generate-schedule', async (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      weekStart: z.string().optional(),
      apply: z.boolean().optional().default(true),
      preserveExistingFlexible: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid schedule generation parameters.' });
      return;
    }

    const ds = await dataStore.getUserDataset(req.userId!);
    const weekStart = parsed.data.weekStart ? new Date(parsed.data.weekStart) : new Date();
    if (Number.isNaN(weekStart.getTime())) {
      res.status(400).json({ error: 'Invalid weekStart date.' });
      return;
    }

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
      preserveExistingFlexible: parsed.data.preserveExistingFlexible,
    });

    if (parsed.data.apply) {
      await dataStore.saveUserDataset(req.userId!, (draft) => {
        draft.calendarEvents = plan.events;
      });
      for (const ev of plan.events) {
        await dataStore.upsertSupabaseRecord(req.userId!, 'calendar_events', ev);
      }
    }

    res.json({ ...plan, applied: parsed.data.apply });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate schedule.' });
  }
});

// ============================================================================
// POST /api/ai/replan-week
// ============================================================================

router.post('/replan-week', async (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      apply: z.boolean().optional().default(false),
      proposedEvents: z.array(CalendarEventSchema).optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid replan payload.' });
      return;
    }

    const ds = await dataStore.getUserDataset(req.userId!);

    if (parsed.data.apply && parsed.data.proposedEvents) {
      await dataStore.saveUserDataset(req.userId!, (draft) => {
        draft.calendarEvents = parsed.data.proposedEvents!;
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

    if (parsed.data.apply) {
      await dataStore.saveUserDataset(req.userId!, (draft) => {
        draft.calendarEvents = proposal.proposedEvents;
        draft.studySessions = draft.studySessions.map((s) =>
          s.status === 'missed' ? { ...s, status: 'rescheduled' } : s
        );
        draft.assignments = draft.assignments.map((a) =>
          a.status === 'overdue' ? { ...a, status: 'in_progress' } : a
        );
      });
    }

    res.json({ applied: parsed.data.apply, ...proposal });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to replan week.' });
  }
});

// ============================================================================
// POST /api/ai/smart-inbox
// ============================================================================

router.post('/smart-inbox', async (req: AuthenticatedRequest, res) => {
  try {
    const schema = z
      .object({
        message: z.string().optional(),
        text: z.string().optional(),
      })
      .refine((d) => ((d.message || d.text || '').trim().length >= 4), {
        message: 'Please provide a message with at least 4 characters.',
      });

    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Smart Inbox payload.' });
      return;
    }

    const rawMessage = (parsed.data.message || parsed.data.text || '').slice(0, 4000);
    const ds = await dataStore.getUserDataset(req.userId!);
    const result = await parseSmartInboxMessage({
      rawMessage,
      timezone: ds.preferences.timezone,
      knownSubjects: ds.subjects.map((s) => s.name),
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Smart Inbox extraction failed.' });
  }
});

// ============================================================================
// POST /api/ai/scan-timetable (multipart)
// ============================================================================

router.post('/scan-timetable', (req: AuthenticatedRequest, res) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      res.status(400).json({
        error: uploadErr instanceof Error ? uploadErr.message : 'File upload failed.',
      });
      return;
    }

    try {
      const bodySchema = z.object({
        text: z.string().optional(),
      });
      const parsedBody = bodySchema.safeParse(req.body ?? {});
      const pastedText = parsedBody.success ? parsedBody.data.text : undefined;

      if (!req.file && (!pastedText || pastedText.trim().length < 4)) {
        res.status(400).json({
          error: 'Upload a timetable image/PDF/TXT file or provide timetable text to scan.',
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
  });
});

// ============================================================================
// POST /api/ai/exam-plan
// ============================================================================

router.post('/exam-plan', async (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      examId: z.string().min(1).optional(),
      exam_id: z.string().min(1).optional(),
      apply: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid exam plan request.' });
      return;
    }

    const ds = await dataStore.getUserDataset(req.userId!);
    const targetId = parsed.data.examId || parsed.data.exam_id;
    const exam = targetId
      ? ds.exams.find((e) => e.id === targetId)
      : [...ds.exams].sort(
          (a, b) => new Date(a.exam_date).getTime() - new Date(b.exam_date).getTime()
        )[0];

    if (!exam) {
      res.status(404).json({ error: 'Exam not found.' });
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

    if (parsed.data.apply) {
      await dataStore.saveUserDataset(req.userId!, (draft) => {
        draft.studySessions.push(...plan.sessions);
        draft.calendarEvents.push(...plan.events);
      });
      for (const s of plan.sessions) {
        await dataStore.upsertSupabaseRecord(req.userId!, 'study_sessions', s);
      }
      for (const ev of plan.events) {
        await dataStore.upsertSupabaseRecord(req.userId!, 'calendar_events', ev);
      }
    }

    res.json({ exam, ...plan, applied: parsed.data.apply });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to build exam plan.' });
  }
});

// ============================================================================
// POST /api/ai/chat
// ============================================================================

router.post('/chat', async (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      message: z.string().min(1, 'Please enter a message.').max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter a valid message.' });
      return;
    }

    const ds = await dataStore.getUserDataset(req.userId!);
    const cleanQuestion = sanitizeUntrustedText(parsed.data.message, 2000);
    const contextJson = buildStudentAIContext(ds);

    const aiRes = await callConversationalAI({
      systemPrompt: `You are CampusPilot AI, an intelligent university student productivity companion.
Answer strictly using the provided student schedule JSON data. Never fabricate classes, grades, or deadlines.
Give concrete, actionable advice grounded in their actual tasks, exams, attendance percentages, and free slots.
Student Data (anonymized): ${contextJson}`,
      userPrompt: cleanQuestion,
      maxTokens: 900,
    });

    let replyText: string;
    let mode: 'live_ai' | 'rule_fallback';
    let provider: string;
    let proposedActions: Awaited<ReturnType<typeof generateCampusAssistantReply>>['proposed_actions'] = [];

    // Also compute grounded proposed actions & deterministic fallback if AI is unconfigured
    const fallbackReply = await generateCampusAssistantReply(ds, cleanQuestion);
    proposedActions = fallbackReply.proposed_actions;

    if (aiRes.ok) {
      replyText = aiRes.text;
      mode = 'live_ai';
      provider = `${aiRes.provider}:${aiRes.model}`;
    } else {
      replyText = fallbackReply.message;
      mode = fallbackReply.mode;
      provider = fallbackReply.provider;
    }

    const now = new Date().toISOString();
    const userMsg = {
      id: uuid(),
      user_id: req.userId!,
      role: 'user' as const,
      content: cleanQuestion,
      provider_mode: mode,
      created_at: now,
    };
    const assistantMsg = {
      id: uuid(),
      user_id: req.userId!,
      role: 'assistant' as const,
      content: replyText,
      proposed_actions: proposedActions,
      provider_mode: mode,
      created_at: new Date(Date.now() + 5).toISOString(),
    };

    await dataStore.saveUserDataset(req.userId!, (draft) => {
      draft.aiConversations.push(userMsg, assistantMsg);
    });
    await dataStore.upsertSupabaseRecord(req.userId!, 'ai_conversations', userMsg);
    await dataStore.upsertSupabaseRecord(req.userId!, 'ai_conversations', assistantMsg);

    res.json({
      reply: replyText,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      proposed_actions: proposedActions,
      mode,
      provider,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI chat request failed.' });
  }
});

// ============================================================================
// POST /api/ai/priority-engine
// ============================================================================

interface RankedTask {
  id: string;
  taskType: 'assignment' | 'exam_topic' | 'club_task' | 'study_session';
  title: string;
  subjectName: string;
  priority: Priority;
  deadline: string | null;
  estimatedMinutes: number;
  score: number;
  breakdown: {
    urgency: number;
    importance: number;
    impact: number;
    energyFit: number;
  };
  reasons: string[];
}

const PRIORITY_WEIGHT: Record<Priority, number> = {
  critical: 35,
  high: 25,
  medium: 15,
  low: 6,
};

router.post('/priority-engine', async (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      availableMinutes: z.number().int().min(10).max(600).optional(),
      energyLevel: z.enum(['low', 'medium', 'high']).optional().default('medium'),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid priority engine parameters.' });
      return;
    }

    const { availableMinutes, energyLevel } = parsed.data;
    const ds = await dataStore.getUserDataset(req.userId!);
    const nowMs = Date.now();
    const attendanceList = ds.subjects.map(calculateSubjectAttendance);
    const atRiskSubjects = new Set(
      attendanceList.filter((a) => a.status === 'at_risk').map((a) => a.subject_name.toLowerCase())
    );

    const rankedTasks: RankedTask[] = [];

    const computeUrgency = (deadlineIso: string | null, reasons: string[]): number => {
      if (!deadlineIso) return 5;
      const hoursLeft = (new Date(deadlineIso).getTime() - nowMs) / 3600000;
      if (hoursLeft <= 0) {
        reasons.push('Overdue — immediate recovery needed');
        return 45;
      }
      if (hoursLeft <= 12) {
        reasons.push(`Due in ${Math.max(1, Math.round(hoursLeft))}h`);
        return 40;
      }
      if (hoursLeft <= 24) {
        reasons.push(`Due within 24h (${Math.round(hoursLeft)}h left)`);
        return 32;
      }
      if (hoursLeft <= 48) {
        reasons.push(`Due within 48h`);
        return 24;
      }
      if (hoursLeft <= 96) {
        reasons.push(`Due in ${Math.ceil(hoursLeft / 24)} days`);
        return 15;
      }
      return 8;
    };

    const computeFit = (mins: number, difficulty: 'easy' | 'medium' | 'hard', reasons: string[]): number => {
      let fit = 0;
      if (availableMinutes !== undefined) {
        if (mins <= availableMinutes) {
          fit += 10;
          reasons.push(`Fits inside your ${availableMinutes}m window`);
        } else {
          fit -= 4;
        }
      }
      if (energyLevel === 'high' && difficulty === 'hard') {
        fit += 8;
        reasons.push('Matches high focus energy');
      } else if (energyLevel === 'low' && (mins <= 60 || difficulty === 'easy')) {
        fit += 8;
        reasons.push('Manageable under low energy');
      }
      return fit;
    };

    // 1. Pending / overdue assignments
    for (const asgn of ds.assignments) {
      if (asgn.status === 'completed') continue;
      const reasons: string[] = [];
      const urgency = computeUrgency(asgn.deadline, reasons);
      const importance = PRIORITY_WEIGHT[asgn.priority];
      if (asgn.priority === 'critical' || asgn.priority === 'high') {
        reasons.push(`${asgn.priority.toUpperCase()} priority`);
      }
      let impact = asgn.status === 'overdue' ? 12 : asgn.status === 'in_progress' ? 6 : 0;
      if (asgn.status === 'in_progress') reasons.push('Already in progress — quick momentum win');
      if (atRiskSubjects.has(asgn.subject_name.toLowerCase())) {
        impact += 8;
        reasons.push('Linked to attendance at-risk subject');
      }
      const difficulty = asgn.estimated_minutes >= 120 ? 'hard' : asgn.estimated_minutes >= 60 ? 'medium' : 'easy';
      const energyFit = computeFit(asgn.estimated_minutes, difficulty, reasons);
      const score = Math.max(0, Math.round(urgency + importance + impact + energyFit));

      rankedTasks.push({
        id: asgn.id,
        taskType: 'assignment',
        title: asgn.title,
        subjectName: asgn.subject_name,
        priority: asgn.priority,
        deadline: asgn.deadline,
        estimatedMinutes: asgn.estimated_minutes,
        score,
        breakdown: { urgency, importance, impact, energyFit },
        reasons,
      });
    }

    // 2. Exam topics for upcoming exams
    for (const exam of ds.exams) {
      const examMs = new Date(exam.exam_date).getTime();
      if (examMs < nowMs - 3600000) continue;
      const topics = ds.examTopics.filter((t) => t.exam_id === exam.id && t.status !== 'mastered');
      for (const topic of topics) {
        const reasons: string[] = [`For ${exam.title}`];
        const urgency = computeUrgency(exam.exam_date, reasons);
        const importance = topic.difficulty === 'hard' ? 24 : topic.difficulty === 'medium' ? 16 : 10;
        const impact = topic.is_weak ? 18 : 6;
        if (topic.is_weak) reasons.push('Marked as weak topic');
        const remMins = Math.max(25, topic.estimated_minutes - topic.completed_minutes);
        const energyFit = computeFit(remMins, topic.difficulty, reasons);
        const score = Math.max(0, Math.round(urgency + importance + impact + energyFit));

        rankedTasks.push({
          id: topic.id,
          taskType: 'exam_topic',
          title: `${exam.subject_name}: ${topic.title}`,
          subjectName: exam.subject_name,
          priority: topic.is_weak ? 'high' : 'medium',
          deadline: exam.exam_date,
          estimatedMinutes: remMins,
          score,
          breakdown: { urgency, importance, impact, energyFit },
          reasons,
        });
      }
    }

    // 3. Pending club tasks
    for (const ct of ds.clubTasks) {
      if (ct.status === 'completed') continue;
      const reasons: string[] = [`${ct.club_name} responsibility`];
      const urgency = computeUrgency(ct.end_time, reasons);
      const importance = PRIORITY_WEIGHT[ct.priority];
      const impact = ct.task_type === 'event_deadline' ? 10 : 4;
      const mins = Math.max(
        20,
        Math.round((new Date(ct.end_time).getTime() - new Date(ct.start_time).getTime()) / 60000)
      );
      const energyFit = computeFit(mins, 'medium', reasons);
      const score = Math.max(0, Math.round(urgency + importance + impact + energyFit));

      rankedTasks.push({
        id: ct.id,
        taskType: 'club_task',
        title: ct.title,
        subjectName: ct.club_name || 'Club',
        priority: ct.priority,
        deadline: ct.end_time,
        estimatedMinutes: mins,
        score,
        breakdown: { urgency, importance, impact, energyFit },
        reasons,
      });
    }

    // 4. Missed study sessions ready to recover
    for (const ss of ds.studySessions) {
      if (ss.status !== 'missed') continue;
      const reasons: string[] = ['Previously missed study session'];
      const urgency = 26;
      const importance = 20;
      const impact = 10;
      const mins = Math.max(
        30,
        Math.round((new Date(ss.planned_end).getTime() - new Date(ss.planned_start).getTime()) / 60000)
      );
      const energyFit = computeFit(mins, 'medium', reasons);
      const score = Math.max(0, Math.round(urgency + importance + impact + energyFit));

      rankedTasks.push({
        id: ss.id,
        taskType: 'study_session',
        title: `Recover: ${ss.title}`,
        subjectName: ss.subject_name,
        priority: 'high',
        deadline: ss.planned_end,
        estimatedMinutes: mins,
        score,
        breakdown: { urgency, importance, impact, energyFit },
        reasons,
      });
    }

    rankedTasks.sort((a, b) => b.score - a.score);

    const topTask = rankedTasks[0] || null;
    const alternativeTask = rankedTasks[1] || null;
    const atRisk = attendanceList.find((a) => a.status === 'at_risk') || null;
    const sessionBlockMin = Math.min(
      topTask ? topTask.estimatedMinutes : ds.preferences.study_session_duration_min,
      availableMinutes || ds.preferences.study_session_duration_min
    );

    const recommendation = topTask
      ? {
          question: 'What Should I Do Next?',
          headline: `Start with "${topTask.title}" (${topTask.subjectName}) for ${sessionBlockMin} minutes`,
          topTask,
          alternativeTask,
          recommendedMinutes: sessionBlockMin,
          rationale: `Scored ${topTask.score} priority points: ${topTask.reasons.join(' • ')}.`,
          attendanceAlert: atRisk ? atRisk.explanation : null,
        }
      : {
          question: 'What Should I Do Next?',
          headline: 'All pending tasks are complete! Take a break or preview upcoming exam topics.',
          topTask: null,
          alternativeTask: null,
          recommendedMinutes: 0,
          rationale: 'No pending assignments, missed sessions, or unmastered exam topics found.',
          attendanceAlert: atRisk ? atRisk.explanation : null,
        };

    res.json({
      recommendation,
      rankedTasks,
      totalEvaluated: rankedTasks.length,
      computedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Priority engine failed.' });
  }
});

// ============================================================================
// GET /api/ai/workload-analysis
// ============================================================================

router.get('/workload-analysis', async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    const burnout = analyzeWorkloadAndBurnout({
      events: ds.calendarEvents,
      assignments: ds.assignments,
      preferences: ds.preferences,
    });
    const conflicts = detectScheduleConflicts({
      events: ds.calendarEvents,
      assignments: ds.assignments,
      exams: ds.exams,
      preferences: ds.preferences,
    });

    const dailyMinutesMap = new Map<string, { academicMinutes: number; clubMinutes: number; totalMinutes: number }>();
    for (const ev of ds.calendarEvents) {
      if (ev.category === 'break') continue;
      const dayKey = ev.start_time.slice(0, 10);
      const mins = Math.max(
        0,
        Math.round((new Date(ev.end_time).getTime() - new Date(ev.start_time).getTime()) / 60000)
      );
      const cur = dailyMinutesMap.get(dayKey) || { academicMinutes: 0, clubMinutes: 0, totalMinutes: 0 };
      if (ev.category === 'club') {
        cur.clubMinutes += mins;
      } else {
        cur.academicMinutes += mins;
      }
      cur.totalMinutes += mins;
      dailyMinutesMap.set(dayKey, cur);
    }

    const dailyBreakdown = Array.from(dailyMinutesMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, data]) => ({
        date,
        academicHours: Number((data.academicMinutes / 60).toFixed(2)),
        clubHours: Number((data.clubMinutes / 60).toFixed(2)),
        totalHours: Number((data.totalMinutes / 60).toFixed(2)),
      }));

    res.json({
      ...burnout,
      conflicts,
      dailyBreakdown,
      targetDailyStudyHours: ds.preferences.daily_study_hours_target,
      pendingAssignmentsCount: ds.assignments.filter((a) => a.status !== 'completed').length,
      missedSessionsCount: ds.studySessions.filter((s) => s.status === 'missed').length,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Workload analysis failed.' });
  }
});

export default router;
