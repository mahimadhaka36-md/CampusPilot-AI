import type {
  AIConversationMessage,
  Assignment,
  AttendanceRecord,
  BurnoutAlert,
  CalendarEvent,
  Club,
  ClubTask,
  Exam,
  ExamTopic,
  ExtractedInboxItem,
  ExtractedTimetableRow,
  FocusSession,
  Notification,
  OnboardingPayload,
  Priority,
  Profile,
  ScheduleConflict,
  StudySession,
  Subject,
  TimetableEntry,
  UnscheduledTask,
  UserPreferences,
} from '@campuspilot/shared';

export const API_BASE = import.meta.env.VITE_API_URL || '/api';

const TOKEN_KEY = 'campuspilot_token';
const USER_ID_KEY = 'campuspilot_user_id';
const DEMO_KEY = 'campuspilot_is_demo';

function safeStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    if (typeof window.localStorage?.getItem === 'function') {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getStoredToken(): string | null {
  return safeStorage()?.getItem(TOKEN_KEY) ?? null;
}

export function getStoredUserId(): string | null {
  const storage = safeStorage();
  return storage?.getItem(USER_ID_KEY) ?? storage?.getItem('userId') ?? null;
}

export function setStoredSession(token: string, isDemo: boolean, userId?: string) {
  const storage = safeStorage();
  if (!storage) return;
  storage.setItem(TOKEN_KEY, token);
  storage.setItem(DEMO_KEY, isDemo ? '1' : '0');
  if (userId) {
    storage.setItem(USER_ID_KEY, userId);
  }
}

export function setStoredUserId(userId: string | null) {
  const storage = safeStorage();
  if (!storage) return;
  if (userId) {
    storage.setItem(USER_ID_KEY, userId);
  } else {
    storage.removeItem(USER_ID_KEY);
  }
}

export function clearStoredSession() {
  const storage = safeStorage();
  if (!storage) return;
  storage.removeItem(TOKEN_KEY);
  storage.removeItem(USER_ID_KEY);
  storage.removeItem('userId');
  storage.removeItem(DEMO_KEY);
}

export function isDemoSession(): boolean {
  return safeStorage()?.getItem(DEMO_KEY) === '1';
}

export class ApiError extends Error {
  status: number;
  data?: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

function buildApiUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const base = API_BASE.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (base.endsWith('/api') && (normalizedPath === '/api' || normalizedPath.startsWith('/api/'))) {
    return `${base}${normalizedPath.slice(4)}`;
  }
  if (!base) {
    return normalizedPath;
  }
  return `${base}${normalizedPath}`;
}

export interface FetchApiOptions extends RequestInit {
  isFormData?: boolean;
}

export async function fetchApi<T = unknown>(
  path: string,
  options: FetchApiOptions = {}
): Promise<T> {
  const token = getStoredToken();
  const userId = getStoredUserId();
  const isFormData =
    options.isFormData || (typeof FormData !== 'undefined' && options.body instanceof FormData);

  const headers: Record<string, string> = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (userId) {
    headers['X-User-Id'] = userId;
  }

  const { isFormData: _ignored, ...fetchOptions } = options;
  const res = await fetch(buildApiUrl(path), {
    ...fetchOptions,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    let errorData: unknown = undefined;
    try {
      const errBody = (await res.json()) as { error?: string; message?: string };
      errorData = errBody;
      if (errBody.error) msg = errBody.error;
      else if (errBody.message) msg = errBody.message;
    } catch {
      // ignore JSON parse failure
    }
    throw new ApiError(msg, res.status, errorData);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('text/calendar') || ct.includes('text/plain')) {
    return (await res.text()) as unknown as T;
  }
  return (await res.json()) as T;
}

/** Backwards-compatible alias used across pages */
export const apiRequest = fetchApi;

// ============================================================================
// TYPED API CLIENT
// ============================================================================

export interface AuthStatusResponse {
  supabaseConfigured: boolean;
  aiConfigured: boolean;
  aiProvider: string;
  aiModel: string;
  demoAvailable?: boolean;
}

export interface AuthResponse {
  token: string;
  user: Profile;
  userId?: string;
  isDemo?: boolean;
  authMode?: string;
  banner?: string;
}

export interface AttendanceInsight {
  subject_id: string;
  subject_name: string;
  subject_code?: string;
  total_lectures: number;
  attended_lectures: number;
  current_percentage: number;
  required_percentage: number;
  status: 'safe' | 'borderline' | 'at_risk';
  safe_bunks_available: number;
  lectures_needed_for_target: number;
  explanation: string;
}

export interface DashboardResponse {
  profile: Profile;
  preferences: UserPreferences;
  subjects: Subject[];
  clubs: Club[];
  notifications: Notification[];
  dashboard: {
    currentDate: string;
    todaySchedule: CalendarEvent[];
    upcomingDeadlines: Assignment[];
    upcomingExams: Exam[];
    clubResponsibilities: ClubTask[];
    attendanceOverview: AttendanceInsight[];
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
  analytics?: {
    weeklyStudyHours?: number;
    completionRate?: number;
    streakDays?: number;
    [key: string]: unknown;
  };
}

export interface AchievementItem {
  id: string;
  user_id: string;
  key: string;
  title: string;
  description: string;
  category: 'focus' | 'academics' | 'attendance' | 'planning' | 'consistency';
  icon: string;
  xp: number;
  unlocked_at: string;
}

export interface RankedTask {
  id: string;
  taskType: 'assignment' | 'exam_topic' | 'club_task' | 'study_session';
  title: string;
  subjectName: string;
  priority: Priority;
  deadline: string | null;
  estimatedMinutes: number;
  score: number;
  reasons: string[];
  breakdown: {
    urgency: number;
    importance: number;
    impact: number;
    energyFit: number;
  };
}

export interface PriorityEngineResponse {
  recommendation: {
    question: string;
    headline: string;
    topTask: RankedTask | null;
    alternativeTask: RankedTask | null;
    recommendedMinutes: number;
    rationale: string;
    attendanceAlert: string | null;
  };
  rankedTasks: RankedTask[];
  totalEvaluated: number;
  computedAt: string;
}

export interface DeadlineReminder {
  id: string;
  kind: 'assignment' | 'exam' | 'club_task' | 'study_session';
  title: string;
  subject_name: string;
  due_at: string;
  status: string;
  priority: string;
  hours_until: number;
  urgency: 'overdue' | 'critical' | 'soon' | 'upcoming';
  message: string;
}

export const api = {
  health: () =>
    fetchApi<{ status: string; service: string; timestamp: string }>('/health'),

  auth: {
    status: () => fetchApi<AuthStatusResponse>('/auth/status'),
    me: () =>
      fetchApi<{ profile: Profile; preferences: UserPreferences; isDemo: boolean }>('/auth/me'),
    login: (payload: { email: string; password: string }) =>
      fetchApi<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    signup: (payload: { email: string; password: string; full_name: string }) =>
      fetchApi<AuthResponse>('/auth/signup', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    register: (payload: { email: string; password: string; full_name: string }) =>
      fetchApi<AuthResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    demo: () =>
      fetchApi<AuthResponse>('/auth/demo', {
        method: 'POST',
      }),
    resetPassword: (payload: { email: string; new_password?: string }) =>
      fetchApi<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onboarding: (payload: OnboardingPayload) =>
      fetchApi<{ profile: Profile; preferences: UserPreferences; subjects: Subject[]; clubs?: Club[] }>(
        '/auth/onboarding',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
  },

  dashboard: {
    get: () => fetchApi<DashboardResponse>('/dashboard'),
  },

  profile: {
    get: () => fetchApi<{ profile: Profile }>('/profile'),
    update: (payload: Partial<Profile>) =>
      fetchApi<{ profile: Profile }>('/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
  },

  preferences: {
    get: () => fetchApi<{ preferences: UserPreferences }>('/preferences'),
    update: (payload: Partial<UserPreferences>) =>
      fetchApi<{ preferences: UserPreferences }>('/preferences', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
  },

  subjects: {
    list: () => fetchApi<{ subjects: Subject[]; insights: AttendanceInsight[] }>('/subjects'),
    create: (payload: Partial<Subject> & { name: string }) =>
      fetchApi<{ subject: Subject; insight: AttendanceInsight }>('/subjects', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Partial<Subject>) =>
      fetchApi<{ subject?: Subject; subjects?: AttendanceInsight[] }>(`/subjects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) =>
      fetchApi<{ deleted: boolean }>(`/subjects/${id}`, { method: 'DELETE' }),
  },

  timetable: {
    list: () => fetchApi<{ timetable: TimetableEntry[] }>('/timetable'),
    scan: (formData: FormData) =>
      fetchApi<{ rows: ExtractedTimetableRow[]; source?: string }>('/timetable/scan', {
        method: 'POST',
        body: formData,
        isFormData: true,
      }),
    confirm: (rows: Array<Partial<TimetableEntry> & { subject_name: string }>) =>
      fetchApi<{ savedRows: TimetableEntry[]; calendarEvents: CalendarEvent[] }>(
        '/timetable/confirm',
        {
          method: 'POST',
          body: JSON.stringify({ rows }),
        }
      ),
    remove: (id: string) =>
      fetchApi<{ deleted: boolean }>(`/timetable/${id}`, { method: 'DELETE' }),
  },

  assignments: {
    list: () => fetchApi<{ assignments: Assignment[] }>('/assignments'),
    create: (payload: Partial<Assignment> & { title: string; deadline: string }) =>
      fetchApi<{ assignment: Assignment }>('/assignments', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Partial<Assignment>) =>
      fetchApi<{ assignment: Assignment }>(`/assignments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) =>
      fetchApi<{ deleted: boolean }>(`/assignments/${id}`, { method: 'DELETE' }),
  },

  exams: {
    list: () => fetchApi<{ exams: Exam[]; topics: ExamTopic[] }>('/exams'),
    create: (payload: {
      subject_name: string;
      title: string;
      exam_date: string;
      venue?: string;
      syllabus_summary?: string;
      available_daily_minutes?: number;
      difficulty?: 'easy' | 'medium' | 'hard';
      topics?: Array<{
        title: string;
        chapter?: string;
        difficulty?: 'easy' | 'medium' | 'hard';
        is_weak?: boolean;
        estimated_minutes?: number;
      }>;
    }) =>
      fetchApi<{ exam: Exam; topics: ExamTopic[] }>('/exams', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    updateTopic: (id: string, payload: Partial<ExamTopic>) =>
      fetchApi<{ topic: ExamTopic }>(`/exam-topics/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    generatePlan: (examId: string) =>
      fetchApi<{ summary: string; sessions: StudySession[]; events: CalendarEvent[] }>(
        `/exams/${examId}/generate-plan`,
        { method: 'POST' }
      ),
  },

  clubs: {
    list: () =>
      fetchApi<{ clubs: Club[]; tasks: ClubTask[]; conflicts: ScheduleConflict[] }>('/clubs'),
    create: (payload: { name: string; role?: string; color?: string; description?: string }) =>
      fetchApi<{ club: Club }>('/clubs', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createTask: (payload: {
      club_id: string;
      title: string;
      task_type?: ClubTask['task_type'];
      start_time: string;
      end_time: string;
      location?: string;
      priority?: Priority;
      notes?: string;
    }) =>
      fetchApi<{ task: ClubTask; event: CalendarEvent; conflicts: ScheduleConflict[] }>(
        '/club-tasks',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    updateTask: (id: string, payload: Partial<ClubTask>) =>
      fetchApi<{ task: ClubTask }>(`/club-tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
  },

  events: {
    list: () =>
      fetchApi<{
        events: CalendarEvent[];
        conflicts: ScheduleConflict[];
        burnout: { score: number; risk_level: string; alerts: BurnoutAlert[] };
      }>('/events'),
    create: (payload: Partial<CalendarEvent> & { title: string; category: CalendarEvent['category']; start_time: string; end_time: string }) =>
      fetchApi<{ event: CalendarEvent; conflicts: ScheduleConflict[] }>('/events', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Partial<CalendarEvent>) =>
      fetchApi<{ event: CalendarEvent; conflicts: ScheduleConflict[] }>(`/events/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) =>
      fetchApi<{ deleted: boolean }>(`/events/${id}`, { method: 'DELETE' }),
    exportIcs: () => fetchApi<string>('/events/export.ics'),
  },

  planner: {
    generate: (payload?: { weekStart?: string; apply?: boolean }) =>
      fetchApi<{
        events: CalendarEvent[];
        conflicts: ScheduleConflict[];
        unscheduled?: UnscheduledTask[];
        summary?: string;
      }>('/planner/generate', {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      }),
    replan: (payload?: { apply?: boolean; proposedEvents?: CalendarEvent[] }) =>
      fetchApi<{
        applied: boolean;
        events?: CalendarEvent[];
        proposedEvents?: CalendarEvent[];
        changes?: string[];
        conflicts?: ScheduleConflict[];
      }>('/planner/replan', {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      }),
    resolveConflict: (payload: {
      event_id: string;
      proposed_start?: string;
      proposed_end?: string;
    }) =>
      fetchApi<{ resolvedEvent: CalendarEvent; conflicts: ScheduleConflict[] }>(
        '/conflicts/resolve',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
  },

  smartInbox: {
    extract: (message: string) =>
      fetchApi<{ items: ExtractedInboxItem[]; mode?: string }>('/smart-inbox/extract', {
        method: 'POST',
        body: JSON.stringify({ message }),
      }),
    confirm: (items: ExtractedInboxItem[]) =>
      fetchApi<{
        savedCount: number;
        createdAssignments: Assignment[];
        createdEvents: CalendarEvent[];
        createdExams: Exam[];
      }>('/smart-inbox/confirm', {
        method: 'POST',
        body: JSON.stringify({ items }),
      }),
  },

  attendance: {
    get: () =>
      fetchApi<{ subjects: AttendanceInsight[]; records: AttendanceRecord[] }>('/attendance'),
    mark: (payload: {
      subject_id: string;
      status: 'present' | 'absent' | 'cancelled';
      date?: string;
      notes?: string;
    }) =>
      fetchApi<{ subjects: AttendanceInsight[]; records: AttendanceRecord[] }>(
        '/attendance/mark',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
  },

  focus: {
    list: () => fetchApi<{ sessions: FocusSession[] }>('/focus'),
    record: (payload: Omit<FocusSession, 'id' | 'user_id'>) =>
      fetchApi<{ session: FocusSession; sessions: FocusSession[] }>('/focus', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },

  assistant: {
    history: () => fetchApi<{ messages: AIConversationMessage[] }>('/assistant/history'),
    chat: (message: string) =>
      fetchApi<{
        userMessage: AIConversationMessage;
        assistantMessage: AIConversationMessage;
        provider: string;
        mode: string;
      }>('/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({ message }),
      }),
    confirmAction: (messageId: string, actionId: string) =>
      fetchApi<{ applied: boolean; summary: string }>('/assistant/confirm-action', {
        method: 'POST',
        body: JSON.stringify({ messageId, actionId }),
      }),
  },

  notifications: {
    list: () => fetchApi<{ notifications: Notification[]; unreadCount: number }>('/notifications'),
    markAllRead: () =>
      fetchApi<{ notifications: Notification[] }>('/notifications/read-all', {
        method: 'POST',
      }),
  },

  reminders: {
    list: () => fetchApi<{ reminders: DeadlineReminder[] }>('/reminders'),
  },

  ai: {
    priorityEngine: (payload?: {
      availableMinutes?: number;
      energyLevel?: 'low' | 'medium' | 'high';
    }) =>
      fetchApi<PriorityEngineResponse>('/ai/priority-engine', {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      }),
    workloadAnalysis: () =>
      fetchApi<{
        score: number;
        risk_level: 'balanced' | 'moderate' | 'high';
        alerts: BurnoutAlert[];
        conflicts: ScheduleConflict[];
        dailyBreakdown: Array<{
          date: string;
          academicHours: number;
          clubHours: number;
          totalHours: number;
        }>;
      }>('/ai/workload-analysis'),
  },

  achievements: {
    list: () =>
      fetchApi<{ achievements: AchievementItem[]; unlockedCount: number; totalXp: number }>(
        '/achievements'
      ),
  },
};
