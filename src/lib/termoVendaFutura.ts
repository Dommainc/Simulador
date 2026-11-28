import { PENDENCIAS, type PendenciaVenda } from '@/lib/tiposDeVenda';

/**
 * Prazo para o cliente regularizar as pendências, contado da assinatura.
 * Valor sugerido no desenho: confirmar com a Domma antes de usar com clientes.
 */
export const PRAZO_REGULARIZACAO_DIAS = 60;

export interface ClienteDoTermo {
  nome: string;
  cpf: string;
}

export interface DadosDoTermo {
  clientes: ClienteDoTermo[];
  empreendimento: string;
  bloco: string;
  unidade: string;
  pendencias: PendenciaVenda[];
}

export interface Clausula {
  titulo: string;
  texto: string;
}

export interface TermoVendaFutura {
  titulo: string;
  abertura: string;
  clausulas: Clausula[];
}

function formatarCpf(cpf: string): string {
  const d = (cpf || '').replace(/\D/g, '');
  return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : cpf || '—';
}

/** Uma frase por pendência. O termo só cita as que o corretor marcou. */
const TEXTO_DA_PENDENCIA: Record<PendenciaVenda, string> = {
  serasa:
    'Serasa: declara possuir restrição cadastral em órgão de proteção ao crédito, comprometendo-se a regularizá-la e a comprovar a regularização.',
  bacen:
    'Bacen: declara possuir apontamento no Sistema de Informações de Crédito do Banco Central (SCR), comprometendo-se a regularizá-lo.',
  documentacao:
    'Atualização de documentação: declara que seus documentos pessoais, de renda, de estado civil ou de endereço estão desatualizados ou incompletos, comprometendo-se a atualizá-los.',
  ir_futuro:
    'IR Futuro: declara que ainda não possui declaração de Imposto de Renda que comprove a renda informada, comprometendo-se a apresentá-la.',
  endividamento:
    'Endividamento: declara possuir nível de endividamento que pode reduzir ou impedir a aprovação de crédito.',
};

export function montarTermoVendaFutura(dados: DadosDoTermo): TermoVendaFutura {
  const proponentes = dados.clientes
    .map((c) => `${c.nome || '—'}, CPF ${formatarCpf(c.cpf)}`)
    .join('; ');
  const plural = dados.clientes.length > 1;

  const marcadas = PENDENCIAS.filter((p) => dados.pendencias.includes(p.valor)).map((p) => TEXTO_DA_PENDENCIA[p.valor]);

  const abertura =
    `${plural ? 'Os PROPONENTES COMPRADORES' : 'O(A) PROPONENTE COMPRADOR(A)'} ${proponentes}, ` +
    `referente à unidade Bloco ${dados.bloco || '—'}, Unidade ${dados.unidade || '—'} do empreendimento ${dados.empreendimento || '—'}, ` +
    'DECLARA(M), para todos os fins de direito, que:';

  const clausulas: Clausula[] = [
    {
      titulo: 'Natureza da proposta',
      texto:
        'A proposta foi formalizada na modalidade Venda Futura porque existem, na data de emissão, pendências de responsabilidade exclusiva do proponente, descritas abaixo, que podem impedir ou condicionar a aprovação de crédito, a formalização do contrato ou o repasse.',
    },
    {
      titulo: 'Pendências declaradas',
      texto: marcadas.join(' '),
    },
    {
      titulo: 'Regularização',
      texto: `O proponente compromete-se a regularizar as pendências no prazo de ${PRAZO_REGULARIZACAO_DIAS} dias corridos, contados da assinatura deste termo, entregando o comprovante à incorporadora.`,
    },
    {
      titulo: 'Sem garantia de crédito',
      texto:
        'A reserva da unidade não garante a aprovação de crédito, e a incorporadora não responde por negativa de crédito decorrente das pendências declaradas.',
    },
    {
      titulo: 'Descumprimento',
      texto:
        'O descumprimento da regularização será tratado conforme previsto no contrato definitivo e na Lei 13.786/18, sem que este termo crie penalidade própria.',
    },
    {
      titulo: 'Condições revistas',
      texto:
        'Valores, fluxo de pagamento e disponibilidade da unidade podem ser revistos caso a regularização não ocorra no prazo.',
    },
    {
      titulo: 'Consulta cadastral',
      texto:
        'O proponente autoriza, de forma expressa e para esta finalidade, a consulta à sua situação cadastral no Serasa e no Sistema de Informações de Crédito do Banco Central (SCR), nos termos da Lei Geral de Proteção de Dados (LGPD).',
    },
    {
      titulo: 'Veracidade',
      texto:
        'As declarações deste termo são verdadeiras. A omissão ou a informação falsa é de responsabilidade exclusiva do proponente.',
    },
    {
      titulo: 'Natureza preliminar',
      texto:
        'Este documento tem natureza preliminar e declaratória e não constitui promessa de compra e venda, contrato definitivo ou obrigação de transferência de propriedade.',
    },
  ];

  return { titulo: 'Termo de Ciência e Assunção de Risco — Venda Futura', abertura, clausulas };
}
