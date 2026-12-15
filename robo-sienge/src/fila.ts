/** De onde o robô tira os pedidos: o servidor local do simulador ou, depois das migrations, o Supabase. */
import {
  CHAVE_MODO_ROBO,
  aoReivindicar,
  aoTerminar,
  liberarTravado,
  modoDoRobo,
  type ModoRobo,
  type PedidoSubstituicao,
} from "../../src/lib/comissoes/sienge/filaSubstituicao.ts";
import type { Execucao } from "./executar.ts";

export type Proximo = { modo: ModoRobo; pedido: PedidoSubstituicao | null; aviso: string | null };

export type Fila = {
  proximo: () => Promise<Proximo>;
  terminar: (pedido: PedidoSubstituicao, execucao: Execucao) => Promise<void>;
};

const base64 = (bytes: Uint8Array | null) => (bytes ? Buffer.from(bytes).toString("base64") : null);

export function filaLocal(url: string, segredo: string): Fila {
  const chamar = async <T>(rota: string, corpo: unknown): Promise<T> => {
    const r = await fetch(`${url.replace(/\/$/, "")}/__comissoes/robo/${rota}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-robo-segredo": segredo },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(30_000),
    });
    const json = (await r.json().catch(() => ({}))) as { data?: T; message?: string };
    if (!r.ok) throw new Error(json.message ?? `o simulador respondeu HTTP ${r.status}`);
    return json.data as T;
  };
  return {
    proximo: () => chamar<Proximo>("proximo", {}),
    terminar: async (pedido, { resultado, print }) => {
      await chamar("resultado", { id: pedido.id, resultado, printBase64: base64(print) });
    },
  };
}

export function filaSupabase(url: string, chaveServico: string, permiteEscrita: boolean): Fila {
  const raiz = url.replace(/\/$/, "");
  const cabecalhos = { apikey: chaveServico, Authorization: `Bearer ${chaveServico}` };
  const rest = async <T>(caminho: string, init: RequestInit = {}): Promise<T> => {
    const r = await fetch(`${raiz}/rest/v1/${caminho}`, {
      ...init,
      headers: { ...cabecalhos, "Content-Type": "application/json", Prefer: "return=representation" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) throw new Error(`o Supabase respondeu HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return (await r.json()) as T;
  };
  const TABELA = "comissoes_sienge_substituicoes";
  /** Altera só se o pedido ainda estiver no estado esperado (dois robôs nunca pegam o mesmo). */
  const alterar = (id: string, estado: string, mudancas: Partial<PedidoSubstituicao>) =>
    rest<PedidoSubstituicao[]>(`${TABELA}?id=eq.${id}&status=eq.${estado}`, { method: "PATCH", body: JSON.stringify(mudancas) });

  return {
    async proximo() {
      const quando = new Date();
      for (const p of await rest<PedidoSubstituicao[]>(`${TABELA}?status=eq.executando&select=*`)) {
        const solta = liberarTravado(p, quando);
        if (solta) await alterar(p.id, "executando", solta);
      }
      const [config] = await rest<{ valor: string }[]>(`comissoes_configuracoes?chave=eq.${CHAVE_MODO_ROBO}&select=valor`);
      const modo = modoDoRobo(config?.valor);
      if (modo === "desligado") return { modo, pedido: null, aviso: null };
      if (modo === "ligado" && !permiteEscrita) {
        return { modo: "desligado", pedido: null, aviso: "O robô está ligado, mas a escrita no Sienge está desligada (SIENGE_PERMITIR_ENVIO)." };
      }
      const [p] = await rest<PedidoSubstituicao[]>(`${TABELA}?status=eq.pendente&order=criado_em.asc&limit=1&select=*`);
      if (!p) return { modo, pedido: null, aviso: null };
      const [meu] = await alterar(p.id, "pendente", aoReivindicar(p, modo, quando));
      return { modo, pedido: meu ?? null, aviso: null };
    },

    async terminar(pedido, { resultado, print }) {
      const quando = new Date();
      const mudancas = aoTerminar(pedido, resultado, quando);
      if (print) {
        const caminho = `substituicoes/${pedido.id}-${quando.getTime()}.png`;
        const r = await fetch(`${raiz}/storage/v1/object/comissoes-os-pdfs/${caminho}`, {
          method: "POST",
          headers: { ...cabecalhos, "Content-Type": "image/png" },
          body: new Uint8Array(print),
        });
        // Sem o print o resultado é gravado do mesmo jeito.
        if (r.ok) mudancas.print_caminho = caminho;
      }
      await alterar(pedido.id, "executando", mudancas);
    },
  };
}
