/**
 * Cliente da reserva no CV CRM. Sem dependência de Deno nem do app: recebe as credenciais e
 * o `fetch` por parâmetro, então roda igual no servidor local (Vite), nas funções do
 * Supabase e nos testes.
 *
 * Fluxo (a criação NUNCA duplica: toda nova tentativa procura antes de criar):
 *   1. POST /api/v1/comercial/reservas            (headers email + token), com as séries em
 *      `condicoes` e o segundo proponente em `associado`, como pede a documentação do CV
 *   2. GET  /api/v1/comercial/reservas            (a resposta do passo 1 não traz o ID)
 *   3. POST /api/v3/comercial/reservas/{id}/condicoes   (Bearer): só para reserva que já
 *      existia sem as séries (fluxo antigo); a criada agora já leva todas no passo 1
 */

export interface CvCredenciais {
  /** Subdomínio ("empresa"), host ("empresa.cvcrm.com.br") ou URL completa. */
  dominio: string;
  email: string;
  token: string;
  /** Bearer da API v3. */
  tokenV3: string;
}

export type Fetcher = (url: string, init?: any) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}>;

export class CvErro extends Error {
  constructor(
    public etapa: string,
    public status: number,
    public resposta: string,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export function urlBase(dominio: string): string {
  const d = dominio.trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(d)) return d;
  return d.includes('.') ? `https://${d}` : `https://${d}.cvcrm.com.br`;
}

/** Mensagem em português para uma resposta de erro do CV. */
export function traduzirErroCv(status: number, resposta: string): string {
  let detalhe = '';
  try {
    const j = JSON.parse(resposta);
    detalhe = String(j?.mensagem ?? j?.message ?? j?.erro ?? j?.error ?? '').trim();
    if (!detalhe && j?.errors) detalhe = JSON.stringify(j.errors).slice(0, 300);
  } catch {
    detalhe = resposta.trim().slice(0, 300);
  }
  const base =
    status === 401 ? 'O CV não aceitou as credenciais (e-mail/token).'
    : status === 403 ? 'O CV recusou a permissão para esta operação.'
    : status === 404 ? 'O CV não encontrou o registro pedido.'
    : status === 422 ? 'O CV recusou os dados enviados.'
    : status >= 500 ? 'O CV falhou ao processar o pedido.'
    : `O CV respondeu com erro ${status}.`;
  return detalhe ? `${base} ${detalhe}` : base;
}

// ---------------------------------------------------------------------------------------
// Corpos

export interface CorpoReservaCv {
  idreserva_int: string;
  idpessoa_cv: number | string;
  idempreendimento_cv: number | string;
  idunidade_cv: number | string;
  idcorretor_cv: number | string;
  idtipovenda: number;
  idtabela: number;
}

const comoNumero = (v: number | string) => (typeof v === 'number' || !/^\d+$/.test(v) ? v : Number(v));

/** Uma série dentro de `condicoes` no POST v1 (formato da documentação do CV). */
export interface CondicaoV1 {
  idserie_cv: number;
  quantidade_parcelas: number;
  valor_parcela: number;
  /** DD/MM/YYYY. */
  primeiro_vencimento: string;
  idindexador?: number;
  retirar_comissao: 'S' | 'N';
}

/** Segundo proponente da reserva. O CV aceita um só associado (objeto, não lista). */
export interface AssociadoV1 {
  idpessoa_cv: number;
  idtipo_associacao: number;
  participacao_contrato: 'S' | 'N';
  /** Percentual de participação no contrato. Vai no JSON sempre com casas decimais. */
  percentual_participacao: number;
}

/**
 * Tipos de associação do CV (Cadastros > Tipos de Associações). O pré-cadastro traz só o nome,
 * mas a criação da reserva pede o id.
 */
export const TIPOS_ASSOCIACAO_CV: Record<string, number> = {
  conjuge: 1,
  socio: 2,
  fiador: 3,
  parente: 4,
  'segundo proponente': 5,
  dependente: 6,
};

export function idTipoAssociacaoCv(nome: unknown): number | null {
  const chave = String(nome ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  return TIPOS_ASSOCIACAO_CV[chave] ?? null;
}

/** "2026-12-08" -> "08/12/2026" (formato pedido pelo POST v1). Já em DD/MM/YYYY fica como está. */
export function dataBr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Séries da simulação no formato de `condicoes` do POST v1. */
export function montarCondicoesV1(
  series: SerieEnvio[],
  idseriePorTipo: Record<string, number | null | undefined>,
  vencimentoPadrao: string,
): CondicaoV1[] {
  return series.map((s) => ({
    idserie_cv: idseriePorTipo[s.tipo] as number,
    quantidade_parcelas: s.quantidade,
    valor_parcela: s.valor,
    primeiro_vencimento: dataBr(s.dataInicial ?? vencimentoPadrao),
    ...(s.idindexador != null && s.idindexador > 0 ? { idindexador: s.idindexador } : {}),
    retirar_comissao: 'N' as const,
  }));
}

/**
 * Corpo do POST /api/v1/comercial/reservas. As condições (séries) são obrigatórias e vão
 * aqui mesmo: sem elas o CV responde 422 "erro inesperado".
 */
export function montarCorpoV1(c: CorpoReservaCv, condicoes: CondicaoV1[] = [], associado: AssociadoV1 | null = null) {
  return {
    idpessoa_cv: comoNumero(c.idpessoa_cv),
    idempreendimento_cv: comoNumero(c.idempreendimento_cv),
    idunidade_cv: comoNumero(c.idunidade_cv),
    idcorretor_cv: comoNumero(c.idcorretor_cv),
    idreserva_int: c.idreserva_int,
    idtipovenda: c.idtipovenda,
    idtabela: c.idtabela,
    condicoes,
    ...(associado ? { associado } : {}),
    espacos_complementares: [],
  };
}

/** Campos que o CV valida como decimal: um inteiro (50) é recusado, só 50.00 passa. */
const CAMPOS_DECIMAIS = ['percentual_participacao', 'valor_parcela'];

/** JSON do corpo v1 com os campos decimais sempre escritos com duas casas. */
export function corpoV1Json(corpo: unknown): string {
  return JSON.stringify(corpo).replace(
    new RegExp(`"(${CAMPOS_DECIMAIS.join('|')})":(-?\\d+(?:\\.\\d+)?)`, 'g'),
    (_, campo: string, numero: string) => `"${campo}":${Number(numero).toFixed(2)}`,
  );
}

export interface SerieEnvio {
  tipo: string;
  valor: number;
  quantidade: number;
  dataInicial: string | null;
  gerencial: boolean;
  /** Indexador do CV (idindexadorSienge). */
  idindexador?: number | null;
}

/** Padrão da Domma: o ato é sempre Pix; parcelas (e o resto) são boleto. Configurável em Parâmetros. */
export const formaPagamentoDaSerie = (tipo: string): string => (tipo === 'Ato' ? 'pix' : 'boleto');

export interface OpcoesSerie {
  /** Forma de pagamento por tipo de série; o que faltar usa o padrão. */
  formaPorTipo?: Record<string, string | undefined>;
  /** "NC" = não calcular juros (padrão). */
  jurosCondicao?: string;
}

/**
 * Corpo do POST .../condicoes. Campos fixos seguem o exemplo da documentação do CV.
 * Juros: por padrão "NC" (não calcular), sem juros nem correção, inclusive na comissão.
 */
export function montarCorpoSerie(s: SerieEnvio, idserie: number, vencimentoPadrao: string, opc: OpcoesSerie = {}) {
  return {
    idserie,
    formaTipoCalculoParcela: 'PD',
    quantidade: s.quantidade,
    valor: s.valor,
    vencimento: s.dataInicial ?? vencimentoPadrao,
    jurosCondicao: opc.jurosCondicao || 'NC',
    formaPagamento: opc.formaPorTipo?.[s.tipo] || formaPagamentoDaSerie(s.tipo),
    indAntes: false,
    idindexadorSienge: s.idindexador ?? null,
    idportadorSienge: null,
    tipo: 'F',
    jurosContrato: 0,
    prestacaoSaf: 0,
    possuiJuros: false,
    possuiCorrecao: false,
    vplPossuiCorrecao: false,
    vplPossuiJurosTabelaFixa: false,
    dataBaseJurosFuturo: null,
    jurosFuturo: 0,
    contabilizarComissao: false,
    retirarComissao: false,
    retirarComissaoTipo: 'P',
    retirarComissaoValor: 0,
  };
}

// ---------------------------------------------------------------------------------------
// Chamadas

const headersV1 = (c: CvCredenciais) => ({ email: c.email, token: c.token, 'Content-Type': 'application/json', accept: 'application/json' });
const headersV3 = (c: CvCredenciais) => ({ Authorization: `Bearer ${c.tokenV3}`, 'Content-Type': 'application/json', accept: 'application/json' });

async function chamar(f: Fetcher, etapa: string, url: string, init: any) {
  const r = await f(url, init);
  const texto = await r.text();
  if (!r.ok) throw new CvErro(etapa, r.status, texto, traduzirErroCv(r.status, texto));
  return { status: r.status, texto };
}

const lerJson = (texto: string): any => {
  try {
    return texto ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
};

/** ID da reserva que o próprio POST devolve (ex.: { codigo: 200, id: "1284" }). */
export function idDaCriacao(resposta: any): string | undefined {
  const v = resposta?.id ?? resposta?.idreserva ?? resposta?.idReserva;
  return v != null && v !== '' ? String(v) : undefined;
}

export async function criarReserva(c: CvCredenciais, corpo: ReturnType<typeof montarCorpoV1>, f: Fetcher) {
  const { texto } = await chamar(f, 'criar-reserva', `${urlBase(c.dominio)}/api/v1/comercial/reservas`, {
    method: 'POST', headers: headersV1(c), body: corpoV1Json(corpo),
  });
  return lerJson(texto);
}

const listaDe = (j: any): any[] =>
  Array.isArray(j) ? j : Array.isArray(j?.reservas) ? j.reservas : Array.isArray(j?.dados) ? j.dados : [];

export interface ReservaEncontrada {
  idReserva: string;
  bruto: any;
}

/**
 * Procura a reserva pelo identificador próprio. Os nomes dos filtros do CV não estão
 * confirmados, então cada candidato só vale se o item devolvido traz o MESMO
 * `idreserva_int` (nunca confiamos no filtro para escolher a reserva).
 */
export async function buscarReserva(c: CvCredenciais, idreservaInt: string, f: Fetcher): Promise<ReservaEncontrada | null> {
  const q = encodeURIComponent(idreservaInt);
  for (const param of ['idreserva_int', 'idreservaInt']) {
    const { texto } = await chamar(f, 'buscar-reserva', `${urlBase(c.dominio)}/api/v1/comercial/reservas?${param}=${q}`, {
      method: 'GET', headers: headersV1(c),
    });
    const item = listaDe(lerJson(texto)).find((r) => String(r?.idreserva_int ?? r?.idreservaInt ?? '') === idreservaInt);
    if (item) {
      const id = item.idreserva ?? item.id ?? item.idReserva;
      if (id != null && id !== '') return { idReserva: String(id), bruto: item };
    }
  }
  return null;
}

export async function criarSerie(c: CvCredenciais, idReserva: string, corpo: ReturnType<typeof montarCorpoSerie>, f: Fetcher) {
  const { texto } = await chamar(f, 'criar-serie', `${urlBase(c.dominio)}/api/v3/comercial/reservas/${encodeURIComponent(idReserva)}/condicoes`, {
    method: 'POST', headers: headersV3(c), body: JSON.stringify(corpo),
  });
  return lerJson(texto);
}

// ---------------------------------------------------------------------------------------
// Catálogo de séries e séries já lançadas

export interface SerieDoCatalogo {
  idserie: number;
  nome: string;
  sigla: string;
  tipo_serie: string;
}

/** GET /api/v1/comercial/seriestabeladepreco (todas as páginas, 500 por vez). */
export async function listarCatalogoSeries(c: CvCredenciais, f: Fetcher): Promise<SerieDoCatalogo[]> {
  const todas: SerieDoCatalogo[] = [];
  for (let pagina = 1; pagina <= 20; pagina++) {
    const { texto } = await chamar(f, 'catalogo-series', `${urlBase(c.dominio)}/api/v1/comercial/seriestabeladepreco?pagina=${pagina}&registros_por_pagina=500`, {
      method: 'GET', headers: headersV1(c),
    });
    const j = lerJson(texto);
    for (const d of j?.dados ?? []) {
      todas.push({ idserie: Number(d.idserie), nome: String(d.nome ?? ''), sigla: String(d.sigla ?? ''), tipo_serie: String(d.tipo_serie ?? '') });
    }
    if (pagina >= (Number(j?.total_de_paginas) || 1)) break;
  }
  return todas;
}

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Sugere o idserie de cada tipo do simulador pelo NOME EXATO no catálogo do CV (sem acento
 * nem caixa). Só sugere quando há exatamente uma série com aquele nome; do contrário deixa
 * em branco para a pessoa escolher, em vez de adivinhar.
 */
export function sugerirIdseries(catalogo: SerieDoCatalogo[], tipos: string[]): Record<string, number | null> {
  const sugestao: Record<string, number | null> = {};
  for (const tipo of tipos) {
    const iguais = catalogo.filter((s) => normalizar(s.nome) === normalizar(tipo));
    sugestao[tipo] = iguais.length === 1 ? iguais[0].idserie : null;
  }
  return sugestao;
}

export interface TabelaDePreco {
  idtabela: number;
  nome: string;
  aprovado: boolean;
  ativoPainel: boolean;
  dataVigenciaDe: string | null;
  dataVigenciaAte: string | null;
  esconderTabelaCorretor: boolean;
  esconderTabelaImobiliaria: boolean;
  maximoParcelas: number | null;
}

const bool = (v: unknown) => v === true || v === 1 || v === '1' || v === 'S' || v === 'true';

/** GET /api/v3/cadastros/empreendimentos/{id}/tabelas-preco (todas as páginas). */
export async function listarTabelasDePreco(c: CvCredenciais, idEmpreendimentoCv: string, f: Fetcher): Promise<TabelaDePreco[]> {
  const todas: TabelaDePreco[] = [];
  for (let pagina = 1; pagina <= 20; pagina++) {
    const { texto } = await chamar(f, 'tabelas-preco', `${urlBase(c.dominio)}/api/v3/cadastros/empreendimentos/${encodeURIComponent(idEmpreendimentoCv)}/tabelas-preco?pagina=${pagina}&registros_por_pagina=500`, {
      method: 'GET', headers: headersV3(c),
    });
    const j = lerJson(texto);
    for (const d of j?.data ?? []) {
      todas.push({
        idtabela: Number(d.idtabela), nome: String(d.nome ?? ''), aprovado: bool(d.aprovado), ativoPainel: bool(d.ativoPainel),
        dataVigenciaDe: d.dataVigenciaDe ?? null, dataVigenciaAte: d.dataVigenciaAte ?? null,
        esconderTabelaCorretor: bool(d.esconderTabelaCorretor), esconderTabelaImobiliaria: bool(d.esconderTabelaImobiliaria),
        maximoParcelas: d.maximoParcelas == null ? null : Number(d.maximoParcelas),
      });
    }
    const totalPaginas = Number(j?.pagination?.total_de_paginas ?? j?.pagination?.totalPages ?? j?.pagination?.total_pages) || 1;
    if (pagina >= totalPaginas || !(j?.data ?? []).length) break;
  }
  return todas;
}

/**
 * Tabelas que a criação da reserva aceita: aprovada, ativa no painel, vigente hoje e
 * visível para o canal do corretor (as duas flags de "esconder"). O vínculo com unidades
 * e imobiliárias não aparece nesses campos: só o CV barra, na criação.
 */
export function tabelasUsaveis(tabelas: TabelaDePreco[], hoje: string): TabelaDePreco[] {
  return tabelas.filter((t) =>
    t.aprovado && t.ativoPainel && !t.esconderTabelaCorretor && !t.esconderTabelaImobiliaria &&
    (!t.dataVigenciaDe || t.dataVigenciaDe.slice(0, 10) <= hoje) &&
    (!t.dataVigenciaAte || t.dataVigenciaAte.slice(0, 10) >= hoje));
}

export interface CondicaoLancada {
  idreservascondicoes: number;
  idserie: number;
  quantidade: number;
  valor: number;
}

/** GET /api/v3/comercial/reservas/{id}/condicoes. Devolve null se o CV não deixar listar. */
export async function listarCondicoes(c: CvCredenciais, idReserva: string, f: Fetcher): Promise<CondicaoLancada[] | null> {
  try {
    const { texto } = await chamar(f, 'listar-condicoes', `${urlBase(c.dominio)}/api/v3/comercial/reservas/${encodeURIComponent(idReserva)}/condicoes?registros_por_pagina=500`, {
      method: 'GET', headers: headersV3(c),
    });
    const dados = lerJson(texto)?.data;
    if (!Array.isArray(dados)) return [];
    return dados.map((d: any) => ({ idreservascondicoes: Number(d.idreservascondicoes), idserie: Number(d.idserie), quantidade: Number(d.quantidade), valor: Number(d.valor) }));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------
// Orquestração

export type StatusReserva = 'concluida' | 'id_pendente' | 'series_pendentes' | 'erro';

export interface EstadoReserva {
  status: StatusReserva | 'nao_iniciada';
  idreservaInt: string;
  idReserva?: string;
  /** A reserva já foi criada no CV (mesmo que o ID ainda não tenha sido achado). */
  criada: boolean;
  /** Posições (na lista de séries) já criadas no CV. */
  seriesCriadas: number[];
  erro?: string;
  enviado?: { reserva?: unknown; series: unknown[] };
  respostas?: { reserva?: unknown; series: unknown[] };
  tentativas: number;
  atualizadoEm: string;
}

export const estadoInicial = (idreservaInt: string): EstadoReserva => ({
  status: 'nao_iniciada', idreservaInt, criada: false, seriesCriadas: [], tentativas: 0, atualizadoEm: new Date().toISOString(),
});

export interface PedidoCriacao {
  cred: CvCredenciais;
  corpo: CorpoReservaCv;
  series: SerieEnvio[];
  /** idserie do CV para cada tipo de série (configuração). */
  idseriePorTipo: Record<string, number | null | undefined>;
  vencimentoPadrao: string;
  /** Segundo proponente, quando houver. */
  associado?: AssociadoV1 | null;
  opcoesSerie?: OpcoesSerie;
  /** Estado de uma tentativa anterior, para continuar sem duplicar. */
  estado?: EstadoReserva;
  f: Fetcher;
  esperar?: (ms: number) => Promise<void>;
  /** Chamado a cada passo concluído, para gravar o andamento. */
  aoProgredir?: (e: EstadoReserva) => void;
}

const dorme = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Cria (ou continua) a reserva completa. Nunca lança: o resultado diz onde parou. */
export async function criarReservaCompleta(p: PedidoCriacao): Promise<EstadoReserva> {
  const esperar = p.esperar ?? dorme;
  const e: EstadoReserva = {
    ...(p.estado ?? estadoInicial(p.corpo.idreserva_int)),
    tentativas: (p.estado?.tentativas ?? 0) + 1,
    erro: undefined,
  };
  e.enviado = e.enviado ?? { series: [] };
  e.respostas = e.respostas ?? { series: [] };
  const salvar = () => {
    e.atualizadoEm = new Date().toISOString();
    p.aoProgredir?.({ ...e });
  };

  try {
    // Séries sem idserie configurado: avisar ANTES de criar qualquer coisa.
    const semId = [...new Set(p.series.filter((s) => p.idseriePorTipo[s.tipo] == null).map((s) => s.tipo))];
    if (semId.length) {
      throw new CvErro('configuracao', 0, '', `Falta o idserie do CV para: ${semId.join(', ')}.`);
    }

    // 1) Procurar antes de criar.
    if (!e.idReserva) {
      const jaExiste = await buscarReserva(p.cred, p.corpo.idreserva_int, p.f);
      if (jaExiste) {
        e.idReserva = jaExiste.idReserva;
        e.criada = true;
      }
    }
    // 2) Criar só se realmente não existe e ainda não foi criada nesta história.
    //    As séries vão no próprio corpo (condicoes é obrigatório no POST v1).
    let criadaAgora = false;
    if (!e.idReserva && !e.criada) {
      const corpo = montarCorpoV1(p.corpo, montarCondicoesV1(p.series, p.idseriePorTipo, p.vencimentoPadrao), p.associado ?? null);
      e.enviado!.reserva = corpo;
      e.respostas!.reserva = await criarReserva(p.cred, corpo, p.f);
      e.criada = true;
      e.idReserva = idDaCriacao(e.respostas!.reserva) ?? e.idReserva;
      e.seriesCriadas = p.series.map((_, i) => i);
      criadaAgora = true;
      salvar();
    }
    // 3) A resposta não traz o ID: consultar (com algumas tentativas, o CV pode demorar).
    for (let i = 0; !e.idReserva && i < 4; i++) {
      if (i > 0) await esperar(1500);
      const achada = await buscarReserva(p.cred, p.corpo.idreserva_int, p.f);
      if (achada) e.idReserva = achada.idReserva;
    }
    if (!e.idReserva) {
      // Com as séries no corpo da criação, não falta mais nada: o ID é só informativo.
      if (e.seriesCriadas.length === p.series.length) {
        e.status = 'concluida';
        salvar();
        return e;
      }
      e.status = 'id_pendente';
      e.erro = 'A reserva foi criada no CV, mas não consegui descobrir o ID dela. Nada mais foi enviado.';
      salvar();
      return e;
    }
    salvar();
    if (criadaAgora) {
      e.status = 'concluida';
      salvar();
      return e;
    }

    // 4a) O que o CV já tem lançado vale mais que o nosso registro: uma série cuja chamada
    // deu certo mas não foi anotada (queda no meio) é reconhecida aqui e não é reenviada.
    const lancadas = await listarCondicoes(p.cred, e.idReserva, p.f);
    if (lancadas) {
      const usadas = new Set<number>();
      p.series.forEach((s, i) => {
        if (e.seriesCriadas.includes(i)) return;
        const id = p.idseriePorTipo[s.tipo];
        const j = lancadas.findIndex((l, k) => !usadas.has(k) && l.idserie === id && l.quantidade === s.quantidade && Math.abs(l.valor - s.valor) < 0.005);
        if (j >= 0) { usadas.add(j); e.seriesCriadas.push(i); }
      });
      salvar();
    }

    // 4b) Séries, na ordem, pulando as que já foram.
    for (let i = 0; i < p.series.length; i++) {
      if (e.seriesCriadas.includes(i)) continue;
      const s = p.series[i];
      const corpo = montarCorpoSerie(s, p.idseriePorTipo[s.tipo] as number, p.vencimentoPadrao, p.opcoesSerie);
      e.enviado!.series[i] = corpo;
      e.respostas!.series[i] = await criarSerie(p.cred, e.idReserva, corpo, p.f);
      e.seriesCriadas.push(i);
      salvar();
    }
    e.status = 'concluida';
    salvar();
    return e;
  } catch (err: any) {
    e.erro = err instanceof CvErro ? `${err.message}${err.etapa === 'criar-serie' ? ` (série ${e.seriesCriadas.length + 1} de ${p.series.length})` : ''}` : String(err?.message ?? err);
    e.status = e.idReserva ? 'series_pendentes' : e.criada ? 'id_pendente' : 'erro';
    if (err instanceof CvErro && err.resposta) {
      (e.respostas as any).ultimoErro = { etapa: err.etapa, status: err.status, resposta: err.resposta.slice(0, 2000) };
    }
    salvar();
    return e;
  }
}
