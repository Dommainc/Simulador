/** Leitura no Sienge pela API oficial: o robô confere a baixa sem depender da tela. */
import { situacaoDoPagamento } from "../../supabase/functions/_shared/comissoes/siengeProxy.ts";
import { baseDoSienge, cabecalhoBasic } from "../../supabase/functions/_shared/comissoes/siengeRecursos.ts";
import type { Api } from "./executar.ts";

export function apiDoSienge(subdominio: string, usuario: string, senha: string): Api {
  return {
    async tituloBaixado(billId) {
      const r = await fetch(`${baseDoSienge(subdominio)}/bills/${billId}/installments`, {
        headers: { Authorization: cabecalhoBasic(usuario, senha), Accept: "application/json" },
        signal: AbortSignal.timeout(25_000),
      });
      if (!r.ok) throw new Error(`o Sienge respondeu HTTP ${r.status} às parcelas do título ${billId}`);
      const corpo = (await r.json()) as { results?: unknown } | unknown[];
      return situacaoDoPagamento(Array.isArray(corpo) ? corpo : corpo.results).pago;
    },
  };
}
