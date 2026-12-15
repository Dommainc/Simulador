import type { Regra } from "@/lib/comissoes/motor/tipos";

/** Por que o passo 1 ainda não deixa seguir para a OS (null = pode seguir). */
export type MotivoBloqueio = "regra" | "contrato" | "ato";

export const TEXTO_BLOQUEIO: Record<MotivoBloqueio, string> = {
  regra: "Escolha a regra de comissão.",
  contrato: "Informe o valor do contrato (Valor de venda).",
  ato: "O ato não pode ser maior que o valor do contrato.",
};

export function motivoBloqueio(p: { regra: Regra | undefined; contratoCentavos: number; atoCentavos: number }): MotivoBloqueio | null {
  if (!p.regra) return "regra";
  if (p.contratoCentavos <= 0) return "contrato";
  if (p.atoCentavos > p.contratoCentavos) return "ato";
  return null;
}

export const podeContinuar = (p: Parameters<typeof motivoBloqueio>[0]) => motivoBloqueio(p) === null;
