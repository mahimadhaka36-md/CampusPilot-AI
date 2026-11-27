import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { env, isSupabaseConfigured } from '../config/env.js';
import { DEMO_USER_ID } from '../db/demoSeed.js';
import { dataStore } from '../db/store.js';

export const DEMO_ACCESS_TOKEN = 'campuspilot-demo-session-v1';

// Deterministic dev fallback signing secret derived from process/env (never exposed to client)
const TOKEN_SECRET =
  process.env.SESSION_SECRET ||
  env.supabaseServiceRoleKey ||
  crypto.createHash('sha256').update(`campuspilot-local-${process.cwd()}`).digest('hex');

export interface AuthenticatedRequest extends Request {
  userId?: string;
  isDemo?: boolean;
}

export function signLocalToken(userId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, email, iat: Date.now(), exp: Date.now() + 7 * 86400000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `local.${payload}.${sig}`;
}

export function verifyLocalToken(token: string): { sub: string; email: string } | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'local') return null;
  const [, payload, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      sub: string;
      email: string;
      exp: number;
    };
    if (Date.now() > parsed.exp) return null;
    return { sub: parsed.sub, email: parsed.email };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (token) {
      // Strictly isolated Demo Mode token
      if (token === DEMO_ACCESS_TOKEN) {
        req.userId = DEMO_USER_ID;
        req.isDemo = true;
        next();
        return;
      }

      // Local signed token
      if (token.startsWith('local.')) {
        const verified = verifyLocalToken(token);
        if (!verified || verified.sub === DEMO_USER_ID) {
          res.status(401).json({ error: 'Invalid or expired session token.' });
          return;
        }
        req.userId = verified.sub;
        req.isDemo = false;
        next();
        return;
      }

      // Supabase JWT verification
      const sb = dataStore.getSupabaseAdmin();
      if (sb && isSupabaseConfigured()) {
        const { data, error } = await sb.auth.getUser(token);
        if (error || !data.user) {
          res.status(401).json({ error: 'Invalid or expired Supabase session.' });
          return;
        }
        req.userId = data.user.id;
        req.isDemo = false;
        next();
        return;
      }

      res.status(401).json({ error: 'Unsupported or invalid authentication token.' });
      return;
    }

    // Local development header extraction via X-User-Id
    const rawHeaderUserId = req.header('x-user-id')?.trim();
    if (rawHeaderUserId && (env.nodeEnv !== 'production' || !isSupabaseConfigured())) {
      if (!/^[a-zA-Z0-9_-]{2,128}$/.test(rawHeaderUserId)) {
        res.status(400).json({ error: 'Invalid X-User-Id header format.' });
        return;
      }
      req.userId = rawHeaderUserId;
      req.isDemo = rawHeaderUserId === DEMO_USER_ID;
      next();
      return;
    }

    res.status(401).json({
      error: 'Authentication required. Provide a Bearer token or X-User-Id header (local dev).',
    });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Authentication verification failed.',
    });
  }
}

export const authenticateUser = requireAuth;
