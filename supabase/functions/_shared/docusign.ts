// Cliente do DocuSign (eSignature REST API v2.1).
//
// Usa só `fetch` e `node:crypto`, então roda no Deno (funções do Supabase), no Node
// (executor local e testes) sem dependências. A chave privada e as demais credenciais
// vêm do ambiente (DOCUSIGN_*): nada fica no código.
import { createSign } from "node:crypto";

export interface DocusignConfig {
  /** account-d.docusign.com (sandbox) ou account.docusign.com (produção). */
  authServer: string;
  /** https://demo.docusign.net (sandbox) ou o base URI da conta em produção. */
  baseUri: string;
  accountId: string;
  /** GUID do usuário que o sistema representa (impersonação). */
  userId: string;
  integrationKey: string;
  /** Chave RSA privada em PEM, com quebras de linha reais. */
  privateKey: string;
  /**
   * Marca da conta (Brand) com a logo da DOMMA. O corpo do e-mail da DocuSign é texto puro,
   * então a logo aparece no cabeçalho do e-mail e na página de assinatura só por esta marca.
   * Opcional: sem ela, o envelope usa a marca padrão da conta.
   */
  brandId?: string | null;
}

type FetchLike = typeof fetch;

// Corpo JSON do DocuSign: o formato é da API deles, não validamos campo a campo.
// deno-lint-ignore no-explicit-any
type Json = Record<string, any>;

export interface SignatarioEnvelope {
  nome: string;
  email: string;
}

export interface DadosEnvelope {
  pdfBase64: string;
  nomeArquivo: string;
  assunto: string;
  corpo: string;
  /** Na ordem de assinatura: o primeiro assina primeiro. */
  signatarios: SignatarioEnvelope[];
  /** Um marcador por signatário (mesma ordem), onde o campo de assinatura é posto. */
  marcadoresAssinatura: string[];
  /** Marcadores extras por signatário (ex.: termo da Venda Futura). Vazio ou um por signatário. */
  marcadoresTermo: string[];
  /** Validade do envelope. Padrão: 30 dias. */
  expiraEmDias?: number;
  /** Onde o DocuSign avisa que o envelope foi concluído (e insiste se a resposta for erro). */
  avisoUrl?: string;
}

export type StatusEnvelope = "enviado" | "em_assinatura" | "assinado" | "recusado" | "anulado" | "falhou";
export type StatusSignatario = "aguardando" | "enviado" | "em_assinatura" | "assinado" | "recusado" | "falhou";

export interface SignatarioStatus {
  ordem: number;
  nome: string;
  email: string;
  status: StatusSignatario;
  assinadoEm: string | null;
}

export interface EnvelopeStatus {
  envelopeId: string;
  status: StatusEnvelope;
  signatarios: SignatarioStatus[];
}

/** Lê as variáveis DOCUSIGN_* e devolve a configuração. Diz qual falta, sem mostrar valores. */
export function configDoAmbiente(env: Record<string, string | undefined>): DocusignConfig {
  const obrigatorias = [
    "DOCUSIGN_AUTH_SERVER",
    "DOCUSIGN_BASE_URI",
    "DOCUSIGN_ACCOUNT_ID",
    "DOCUSIGN_USER_ID",
    "DOCUSIGN_INTEGRATION_KEY",
    "DOCUSIGN_PRIVATE_KEY",
  ];
  const faltando = obrigatorias.filter((n) => !env[n]?.trim());
  if (faltando.length > 0) {
    throw new Error(`Configuração do DocuSign incompleta. Faltam: ${faltando.join(", ")}.`);
  }
  return {
    authServer: env.DOCUSIGN_AUTH_SERVER!.trim(),
    baseUri: env.DOCUSIGN_BASE_URI!.trim().replace(/\/+$/, ""),
    accountId: env.DOCUSIGN_ACCOUNT_ID!.trim(),
    userId: env.DOCUSIGN_USER_ID!.trim(),
    integrationKey: env.DOCUSIGN_INTEGRATION_KEY!.trim(),
    // No .env a chave fica em uma linha, com \n literal no lugar das quebras.
    privateKey: env.DOCUSIGN_PRIVATE_KEY!.trim().replace(/\\n/g, "\n"),
    brandId: env.DOCUSIGN_BRAND_ID?.trim() || null,
  };
}

