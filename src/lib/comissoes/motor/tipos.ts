export type Canal = "house" | "imob";
export type TipoRegra = "comissao" | "premio";
export type BasePapel = "venda" | "unidade" | "fixo";

/** Taxa de um papel dentro de uma regra. Percentuais em pontos percentuais (4.2 = 4,2%). */
export interface RegraPapel {
  papel: string;
  base: BasePapel;
  /** Usado quando base é "venda" ou "unidade". */
  percentual: number;
  /** Usado quando base é "fixo". */
  valorFixoCentavos?: number;
  /** Beneficiário fixo vinculado a este papel (sempre a mesma pessoa na OS). */
  beneficiarioId?: string | null;
  /** Fatia do valor disponível do ato que este papel recebe como antecipação (0 = não antecipa). */
  pctAntecipacao: number;
  /** Prioridade na redistribuição da sobra (menor primeiro). */
  ordemAntecipacao: number;
}

export interface Regra {
  id: string;
  nome: string;
  tipo: TipoRegra;
  canal: Canal;
  variante: string | null;
  /** null = vale para todos os empreendimentos. */
  empreendimentoChave: string | null;
  vigenciaInicio: string;
  vigenciaFim: string | null;
  /** null = regra sem antecipação e sem parte Domma (ex.: prêmio). */
  dommaMinimoCentavos: number | null;
  ativa: boolean;
  /** Envia os títulos ao Sienge quando a OS é gerada (desligado por padrão). */
  enviarSienge?: boolean;
  /** Dia do mês seguinte à venda que vira o vencimento (1 a 28); null = o dia geral de Configurações. */
  diaPagamento?: number | null;
  papeis: RegraPapel[];
}

export interface VendaInput {
  canal: Canal;
  /** Pagamento inicial (sinal). */
  valorAtoCentavos: number;
  /** Valor de avaliação (tabela). */
  valorUnidadeCentavos: number;
  descontoCentavos: number;
  /** Valor de venda = valor do contrato. */
  valorVendaCentavos: number;
  /** ISO (AAAA-MM-DD). */
  dataVenda: string;
  empreendimentoChave: string;
}

export interface ResultadoPapel {
  papel: string;
  comissaoCentavos: number;
  antecipacaoCentavos: number;
}

export interface ResultadoCalculo {
  porPapel: ResultadoPapel[];
  dommaCentavos: number;
  totalComissoesCentavos: number;
}
