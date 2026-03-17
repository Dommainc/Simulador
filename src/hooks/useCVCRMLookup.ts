import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Client } from '@/types/proposal';

interface CVCRMCliente {
  nome_completo?: string;
  email?: string;
  celular?: string;
  telefone?: string;
  data_nascimento?: string;
  endereco?: string;
  bairro?: string;
  cep?: string;
  rg?: string;
  estado_civil?: string;
  profissao?: string;
}

export function useCVCRMLookup() {
  const [isLooking, setIsLooking] = useState(false);
  const [found, setFound] = useState<boolean | null>(null);

  async function lookupByCPF(cpf: string): Promise<Partial<Client> | null> {
    const cpfLimpo = cpf.replace(/\D/g, '');
    if (cpfLimpo.length !== 11) return null;

    setIsLooking(true);
    setFound(null);

    try {
      const { data, error } = await supabase.functions.invoke('cv-crm-lookup', {
        body: { cpf: cpfLimpo },
      });

      if (error || !data || data.error) {
        setFound(false);
        return null;
      }

      const cliente = (Array.isArray(data) ? data[0] : data) as CVCRMCliente;
      if (!cliente?.nome_completo) {
        setFound(false);
        return null;
      }

      setFound(true);
      return {
        full_name: cliente.nome_completo,
        email: cliente.email || '',
        phone: cliente.celular || cliente.telefone || '',
        birth_date: cliente.data_nascimento || '',
        address: cliente.endereco || '',
        bairro: cliente.bairro || '',
        cep: cliente.cep || '',
        rg: cliente.rg || '',
        estado_civil: cliente.estado_civil || '',
        profissao: cliente.profissao || '',
      };
    } catch {
      setFound(false);
      return null;
    } finally {
      setIsLooking(false);
    }
  }

  return { lookupByCPF, isLooking, found };
}
