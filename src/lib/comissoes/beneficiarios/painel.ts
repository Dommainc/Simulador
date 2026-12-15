/**
 * Liga os beneficiários (quem RECEBE a comissão) às pessoas que o painel administrativo já conhece, pelo id do CV:
 *  - corretor com acesso ao simulador: `profiles.cvcrm_corretor_id` (aba Corretores);
 *  - gerente: `cvcrm_gerentes_detectados.idusuario` (Gestão de Times do CV, aba Sincronização).
 * A tabela de beneficiários continua sendo a única com dados de pagamento (Pix, banco, código do Sienge), porque inclui
 * quem nunca teve login (imobiliárias, diretores, corretores sem acesso). Aqui só se marca quem já está no painel e se
 * cria, sem tocar em dado de pagamento, quem ainda não está na tabela.
 */
import { supabase } from "@/integrations/supabase/client";
import { banco } from "@/lib/comissoes/banco";
import type { Beneficiario, TipoBeneficiario } from "./repositorio";

export type PessoaDoPainel = { tipo: TipoBeneficiario; id_cv: string; nome: string; rotulo: string };

type ComChave = { tipo: TipoBeneficiario; id_cv: string | null };

const chaveDe = (tipo: string, idCv: string | null) => `${tipo}|${idCv ?? ""}`;

/** Pessoas do painel por `tipo|id_cv`, para marcar a linha de cada beneficiário. */
export function indexarPessoasDoPainel(pessoas: PessoaDoPainel[]): Map<string, PessoaDoPainel> {
  return new Map(pessoas.map((p) => [chaveDe(p.tipo, p.id_cv), p]));
}

export const pessoaDoBeneficiario = (indice: Map<string, PessoaDoPainel>, b: Pick<Beneficiario, "tipo" | "id_cv">) => indice.get(chaveDe(b.tipo, b.id_cv)) ?? null;

/** Pessoas do painel que ainda não são beneficiárias. */
export function faltamTrazer(beneficiarios: ComChave[], pessoas: PessoaDoPainel[]): PessoaDoPainel[] {
  const existentes = new Set(beneficiarios.map((b) => chaveDe(b.tipo, b.id_cv)));
  return pessoas.filter((p) => !existentes.has(chaveDe(p.tipo, p.id_cv)));
}

const POR_PAGINA = 1000;
// O painel tem tipos próprios do Supabase; estas duas leituras só usam colunas que já existem nas migrations.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Corretores com acesso e gerentes do CV, lidos do que o painel administrativo já guarda (só leitura). */
export async function listarPessoasDoPainel(): Promise<PessoaDoPainel[]> {
  const pessoas: PessoaDoPainel[] = [];

  for (let de = 0; ; de += POR_PAGINA) {
    const { data, error } = await db
      .from("profiles")
      .select("full_name, cvcrm_corretor_id, cvcrm_time_nome, is_blocked")
      .not("cvcrm_corretor_id", "is", null)
      .order("full_name")
      .range(de, de + POR_PAGINA - 1);
    if (error) throw error;
    for (const p of (data ?? []) as { full_name: string; cvcrm_corretor_id: string; cvcrm_time_nome: string | null; is_blocked: boolean | null }[]) {
      const id = String(p.cvcrm_corretor_id ?? "").trim();
      if (!id || !p.full_name) continue;
      const detalhe = [p.cvcrm_time_nome, p.is_blocked ? "acesso bloqueado" : null].filter(Boolean).join(" · ");
      pessoas.push({ tipo: "corretor", id_cv: id, nome: p.full_name, rotulo: `Corretor com acesso${detalhe ? ` · ${detalhe}` : ""}` });
    }
    if (!data || data.length < POR_PAGINA) break;
  }

  // Gerentes vêm da Gestão de Times do CV. Se a leitura falhar (sem permissão), segue só com os corretores.
  try {
    pessoas.push(...await listarGerentesDoPainel());
  } catch {
    /* sem permissão ou sem a tabela */
  }

  return pessoas;
}

/** Gerentes detectados na Gestão de Times do CV (leitura exige a permissão de sincronização). */
export async function listarGerentesDoPainel(): Promise<PessoaDoPainel[]> {
  const { data, error } = await db.from("cvcrm_gerentes_detectados").select("idusuario, nome, time_nome, situacao").neq("situacao", "ignorado");
  if (error) throw error;
  const porId = new Map<string, { nome: string; times: string[] }>();
  for (const g of (data ?? []) as { idusuario: string; nome: string; time_nome: string | null }[]) {
    const id = String(g.idusuario ?? "").trim();
    if (!id || !g.nome) continue;
    const atual = porId.get(id) ?? { nome: g.nome, times: [] };
    if (g.time_nome && !atual.times.includes(g.time_nome)) atual.times.push(g.time_nome);
    porId.set(id, atual);
  }
  return [...porId].map(([id, g]) => ({ tipo: "usuario" as const, id_cv: id, nome: g.nome, rotulo: `Gerente${g.times.length ? ` · ${g.times.join(", ")}` : ""}` }));
}

/** Cria como beneficiários as pessoas informadas. Nunca altera quem já existe, então Pix e banco ficam intactos. */
export async function trazerDoPainel(pessoas: PessoaDoPainel[]): Promise<number> {
  const linhas = pessoas.map((p) => ({ tipo: p.tipo, id_cv: p.id_cv, nome: p.nome, ativo: true }));
  for (let i = 0; i < linhas.length; i += 400) {
    const { error } = await banco.from("beneficiarios").upsert(linhas.slice(i, i + 400), { onConflict: "tipo,id_cv" });
    if (error) throw error;
  }
  return linhas.length;
}

export type StatusPagamento = { pronto: boolean; faltando: string[] };

/** O que falta para pagar o beneficiário: Pix (ou conta) e código do credor no Sienge. */
export function statusPagamento(b: Pick<Beneficiario, "pix" | "banco" | "conta" | "codigo_sienge"> | null | undefined): StatusPagamento {
  if (!b) return { pronto: false, faltando: ["não é beneficiário"] };
  const faltando: string[] = [];
  if (!b.pix && !(b.banco && b.conta)) faltando.push("Pix ou conta");
  if (!b.codigo_sienge) faltando.push("código do Sienge");
  return { pronto: faltando.length === 0, faltando };
}

