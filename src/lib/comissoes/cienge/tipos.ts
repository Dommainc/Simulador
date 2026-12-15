import type { DadosOS } from "@/lib/comissoes/os/tipos";
import type { TipoTitulo } from "./documento";

/** Códigos do Sienge (CIENG) que o Domma Pay precisa para montar o envio. Tudo opcional: o que falta vira pendência. */
export type CodigosSienge = {
  /** Código da empresa MAD (paga o canal house). */
  empresaMAD?: number | null;
  /** Código da SPE do empreendimento (paga o canal imob). */
  empresaSPE?: number | null;
  /** Código do documento "NF" (título avulso). */
  documentoNF?: string | null;
  /** Código do documento "PRC" (previsão de comissão). */
  documentoPRC?: string | null;
  /** Código do indexador "Real". */
  indexadorReal?: number | null;
  /** Código do plano financeiro "Comissão de venda". */
  planoComissao?: string | null;
  /** Obra, departamento, item de orçamento (apropriação da comissão) e centro de custo (título) do empreendimento. */
  empreendimento?: { buildingId?: number | null; departmentId?: number | null; resourceItem?: number | null; centroCustoId?: number | null } | null;
  /** Código do credor (= corretor) no Sienge, por CPF/CNPJ só com dígitos. */
  credores: Record<string, number>;
};

export type EntradaEnvio = {
  dados: DadosOS;
  /** Número da OS (ex.: OS-2026-00001); entra no número do documento dos títulos. */
  numeroOS: string;
  /** ID da reserva do CV: com ele se acha o contrato da SPE no Sienge (`externalId`). */
  reservaCv: string;
  codigos: CodigosSienge;
  /** Primeiro vencimento (AAAA-MM-DD). */
  primeiroVencimento: string;
  parcelas: number;
  /** Data de hoje (AAAA-MM-DD), para a data de emissão. Vem de fora para o cálculo ser repetível. */
  hoje: string;
  /** PRC (previsão) ou NF (definitivo). Sem informar, é NF, como sempre foi. */
  tipoTitulo?: TipoTitulo;
};

export type PendenciaEnvio = { codigo: string; mensagem: string };

export type CredorEnvio = {
  papel: string;
  rotulo: string;
  nome: string;
  documento: string;
  codigoSienge: number | null;
  valorCentavos: number;
  /** Forma de pagamento do beneficiário: vai nas observações do título. */
  pix?: string;
  titular?: string;
  banco?: string;
  agencia?: string;
  conta?: string;
};

/** Uma requisição ao Sienge, como seria enviada. Nada disso é enviado nesta etapa. */
export type EnvioPlanejado = {
  /** `comissao`: módulo de comissões (canal imob). `titulo`: título avulso no Contas a Pagar (canal house). */
  rota: "comissao" | "titulo";
  metodo: "POST";
  caminho: "/commissions" | "/bills";
  empresaPagadora: { tipo: "SPE" | "MAD"; codigo: number | null };
  credores: CredorEnvio[];
  payload: Record<string, unknown>;
  /** Só na comissão: ID da reserva usado em `GET /sales-contracts?externalId=` para achar `salesContractId`. */
  chaveBuscaContrato?: string;
  pendencias: PendenciaEnvio[];
};
