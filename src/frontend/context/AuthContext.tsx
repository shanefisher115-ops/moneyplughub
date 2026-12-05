import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User, AuthResponse, ApiResponse } from '../../types';

/**
 * Demo mode (fake "Instant Enter" sessions, offline fallbacks) is OFF unless the build sets
 * VITE_DEMO_MODE=true. Never enable it on the live site: it bypasses real sign-in.
 */
export const DEMO_MODE = (import.meta as any).env?.VITE_DEMO_MODE === 'true';

export type LoginResult =
  | { success: true; mfaRequired?: false; message?: string; role?: string }
  | { success: true; mfaRequired: true }
  | { success: false; error: string };

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  /** True when this session has verified a second factor (needed before bank linking). */
  mfaVerified: boolean;
  /** True when the account has authenticator-app MFA turned on. */
  mfaEnabled: boolean;
  /** Set while waiting for the 6-digit code after a correct password. */
  pendingMfa: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  completeMfaLogin: (code: string) => Promise<{ success: boolean; error?: string; message?: string; role?: string }>;
  cancelMfaLogin: () => void;
  /** Stores a new session token returned by MFA endpoints (enable / step-up / disable). */
  adoptToken: (newToken: string) => void;
  register: (email: string, password: string, displayName: string, referralCode?: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  loginAsGuest: (asAdmin?: boolean) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEMO_USER: User = {
  id: 'usr_demo_creator',
  email: 'demo@moneyplughub.com',
  display_name: 'Demo Creator',
  role: 'user',
  referral_code: 'DEMO777',
  referrer_user_id: null,
  referral_count: 128,
  commission_balance: 14250.0,
  pending_balance: 3820.0,
  lifetime_earnings: 48920.0,
  total_referrals: 128,
  active_referrals: 94,
  level: 10,
  xp: 48500,
  streak_days: 14,
  tier_title: 'Apex Sovereign',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

async function readJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null; // e.g. HTML from a static host when the API isn't reachable
  }
}

function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* ignore */ }
}
function safeRemove(key: string) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => safeGet('mph_token'));
  const [user, setUser] = useState<User | null>(() => {
    if (!safeGet('mph_token')) return null;
    try {
      const saved = safeGet('mph_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => !!safeGet('mph_token'));
  const [mfaVerified, setMfaVerified] = useState(false);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaToken, setMfaToken] = useState<string | null>(null);

  const storeSession = (newToken: string, newUser: User | null) => {
    safeSet('mph_token', newToken);
    if (newUser) safeSet('mph_user', JSON.stringify(newUser));
    setToken(newToken);
    if (newUser) setUser(newUser);
  };

  const clearSession = () => {
    safeRemove('mph_token');
    safeRemove('mph_user');
    setToken(null);
    setUser(null);
    setMfaVerified(false);
    setMfaEnabled(false);
  };

  const loginAsGuest = (asAdmin: boolean = false) => {
    if (!DEMO_MODE) {
      console.warn('loginAsGuest is disabled outside demo mode.');
      return;
    }
    const guestUser: User = { ...DEMO_USER, id: asAdmin ? 'usr_demo_admin' : DEMO_USER.id, role: asAdmin ? 'admin' : 'user' };
    // Demo tokens are not valid on the server; every API call will be rejected.
    storeSession('demo_session_' + Date.now(), guestUser);
  };

  const refreshUser = async () => {
    const activeToken = token || safeGet('mph_token');
    if (!activeToken || activeToken.startsWith('demo_session_')) {
      setIsLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${activeToken}` },
        credentials: 'include',
      });
      if (res.status === 401 || res.status === 403) {
        clearSession(); // expired or revoked: send them to sign in again
        return;
      }
      const data = await readJson<ApiResponse<User & { mfa?: { enabled: boolean; session_verified: boolean } }>>(res);
      if (res.ok && data?.success && data.data) {
        const { mfa, ...profile } = data.data as any;
        setUser(profile);
        safeSet('mph_user', JSON.stringify(profile));
        setMfaEnabled(!!mfa?.enabled);
        setMfaVerified(!!mfa?.session_verified);
      }
    } catch {
      // Network hiccup: keep the cached profile; the server still enforces auth on every call.
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const login = async (email: string, password: string): Promise<LoginResult> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const result = await readJson<ApiResponse<any>>(res);
      if (!res.ok || !result?.success || !result.data) {
        return { success: false, error: result?.error || (res.status === 429 ? 'Too many attempts. Please wait.' : 'Sign-in failed.') };
      }
      if (result.data.mfa_required) {
        setMfaToken(result.data.mfa_token);
        return { success: true, mfaRequired: true };
      }
      const { token: newToken, user: newUser } = result.data as AuthResponse;
      storeSession(newToken, newUser);
      return { success: true, role: newUser?.role };
    } catch {
      return { success: false, error: 'Could not reach the server. Check your connection and try again.' };
    }
  };

  const completeMfaLogin = async (code: string) => {
    if (!mfaToken) return { success: false, error: 'Sign-in timed out. Please enter your password again.' };
    try {
      const res = await fetch('/api/auth/login/mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ mfa_token: mfaToken, code }),
      });
      const result = await readJson<ApiResponse<AuthResponse> & { code?: string }>(res);
      if (!res.ok || !result?.success || !result.data) {
        if (result?.code === 'mfa_challenge_expired') setMfaToken(null);
        return { success: false, error: result?.error || 'Invalid code.' };
      }
      setMfaToken(null);
      storeSession(result.data.token, result.data.user);
      setMfaVerified(true);
      setMfaEnabled(true);
      return { success: true, message: result.message, role: result.data.user?.role };
    } catch {
      return { success: false, error: 'Could not reach the server. Try again.' };
    }
  };

  const cancelMfaLogin = () => setMfaToken(null);

  const adoptToken = (newToken: string) => {
    safeSet('mph_token', newToken);
    setToken(newToken); // triggers refreshUser, which re-reads mfa flags
  };

  const register = async (email: string, password: string, displayName: string, referralCode?: string) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password, display_name: displayName, referral_code: referralCode || undefined }),
      });
      const result = await readJson<ApiResponse<AuthResponse>>(res);
      if (!res.ok || !result?.success || !result.data) {
        return { success: false, error: result?.error || 'Registration failed.' };
      }
      storeSession(result.data.token, result.data.user);
      return { success: true, message: result.message };
    } catch {
      return { success: false, error: 'Could not reach the server. Check your connection and try again.' };
    }
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore
    } finally {
      setMfaToken(null);
      clearSession();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        mfaVerified,
        mfaEnabled,
        pendingMfa: !!mfaToken,
        login,
        completeMfaLogin,
        cancelMfaLogin,
        adoptToken,
        register,
        loginAsGuest,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
