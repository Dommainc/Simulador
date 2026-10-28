import { supabase } from '@/integrations/supabase/client';

/** Consulta atual evita emitir um PDF oficial por uma lista aberta antes do cancelamento. */
export async function simulacaoFoiCancelada(id: string): Promise<boolean> {
  const { data, error } = await supabase.from('simulacoes').select('status').eq('id', id).maybeSingle();
  if (error || !data) throw new Error('Não foi possível verificar o status atual da simulação. Atualize a página e tente novamente.');
  return data.status === 'cancelada';
}
