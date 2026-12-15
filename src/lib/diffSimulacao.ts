/**
 * "De → para" de uma alteração de simulação, para o histórico.
 *
 * Compara o conteúdo antes e depois do salvamento (gravado pelo gatilho em
 * simulacao_alteracoes) e devolve só o que mudou, agrupado por seção e com nomes
 * e valores legíveis. Campo sem nome conhecido não é escondido: vai para
 * "Outros campos" com o caminho técnico.
 */

export interface Mudanca {
  campo: string;
  de: string;
  para: string;
}

export interface GrupoMudancas {
  titulo: string;
  mudancas: Mudanca[];
  /** Grupo longo (fluxo mês a mês): a tela mostra fechado. */
  recolhido?: boolean;
}

type Formato = 'texto' | 'moeda' | 'data' | 'cpf' | 'numero' | 'percentual' | 'fracaoPercentual' | 'simnao';
type Campos = [chave: string, rotulo: string, formato?: Formato][];

const VAZIO = '—';

const CLIENTE: Campos = [
  ['full_name', 'Nome'], ['cpf', 'CPF', 'cpf'], ['rg', 'RG'], ['birth_date', 'Data de nascimento', 'data'],
  ['estado_civil', 'Estado civil'], ['phone', 'Telefone'], ['email', 'E-mail'], ['monthly_income', 'Renda mensal', 'moeda'],
  ['profissao', 'Profissão'], ['cep', 'CEP'], ['address', 'Endereço'], ['bairro', 'Bairro'], ['vinculo', 'Vínculo'],
  ['isMainProponent', 'Titular', 'simnao'], ['notes', 'Observações'],
];
const CLIENTE_IGNORAR = ['id'];

const IMOVEL: Campos = [
  ['empreendimento_name', 'Empreendimento'], ['block', 'Bloco'], ['unit', 'Unidade'],
  ['sale_value', 'Valor de venda', 'moeda'], ['appraisal_value', 'Valor de avaliação', 'moeda'], ['address', 'Endereço'],
];
const IMOVEL_IGNORAR = ['empreendimento_id', '_fromMapa', 'cv_idempreendimento', 'cv_idunidade'];

const INTERMEDIARIO: Campos = [
  ['imobiliaria_name', 'Imobiliária'], ['corretor_name', 'Corretor'], ['manager_name', 'Gerente'],
  ['coordinator_name', 'Coordenador'], ['cca_company_name', 'CCA'],
];
const INTERMEDIARIO_IGNORAR = ['imobiliaria_id', 'corretor_id', 'corretor_user_id', 'cca_company_id'];

const CARTA: Campos = [
  ['approved_value', 'Valor aprovado', 'moeda'], ['financed_value', 'Valor financiado', 'moeda'],
  ['subsidy', 'Subsídio', 'moeda'], ['fgts', 'FGTS', 'moeda'], ['entry_value', 'Entrada', 'moeda'],
  ['first_installment', 'Primeira prestação', 'moeda'], ['bank', 'Banco'],
  ['amortization_system', 'Sistema de amortização'], ['approval_observation', 'Observação'],
];

const CONDICOES: Campos = [
  ['modalidade', 'Modalidade'], ['tipo_venda', 'Tipo de venda'], ['pendencias_venda', 'Pendências da venda futura'],
  ['simulation_start_date', 'Início do fluxo', 'data'],
  ['construction_months', 'Meses de obra', 'numero'], ['construction_rate', 'Taxa de obra', 'fracaoPercentual'],
  ['construction_start_month', 'Mês de início da taxa de obra', 'numero'], ['payment_day', 'Dia de vencimento', 'numero'],
  ['entry_ato', 'Entrada no ato', 'moeda'], ['discount', 'Desconto', 'moeda'],
  ['has_documentation', 'Documentação inclusa', 'simnao'], ['apply_annual_adjustment', 'Reajuste anual', 'simnao'],
  ['financing_interest_rate', 'Juros do financiamento (% a.a.)', 'percentual'], ['habite_se_date', 'Habite-se', 'data'],
  ['has_guarantor', 'Fiador', 'simnao'], ['guarantor_name', 'Nome do fiador'], ['guarantor_email', 'E-mail do fiador'],
  ['entry_bands', 'Faixas de entrada'], ['construction_phases', 'Fases da obra'],
];

const RESUMO: Campos = [
  ['valorFinalVenda', 'Valor final de venda', 'moeda'], ['financedValue', 'Financiamento', 'moeda'],
  ['documentationCost', 'Documentação', 'moeda'], ['proSolutoReal', 'Total da entrada (pró-soluto)', 'moeda'],
];
const RESUMO_IGNORAR = [
  'saleValue', 'appraisalValue', 'subsidy', 'fgts', 'discount', 'entryAto', 'firstInstallment', 'entryValue', 'proSolutoTotal',
];

