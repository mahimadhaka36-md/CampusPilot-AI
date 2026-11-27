import { z } from 'zod';

// ============================================================================
// ENUMS & LITERALS
// ============================================================================

export const PrioritySchema = z.enum(['low', 'medium', 'high', 'critical']);
export type Priority = z.infer<typeof PrioritySchema>;

export const AssignmentStatusSchema = z.enum([
  'pending',
  'in_progress',
  'completed',
  'overdue',
]);
export type AssignmentStatus = z.infer<typeof AssignmentStatusSchema>;

export const EventCategorySchema = z.enum([
  'academic',
  'exam',
  'club',
  'personal',
  'break',
  'study',
  'class',
]);
export type EventCategory = z.infer<typeof EventCategorySchema>;

export const DayOfWeekSchema = z.enum([
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]);
export type DayOfWeek = z.infer<typeof DayOfWeekSchema>;

export const DifficultySchema = z.enum(['easy', 'medium', 'hard']);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const PrepStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'revised',
  'mastered',
]);
export type PrepStatus = z.infer<typeof PrepStatusSchema>;

// ============================================================================
// CORE ENTITIES
// ============================================================================

export const ProfileSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  full_name: z.string().min(1),
  university: z.string().default(''),
  degree: z.string().default(''),
  semester: z.string().default(''),
  academic_goals: z.string().default(''),
  onboarding_completed: z.boolean().default(false),
  is_demo: z.boolean().default(false),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const UserPreferencesSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  timezone: z.string().default('Asia/Kolkata'),
  wake_time: z.string().regex(/^\d{2}:\d{2}$/).default('07:00'),
  sleep_time: z.string().regex(/^\d{2}:\d{2}$/).default('23:30'),
  preferred_study_start: z.string().regex(/^\d{2}:\d{2}$/).default('18:00'),
  preferred_study_end: z.string().regex(/^\d{2}:\d{2}$/).default('22:30'),
  daily_study_hours_target: z.number().min(1).max(16).default(4),
  study_session_duration_min: z.number().min(15).max(180).default(50),
  break_duration_min: z.number().min(5).max(60).default(10),
  meal_breaks: z
    .array(
      z.object({
        label: z.string(),
        start: z.string().regex(/^\d{2}:\d{2}$/),
        end: z.string().regex(/^\d{2}:\d{2}$/),
      })
    )
    .default([
      { label: 'Breakfast', start: '08:00', end: '08:30' },
      { label: 'Lunch', start: '13:00', end: '13:45' },
      { label: 'Dinner', start: '20:00', end: '20:45' },
    ]),
  daily_availability: z
    .record(z.string(), z.boolean())
    .default({
      Monday: true,
      Tuesday: true,
      Wednesday: true,
      Thursday: true,
      Friday: true,
      Saturday: true,
      Sunday: true,
    }),
  updated_at: z.string(),
});
export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

export const SubjectSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  name: z.string().min(1),
  code: z.string().default(''),
  color: z.string().default('#6366f1'),
  faculty_name: z.string().default(''),
  required_attendance_pct: z.number().min(0).max(100).default(75),
  total_lectures: z.number().int().min(0).default(0),
  attended_lectures: z.number().int().min(0).default(0),
  created_at: z.string(),
});
export type Subject = z.infer<typeof SubjectSchema>;

export const TimetableEntrySchema = z.object({
  id: z.string(),
  user_id: z.string(),
  subject_id: z.string().nullable().optional(),
  subject_name: z.string().min(1),
  day_of_week: DayOfWeekSchema,
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
  classroom: z.string().default(''),
  faculty_name: z.string().default(''),
  is_recurring: z.boolean().default(true),
  created_at: z.string(),
});
export type TimetableEntry = z.infer<typeof TimetableEntrySchema>;

export const AssignmentSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  subject_id: z.string().nullable().optional(),
  subject_name: z.string().default('General'),
  title: z.string().min(1),
  description: z.string().default(''),
  deadline: z.string(), // ISO string
  estimated_minutes: z.number().int().min(15).max(2400).default(90),
  priority: PrioritySchema.default('medium'),
  status: AssignmentStatusSchema.default('pending'),
  attachment_name: z.string().nullable().optional(),
  source: z.enum(['manual', 'smart_inbox', 'assistant']).default('manual'),
  completed_at: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Assignment = z.infer<typeof AssignmentSchema>;

