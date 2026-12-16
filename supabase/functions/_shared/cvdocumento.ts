// Anexa a intenção de compra assinada na pasta de documentos do pré-cadastro (CV CRM).
//
// POST /api/v1/comercial/precadastro/documentos, com os headers email + token e o corpo
// { idprecadastro, idtipo, documento_base64 }. O `idtipo` é o código do tipo de arquivo
// cadastrado no CV: 17 = Intenção de compra. CVCRM_IDTIPO_PROPOSTA_ASSINADA troca o código
// (com 0, desliga o envio).
// Sem dependências de Deno aqui, para os testes rodarem no vitest.

export interface ConfigCvDocumento {
  dominio: string;
  email: string;
  token: string;
  idtipo: number;
}

/** Tipo de arquivo "Intenção de compra" no CV da Domma. */
export const IDTIPO_INTENCAO_DE_COMPRA = 17;

/** null = envio desligado (tipo 0 ou inválido, ou sem acesso ao CV). */
export function configCvDoAmbiente(env: Record<string, string | undefined>): ConfigCvDocumento | null {
  const idtipo = Number(env.CVCRM_IDTIPO_PROPOSTA_ASSINADA?.trim() || IDTIPO_INTENCAO_DE_COMPRA);
  const dominio = (env.CVCRM_DOMAIN ?? "").trim().replace(/\/+$/, "");
  const email = env.CVCRM_EMAIL ?? "";
  const token = env.CVCRM_TOKEN ?? "";
  if (!Number.isInteger(idtipo) || idtipo <= 0 || !dominio || !email || !token) return null;
  return { dominio, email, token, idtipo };
}

export function paraBase64(bytes: Uint8Array): string {
  let binario = "";
  // Em pedaços: passar o arquivo inteiro de uma vez estoura a pilha.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binario);
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export async function enviarDocumentoAoPrecadastro(
  config: ConfigCvDocumento,
  documento: { idprecadastro: number; pdf: Uint8Array },
  fetchImpl: Fetch = fetch,
): Promise<void> {
  const res = await fetchImpl(`${config.dominio}/api/v1/comercial/precadastro/documentos`, {
    method: "POST",
    headers: { email: config.email, token: config.token, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      idprecadastro: documento.idprecadastro,
      idtipo: config.idtipo,
      documento_base64: paraBase64(documento.pdf),
    }),
    signal: AbortSignal.timeout(60_000),
  });

  const texto = await res.text().catch(() => "");
  let corpo: { sucesso?: unknown; error?: unknown } = {};
  try {
    corpo = JSON.parse(texto) ?? {};
  } catch {
    // resposta sem JSON
  }
  // Começo da resposta, sem marcação HTML: é o que diz o motivo.
  const resposta = String(corpo.error ?? texto).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);

  // O CV grava o arquivo e responde HTTP 200 sem o `sucesso: true` da documentação. Por isso
  // vale o status: só é recusa com `error`, `sucesso: false` ou uma página no lugar da resposta.
  // Ler um envio aceito como falha faz o mesmo arquivo ir de novo e ficar duplicado no CV.
  const pagina = /^\s*<(!doctype|html)/i.test(texto);
  if (!res.ok || corpo.error || String(corpo.sucesso) === "false" || pagina) {
    throw new Error(`O CV recusou o documento (HTTP ${res.status})${resposta ? `: ${resposta}` : ""}`);
  }
  if (corpo.sucesso !== true) console.log("[assinatura-cv] CV aceitou sem `sucesso: true`:", res.status, resposta);
}

export interface SituacaoCv {
  precadastroId: string | null;
  enviadoEm: string | null;
  erro: string | null;
}

export interface RepositorioEnvioCv {
  /** Marca que este envio começou. false = outro pedido já está enviando ou já enviou. */
  reservar(): Promise<boolean>;
  precadastroId(): Promise<string | null>;
  baixarPdf(): Promise<Uint8Array>;
  concluir(precadastroId: string, quando: string): Promise<void>;
  /** Grava o motivo e libera a reserva, para a próxima tentativa. */
  falhar(mensagem: string): Promise<void>;
}

/** Envia o PDF assinado uma única vez. Nunca lança: a falha volta em `erro`. */
export async function anexarAssinadoNoCv(
  atual: SituacaoCv,
  config: ConfigCvDocumento,
  repo: RepositorioEnvioCv,
  fetchImpl: Fetch = fetch,
): Promise<SituacaoCv> {
  if (atual.enviadoEm) return atual;
  if (!(await repo.reservar())) return atual;

  let precadastroId: string | null = null;
  try {
    precadastroId = String((await repo.precadastroId()) ?? "").trim() || null;
    if (!precadastroId || !/^\d+$/.test(precadastroId)) {
      throw new Error("A simulação não tem um pré-cadastro vinculado.");
    }
    const pdf = await repo.baixarPdf();
    await enviarDocumentoAoPrecadastro(config, { idprecadastro: Number(precadastroId), pdf }, fetchImpl);
    const quando = new Date().toISOString();
    await repo.concluir(precadastroId, quando);
    return { precadastroId, enviadoEm: quando, erro: null };
  } catch (e) {
    const erro = (e as Error).message || "Falha ao anexar no CV.";
    await repo.falhar(erro.slice(0, 500));
    return { precadastroId, enviadoEm: null, erro };
  }
}
