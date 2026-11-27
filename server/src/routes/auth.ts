import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import { OnboardingPayloadSchema } from '@campuspilot/shared';
import { getActiveAIConfig, isSupabaseConfigured } from '../config/env.js';
import { DEMO_USER_ID } from '../db/demoSeed.js';
import { dataStore } from '../db/store.js';
import {
  AuthenticatedRequest,
  DEMO_ACCESS_TOKEN,
  requireAuth,
  signLocalToken,
} from '../middleware/auth.js';

const router = Router();

const RegisterSchema = z
  .object({
    email: z.string().email('Valid email is required.'),
    password: z.string().min(6, 'Password must be at least 6 characters.'),
    full_name: z.string().min(1).optional(),
    fullName: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
  })
  .refine((d) => Boolean(d.full_name || d.fullName || d.name), {
    message: 'Full name is required.',
    path: ['full_name'],
  });

const LoginSchema = z.object({
  email: z.string().email('Valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

const ResetPasswordSchema = z.object({
  email: z.string().email('Valid email is required.'),
  new_password: z.string().min(6, 'New password must be at least 6 characters.').optional(),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.').optional(),
});

router.get('/status', (_req, res) => {
  const ai = getActiveAIConfig();
  res.json({
    supabaseConfigured: isSupabaseConfigured(),
    aiConfigured: ai.configured,
    aiProvider: ai.provider,
    aiModel: ai.model,
    demoAvailable: true,
  });
});

async function handleRegister(req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const password = parsed.data.password;
    const fullName = (parsed.data.full_name || parsed.data.fullName || parsed.data.name || '').trim();
    const sb = dataStore.getSupabaseAdmin();

    if (sb && isSupabaseConfigured()) {
      const { data, error } = await sb.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (error || !data.user) {
        res.status(400).json({ error: error?.message || 'Could not create Supabase user.' });
        return;
      }

      const dataset = dataStore.createEmptyUserDataset(data.user.id, email, fullName);
      await sb.from('profiles').upsert(dataset.profile);
      await sb.from('user_preferences').upsert(dataset.preferences);

      const signInRes = await sb.auth.signInWithPassword({ email, password });
      res.status(201).json({
        token: signInRes.data.session?.access_token || '',
        user: dataset.profile,
        userId: dataset.profile.id,
        authMode: 'supabase',
      });
      return;
    }

    try {
      const profile = dataStore.registerLocalUser(email, password, fullName);
      const token = signLocalToken(profile.id, profile.email);
      res.status(201).json({
        token,
        user: profile,
        userId: profile.id,
        authMode: 'local',
      });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
  }
}

router.post('/register', handleRegister);
router.post('/signup', handleRegister);

router.post('/login', async (req, res) => {
  try {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid email and password are required.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const password = parsed.data.password;
    const sb = dataStore.getSupabaseAdmin();

    if (sb && isSupabaseConfigured()) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data.session || !data.user) {
        res.status(401).json({ error: error?.message || 'Invalid credentials.' });
        return;
      }
      const ds = await dataStore.getUserDataset(data.user.id);
      res.json({
        token: data.session.access_token,
        user: ds.profile,
        userId: ds.profile.id,
        authMode: 'supabase',
      });
      return;
    }

    const profile = dataStore.authenticateLocalUser(email, password);
    if (!profile) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signLocalToken(profile.id, profile.email);
    res.json({
      token,
      user: profile,
      userId: profile.id,
      authMode: 'local',
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed.' });
  }
});

function handleDemoLogin(_req: AuthenticatedRequest, res: import('express').Response) {
  try {
    const ds = dataStore.resetDemoData();
    res.json({
      token: DEMO_ACCESS_TOKEN,
      user: ds.profile,
      userId: DEMO_USER_ID,
      isDemo: true,
      authMode: 'demo',
      banner: 'Buildathon Demo Mode — B.Tech CSE Semester 5 sample workspace (isolated from real accounts).',
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to initialize demo session.' });
  }
}

router.post('/demo-login', handleDemoLogin);
router.post('/demo', handleDemoLogin);

router.post('/reset-password', async (req, res) => {
  try {
    const parsed = ResetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid email is required.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const newPassword = parsed.data.new_password || parsed.data.newPassword;
    const sb = dataStore.getSupabaseAdmin();

    if (sb && isSupabaseConfigured()) {
      const { error } = await sb.auth.resetPasswordForEmail(email);
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ message: 'Password reset email dispatched via Supabase Auth.' });
      return;
    }

    if (newPassword) {
      const updated = dataStore.updateLocalPassword(email, newPassword);
      if (!updated) {
        res.status(404).json({ error: 'No local account found for that email.' });
        return;
      }
      res.json({ message: 'Password updated successfully for local account.' });
      return;
    }

    res.json({
      message:
        'If an account exists for that email, password reset instructions have been prepared (in local mode, supply new_password to reset immediately).',
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Password reset failed.' });
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const ds = await dataStore.getUserDataset(req.userId!);
    res.json({
      profile: ds.profile,
      preferences: ds.preferences,
      isDemo: Boolean(req.isDemo || req.userId === DEMO_USER_ID),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load profile.' });
  }
});

router.post('/onboarding', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = OnboardingPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid onboarding payload.' });
      return;
    }

    const data = parsed.data;
    const userId = req.userId!;
    const now = new Date().toISOString();
    const palette = ['#6366f1', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899'];

    const updated = await dataStore.saveUserDataset(userId, (ds) => {
      ds.profile = {
        ...ds.profile,
        full_name: data.full_name,
        university: data.university,
        degree: data.degree,
        semester: data.semester,
        academic_goals: data.academic_goals,
        onboarding_completed: true,
        updated_at: now,
      };
      ds.preferences = {
        ...ds.preferences,
        timezone: data.timezone,
        wake_time: data.wake_time,
        sleep_time: data.sleep_time,
        preferred_study_start: data.preferred_study_start,
        preferred_study_end: data.preferred_study_end,
        daily_study_hours_target: data.daily_study_hours_target,
        study_session_duration_min: data.study_session_duration_min,
        daily_availability: data.daily_availability || ds.preferences.daily_availability,
        updated_at: now,
      };

      if (!req.isDemo) {
        ds.subjects = data.subjects.map((s, idx) => ({
          id: uuid(),
          user_id: userId,
          name: s.name,
          code: s.code,
          color: palette[idx % palette.length],
          faculty_name: s.faculty_name,
          required_attendance_pct: s.required_attendance_pct,
          total_lectures: 0,
          attended_lectures: 0,
          created_at: now,
        }));
        ds.clubs = data.clubs.map((c, idx) => ({
          id: uuid(),
          user_id: userId,
          name: c.name,
          role: c.role,
          color: palette[(idx + 2) % palette.length],
          description: '',
          created_at: now,
        }));
      }
    });

    await dataStore.upsertSupabaseRecord(userId, 'profiles', updated.profile);
    await dataStore.upsertSupabaseRecord(userId, 'user_preferences', updated.preferences);
    for (const subj of updated.subjects) {
      await dataStore.upsertSupabaseRecord(userId, 'subjects', subj);
    }
    for (const club of updated.clubs) {
      await dataStore.upsertSupabaseRecord(userId, 'clubs', club);
    }

    res.json({
      profile: updated.profile,
      preferences: updated.preferences,
      subjects: updated.subjects,
      clubs: updated.clubs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Onboarding failed.' });
  }
});

export default router;
