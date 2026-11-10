import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface EmpreendimentoData {
  id: string;
  name: string;
  constructionMonths: number;
  startDate: string;
  monthlyEvolutionPercentages: number[];
  /** Máximo de parcelas de entrada (pró-soluto). Ausente = padrão do sistema (100). */
  maxParcelasEntrada?: number;
}

async function buscarEmpreendimentos(): Promise<EmpreendimentoData[]> {
  const { data: dbEmps } = await supabase
    .from('empreendimentos')
    .select('*')
    .order('name');

  const { data: dbEvolutions } = await (supabase
    .from('evolucao_obra' as any)
    .select('*')
    .order('month_index' as any) as any);

  if (!dbEmps || dbEmps.length === 0) return [];

  return dbEmps.map((emp) => {
    const evolutions = ((dbEvolutions || []) as any[])
      .filter((e: any) => e.empreendimento_id === emp.id)
      .sort((a: any, b: any) => a.month_index - b.month_index);

    if (evolutions.length === 0) {
      return {
        id: emp.id,
        name: emp.name,
        constructionMonths: 18,
        startDate: emp.start_date || '2026-01-01',
        monthlyEvolutionPercentages: [],
        maxParcelasEntrada: emp.max_parcelas_entrada ?? undefined,
      };
    }

    const maxIndex = Math.max(...evolutions.map((e: any) => Number(e.month_index)));
    const percentages: number[] = [];
    for (let i = 0; i <= maxIndex; i++) {
      const found = evolutions.find((e: any) => Number(e.month_index) === i);
      percentages.push(found ? Number(found.percentage) : 0);
    }

    // Find the last month with meaningful evolution data (including >100% phases)
    // constructionMonths should cover up to the last non-zero evolution entry
    let lastRelevantIndex = percentages.length - 1;
    // Trim trailing zeros from the end
    while (lastRelevantIndex > 0 && percentages[lastRelevantIndex] === 0) {
      lastRelevantIndex--;
    }
    const constructionMonths = lastRelevantIndex + 1;

    return {
      id: emp.id,
      name: emp.name,
      constructionMonths,
      startDate: emp.start_date || '2026-01-01',
      monthlyEvolutionPercentages: percentages,
      maxParcelasEntrada: emp.max_parcelas_entrada ?? undefined,
    };
  });
}

/**
 * Empreendimentos + evolução de obra mês a mês, com cache do React Query.
 *
 * Este hook é chamado de forma independente em quatro etapas do wizard
 * (Property, Clients, Calculations, Summary) — sem cache, cada uma refazia a
 * busca inteira do zero ao montar, então percorrer o wizard disparava a mesma
 * consulta várias vezes seguidas, cada uma travando com spinner. O cache
 * (staleTime herdado do QueryClient, 60s) faz a segunda etapa em diante
 * reaproveitar o que a primeira já buscou.
 *
 * A interface pública (empreendimentos, isLoading, refetch, getById) não
 * mudou — só o que acontece por dentro.
 */
export function useEmpreendimentoData() {
  const { data: empreendimentos = [], isLoading, refetch } = useQuery({
    queryKey: ['empreendimentos-data'],
    queryFn: buscarEmpreendimentos,
  });

  const getById = useCallback(
    (id: string): EmpreendimentoData | undefined => {
      return empreendimentos.find((e) => e.id === id);
    },
    [empreendimentos]
  );

  return { empreendimentos, isLoading, refetch, getById };
}
