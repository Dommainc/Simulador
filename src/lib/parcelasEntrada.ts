/**
 * Lançamento manual das parcelas de entrada (pró-soluto).
 *
 * A distribuição automática foi removida a pedido do comercial: quem monta o
 * parcelamento da entrada é o corretor. Estas funções são o que ele usa para
 * criar, alterar e limpar parcelas.
 *
 * Duas regras atravessam tudo aqui:
 *
 * 1. **O número do mês nunca muda.** Ele é a âncora entre a parcela e o
 *    cronograma de obra. O `deleteRow` antigo renumerava as linhas ao excluir,
 *    o que fazia a taxa de obra do mês 6 passar a valer como mês 5 e descolava
 *    o cronograma inteiro do calendário real.
 *
 * 2. **Só a coluna Entrada é tocada.** Taxa de obra, prestação de financiamento,
 *    datas e evolução continuam vindo do cálculo automático.
 *
 * São funções puras: recebem o fluxo, devolvem outro. Nada de React aqui.
 */

import type { ManualFlowRow } from '@/hooks/useManualFlowEditor';

/**
 * Quais meses do fluxo aparecem na tabela.
 *
 * Some as linhas em que nada foi cobrado ainda — sem isso, centenas de meses
 * futuros e vazios inundariam a tabela. A exceção é o início: do mês 1 até o
 * primeiro mês com algum encargo AUTOMÁTICO (hoje o mês 2, a taxa de obra) é
 * exatamente a janela da parcela de entrada, e ela nasce zerada até o corretor
 * digitar. Escondê-la deixava o mês 1 sem nenhuma linha onde lançar a entrada
 * diretamente — só existia o atalho "Adicionar parcela" da barra, sem
 * visibilidade de que era ali que ela deveria começar.
 *
 * A janela é ancorada no encargo automático, não em "qualquer valor": se o
 * corretor já digitou a entrada no mês 1, isso não pode colapsar a janela e
 * esconder o mês 2 — ele continua sendo "antes da taxa de obra" até ela
 * realmente começar.
 */
export function linhasVisiveis(flow: ManualFlowRow[], isManualMode: boolean): ManualFlowRow[] {
  // Fora do modo manual, ignora manualProSoluto/manualConstructionFee mesmo que
  // estejam preenchidos — só o valor calculado conta. `entradaDoMes`/
  // `taxaObraDoMes` não fazem essa distinção sozinhas (presumem que quem chamou
  // já limpou os campos manuais, como getDisplayFlow faz fora do modo manual).
  const temValor = (row: ManualFlowRow) =>
    (isManualMode ? entradaDoMes(row) : row.proSolutoPayment) > 0
    || (isManualMode ? taxaObraDoMes(row) : row.constructionFee) > 0
    || (row.financingInstallment ?? 0) > 0;

  const temEncargoAutomatico = (row: ManualFlowRow) =>
    (isManualMode ? taxaObraDoMes(row) : row.constructionFee) > 0
    || (row.financingInstallment ?? 0) > 0;

  const primeiroMesComEncargoAutomatico = flow.find(temEncargoAutomatico)?.month;

  return flow.filter((row) =>
    temValor(row)
    || (primeiroMesComEncargoAutomatico !== undefined && row.month <= primeiroMesComEncargoAutomatico)
  );
}

/**
 * Valor lançado na Entrada de um mês, seja digitado ou herdado do cálculo.
 *
 * Funciona nos dois modos sem precisar checar `isManualMode`: fora do modo
 * manual, `manualProSoluto` vem `undefined` (getDisplayFlow limpa o campo), e
 * o `??` cai sozinho em `proSolutoPayment`.
 */
export function entradaDoMes(row: ManualFlowRow): number {
  return row.manualProSoluto ?? row.proSolutoPayment ?? 0;
}

/**
 * Valor da Taxa de Obra exibido para o mês — ou a prestação de financiamento,
 * nos meses em que ela assume (as duas nunca coexistem no mesmo mês).
 *
 * Mesma regra em três lugares antes desta função existir (a tabela de fluxo,
 * o gráfico e o resumo de linhas visíveis) — foi assim que o gráfico ficou
 * para trás quando a tabela ganhou o fallback para `manualConstructionFee`.
 */
