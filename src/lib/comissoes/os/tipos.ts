import type { Canal, ResultadoCalculo, TipoRegra } from "@/lib/comissoes/motor/tipos";

/** De onde veio o valor de um campo; a tela mostra uma etiqueta por origem. */
export type Origem = "cv" | "manual" | "editado" | "calculado" | "config";

export type Campo<T = string> = { valor: T; origem: Origem };

export const CAMPOS_PESSOA = ["nome", "documento", "banco", "agencia", "conta", "pix", "titular"] as const;
export type CampoPessoa = (typeof CAMPOS_PESSOA)[number];

/** Uma pessoa que recebe por um papel (nome, CPF/CNPJ e dados bancários). */
/** `valorCvCentavos`: valor da comissão desta pessoa nas regras da reserva no CV (quando veio de lá). */
export type PessoaDados = Record<CampoPessoa, Campo>;
/** `cv`: quem é a pessoa no CV (`para` + `quem`), para gravar a comissão dela na reserva; só existe se ela veio do CV. */
/** `valorFixoCentavos`: pessoa que recebe sempre o mesmo valor (ex.: gerente de treinamento e cultura), por cima do cálculo e do CV. */
export type Pessoa = PessoaDados & { valorCvCentavos?: number | null; cv?: { para: string; quem: string }; valorFixoCentavos?: number };

export type VendaOS = {
  canal: Canal;
  empreendimentoChave: string;
  dataVenda: string;
  empreendimento: Campo;
  bloco: Campo;
  unidade: Campo;
  cliente: Campo;
  imobiliaria: Campo;
  corretor: Campo;
  valorUnidadeCentavos: Campo<number>;
  descontoCentavos: Campo<number>;
  valorVendaCentavos: Campo<number>;
  valorAtoCentavos: Campo<number>;
};

export type SpeOS = { razaoSocial: Campo; cnpj: Campo; endereco: Campo };

export type AjusteBeneficiario = { documento: string; campo: CampoPessoa; valor: string };

export type BeneficiarioOS = Pessoa & {
  papel: string;
  rotulo: string;
  /** "Bonificação" ou "Comissão", como no modelo da OS. */
  tipoValor: string;
  /** Valor impresso: o do CV (se escolhido e informado para esta pessoa) ou o da regra Domma. */
  valorCentavos: number;
  /** Valor que a regra Domma calcula para o papel (para comparar com o CV). */
  valorRegraCentavos: number;
  /** O valor foi alterado à mão nesta OS (vale o editado, não o da regra nem o do CV). */
  editado?: boolean;
};

/** Tudo que vai impresso na OS. É também o snapshot gravado em ordens_servico. */
export type DadosOS = {
  tipo: TipoRegra;
  titulo: string;
  vendaChave: string;
  cabecalho: {
    diretorVendas: string;
    diretorFinanceiro: string;
  };
  venda: VendaOS;
  regra: { id: string; nome: string };
  calculo: ResultadoCalculo;
  /** Papel destinatário da OS (imobiliária no canal imob, corretor no house): o "valor da comissão" do topo. */
  principal: { papel: string; rotulo: string; valorCentavos: number; valorRegraCentavos: number; editado?: boolean };
  /** Quem recebe pelo papel principal (corretor no house, imobiliária no imob): nome e dados de pagamento, para a tela. */
  principalPessoa?: Pessoa;
  /** Blocos de liberação: demais papéis com valor > 0, uma entrada por pessoa. */
  beneficiarios: BeneficiarioOS[];
  /** Papéis da regra que o CV não paga nesta reserva (só quando os valores são os do CV). */
  semComissaoNoCV: { papel: string; rotulo: string; valorRegraCentavos: number }[];
  /** Os valores impressos são os das regras de comissão da reserva no CV? */
  valoresDoCV: boolean;
  /** Valor do destinatário principal + todos os beneficiários, como impresso. */
  totalCentavos: number;
  spe: SpeOS;
  aviso: string;};

export type Pendencia = { campo: string; mensagem: string };
