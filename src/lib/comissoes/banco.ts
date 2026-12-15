/**
 * Cliente do módulo de comissões, com a mesma forma do cliente do Supabase (`from`, `rpc`, `functions.invoke`,
 * `storage`). Dois destinos, escolhidos por `VITE_COMISSOES_BANCO`:
 *  - `supabase`: o banco de verdade, com as tabelas `comissoes_*` e a função `comissoes` (produção);
 *  - sem a variável: o servidor local do Vite (`dev/comissoesLocal.ts`, só em `vite serve`), que guarda os dados em
 *    `.comissoes-local/` e confere as permissões de quem chamou pelo token do Supabase.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export const BASE_COMISSOES = "/__comissoes";

export const comissoesNoSupabase = import.meta.env.VITE_COMISSOES_BANCO === "supabase";
/** Na produção, o módulo só aparece quando a variável o liga. */
export const comissoesDisponivel = comissoesNoSupabase || !!import.meta.env.DEV;
/** No computador as permissões `comissoes.*` ainda não existem: vale o piso com as antigas (ver permissoes.ts). */
export const pisoLocal = comissoesDisponivel && !comissoesNoSupabase;

/**
 * Nome lógico (o do Domma Pay, usado pelos repositórios) → nome no banco do simulador. O prefixo evita colisão com as
 * tabelas do simulador (que já tem `corretores`, `imobiliarias`…). Funções e bucket seguem o mesmo prefixo.
 */
export const TABELAS: Record<string, string> = {
  regras: "comissoes_regras",
  regra_papeis: "comissoes_regra_papeis",
  configuracoes: "comissoes_configuracoes",
  ajustes_beneficiario: "comissoes_ajustes_beneficiario",
  ordens_servico: "comissoes_ordens_servico",
  beneficiarios: "comissoes_beneficiarios",
  beneficiarios_pix_historico: "comissoes_beneficiarios_pix_historico",
  sienge_empreendimentos: "comissoes_sienge_empreendimentos",
  sienge_empresas: "comissoes_sienge_empresas",
  sienge_centros_custo: "comissoes_sienge_centros_custo",
  sienge_substituicoes: "comissoes_sienge_substituicoes",
};
export const nomeFisico = (tabela: string) => TABELAS[tabela] ?? tabela;
export const funcaoFisica = (nome: string) => `comissoes_${nome}`;
export const BUCKET_FISICO = "comissoes-os-pdfs";
/** `*, regra_papeis(*)` → `*, regra_papeis:comissoes_regra_papeis(*)` (o PostgREST devolve com o nome lógico). */
export const colunasFisicas = (colunas: string) =>
  colunas.replace(/(^|,\s*)(\w+)\(([^)]*)\)/g, (m, ini: string, rel: string, dentro: string) => (TABELAS[rel] ? `${ini}${rel}:${TABELAS[rel]}(${dentro})` : m));

export type ErroBanco ={ message: string; code?: string; details?: string; context?: Response };
export type Resposta<T> = { data: T; error: ErroBanco | null; count?: number | null };

type Filtro = { op: "eq" | "in" | "like" | "gte" | "lte" | "neq" | "is"; coluna: string; valor: unknown };
type Ordem = { coluna: string; asc: boolean };

export type PedidoConsulta = {
  tabela: string;
  acao: "select" | "insert" | "upsert" | "update" | "delete";
  colunas?: string;
  filtros: Filtro[];
  ordem: Ordem[];
  limite?: number;
  faixa?: [number, number];
  linhas?: Record<string, unknown>[];
  valores?: Record<string, unknown>;
  onConflict?: string;
  unico?: "single" | "maybeSingle";
  retornar?: boolean;
};

