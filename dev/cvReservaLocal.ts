/**
 * Executor local da reserva no CV (só no `vite serve`). Reúne o que o navegador não pode
 * fazer: ler as credenciais de `supabase/functions/.env`, consultar o CV e, com TODAS as
 * travas abertas, criar a reserva. Nada daqui vai para a produção.
 *
 * Travas da criação real (todas precisam estar abertas):
 *   1. `CVCRM_PERMITIR_CRIACAO=sim` no .env (só quem edita o arquivo liga);
 *   2. a reserva passa na conferência do montador (sem nenhum bloqueio);
 *   3. o pedido traz `confirmar: true` (confirmação na tela).
 * A unidade é consultada no CV a cada pedido: vendida, bloqueada ou reservada barra a criação.
 * O modo "simular" nunca cria nada: só consulta (GET) o pré-cadastro e o mapa.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AjusteSerie, ParteSerie } from '../src/lib/reservaCv';
import {
  criarReservaCompleta,
  estadoInicial,
  idTipoAssociacaoCv,
  listarCatalogoSeries,
  listarTabelasDePreco,
  sugerirIdseries,
  tabelasUsaveis,
  urlBase,
  type AssociadoV1,
  type CvCredenciais,
  type EstadoReserva,
  type SerieEnvio,
} from '../supabase/functions/_shared/cvreserva';

const PASTA = join(process.cwd(), '.cv-local');
const ARQ_RESERVAS = join(PASTA, 'reservas.json');
const ARQ_CONFIG = join(PASTA, 'config.json');
const ARQ_ENV = join(process.cwd(), 'supabase', 'functions', '.env');

const lerJson = <T>(arq: string, padrao: T): T => {
  try {
    return existsSync(arq) ? (JSON.parse(readFileSync(arq, 'utf-8')) as T) : padrao;
  } catch {
    return padrao;
  }
};
const gravarJson = (arq: string, dados: unknown) => {
  mkdirSync(PASTA, { recursive: true });
  writeFileSync(arq, JSON.stringify(dados, null, 2), 'utf-8');
};

// idserie: nunca digitado. Vem do catálogo de séries do CV, pelo nome igual ao tipo.
type Catalogo = Awaited<ReturnType<typeof listarCatalogoSeries>>;
let cacheCatalogo: { em: number; itens: Catalogo } | null = null;
const MINUTOS_CACHE_CATALOGO = 10;
async function catalogoDeSeries(cred: CvCredenciais): Promise<Catalogo> {
  if (cacheCatalogo && Date.now() - cacheCatalogo.em < MINUTOS_CACHE_CATALOGO * 60_000) return cacheCatalogo.itens;
  const itens = await listarCatalogoSeries(cred, (url, init) => fetch(url, init));
  cacheCatalogo = { em: Date.now(), itens };
  return itens;
}

// --- Parâmetros da integração (aba Parâmetros do painel) -------------------------------------
export interface Parametros {
  /** Forma de pagamento por tipo de série ("pix", "boleto"...). Vazio = padrão da Domma. */
  formaPorTipo: Record<string, string>;
  /** "NC" = não calcular juros. */
  jurosCondicao: string;
  /** id do empreendimento do simulador -> id do empreendimento no CV (para buscar tabelas de preço). */
  empreendimentoCv: Record<string, string>;
}
const ARQ_PARAMETROS = join(PASTA, 'parametros.json');
const PARAMETROS_PADRAO: Parametros = { formaPorTipo: {}, jurosCondicao: 'NC', empreendimentoCv: {} };

const textoSimples = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const mapaDeTextos = (v: unknown): Record<string, string> => {
  const saida: Record<string, string> = {};
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { const t = textoSimples(x); if (t) saida[k] = t; }
  return saida;
};

export const normalizarParametros = (bruto: unknown): Parametros => {
  const b = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>;
  return {
    formaPorTipo: mapaDeTextos(b.formaPorTipo),
    jurosCondicao: textoSimples(b.jurosCondicao).toUpperCase() || 'NC',
    empreendimentoCv: mapaDeTextos(b.empreendimentoCv),
  };
};
export const lerParametros = (): Parametros => normalizarParametros(lerJson(ARQ_PARAMETROS, PARAMETROS_PADRAO));
export const gravarParametros = (bruto: unknown): Parametros => {
  const p = normalizarParametros(bruto);
  gravarJson(ARQ_PARAMETROS, p);
  return p;
};

