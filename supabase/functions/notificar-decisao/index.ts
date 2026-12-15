import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { enviarEmail } from "../_shared/graph.ts";
import { montarAssuntoDecisao, montarCorpoDecisao, type Decisao } from "../_shared/emailDecisao.ts";

// Chamada pelo gatilho trg_notifica_decisao (pg_net), nunca pelo navegador.
// Envia os avisos de aprovação/reprovação que o gatilho deixou 'pendente' para
// uma simulação e marca cada um como 'enviado' ou 'falhou'. Sem o segredo
// configurado, recusa tudo.

const APP_PUBLIC_URL = Deno.env.get("APP_PUBLIC_URL") ?? "https://simulador-dommaincs-projects.vercel.app";
const LINK_REGISTROS = `${APP_PUBLIC_URL}/dashboard`;

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const segredo = Deno.env.get("NOTIFICACAO_SECRET") ?? "";
  const recebido = req.headers.get("x-notificacao-secret") ?? "";
  if (!segredo || recebido !== segredo) {
    return json({ error: "Unauthorized" }, 401);
  }

  let simulacaoId: string;
  try {
    const body = await req.json();
    simulacaoId = String(body?.simulacao_id ?? "");
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  if (!/^[0-9a-f-]{36}$/i.test(simulacaoId)) {
    return json({ error: "simulacao_id inválido" }, 400);
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: pendentes, error: erroPendentes } = await sb
    .from("notificacoes_email")
    .select("id, destinatario, tipo, decidido_por, criado_em")
    .eq("simulacao_id", simulacaoId)
    .eq("status", "pendente")
    .in("tipo", ["aprovada", "rejeitada"]);
  if (erroPendentes) {
    console.error("[notificar-decisao] erro ao ler pendentes:", erroPendentes.message);
    return json({ error: "Erro ao ler os avisos" }, 500);
  }
  if (!pendentes || pendentes.length === 0) {
    return json({ enviados: 0, falhas: 0 });
  }

  const { data: simulacao, error: erroSim } = await sb
    .from("simulacoes")
    .select("cliente_nome, empreendimento, valor_venda, motivo_rejeicao, dados_completos")
    .eq("id", simulacaoId)
    .maybeSingle();
  if (erroSim || !simulacao) {
    console.error("[notificar-decisao] simulação não encontrada:", erroSim?.message);
    return json({ error: "Simulação não encontrada" }, 404);
  }

  const idsDecisores = [...new Set(pendentes.map((p) => p.decidido_por).filter(Boolean))];
  const nomes: Record<string, string> = {};
  if (idsDecisores.length > 0) {
    const { data: perfis } = await sb.from("profiles").select("user_id, full_name, email").in("user_id", idsDecisores);
    (perfis ?? []).forEach((p) => { nomes[p.user_id] = p.full_name || p.email || ""; });
  }

  const dados = simulacao.dados_completos ?? {};
  const unidade = [dados.property?.block, dados.property?.unit].filter(Boolean).join(" · ") || null;

  let enviados = 0;
  let falhas = 0;

  for (const aviso of pendentes) {
    const decisao = aviso.tipo as Decisao;
    const cliente = simulacao.cliente_nome ?? "Sem cliente";
    try {
      await enviarEmail({
        paraEmail: aviso.destinatario,
        assunto: montarAssuntoDecisao(decisao, cliente),
        corpoHtml: montarCorpoDecisao({
          decisao,
          clienteNome: cliente,
          empreendimento: simulacao.empreendimento,
          unidade,
          valorVenda: simulacao.valor_venda ?? null,
          decididoPor: aviso.decidido_por ? nomes[aviso.decidido_por] || null : null,
          decididoEm: new Date(aviso.criado_em),
          motivo: decisao === "rejeitada" ? simulacao.motivo_rejeicao : null,
        }, LINK_REGISTROS),
      });
      await sb.from("notificacoes_email")
        .update({ status: "enviado", enviado_em: new Date().toISOString(), erro: null })
        .eq("id", aviso.id);
      enviados++;
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).slice(0, 300);
      console.error("[notificar-decisao] falha ao enviar:", msg);
      await sb.from("notificacoes_email").update({ status: "falhou", erro: msg }).eq("id", aviso.id);
      falhas++;
    }
  }

  return json({ enviados, falhas });
});