async function cabecalhos(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

/** No Supabase, todas as rotas do servidor são uma função só. */
const remoto = () => supabase as unknown as SupabaseClient;
const invocarFuncao = (rota: string, corpo: unknown) => remoto().functions.invoke("comissoes", { body: { rota, corpo } });

/** Chamada direta a uma rota do servidor do módulo (portal, pagamentos). */
export async function chamarComissoes<T>(caminho: string, corpo: unknown = {}): Promise<T> {
  if (comissoesNoSupabase) {
    const { data, error } = await invocarFuncao(caminho.replace(/^\//, ""), corpo);
    if (error) {
      const resposta = (error as { context?: Response }).context;
      const motivo = (await resposta?.json?.().catch(() => null)) as { message?: string; mensagem?: string } | null | undefined;
      throw new Error(motivo?.message ?? motivo?.mensagem ?? error.message);
    }
    return (data as { data: T }).data;
  }
  const r = await postar<T>(caminho, corpo);
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

async function postar<T>(caminho: string, corpo: unknown): Promise<Resposta<T>> {
  try {
    const r = await fetch(`${BASE_COMISSOES}${caminho}`, { method: "POST", headers: await cabecalhos(), body: JSON.stringify(corpo) });
    const texto = await r.text();
    let json: unknown = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      json = null;
    }
    if (!r.ok) {
      const e = (json ?? {}) as { message?: string; mensagem?: string; code?: string };
      return { data: null as T, error: { message: e.message ?? e.mensagem ?? `Erro ${r.status} no servidor local.`, code: e.code } };
    }
    const j = (json ?? {}) as { data?: T; count?: number | null };
    return { data: (j.data ?? null) as T, error: null, count: j.count ?? null };
  } catch (e) {
    return { data: null as T, error: { message: `Não foi possível falar com o servidor local: ${e instanceof Error ? e.message : String(e)}` } };
  }
}

/** Consulta encadeável no estilo do PostgREST; executa ao ser aguardada (`await`). */
class Consulta<T = unknown> implements PromiseLike<Resposta<T>> {
  private p: PedidoConsulta;
  constructor(tabela: string) {
    this.p = { tabela: nomeFisico(tabela), acao: "select", filtros: [], ordem: [] };
  }
  select(colunas = "*", _opcoes?: unknown) {
    if (this.p.acao === "select") this.p.colunas = colunasFisicas(colunas);
    else this.p.retornar = true;
    return this;
  }
  insert(linhas: Record<string, unknown> | Record<string, unknown>[]) {
    this.p.acao = "insert";
    this.p.linhas = Array.isArray(linhas) ? linhas : [linhas];
    return this;
  }
  upsert(linhas: Record<string, unknown> | Record<string, unknown>[], opcoes?: { onConflict?: string }) {
    this.p.acao = "upsert";
    this.p.linhas = Array.isArray(linhas) ? linhas : [linhas];
    this.p.onConflict = opcoes?.onConflict;
    return this;
  }
  update(valores: Record<string, unknown>) {
    this.p.acao = "update";
    this.p.valores = valores;
    return this;
  }
  delete() {
    this.p.acao = "delete";
    return this;
  }
  private filtro(op: Filtro["op"], coluna: string, valor: unknown) {
    this.p.filtros.push({ op, coluna, valor });
    return this;
  }
  eq(c: string, v: unknown) { return this.filtro("eq", c, v); }
  neq(c: string, v: unknown) { return this.filtro("neq", c, v); }
  in(c: string, v: unknown[]) { return this.filtro("in", c, v); }
  like(c: string, v: string) { return this.filtro("like", c, v); }
  gte(c: string, v: unknown) { return this.filtro("gte", c, v); }
  lte(c: string, v: unknown) { return this.filtro("lte", c, v); }
  is(c: string, v: unknown) { return this.filtro("is", c, v); }
  order(coluna: string, opcoes?: { ascending?: boolean }) {
    this.p.ordem.push({ coluna, asc: opcoes?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.p.limite = n;
    return this;
  }
  range(de: number, ate: number) {
    this.p.faixa = [de, ate];
    return this;
  }
  single() {
    this.p.unico = "single";
    return this;
  }
  maybeSingle() {
    this.p.unico = "maybeSingle";
    return this;
  }
  then<A = Resposta<T>, B = never>(ok?: ((v: Resposta<T>) => A | PromiseLike<A>) | null, erro?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return postar<T>("/db", this.p).then(ok, erro);
  }
}

/** Erro no formato que `supabase.functions.invoke` devolve: o corpo da resposta fica em `context`. */
function erroDeFuncao(status: number, corpo: unknown): ErroBanco {
  const texto = JSON.stringify(corpo ?? {});
  return { message: `Função respondeu ${status}`, context: new Response(texto, { status, headers: { "Content-Type": "application/json" } }) };
}

const bancoLocal = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (tabela: string) => new Consulta<any>(tabela),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: (nome: string, argumentos: Record<string, unknown> = {}) => postar<any>(`/rpc/${encodeURIComponent(funcaoFisica(nome))}`, argumentos),
  functions: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async invoke(nome: string, opcoes: { body?: unknown } = {}): Promise<{ data: any; error: ErroBanco | null }> {
      try {
        const r = await fetch(`${BASE_COMISSOES}/fn/${encodeURIComponent(nome)}`, { method: "POST", headers: await cabecalhos(), body: JSON.stringify(opcoes.body ?? {}) });
        const texto = await r.text();
        let json: unknown = null;
        try {
          json = texto ? JSON.parse(texto) : null;
        } catch {
          json = { mensagem: texto.slice(0, 300) };
        }
        return r.ok ? { data: json, error: null } : { data: null, error: erroDeFuncao(r.status, json) };
      } catch (e) {
        return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
      }
    },
  },
  storage: {
    from: (_bucketLogico: string) => ({
      async upload(caminho: string, arquivo: Blob, _opcoes?: unknown): Promise<{ data: { path: string } | null; error: ErroBanco | null }> {
        const base64 = await blobParaBase64(arquivo);
        const r = await postar<{ path: string }>("/storage/upload", { bucket: BUCKET_FISICO, caminho, base64, tipo: arquivo.type || "application/octet-stream" });
        return { data: r.data, error: r.error };
      },
      async download(caminho: string): Promise<{ data: Blob; error: ErroBanco | null }> {
        const r = await postar<{ base64: string; tipo: string }>("/storage/download", { bucket: BUCKET_FISICO, caminho });
        if (r.error || !r.data) return { data: null as unknown as Blob, error: r.error ?? { message: "Arquivo não encontrado." } };
        return { data: base64ParaBlob(r.data.base64, r.data.tipo), error: null };
      },
    }),
  },
};

/** O cliente do Supabase com os nomes lógicos trocados pelos do banco (prefixo `comissoes_`). */
const bancoRemoto = {
  from(tabela: string) {
    const consulta = remoto().from(nomeFisico(tabela));
    const select = consulta.select.bind(consulta);
    consulta.select = ((colunas = "*", opcoes?: Parameters<typeof select>[1]) => select(colunasFisicas(colunas), opcoes)) as typeof consulta.select;
    return consulta;
  },
  rpc: (nome: string, argumentos: Record<string, unknown> = {}) => remoto().rpc(funcaoFisica(nome), argumentos),
  functions: { invoke: (nome: string, opcoes: { body?: unknown } = {}) => invocarFuncao(nome, opcoes.body ?? {}) },
  storage: { from: (_bucketLogico: string) => remoto().storage.from(BUCKET_FISICO) },
};

export const banco = (comissoesNoSupabase ? bancoRemoto : bancoLocal) as unknown as typeof bancoLocal;

async function blobParaBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function base64ParaBlob(b64: string, tipo: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}
