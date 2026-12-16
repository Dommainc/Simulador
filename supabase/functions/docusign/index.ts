import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { configDoAmbiente, criarClienteDocusign } from "../_shared/docusign.ts";
import { anexarNoCvSeAssinado } from "../_shared/assinaturaCv.ts";
import { configCvDoAmbiente } from "../_shared/cvdocumento.ts";
import {
  STATUS_QUE_BLOQUEIAM,
  exigirAprovada,
  montarEnvioDoBanco,
  nomeDeArquivoSeguro,
  validarPdfBase64,
} from "../_shared/assinaturaServidor.ts";

// Assinatura eletrônica da intenção de compra (DocuSign).
//
// Chamada pelo navegador com o login do usuário (verify_jwt ligado). Ações: enviar, atualizar,
// anular e baixar. O andamento fica em `assinaturas_simulacao`, que só esta função e a
// `docusign-aviso` gravam. Quando todos assinam, o PDF vai para o pré-cadastro no CV.
//
// Só funciona com ASSINATURA_LIGADA=true. Sem isso responde 503 e não toca no DocuSign:
// publicar a função não liga nada sozinho.

const DEFAULT_ALLOWED_ORIGINS = [
  "https://simulador-domma.vercel.app",
  "https://simulador-pi-seven.vercel.app",
  "http://localhost:5173",
  "http://localhost:8080",
];
const ALLOWED_ORIGINS = Array.from(
  new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    ...(Deno.env.get("ALLOWED_ORIGIN") ?? "").split(",").map((o) => o.trim()).filter(Boolean),
  ]),
);
// Deploys do time no Vercel (mesmo padrão das funções do CV).
const isVercelDoTime = (o: string) => /^https:\/\/simulador[a-z0-9-]*-dommaincs-projects\.vercel\.app$/i.test(o);
const origemPermitida = (o: string) => !o || ALLOWED_ORIGINS.includes(o) || isVercelDoTime(o);

