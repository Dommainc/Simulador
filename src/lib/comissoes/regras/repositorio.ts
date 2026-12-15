import { banco as supabase } from "@/lib/comissoes/banco";
import type { Regra } from "@/lib/comissoes/motor/tipos";
import { deLinha, paraSalvar, type LinhaRegra } from "./regras";

export async function listarRegras(): Promise<Regra[]> {
  const { data, error } = await supabase
    .from("regras")
    .select("*, regra_papeis(*)")
    .order("tipo")
    .order("canal")
    .order("variante");
  if (error) throw error;
  return (data as LinhaRegra[]).map(deLinha);
}

export async function salvarRegra(regra: Omit<Regra, "id"> & { id?: string }): Promise<string> {
  const { data, error } = await supabase.rpc("salvar_regra", paraSalvar(regra));
  if (error) throw error;
  // Envio ao Sienge e dia do pagamento ficam em colunas próprias (a função de salvar não os conhece).
  const { error: e2 } = await supabase
    .from("regras")
    .update({ enviar_sienge: regra.enviarSienge ?? false, dia_pagamento: regra.diaPagamento ?? null })
    .eq("id", data);
  if (e2) throw e2;
  return data;
}

/** Exclui a regra (os papéis saem junto). Falha com 23503 se alguma OS já usou a regra: aí ela fica no histórico. */
export async function excluirRegra(id: string): Promise<void> {
  const { error } = await supabase.from("regras").delete().eq("id", id);
  if (error) throw error;
}

export const CHAVES_CONFIGURACAO = ["diretor_vendas", "diretor_financeiro", "aviso"] as const;
export type ChaveConfiguracao = (typeof CHAVES_CONFIGURACAO)[number];
export type Configuracoes = Record<ChaveConfiguracao, string>;

export async function lerConfiguracoes(): Promise<Configuracoes> {
  const { data, error } = await supabase.from("configuracoes").select("chave, valor");
  if (error) throw error;
  const mapa = new Map(data.map((c) => [c.chave, c.valor]));
  return Object.fromEntries(CHAVES_CONFIGURACAO.map((k) => [k, mapa.get(k) ?? ""])) as Configuracoes;
}

export async function salvarConfiguracoes(c: Configuracoes): Promise<void> {
  const { error } = await supabase
    .from("configuracoes")
    .upsert(CHAVES_CONFIGURACAO.map((chave) => ({ chave, valor: c[chave] })));
  if (error) throw error;
}
