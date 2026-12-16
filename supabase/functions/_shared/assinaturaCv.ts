// Liga o envio ao CV (cvdocumento.ts) ao banco e ao DocuSign. Usado pelas funções `docusign`
// (quando a tela consulta o andamento) e `docusign-aviso` (quando o DocuSign avisa).

import { anexarAssinadoNoCv, configCvDoAmbiente, type SituacaoCv } from "./cvdocumento.ts";

// Cliente do Supabase com a chave de serviço. Sem o tipo para não importar por URL aqui.
// deno-lint-ignore no-explicit-any
type Servico = any;

const RESERVA_VENCE_EM_MS = 5 * 60_000;

/**
 * Anexa o PDF assinado no pré-cadastro, se o recurso estiver ligado e ainda não tiver sido
 * anexado. Devolve a situação para a tela, ou null quando o recurso está desligado.
 */
export async function anexarNoCvSeAssinado(args: {
  env: Record<string, string | undefined>;
  servico: Servico;
  simulacaoId: string;
  registroId: string;
  envelopeId: string;
  baixarAssinado: (envelopeId: string) => Promise<Uint8Array>;
}): Promise<SituacaoCv | null> {
  const config = configCvDoAmbiente(args.env);
  if (!config) return null;
  const { servico, registroId } = args;
  const tabela = () => servico.from("assinaturas_simulacao");

  const { data: linha, error } = await tabela()
    .select("cv_precadastro_id, cv_enviado_em, cv_erro")
    .eq("id", registroId)
    .maybeSingle();
  if (error || !linha) {
    console.error("[assinatura-cv] não foi possível ler a situação do envio", error?.message);
    return null;
  }

  const situacao = await anexarAssinadoNoCv(
    { precadastroId: linha.cv_precadastro_id, enviadoEm: linha.cv_enviado_em, erro: linha.cv_erro },
    config,
    {
      async reservar() {
        const limite = new Date(Date.now() - RESERVA_VENCE_EM_MS).toISOString();
        const { data } = await tabela()
          .update({ cv_reservado_em: new Date().toISOString() })
          .eq("id", registroId)
          .is("cv_enviado_em", null)
          .or(`cv_reservado_em.is.null,cv_reservado_em.lt.${limite}`)
          .select("id");
        return !!data?.length;
      },
      async precadastroId() {
        const { data } = await servico
          .from("simulacoes")
          .select("dados_completos")
          .eq("id", args.simulacaoId)
          .maybeSingle();
        return data?.dados_completos?.precadastro_id ?? null;
      },
      baixarPdf: () => args.baixarAssinado(args.envelopeId),
      async concluir(precadastroId, quando) {
        const { error: erroGravar } = await tabela()
          .update({ cv_precadastro_id: precadastroId, cv_enviado_em: quando, cv_erro: null })
          .eq("id", registroId);
        if (erroGravar) console.error("[assinatura-cv] anexado no CV, mas não gravou", erroGravar.message);
      },
      async falhar(mensagem) {
        await tabela().update({ cv_erro: mensagem, cv_reservado_em: null }).eq("id", registroId);
      },
    },
  );
  if (situacao.erro) console.error("[assinatura-cv] erro:", situacao.erro, { simulacaoId: args.simulacaoId });
  return situacao;
}