export function taxaObraDoMes(row: ManualFlowRow): number {
  if (row.isFinancingInstallmentMonth) return row.financingInstallment ?? 0;
  return row.manualConstructionFee ?? row.constructionFee ?? 0;
}

/** Recalcula total e comprometimento após mexer na Entrada. */
function comNovaEntrada(
  row: ManualFlowRow,
  valor: number,
  rendaFamiliar: number
): ManualFlowRow {
  const entrada = Math.round(valor * 100) / 100;
  const taxaObra = row.manualConstructionFee ?? row.constructionFee ?? 0;
  const financiamento = row.isFinancingInstallmentMonth ? (row.financingInstallment ?? 0) : 0;
  const total = entrada + taxaObra + financiamento;

  return {
    ...row,
    manualProSoluto: entrada,
    total,
    incomeCommitmentPercentage: rendaFamiliar > 0 ? (total / rendaFamiliar) * 100 : 0,
  };
}

export interface ParametrosSerie {
  valor: number;
  mesInicial: number;
  quantidade: number;
}

export interface ResultadoSerie {
  fluxo: ManualFlowRow[];
  /** Meses que já tinham parcela e foram substituídos. */
  mesesSubstituidos: number[];
  /** Meses da série que não existem no horizonte do fluxo e foram ignorados. */
  mesesForaDoHorizonte: number[];
}

/**
 * Meses que a série ocupará, antes de aplicar.
 *
 * Serve para o diálogo avisar "3 meses já têm parcela e serão substituídos"
 * antes de o corretor confirmar — substituir sem aviso apagaria trabalho.
 */
export function conflitosDaSerie(
  fluxo: ManualFlowRow[],
  { mesInicial, quantidade }: Pick<ParametrosSerie, 'mesInicial' | 'quantidade'>
): number[] {
  const alvo = new Set<number>();
  for (let i = 0; i < quantidade; i++) alvo.add(mesInicial + i);

  return fluxo
    .filter((row) => alvo.has(row.month) && entradaDoMes(row) > 0)
    .map((row) => row.month);
}

/**
 * Cria uma série de parcelas de valor constante.
 *
 * O caso comum do parcelamento de entrada — "R$ 1.000 do mês 1 ao 20" — em uma
 * ação só. Valores diferentes por faixa se montam com duas séries; um construtor
 * de faixas foi descartado até se saber se isso acontece na prática.
 *
 * Substitui o que houver nos meses cobertos, e relata quais eram.
 */
export function criarSerie(
  fluxo: ManualFlowRow[],
  { valor, mesInicial, quantidade }: ParametrosSerie,
  rendaFamiliar: number
): ResultadoSerie {
  const mesesSubstituidos = conflitosDaSerie(fluxo, { mesInicial, quantidade });

  const alvo = new Set<number>();
  for (let i = 0; i < quantidade; i++) alvo.add(mesInicial + i);

  const existentes = new Set(fluxo.map((r) => r.month));
  const mesesForaDoHorizonte = [...alvo].filter((m) => !existentes.has(m)).sort((a, b) => a - b);

  const novo = fluxo.map((row) =>
    alvo.has(row.month) ? comNovaEntrada(row, valor, rendaFamiliar) : row
  );

  return { fluxo: novo, mesesSubstituidos, mesesForaDoHorizonte };
}

/** Define a Entrada de um mês específico — os reforços pontuais. */
export function definirParcela(
  fluxo: ManualFlowRow[],
  mes: number,
  valor: number,
  rendaFamiliar: number
): ManualFlowRow[] {
  return fluxo.map((row) => (row.month === mes ? comNovaEntrada(row, valor, rendaFamiliar) : row));
}

/**
 * Zera a Entrada do mês, preservando a linha.
 *
 * Não remove a linha do array: a taxa de obra daquele mês continua devida. A
 * linha some da tabela por conta do filtro de linhas vazias, se não sobrar nada
 * nela — e continua visível se sobrar taxa de obra.
 */
