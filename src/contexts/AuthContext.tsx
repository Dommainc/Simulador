import React, { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { User, Session } from '@supabase/supabase-js';
import type { Permissao } from '@/lib/permissoes';

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  /** Nome do perfil de acesso do usuário (ex.: "Gerente"). */
  perfilNome: string | null;
  /** Permissões concedidas pelo perfil do usuário. Vazio enquanto carrega. */
  permissoes: ReadonlySet<Permissao>;
  /**
   * Se o usuário tem a permissão.
   *
   * É o que a interface usa para mostrar ou esconder. Quem de fato concede ou
   * nega é o RLS do banco, que pergunta a mesma coisa via has_permission().
   */
  can: (permissao: Permissao) => boolean;
  /**
   * Aprova mesmo sem o perfil conceder simulacoes.aprovar — vale a soma das
   * duas portas: a permissão do perfil OU o interruptor por pessoa, atribuído
   * na aba Usuários. Espelha pode_aprovar() no banco.
   */
  podeAprovar: boolean;
  /** Relê o perfil e as permissões — usado quando o próprio perfil é editado. */
  recarregarPermissoes: () => Promise<void>;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const SEM_PERMISSOES: ReadonlySet<Permissao> = new Set();

/** Intervalo entre as checagens de conta bloqueada (só com a aba visível). */
const INTERVALO_CHECAGEM_BLOQUEIO_MS = 3 * 60 * 1000;
/** Quanto tempo perfil e permissões carregados valem antes de uma nova consulta. */
const REVALIDAR_PERFIL_MS = 10 * 60 * 1000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [perfilNome, setPerfilNome] = useState<string | null>(null);
  const [permissoes, setPermissoes] = useState<ReadonlySet<Permissao>>(SEM_PERMISSOES);
  const [ehAprovadorIndividual, setEhAprovadorIndividual] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  // De quem são as permissões carregadas. Distingue um login novo (precisa
  // esperar as permissões) da renovação de token do mesmo usuário (não precisa).
  const carregadoPara = useRef<string | null>(null);
  // Quando o perfil/permissões deste usuário foram pedidos pela última vez. O
  // Supabase avisa a cada renovação de token, a cada volta à aba e, na abertura,
  // duas vezes (INITIAL_SESSION e getSession): sem isto cada aviso refaz as três
  // consultas de perfil e permissões.
  const ultimaCarga = useRef<{ id: string; em: number } | null>(null);

  const cargaRecente = (userId: string) =>
    ultimaCarga.current?.id === userId && Date.now() - ultimaCarga.current.em < REVALIDAR_PERFIL_MS;

  useEffect(() => {
    // Set up auth state listener BEFORE checking session
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, newSession) => {
        setSession(newSession);
        setUser(newSession?.user ?? null);

        if (newSession?.user) {
          const userId = newSession.user.id;
          if (cargaRecente(userId)) return;
          // Quem encerra o carregamento é fetchUserData. Antes isLoading virava
          // false aqui mesmo, antes de as permissões chegarem — e um guard como o
          // do painel administrativo redirecionava quem tinha acesso num refresh.
          if (carregadoPara.current !== userId) setIsLoading(true);
          ultimaCarga.current = { id: userId, em: Date.now() };
          setTimeout(async () => {
            await fetchUserData(userId);
          }, 0);
        } else {
          carregadoPara.current = null;
          ultimaCarga.current = null;
          setProfile(null);
          setPerfilNome(null);
          setPermissoes(SEM_PERMISSOES);
          setEhAprovadorIndividual(false);
          setIsLoading(false);
        }
      }
    );

    // Check existing session
    supabase.auth.getSession().then(({ data: { session: existingSession } }) => {
      setSession(existingSession);
      setUser(existingSession?.user ?? null);

      if (existingSession?.user) {
        if (!cargaRecente(existingSession.user.id)) fetchUserData(existingSession.user.id);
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

  // Verificação periódica de bloqueio. Só com a aba visível: aba em segundo plano
  // não precisa perguntar ao banco, e ao voltar a ela a checagem roda na hora.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let ultimaChecagem = 0;

    const checkBlocked = async () => {
      if (document.hidden) return;
      ultimaChecagem = Date.now();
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

    const aoVoltarParaAba = () => {
      if (!document.hidden && Date.now() - ultimaChecagem >= INTERVALO_CHECAGEM_BLOQUEIO_MS) checkBlocked();
    };

    checkBlocked();
    const interval = setInterval(checkBlocked, INTERVALO_CHECAGEM_BLOQUEIO_MS);
    document.addEventListener('visibilitychange', aoVoltarParaAba);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', aoVoltarParaAba);
    };
  }, [user?.id]);

  async function fetchUserData(userId: string) {
    ultimaCarga.current = { id: userId, em: Date.now() };
    try {
      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .single();

      // Sem perfil a carga não valeu: a próxima notificação tenta de novo.
      if (!profileData) ultimaCarga.current = null;

      if (profileData) {
        setProfile({
          id: profileData.id,
          full_name: profileData.full_name,
          email: profileData.email,
          phone: profileData.phone || undefined,
        });
        // Interruptor por pessoa: aprova mesmo que o perfil dela não conceda.
        setEhAprovadorIndividual(profileData.is_aprovador === true);
      }

      // O perfil de acesso decide o que o usuário pode fazer. Um perfil por
      // usuário (ver usuario_perfil).
      const { data: vinculo } = await supabase
        .from('usuario_perfil')
        .select('perfil_id, perfis_acesso(nome)')
        .eq('user_id', userId)
        .maybeSingle();

      if (vinculo?.perfil_id) {
        const { data: concedidas } = await supabase
          .from('perfil_permissoes')
          .select('permissao')
          .eq('perfil_id', vinculo.perfil_id);

        setPermissoes(new Set((concedidas ?? []).map((c) => c.permissao as Permissao)));
        setPerfilNome(
          (vinculo as { perfis_acesso?: { nome?: string } | null }).perfis_acesso?.nome ?? null
        );
      } else {
        // Sem perfil, sem permissão: o piso (ver e criar as próprias simulações)
        // não depende de perfil.
        setPermissoes(SEM_PERMISSOES);
        setPerfilNome(null);
      }
    } catch (error) {
      ultimaCarga.current = null;
      // Only log in development to avoid exposing internal details
      if (import.meta.env.DEV) {
        console.error('Error fetching user data:', error);
      }
    } finally {
      carregadoPara.current = userId;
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

        if (profileData && profileData.is_blocked) {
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
    carregadoPara.current = null;
    setUser(null);
    setSession(null);
    setProfile(null);
    setPerfilNome(null);
    setPermissoes(SEM_PERMISSOES);
    setEhAprovadorIndividual(false);
  };

  const can = useCallback((permissao: Permissao) => permissoes.has(permissao), [permissoes]);
  const podeAprovar = can('simulacoes.aprovar') || ehAprovadorIndividual;

  const recarregarPermissoes = useCallback(async () => {
    if (user?.id) await fetchUserData(user.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const value: AuthContextValue = {
    user,
    session,
    profile,
    perfilNome,
    permissoes,
    can,
    podeAprovar,
    recarregarPermissoes,
    isLoading,
    signIn,
    signUp,
    signOut,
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
