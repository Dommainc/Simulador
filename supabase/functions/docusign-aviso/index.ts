import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { configDoAmbiente, criarClienteDocusign } from "../_shared/docusign.ts";
import { anexarNoCvSeAssinado } from "../_shared/assinaturaCv.ts";

// Aviso do DocuSign de que um envelope terminou (eventNotification). Sem login: verify_jwt
// desligado. Por isso NADA do corpo é levado em conta além do id do envelope: o envelope tem
// de ser um que o sistema enviou, e o status é conferido no próprio DocuSign.
//
// Responder com erro faz o DocuSign tentar de novo, o que cobre o CV fora do ar.

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const responder = (status: number) => new Response(null, { status });

serve(async (req) => {
  if (req.method !== "POST") return responder(405);
  if (Deno.env.get("ASSINATURA_LIGADA") !== "true") return responder(503);

  let envelopeId = "";
  try {
    const corpo = await req.json();
    envelopeId = String(corpo?.data?.envelopeId ?? corpo?.envelopeId ?? "");
  } catch {
    return responder(400);
  }
  if (!GUID.test(envelopeId)) return responder(400);

  try {
    const servico = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: registro, error } = await servico
      .from("assinaturas_simulacao")
      .select("id, simulacao_id, envelope_id, status")
      .eq("envelope_id", envelopeId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!registro) return responder(200); // não é nosso: nada a fazer
    if (registro.status === "anulado") return responder(200);

    const env = Deno.env.toObject();
    const cliente = criarClienteDocusign(configDoAmbiente(env));
    let status = registro.status;
    if (status !== "assinado") {
      const consulta = await cliente.consultarEnvelope(envelopeId);
      status = consulta.status;
      const { error: erroGravar } = await servico
        .from("assinaturas_simulacao")
        .update({ status, signatarios: consulta.signatarios, atualizado_em: new Date().toISOString() })
        .eq("id", registro.id);
      if (erroGravar) throw new Error(erroGravar.message);
    }
    if (status !== "assinado") return responder(200);

    const cv = await anexarNoCvSeAssinado({
      env,
      servico,
      simulacaoId: registro.simulacao_id,
      registroId: registro.id,
      envelopeId,
      baixarAssinado: cliente.baixarAssinado,
    });
    return responder(cv?.erro ? 500 : 200);
  } catch (e) {
    console.error("[docusign-aviso] erro:", (e as Error).message);
    return responder(500);
  }
});
