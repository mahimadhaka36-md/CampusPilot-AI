import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Profile, UserPreferences } from '@campuspilot/shared';
import {
  api,
  clearStoredSession,
  getStoredToken,
  getStoredUserId,
  isDemoSession,
  setStoredSession,
  setStoredUserId,
} from './api';

export interface AuthStoreState {
  userId: string | null;
  profile: Profile | null;
  preferences: UserPreferences | null;
  isDemo: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<Profile>;
  register: (email: string, password: string, fullName: string) => Promise<Profile>;
  loginDemo: () => Promise<Profile>;
  logout: () => Promise<void>;
  setUserId: (id: string | null) => void;
  setProfile: React.Dispatch<React.SetStateAction<Profile | null>>;
  refreshProfile: () => Promise<void>;
}

const AuthStoreContext = createContext<AuthStoreState | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [userId, setUserIdState] = useState<string | null>(() => getStoredUserId());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [isDemo, setIsDemo] = useState<boolean>(() => isDemoSession());
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const setUserId = useCallback((id: string | null) => {
    setUserIdState(id);
    setStoredUserId(id);
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = getStoredToken();
    const storedId = getStoredUserId();
    if (!token && !storedId) {
      setProfile(null);
      setPreferences(null);
      setUserIdState(null);
      setIsDemo(false);
      setIsLoading(false);
      return;
    }

    try {
      const me = await api.auth.me();
      setProfile(me.profile);
      setPreferences(me.preferences);
      setUserId(me.profile.id);
      setIsDemo(me.isDemo);
    } catch {
      clearStoredSession();
      setProfile(null);
      setPreferences(null);
      setUserIdState(null);
      setIsDemo(false);
    } finally {
      setIsLoading(false);
    }
  }, [setUserId]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.auth.login({ email, password });
      setStoredSession(res.token, false, res.user.id);
      setUserIdState(res.user.id);
      setProfile(res.user);
      setIsDemo(false);
      await refreshProfile();
      return res.user;
    },
    [refreshProfile]
  );

  const register = useCallback(
    async (email: string, password: string, fullName: string) => {
      const res = await api.auth.signup({ email, password, full_name: fullName });
      setStoredSession(res.token, false, res.user.id);
      setUserIdState(res.user.id);
      setProfile(res.user);
      setIsDemo(false);
      await refreshProfile();
      return res.user;
    },
    [refreshProfile]
  );

  const loginDemo = useCallback(async () => {
    const res = await api.auth.demo();
    setStoredSession(res.token, true, res.user.id);
    setUserIdState(res.user.id);
    setProfile(res.user);
    setIsDemo(true);
    await refreshProfile();
    return res.user;
  }, [refreshProfile]);

  const logout = useCallback(async () => {
    clearStoredSession();
    setUserIdState(null);
    setProfile(null);
    setPreferences(null);
    setIsDemo(false);
  }, []);

  const value: AuthStoreState = {
    userId,
    profile,
    preferences,
    isDemo,
    isLoading,
    isAuthenticated: Boolean(profile || userId),
    login,
    register,
    loginDemo,
    logout,
    setUserId,
    setProfile,
    refreshProfile,
  };

  return React.createElement(AuthStoreContext.Provider, { value }, children);
}

export const AuthStoreProvider = StoreProvider;

export function useStore(): AuthStoreState {
  const ctx = useContext(AuthStoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside StoreProvider');
  }
  return ctx;
}

export const useAuthStore = useStore;
