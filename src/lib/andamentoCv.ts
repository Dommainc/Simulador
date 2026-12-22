import { supabase } from '@/integrations/supabase/client';

/**
 * Pede a atualização do andamento no CV, em segundo plano. Quem decide se roda é o servidor
 * (só depois de 30 minutos da última leitura). No `vite serve` usa o modo local
 * (dev/andamentoLocal.ts); fora dele, a função cv-andamento.
 *
 * Nunca lança erro: falhar aqui só deixa a última etapa conhecida na tela.
 * Devolve true se a leitura gravou alguma mudança (a tela pode recarregar a lista).
 */
export async function pedirAtualizacaoAndamento(forcar = false): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return false;
    if (import.meta.env.DEV) {
      const r = await fetch(`/__cv-local/andamento${forcar ? '?forcar=1' : ''}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) return false;
      const j = await r.json();
      return !!j?.atualizado && Number(j?.simulacoesAtualizadas) > 0;
    }
    const { data: j, error } = await supabase.functions.invoke('cv-andamento', { body: {} });
    if (error) return false;
    return !!j?.atualizado && Number(j?.simulacoesAtualizadas) > 0;
  } catch {
    return false;
  }
}

/** Texto curto da data da etapa: "15/12/2026". */
export function dataDaEtapa(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}
