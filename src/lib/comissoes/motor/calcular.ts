import { aplicarPercentual } from "./dinheiro";
import type { Regra, RegraPapel, ResultadoCalculo, ResultadoPapel, VendaInput } from "./tipos";

function comissaoDoPapel(p: RegraPapel, venda: VendaInput): number {
  switch (p.base) {
    case "venda":
      return aplicarPercentual(venda.valorVendaCentavos, p.percentual);
    case "unidade":
      return aplicarPercentual(venda.valorUnidadeCentavos, p.percentual);
    case "fixo":
      return p.valorFixoCentavos ?? 0;
  }
}

/**
 * Distribui o ato entre os papéis que antecipam (spec §4.2) e devolve a parte da Domma.
 * Muta `antecipacaoCentavos` dos itens em `resultado`.
 */
function distribuirAto(regra: Regra, venda: VendaInput, resultado: ResultadoPapel[]): number {
  const minimo = regra.dommaMinimoCentavos;
  if (minimo === null) return 0;

  const ato = venda.valorAtoCentavos;
  if (ato <= minimo) return ato;

  const participantes = regra.papeis
    .map((p, i) => ({ regra: p, res: resultado[i] }))
    .filter((x) => x.regra.pctAntecipacao > 0)
    .sort((a, b) => a.regra.ordemAntecipacao - b.regra.ordemAntecipacao);

  const disponivel = ato - minimo;
  const totalParticipantes = participantes.reduce((s, x) => s + x.res.comissaoCentavos, 0);

  if (disponivel >= totalParticipantes) {
    for (const x of participantes) x.res.antecipacaoCentavos = x.res.comissaoCentavos;
    return minimo + (disponivel - totalParticipantes);
  }

  for (const x of participantes) {
    x.res.antecipacaoCentavos = Math.min(
      aplicarPercentual(disponivel, x.regra.pctAntecipacao),
      x.res.comissaoCentavos,
    );
  }

  let sobra = disponivel - participantes.reduce((s, x) => s + x.res.antecipacaoCentavos, 0);
  for (const x of participantes) {
    if (sobra <= 0) break;
    const falta = x.res.comissaoCentavos - x.res.antecipacaoCentavos;
    const extra = Math.min(sobra, falta);
    x.res.antecipacaoCentavos += extra;
    sobra -= extra;
  }

  return minimo + Math.max(0, sobra);
}

/** Calcula comissões, antecipações e a parte da Domma para uma venda segundo uma regra. */
export function calcular(venda: VendaInput, regra: Regra): ResultadoCalculo {
  const porPapel: ResultadoPapel[] = regra.papeis.map((p) => ({
    papel: p.papel,
    comissaoCentavos: comissaoDoPapel(p, venda),
    antecipacaoCentavos: 0,
  }));

  const dommaCentavos = distribuirAto(regra, venda, porPapel);
  const totalComissoesCentavos = porPapel.reduce((s, p) => s + p.comissaoCentavos, 0);

  return { porPapel, dommaCentavos, totalComissoesCentavos };
}