/** Estado da integração para a tela (nunca devolve os valores das credenciais). */
export function estadoDaIntegracao() {
  const env = lerEnv();
  const { cred, faltam } = credenciais(env);
  return { credenciaisOk: !!cred, faltam, criacaoLiberada: /^(sim|true|1)$/i.test(env.CVCRM_PERMITIR_CRIACAO ?? '') };
}

/** Tabelas de preço do empreendimento no CV que a criação da reserva aceita (só leitura). */
export async function tabelasDoEmpreendimento(idEmpreendimentoCv: string) {
  const { cred, faltam } = credenciais(lerEnv());
  if (!cred) throw new Error(`Faltam credenciais do CV em supabase/functions/.env: ${faltam.join(', ')}.`);
  const todas = await listarTabelasDePreco(cred, idEmpreendimentoCv, (url, init) => fetch(url, init));
  const usaveis = tabelasUsaveis(todas, new Date().toISOString().slice(0, 10));
  return { total: todas.length, usaveis };
}

export const lerReservas =() => lerJson<Record<string, EstadoReserva>>(ARQ_RESERVAS, {});
const gravarReserva = (simulacaoId: string, estado: EstadoReserva) =>
  gravarJson(ARQ_RESERVAS, { ...lerReservas(), [simulacaoId]: estado });

// --- Ajustes do back-office por série (vencimento e indexador), por simulação --------------
const ARQ_AJUSTES = join(PASTA, 'ajustes.json');
export const lerAjustes = () => lerJson<Record<string, Record<string, AjusteSerie>>>(ARQ_AJUSTES, {});
/** Grava os ajustes; vazio volta às datas e aos indexadores calculados. */
export function gravarAjustes(simulacaoId: string, bruto: unknown): Record<string, AjusteSerie> | null {
  const entrada = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, any>;
  const limpos: Record<string, AjusteSerie> = {};
  for (const [chave, v] of Object.entries(entrada)) {
    const aj: AjusteSerie = {};
    if (typeof v?.dataInicial === 'string' && v.dataInicial.trim()) aj.dataInicial = v.dataInicial.trim();
    if (v?.idindexador !== undefined && v?.idindexador !== null && v?.idindexador !== '') {
      const n = Number(v.idindexador);
      aj.idindexador = Number.isFinite(n) ? n : null;
    }
    if (Array.isArray(v?.partes) && v.partes.length > 0) {
      aj.partes = v.partes.map((p: any) => {
        const parte: ParteSerie = { quantidade: Number(p?.quantidade) };
        if (typeof p?.dataInicial === 'string' && p.dataInicial.trim()) parte.dataInicial = p.dataInicial.trim();
        if (p?.idindexador !== undefined && p?.idindexador !== null && p?.idindexador !== '') {
          const n = Number(p.idindexador);
          parte.idindexador = Number.isFinite(n) ? n : null;
        }
        return parte;
      });
    }
    if (aj.dataInicial !== undefined || aj.idindexador !== undefined || aj.partes !== undefined) limpos[chave] = aj;
  }
  const todos = lerAjustes();
  if (Object.keys(limpos).length === 0) {
    delete todos[simulacaoId];
    gravarJson(ARQ_AJUSTES, todos);
    return null;
  }
  gravarJson(ARQ_AJUSTES, { ...todos, [simulacaoId]: limpos });
  return limpos;
}

// --- Cliente confirmado no CV (o corretor confere o id da pessoa e clica em "Confirmar cliente") ---
const ARQ_PESSOAS = join(PASTA, 'pessoas.json');
export const lerPessoas = () => lerJson<Record<string, string>>(ARQ_PESSOAS, {});
export const gravarPessoaConfirmada = (simulacaoId: string, idpessoa: unknown) => {
  const id = String(idpessoa ?? '').trim();
  if (!/^\d+$/.test(id)) throw new Error('Id da pessoa inválido.');
  gravarJson(ARQ_PESSOAS, { ...lerPessoas(), [simulacaoId]: id });
  return id;
};

