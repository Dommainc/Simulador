/**
 * Decide o que fazer com um pedido de substituição. Não sabe nada de navegador nem de rede: recebe a API (leitura) e a
 * tela (escrita) prontas. Regra: confere pela API antes de agir, e só dá como feito o que a API confirmar depois.
 */
import type { ModoRobo, PedidoSubstituicao, ResultadoExecucao } from "../../src/lib/comissoes/sienge/filaSubstituicao.ts";

export type Api = {
  /** Todas as parcelas do título constam como "Totalmente paga"? */
  tituloBaixado: (billId: number) => Promise<boolean>;
};

export type PedidoDeTela = { billIdPRC: number; documentoPRC: string; billIdNF: number; efetuar: boolean };

export type Tela = {
  /** Preenche a aba "Substituição" do título da NF; só clica em "Salvar" quando `efetuar` é verdadeiro. */
  substituir: (p: PedidoDeTela) => Promise<void>;
  /** Print da tela como está, para análise. */
  fotografar: () => Promise<Uint8Array | null>;
};

/** Falha que não adianta repetir sozinho: alguém precisa olhar. */
export class ErroDefinitivo extends Error {}

export type Execucao = { resultado: ResultadoExecucao; print: Uint8Array | null };

const LEITURAS_DE_CONFIRMACAO = 3;

export async function executarPedido(
  pedido: PedidoSubstituicao,
  modo: Exclude<ModoRobo, "desligado">,
  deps: { api: Api; tela: Tela; esperar?: (ms: number) => Promise<void> },
): Promise<Execucao> {
  const { api, tela, esperar = (ms) => new Promise((r) => setTimeout(r, ms)) } = deps;
  const sem = (resultado: ResultadoExecucao): Execucao => ({ resultado, print: null });
  const foto = () => tela.fotografar().catch(() => null);
  const motivo = (e: unknown) => (e instanceof Error ? e.message : String(e));

  const { bill_id_prc: prc, bill_id_nf: nf } = pedido;
  if (!prc || !nf) return sem({ ok: false, definitivo: true, mensagem: "Falta o número do título da PRC ou da NF no Sienge." });

  try {
    if (await api.tituloBaixado(prc)) return sem({ ok: true, mensagem: "A PRC já estava baixada no Sienge." });
  } catch (e) {
    return sem({ ok: false, mensagem: `Não consegui conferir a PRC no Sienge: ${motivo(e)}` });
  }

  const efetuar = modo === "ligado";
  try {
    await tela.substituir({ billIdPRC: prc, documentoPRC: pedido.documento_prc, billIdNF: nf, efetuar });
  } catch (e) {
    return { resultado: { ok: false, definitivo: e instanceof ErroDefinitivo, mensagem: motivo(e) }, print: await foto() };
  }

  if (!efetuar) return { resultado: { ok: true, testeSeco: true, mensagem: "Teste seco: tela preenchida, nenhuma baixa feita." }, print: await foto() };

  for (let i = 0; i < LEITURAS_DE_CONFIRMACAO; i++) {
    await esperar(5000);
    try {
      if (await api.tituloBaixado(prc)) return sem({ ok: true, mensagem: `PRC baixada por substituição pela NF (título ${nf}).` });
    } catch {
      /* a próxima leitura tenta de novo */
    }
  }
  // A baixa pode ter acontecido ou não: ninguém repete sozinho.
  return { resultado: { ok: false, definitivo: true, mensagem: "Baixa não confirmada no Sienge. Confira o título antes de tentar de novo." }, print: await foto() };
}
