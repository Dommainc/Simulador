import type { Fixos } from "@/lib/comissoes/config/definicoes";
import type { Regra, RegraPapel } from "@/lib/comissoes/motor/tipos";

/**
 * Pagamentos fixos por regra, configurados em Valores fixos (painel administrativo):
 *  - Diretor(a) House: % sobre toda venda da regra House;
 *  - Diretor(a) de Vendas: % sobre toda venda, House e IMOB (mob incluído);
 *  - Coordenador do canal IMOB: % sobre toda venda IMOB, no lugar do coordenador do time.
 *
 * Os papéis que o painel substitui saem da regra, para não pagar em dobro (a regra House já gravava diretor e diretor
 * de vendas). O resultado é a regra com os papéis fixos aplicados; a regra gravada não muda.
 */
export function aplicarPapeisFixos(regra: Regra, fixos: Fixos): Regra {
  // Na HOUSE, diretor e diretor de vendas passam a ser só os percentuais do painel. Na IMOB, o diretor de valor fixo
  // que a regra já tem continua como está (é outro pagamento); só o diretor de vendas e o coordenador vêm do painel.
  const substituidos = new Set<string>(["diretorVendas"]);
  if (regra.canal === "house") substituidos.add("diretor");
  if (regra.canal === "imob") substituidos.add("coordenador");
  const papeis: RegraPapel[] = regra.papeis.filter((p) => !substituidos.has(p.papel));
  const fixo = (papel: string, percentual: number): RegraPapel => ({ papel, base: "venda", percentual, pctAntecipacao: 0, ordemAntecipacao: 0 });

  if (regra.canal === "house") papeis.push(fixo("diretor", fixos.diretorHousePct));
  papeis.push(fixo("diretorVendas", fixos.diretorVendasPct));
  if (regra.canal === "imob") papeis.push(fixo("coordenador", fixos.coordenadorImob.pct));

  return { ...regra, papeis };
}
