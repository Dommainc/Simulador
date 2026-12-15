import { banco as supabase, chamarComissoes } from "@/lib/comissoes/banco";
import { CHAVE_APROVADOR_ADMIN, CHAVE_APROVADOR_BACKOFFICE, type Aprovadores, type PainelAprovacoes } from "./aprovacao";

export const CHAVE_CONSULTA_APROVACOES = ["comissoes-aprovacoes"];

export const listarAprovacoes = () => chamarComissoes<PainelAprovacoes>("/aprovacoes");

export const decidirAprovacao = (osId: string, decisao: "aprovada" | "reprovada", motivo?: string) =>
  chamarComissoes("/aprovar", { osId, decisao, motivo });

export async function salvarAprovadores(a: Aprovadores): Promise<void> {
  const { error } = await supabase.from("configuracoes").upsert([
    { chave: CHAVE_APROVADOR_BACKOFFICE, valor: a.backoffice.trim().toLowerCase() },
    { chave: CHAVE_APROVADOR_ADMIN, valor: a.admin.trim().toLowerCase() },
  ]);
  if (error) throw error;
}
