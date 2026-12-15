import { banco as supabase } from "@/lib/comissoes/banco";

export type TipoBeneficiario = "corretor" | "usuario" | "imobiliaria" | "fixo";

export type Beneficiario = {
  id: string;
  tipo: TipoBeneficiario;
  id_cv: string | null;
  nome: string;
  documento: string | null;
  banco: string | null;
  agencia: string | null;
  conta: string | null;
  titular: string | null;
  pix: string | null;
  /** Código do credor no Sienge (CIENG). */
  codigo_sienge?: number | null;
  ativo: boolean;
  sincronizado_em: string | null;
  banco_consultado_em: string | null;
  atualizado_em: string;
  atualizado_por: string | null;
};

export type CamposEditaveis = Partial<Pick<Beneficiario, "pix" | "documento" | "banco" | "agencia" | "conta" | "titular">>;

const POR_PAGINA = 1000;

/** Todos os beneficiários (o Supabase devolve no máximo 1000 por consulta, então lê em partes). */
export async function listarBeneficiarios(): Promise<Beneficiario[]> {
  const todos: Beneficiario[] = [];
  for (let de = 0; ; de += POR_PAGINA) {
    const { data, error } = await supabase
      .from("beneficiarios")
      .select("*")
      .order("nome", { ascending: true })
      .order("id", { ascending: true })
      .range(de, de + POR_PAGINA - 1);
    if (error) throw error;
    todos.push(...((data ?? []) as Beneficiario[]));
    if (!data || data.length < POR_PAGINA) return todos;
  }
}

/** Grava os campos informados (vazio apaga o campo). Só administradores conseguem: o banco recusa os demais. */
export async function atualizarBeneficiario(id: string, campos: CamposEditaveis): Promise<void> {
  const limpos = Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, v && v.trim() !== "" ? v.trim() : null])) as CamposEditaveis;
  const { error } = await supabase.from("beneficiarios").update(limpos).eq("id", id);
  if (error) throw error;
}

export type TrocaDePix = { pix_anterior: string | null; pix_novo: string | null; alterado_por: string | null; alterado_em: string };

export async function historicoDoPix(id: string): Promise<TrocaDePix[]> {
  const { data, error } = await supabase
    .from("beneficiarios_pix_historico")
    .select("pix_anterior, pix_novo, alterado_por, alterado_em")
    .eq("beneficiario_id", id)
    .order("alterado_em", { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data ?? []) as TrocaDePix[];
}

/** Grava dados bancários vindos do CV: só os campos preenchidos (o que o CV não informa não apaga o que já existe) e marca que a consulta foi feita. */
export async function gravarDadosBancarios(id: string, dados: Partial<Record<"documento" | "banco" | "agencia" | "conta" | "titular", string>>): Promise<void> {
  const campos = Object.fromEntries(Object.entries(dados).filter(([, v]) => v && v.trim() !== "")) as CamposEditaveis;
  const { error } = await supabase.from("beneficiarios").update({ ...campos, banco_consultado_em: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}
