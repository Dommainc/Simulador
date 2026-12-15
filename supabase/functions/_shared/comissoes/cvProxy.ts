// Núcleo do proxy do CV para o módulo de comissões (porte do cv-proxy do Domma Pay), sem Deno nem Node: quem chama
// entrega credenciais, permissões e a forma de fazer a requisição. Usado pelo servidor local (dev/comissoesLocal.ts) e,
// quando autorizado, pela edge function `comissoes-cv`.
//
// Leituras: busca paginada no cvdw (v1), consultas de cadastro, time do corretor, lista de cadastros e comissões v3.
// Escrita: só `criarComissaoReservaV3`, com quatro travas — permissão `comissoes.enviar`, escrita ligada no ambiente,
// reserva liberada (teste: 1242) e recusa se a pessoa já tem comissão na reserva.
import { combina, CONSULTAS, dataReferenciaValida, lerEnvelope, limitarPaginas, PAGINAS_EM_PARALELO, parametrosDaConsulta, RECURSOS, referenciaValida, type Condicao } from "./cvFiltro.ts";
import type { RespostaHTTP } from "./cvHttp.ts";

export type AcaoCV = "ler" | "enviar" | "configurar";

export type AmbienteCV = {
  /** https://<subdominio>.cvcrm.com.br */
  base: string;
  token: string;
  email?: string;
  /** Senha do painel gestor (login da API v3), usada só se não houver o token v3. */
  senha?: string;
  /** Token da API v3 (CVCRM_TOKEN_V3): usado direto como Bearer, como o módulo de reserva já faz. */
  tokenV3?: string;
  /** Reservas liberadas para criar comissão, além da de teste. "*" libera todas. */
  reservasEscrita: string[];
  /** Interruptor local da escrita (ex.: CVCRM_PERMITIR_COMISSAO=sim). */
  escritaLigada: boolean;
  pode: (acao: AcaoCV) => boolean;
  /** GET com corpo (o CV lê os parâmetros do corpo). */
  requisitarComCorpo: (url: URL, headers: Record<string, string>, corpo: string) => Promise<RespostaHTTP>;
  fetch: typeof fetch;
  log?: (mensagem: string) => void;
};

export type PedidoCV = {
  recurso?: string;
  parametros?: Record<string, unknown>;
  condicoes?: Condicao[];
  maxPaginas?: number;
  amostra?: boolean;
  todos?: boolean;
  aPartirDe?: string;
  aPartirReferencia?: number;
};

export type RespostaProxy = { status: number; corpo: unknown };

const ok = (corpo: unknown, status = 200): RespostaProxy => ({ status, corpo });
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TEMPO = 25000;

export const RESERVAS_TESTE = ["1242"];

export function reservaLiberadaParaEscrita(id: string, extras: string[]): boolean {
  return extras.includes("*") || RESERVAS_TESTE.includes(id) || extras.includes(id);
}

export const CAMPOS_COMISSAO = [
  "comissaoTipo", "tipoValor", "comissaoPagamentoTipo", "comissaoJuros", "para", "quem", "paraPagamento", "valor",
  "enviarPagadoria", "formaPagamento", "pagoPelaCondicaoReserva", "contrato", "enviarErp", "descricao",
  "valorPorcentagemPremiacao", "ordem", "proporcao", "idindexadorSiengeComissao",
];

class ErroCV extends Error {
  constructor(public codigo: string, mensagem: string) {
    super(mensagem);
  }
}

const erroDe = (e: unknown, padrao: string): RespostaProxy =>
  e instanceof ErroCV
    ? ok({ erro: e.codigo, mensagem: e.message }, e.codigo === "cv_credenciais" ? 502 : 504)
    : ok({ erro: "cv_rede", mensagem: `${padrao}: ${e instanceof Error ? e.message : String(e)}` }, 502);

