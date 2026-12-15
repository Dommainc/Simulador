import { banco as supabase } from "@/lib/comissoes/banco";
import { comPadroes, envioCVDe, fixosDe, PARAMETROS, type EnvioCV, type Fixos, type GrupoParametros } from "./definicoes";

/** Valores salvos do grupo, já com os padrões onde nada foi salvo. */
export async function lerParametros(grupo: GrupoParametros): Promise<Record<string, string>> {
  const chaves = PARAMETROS[grupo].map((d) => d.chave);
  const { data, error } = await supabase.from("configuracoes").select("chave, valor").in("chave", chaves);
  if (error) throw error;
  return comPadroes(grupo, Object.fromEntries((data ?? []).map((l) => [l.chave, l.valor])));
}

/** Grava os valores informados. Só administradores: o banco recusa os demais. */
export async function salvarParametros(valores: Record<string, string>): Promise<void> {
  const linhas = Object.entries(valores).map(([chave, valor]) => ({ chave, valor: valor.trim() }));
  if (linhas.length === 0) return;
  const { error } = await supabase.from("configuracoes").upsert(linhas);
  if (error) throw error;
}

export async function lerEnvioCV(): Promise<EnvioCV> {
  return envioCVDe(await lerParametros("cv"));
}

export async function lerFixos(): Promise<Fixos> {
  return fixosDe(await lerParametros("fixos"));
}

// ---- Empresas e centros de custo do Sienge ---------------------------------------------------------------------------

export type EmpresaSienge = { codigo: number; nome: string; cnpj: string | null; tipo: "mad" | "spe" };
export type CentroCustoSienge = { codigo: number; nome: string; empresa_codigo: number | null };

export async function listarEmpresasSienge(): Promise<EmpresaSienge[]> {
  const { data, error } = await supabase.from("sienge_empresas").select("codigo, nome, cnpj, tipo").order("nome");
  if (error) throw error;
  return (data ?? []) as EmpresaSienge[];
}

export async function salvarEmpresaSienge(e: EmpresaSienge): Promise<void> {
  const { error } = await supabase.from("sienge_empresas").upsert(e);
  if (error) throw error;
}

export async function excluirEmpresaSienge(codigo: number): Promise<void> {
  const { error } = await supabase.from("sienge_empresas").delete().eq("codigo", codigo);
  if (error) throw error;
}

export async function listarCentrosCustoSienge(): Promise<CentroCustoSienge[]> {
  const { data, error } = await supabase.from("sienge_centros_custo").select("codigo, nome, empresa_codigo").order("nome");
  if (error) throw error;
  return (data ?? []) as CentroCustoSienge[];
}

export async function salvarCentroCustoSienge(c: CentroCustoSienge): Promise<void> {
  const { error } = await supabase.from("sienge_centros_custo").upsert(c);
  if (error) throw error;
}

export async function excluirCentroCustoSienge(codigo: number): Promise<void> {
  const { error } = await supabase.from("sienge_centros_custo").delete().eq("codigo", codigo);
  if (error) throw error;
}
