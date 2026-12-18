import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { TeacherProfile } from '../core/types';
import { saveTeacherRow } from './syncRemote';
import { isSupabaseConfigured, supabase } from './supabase';

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
}

export type AuthStatus = 'loading' | 'guest' | 'authenticated';

const PREVIEW_SESSION_KEY = 'tsek.preview.session';
const PROFILE_PREFIX = 'tsek.profile.';

const DEFAULT_PROFILE: TeacherProfile = {
  name: '',
  displayName: '',
  school: '',
  gradeLevels: [],
  sections: [],
  theme: 'system',
  onboardingCompleted: false,
};

function readProfile(userId: string): TeacherProfile {
  if (typeof window === 'undefined') return DEFAULT_PROFILE;
  try {
    const raw = window.localStorage.getItem(PROFILE_PREFIX + userId);
    if (!raw) return DEFAULT_PROFILE;
    return { ...DEFAULT_PROFILE, ...(JSON.parse(raw) as Partial<TeacherProfile>) };
  } catch {
    return DEFAULT_PROFILE;
  }
}

function writeProfile(userId: string, profile: TeacherProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROFILE_PREFIX + userId, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

function previewUserIdForEmail(email: string): string {
  let h = 0;
  for (const ch of email.trim().toLowerCase()) {
    h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return `preview_${h.toString(36)}`;
}

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  profile: TeacherProfile | null;
  isPreviewAuth: boolean;
  signInWithGoogle: () => Promise<{ error?: string }>;
  sendMagicLink: (email: string) => Promise<{ error?: string; previewLinkReady?: boolean }>;
  completePreviewMagicLink: (email: string) => void;
  updateProfile: (patch: Partial<TeacherProfile>) => Promise<void>;
  completeOnboarding: (patch: Partial<TeacherProfile>) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  status: 'guest',
  user: null,
  profile: null,
  isPreviewAuth: true,
  signInWithGoogle: async () => ({}),
  sendMagicLink: async () => ({}),
  completePreviewMagicLink: () => {},
  updateProfile: async () => {},
  completeOnboarding: async () => {},
  signOut: async () => {},
});

function buildRedirectUrl(): string {
  if (typeof window === 'undefined') return '/';
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${window.location.origin}${normalizedBase}auth/callback`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<TeacherProfile | null>(null);

  const applyAuthenticatedUser = useCallback((nextUser: AuthUser, metaProfile?: Partial<TeacherProfile>) => {
    const stored = readProfile(nextUser.id);
    const merged: TeacherProfile = {
      ...stored,
      ...metaProfile,
      name: metaProfile?.name || stored.name || nextUser.name || '',
    };
    writeProfile(nextUser.id, merged);
    setUser(nextUser);
    setProfile(merged);
    setStatus('authenticated');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!supabase) {
      try {
        const raw = window.localStorage.getItem(PREVIEW_SESSION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as AuthUser;
          if (parsed?.id) {
            applyAuthenticatedUser(parsed);
            return;
          }
        }
      } catch {
        // Ignore malformed preview session
      }
      setUser(null);
      setProfile(null);
      setStatus('guest');
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const sessionUser = data.session?.user;
      if (sessionUser) {
        const meta = sessionUser.user_metadata as Partial<TeacherProfile> & { full_name?: string };
        applyAuthenticatedUser(
          {
            id: sessionUser.id,
            email: sessionUser.email || '',
            name: meta?.full_name || meta?.name || '',
          },
          meta
        );
      } else {
        setUser(null);
        setProfile(null);
        setStatus('guest');
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const sessionUser = session?.user;
      if (sessionUser) {
        const meta = sessionUser.user_metadata as Partial<TeacherProfile> & { full_name?: string };
        applyAuthenticatedUser(
          {
            id: sessionUser.id,
            email: sessionUser.email || '',
            name: meta?.full_name || meta?.name || '',
          },
          meta
        );
      } else {
        setUser(null);
        setProfile(null);
        setStatus('guest');
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [applyAuthenticatedUser]);

  // Apply saved profile theme only when no explicit color-scheme override exists
  useEffect(() => {
    if (typeof document === 'undefined') return;
    try {
      const stored = window.localStorage.getItem('color-scheme');
      if (stored === 'light' || stored === 'dark') return;
    } catch {
      // Ignore storage access errors
    }
    const theme = profile?.theme;
    if (theme === 'light' || theme === 'dark') {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
      if (meta) meta.content = theme;
      document.documentElement.dataset.theme = theme;
    }
  }, [profile?.theme]);

  const signInWithGoogle = useCallback(async (): Promise<{ error?: string }> => {
    if (supabase) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: buildRedirectUrl() },
      });
      return error ? { error: error.message } : {};
    }

    // Without Supabase there is no Google sign-in. Never pretend one happened.
    return { error: 'Google sign-in isn’t switched on yet.' };
  }, []);

  const sendMagicLink = useCallback(
    async (email: string): Promise<{ error?: string; previewLinkReady?: boolean }> => {
      const cleanEmail = email.trim();
      if (supabase) {
        const { error } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: {
            emailRedirectTo: buildRedirectUrl(),
            shouldCreateUser: true,
          },
        });
        return error ? { error: error.message } : {};
      }
      return { previewLinkReady: true };
    },
    []
  );

  const completePreviewMagicLink = useCallback(
    (email: string) => {
      const cleanEmail = email.trim().toLowerCase();
      const previewUser: AuthUser = {
        id: previewUserIdForEmail(cleanEmail),
        email: cleanEmail,
      };
      window.localStorage.setItem(PREVIEW_SESSION_KEY, JSON.stringify(previewUser));
      applyAuthenticatedUser(previewUser);
    },
    [applyAuthenticatedUser]
  );

  const updateProfile = useCallback(
    async (patch: Partial<TeacherProfile>) => {
      if (!user) return;
      const next: TeacherProfile = {
        ...(profile || DEFAULT_PROFILE),
        ...patch,
      };
      writeProfile(user.id, next);
      setProfile(next);
      if (supabase) {
        await supabase.auth.updateUser({ data: next }).catch(() => {});
        await saveTeacherRow(supabase, user.id, next).catch(() => {});
      }
    },
    [user, profile]
  );

  const completeOnboarding = useCallback(
    async (patch: Partial<TeacherProfile>) => {
      await updateProfile({ ...patch, onboardingCompleted: true });
    },
    [updateProfile]
  );

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    } else if (typeof window !== 'undefined') {
      window.localStorage.removeItem(PREVIEW_SESSION_KEY);
    }
    setUser(null);
    setProfile(null);
    setStatus('guest');
  }, []);

  return (
    <AuthContext.Provider
      value={{
        status,
        user,
        profile,
        isPreviewAuth: !isSupabaseConfigured,
        signInWithGoogle,
        sendMagicLink,
        completePreviewMagicLink,
        updateProfile,
        completeOnboarding,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
