import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { enviarEmail } from "../_shared/graph.ts";
import { montarAssuntoAprovacao, montarCorpoAprovacao } from "../_shared/emailAprovacao.ts";

// Chamada pelo gatilho trg_notifica_aprovadores (pg_net), nunca pelo navegador.
// Envia os avisos que o gatilho deixou 'pendente' para uma simulação e marca cada
// um como 'enviado' ou 'falhou'. Sem o segredo configurado, recusa tudo: não há
// modo aberto.

const APP_PUBLIC_URL = Deno.env.get("APP_PUBLIC_URL") ?? "https://simulador-dommaincs-projects.vercel.app";
const LINK_APROVACOES = `${APP_PUBLIC_URL}/dashboard/aprovacoes`;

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
    .select("id, destinatario, tipo, usuario_id")
    .eq("simulacao_id", simulacaoId)
    .eq("status", "pendente");
  if (erroPendentes) {
    console.error("[notificar-aprovadores] erro ao ler pendentes:", erroPendentes.message);
    return json({ error: "Erro ao ler os avisos" }, 500);
  }
  if (!pendentes || pendentes.length === 0) {
    return json({ enviados: 0, falhas: 0 });
  }

  const { data: simulacao, error: erroSim } = await sb
    .from("simulacoes")
    .select("cliente_nome, empreendimento, valor_venda, dados_completos, user_id")
    .eq("id", simulacaoId)
    .maybeSingle();
  if (erroSim || !simulacao) {
    console.error("[notificar-aprovadores] simulação não encontrada:", erroSim?.message);
    return json({ error: "Simulação não encontrada" }, 404);
  }

  const { data: autor } = await sb
    .from("profiles")
    .select("full_name, email")
    .eq("user_id", simulacao.user_id)
    .maybeSingle();

  const dados = simulacao.dados_completos ?? {};
  const clientes: { monthly_income?: number }[] = Array.isArray(dados.clients) ? dados.clients : [];
  const rendaFamiliar = clientes.reduce((s, c) => s + (Number(c.monthly_income) || 0), 0);
  const unidade = [dados.property?.block, dados.property?.unit].filter(Boolean).join(" · ") || null;
  const enviadoEm = new Date();

  let enviados = 0;
  let falhas = 0;

  for (const aviso of pendentes) {
    const reenvio = aviso.tipo === "reenvio";
    try {
      await enviarEmail({
        paraEmail: aviso.destinatario,
        assunto: montarAssuntoAprovacao(simulacao.cliente_nome ?? "Sem cliente", reenvio),
        corpoHtml: montarCorpoAprovacao({
          corretorNome: autor?.full_name || autor?.email || "Corretor",
          clienteNome: simulacao.cliente_nome ?? "Sem cliente",
          empreendimento: simulacao.empreendimento,
          unidade,
          valorVenda: simulacao.valor_venda ?? null,
          rendaFamiliar,
          enviadoEm,
        }, LINK_APROVACOES, reenvio),
      });
      await sb.from("notificacoes_email")
        .update({ status: "enviado", enviado_em: new Date().toISOString(), erro: null })
        .eq("id", aviso.id);
      enviados++;
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).slice(0, 300);
      console.error("[notificar-aprovadores] falha ao enviar:", msg);
      await sb.from("notificacoes_email").update({ status: "falhou", erro: msg }).eq("id", aviso.id);
      falhas++;
    }
  }

  return json({ enviados, falhas });
});
