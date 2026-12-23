// Cliente HTTP/1.1 mínimo (sem Deno): o CV lê os parâmetros no corpo de um GET, o que o fetch e o
// node:https do Deno não permitem. Montamos a requisição e lemos a resposta à mão.
// Testado pelo Vitest em src/lib/cv/__tests__/http.test.ts.

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8");

export type RespostaHTTP = { status: number; headers: Record<string, string>; corpo: string };

// Já vão na requisição. Repetidos, o CV ignora o corpo (filtro e tamanho de página) e devolve a base toda.
const FIXOS = new Set(["host", "accept", "accept-encoding", "connection", "content-type", "content-length"]);

/** Bytes de uma requisição GET com corpo. Sempre pede resposta sem compressão e fecha a conexão ao fim. */
export function montarRequisicao(host: string, caminho: string, headers: Record<string, string>, corpo: string): Uint8Array {
  const bytesCorpo = enc.encode(corpo);
  const linhas = [
    `GET ${caminho} HTTP/1.1`,
    `Host: ${host}`,
    "Accept: application/json",
    "Accept-Encoding: identity",
    "Connection: close",
    "Content-Type: application/json",
    `Content-Length: ${bytesCorpo.length}`,
    ...Object.entries(headers).filter(([k]) => !FIXOS.has(k.toLowerCase())).map(([k, v]) => `${k}: ${v}`),
  ];
  const cabecalho = enc.encode(`${linhas.join("\r\n")}\r\n\r\n`);
  const resultado = new Uint8Array(cabecalho.length + bytesCorpo.length);
  resultado.set(cabecalho, 0);
  resultado.set(bytesCorpo, cabecalho.length);
  return resultado;
}

function indiceDe(bytes: Uint8Array, padrao: number[], de = 0): number {
  for (let i = de; i <= bytes.length - padrao.length; i++) {
    let ok = true;
    for (let j = 0; j < padrao.length; j++) {
      if (bytes[i + j] !== padrao[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}

const CRLF = [13, 10];
const CRLFCRLF = [13, 10, 13, 10];

function juntar(partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((s, p) => s + p.length, 0);
  const saida = new Uint8Array(total);
  let off = 0;
  for (const p of partes) {
    saida.set(p, off);
    off += p.length;
  }
  return saida;
}

function decodificarChunked(bytes: Uint8Array): Uint8Array {
  const partes: Uint8Array[] = [];
  let pos = 0;
  while (pos < bytes.length) {
    const fim = indiceDe(bytes, CRLF, pos);
    if (fim < 0) break;
    const tamanho = parseInt(dec.decode(bytes.subarray(pos, fim)).split(";")[0].trim(), 16);
    if (!Number.isFinite(tamanho) || tamanho === 0) break;
    const inicio = fim + 2;
    partes.push(bytes.subarray(inicio, inicio + tamanho));
    pos = inicio + tamanho + 2;
  }
  return juntar(partes);
}

/** Lê a resposta completa (a conexão já foi fechada pelo servidor). */
export function lerResposta(bytes: Uint8Array): RespostaHTTP {
  const fim = indiceDe(bytes, CRLFCRLF);
  if (fim < 0) throw new Error("resposta HTTP incompleta");
  const [linhaStatus, ...linhasCab] = new TextDecoder("latin1").decode(bytes.subarray(0, fim)).split("\r\n");
  const status = Number(/^HTTP\/\d(?:\.\d)?\s+(\d{3})/.exec(linhaStatus)?.[1] ?? 0);
  const headers: Record<string, string> = {};
  for (const l of linhasCab) {
    const i = l.indexOf(":");
    if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
  }
  let corpo = bytes.subarray(fim + 4);
  if ((headers["transfer-encoding"] ?? "").toLowerCase().includes("chunked")) corpo = decodificarChunked(corpo);
  else if (headers["content-length"] !== undefined) corpo = corpo.subarray(0, Number(headers["content-length"]));
  return { status, headers, corpo: dec.decode(corpo) };
}