/** Lê só as chaves do CV do .env, sem nunca devolver nem registrar os valores. */
function lerEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  if (!existsSync(ARQ_ENV)) return env;
  for (const linha of readFileSync(ARQ_ENV, 'utf-8').split(/\r?\n/)) {
    const m = /^(CVCRM_\w+)=(.*)$/.exec(linha.trim());
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return env;
}

function credenciais(env: Record<string, string>): { cred?: CvCredenciais; faltam: string[] } {
  const faltam = ['CVCRM_DOMAIN', 'CVCRM_EMAIL', 'CVCRM_TOKEN', 'CVCRM_TOKEN_V3'].filter((k) => !env[k]);
  if (faltam.length) return { faltam };
  return { faltam, cred: { dominio: env.CVCRM_DOMAIN, email: env.CVCRM_EMAIL, token: env.CVCRM_TOKEN, tokenV3: env.CVCRM_TOKEN_V3 } };
}

const CHAVES_PESSOA = ['idpessoa_cv', 'idpessoa', 'idcliente', 'id_pessoa'] as const;

/** O identificador da pessoa no CV, dentro do pré-cadastro (o nome do campo ainda não foi confirmado). */
export function idpessoaDoPrecadastro(pre: any): { id: string | null; campo: string | null } {
  const fontes: [string, any][] = [['', pre], ['cliente.', pre?.cliente]];
  for (const [prefixo, obj] of fontes) {
    for (const k of CHAVES_PESSOA) {
      const v = obj?.[k];
      if (v != null && v !== '' && v !== 0) return { id: String(v), campo: `${prefixo}${k}` };
    }
  }
  // O pré-cadastro do CV identifica o cliente só por `cliente.id`, que é a pessoa do cadastro.
  const idCliente = pre?.cliente?.id;
  if (idCliente != null && idCliente !== '' && idCliente !== 0) return { id: String(idCliente), campo: 'cliente.id' };
  return { id: null, campo: null };
}

const semAcento = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const compacto = (s: unknown) => semAcento(s).replace(/[^a-z0-9]/g, '');
/** "Bloco 1" e "BLOCO 01" são o mesmo bloco: compara letras e números sem zeros à esquerda. */
const blocoNormalizado = (s: unknown) => semAcento(s).replace(/[^a-z0-9]/g, ' ').trim().split(/\s+/).map((p) => p.replace(/^0+(?=\d)/, '')).join('');

/** Acha a unidade no mapa do CV pelo número (e pelo bloco, quando o número se repete). */
export function acharUnidadeNoMapa(itens: any[], bloco: unknown, unidade: unknown): any | null {
  const alvo = compacto(unidade);
  if (!alvo) return null;
  const iguais = itens.filter((u) => compacto(u.unidade) === alvo);
  if (iguais.length <= 1) return iguais[0] ?? null;
  const doBloco = iguais.filter((u) => blocoNormalizado(u.bloco) === blocoNormalizado(bloco));
  return doBloco.length === 1 ? doBloco[0] : null;
}

async function get(cred: CvCredenciais, caminho: string): Promise<{ status: number; json: any }> {
  const r = await fetch(`${urlBase(cred.dominio)}${caminho}`, {
    headers: { email: cred.email, token: cred.token, accept: 'application/json' },
  });
  const texto = await r.text();
  let json: any = null;
  try { json = texto ? JSON.parse(texto) : null; } catch { /* não é JSON */ }
  return { status: r.status, json };
}

async function consultarPrecadastro(cred: CvCredenciais, id: string) {
  const { status, json } = await get(cred, `/api/v1/comercial/precadastro/${encodeURIComponent(id)}`);
  const pre = json?.precadastros?.[0] ?? null;
  return { status, pre };
}

/**
 * Procura a unidade no mapa do empreendimento no CV: pelo id, quando a simulação o guarda,
 * ou pelo número/bloco (simulações feitas antes de guardarmos o id da unidade).
 */
