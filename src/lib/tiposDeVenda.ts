import { WIZARD_STEPS, type WizardStep } from '@/types/proposal';

export type TipoVenda = 'normal' | 'futura' | 'direta';
export type PendenciaVenda = 'serasa' | 'bacen' | 'documentacao' | 'ir_futuro' | 'endividamento';

export const TIPOS_DE_VENDA: { valor: TipoVenda; rotulo: string; descricao: string }[] = [
  { valor: 'normal', rotulo: 'Venda Financiada', descricao: 'O fluxo de venda atual, com financiamento.' },
  {
    valor: 'futura',
    rotulo: 'Venda Futura',
    descricao: 'O cliente tem pendências a resolver. A intenção leva um termo de ciência.',
  },
  {
    valor: 'direta',
    rotulo: 'Venda Direta',
    descricao: 'Sem financiamento, subsídio nem FGTS. Ato mínimo de 40% do valor final, o restante parcelado com a construtora.',
  },
];

export const PENDENCIAS: { valor: PendenciaVenda; rotulo: string }[] = [
  { valor: 'serasa', rotulo: 'Serasa' },
  { valor: 'bacen', rotulo: 'Bacen' },
  { valor: 'documentacao', rotulo: 'Atualização de documentação' },
  { valor: 'ir_futuro', rotulo: 'IR Futuro' },
  { valor: 'endividamento', rotulo: 'Endividamento' },
];

export const PERCENTUAL_ATO_DIRETA = 0.4;

/** Simulação antiga, sem o campo, é Venda Normal. */
export function tipoDaSimulacao(params?: { tipo_venda?: TipoVenda } | null): TipoVenda {
  const t = params?.tipo_venda;
  return t === 'futura' || t === 'direta' ? t : 'normal';
}

export function rotuloDoTipo(tipo: TipoVenda): string {
  return TIPOS_DE_VENDA.find((t) => t.valor === tipo)!.rotulo;
}

/** A Venda Direta não passa pela Carta de Aprovação (não há análise de crédito). */
export function etapasDoTipo(tipo: TipoVenda, todas: WizardStep[]): WizardStep[] {
  return tipo === 'direta' ? todas.filter((e) => e !== 'approval') : todas;
}

/** Etapas do assistente para o tipo, já renumeradas (a Direta tem 6). */
export function passosDoTipo(tipo: TipoVenda): { key: WizardStep; label: string; number: number }[] {
  const chaves = etapasDoTipo(tipo, WIZARD_STEPS.map((s) => s.key));
  return chaves.map((key, i) => ({
    key,
    label: WIZARD_STEPS.find((s) => s.key === key)!.label,
    number: i + 1,
  }));
}

/**
 * 40% do valor de venda FINAL (valor de venda menos o desconto), arredondado PARA
 * CIMA em centavos: nunca fica abaixo de 40%.
 */
export function atoMinimoDireta(valorVenda: number, desconto = 0): number {
  const valorFinal = valorVenda - (desconto || 0);
  if (!(valorFinal > 0)) return 0;
  return Math.ceil(valorFinal * PERCENTUAL_ATO_DIRETA * 100 - 1e-6) / 100;
}

export function validarEscolhaTipo(tipo: TipoVenda, pendencias: PendenciaVenda[]): string | null {
  if (tipo === 'futura' && pendencias.length === 0) return 'Marque ao menos uma pendência do cliente.';
  return null;
}

export function validarAtoDireta(ato: number, valorVenda: number, desconto = 0): string | null {
  const minimo = atoMinimoDireta(valorVenda, desconto);
  return ato + 1e-9 < minimo ? 'O ato mínimo da Venda Direta é 40% do valor de venda final (depois do desconto).' : null;
}
