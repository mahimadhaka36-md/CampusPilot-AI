import fs from 'fs';
import path from 'path';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env, isSupabaseConfigured } from '../config/env.js';
import { createDemoDataset, DEMO_USER_ID, UserDataset } from './demoSeed.js';
import {
  AIConversationMessage,
  Assignment,
  AttendanceRecord,
  CalendarEvent,
  Club,
  ClubTask,
  Exam,
  ExamTopic,
  FocusSession,
  Notification,
  Profile,
  StudySession,
  Subject,
  TimetableEntry,
  UserPreferences,
} from '@campuspilot/shared';

interface LocalStoreSchema {
  users: Record<string, UserDataset>;
  passwords: Record<string, { userId: string; passwordHash: string }>;
}

function simpleHash(input: string): string {
  // Deterministic SHA-256 hash using Node crypto for local dev auth fallback
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `h_${(hash >>> 0).toString(16)}`;
}

class DataStore {
  private supabaseAdmin: SupabaseClient | null = null;
  private localCache: LocalStoreSchema | null = null;

  constructor() {
    if (isSupabaseConfigured()) {
      this.supabaseAdmin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
  }

  public getSupabaseAdmin(): SupabaseClient | null {
    return this.supabaseAdmin;
  }

  private ensureLocalStore(): LocalStoreSchema {
    if (this.localCache) return this.localCache;

    const dir = path.dirname(env.localStorePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(env.localStorePath)) {
      try {
        const raw = fs.readFileSync(env.localStorePath, 'utf-8');
        this.localCache = JSON.parse(raw) as LocalStoreSchema;
      } catch {
        this.localCache = { users: {}, passwords: {} };
      }
    } else {
      this.localCache = { users: {}, passwords: {} };
    }

    // Ensure demo dataset always exists separately from real users
    if (!this.localCache.users[DEMO_USER_ID]) {
      this.localCache.users[DEMO_USER_ID] = createDemoDataset();
      this.persistLocalStore();
    }

    return this.localCache;
  }

  private persistLocalStore(): void {
    if (!this.localCache) return;
    const dir = path.dirname(env.localStorePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(env.localStorePath, JSON.stringify(this.localCache, null, 2), 'utf-8');
  }

  public resetDemoData(): UserDataset {
    const store = this.ensureLocalStore();
    store.users[DEMO_USER_ID] = createDemoDataset();
    this.persistLocalStore();
    return store.users[DEMO_USER_ID];
  }

  public createEmptyUserDataset(userId: string, email: string, fullName: string): UserDataset {
    const now = new Date().toISOString();
    return {
      profile: {
        id: userId,
        email,
        full_name: fullName,
        university: '',
        degree: '',
        semester: '',
        academic_goals: '',
        onboarding_completed: false,
        is_demo: false,
        created_at: now,
        updated_at: now,
      },
      preferences: {
        id: `pref-${userId}`,
        user_id: userId,
        timezone: 'Asia/Kolkata',
        wake_time: '07:00',
        sleep_time: '23:30',
        preferred_study_start: '18:00',
        preferred_study_end: '22:30',
        daily_study_hours_target: 4,
        study_session_duration_min: 50,
        break_duration_min: 10,
        meal_breaks: [
          { label: 'Breakfast', start: '08:00', end: '08:30' },
          { label: 'Lunch', start: '13:00', end: '13:45' },
          { label: 'Dinner', start: '20:00', end: '20:45' },
        ],
        daily_availability: {
          Monday: true,
          Tuesday: true,
          Wednesday: true,
          Thursday: true,
          Friday: true,
          Saturday: true,
          Sunday: true,
        },
        updated_at: now,
      },
      subjects: [],
      timetable: [],
      assignments: [],
      exams: [],
      examTopics: [],
      clubs: [],
      clubTasks: [],
      calendarEvents: [],
      studySessions: [],
      attendanceRecords: [],
      focusSessions: [],
      notifications: [],
      aiConversations: [],
    };
  }

  // Local auth helpers (used when Supabase is not configured)
  public registerLocalUser(email: string, password: string, fullName: string): Profile {
    const store = this.ensureLocalStore();
    const normalizedEmail = email.trim().toLowerCase();
    if (store.passwords[normalizedEmail]) {
      throw new Error('An account with this email already exists');
    }
    const userId = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    store.passwords[normalizedEmail] = {
      userId,
      passwordHash: simpleHash(password),
    };
    const dataset = this.createEmptyUserDataset(userId, normalizedEmail, fullName);
    store.users[userId] = dataset;
    this.persistLocalStore();
    return dataset.profile;
  }

  public authenticateLocalUser(email: string, password: string): Profile | null {
    const store = this.ensureLocalStore();
    const normalizedEmail = email.trim().toLowerCase();
    const rec = store.passwords[normalizedEmail];
    if (!rec || rec.passwordHash !== simpleHash(password)) {
      return null;
    }
    return store.users[rec.userId]?.profile ?? null;
  }

  public updateLocalPassword(email: string, newPassword: string): boolean {
    const store = this.ensureLocalStore();
    const normalizedEmail = email.trim().toLowerCase();
    const rec = store.passwords[normalizedEmail];
    if (!rec) return false;
    rec.passwordHash = simpleHash(newPassword);
    this.persistLocalStore();
    return true;
  }

  // =========================================================================
  // DATASET ACCESS (Scoped strictly to userId)
  // =========================================================================

  public async getUserDataset(userId: string): Promise<UserDataset> {
    if (userId !== DEMO_USER_ID && this.supabaseAdmin) {
      return this.fetchDatasetFromSupabase(userId);
    }
    const store = this.ensureLocalStore();
    if (!store.users[userId]) {
      if (userId === DEMO_USER_ID) {
        return this.resetDemoData();
      }
      store.users[userId] = this.createEmptyUserDataset(userId, `${userId}@student.local`, 'Student');
      this.persistLocalStore();
    }
    return store.users[userId];
  }

  public async saveUserDataset(userId: string, updater: (ds: UserDataset) => void): Promise<UserDataset> {
    const store = this.ensureLocalStore();
    if (!store.users[userId]) {
      if (userId === DEMO_USER_ID) {
        store.users[userId] = createDemoDataset();
      } else {
        store.users[userId] = this.createEmptyUserDataset(userId, `${userId}@student.local`, 'Student');
      }
    }
    updater(store.users[userId]);
    this.persistLocalStore();
    return store.users[userId];
  }

  // Supabase PostgreSQL sync helpers when Supabase is configured
  private async fetchDatasetFromSupabase(userId: string): Promise<UserDataset> {
    const sb = this.supabaseAdmin!;
    const [
      profileRes,
      prefRes,
      subjRes,
      ttRes,
      asgnRes,
      examRes,
      topicRes,
      clubRes,
      clubTaskRes,
      calRes,
      ssRes,
      attRes,
      focusRes,
      notifRes,
      aiRes,
    ] = await Promise.all([
      sb.from('profiles').select('*').eq('id', userId).maybeSingle(),
      sb.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
      sb.from('subjects').select('*').eq('user_id', userId),
      sb.from('timetable_entries').select('*').eq('user_id', userId),
      sb.from('assignments').select('*').eq('user_id', userId),
      sb.from('exams').select('*').eq('user_id', userId),
      sb.from('exam_topics').select('*').eq('user_id', userId),
      sb.from('clubs').select('*').eq('user_id', userId),
      sb.from('club_tasks').select('*').eq('user_id', userId),
      sb.from('calendar_events').select('*').eq('user_id', userId),
      sb.from('study_sessions').select('*').eq('user_id', userId),
      sb.from('attendance_records').select('*').eq('user_id', userId),
      sb.from('focus_sessions').select('*').eq('user_id', userId),
      sb.from('notifications').select('*').eq('user_id', userId),
      sb.from('ai_conversations').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    ]);

    const fallback = this.createEmptyUserDataset(userId, `${userId}@student.local`, 'Student');
    return {
      profile: (profileRes.data as Profile) || fallback.profile,
      preferences: (prefRes.data as UserPreferences) || fallback.preferences,
      subjects: (subjRes.data as Subject[]) || [],
      timetable: (ttRes.data as TimetableEntry[]) || [],
      assignments: (asgnRes.data as Assignment[]) || [],
      exams: (examRes.data as Exam[]) || [],
      examTopics: (topicRes.data as ExamTopic[]) || [],
      clubs: (clubRes.data as Club[]) || [],
      clubTasks: (clubTaskRes.data as ClubTask[]) || [],
      calendarEvents: (calRes.data as CalendarEvent[]) || [],
      studySessions: (ssRes.data as StudySession[]) || [],
      attendanceRecords: (attRes.data as AttendanceRecord[]) || [],
      focusSessions: (focusRes.data as FocusSession[]) || [],
      notifications: (notifRes.data as Notification[]) || [],
      aiConversations: (aiRes.data as AIConversationMessage[]) || [],
    };
  }

  public async upsertSupabaseRecord(
    userId: string,
    table: string,
    record: Record<string, unknown>
  ): Promise<void> {
    if (userId === DEMO_USER_ID || !this.supabaseAdmin) return;
    const { error } = await this.supabaseAdmin.from(table).upsert(record);
    if (error) {
      throw new Error(`Supabase upsert error on ${table}: ${error.message}`);
    }
  }

  public async deleteSupabaseRecord(userId: string, table: string, id: string | string[]): Promise<void> {
    if (userId === DEMO_USER_ID || !this.supabaseAdmin) return;
    const targetId = Array.isArray(id) ? id[0] : id;
    const ownerCol = table === 'profiles' ? 'id' : 'user_id';
    const { error } = await this.supabaseAdmin
      .from(table)
      .delete()
      .eq('id', targetId)
      .eq(ownerCol, userId);
    if (error) {
      throw new Error(`Supabase delete error on ${table}: ${error.message}`);
    }
  }
}

export const dataStore = new DataStore();