/** Cabeçalhos da API v1/v2 (e-mail + token, ou Bearer). */
export const cabecalhosCV = (amb: Pick<AmbienteCV, "email" | "token">): Record<string, string> =>
  amb.email ? { email: amb.email, token: amb.token } : { Authorization: `Bearer ${amb.token}` };

async function paginaCV(amb: AmbienteCV, caminho: string, pagina: number, aPartirDe: string | null, aPartirRef: number | null) {
  const parametros: Record<string, unknown> = { pagina, registros_por_pagina: 500 };
  if (aPartirDe) parametros.a_partir_data_referencia = aPartirDe;
  if (aPartirRef) parametros.a_partir_referencia = aPartirRef;
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const r = await amb.requisitarComCorpo(new URL(`${amb.base}/api/v1/cvdw${caminho}`), cabecalhosCV(amb), JSON.stringify(parametros));
    if (/too many requests/i.test(r.corpo) || r.status === 429) {
      await dormir(3500);
      continue;
    }
    if (r.status === 401 || r.status === 403) throw new ErroCV("cv_credenciais", "O CV recusou o e-mail/token configurados.");
    let dados: unknown;
    try {
      dados = JSON.parse(r.corpo);
    } catch {
      throw new ErroCV("cv_resposta", `Resposta inesperada do CV (HTTP ${r.status}): ${r.corpo.slice(0, 160)}`);
    }
    const env = lerEnvelope(dados);
    if (!env) throw new ErroCV("cv_resposta", `Resposta do CV sem a lista "dados" (HTTP ${r.status}): ${r.corpo.slice(0, 160)}`);
    return env;
  }
  throw new ErroCV("cv_limite", "O CV limitou as consultas (cerca de 20 por minuto). Aguarde um minuto e tente de novo.");
}

/** Procura o token de acesso na resposta de login da v3, qualquer que seja o nome do campo ou o nível em que esteja. */
export function acharToken(v: unknown, nivel = 0): string | undefined {
  if (!v || typeof v !== "object" || nivel > 3) return undefined;
  const o = v as Record<string, unknown>;
  for (const k of ["access_token", "accessToken", "token", "jwt", "bearer"]) {
    if (typeof o[k] === "string" && o[k]) return o[k] as string;
  }
  for (const x of Object.values(o)) {
    const t = acharToken(x, nivel + 1);
    if (t) return t;
  }
  return undefined;
}

/** O token da v3 é um JWT (três partes separadas por ponto). Um valor de outro formato (ex.: token da v1) é recusado pelo CV. */
const pareceJwt = (t: string) => /^[\w-]+\.[\w-]+\.[\w-]+$/.test(t.replace(/^Bearer\s+/i, "").trim());