const RAIZ: Campos = [
  ['totalFamilyIncome', 'Renda familiar', 'moeda'], ['monthlyIncomeCeiling', 'Teto mensal', 'moeda'],
  ['commitmentPercentage', 'Comprometimento da renda', 'percentual'], ['residualBalance', 'Saldo em aberto', 'moeda'],
  ['hasResidualBalance', 'Tem saldo em aberto', 'simnao'], ['isManualMode', 'Fluxo ajustado manualmente', 'simnao'],
  ['precadastro_id', 'Pré-cadastro (CV CRM)'],
];
// Já aparecem por outras seções ou são cópia de outro campo.
const RAIZ_TRATADA = ['clients', 'property', 'intermediary', 'approval_letter', 'simulation_params', 'summary', 'flow', 'payment_flow_json'];

const FLUXO: Campos = [
  ['proSolutoPayment', 'Entrada', 'moeda'], ['constructionFee', 'Taxa de obra', 'moeda'],
  ['financingInstallment', 'Prestação do financiamento', 'moeda'], ['total', 'Total', 'moeda'], ['notes', 'Obs.'],
];
// A data de cada mês acompanha o início do fluxo (já mostrado em Condições); o
// resto é calculado a partir dos campos acima.
const FLUXO_IGNORAR = [
  'month', 'date', 'evolutionPercentage', 'incomeCommitmentPercentage', 'isConstructionFeeOverLimit',
  'isHighEvolutionPhase', 'isFinancingInstallmentMonth', 'manualProSoluto', 'manualConstructionFee', 'manualNotes',
];

// ─── Valores ───────────────────────────────────────────────────────────────
const vazio = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

function iguais(a: unknown, b: unknown): boolean {
  if (vazio(a) && vazio(b)) return true;
  // Tolerância só para ruído de ponto flutuante: taxas como 0,009 → 0,01 precisam aparecer.
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  if (typeof a === 'object' || typeof b === 'object') return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  return a === b;
}

const moeda = (n: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n).replace(/ /g, ' ');
const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

