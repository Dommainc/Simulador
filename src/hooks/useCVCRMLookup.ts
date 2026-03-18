import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Client } from '@/types/proposal';

export interface CVCRMFinanceiro {
  valor_avaliacao:     number;
  valor_aprovado:      number;
  valor_subsidio:      number;
  valor_fgts:          number;
  valor_prestacao:     number;
  prazo_financiamento: number;
  renda_total:         number;
}

export interface CVCRMIntermediario {
  imobiliaria_name: string;
  corretor_name:    string;
  corretor_email:   string;
  cca_company_name: string;
}

export interface CVCRMResult {
  clientePrincipal:   Partial<Client>;
  associados:         Partial<Client>[];
  financeiro:         CVCRMFinanceiro;
  intermediario:      CVCRMIntermediario;
  empreendimento_nome: string;
}

const ESTADO_CIVIL_VALIDOS = ['Solteiro', 'Casado', 'Viúvo', 'Divorciado', 'Separado'];

function normalizar(valor: string): string {
  if (!valor) return '';
  return valor.trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function resolverEstadoCivil(valor: string): string {
  if (!valor) return '';
  const n = normalizar(valor);
  const encontrado = ESTADO_CIVIL_VALIDOS.find(
    opt => normalizar(opt) === n
  );
  return encontrado ?? '';
}

function pv(v: any): number {
  if (!v) return 0;
  return parseFloat(String(v)) || 0;
}

function mapCliente(c: any, vinculo?: string): Partial<Client> {
  return {
    full_name:      c.nome         ?? '',
    cpf:            c.documento    ?? '',
    phone:          c.telefone     ?? '',
    email:          c.email        ?? '',
    birth_date:     c.data_nasc    ?? '',
    estado_civil:   resolverEstadoCivil(c.estado_civil ?? ''),
    monthly_income: pv(c.renda),
    rg:             '',
    address:        '',
    bairro:         '',
    cep:            '',
    profissao:      '',
    vinculo:        vinculo as any,
  };
}

export function useCVCRMLookup() {
  const [isLooking, setIsLooking] = useState(false);
  const [status, setStatus] = useState<'idle'|'found'|'not_found'|'error'>('idle');

  async function lookupById(id: string): Promise<CVCRMResult | null> {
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
      return {
        clientePrincipal: mapCliente(data.cliente),
        associados: (data.associados ?? []).map((a: any) =>
          mapCliente(a, a.tipo_associacao ?? 'Segundo Proponente')
        ),
        financeiro: {
          valor_avaliacao:     pv(data.financeiro?.valor_avaliacao),
          valor_aprovado:      pv(data.financeiro?.valor_aprovado),
          valor_subsidio:      pv(data.financeiro?.valor_subsidio),
          valor_fgts:          pv(data.financeiro?.valor_fgts),
          valor_prestacao:     pv(data.financeiro?.valor_prestacao),
          prazo_financiamento: pv(data.financeiro?.prazo_financiamento),
          renda_total:         pv(data.financeiro?.renda_total),
        },
        intermediario: {
          imobiliaria_name: data.intermediario?.imobiliaria_name ?? '',
          corretor_name:    data.intermediario?.corretor_name    ?? '',
          corretor_email:   data.intermediario?.corretor_email   ?? '',
          cca_company_name: data.intermediario?.cca_company_name ?? '',
        },
        empreendimento_nome: data.empreendimento_nome ?? '',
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
