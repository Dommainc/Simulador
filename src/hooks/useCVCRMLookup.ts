import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Client } from '@/types/proposal';

export interface CVCRMFinancialData {
  valor_aprovado?: number;
  valor_subsidio?: number;
  valor_fgts?: number;
  primeira_prestacao?: number;
}

export interface CVCRMLookupResult {
  client: Partial<Client>;
  financial: CVCRMFinancialData;
}

export function useCVCRMLookup() {
  const [isLooking, setIsLooking] = useState(false);
  const [status, setStatus] = useState<'idle' | 'found' | 'not_found' | 'error'>('idle');

  async function lookupById(id: string): Promise<CVCRMLookupResult | null> {
    if (!id.trim()) return null;

    setIsLooking(true);
    setStatus('idle');

    try {
      const { data, error } = await supabase.functions.invoke('cv-crm-lookup', {
        body: { id: id.trim() },
      });

      if (error || !data || data.error) {
        setStatus('not_found');
        return null;
      }

      setStatus('found');

      const parseNum = (v: any): number | undefined => {
        if (v === '' || v === null || v === undefined) return undefined;
        const n = parseFloat(String(v));
        return isNaN(n) ? undefined : n;
      };

      return {
        client: {
          full_name:    data.nome || '',
          cpf:          data.documento || '',
          email:        data.email || '',
          phone:        data.telefone || '',
          birth_date:   data.data_nasc || '',
          estado_civil: data.estado_civil || '',
          rg:           data.rg || '',
          profissao:    data.profissao || '',
          cep:          data.cep || '',
          address:      data.endereco || '',
          bairro:       data.bairro || '',
          monthly_income: parseNum(data.renda_principal) ?? 0,
        },
        financial: {
          valor_aprovado:     parseNum(data.valor_aprovado),
          valor_subsidio:     parseNum(data.valor_subsidio),
          valor_fgts:         parseNum(data.valor_fgts),
          primeira_prestacao: parseNum(data.primeira_prestacao),
        },
      };
    } catch {
      setStatus('error');
      return null;
    } finally {
      setIsLooking(false);
    }
  }

  return { lookupById, isLooking, status };
}
