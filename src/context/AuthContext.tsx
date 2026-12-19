import React, { createContext, useContext, useEffect, useState } from 'react';
import { DEMO_PROFILES } from '../data/mockData';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Profile, UserRole } from '../types/database';

interface AuthContextValue {
  user: Profile | null;
  loading: boolean;
  isDemoMode: boolean;
  supabaseReady: boolean;
  setDemoMode: (enabled: boolean) => void;
  loginWithEmail: (email: string, password: string) => Promise<{ error: string | null }>;
  loginAsDemoRole: (role: UserRole) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STORAGE_DEMO_KEY = 'ccc_demo_mode';
const STORAGE_USER_KEY = 'ccc_demo_role';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_DEMO_KEY);
    if (saved !== null) return saved === 'true';
    return !isSupabaseConfigured;
  });

  const [user, setUser] = useState<Profile | null>(() => {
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
        const { data: profile } = await client
          .from('profiles')
          .select('*')
          .eq('id', sessionUser.id)
          .single();

        if (!mounted) return;
        if (profile) {
          setUser(profile as Profile);
        } else {
          setUser({
            id: sessionUser.id,
            email: sessionUser.email ?? '',
            full_name: sessionUser.user_metadata?.full_name ?? sessionUser.email ?? 'Member',
            role: (sessionUser.user_metadata?.role as UserRole) ?? 'student',
            timezone: 'Asia/Kolkata',
            is_active: true,
            created_at: new Date().toISOString(),
          });
        }
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        setUser(null);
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
      let role: UserRole = 'student';
      if (cleanEmail.includes('admin')) role = 'master_admin';
      else if (cleanEmail.includes('coach') || cleanEmail.includes('karthik')) role = 'coach';
      const demoUser = { ...DEMO_PROFILES[role], email: cleanEmail };
      setUser(demoUser);
      localStorage.setItem(STORAGE_USER_KEY, role);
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
      }
    }
    return { error: null };
  };

  const loginAsDemoRole = (role: UserRole) => {
    setIsDemoMode(true);
    setUser(DEMO_PROFILES[role]);
    localStorage.setItem(STORAGE_USER_KEY, role);
  };

  const logout = async () => {
    if (!isDemoMode && supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    localStorage.removeItem(STORAGE_USER_KEY);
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
