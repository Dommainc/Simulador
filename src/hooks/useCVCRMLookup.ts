import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Client } from '@/types/proposal';

export interface CVCRMFinanceiro {
  valor_avaliacao: number;
  valor_aprovado: number;
  valor_subsidio: number;
  valor_fgts: number;
  /** Ato do pré-cadastro (usado na Venda Direta). Ausente enquanto a função não devolve o campo. */
  valor_ato?: number;
  valor_prestacao: number;
  prazo_financiamento: number;
  renda_total: number;
}

export interface CVCRMIntermediario {
  imobiliaria_name: string;
  corretor_name: string;
  corretor_email: string;
  /** Conta do corretor dono do pré-cadastro no simulador, se houver. */
  corretor_user_id?: string | null;
  /** Gerente do time do corretor no CV (vazio quando o time ou o gerente não são conhecidos). */
  manager_name?: string;
  cca_company_name: string;
}

export interface CVCRMResult {
  clientePrincipal: Partial<Client>;
  associados: Partial<Client>[];
  financeiro: CVCRMFinanceiro;
  intermediario: CVCRMIntermediario;
  empreendimento_nome: string;
}

// Mapeamento observado no CV CRM da Domma — indexação base-1
// ID 1 = Casado, 2 = Divorciado, 3 = Separado, 4 = Solteiro, 5 = Viúvo
const EC: Record<number, string> = {
  1: 'Casado',
  2: 'Divorciado',
  3: 'Separado',
  4: 'Solteiro',
  5: 'Viúvo',
};

// Opções válidas do simulador — devem ser idênticas ao ESTADO_CIVIL_OPTIONS do ClientsStep
const OPCOES_VALIDAS = ['Solteiro', 'Casado', 'Viúvo', 'Divorciado', 'Separado'];

function resolverEstadoCivil(valor: any): string {
  // Se vier como número (ex: 4), converter pelo mapa oficial
  if (typeof valor === 'number') {
    return EC[valor] ?? '';
  }
  // Se vier como string, normalizar e comparar
  if (typeof valor === 'string' && valor.trim()) {
    const v = valor.trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const encontrado = OPCOES_VALIDAS.find(
      opt => opt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === v
    );
    return encontrado ?? '';
  }
  return '';
}

function pv(v: any): number {
  if (!v) return 0;
  return parseFloat(String(v).replace(',', '.')) || 0;
}

function mapCliente(c: any, vinculo?: string): Partial<Client> {
  return {
    full_name:      c.nome        ?? '',
    cpf:            c.documento   ?? '',
    phone:          c.telefone    ?? '',
    email:          c.email       ?? '',
    birth_date:     c.data_nasc   ?? '',
    estado_civil:   resolverEstadoCivil(c.estado_civil),
    monthly_income: pv(c.renda),
    rg:             c.rg          ?? '',
    address: '',
    bairro:  '',
    cep:     '',
    profissao: '',
    vinculo: vinculo as any,
  };
}

export function useCVCRMLookup() {
  const [isLooking, setIsLooking] = useState(false);
  const [status, setStatus] = useState<'idle' | 'found' | 'not_found' | 'unauthorized' | 'error'>('idle');

  async function lookupById(id: string): Promise<CVCRMResult | null> {
    if (!id.trim()) return null;
    setIsLooking(true);
    setStatus('idle');
    try {
      const { data, error } = await supabase.functions.invoke('cv-crm-lookup', {
        body: { id: id.trim() },
      });

      // Um 403 chega como erro, com o corpo dentro de error.context. Distinguir
      // "pertence a outro corretor" de "não existe" evita que o corretor fique
      // tentando de novo achando que digitou errado.
      if (error) {
        try {
          const corpo = await (error as any)?.context?.json?.();
          if (corpo?.code === 'NAO_AUTORIZADO') {
            setStatus('unauthorized');
            return null;
          }
        } catch { /* corpo indisponível — cai no tratamento genérico */ }
        setStatus('not_found');
        return null;
      }

      if (!data || data.error) {
        setStatus(data?.code === 'NAO_AUTORIZADO' ? 'unauthorized' : 'not_found');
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
          valor_ato:           pv(data.financeiro?.valor_ato),
          valor_prestacao:    pv(data.financeiro?.valor_prestacao),
          prazo_financiamento: pv(data.financeiro?.prazo_financiamento),
          renda_total:         pv(data.financeiro?.renda_total),
        },
        intermediario: {
          imobiliaria_name: data.intermediario?.imobiliaria_name ?? '',
          corretor_name:    data.intermediario?.corretor_name    ?? '',
          corretor_email:   data.intermediario?.corretor_email   ?? '',
          corretor_user_id: data.intermediario?.corretor_user_id ?? null,
          manager_name:     data.intermediario?.manager_name     ?? '',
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