export function removerParcela(
  fluxo: ManualFlowRow[],
  mes: number,
  rendaFamiliar: number
): ManualFlowRow[] {
  return definirParcela(fluxo, mes, 0, rendaFamiliar);
}

/** Zera a Entrada de todos os meses, para recomeçar o parcelamento. */
export function limparTodasParcelas(
  fluxo: ManualFlowRow[],
  rendaFamiliar: number
): ManualFlowRow[] {
  return fluxo.map((row) => comNovaEntrada(row, 0, rendaFamiliar));
}

export interface ResumoEntrada {
  /** Soma das parcelas lançadas. */
  totalLancado: number;
  /** Quanto falta para fechar o pró-soluto. Negativo = passou. */
  saldo: number;
  /** Verdadeiro quando o saldo fecha (tolerância de centavo). */
  fechou: boolean;
  /** Quantidade de meses com parcela lançada. */
  quantidadeParcelas: number;
  /** Mês da primeira parcela, ou null se nenhuma foi lançada. */
  primeiroMes: number | null;
  /** Mês da última parcela, ou null se nenhuma foi lançada. */
  ultimoMes: number | null;
}

/**
 * Resumo do parcelamento para a barra de ações.
 *
 * Não há mais um prazo configurado para comparar contra: o campo "Prazo de
 * parcelas Pró-soluto" foi removido dos Parâmetros — quantos meses a entrada
 * leva é agora consequência do que foi lançado, não uma meta definida antes.
 * `ultimoMes` é essa consequência.
 */
export function resumoEntrada(fluxo: ManualFlowRow[], proSolutoTotal: number): ResumoEntrada {
  const comParcela = fluxo.filter((row) => entradaDoMes(row) > 0);
  const totalLancado = comParcela.reduce((soma, row) => soma + entradaDoMes(row), 0);
  const saldo = Math.round((proSolutoTotal - totalLancado) * 100) / 100;

  return {
    totalLancado: Math.round(totalLancado * 100) / 100,
    saldo,
    fechou: Math.abs(saldo) < 0.01,
    quantidadeParcelas: comParcela.length,
    primeiroMes: comParcela.length > 0 ? Math.min(...comParcela.map((r) => r.month)) : null,
    ultimoMes: comParcela.length > 0 ? Math.max(...comParcela.map((r) => r.month)) : null,
  };
}

/**
 * Mês da última parcela de entrada num fluxo já resolvido (`proSolutoPayment`
 * contendo o valor final, manual ou automático).
 *
 * Usada pelos geradores de PDF e DOCX para imprimir o prazo real da entrada —
 * derivado do que foi lançado, já que não existe mais um prazo configurado.
 */
export function ultimoMesComEntrada(flow: { month: number; proSolutoPayment: number }[]): number | null {
  const comEntrada = flow.filter((row) => (row.proSolutoPayment ?? 0) > 0);
  return comEntrada.length > 0 ? Math.max(...comEntrada.map((row) => row.month)) : null;
}

/** Teto de parcelas de entrada que um empreendimento pode configurar. */
export const LIMITE_MAXIMO_PARCELAS_ENTRADA = 500;

/** Limite aplicado quando o empreendimento não tem valor configurado. */
export const LIMITE_PADRAO_PARCELAS_ENTRADA = 100;

/** Quantos meses têm parcela de entrada lançada. */
export function contarParcelas(fluxo: ManualFlowRow[]): number {
  return fluxo.filter((row) => entradaDoMes(row) > 0).length;
}

/**
 * Quantas parcelas ainda cabem no limite. Nunca negativo: reduzir o limite depois
 * de lançar não apaga as parcelas existentes, só impede novas.
 */
export function parcelasDisponiveis(fluxo: ManualFlowRow[], limite: number): number {
  return Math.max(0, limite - contarParcelas(fluxo));
}

/**
 * Último mês em que uma parcela de entrada pode cair. A entrada vai do mês 1 até o
 * mês do limite do empreendimento, então o teto é o maior limite aceito. O fluxo
 * cresce até aí quando o corretor lança uma parcela além do seu fim atual.
 */
