import { banco as supabase } from "@/lib/comissoes/banco";
import type { Beneficiario } from "@/lib/comissoes/beneficiarios/repositorio";
import type { CodigosSienge } from "./tipos";

/** Chaves da tabela `configuracoes` com os padrões do Sienge. */
export const CHAVES_SIENGE = {
  empresaMAD: "sienge_empresa_mad",
  documentoNF: "sienge_documento_nf",
  documentoPRC: "sienge_documento_prc",
  indexadorReal: "sienge_indexador_real",
  planoComissao: "sienge_plano_comissao",
} as const;

export type PadroesSienge = Record<keyof typeof CHAVES_SIENGE, string>;

export type EmpreendimentoSienge = {
  empreendimento_chave: string;
  empresa_spe: number | null;
  building_id: number | null;
  department_id: number | null;
  resource_item: number | null;
  centro_custo_id: number | null;
};

const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Texto da configuração → número; vazio ou inválido → null. O menor código aceito é `minimo` (0 só para o indexador). */
function numero(v: string | undefined, minimo = 1): number | null {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= minimo ? n : null;
}

/** Junta padrões, dados do empreendimento e códigos dos beneficiários no formato que `montarEnvio` usa. */
export function montarCodigos(padroes: Partial<PadroesSienge>, empreendimento: EmpreendimentoSienge | null, beneficiarios: Beneficiario[]): CodigosSienge {
  const credores: Record<string, number> = {};
  for (const b of beneficiarios) {
    const doc = soDigitos(b.documento);
    if (b.ativo && doc && b.codigo_sienge) credores[doc] = b.codigo_sienge;
  }
  return {
    empresaMAD: numero(padroes.empresaMAD),
    empresaSPE: empreendimento?.empresa_spe ?? null,
    documentoNF: padroes.documentoNF?.trim() || null,
    documentoPRC: padroes.documentoPRC?.trim() || null,
    indexadorReal: numero(padroes.indexadorReal, 0),
    planoComissao: padroes.planoComissao?.trim() || null,
    empreendimento: empreendimento
      ? { buildingId: empreendimento.building_id, departmentId: empreendimento.department_id, resourceItem: empreendimento.resource_item, centroCustoId: empreendimento.centro_custo_id }
      : null,
    credores,
  };
}

export async function lerPadroes(): Promise<Partial<PadroesSienge>> {
  const { data, error } = await supabase.from("configuracoes").select("chave, valor").in("chave", Object.values(CHAVES_SIENGE));
  if (error) throw error;
  const porChave = new Map<string, string>((data ?? []).map((l) => [l.chave, l.valor]));
  const padroes: Partial<PadroesSienge> = {};
  for (const [campo, chave] of Object.entries(CHAVES_SIENGE)) {
    const v = porChave.get(chave);
    if (v !== undefined) padroes[campo as keyof PadroesSienge] = v;
  }
  return padroes;
}

export async function listarEmpreendimentosSienge(): Promise<EmpreendimentoSienge[]> {
  const { data, error } = await supabase.from("sienge_empreendimentos").select("empreendimento_chave, empresa_spe, building_id, department_id, resource_item, centro_custo_id").order("empreendimento_chave");
  if (error) throw error;
  return (data ?? []) as EmpreendimentoSienge[];
}

/** Grava os padrões informados (vazio apaga). Só administradores: o banco recusa os demais. */
export async function salvarPadroes(padroes: Partial<PadroesSienge>): Promise<void> {
  for (const [campo, chave] of Object.entries(CHAVES_SIENGE)) {
    const valor = padroes[campo as keyof PadroesSienge];
    if (valor === undefined) continue;
    const limpo = valor.trim();
    const r = limpo === "" ? await supabase.from("configuracoes").delete().eq("chave", chave) : await supabase.from("configuracoes").upsert({ chave, valor: limpo });
    if (r.error) throw r.error;
  }
}

export async function salvarEmpreendimentoSienge(e: EmpreendimentoSienge): Promise<void> {
  const { error } = await supabase.from("sienge_empreendimentos").upsert(e);
  if (error) throw error;
}

export async function excluirEmpreendimentoSienge(chave: string): Promise<void> {
  const { error } = await supabase.from("sienge_empreendimentos").delete().eq("empreendimento_chave", chave);
  if (error) throw error;
}

export async function gravarCodigoSienge(beneficiarioId: string, codigo: number | null): Promise<void> {
  const { error } = await supabase.from("beneficiarios").update({ codigo_sienge: codigo }).eq("id", beneficiarioId);
  if (error) throw error;
}
