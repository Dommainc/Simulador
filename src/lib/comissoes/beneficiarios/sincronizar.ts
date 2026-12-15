import { banco as supabase } from "@/lib/comissoes/banco";
import { extrairDadosPessoa } from "@/lib/comissoes/cv/pessoas";
import type { ReservaCV } from "@/lib/comissoes/cv/mapear";
import type { TipoBeneficiario } from "./repositorio";

type Linha = Record<string, unknown>;
type RecursoLista = "corretores" | "usuariosAdm" | "imobiliarias";

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** `codigo_sienge`: o código interno do CV, que é o mesmo ID do credor no Sienge (só vem quando a lista do CV o traz). */
export type CadastroDoCV = { tipo: TipoBeneficiario; id_cv: string; nome: string; documento: string; banco: string; agencia: string; conta: string; titular: string; ativo: boolean; codigo_sienge?: number };

const CONFIG: Record<RecursoLista, { tipo: TipoBeneficiario; id: string[]; nome: string[] }> = {
  corretores: { tipo: "corretor", id: ["idcorretor", "referencia"], nome: ["nome"] },
  usuariosAdm: { tipo: "usuario", id: ["idusuario", "referencia"], nome: ["usuario", "nome"] },
  imobiliarias: { tipo: "imobiliaria", id: ["idimobiliaria", "referencia"], nome: ["nome"] },
};

const primeiro = (l: Linha, chaves: string[]) => chaves.map((k) => texto(l[k])).find(Boolean) ?? "";

/** Linha da lista do CV → cadastro; null se faltar o id ou o nome. */
export function cadastroDaLinha(recurso: RecursoLista, l: Linha): CadastroDoCV | null {
  const c = CONFIG[recurso];
  const id_cv = primeiro(l, c.id);
  const nome = primeiro(l, c.nome);
  if (!id_cv || !nome) return null;
  const situacao = texto(l.ativo ?? l.situacao).toLowerCase();
  // Banco, agência, conta e titular, quando a lista do CV os traz (a leitura é pelo nome do campo).
  const dados = extrairDadosPessoa(l as ReservaCV);
  // Código interno do CV = ID do credor no Sienge. Sem ele (ou se não for número), não grava nada para não apagar o que já está salvo.
  const codigoInterno = texto(l.codigointerno);
  const codigoSienge = /^\d+$/.test(codigoInterno) && Number(codigoInterno) > 0 ? Number(codigoInterno) : null;
  return {
    tipo: c.tipo,
    id_cv,
    nome,
    documento: primeiro(l, ["documento", "cpf_cnpj", "cpf", "cnpj"]) || dados.documento,
    banco: dados.banco,
    agencia: dados.agencia,
    conta: dados.conta,
    titular: dados.titular,
    ativo: !/^(n|nao|não|0|false|inativo|inativa)$/.test(situacao),
    ...(codigoSienge !== null ? { codigo_sienge: codigoSienge } : {}),
  };
}

export type ProgressoSync = { etapa: string; paginaAtual: number; totalPaginas: number };
/** `camposDaLista`: só os NOMES dos campos de dados bancários que cada lista do CV trouxe (para saber se vale consultar um a um). */
export type ResultadoSync = { total: number; porTipo: Record<string, number>; erros: string[]; listaTemDadosBancarios: boolean };

type ListarPagina = (recurso: RecursoLista, pagina: number) => Promise<{ linhas: Linha[]; totalPaginas: number }>;

/** Chamada real à função do CV (lista uma página do cadastro). */
export const listarPaginaDoCV: ListarPagina = async (recurso, pagina) => {
  const { data, error } = await supabase.functions.invoke("cv-proxy", { body: { recurso: "listarCadastroCV", parametros: { recurso, pagina } } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let mensagem = "Não foi possível falar com o servidor.";
    if (ctx && typeof ctx.json === "function") {
      try {
        mensagem = (await ctx.json()).mensagem ?? mensagem;
      } catch {
        /* mantém a mensagem padrão */
      }
    }
    throw new Error(mensagem);
  }
  return { linhas: (data?.linhas ?? []) as Linha[], totalPaginas: Number(data?.totalPaginas ?? 1) || 1 };
};

/** Grava no banco sem tocar no Pix. Só vão as colunas que o CV trouxe: o que ele não informa não apaga o que já está aqui. */
async function gravar(cadastros: CadastroDoCV[]): Promise<void> {
  const agora = new Date().toISOString();
  const unicos = [...new Map(cadastros.map((c) => [`${c.tipo}|${c.id_cv}`, c])).values()];
  // O upsert grava a mesma lista de colunas para todas as linhas do envio, então agrupa por quais colunas vieram preenchidas.
  const grupos = new Map<string, Record<string, unknown>[]>();
  for (const c of unicos) {
    const linha: Record<string, unknown> = { tipo: c.tipo, id_cv: c.id_cv, nome: c.nome, ativo: c.ativo, sincronizado_em: agora };
    for (const campo of ["documento", "banco", "agencia", "conta", "titular"] as const) if (c[campo]) linha[campo] = c[campo];
    if (c.codigo_sienge !== undefined) linha.codigo_sienge = c.codigo_sienge;
    const assinatura = Object.keys(linha).sort().join(",");
    grupos.set(assinatura, [...(grupos.get(assinatura) ?? []), linha]);
  }
  for (const grupo of grupos.values()) {
    for (let i = 0; i < grupo.length; i += 400) {
      const { error } = await supabase.from("beneficiarios").upsert(grupo.slice(i, i + 400) as never, { onConflict: "tipo,id_cv" });
      if (error) throw error;
    }
  }
}

const ETAPAS: { recurso: RecursoLista; rotulo: string }[] = [
  { recurso: "usuariosAdm", rotulo: "usuários administrativos" },
  { recurso: "corretores", rotulo: "corretores" },
  { recurso: "imobiliarias", rotulo: "imobiliárias" },
];

/** Traz do CV corretores, usuários administrativos e imobiliárias, uma página por vez (o CV limita as consultas). */
export async function sincronizarComCV(aoProgredir: (p: ProgressoSync) => void = () => {}, listar: ListarPagina = listarPaginaDoCV): Promise<ResultadoSync> {
  const resultado: ResultadoSync = { total: 0, porTipo: {}, erros: [], listaTemDadosBancarios: false };
  for (const { recurso, rotulo } of ETAPAS) {
    try {
      let totalPaginas = 1;
      for (let pagina = 1; pagina <= totalPaginas; pagina++) {
        aoProgredir({ etapa: rotulo, paginaAtual: pagina, totalPaginas });
        const r = await listar(recurso, pagina);
        totalPaginas = r.totalPaginas;
        const cadastros = r.linhas.map((l) => cadastroDaLinha(recurso, l)).filter((c): c is CadastroDoCV => c !== null);
        if (cadastros.some((c) => c.conta || c.banco)) resultado.listaTemDadosBancarios = true;
        await gravar(cadastros);
        resultado.total += cadastros.length;
        resultado.porTipo[CONFIG[recurso].tipo] = (resultado.porTipo[CONFIG[recurso].tipo] ?? 0) + cadastros.length;
      }
    } catch (e) {
      resultado.erros.push(`${rotulo}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return resultado;
}