export const MES_MAXIMO_FLUXO = LIMITE_MAXIMO_PARCELAS_ENTRADA;

/**
 * Total de parcelas depois de aplicar a série. Meses da série que já tinham
 * parcela são substituídos, então contam uma vez. Meses além do fim atual do
 * fluxo contam: o fluxo é estendido para recebê-los. Só o que passa de
 * `MES_MAXIMO_FLUXO` fica de fora.
 */
export function parcelasAposSerie(fluxo: ManualFlowRow[], { valor, mesInicial, quantidade }: ParametrosSerie): number {
  if (valor <= 0) return contarParcelas(fluxo);
  const alvo = new Set<number>();
  for (let i = 0; i < quantidade; i++) {
    if (mesInicial + i <= MES_MAXIMO_FLUXO) alvo.add(mesInicial + i);
  }

  const foraDaSerie = fluxo.filter((row) => !alvo.has(row.month) && entradaDoMes(row) > 0).length;
  return foraDaSerie + alvo.size;
}

/**
 * Verdadeiro quando a série cabe no limite pela quantidade pedida. Conta todas as
 * parcelas pedidas, inclusive as que cairiam depois do fim do fluxo: a série diz
 * quantas parcelas o corretor quer, e o limite precisa comportar essa quantidade.
 * Meses da série que já têm parcela são substituídos e liberam a vaga.
 */
export function serieCabeNoLimite(fluxo: ManualFlowRow[], params: ParametrosSerie, limite: number): boolean {
  const substituidas = conflitosDaSerie(fluxo, params).length;
  const vagas = parcelasDisponiveis(fluxo, limite) + substituidas;
  return (
    params.mesInicial + params.quantidade - 1 <= limite
    && params.quantidade <= vagas
    && parcelasAposSerie(fluxo, params) <= limite
  );
}

/**
 * Último mês em que o empreendimento aceita parcela de entrada: o limite de
 * parcelas é também o prazo da entrada, então um empreendimento de 48 parcelas
 * recebe entrada do mês 1 ao mês 48, mesmo que o fluxo tenha 60 meses.
 */
export function mesDentroDoPrazo(mes: number, limite: number): boolean {
  return mes >= 1 && mes <= limite;
}

/**
 * Verdadeiro quando lançar `valor` no mês levaria o fluxo além do limite. Valido
 * tanto para a célula da tabela quanto para o redistribuir.
 */
export function lancamentoExcedeLimite(fluxo: ManualFlowRow[], mes: number, valor: number, limite: number): boolean {
  return valor > 0 && (!mesDentroDoPrazo(mes, limite) || parcelasAposLancamento(fluxo, mes, valor) > limite);
}

/**
 * Total de parcelas depois de lançar (ou zerar, com valor 0) um mês. Lançar
 * sobre um mês que já tem parcela substitui, então não aumenta a conta.
 */
export function parcelasAposLancamento(fluxo: ManualFlowRow[], mes: number, valor: number): number {
  const total = contarParcelas(fluxo);
  const linha = fluxo.find((row) => row.month === mes);
  // Mês além do fim do fluxo: o fluxo é estendido, então é uma parcela nova.
  if (!linha) return valor > 0 && mes >= 1 && mes <= MES_MAXIMO_FLUXO ? total + 1 : total;
  const jaTemParcela = entradaDoMes(linha) > 0;
  if (valor > 0) return total + (jaTemParcela ? 0 : 1);
  return total - (jaTemParcela ? 1 : 0);
}

/**
 * Série inicial de uma simulação nova: o saldo da entrada dividido igualmente pelo
 * máximo de parcelas do empreendimento, em centavos, com a sobra do arredondamento
 * na última parcela. Sem saldo ou sem parcelas, não há série.
 */
export function serieInicialMaxima(saldo: number, quantidade: number): { valor: number; ultima: number; quantidade: number } | null {
  const n = Math.floor(quantidade);
  const centavos = Math.round(saldo * 100);
  if (n < 1 || centavos < n) return null;
  const base = Math.floor(centavos / n);
  return { valor: base / 100, ultima: (centavos - base * (n - 1)) / 100, quantidade: n };
}