export function formatarValor(v: unknown, formato: Formato = 'texto'): string {
  if (vazio(v)) return VAZIO;
  if (typeof v === 'boolean' || formato === 'simnao') return v ? 'Sim' : 'Não';
  if (Array.isArray(v) || typeof v === 'object') return 'lista/estrutura';
  const n = typeof v === 'number' ? v : Number(v);
  switch (formato) {
    case 'moeda': return Number.isFinite(n) ? moeda(n) : String(v);
    case 'numero': return Number.isFinite(n) ? numero(n) : String(v);
    case 'percentual': return Number.isFinite(n) ? `${numero(n)}%` : String(v);
    case 'fracaoPercentual': return Number.isFinite(n) ? `${numero(n * 100)}%` : String(v);
    case 'data': {
      const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
    }
    case 'cpf': {
      const d = String(v).replace(/\D/g, '');
      return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : String(v);
    }
    default: {
      const s = String(v);
      return s.length > 120 ? `${s.slice(0, 117)}...` : s;
    }
  }
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

const composto = (v: unknown) => v != null && typeof v === 'object';

/** Uma mudança; lista ou estrutura (faixas de entrada, fases) sai como "anterior → alterado". */
function mudanca(campo: string, de: unknown, para: unknown, formato?: Formato): Mudanca {
  if (composto(de) || composto(para)) {
    return { campo, de: vazio(de) ? VAZIO : 'anterior', para: vazio(para) ? VAZIO : 'alterado' };
  }
  return { campo, de: formatarValor(de, formato), para: formatarValor(para, formato) };
}

/** Campos conhecidos com nome amigável; os desconhecidos vão para `outros` com o caminho. */
function compararObjeto(
  antes: unknown, depois: unknown, campos: Campos, ignorar: string[], prefixo: string, outros: Mudanca[],
): Mudanca[] {
  const a = obj(antes), d = obj(depois);
  const mudancas: Mudanca[] = [];
  for (const [chave, rotulo, formato] of campos) {
    if (!iguais(a[chave], d[chave])) mudancas.push(mudanca(rotulo, a[chave], d[chave], formato));
  }
  const conhecidos = new Set([...campos.map(([c]) => c), ...ignorar]);
  for (const chave of new Set([...Object.keys(a), ...Object.keys(d)])) {
    if (conhecidos.has(chave) || iguais(a[chave], d[chave])) continue;
    outros.push(mudanca(`${prefixo}${chave}`, a[chave], d[chave]));
  }
  return mudancas;
}

const soDigitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');
const nomeCliente = (c: Record<string, unknown>, i: number) => String(c.full_name || '').trim() || `Cliente ${i + 1}`;

function compararClientes(antes: unknown, depois: unknown, outros: Mudanca[]): GrupoMudancas[] {
  const a = (Array.isArray(antes) ? antes : []).map(obj);
  const d = (Array.isArray(depois) ? depois : []).map(obj);
  const grupos: GrupoMudancas[] = [];
  const entradaSaida: Mudanca[] = [];
  const usados = new Set<number>();

  // Mesmo cliente = mesmo CPF; sem CPF, a mesma posição.
  const par = (c: Record<string, unknown>, i: number) => {
    const cpf = soDigitos(c.cpf);
    let j = cpf ? a.findIndex((x, k) => !usados.has(k) && soDigitos(x.cpf) === cpf) : -1;
    if (j < 0 && !cpf && i < a.length && !usados.has(i) && !soDigitos(a[i].cpf)) j = i;
    return j;
  };

  d.forEach((c, i) => {
    const j = par(c, i);
    if (j < 0) {
      entradaSaida.push({ campo: 'Cliente adicionado', de: VAZIO, para: nomeCliente(c, i) });
      return;
    }
    usados.add(j);
    const mudancas = compararObjeto(a[j], c, CLIENTE, CLIENTE_IGNORAR, `clients[${i}].`, outros);
    if (mudancas.length) grupos.push({ titulo: `Cliente: ${nomeCliente(c, i)}`, mudancas });
  });
  a.forEach((c, k) => {
    if (!usados.has(k)) entradaSaida.push({ campo: 'Cliente removido', de: nomeCliente(c, k), para: VAZIO });
  });

  if (entradaSaida.length) grupos.unshift({ titulo: 'Clientes', mudancas: entradaSaida });
  return grupos;
}

function compararFluxo(antes: unknown, depois: unknown): Mudanca[] {
  const porMes = (l: unknown) => new Map((Array.isArray(l) ? l : []).map((r) => [Number(obj(r).month), obj(r)]));
  const a = porMes(antes), d = porMes(depois);
  const meses = [...new Set([...a.keys(), ...d.keys()])].sort((x, y) => x - y);
  const mudancas: Mudanca[] = [];
  const ignorados: Mudanca[] = [];
  for (const mes of meses) {
    const ra = a.get(mes), rd = d.get(mes);
    if (!ra) { mudancas.push({ campo: `Mês ${mes}`, de: VAZIO, para: 'incluído' }); continue; }
    if (!rd) { mudancas.push({ campo: `Mês ${mes}`, de: 'existia', para: 'removido' }); continue; }
    for (const m of compararObjeto(ra, rd, FLUXO, FLUXO_IGNORAR, '', ignorados)) {
      mudancas.push({ ...m, campo: `Mês ${mes} · ${m.campo}` });
    }
  }
  return mudancas;
}

export function diffSimulacao(antes: unknown, depois: unknown): GrupoMudancas[] {
  const a = obj(obj(antes).dados_completos);
  const d = obj(obj(depois).dados_completos);
  const outros: Mudanca[] = [];
  const grupos: GrupoMudancas[] = [];
  const add = (titulo: string, mudancas: Mudanca[], recolhido = false) => {
    if (mudancas.length) grupos.push({ titulo, mudancas, ...(recolhido ? { recolhido } : {}) });
  };

  grupos.push(...compararClientes(a.clients, d.clients, outros));
  add('Imóvel', compararObjeto(a.property, d.property, IMOVEL, IMOVEL_IGNORAR, 'property.', outros));
  add('Intermediário', compararObjeto(a.intermediary, d.intermediary, INTERMEDIARIO, INTERMEDIARIO_IGNORAR, 'intermediary.', outros));
  add('Carta de aprovação', compararObjeto(a.approval_letter, d.approval_letter, CARTA, [], 'approval_letter.', outros));
  add('Condições', compararObjeto(a.simulation_params, d.simulation_params, CONDICOES, [], 'simulation_params.', outros));

  const raiz = Object.fromEntries(Object.entries(a).filter(([k]) => !RAIZ_TRATADA.includes(k)));
  const raizDepois = Object.fromEntries(Object.entries(d).filter(([k]) => !RAIZ_TRATADA.includes(k)));
  add('Valores calculados', [
    ...compararObjeto(a.summary, d.summary, RESUMO, RESUMO_IGNORAR, 'summary.', outros),
    ...compararObjeto(raiz, raizDepois, RAIZ, [], '', outros),
  ]);

  const fluxo = compararFluxo(a.flow, d.flow);
  if (fluxo.length) {
    const meses = new Set(fluxo.map((m) => m.campo.split(' · ')[0])).size;
    grupos.push({ titulo: `Fluxo de pagamento: ${meses} ${meses === 1 ? 'mês alterado' : 'meses alterados'}`, mudancas: fluxo, recolhido: true });
  }

  add('Outros campos', outros);
  return grupos;
}
