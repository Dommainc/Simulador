// Regras do envio para assinatura que rodam NO SERVIDOR (função `docusign`).
//
// O navegador só pede "enviar a simulação X". Quem assina, o e-mail de cada um, o assunto e o
// texto do e-mail saem do banco e de um modelo fixo, nunca do corpo da requisição: assim um
// usuário logado não consegue usar a conta DocuSign da Domma para mandar um texto ou um
// destinatário qualquer. Sem dependências do Deno, para os testes rodarem no Node.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_SIGNATARIOS = 6;
/** Tamanho máximo do PDF (decodificado). A intenção com termo tem ~0,7 MB. */
export const MAX_PDF_BYTES = 12 * 1024 * 1024;

export interface ClienteDoBanco {
  full_name?: string;
  email?: string;
  isMainProponent?: boolean;
}

export interface EnvioDoBanco {
  signatarios: { nome: string; email: string }[];
  marcadoresAssinatura: string[];
  marcadoresTermo: string[];
  assunto: string;
  corpo: string;
}

/** Titular primeiro, os demais na ordem do cadastro. Igual a `clientesParaAssinar` da tela. */
export function ordemDeAssinatura<T extends { isMainProponent?: boolean }>(clientes: T[]): T[] {
  const titular = clientes.find((c) => c.isMainProponent) ?? clientes[0];
  if (!titular) return [];
  return [titular, ...clientes.filter((c) => c !== titular)];
}

const limpar = (texto: unknown, max: number): string =>
  // Sem quebras de linha nem caracteres de controle: o texto vai para o assunto de um e-mail.
  // deno-lint-ignore no-control-regex
  String(texto ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Monta o envio a partir da simulação gravada. Falha com uma mensagem clara quando o cadastro
 * não permite assinar (sem cliente, nome vazio ou e-mail inválido).
 */
export function montarEnvioDoBanco(dados: unknown): EnvioDoBanco {
  const d = (dados ?? {}) as {
    clients?: ClienteDoBanco[];
    property?: { empreendimento_name?: string; block?: string; unit?: string };
    simulation_params?: { tipo_venda?: string };
  };
  const clientes = ordemDeAssinatura(Array.isArray(d.clients) ? d.clients : []);
  if (clientes.length === 0) throw new Error("A simulação não tem clientes.");
  if (clientes.length > MAX_SIGNATARIOS) throw new Error(`Há clientes demais para assinar (máximo ${MAX_SIGNATARIOS}).`);

  const signatarios = clientes.map((c, i) => {
    const nome = limpar(c.full_name, 120);
    const email = limpar(c.email, 200);
    if (!nome) throw new Error(`O cliente ${i + 1} está sem nome.`);
    if (!EMAIL.test(email)) throw new Error(`${nome} não tem um e-mail válido no cadastro.`);
    return { nome, email };
  });

  // Dois clientes com o mesmo e-mail: o DocuSign recusa, e a assinatura de um valeria pelo outro.
  const emails = signatarios.map((s) => s.email.toLowerCase());
  if (new Set(emails).size !== emails.length) {
    throw new Error("Dois clientes têm o mesmo e-mail. Cada um precisa de um e-mail próprio para assinar.");
  }

  const indices = signatarios.map((_, i) => i + 1);
  const futura = d.simulation_params?.tipo_venda === "futura";
  const empreendimento = limpar(d.property?.empreendimento_name, 80);
  const unidade = [limpar(d.property?.block, 40), limpar(d.property?.unit, 40)].filter(Boolean).join(" · ");

  return {
    signatarios,
    marcadoresAssinatura: indices.map((n) => `/assina_${n}/`),
    marcadoresTermo: futura ? indices.map((n) => `/termo_${n}/`) : [],
    assunto: `Intenção de compra${empreendimento ? ` · ${empreendimento}` : ""}${unidade ? ` · ${unidade}` : ""}`,
    corpo:
      "Olá! Segue a intenção de compra da sua unidade para assinatura eletrônica. " +
      "Leia o documento e clique em Assinar. Em caso de dúvida, fale com o seu corretor.",
  };
}

/** Confere que o conteúdo é mesmo um PDF e cabe no limite. Devolve o tamanho em bytes. */
export function validarPdfBase64(pdfBase64: unknown): number {
  if (typeof pdfBase64 !== "string" || pdfBase64.length === 0) throw new Error("O PDF é obrigatório.");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(pdfBase64.slice(0, 4096)) || pdfBase64.length % 4 !== 0) {
    throw new Error("O PDF veio em um formato inválido.");
  }
  const bytes = Math.floor((pdfBase64.length * 3) / 4) - (pdfBase64.endsWith("==") ? 2 : pdfBase64.endsWith("=") ? 1 : 0);
  if (bytes > MAX_PDF_BYTES) throw new Error("O PDF é grande demais para enviar.");
  // "%PDF" em base64 começa com "JVBERi".
  if (!pdfBase64.startsWith("JVBERi")) throw new Error("O arquivo enviado não é um PDF.");
  return bytes;
}

/** Só a simulação aprovada vai para assinatura. */
export function exigirAprovada(status: string | null | undefined): void {
  if (status !== "aprovada") throw new Error("Só uma simulação aprovada pode ser enviada para assinatura.");
}

/** Status que impedem um novo envio (o banco também garante, com o índice único). */
export const STATUS_QUE_BLOQUEIAM = ["enviado", "em_assinatura", "assinado"];

export const NOME_ARQUIVO_PADRAO = "intencao-de-compra.pdf";

/** Nome de arquivo seguro para o envelope (sem caminho nem caracteres estranhos). */
export function nomeDeArquivoSeguro(nome: unknown): string {
  const base = limpar(nome, 80).replace(/[\\/:*?"<>|]+/g, "_");
  if (!base) return NOME_ARQUIVO_PADRAO;
  return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
}