export function traduzirStatusEnvelope(status: string): StatusEnvelope {
  switch (status) {
    case "created":
    case "sent":
      return "enviado";
    case "delivered":
      return "em_assinatura";
    case "completed":
      return "assinado";
    case "declined":
      return "recusado";
    case "voided":
      return "anulado";
    default:
      return "falhou";
  }
}

export function traduzirStatusSignatario(status: string): StatusSignatario {
  switch (status) {
    case "created":
      return "aguardando";
    case "sent":
      return "enviado";
    case "delivered":
      return "em_assinatura";
    case "completed":
    case "signed":
      return "assinado";
    case "declined":
      return "recusado";
    default:
      return "falhou";
  }
}

const base64url = (texto: string): string =>
  btoa(unescape(encodeURIComponent(texto))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

const doBase64ParaUrl = (b64: string): string => b64.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** Mensagem legível a partir do corpo de erro do DocuSign. */
async function erroDoDocusign(res: Response): Promise<Error> {
  let detalhe = "";
  try {
    const corpo = (await res.json()) as Json;
    const codigo = corpo?.errorCode ?? corpo?.error;
    const mensagem = corpo?.message ?? corpo?.error_description;
    detalhe = [codigo, mensagem].filter(Boolean).join(": ");
  } catch {
    // corpo sem JSON: só o status
  }
  return new Error(`DocuSign recusou a chamada (HTTP ${res.status})${detalhe ? `: ${detalhe}` : ""}`);
}

export function criarClienteDocusign(config: DocusignConfig, fetchImpl: FetchLike = fetch) {
  let token: { valor: string; expiraEm: number } | null = null;
  const api = `${config.baseUri}/restapi/v2.1/accounts/${config.accountId}`;

  function montarJwt(): string {
    const agora = Math.floor(Date.now() / 1000);
    const cabecalho = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const carga = base64url(
      JSON.stringify({
        iss: config.integrationKey,
        sub: config.userId,
        aud: config.authServer,
        iat: agora,
        exp: agora + 3600,
        scope: "signature impersonation",
      }),
    );
    const assinatura = createSign("RSA-SHA256").update(`${cabecalho}.${carga}`).sign(config.privateKey, "base64");
    return `${cabecalho}.${carga}.${doBase64ParaUrl(assinatura)}`;
  }

  async function obterToken(): Promise<string> {
    // Reaproveita o token até 1 minuto antes de vencer.
    if (token && token.expiraEm - 60_000 > Date.now()) return token.valor;

    const res = await fetchImpl(`https://${config.authServer}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: montarJwt(),
      }).toString(),
    });

    if (!res.ok) {
      let codigo = "";
      let descricao = "";
      try {
        const corpoErro = (await res.json()) as Json;
        codigo = corpoErro?.error ?? "";
        descricao = corpoErro?.error_description ?? "";
      } catch {
        // sem corpo
      }
      if (codigo === "consent_required") {
        throw new Error(
          "O DocuSign pede o consentimento do usuário. Abra a URL de consentimento com o usuário da integração e clique em Allow.",
        );
      }
      // O error_description diz a causa (ex.: no_valid_keys_or_signatures, user_not_found).
      const detalhe = [codigo, descricao].filter(Boolean).join(" / ");
      throw new Error(`Não foi possível autenticar no DocuSign (HTTP ${res.status}${detalhe ? `: ${detalhe}` : ""}).`);
    }

    const corpo = (await res.json()) as Json;
    token = { valor: corpo.access_token, expiraEm: Date.now() + (corpo.expires_in ?? 3600) * 1000 };
    return token.valor;
  }

  async function chamar(caminho: string, init: RequestInit = {}): Promise<Response> {
    const t = await obterToken();
    const res = await fetchImpl(`${api}${caminho}`, {
      ...init,
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
    if (!res.ok) throw await erroDoDocusign(res);
    return res;
  }

  async function criarEnvelope(dados: DadosEnvelope): Promise<{ envelopeId: string; status: StatusEnvelope }> {
    if (dados.signatarios.length === 0) throw new Error("O envelope precisa de ao menos um signatário.");
    if (dados.marcadoresAssinatura.length !== dados.signatarios.length) {
      throw new Error("É preciso um marcador de assinatura para cada signatário.");
    }
    if (dados.marcadoresTermo.length !== 0 && dados.marcadoresTermo.length !== dados.signatarios.length) {
      throw new Error("É preciso um marcador do termo para cada signatário.");
    }

    const campo = (ancora: string) => ({
      anchorString: ancora,
      anchorUnits: "pixels",
      anchorXOffset: "0",
      anchorYOffset: "-6",
      // Marcador ausente no PDF deve falhar, não gerar envelope sem campo de assinatura.
      anchorIgnoreIfNotPresent: "false",
      documentId: "1",
    });

    const envelope = {
      emailSubject: dados.assunto,
      emailBlurb: dados.corpo,
      ...(config.brandId ? { brandId: config.brandId } : {}),
      status: "sent",
      ...(dados.avisoUrl
        ? {
            eventNotification: {
              url: dados.avisoUrl,
              requireAcknowledgment: "true",
              loggingEnabled: "true",
              deliveryMode: "SIM",
              events: ["envelope-completed"],
              eventData: { version: "restv2.1", format: "json" },
            },
          }
        : {}),
      documents: [
        { documentBase64: dados.pdfBase64, name: dados.nomeArquivo, fileExtension: "pdf", documentId: "1" },
      ],
      recipients: {
        signers: dados.signatarios.map((s, i) => ({
          name: s.nome,
          email: s.email,
          recipientId: String(i + 1),
          routingOrder: String(i + 1),
          tabs: {
            signHereTabs: [
              campo(dados.marcadoresAssinatura[i]),
              ...(dados.marcadoresTermo.length > 0 ? [campo(dados.marcadoresTermo[i])] : []),
            ],
          },
        })),
      },
      notification: {
        useAccountDefaults: "false",
        expirations: { expireEnabled: "true", expireAfter: String(dados.expiraEmDias ?? 30), expireWarn: "3" },
      },
    };

    const res = await chamar("/envelopes", { method: "POST", body: JSON.stringify(envelope) });
    const corpo = (await res.json()) as Json;
    return { envelopeId: corpo.envelopeId, status: traduzirStatusEnvelope(corpo.status) };
  }

  async function consultarEnvelope(envelopeId: string): Promise<EnvelopeStatus> {
    const res = await chamar(`/envelopes/${encodeURIComponent(envelopeId)}?include=recipients`);
    const corpo = (await res.json()) as Json;
    const signatarios: SignatarioStatus[] = (corpo.recipients?.signers ?? [])
      .map((s: Record<string, string>) => ({
        ordem: Number(s.routingOrder),
        nome: s.name,
        email: s.email,
        status: traduzirStatusSignatario(s.status),
        assinadoEm: s.signedDateTime ?? null,
      }))
      .sort((a: SignatarioStatus, b: SignatarioStatus) => a.ordem - b.ordem);
    return { envelopeId: corpo.envelopeId ?? envelopeId, status: traduzirStatusEnvelope(corpo.status), signatarios };
  }

  async function baixarAssinado(envelopeId: string): Promise<Uint8Array> {
    const res = await chamar(`/envelopes/${encodeURIComponent(envelopeId)}/documents/combined`, {
      headers: { Accept: "application/pdf" },
    });
    return new Uint8Array(await res.arrayBuffer());
  }

  async function anularEnvelope(envelopeId: string, motivo: string): Promise<void> {
    await chamar(`/envelopes/${encodeURIComponent(envelopeId)}`, {
      method: "PUT",
      body: JSON.stringify({ status: "voided", voidedReason: motivo }),
    });
  }

  return { obterToken, criarEnvelope, consultarEnvelope, baixarAssinado, anularEnvelope };
}
