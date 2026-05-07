import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface EmpreendimentoData {
  id: string;
  name: string;
  constructionMonths: number;
  startDate: string;
  monthlyEvolutionPercentages: number[];
}

export function useEmpreendimentoData() {
  const [empreendimentos, setEmpreendimentos] = useState<EmpreendimentoData[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const { data: dbEmps } = await supabase
        .from('empreendimentos')
        .select('*')
        .order('name');

      const { data: dbEvolutions } = await (supabase
        .from('evolucao_obra' as any)
        .select('*')
        .order('month_index' as any) as any);

      if (!dbEmps || dbEmps.length === 0) {
        setEmpreendimentos([]);
        return;
      }

      const dynamicData: EmpreendimentoData[] = dbEmps.map((emp) => {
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
        let constructionMonths = percentages.length;
        // Find the last index where evolution returns to or stays at 100% after any >100% phases
        let lastRelevantIndex = percentages.length - 1;
        // Trim trailing zeros from the end
        while (lastRelevantIndex > 0 && percentages[lastRelevantIndex] === 0) {
          lastRelevantIndex--;
        }
        constructionMonths = lastRelevantIndex + 1;

        return {
          id: emp.id,
          name: emp.name,
          constructionMonths,
          startDate: emp.start_date || '2026-01-01',
          monthlyEvolutionPercentages: percentages,
        };
      });

      setEmpreendimentos(dynamicData);
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error fetching empreendimento data:', error);
      setEmpreendimentos([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const getById = useCallback(
    (id: string): EmpreendimentoData | undefined => {
      return empreendimentos.find((e) => e.id === id);
    },
    [empreendimentos]
  );

  return { empreendimentos, isLoading, refetch: fetchData, getById };
}
