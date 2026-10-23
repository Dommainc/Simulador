import { supabase } from '@/integrations/supabase/client';
import type { Property } from '@/types/proposal';
import { dadosPixDe, type DadosPix } from '@/lib/pix';

/**
 * PIX do empreendimento da simulação, lido na hora de gerar o PDF — simulação
 * antiga também sai com a chave atual. Procura pelo id e, sem ele, pelo nome.
 * Qualquer falha devolve null: o PDF sai sem a linha de PIX, nunca deixa de sair.
 */
export async function buscarPixDoEmpreendimento(property: Property | undefined): Promise<DadosPix | null> {
  try {
    const colunas = 'spe_nome, pix_cnpj, pix_banco';
    const consulta = property?.empreendimento_id
      ? supabase.from('empreendimentos').select(colunas).eq('id', property.empreendimento_id)
      : property?.empreendimento_name
        ? supabase.from('empreendimentos').select(colunas).eq('name', property.empreendimento_name)
        : null;
    if (!consulta) return null;
    const { data, error } = await consulta.limit(1).maybeSingle();
    if (error) return null;
    return dadosPixDe(data);
  } catch {
    return null;
  }
}