async function consultarUnidade(cred: CvCredenciais, idEmp: string, busca: { idUnidade?: string; bloco?: string; unidade?: string }) {
  const todas: any[] = [];
  for (let pagina = 1; pagina <= 60; pagina++) {
    const { status, json } = await get(cred, `/api/v1/comercial/mapadisponibilidade/${encodeURIComponent(idEmp)}?pagina=${pagina}`);
    if (status !== 200) return { erro: `O CV respondeu ${status} ao consultar o mapa.` };
    const dados: any[] = json?.dados ?? [];
    if (busca.idUnidade) {
      const porId = dados.find((u: any) => String(u.idunidade) === String(busca.idUnidade));
      if (porId) return { unidade: unidadeDoItem(porId, idEmp, 'id') };
    }
    todas.push(...dados);
    if (pagina >= (json?.paginacao?.total_de_paginas ?? 1)) break;
  }
  const porNome = busca.idUnidade ? null : acharUnidadeNoMapa(todas, busca.bloco, busca.unidade);
  return porNome ? { unidade: unidadeDoItem(porNome, idEmp, 'nome') } : { unidade: null };
}

function unidadeDoItem(achada: any, idEmp: string, comoAchou: 'id' | 'nome') {
  const situacao = String(achada.situacao ?? achada.status ?? '');
  return {
    idempreendimento: String(achada.idempreendimento ?? idEmp), idunidade: String(achada.idunidade),
    status: /dispon/i.test(situacao) ? 'disponivel' : situacao || 'desconhecido', situacao,
    nome: `${achada.bloco ?? ''} ${achada.unidade ?? ''}`.trim(), comoAchou,
  };
}

export interface PedidoReserva {
  simulacao: { id: string; status?: string | null; dados_completos: Record<string, any> | null };
  assinaturaCompleta: boolean;
  /** `cvcrm_corretor_id` do perfil do corretor da simulação. */
  corretorCv: string | null;
  confirmar?: boolean;
}

type SsrLoad = (url: string) => Promise<Record<string, any>>;