export const ExamSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  subject_id: z.string().nullable().optional(),
  subject_name: z.string().min(1),
  title: z.string().min(1),
  exam_date: z.string(), // ISO string
  venue: z.string().default(''),
  syllabus_summary: z.string().default(''),
  available_daily_minutes: z.number().int().min(30).max(600).default(90),
  difficulty: DifficultySchema.default('medium'),
  created_at: z.string(),
});
export type Exam = z.infer<typeof ExamSchema>;

export const ExamTopicSchema = z.object({
  id: z.string(),
  exam_id: z.string(),
  user_id: z.string(),
  title: z.string().min(1),
  chapter: z.string().default(''),
  difficulty: DifficultySchema.default('medium'),
  status: PrepStatusSchema.default('not_started'),
  is_weak: z.boolean().default(false),
  estimated_minutes: z.number().int().min(15).max(600).default(60),
  completed_minutes: z.number().int().min(0).default(0),
  created_at: z.string(),
});
export type ExamTopic = z.infer<typeof ExamTopicSchema>;

export const ClubSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  name: z.string().min(1),
  role: z.string().default('Member'),
  color: z.string().default('#8b5cf6'),
  description: z.string().default(''),
  created_at: z.string(),
});
export type Club = z.infer<typeof ClubSchema>;

export const ClubTaskSchema = z.object({
  id: z.string(),
  club_id: z.string(),
  user_id: z.string(),
  club_name: z.string().default(''),
  title: z.string().min(1),
  task_type: z
    .enum(['meeting', 'event_deadline', 'event_prep', 'duty', 'recruitment', 'responsibility'])
    .default('meeting'),
  start_time: z.string(), // ISO
  end_time: z.string(), // ISO
  location: z.string().default(''),
  priority: PrioritySchema.default('medium'),
  status: z.enum(['pending', 'in_progress', 'completed']).default('pending'),
  notes: z.string().default(''),
  created_at: z.string(),
});
export type ClubTask = z.infer<typeof ClubTaskSchema>;

export const CalendarEventSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  title: z.string().min(1),
  category: EventCategorySchema,
  start_time: z.string(), // ISO
  end_time: z.string(), // ISO
  location: z.string().default(''),
  description: z.string().default(''),
  is_locked: z.boolean().default(false),
  is_completed: z.boolean().default(false),
  is_recurring: z.boolean().default(false),
  linked_assignment_id: z.string().nullable().optional(),
  linked_exam_id: z.string().nullable().optional(),
  linked_club_task_id: z.string().nullable().optional(),
  linked_subject_id: z.string().nullable().optional(),
  color: z.string().optional(),
  source: z
    .enum(['manual', 'timetable', 'ai_planner', 'reschedule', 'smart_inbox', 'exam_planner', 'club'])
    .default('manual'),
  created_at: z.string(),
  updated_at: z.string(),
});
export type CalendarEvent = z.infer<typeof CalendarEventSchema>;

export const StudySessionSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  title: z.string().min(1),
  subject_id: z.string().nullable().optional(),
  subject_name: z.string().default('General'),
  assignment_id: z.string().nullable().optional(),
  exam_topic_id: z.string().nullable().optional(),
  planned_start: z.string(),
  planned_end: z.string(),
  actual_minutes: z.number().int().min(0).default(0),
  status: z.enum(['scheduled', 'completed', 'missed', 'rescheduled']).default('scheduled'),
  notes: z.string().default(''),
  created_at: z.string(),
});
export type StudySession = z.infer<typeof StudySessionSchema>;

export const AttendanceRecordSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  subject_id: z.string(),
  date: z.string(), // YYYY-MM-DD
  status: z.enum(['present', 'absent', 'cancelled']),
  notes: z.string().default(''),
  created_at: z.string(),
});
export type AttendanceRecord = z.infer<typeof AttendanceRecordSchema>;

export const FocusSessionSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  task_title: z.string().min(1),
  subject_name: z.string().default('General'),
  assignment_id: z.string().nullable().optional(),
  duration_minutes: z.number().int().min(1).max(240),
  mode: z.enum(['focus', 'short_break', 'long_break']).default('focus'),
  completed: z.boolean().default(true),
  started_at: z.string(),
  ended_at: z.string(),
});
export type FocusSession = z.infer<typeof FocusSessionSchema>;

export const NotificationSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  title: z.string(),
  message: z.string(),
  type: z.enum(['conflict', 'deadline', 'attendance', 'burnout', 'recommendation', 'system']),
  is_read: z.boolean().default(false),
  created_at: z.string(),
});
export type Notification = z.infer<typeof NotificationSchema>;

