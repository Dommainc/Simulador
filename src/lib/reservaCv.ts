/**
 * Montador da reserva no CV CRM.
 *
 * Recebe a simulação aprovada e assinada, a configuração do empreendimento e os
 * identificadores do CV, e devolve exatamente o que seria enviado: o corpo da reserva e
 * as séries do fluxo. Também lista tudo o que impede o envio. É função pura: não chama
 * o CV, não lê o banco; quem chama fornece os dados. Por isso serve ao modo de
 * simulação (mostrar o que iria) e ao envio de verdade, com a mesma conferência.
 *
 * Regras (ver docs/superpowers/specs/2026-11-26-assinatura-completa-reserva-cv-design.md):
 * - Ato vai SEM a documentação; a documentação (5% da avaliação) é uma Parcela Mensal.
 * - Parcelas do pró-soluto: meses seguidos de valor igual viram uma série. Parcela
 *   isolada de valor diferente da mensalidade é Intermediária (regra provisória).
 * - Financiamento, FGTS e Subsídio vêm da carta de aprovação.
 * - Desconto e Bônus são séries gerenciais: não somam. Bônus só existe quando a venda
 *   é MENOR que a avaliação e vale a diferença.
 * - A soma do que o cliente paga fecha com: venda − desconto + documentação.
 */
import { calcularProSoluto } from '@/lib/proSolutoCalculations';
import { formatCurrency } from '@/lib/calculations';

export type TipoSerieCv =
  | 'Ato'
  | 'Parcela Mensal'
  | 'Intermediária'
  | 'Financiamento'
  | 'FGTS'
  | 'Subsídio'
  | 'Desconto'
  | 'Bônus';

export interface SerieCv {
  tipo: TipoSerieCv;
  /** Série gerencial: lançada no CV, mas não soma no que o cliente paga. */
  gerencial: boolean;
  /** Valor de cada parcela. */
  valor: number;
  quantidade: number;
  /** Data (AAAA-MM-DD) da primeira parcela; nula quando o simulador não tem a data. */
  dataInicial: string | null;
  /** Valor total da série (valor × quantidade). */
  total: number;
}

export interface LinhaDoFluxo {
  month: number;
  date: string;
  proSolutoPayment?: number;
  manualProSoluto?: number;
}

export interface EntradaReserva {
  simulacao: {
    id: string;
    status?: string | null;
    dados_completos: Record<string, any> | null;
  };
  config: { idtabela: number | null; idtipovenda: number | null };
  /** Do pré-cadastro do CV; `null` quando não há pré-cadastro na simulação. */
  precadastro: { idpessoa_cv: number | string | null } | null;
  corretor: { idcorretor_cv: number | string | null };
  /** A unidade como está no CV neste momento (consultada no mapa); `null` se não achada. */
  unidadeCv: { idempreendimento: number | string; idunidade: number | string; status: string; situacao?: string } | null;
  assinaturaCompleta: boolean;
}

export interface CorpoReservaCv {
  idreserva_int: string;
  idpessoa_cv: number | string | null;
  idempreendimento: number | string | null;
  idunidade: number | string | null;
  idcorretor: number | string | null;
  idtipovenda: number | null;
  idtabela: number | null;
  associados: { nome: string; cpf: string; vinculo?: string }[];
}

export interface ResultadoReserva {
  /** Verdadeiro só quando não há nenhum bloqueio. */
  ok: boolean;
  corpo: CorpoReservaCv;
  series: SerieCv[];
  resumo: { totalPago: number; esperado: number; diferenca: number };
  /** O que impede o envio, em português. */
  bloqueios: string[];
}

const centavos = (v: number) => Math.round(v * 100) / 100;

/** Identificador próprio da reserva: estável para a mesma simulação, base para nunca duplicar. */
export const idReservaInterno = (simulacaoId: string): string => `SIM-${simulacaoId}`;

const valorDaLinha = (l: LinhaDoFluxo) => centavos(l.manualProSoluto ?? l.proSolutoPayment ?? 0);

/** Agrupa as parcelas do pró-soluto: meses seguidos com valor igual viram uma série. */
function agruparParcelas(fluxo: LinhaDoFluxo[]): SerieCv[] {
  const comParcela = fluxo
    .filter((l) => valorDaLinha(l) > 0)
    .sort((a, b) => a.month - b.month);

  const grupos: { valor: number; quantidade: number; dataInicial: string; ultimoMes: number }[] = [];
  for (const l of comParcela) {
    const v = valorDaLinha(l);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.valor === v && l.month === ultimo.ultimoMes + 1) {
      ultimo.quantidade += 1;
      ultimo.ultimoMes = l.month;
    } else {
      grupos.push({ valor: v, quantidade: 1, dataInicial: l.date, ultimoMes: l.month });
    }
  }

  // A mensalidade é o valor da maior série com mais de uma parcela; parcela isolada de
  // valor diferente dela é Intermediária. Sem nenhuma série de 2+ parcelas, não há como
  // distinguir, e tudo vai como Parcela Mensal.
  const maior = grupos.filter((g) => g.quantidade >= 2).sort((a, b) => b.quantidade - a.quantidade)[0];
  return grupos.map((g) => ({
    tipo: maior && g.quantidade === 1 && g.valor !== maior.valor ? 'Intermediária' : 'Parcela Mensal',
    gerencial: false,
    valor: g.valor,
    quantidade: g.quantidade,
    dataInicial: g.dataInicial,
    total: centavos(g.valor * g.quantidade),
  }));
}

const serieUnica = (tipo: TipoSerieCv, valor: number, gerencial: boolean, dataInicial: string | null): SerieCv => ({
  tipo,
  gerencial,
  valor: centavos(valor),
  quantidade: 1,
  dataInicial,
  total: centavos(valor),
});