async function entrarV3(amb: AmbienteCV): Promise<{ token: string } | { resposta: RespostaProxy }> {
  if (amb.tokenV3 && pareceJwt(amb.tokenV3)) return { token: amb.tokenV3.replace(/^Bearer\s+/i, "").trim() };
  if (!amb.senha || !amb.email) {
    const motivo = amb.tokenV3
      ? "O CVCRM_TOKEN_V3 não é um token JWT da v3. Coloque o JWT ou preencha CVCRM_SENHA (painel gestor) e CVCRM_EMAIL."
      : "Faltam o e-mail e a senha do painel gestor do CV (API v3).";
    return { resposta: ok({ erro: "cv_nao_configurado", mensagem: motivo }, 503) };
  }
  const login = await amb.fetch(`${amb.base}/api/v3/auth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ email: amb.email, senha: amb.senha, painel: "gestor" }),
    signal: AbortSignal.timeout(TEMPO),
  });
  const corpo = await login.text();
  if (!login.ok) return { resposta: ok({ erro: "cv_credenciais", mensagem: `O CV recusou o login v3 (HTTP ${login.status}).` }, 502) };
  let resp: unknown = null;
  try {
    resp = JSON.parse(corpo);
  } catch {
    resp = null;
  }
  const token = (acharToken(resp) ?? (/^[\w-]+\.[\w-]+\.[\w-]+$/.test(corpo.trim()) ? corpo.trim() : undefined))?.replace(/^Bearer\s+/i, "");
  if (!token) return { resposta: ok({ erro: "cv_resposta", mensagem: "O CV não devolveu o token de acesso da v3." }, 502) };
  return { token };
}

async function comissoesDaReserva(amb: AmbienteCV, token: string, idReserva: string) {
  return amb.fetch(`${amb.base}/api/v3/comercial/reservas/${idReserva}/comissoes`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(TEMPO),
  });
}

const CACHE_TIMES = new Map<string, { em: number; dados: Record<string, unknown> }>();

export async function atenderCV(pedido: PedidoCV, amb: AmbienteCV): Promise<RespostaProxy> {
  if (!amb.pode("ler")) return ok({ erro: "nao_autorizado", mensagem: "Acesso ao módulo de comissões não liberado." }, 403);

  if (pedido.recurso === "comissoesReservaV3") {
    const idReserva = String(pedido.parametros?.idReserva ?? "").trim();
    if (!/^\d{1,12}$/.test(idReserva)) return ok({ erro: "pedido", mensagem: "Informe o número da reserva." }, 400);
    try {
      const entrada = await entrarV3(amb);
      if ("resposta" in entrada) return entrada.resposta;
      const r = await comissoesDaReserva(amb, entrada.token, idReserva);
      const corpo = await r.text();
      if (r.status === 401 || r.status === 403) return ok({ erro: "cv_credenciais", mensagem: `O CV recusou a consulta v3 (HTTP ${r.status}).` }, 502);
      let dados: unknown;
      try {
        dados = JSON.parse(corpo);
      } catch {
        dados = corpo.slice(0, 500);
      }
      return ok({ status: r.status, comissoes: dados });
    } catch (e) {
      return erroDe(e, "Não foi possível falar com o CV (v3)");
    }
  }

  if (pedido.recurso === "criarComissaoReservaV3") {
    if (!amb.pode("enviar")) return ok({ erro: "nao_autorizado", mensagem: "Você não tem a permissão de registrar comissões no CV." }, 403);
    if (!amb.escritaLigada) return ok({ erro: "escrita_desligada", mensagem: "A criação de comissão no CV está desligada neste ambiente (CVCRM_PERMITIR_COMISSAO)." }, 403);
    const idReserva = String(pedido.parametros?.idReserva ?? "").trim();
    if (!reservaLiberadaParaEscrita(idReserva, amb.reservasEscrita)) {
      return ok({ erro: "pedido", mensagem: "A criação de comissão ainda não foi liberada para esta reserva (CVCRM_RESERVAS_ESCRITA)." }, 403);
    }
    const bruto = (pedido.parametros?.comissao ?? {}) as Record<string, unknown>;
    const comissao: Record<string, unknown> = {};
    for (const k of CAMPOS_COMISSAO) if (bruto[k] !== undefined && bruto[k] !== null) comissao[k] = bruto[k];
    const valorNum = Number(comissao.valor);
    if (!(valorNum > 0) || !comissao.para || !comissao.comissaoTipo) {
      return ok({ erro: "pedido", mensagem: "Comissão incompleta (valor, para e comissaoTipo são obrigatórios)." }, 400);
    }
    // O CV exige decimal em string ("648.00"), senão responde "O campo valor deve ser um decimal".
    comissao.valor = valorNum.toFixed(2);
    try {
      const entrada = await entrarV3(amb);
      if ("resposta" in entrada) return entrada.resposta;
      const lista = await comissoesDaReserva(amb, entrada.token, idReserva);
      if (!lista.ok) return ok({ status: lista.status, resposta: { status: "error", code: lista.status, message: "Não consegui conferir as comissões que a reserva já tem; nada foi criado." } });
      let existentes: Record<string, unknown>[] = [];
      try {
        const j = (await lista.json()) as { data?: unknown };
        if (Array.isArray(j.data)) existentes = j.data as Record<string, unknown>[];
      } catch {
        existentes = [];
      }
      const repetida = existentes.some((e) => String(e.para ?? "").toUpperCase() === String(comissao.para).toUpperCase() && String(e.quem ?? "") === String(comissao.quem ?? ""));
      if (repetida) return ok({ status: 409, resposta: { status: "error", code: 409, message: "Já existe comissão para esta pessoa nesta reserva; não criei outra para evitar pagamento em duplicidade." } });
      amb.log?.(`criarComissaoV3 reserva=${idReserva} para=${String(comissao.para)} quem=${String(comissao.quem ?? "")} valor=${String(comissao.valor)}`);
      const r = await amb.fetch(`${amb.base}/api/v3/comercial/reservas/${idReserva}/comissoes`, {
        method: "POST",
        headers: { Authorization: `Bearer ${entrada.token}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(comissao),
        signal: AbortSignal.timeout(TEMPO),
      });
      const corpo = await r.text();
      let dados: unknown;
      try {
        dados = JSON.parse(corpo);
      } catch {
        dados = corpo.slice(0, 500);
      }
      return ok({ status: r.status, resposta: dados });
    } catch (e) {
      return erroDe(e, "Não foi possível falar com o CV (v3)");
    }
  }

  if (pedido.recurso === "timeDoCorretor") {
    const idCorretor = String(pedido.parametros?.idcorretor ?? "").trim();
    if (!/^\d{1,12}$/.test(idCorretor)) return ok({ erro: "pedido", mensagem: "Informe o corretor." }, 400);
    const inicio = Date.now();
    try {
      const listados: Record<string, unknown>[] = [];
      let paginas = 1;
      for (let p = 1; p <= Math.min(paginas, 5); p++) {
        const env = await paginaCV(amb, "/atendimentos/times", p, null, null);
        paginas = env.totalPaginas;
        listados.push(...env.linhas);
      }
      const ids = [...new Set(listados.map((t) => String(t.idtime ?? t.referencia ?? "")).filter((i) => /^\d+$/.test(i)))].slice(0, 80);
      let consultados = 0;
      for (const idtime of ids) {
        let time = CACHE_TIMES.get(idtime);
        if (!time || Date.now() - time.em > 30 * 60 * 1000) {
          if (Date.now() - inicio > 100000) return ok({ consulta: { encontrado: false, incompleto: true, consultados, totalTimes: ids.length } });
          let dados: Record<string, unknown> | null = null;
          for (let tentativa = 0; tentativa < 3 && dados === null; tentativa++) {
            const r = await amb.fetch(`${amb.base}/api/v2/configuracoes/gestoes-time/${idtime}`, { method: "GET", headers: { ...cabecalhosCV(amb), Accept: "application/json" }, signal: AbortSignal.timeout(TEMPO) });
            const corpo = await r.text();
            if (r.status === 429 || /too many requests/i.test(corpo)) {
              await dormir(3500);
              continue;
            }
            if (r.status === 401 || r.status === 403) throw new ErroCV("cv_credenciais", "O CV recusou o e-mail/token configurados.");
            if (r.status === 204 || r.status === 404) {
              dados = {};
              break;
            }
            try {
              const j = JSON.parse(corpo) as { data?: unknown };
              const d = Array.isArray(j.data) ? j.data[0] : j.data;
              dados = d && typeof d === "object" ? (d as Record<string, unknown>) : {};
            } catch {
              throw new ErroCV("cv_resposta", `Resposta inesperada da gestão de times (HTTP ${r.status}): ${corpo.slice(0, 160)}`);
            }
          }
          if (dados === null) throw new ErroCV("cv_limite", "O CV limitou as consultas (cerca de 20 por minuto). Aguarde um minuto e tente de novo.");
          time = { em: Date.now(), dados };
          CACHE_TIMES.set(idtime, time);
          consultados++;
        }
        const d = time.dados;
        const ativo = String(d.ativo ?? "").toUpperCase();
        if (ativo === "N" || ativo === "0" || ativo === "FALSE") continue;
        const corretores = Array.isArray(d.corretores) ? (d.corretores as Record<string, unknown>[]) : [];
        if (corretores.some((c) => String(c.idcorretor ?? "") === idCorretor)) {
          const usuarios = (Array.isArray(d.usuarios) ? (d.usuarios as Record<string, unknown>[]) : []).map((u) => ({
            idusuario: String(u.idusuario ?? ""),
            usuario: String(u.usuario ?? ""),
            categoria: String(u.categoria ?? ""),
            nivel: String(u.nivel ?? ""),
          }));
          return ok({ consulta: { encontrado: true, time: { idtime, time: String(d.time ?? "") }, usuarios, consultados, totalTimes: ids.length } });
        }
      }
      return ok({ consulta: { encontrado: false, incompleto: false, consultados, totalTimes: ids.length } });
    } catch (e) {
      return erroDe(e, "Não foi possível consultar os times no CV");
    }
  }

  if (pedido.recurso === "listarCadastroCV") {
    if (!amb.pode("configurar")) return ok({ erro: "nao_autorizado", mensagem: "Só quem configura o módulo pode sincronizar os beneficiários." }, 403);
    const LISTAS: Record<string, string> = { corretores: "/corretores", usuariosAdm: "/usuarios_administrativos", imobiliarias: "/imobiliarias" };
    const caminhoLista = LISTAS[String(pedido.parametros?.recurso ?? "")];
    if (!caminhoLista) return ok({ erro: "pedido", mensagem: "Cadastro não permitido." }, 400);
    const pagina = Math.max(1, Math.min(300, Math.floor(Number(pedido.parametros?.pagina)) || 1));
    // Identificação e dados de pagamento; o resto do cadastro não sai daqui.
    const CAMPO_PERMITIDO = /^(referencia|codigointerno|id(corretor|usuario|imobiliaria)|nome|usuario|perfil|ativo|situacao|documento|cpf|cnpj|cpf_cnpj|idbanco|email)$|(^|_)(banco|agencia|conta|titular|favorecido|pix)(_|$)/;
    try {
      const env = await paginaCV(amb, caminhoLista, pagina, null, null);
      const linhas = env.linhas.map((l) => Object.fromEntries(Object.entries(l).filter(([k, v]) => CAMPO_PERMITIDO.test(k) && v !== null && typeof v !== "object")));
      return ok({ linhas, pagina, totalPaginas: env.totalPaginas });
    } catch (e) {
      return erroDe(e, "Não foi possível listar o cadastro no CV");
    }
  }

  const consulta = CONSULTAS[pedido.recurso ?? ""];
  if (consulta) {
    const parametros = parametrosDaConsulta(pedido.recurso!, pedido.parametros);
    if (!parametros) return ok({ erro: "pedido", mensagem: "Informe o que buscar." }, 400);
    try {
      const url = new URL(`${amb.base}${consulta.caminho}`);
      for (const [k, v] of Object.entries(parametros)) url.searchParams.set(k, v);
      for (let tentativa = 0; tentativa < 4; tentativa++) {
        const r = await amb.fetch(url, { method: "GET", headers: { ...cabecalhosCV(amb), Accept: "application/json" }, signal: AbortSignal.timeout(TEMPO) });
        const corpo = await r.text();
        if (r.status === 429 || /too many requests/i.test(corpo)) {
          await dormir(3500);
          continue;
        }
        if (r.status === 401 || r.status === 403) throw new ErroCV("cv_credenciais", "O CV recusou o e-mail/token configurados.");
        if (r.status === 404) return ok({ consulta: null, naoEncontrado: true });
        try {
          return ok({ consulta: JSON.parse(corpo) });
        } catch {
          throw new ErroCV("cv_resposta", `Resposta inesperada do CV (HTTP ${r.status}): ${corpo.slice(0, 160)}`);
        }
      }
      throw new ErroCV("cv_limite", "O CV limitou as consultas (cerca de 20 por minuto). Aguarde um minuto e tente de novo.");
    } catch (e) {
      return erroDe(e, "Não foi possível falar com o CV");
    }
  }

  const caminho = RECURSOS[pedido.recurso ?? ""];
  if (!caminho) return ok({ erro: "recurso", mensagem: "Recurso não permitido." }, 400);
  if (pedido.amostra && !amb.pode("configurar")) return ok({ erro: "nao_autorizado", mensagem: "A amostra é restrita a quem configura o módulo." }, 403);

  const condicoes = (pedido.condicoes ?? []).slice(0, 6).map((c) => ({ campo: String(c.campo), valor: String(c.valor ?? ""), modo: c.modo }));
  if (!pedido.amostra && !condicoes.some((c) => c.valor.trim() !== "")) return ok({ erro: "pedido", mensagem: "Informe o que buscar." }, 400);

  try {
    const maxPaginas = limitarPaginas(pedido.maxPaginas);
    const aPartirDe = dataReferenciaValida(pedido.aPartirDe);
    const aPartirRef = referenciaValida(pedido.aPartirReferencia);
    const achados: Record<string, unknown>[] = [];
    let primeiraDaPagina1 = "";
    let lidas = 0;

    const processar = (env: { linhas: Record<string, unknown>[]; totalPaginas: number }, pagina: number): RespostaProxy | null => {
      lidas = pagina;
      const assinatura = JSON.stringify(env.linhas[0] ?? null);
      if (pagina === 1) primeiraDaPagina1 = assinatura;
      else if (assinatura === primeiraDaPagina1 && env.linhas.length > 0) {
        throw new ErroCV("cv_paginacao", "O CV não respeitou o número da página; a busca foi interrompida para não dar um resultado errado.");
      }
      if (pedido.amostra) return ok({ amostra: env.linhas.slice(0, 3), totalPaginas: env.totalPaginas });
      if (pedido.todos) {
        for (const l of env.linhas) if (combina(l, condicoes) && achados.length < 500) achados.push(l);
        return null;
      }
      const achado = env.linhas.find((l) => combina(l, condicoes));
      return achado ? ok({ encontrado: achado, paginasLidas: lidas, totalPaginas: env.totalPaginas, truncado: false }) : null;
    };

    const primeira = await paginaCV(amb, caminho, 1, aPartirDe, aPartirRef);
    const total = primeira.totalPaginas;
    const r1 = processar(primeira, 1);
    if (r1) return r1;
    const ate = Math.min(maxPaginas, total);
    for (let ini = 2; ini <= ate; ini += PAGINAS_EM_PARALELO) {
      const lote: Promise<{ linhas: Record<string, unknown>[]; totalPaginas: number }>[] = [];
      for (let p = ini; p < ini + PAGINAS_EM_PARALELO && p <= ate; p++) lote.push(paginaCV(amb, caminho, p, aPartirDe, aPartirRef));
      const envs = await Promise.all(lote);
      for (let i = 0; i < envs.length; i++) {
        const r = processar(envs[i], ini + i);
        if (r) return r;
      }
    }
    if (pedido.todos) return ok({ encontrados: achados, encontrado: achados[0] ?? null, paginasLidas: lidas, totalPaginas: total, truncado: lidas < total });
    return ok({ encontrado: null, paginasLidas: lidas, totalPaginas: total, truncado: lidas < total });
  } catch (e) {
    return erroDe(e, "Não foi possível falar com o CV");
  }
}