/** Monta e confere tudo (só leituras no CV). Serve à simulação e à criação. */
export async function prepararReserva(p: PedidoReserva, ssrLoad: SsrLoad) {
  const { montarReserva } = await ssrLoad('/src/lib/reservaCv.ts');
  const dados = p.simulacao.dados_completos ?? {};
  const imovel = dados.property ?? {};
  const avisos: string[] = [];
  const diagnostico: Record<string, unknown> = {};

  const env = lerEnv();
  const { cred, faltam } = credenciais(env);
  const configs = lerJson<Record<string, any>>(ARQ_CONFIG, {});
  const config = configs[imovel.empreendimento_id] ?? { idtabela: null, idtipovenda: null };

  let precadastro: { idpessoa_cv: string | null } | null = null;
  /** Segundo proponente como o pré-cadastro do CV o registra (pessoa e tipo de associação). */
  let associadoDoPre: { idpessoa: string | null; tipo: string | null } | null = null;
  let unidadeCv: any = null;
  const extras: string[] = [];

  let idEmpCv: string | undefined = imovel.cv_idempreendimento;
  if (!cred) {
    extras.push(`Faltam credenciais do CV em supabase/functions/.env: ${faltam.join(', ')}.`);
  } else {
    if (dados.precadastro_id) {
      const { status, pre } = await consultarPrecadastro(cred, String(dados.precadastro_id));
      if (!pre) extras.push(`Não consegui ler o pré-cadastro ${dados.precadastro_id} no CV (resposta ${status}).`);
      else {
        const confirmada = lerPessoas()[p.simulacao.id] ?? null;
        const { id: idPalpite, campo: campoPalpite } = idpessoaDoPrecadastro(pre);
        const id = confirmada ?? idPalpite;
        const campo = confirmada ? 'confirmado pelo corretor' : campoPalpite;
        precadastro = { idpessoa_cv: id };
        const a0 = Array.isArray(pre.associados) ? pre.associados[0] : null;
        if (a0) associadoDoPre = { idpessoa: a0.idpessoa != null ? String(a0.idpessoa) : null, tipo: a0.tipo_associacao != null ? String(a0.tipo_associacao) : null };
        diagnostico.associadosNoPrecadastro = Array.isArray(pre.associados) ? pre.associados.length : 0;
        diagnostico.campoDaPessoa = campo;
        diagnostico.idpessoaNoCv = idPalpite;
        diagnostico.situacaoDoPrecadastro = pre.situacao?.nome ?? null;
        if (!id) diagnostico.chavesDoPrecadastro = { raiz: Object.keys(pre), cliente: Object.keys(pre.cliente ?? {}) };
        if (campo === 'cliente.id') avisos.push(`A pessoa no CV foi tomada de cliente.id (${id}) do pré-cadastro. Confira no CV, na primeira reserva, se é o cliente certo.`);
        if (pre.situacao?.nome && /reserva/i.test(String(pre.situacao.nome))) avisos.push(`O pré-cadastro já consta no CV como "${pre.situacao.nome}". Confira se não há uma reserva anterior.`);
        // Sem o id guardado na simulação, o empreendimento no CV vem do próprio pré-cadastro.
        if (!idEmpCv && pre.empreendimento?.id) idEmpCv = String(pre.empreendimento.id);
      }
    }
    if (idEmpCv && (imovel.cv_idunidade || imovel.unit)) {
      const r = await consultarUnidade(cred, idEmpCv, { idUnidade: imovel.cv_idunidade, bloco: imovel.block, unidade: imovel.unit });
      if (r.erro) extras.push(r.erro);
      else {
        unidadeCv = r.unidade;
        if (r.unidade?.comoAchou === 'nome') avisos.push(`Unidade achada no mapa do CV pelo número (${r.unidade.nome}, id ${r.unidade.idunidade}), porque a simulação não guarda o id. Confira.`);
        if (!r.unidade) extras.push(`Não achei a unidade "${imovel.block ?? ''} ${imovel.unit ?? ''}" no mapa do empreendimento ${idEmpCv} do CV.`);
      }
    } else {
      extras.push('Não consegui identificar o empreendimento/unidade no CV: a simulação não guarda o id e o pré-cadastro não informa o empreendimento.');
    }
  }

  const resultado = montarReserva({
    simulacao: p.simulacao,
    config,
    precadastro,
    corretor: { idcorretor_cv: p.corretorCv },
    unidadeCv,
    assinaturaCompleta: p.assinaturaCompleta,
    ajustes: lerAjustes()[p.simulacao.id] ?? null,
  });
  diagnostico.ajustesDeSerie = !!lerAjustes()[p.simulacao.id];

  // Mapeamento do tipo de série para o idserie do CV.
  const tiposDaReserva: string[] = [...new Set<string>(resultado.series.map((s: any) => String(s.tipo)))];
  let idseriePorTipo: Record<string, number | null> = {};
  if (cred && tiposDaReserva.length) {
    try {
      idseriePorTipo = sugerirIdseries(await catalogoDeSeries(cred), tiposDaReserva);
    } catch {
      extras.push('Não consegui consultar o catálogo de séries no CV.');
    }
  }
  const bloqueios: string[] = [...extras, ...resultado.bloqueios];
  const semIdserie = tiposDaReserva.filter((t) => idseriePorTipo[t] == null);
  if (cred && semIdserie.length) {
    bloqueios.push(`Série(s) sem correspondência única no catálogo do CV: ${semIdserie.join(', ')}. O nome da série no CV tem que ser igual ao tipo, e não pode haver duas séries com o mesmo nome.`);
  }
  // Segundo proponente: vai como "associado" (um só, pelo formato do CV), com pessoa e tipo do pré-cadastro.
  let associado: AssociadoV1 | null = null;
  if (cred && dados.precadastro_id && resultado.corpo.associados.length) {
    const idtipo = idTipoAssociacaoCv(associadoDoPre?.tipo);
    if (resultado.corpo.associados.length > 1) {
      bloqueios.push('O CV aceita um só associado na reserva, e a simulação tem mais de um segundo proponente.');
    } else if (!associadoDoPre?.idpessoa) {
      bloqueios.push('A simulação tem segundo proponente, mas o pré-cadastro no CV não traz o associado. Inclua-o no pré-cadastro.');
    } else if (idtipo == null) {
      bloqueios.push(`O tipo de associação "${associadoDoPre.tipo ?? ''}" do pré-cadastro não tem id conhecido no CV.`);
    } else {
      associado = { idpessoa_cv: Number(associadoDoPre.idpessoa), idtipo_associacao: idtipo, participacao_contrato: 'S', percentual_participacao: 50 };
      avisos.push(`Segundo proponente vai como associado: pessoa ${associadoDoPre.idpessoa} no CV (${associadoDoPre.tipo}), com 50% de participação no contrato.`);
    }
  }
  if (resultado.series.some((s: any) => !s.dataInicial)) {
    avisos.push('Séries sem data própria (financiamento, FGTS, subsídio, desconto, bônus) usam a data do ato como vencimento.');
  }

  return {
    resultado: { ...resultado, ok: bloqueios.length === 0, bloqueios },
    avisos,
    diagnostico,
    credenciaisOk: !!cred,
    criacaoLiberada: /^(sim|true|1)$/i.test(env.CVCRM_PERMITIR_CRIACAO ?? ''),
    estado: lerReservas()[p.simulacao.id] ?? null,
    idseriePorTipo,
    associado,
    /** Endereço do CVCRM (sem credenciais), para montar o link da reserva na tela. */
    dominioCv: cred ? urlBase(cred.dominio) : null,
    cred,
  };
}

