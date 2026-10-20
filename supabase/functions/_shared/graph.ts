// Envio de e-mail via Microsoft Graph (compartilhado)
// ═══════════════════════════════════════════════════════════════════════
//
// O serviço de e-mail embutido do Supabase é limitado por taxa e "não foi
// projetado para uso em produção" (aviso do próprio painel). O e-mail sai pela
// conta Microsoft 365 da empresa, com um app registrado no Azure AD (client
// credentials — sem usuário logado, só o app autenticando como ele mesmo)
// com a permissão de aplicativo Mail.Send.
//
// Usado por admin-users (e-mails de acesso) e notificar-aprovadores.

/** Token de acesso do Graph, via client credentials — expira em ~1h, pedido de novo a cada envio. */
export async function obterTokenGraph(): Promise<string> {
  const tenantId = Deno.env.get("AZURE_TENANT_ID");
  const clientId = Deno.env.get("AZURE_CLIENT_ID");
  const clientSecret = Deno.env.get("AZURE_CLIENT_SECRET");
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error("Envio de e-mail não configurado: faltam as credenciais da Microsoft no servidor.");
  }

  const resposta = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });

  if (!resposta.ok) {
    const corpo = await resposta.text();
    console.error("[graph] falha ao autenticar com a Microsoft:", resposta.status, corpo.slice(0, 300));
    throw new Error("Não foi possível autenticar com a Microsoft para enviar o e-mail.");
  }

  const dados = await resposta.json();
  return dados.access_token as string;
}

/** Manda um e-mail HTML pela caixa configurada em AZURE_SENDER_EMAIL. */
export async function enviarEmail(params: { paraEmail: string; paraNome?: string | null; assunto: string; corpoHtml: string }): Promise<void> {
  const remetente = Deno.env.get("AZURE_SENDER_EMAIL");
  if (!remetente) {
    throw new Error("Envio de e-mail não configurado: falta o remetente no servidor.");
  }

  const token = await obterTokenGraph();
  const resposta = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(remetente)}/sendMail`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        subject: params.assunto,
        body: { contentType: "HTML", content: params.corpoHtml },
        toRecipients: [{
          emailAddress: { address: params.paraEmail, name: params.paraNome ?? undefined },
        }],
      },
      saveToSentItems: false,
    }),
  });

  if (!resposta.ok) {
    const corpo = await resposta.text();
    console.error("[graph] falha ao enviar e-mail pela Microsoft:", resposta.status, corpo.slice(0, 300));
    throw new Error("Não foi possível enviar o e-mail. Tente novamente em instantes.");
  }
}

