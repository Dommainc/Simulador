import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Client } from '@/types/proposal';

export function useCVCRMLookup() {
  const [isLooking, setIsLooking] = useState(false);
  const [status, setStatus] = useState<'idle' | 'found' | 'not_found' | 'error'>('idle');

  async function lookupById(id: string): Promise<Partial<Client> | null> {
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

      // A resposta vem em { precadastros: [...] }
      const precadastros = data.precadastros;
      const pre = Array.isArray(precadastros) ? precadastros[0] : null;
      if (!pre) {
        setStatus('not_found');
        return null;
      }

      const cliente = pre.cliente || {};

      setStatus('found');
      return {
        full_name:    cliente.nome || '',
        cpf:          cliente.documento || '',
        email:        cliente.email || '',
        phone:        cliente.telefone || '',
        birth_date:   cliente.data_nasc || '',
        estado_civil: String(cliente.estado_civil || ''),
        monthly_income: pre.renda_cliente_principal ? parseFloat(pre.renda_cliente_principal) : 0,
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
