import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { User, Session } from '@supabase/supabase-js';

type AppRole = 'admin' | 'gerente' | 'corretor';

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  is_aprovador?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  role: AppRole;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  hasRole: (role: AppRole) => boolean;
  isAdmin: boolean;
  isGerente: boolean;
  isCorretor: boolean;
  isAprovador: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<AppRole>('corretor');
  const [isAprovador, setIsAprovador] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Set up auth state listener BEFORE checking session
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        setSession(newSession);
        setUser(newSession?.user ?? null);

        if (newSession?.user) {
          // Fetch profile and role
          setTimeout(async () => {
            await fetchUserData(newSession.user.id);
          }, 0);
        } else {
          setProfile(null);
          setRole('corretor');
        }
        setIsLoading(false);
      }
    );

    // Check existing session
    supabase.auth.getSession().then(({ data: { session: existingSession } }) => {
      setSession(existingSession);
      setUser(existingSession?.user ?? null);
      
      if (existingSession?.user) {
        fetchUserData(existingSession.user.id);
      } else {
        setIsLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Inatividade: logout automático após 60 minutos
  useEffect(() => {
    if (!user) return;
    const TIMEOUT_MS = 60 * 60 * 1000;
    let timer: ReturnType<typeof setTimeout>;

    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => supabase.auth.signOut(), TIMEOUT_MS);
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    events.forEach(e => window.addEventListener(e, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      clearTimeout(timer);
      events.forEach(e => window.removeEventListener(e, resetTimer));
    };
  }, [user?.id]);

  // Periodic block check every 60s
  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const checkBlocked = async () => {
      try {
        const { data } = await supabase
          .from('profiles')
          .select('is_blocked')
          .eq('user_id', user.id)
          .single();

        if (!cancelled && data?.is_blocked) {
          await supabase.auth.signOut();
        }
      } catch {
        // Silently ignore network errors in block check
      }
    };

    checkBlocked();
    const interval = setInterval(checkBlocked, 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [user?.id]);

  async function fetchUserData(userId: string) {
    try {
      // Fetch profile
      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .single();

      if (profileData) {
        setProfile({
          id: profileData.id,
          full_name: profileData.full_name,
          email: profileData.email,
          phone: profileData.phone || undefined,
          is_aprovador: (profileData as any).is_aprovador ?? false,
        });
        setIsAprovador((profileData as any).is_aprovador ?? false);
      }

      // Fetch role (pick highest privilege if multiple)
      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId);

      if (roleData && roleData.length > 0) {
        const priorityOrder: AppRole[] = ['admin', 'gerente', 'corretor'];
        const bestRole = priorityOrder.find(r => roleData.some(rd => rd.role === r)) || 'corretor';
        setRole(bestRole as AppRole);
      }
    } catch (error) {
      // Only log in development to avoid exposing internal details
      if (import.meta.env.DEV) {
        console.error('Error fetching user data:', error);
      }
    } finally {
      setIsLoading(false);
    }
  }

  const signIn = async (email: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { error };

      // Check if user is blocked
      if (data.user) {
        const { data: profileData } = await supabase
          .from('profiles')
          .select('is_blocked')
          .eq('user_id', data.user.id)
          .single();

        if (profileData && (profileData as any).is_blocked) {
          await supabase.auth.signOut();
          return { error: new Error('Sua conta está bloqueada. Entre em contato com o administrador.') };
        }
      }

      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    try {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: { full_name: fullName },
        },
      });
      return { error };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const signOut = async () => {
    // Clear sensitive drafts from localStorage before signing out
    localStorage.removeItem('simulador_draft');
    localStorage.removeItem('simulador_draft_step');
    localStorage.removeItem('simulador_draft_ts');
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setProfile(null);
    setRole('corretor');
  };

  const hasRole = (checkRole: AppRole): boolean => {
    if (role === 'admin') return true;
    if (role === 'gerente' && checkRole !== 'admin') return true;
    return role === checkRole;
  };

  const value: AuthContextValue = {
    user,
    session,
    profile,
    role,
    isLoading,
    signIn,
    signUp,
    signOut,
    hasRole,
    isAdmin: role === 'admin',
    isGerente: role === 'gerente' || role === 'admin',
    isCorretor: true, // Everyone can act as corretor
    isAprovador,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
