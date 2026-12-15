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
  /** Indexador do CV (idindexadorSienge); null quando não se aplica. */
  idindexador?: number | null;
}

export interface LinhaDoFluxo {
  month: number;
  date: string;
  proSolutoPayment?: number;
  manualProSoluto?: number;
}

/** Código do indexador Real no CV (padrão da tela de edição). */
export const CODIGO_INDEXADOR_REAL = 0;
/** Código do indexador INCC no CV. */
export const CODIGO_INDEXADOR_INCC: number | null = 2;

export type IndexadorReserva = 'real' | 'incc';

export const codigoDoIndexador = (i: IndexadorReserva): number | null =>
  i === 'incc' ? CODIGO_INDEXADOR_INCC : CODIGO_INDEXADOR_REAL;

/** Código salvo → opção da tela. Sem código ou desconhecido, vale Real (o padrão). */
export const indexadorDoCodigo = (c: number | null | undefined): IndexadorReserva =>
  c != null && CODIGO_INDEXADOR_INCC != null && c === CODIGO_INDEXADOR_INCC ? 'incc' : 'real';

/** Texto da coluna Indexador: Real, INCC, traço (sem indexador) ou o código, se for outro. */
export const rotuloIndexador = (c: number | null | undefined): string => {
  if (c == null) return '—';
  if (c === CODIGO_INDEXADOR_REAL) return 'Real';
  if (CODIGO_INDEXADOR_INCC != null && c === CODIGO_INDEXADOR_INCC) return 'INCC';
  return `código ${c}`;
};

/** Uma parte de uma série dividida: quantas parcelas, a partir de qual vencimento, com qual indexador. */
export interface ParteSerie {
  quantidade: number;
  /** Vencimento da primeira parcela da parte (AAAA-MM-DD). Vazio = vencimento da série. */
  dataInicial?: string | null;
  /** Indexador do CV (idindexadorSienge). Vazio = sem indexador. */
  idindexador?: number | null;
}

/** Ajustes que o back-office faz numa série calculada: vencimento, indexador e, se quiser, divisão em partes. */
export interface AjusteSerie {
  /** Vencimento da primeira parcela (AAAA-MM-DD). */
  dataInicial?: string | null;
  /** Indexador do CV (idindexadorSienge). Ex.: Real = 0. Vazio = sem indexador. */
  idindexador?: number | null;
  /** Divisão da série em partes (ex.: 12 parcelas em Real e 11 em INCC). Quando há partes, valem as partes. */
  partes?: ParteSerie[];
}

/** Uma série antes de dividir, com a chave usada nos ajustes. A tela de edição parte destas linhas. */
export interface LinhaFluxoReserva {
  chave: string;
  tipo: TipoSerieCv;
  quantidade: number;
  valor: number;
  dataInicial: string | null;
  idindexador: number | null;
  partes: ParteSerie[] | null;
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
  /** Ajustes por série, chaveados por `${posicao}:${tipo}` (ver montarReserva). */
  ajustes?: Record<string, AjusteSerie> | null;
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
  /** Séries antes de dividir, com a chave dos ajustes: a tela de edição monta as linhas a partir daqui. */
  fluxo: LinhaFluxoReserva[];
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

const ehData = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * Divide uma série em partes. Cada parte tem a sua quantidade, vencimento e indexador; valor
 * e tipo são os da série. A soma das partes precisa bater com a quantidade da série.
 */
function dividirSerie(serie: SerieCv, partes: ParteSerie[], bloqueios: string[]): SerieCv[] {
  const invalida = partes.some((p) => !Number.isInteger(p.quantidade) || p.quantidade < 1);
  const soma = partes.reduce((t, p) => t + (Number.isInteger(p.quantidade) ? p.quantidade : 0), 0);
  if (invalida) bloqueios.push(`Cada parte da série ${serie.tipo} precisa ter pelo menos 1 parcela.`);
  else if (soma !== serie.quantidade) {
    bloqueios.push(`As partes da série ${serie.tipo} somam ${soma} parcelas, mas a série tem ${serie.quantidade}.`);
  }
  return partes.map((p) => {
    let dataInicial = serie.dataInicial;
    if (p.dataInicial) {
      if (ehData(p.dataInicial)) dataInicial = p.dataInicial;
      else bloqueios.push(`A data de vencimento de uma parte da série ${serie.tipo} é inválida.`);
    }
    const idindexador = p.idindexador ?? null;
    if (idindexador != null && (!Number.isInteger(idindexador) || idindexador < 0)) {
      bloqueios.push(`O indexador de uma parte da série ${serie.tipo} precisa ser um código inteiro, zero ou maior.`);
    }
    const quantidade = Number.isInteger(p.quantidade) && p.quantidade > 0 ? p.quantidade : 0;
    return {
      tipo: serie.tipo,
      gerencial: serie.gerencial,
      valor: serie.valor,
      quantidade,
      dataInicial,
      total: centavos(serie.valor * quantidade),
      idindexador,
    };
  });
}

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
  const serieBase: SerieCv[] = [];
  {
    if (atoLiquido > 0) serieBase.push(serieUnica('Ato', atoLiquido, false, dataAto));
    if (documentacao > 0) serieBase.push(serieUnica('Parcela Mensal', documentacao, false, dataAto));
    serieBase.push(...agruparParcelas(fluxo));
    if (financiamento > 0) serieBase.push(serieUnica('Financiamento', financiamento, false, null));
    if (fgts > 0) serieBase.push(serieUnica('FGTS', fgts, false, null));
    if (subsidio > 0) serieBase.push(serieUnica('Subsídio', subsidio, false, null));
    if (desconto > 0) serieBase.push(serieUnica('Desconto', desconto, true, null));
    if (avaliacao > venda) serieBase.push(serieUnica('Bônus', avaliacao - venda, true, null));
  }

  // Ajustes do back-office por série: vencimento e indexador (valor e tipo não mudam) e,
  // quando há partes, a divisão da série em mais de uma série (cada uma com seu vencimento
  // e indexador). A chave dos ajustes usa a posição da série ANTES de dividir.
  const ajustes = e.ajustes ?? {};
  const series: SerieCv[] = [];
  const linhasFluxo: LinhaFluxoReserva[] = [];
  serieBase.forEach((serie, i) => {
    const chave = `${i}:${serie.tipo}`;
    const aj = ajustes[chave];
    serie.idindexador = aj?.idindexador ?? null;
    if (aj?.idindexador != null && (!Number.isInteger(aj.idindexador) || aj.idindexador < 0)) {
      bloqueios.push(`O indexador da série ${serie.tipo} precisa ser um código inteiro, zero ou maior.`);
    }
    if (aj?.dataInicial) {
      if (ehData(aj.dataInicial)) serie.dataInicial = aj.dataInicial;
      else bloqueios.push(`A data de vencimento da série ${serie.tipo} é inválida.`);
    }
    const partes = aj?.partes?.length ? aj.partes : null;
    linhasFluxo.push({
      chave,
      tipo: serie.tipo,
      quantidade: serie.quantidade,
      valor: serie.valor,
      dataInicial: serie.dataInicial,
      idindexador: serie.idindexador,
      partes,
    });
    if (partes) series.push(...dividirSerie(serie, partes, bloqueios));
    else series.push(serie);
  });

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
    fluxo: linhasFluxo,
  };
}
