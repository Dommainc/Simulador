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

      const cliente = Array.isArray(data) ? data[0] : data;
      if (!cliente) {
        setStatus('not_found');
        return null;
      }

      setStatus('found');
      return {
        full_name:    cliente.nome_completo || cliente.nome || '',
        email:        cliente.email || '',
        phone:        cliente.celular || cliente.telefone || cliente.fone || '',
        birth_date:   cliente.data_nascimento || cliente.nascimento || '',
        address:      cliente.endereco || cliente.logradouro || '',
        bairro:       cliente.bairro || '',
        cep:          cliente.cep || '',
        rg:           cliente.rg || '',
        estado_civil: cliente.estado_civil || cliente.estadoCivil || '',
        profissao:    cliente.profissao || cliente.ocupacao || '',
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