export async function simular(p: PedidoReserva, ssrLoad: SsrLoad) {
  const { cred: _segredo, ...visivel } = await prepararReserva(p, ssrLoad);
  return visivel;
}

export async function criar(p: PedidoReserva, ssrLoad: SsrLoad): Promise<{ status: number; corpo: unknown }> {
  const prep = await prepararReserva(p, ssrLoad);
  const { cred, ...visivel } = prep;
  const recusa = (mensagem: string, status = 409) => ({ status, corpo: { ...visivel, erro: mensagem } });

  if (!prep.criacaoLiberada) return recusa('A criação real está desligada: coloque CVCRM_PERMITIR_CRIACAO=sim em supabase/functions/.env (é lido a cada pedido, sem reiniciar).', 403);
  if (!cred) return recusa('Credenciais do CV incompletas.');
  if (!prep.resultado.ok) return recusa('Há pendências que impedem o envio.');
  const c = prep.resultado.corpo;
  if (!p.confirmar) return recusa('Confirmação ausente: confirme a criação na tela.', 400);

  const dados = p.simulacao.dados_completos ?? {};
  const series: SerieEnvio[] = prep.resultado.series.map((s: any) => ({ tipo: s.tipo, valor: s.valor, quantidade: s.quantidade, dataInicial: s.dataInicial, gerencial: s.gerencial, idindexador: s.idindexador ?? null }));
  const vencimentoPadrao: string = dados.simulation_params?.simulation_start_date ?? series.find((s) => s.dataInicial)?.dataInicial ?? new Date().toISOString().slice(0, 10);

  const estado = await criarReservaCompleta({
    cred,
    corpo: {
      idreserva_int: c.idreserva_int,
      idpessoa_cv: c.idpessoa_cv as string,
      idempreendimento_cv: c.idempreendimento as string,
      idunidade_cv: c.idunidade as string,
      idcorretor_cv: c.idcorretor as string,
      idtipovenda: c.idtipovenda as number,
      idtabela: c.idtabela as number,
    },
    series,
    idseriePorTipo: prep.idseriePorTipo,
    opcoesSerie: { formaPorTipo: lerParametros().formaPorTipo, jurosCondicao: lerParametros().jurosCondicao },
    vencimentoPadrao,
    associado: prep.associado,
    estado: prep.estado ?? estadoInicial(c.idreserva_int),
    f: (url, init) => fetch(url, init),
    aoProgredir: (e) => gravarReserva(p.simulacao.id, e),
  });
  return { status: 200, corpo: { ...visivel, estado } };
}

export const estadoDaReserva =(simulacaoId: string) => lerReservas()[simulacaoId] ?? null;
