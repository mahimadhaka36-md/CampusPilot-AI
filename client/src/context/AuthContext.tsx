import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Profile, UserPreferences } from '@campuspilot/shared';
import {
  apiRequest,
  clearStoredSession,
  getStoredToken,
  setStoredSession,
} from '../lib/api';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
export const supabaseClient =
  supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

interface AuthStatus {
  supabaseConfigured: boolean;
  aiConfigured: boolean;
  aiProvider: string;
  aiModel: string;
}

interface AuthContextValue {
  user: Profile | null;
  preferences: UserPreferences | null;
  isDemo: boolean;
  loading: boolean;
  status: AuthStatus | null;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, fullName: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  enterDemoMode: () => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<AuthStatus | null>(null);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setPreferences(null);
      setIsDemo(false);
      setLoading(false);
      return;
    }
    try {
      const me = await apiRequest<{
        profile: Profile;
        preferences: UserPreferences;
        isDemo: boolean;
      }>('/api/auth/me');
      setUser(me.profile);
      setPreferences(me.preferences);
      setIsDemo(me.isDemo);
    } catch {
      clearStoredSession();
      setUser(null);
      setPreferences(null);
      setIsDemo(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    apiRequest<AuthStatus>('/api/auth/status')
      .then(setStatus)
      .catch(() => {});

    if (supabaseClient) {
      supabaseClient.auth.getSession().then(({ data }) => {
        if (data.session?.access_token) {
          setStoredSession(data.session.access_token, false);
        }
        refreshUser();
      });
      const { data: sub } = supabaseClient.auth.onAuthStateChange((_event, session) => {
        if (session?.access_token) {
          setStoredSession(session.access_token, false);
          refreshUser();
        }
      });
      return () => sub.subscription.unsubscribe();
    } else {
      refreshUser();
    }
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: Profile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredSession(res.token, false);
    await refreshUser();
  };

  const signup = async (email: string, password: string, full_name: string) => {
    const res = await apiRequest<{ token: string; user: Profile }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, full_name }),
    });
    setStoredSession(res.token, false);
    await refreshUser();
  };

  const loginWithGoogle = async () => {
    if (!supabaseClient) {
      throw new Error(
        'Google OAuth requires Supabase configuration (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY).'
      );
    }
    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/dashboard' },
    });
    if (error) throw error;
  };

  const enterDemoMode = async () => {
    const res = await apiRequest<{ token: string; user: Profile }>('/api/auth/demo', {
      method: 'POST',
    });
    setStoredSession(res.token, true);
    await refreshUser();
  };

  const logout = async () => {
    if (supabaseClient) {
      await supabaseClient.auth.signOut().catch(() => {});
    }
    clearStoredSession();
    setUser(null);
    setPreferences(null);
    setIsDemo(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        preferences,
        isDemo,
        loading,
        status,
        login,
        signup,
        loginWithGoogle,
        enterDemoMode,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
