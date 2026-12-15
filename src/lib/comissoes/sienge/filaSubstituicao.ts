/**
 * Regras da fila de substituição da PRC pela NF no Sienge. Sem importações de propósito: é usado pela tela, pelo servidor
 * local (dev/comissoes/armazem.ts) e pelo robô (robo-sienge/), que roda direto no Node.
 */
export type StatusSubstituicao = "pendente" | "executando" | "concluido" | "erro";
export type ModoRobo = "desligado" | "teste_seco" | "ligado";

export type PedidoSubstituicao = {
  id: string;
  /** PRC a baixar. */
  documento_prc: string;
  bill_id_prc: number | null;
  /** NF que entra como título substituto. */
  documento_nf: string;
  bill_id_nf: number | null;
  numero_os: string;
  beneficiario: string;
  valor_centavos: number;
  status: StatusSubstituicao;
  tentativas: number;
  mensagem: string | null;
  print_caminho: string | null;
  /** Concluído em teste seco: a tela foi preenchida, mas nenhuma baixa foi feita. */
  teste_seco: boolean;
  solicitado_por?: string | null;
  criado_em: string;
  iniciado_em: string | null;
  concluido_em: string | null;
};

export type NovoPedido = Omit<PedidoSubstituicao, "id" | "criado_em" | "solicitado_por">;

/** O que o robô devolve depois de tentar um pedido. */
export type ResultadoExecucao = {
  ok: boolean;
  mensagem: string;
  testeSeco?: boolean;
  /** Falha que não adianta repetir sozinho (login pediu verificação, baixa não confirmada…). */
  definitivo?: boolean;
};

export const LIMITE_TENTATIVAS = 3;
export const TRAVADO_APOS_MS = 10 * 60 * 1000;
export const CHAVE_MODO_ROBO = "sienge_robo_substituicao";

export function modoDoRobo(valor: unknown): ModoRobo {
  return valor === "ligado" || valor === "teste_seco" ? valor : "desligado";
}

/** Id do título no Sienge guardado no registro de envio (`sienge_titulo_<documento>`). */
export function idDoRegistro(registro: string | null | undefined): number | null {
  if (!registro) return null;
  try {
    const id = Number((JSON.parse(registro) as { id?: unknown }).id);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

function faltaDeId(billIdPRC: number | null, billIdNF: number | null): string | null {
  const faltam = [billIdPRC === null && "da PRC", billIdNF === null && "da NF"].filter(Boolean);
  return faltam.length ? `O Sienge não devolveu o número do título ${faltam.join(" e ")}: faça a substituição no próprio Sienge.` : null;
}

export function novoPedido(d: {
  documentoPRC: string;
  billIdPRC: number | null;
  documentoNF: string;
  billIdNF: number | null;
  numeroOS: string;
  beneficiario: string;
  valorCentavos: number;
}): NovoPedido {
  const problema = faltaDeId(d.billIdPRC, d.billIdNF);
  return {
    documento_prc: d.documentoPRC,
    bill_id_prc: d.billIdPRC,
    documento_nf: d.documentoNF,
    bill_id_nf: d.billIdNF,
    numero_os: d.numeroOS,
    beneficiario: d.beneficiario,
    valor_centavos: d.valorCentavos,
    status: problema ? "erro" : "pendente",
    tentativas: 0,
    mensagem: problema,
    print_caminho: null,
    teste_seco: false,
    iniciado_em: null,
    concluido_em: null,
  };
}

/** Só volta para a fila o que deu erro ou o que foi concluído apenas em teste seco. */
export function podeTentarDeNovo(p: Pick<PedidoSubstituicao, "status" | "teste_seco">): boolean {
  return p.status === "erro" || (p.status === "concluido" && p.teste_seco);
}

export function valoresParaTentarDeNovo(billIdPRC: number | null, billIdNF: number | null) {
  const problema = faltaDeId(billIdPRC, billIdNF);
  return {
    bill_id_prc: billIdPRC,
    bill_id_nf: billIdNF,
    status: (problema ? "erro" : "pendente") as StatusSubstituicao,
    tentativas: 0,
    mensagem: problema,
    teste_seco: false,
    iniciado_em: null,
    concluido_em: null,
  };
}

/** Pedido "executando" há tempo demais (o robô caiu no meio): devolve o que mudar, ou null se ainda está no prazo. */
export function liberarTravado(p: PedidoSubstituicao, agora: Date): Partial<PedidoSubstituicao> | null {
  if (p.status !== "executando") return null;
  if (p.iniciado_em && agora.getTime() - Date.parse(p.iniciado_em) < TRAVADO_APOS_MS) return null;
  return p.tentativas >= LIMITE_TENTATIVAS
    ? { status: "erro", mensagem: "O robô parou no meio por três vezes. Confira o título no Sienge antes de tentar de novo.", concluido_em: agora.toISOString() }
    : { status: "pendente", iniciado_em: null };
}

/** O pedido pendente mais antigo. */
export function proximoDaFila(pedidos: PedidoSubstituicao[]): PedidoSubstituicao | null {
  return pedidos.filter((p) => p.status === "pendente").sort((a, b) => a.criado_em.localeCompare(b.criado_em))[0] ?? null;
}

export function aoReivindicar(p: PedidoSubstituicao, modo: ModoRobo, agora: Date): Partial<PedidoSubstituicao> {
  return { status: "executando", tentativas: p.tentativas + 1, teste_seco: modo !== "ligado", iniciado_em: agora.toISOString(), mensagem: null };
}

export function aoTerminar(p: PedidoSubstituicao, r: ResultadoExecucao, agora: Date): Partial<PedidoSubstituicao> {
  const mensagem = r.mensagem.slice(0, 500);
  if (r.ok) return { status: "concluido", mensagem, teste_seco: !!r.testeSeco, concluido_em: agora.toISOString() };
  if (r.definitivo || p.tentativas >= LIMITE_TENTATIVAS) return { status: "erro", mensagem, concluido_em: agora.toISOString() };
  return { status: "pendente", mensagem, iniciado_em: null };
}
