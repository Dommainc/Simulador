import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

/** Primeiro dia do mês corrente, no fuso do navegador, em ISO. */
function inicioDoMes(): string {
  const agora = new Date();
  return new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString();
}

/** Revalida a cada 5 minutos: são só contagens do menu, não precisam ser instantâneas. */
const VALIDADE_MS = 5 * 60_000;

/**
 * Contagens exibidas no menu lateral e no sino do novo layout.
 *
 * Usa `head: true`: o banco devolve só a contagem, sem trazer linhas. O RLS já
 * limita ao que o usuário pode ver (as próprias, as do time ou todas).
 */
export function useContadoresMenu() {
  const { user, podeAprovar } = useAuth();
  const mes = inicioDoMes();

  const pendentes = useQuery({
    queryKey: ['menu', 'pendentes', user?.id],
    enabled: !!user && podeAprovar,
    staleTime: VALIDADE_MS,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('simulacoes')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'aguardando_aprovacao');
      if (error) throw error;
      return count ?? 0;
    },
  });

  const doMes = useQuery({
    queryKey: ['menu', 'mes', user?.id, mes],
    enabled: !!user,
    staleTime: VALIDADE_MS,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('simulacoes')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', mes)
        .neq('status', 'cancelada');
      if (error) throw error;
      return count ?? 0;
    },
  });

  return {
    pendentes: podeAprovar ? pendentes.data ?? 0 : 0,
    doMes: doMes.data ?? null,
  };
}
