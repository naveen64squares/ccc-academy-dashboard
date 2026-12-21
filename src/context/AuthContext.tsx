import React, { createContext, useContext, useEffect, useState } from 'react';
import { DEMO_ADMIN_ACCOUNTS, DEMO_PROFILES } from '../data/mockData';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Profile, UserRole } from '../types/database';

interface AuthContextValue {
  user: Profile | null;
  loading: boolean;
  isDemoMode: boolean;
  supabaseReady: boolean;
  setDemoMode: (enabled: boolean) => void;
  loginWithEmail: (email: string, password: string) => Promise<{ error: string | null }>;
  loginWithGoogle: () => Promise<{ error: string | null; demoNotice?: string }>;
  loginAsDemoRole: (role: UserRole, adminKey?: keyof typeof DEMO_ADMIN_ACCOUNTS) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STORAGE_DEMO_KEY = 'ccc_demo_mode';
const STORAGE_USER_KEY = 'ccc_demo_role';
const STORAGE_PROFILE_KEY = 'ccc_demo_profile';

const ADMIN_EMAIL_MAP: Record<string, Profile> = {
  'coimbatorechesscentre@gmail.com': DEMO_ADMIN_ACCOUNTS.dhanasekar,
  'naveen64squares@gmail.com': DEMO_ADMIN_ACCOUNTS.naveenkumar,
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_DEMO_KEY);
    if (saved !== null) return saved === 'true';
    return !isSupabaseConfigured;
  });

  const [user, setUser] = useState<Profile | null>(() => {
    const savedProfile = localStorage.getItem(STORAGE_PROFILE_KEY);
    if (!isSupabaseConfigured && savedProfile) {
      try {
        return JSON.parse(savedProfile) as Profile;
      } catch {
        // fallback below
      }
    }
    const savedRole = localStorage.getItem(STORAGE_USER_KEY) as UserRole | null;
    if (!isSupabaseConfigured && savedRole && DEMO_PROFILES[savedRole]) {
      return DEMO_PROFILES[savedRole];
    }
    return null;
  });

  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_DEMO_KEY, String(isDemoMode));
  }, [isDemoMode]);

  useEffect(() => {
    const client = supabase;
    if (isDemoMode || !client) return;

    let mounted = true;

    const resolveSessionProfile = async (sessionUser: {
      id: string;
      email?: string | null;
      user_metadata?: Record<string, unknown>;
    }) => {
      const emailLower = (sessionUser.email ?? '').trim().toLowerCase();
      const { data: profile } = await client
        .from('profiles')
        .select('*')
        .eq('id', sessionUser.id)
        .maybeSingle();

      const mappedAdmin = ADMIN_EMAIL_MAP[emailLower];
      const baseProfile: Profile = profile
        ? (profile as Profile)
        : mappedAdmin ?? {
            id: sessionUser.id,
            email: sessionUser.email ?? '',
            full_name:
              (sessionUser.user_metadata?.full_name as string | undefined) ??
              (sessionUser.user_metadata?.name as string | undefined) ??
              sessionUser.email ??
              'Member',
            role: (sessionUser.user_metadata?.role as UserRole) ?? 'student',
            timezone: 'Asia/Kolkata',
            is_active: true,
            created_at: new Date().toISOString(),
          };

      let linkedCoachId: string | null = baseProfile.linked_coach_id ?? null;
      let linkedStudentId: string | null = baseProfile.linked_student_id ?? null;

      if (baseProfile.role === 'coach') {
        // 1. Match by profile_id first
        const { data: coachByProfile } = await client
          .from('coaches')
          .select('id, profile_id')
          .eq('profile_id', sessionUser.id)
          .maybeSingle();

        if (coachByProfile?.id) {
          linkedCoachId = coachByProfile.id as string;
        } else if (emailLower) {
          // 2. Fallback: match by email (case-insensitive)
          const { data: coachByEmail } = await client
            .from('coaches')
            .select('id, profile_id')
            .ilike('email', emailLower)
            .maybeSingle();

          if (coachByEmail?.id) {
            linkedCoachId = coachByEmail.id as string;
          }
        }
      } else if (baseProfile.role === 'student') {
        const { data: stuByProfile } = await client
          .from('students')
          .select('id')
          .eq('profile_id', sessionUser.id)
          .maybeSingle();

        if (stuByProfile?.id) {
          linkedStudentId = stuByProfile.id as string;
        } else if (emailLower) {
          const { data: stuByEmail } = await client
            .from('students')
            .select('id')
            .ilike('email', emailLower)
            .maybeSingle();

          if (stuByEmail?.id) {
            linkedStudentId = stuByEmail.id as string;
          }
        }
      }

      if (!mounted) return;
      setUser({
        ...baseProfile,
        linked_coach_id: linkedCoachId,
        linked_student_id: linkedStudentId,
      });
    };

    setLoading(true);
    client.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        const sessionUser = data.session?.user;
        if (!sessionUser) {
          setUser(null);
          setLoading(false);
          return;
        }
        await resolveSessionProfile(sessionUser);
        if (mounted) setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      if (!session?.user) {
        setUser(null);
      } else if (event === 'SIGNED_IN') {
        void resolveSessionProfile(session.user);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [isDemoMode]);

  const setDemoMode = (enabled: boolean) => {
    if (!enabled && !isSupabaseConfigured) {
      return;
    }
    setIsDemoMode(enabled);
  };

  const loginWithEmail = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { error: 'Please enter both email and password.' };
    }

    if (isDemoMode || !supabase) {
      if (ADMIN_EMAIL_MAP[cleanEmail]) {
        const adminProfile = ADMIN_EMAIL_MAP[cleanEmail];
        setUser(adminProfile);
        localStorage.setItem(STORAGE_USER_KEY, 'master_admin');
        localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(adminProfile));
        return { error: null };
      }

      let role: UserRole = 'student';
      if (cleanEmail.includes('admin')) role = 'master_admin';
      else if (cleanEmail.includes('coach') || cleanEmail.includes('karthik')) role = 'coach';
      const demoUser = { ...DEMO_PROFILES[role], email: cleanEmail };
      setUser(demoUser);
      localStorage.setItem(STORAGE_USER_KEY, role);
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(demoUser));
      return { error: null };
    }

    setLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
    setLoading(false);
    if (error) {
      return { error: error.message };
    }

    if (data.user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', data.user.id)
        .single();
      if (profile) {
        setUser(profile as Profile);
      } else if (ADMIN_EMAIL_MAP[cleanEmail]) {
        setUser(ADMIN_EMAIL_MAP[cleanEmail]);
      }
    }
    return { error: null };
  };

  const loginWithGoogle = async () => {
    if (isDemoMode || !supabase) {
      return {
        error: null,
        demoNotice:
          'Google Sign-In activates automatically once Supabase Auth credentials are connected in .env.local. In Demo Mode, please sign in with email & password or use the Quick Role Switcher below.',
      };
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) {
      return { error: error.message };
    }
    return { error: null };
  };

  const loginAsDemoRole = (role: UserRole, adminKey?: keyof typeof DEMO_ADMIN_ACCOUNTS) => {
    setIsDemoMode(true);
    const selectedProfile =
      role === 'master_admin' && adminKey
        ? DEMO_ADMIN_ACCOUNTS[adminKey]
        : DEMO_PROFILES[role];
    setUser(selectedProfile);
    localStorage.setItem(STORAGE_USER_KEY, role);
    localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(selectedProfile));
  };

  const logout = async () => {
    if (!isDemoMode && supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    localStorage.removeItem(STORAGE_USER_KEY);
    localStorage.removeItem(STORAGE_PROFILE_KEY);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isDemoMode,
        supabaseReady: isSupabaseConfigured,
        setDemoMode,
        loginWithEmail,
        loginWithGoogle,
        loginAsDemoRole,
        logout,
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