const cors = (origem: string) => ({
  "Access-Control-Allow-Origin": origemPermitida(origem) ? origem || "*" : "",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class ErroDeNegocio extends Error {
  constructor(public status: number, mensagem: string) {
    super(mensagem);
  }
}

serve(async (req) => {
  const origem = req.headers.get("origin") ?? "";
  const cabecalhos = cors(origem);
  const json = (corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...cabecalhos, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cabecalhos });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  if (!origemPermitida(origem)) return json({ erro: "Origem não permitida." }, 403);

  try {
    if (Deno.env.get("ASSINATURA_LIGADA") !== "true") {
      throw new ErroDeNegocio(503, "A assinatura eletrônica ainda não foi liberada.");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const servico = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Quem pede: o token do login. O cliente "do usuário" respeita a RLS (o que ele enxerga).
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: sessao, error: erroSessao } = await servico.auth.getUser(token);
    if (erroSessao || !sessao.user) throw new ErroDeNegocio(401, "Sessão inválida. Entre de novo.");
    const usuarioId = sessao.user.id;
    const doUsuario = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    let corpo: Record<string, unknown>;
    try {
      corpo = (await req.json()) as Record<string, unknown>;
    } catch {
      throw new ErroDeNegocio(400, "JSON inválido.");
    }
    const acao = String(corpo.acao ?? "");
    const simulacaoId = String(corpo.simulacaoId ?? "");
    if (!UUID.test(simulacaoId)) throw new ErroDeNegocio(400, "simulacaoId inválido.");

    // Ver a simulação (RLS) vale para acompanhar e baixar; enviar e anular exigem poder editá-la.
    const { data: visivel } = await doUsuario.from("simulacoes").select("id").eq("id", simulacaoId).maybeSingle();
    if (!visivel) throw new ErroDeNegocio(404, "Simulação não encontrada.");

    const exigirGestao = async () => {
      const { data: pode, error } = await servico.rpc("pode_gerir_simulacao", {
        _usuario: usuarioId,
        _simulacao: simulacaoId,
      });
      if (error) throw new Error("Não foi possível conferir a permissão.");
      if (pode !== true) throw new ErroDeNegocio(403, "Você não tem permissão para esta ação nesta simulação.");
    };

    const ultimaAssinatura = async () => {
      const { data } = await servico
        .from("assinaturas_simulacao")
        .select("id, envelope_id, status, signatarios, enviado_em, atualizado_em")
        .eq("simulacao_id", simulacaoId)
        .order("enviado_em", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data;
    };

    const paraTela = (r: { envelope_id: string; status: string; signatarios: unknown; enviado_em: string }) => ({
      envelopeId: r.envelope_id,
      status: r.status,
      signatarios: r.signatarios,
      enviadoEm: r.enviado_em,
    });

    const docusign = () => criarClienteDocusign(configDoAmbiente(Deno.env.toObject()));

    if (acao === "enviar") {
      await exigirGestao();

      const { data: simulacao } = await servico
        .from("simulacoes")
        .select("status, dados_completos")
        .eq("id", simulacaoId)
        .maybeSingle();
      if (!simulacao) throw new ErroDeNegocio(404, "Simulação não encontrada.");
      try {
        exigirAprovada(simulacao.status);
      } catch (e) {
        throw new ErroDeNegocio(409, (e as Error).message);
      }

      let envio;
      try {
        envio = montarEnvioDoBanco(simulacao.dados_completos);
        validarPdfBase64(corpo.pdfBase64);
      } catch (e) {
        throw new ErroDeNegocio(400, (e as Error).message);
      }

      const atual = await ultimaAssinatura();
      if (atual && STATUS_QUE_BLOQUEIAM.includes(atual.status)) {
        throw new ErroDeNegocio(409, "Esta simulação já tem uma assinatura em andamento ou concluída.");
      }

      const cliente = docusign();
      const criado = await cliente.criarEnvelope({
        pdfBase64: String(corpo.pdfBase64),
        nomeArquivo: nomeDeArquivoSeguro(corpo.nomeArquivo),
        assunto: envio.assunto,
        corpo: envio.corpo,
        signatarios: envio.signatarios,
        marcadoresAssinatura: envio.marcadoresAssinatura,
        marcadoresTermo: envio.marcadoresTermo,
        // Só com o anexo no CV ligado: é para ele que o aviso de conclusão serve.
        ...(configCvDoAmbiente(Deno.env.toObject()) ? { avisoUrl: `${supabaseUrl}/functions/v1/docusign-aviso` } : {}),
      });

      const signatarios = envio.signatarios.map((s, i) => ({
        ordem: i + 1,
        nome: s.nome,
        email: s.email,
        status: i === 0 ? "enviado" : "aguardando",
        assinadoEm: null,
      }));
      const { data: gravado, error: erroGravar } = await servico
        .from("assinaturas_simulacao")
        .insert({
          simulacao_id: simulacaoId,
          envelope_id: criado.envelopeId,
          status: criado.status,
          signatarios,
          enviado_por: usuarioId,
        })
        .select("envelope_id, status, signatarios, enviado_em")
        .single();
      if (erroGravar || !gravado) {
        // Dois envios ao mesmo tempo, ou falha ao gravar: desfaz o envelope para não ficar um
        // envio no DocuSign que o sistema não conhece.
        try {
          await cliente.anularEnvelope(criado.envelopeId, "Envio desfeito: falha ao registrar");
        } catch {
          console.error("[docusign] não foi possível anular o envelope órfão", criado.envelopeId);
        }
        throw new ErroDeNegocio(409, "Não foi possível registrar o envio. Tente de novo.");
      }
      console.log("[docusign] enviado", { simulacaoId, signatarios: signatarios.length });
      return json(paraTela(gravado));
    }

    if (acao === "atualizar" || acao === "anular" || acao === "baixar") {
      if (acao === "anular") await exigirGestao();
      const registro = await ultimaAssinatura();
      if (!registro) throw new ErroDeNegocio(404, "Esta simulação não tem envio para assinatura.");
      const cliente = docusign();

      if (acao === "baixar") {
        if (registro.status !== "assinado") {
          throw new ErroDeNegocio(409, "O PDF assinado só fica disponível quando todos assinarem.");
        }
        const pdf = await cliente.baixarAssinado(registro.envelope_id);
        return new Response(pdf, {
          status: 200,
          headers: { ...cabecalhos, "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="intencao-assinada.pdf"' },
        });
      }

      if (acao === "anular") {
        if (!STATUS_QUE_BLOQUEIAM.includes(registro.status) || registro.status === "assinado") {
          throw new ErroDeNegocio(409, "Não há envio em andamento para anular.");
        }
        await cliente.anularEnvelope(registro.envelope_id, "Envio anulado pelo usuário");
        const { data } = await servico
          .from("assinaturas_simulacao")
          .update({ status: "anulado", atualizado_em: new Date().toISOString() })
          .eq("id", registro.id)
          .select("envelope_id, status, signatarios, enviado_em")
          .single();
        return json(paraTela(data ?? { ...registro, status: "anulado", enviado_em: registro.enviado_em }));
      }

      // Envelope concluído: anexa no CV (uma vez só) e conta para a tela como ficou. Cobre o
      // caso em que o aviso do DocuSign não chegou, e serve de nova tentativa se o CV falhou.
      const comCv = async (linha: Parameters<typeof paraTela>[0]) => {
        if (linha.status !== "assinado") return paraTela(linha);
        const cv = await anexarNoCvSeAssinado({
          env: Deno.env.toObject(),
          servico,
          simulacaoId,
          registroId: registro.id,
          envelopeId: registro.envelope_id,
          baixarAssinado: cliente.baixarAssinado,
        });
        return { ...paraTela(linha), ...(cv ? { cv } : {}) };
      };

      // atualizar. Vários usuários com a tela aberta (e cliques repetidos) não podem martelar o
      // DocuSign: dentro de 1 minuto da última consulta, devolve o que já está gravado.
      const consultadoHaPouco = Date.now() - new Date(registro.atualizado_em).getTime() < 60_000;
      if (consultadoHaPouco || !STATUS_QUE_BLOQUEIAM.includes(registro.status) || registro.status === "assinado") {
        return json(await comCv(registro));
      }
      const consulta = await cliente.consultarEnvelope(registro.envelope_id);
      const { data } = await servico
        .from("assinaturas_simulacao")
        .update({ status: consulta.status, signatarios: consulta.signatarios, atualizado_em: new Date().toISOString() })
        .eq("id", registro.id)
        .select("envelope_id, status, signatarios, enviado_em")
        .single();
      return json(
        await comCv(data ?? { envelope_id: registro.envelope_id, status: consulta.status, signatarios: consulta.signatarios, enviado_em: registro.enviado_em }),
      );
    }

    throw new ErroDeNegocio(400, "Ação desconhecida.");
  } catch (e) {
    if (e instanceof ErroDeNegocio) return json({ erro: e.message }, e.status);
    // Erro do DocuSign ou interno: a mensagem do DocuSign já é legível; o resto não vaza detalhe.
    const mensagem = (e as Error).message ?? "";
    console.error("[docusign] erro:", mensagem);
    // Configuração incompleta lista nomes de variáveis: isso fica só no log.
    if (/^Configuração do DocuSign/i.test(mensagem)) {
      return json({ erro: "A integração com o DocuSign não está configurada." }, 503);
    }
    const doDocusign = /DocuSign|consentimento/i.test(mensagem);
    return json({ erro: doDocusign ? mensagem : "Erro interno na assinatura." }, 502);
  }
});
