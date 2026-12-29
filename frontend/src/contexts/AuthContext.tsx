import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ThemeMode, UserProfile } from '@myfin/shared';
import { api, setCsrfToken } from '../services/api';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  version: string;
  theme: ThemeMode;
  isOnline: boolean;
  login: (username: string, password: string) => Promise<void>;
  setupAccount: (setupToken: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateSettings: (data: {
    defaultWalletId?: string | null;
    timezone?: string;
    theme?: ThemeMode;
    retainReceipts?: boolean;
  }) => Promise<UserProfile>;
  setLocalTheme: (theme: ThemeMode) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyThemeToDom(theme: ThemeMode) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('myfin_theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'light' ? '#F6F5F0' : '#101815');
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState('1.0.0');
  const [theme, setTheme] = useState<ThemeMode>(() =>
    localStorage.getItem('myfin_theme') === 'light' ? 'light' : 'dark'
  );
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.me();
      setUser(res.user);
      setCsrfToken(res.csrfToken);
      setVersion(res.version || '1.0.0');
      setTheme(res.user.theme);
    } catch {
      setUser(null);
      setCsrfToken('');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.login(username, password);
    setCsrfToken(res.csrfToken);
    setUser(res.user);
    setTheme(res.user.theme);
  }, []);

  const setupAccount = useCallback(async (setupToken: string, username: string, password: string) => {
    const res = await api.setupAccount(setupToken, username, password);
    setCsrfToken(res.csrfToken);
    setUser(res.user);
    setTheme(res.user.theme);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setCsrfToken('');
    }
  }, []);

  const updateSettings = useCallback(
    async (data: {
      defaultWalletId?: string | null;
      timezone?: string;
      theme?: ThemeMode;
      retainReceipts?: boolean;
    }) => {
      const res = await api.updateSettings(data);
      setUser(res.user);
      if (data.theme) setTheme(data.theme);
      return res.user;
    },
    []
  );

  const setLocalTheme = useCallback((next: ThemeMode) => {
    setTheme(next);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        version,
        theme,
        isOnline,
        login,
        setupAccount,
        logout,
        refreshUser,
        updateSettings,
        setLocalTheme,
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