export const AIConversationMessageSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  proposed_actions: z
    .array(
      z.object({
        id: z.string(),
        action_type: z.enum(['reschedule_week', 'create_assignment', 'create_event', 'generate_exam_plan']),
        summary: z.string(),
        payload: z.record(z.string(), z.unknown()),
        applied: z.boolean().default(false),
      })
    )
    .optional(),
  provider_mode: z.enum(['live_ai', 'rule_fallback']).default('rule_fallback'),
  created_at: z.string(),
});
export type AIConversationMessage = z.infer<typeof AIConversationMessageSchema>;

// ============================================================================
// CONFLICTS, BURNOUT, ANALYTICS & AI SCHEMAS
// ============================================================================

export const ConflictResolutionSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string(),
  event_id: z.string(),
  proposed_start: z.string().optional(),
  proposed_end: z.string().optional(),
  action: z.enum(['move_event', 'shorten_event', 'mark_optional']),
});
export type ConflictResolution = z.infer<typeof ConflictResolutionSchema>;

export const ScheduleConflictSchema = z.object({
  id: z.string(),
  type: z.enum([
    'overlapping_events',
    'class_club_clash',
    'insufficient_prep_time',
    'exam_conflict',
    'excessive_workload',
    'outside_availability',
  ]),
  severity: z.enum(['warning', 'critical']),
  title: z.string(),
  description: z.string(),
  affected_event_ids: z.array(z.string()),
  suggested_resolutions: z.array(ConflictResolutionSchema),
});
export type ScheduleConflict = z.infer<typeof ScheduleConflictSchema>;

export const BurnoutAlertSchema = z.object({
  id: z.string(),
  category: z.enum([
    'excessive_study_hours',
    'insufficient_breaks',
    'consecutive_tasks',
    'unrealistic_deadline',
    'insufficient_sleep',
  ]),
  severity: z.enum(['info', 'warning', 'high']),
  title: z.string(),
  explanation: z.string(),
  recommendation: z.string(),
});
export type BurnoutAlert = z.infer<typeof BurnoutAlertSchema>;

export const UnscheduledTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(['assignment', 'exam_prep', 'club_task']),
  remaining_minutes: z.number(),
  deadline: z.string().optional(),
  reason: z.string(),
});
export type UnscheduledTask = z.infer<typeof UnscheduledTaskSchema>;

export const ExtractedInboxItemSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  kind: z.enum(['assignment', 'exam', 'meeting', 'event', 'task']),
  category: EventCategorySchema,
  subject_name: z.string().default('General'),
  due_or_start: z.string().nullable(),
  end_time: z.string().nullable().optional(),
  estimated_minutes: z.number().int().min(15).max(480).default(60),
  priority: PrioritySchema.default('medium'),
  location: z.string().default(''),
  confidence: z.number().min(0).max(1),
  ambiguous_fields: z.array(z.string()).default([]),
  notes: z.string().default(''),
});
export type ExtractedInboxItem = z.infer<typeof ExtractedInboxItemSchema>;

export const ExtractedTimetableRowSchema = z.object({
  id: z.string(),
  subject_name: z.string(),
  day_of_week: DayOfWeekSchema,
  start_time: z.string(),
  end_time: z.string(),
  classroom: z.string().default(''),
  faculty_name: z.string().default(''),
  needs_review: z.boolean().default(false),
});
export type ExtractedTimetableRow = z.infer<typeof ExtractedTimetableRowSchema>;

export const OnboardingPayloadSchema = z.object({
  full_name: z.string().min(2),
  university: z.string().min(2),
  degree: z.string().min(2),
  semester: z.string().min(1),
  academic_goals: z.string().default(''),
  subjects: z
    .array(
      z.object({
        name: z.string().min(1),
        code: z.string().default(''),
        faculty_name: z.string().default(''),
        required_attendance_pct: z.number().min(0).max(100).default(75),
      })
    )
    .min(1),
  clubs: z
    .array(
      z.object({
        name: z.string().min(1),
        role: z.string().default('Member'),
      })
    )
    .default([]),
  wake_time: z.string().regex(/^\d{2}:\d{2}$/),
  sleep_time: z.string().regex(/^\d{2}:\d{2}$/),
  preferred_study_start: z.string().regex(/^\d{2}:\d{2}$/),
  preferred_study_end: z.string().regex(/^\d{2}:\d{2}$/),
  daily_study_hours_target: z.number().min(1).max(16),
  study_session_duration_min: z.number().min(15).max(180),
  timezone: z.string().default('Asia/Kolkata'),
  daily_availability: z.record(z.string(), z.boolean()).optional(),
});
export type OnboardingPayload = z.infer<typeof OnboardingPayloadSchema>;