export function montarReserva(e: EntradaReserva): ResultadoReserva {
  const dados = (e.simulacao.dados_completos ?? {}) as Record<string, any>;
  const imovel = dados.property ?? {};
  const carta = dados.approval_letter ?? {};
  const params = dados.simulation_params ?? {};
  const fluxo: LinhaDoFluxo[] = Array.isArray(dados.flow) ? dados.flow : [];
  const clientes: any[] = Array.isArray(dados.clients) ? dados.clients : [];

  const venda = Number(imovel.sale_value) || 0;
  const avaliacao = Number(imovel.appraisal_value) || 0;
  const desconto = Number(params.discount) || 0;
  const financiamento = Number(carta.financed_value) || 0;
  const fgts = Number(carta.fgts) || 0;
  const subsidio = Number(carta.subsidy) || 0;

  // Mesma regra do simulador: o ato cobre primeiro a documentação, depois o saldo.
  const entrada = calcularProSoluto({
    saleValue: venda,
    appraisalValue: avaliacao,
    financedValue: financiamento,
    subsidy: subsidio,
    fgts,
    discount: desconto,
    entryAto: Number(params.entry_ato) || 0,
    hasDocumentation: !!params.has_documentation,
  });
  const documentacao = centavos(entrada.documentationCost);
  const atoLiquido = centavos(entrada.atoEfetivo - documentacao);
  const dataAto: string | null = params.simulation_start_date ?? null;

  const bloqueios: string[] = [];

  // --- séries --------------------------------------------------------------------------
  const series: SerieCv[] = [];
  if (atoLiquido > 0) series.push(serieUnica('Ato', atoLiquido, false, dataAto));
  if (documentacao > 0) series.push(serieUnica('Parcela Mensal', documentacao, false, dataAto));
  series.push(...agruparParcelas(fluxo));
  if (financiamento > 0) series.push(serieUnica('Financiamento', financiamento, false, null));
  if (fgts > 0) series.push(serieUnica('FGTS', fgts, false, null));
  if (subsidio > 0) series.push(serieUnica('Subsídio', subsidio, false, null));
  if (desconto > 0) series.push(serieUnica('Desconto', desconto, true, null));
  if (avaliacao > venda) series.push(serieUnica('Bônus', avaliacao - venda, true, null));

  // --- conferência da soma ---------------------------------------------------------------
  const totalPago = centavos(series.filter((s) => !s.gerencial).reduce((soma, s) => soma + s.total, 0));
  const esperado = centavos(venda - desconto + documentacao);
  const diferenca = centavos(totalPago - esperado);

  // --- bloqueios --------------------------------------------------------------------------
  if ((e.simulacao.status || '') !== 'aprovada') bloqueios.push('A simulação precisa estar aprovada.');
  if (!e.assinaturaCompleta) bloqueios.push('A assinatura ainda não foi concluída por todos os clientes.');
  if (e.config.idtabela == null) bloqueios.push('O empreendimento não tem a tabela de preço do CV configurada.');
  if (e.config.idtipovenda == null) bloqueios.push('O empreendimento não tem o tipo de venda do CV configurado.');
  if (!e.precadastro) bloqueios.push('A simulação não tem pré-cadastro do CV.');
  else if (e.precadastro.idpessoa_cv == null || e.precadastro.idpessoa_cv === '') {
    bloqueios.push('O pré-cadastro do CV não traz o identificador da pessoa.');
  }
  if (e.corretor.idcorretor_cv == null || e.corretor.idcorretor_cv === '') {
    bloqueios.push('O corretor não tem identificador no CV.');
  }
  if (!e.unidadeCv) bloqueios.push('A unidade não foi encontrada no mapa do CV.');
  else if (e.unidadeCv.status !== 'disponivel') {
    // Vendida, bloqueada, reservada...: o CV é quem manda, e a reserva não pode ser criada.
    const situacao = String(e.unidadeCv.situacao ?? e.unidadeCv.status ?? '').trim();
    bloqueios.push(`A unidade está ${situacao ? `"${situacao}"` : 'indisponível'} no CV e não pode ser reservada.`);
  }
  if (atoLiquido < 0 || (documentacao > 0 && entrada.atoEfetivo < documentacao)) {
    bloqueios.push(
      `O ato (${formatCurrency(entrada.atoEfetivo)}) é menor que a documentação (${formatCurrency(documentacao)}). Ajuste o ato na simulação.`,
    );
  } else if (Math.abs(diferenca) >= 0.01) {
    bloqueios.push(
      `A soma das séries não fecha: ${formatCurrency(totalPago)} nas séries, mas o esperado é ${formatCurrency(esperado)} ` +
        `(venda − desconto + documentação). Diferença de ${formatCurrency(Math.abs(diferenca))}.`,
    );
  }

  const associados = clientes
    .filter((c) => !c.isMainProponent)
    .slice(clientes.some((c) => c.isMainProponent) ? 0 : 1)
    .map((c) => ({ nome: String(c.full_name ?? ''), cpf: String(c.cpf ?? ''), ...(c.vinculo ? { vinculo: String(c.vinculo) } : {}) }));

  return {
    ok: bloqueios.length === 0,
    corpo: {
      idreserva_int: idReservaInterno(e.simulacao.id),
      idpessoa_cv: e.precadastro?.idpessoa_cv ?? null,
      idempreendimento: e.unidadeCv?.idempreendimento ?? null,
      idunidade: e.unidadeCv?.idunidade ?? null,
      idcorretor: e.corretor.idcorretor_cv ?? null,
      idtipovenda: e.config.idtipovenda,
      idtabela: e.config.idtabela,
      associados,
    },
    series,
    resumo: { totalPago, esperado, diferenca },
    bloqueios,
  };
}
