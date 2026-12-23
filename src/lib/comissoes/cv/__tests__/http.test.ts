import { describe, expect, it } from "vitest";
import { lerResposta, montarRequisicao } from "../../../../../supabase/functions/_shared/comissoes/cvHttp";

const enc = new TextEncoder();
const dec = new TextDecoder();

describe("montarRequisicao", () => {
  it("monta um GET com corpo JSON, Content-Length em bytes e os cabeçalhos de acesso", () => {
    const corpo = JSON.stringify({ pagina: 1, nome: "Ação" });
    const bytes = montarRequisicao("exemplo.cvcrm.com.br", "/api/v1/cvdw/reservas", { email: "a@b.com", token: "t0k3n" }, corpo);
    const texto = dec.decode(bytes);
    const [cabecalho, corpoEnviado] = texto.split("\r\n\r\n");
    expect(cabecalho.split("\r\n")[0]).toBe("GET /api/v1/cvdw/reservas HTTP/1.1");
    expect(cabecalho).toContain("Host: exemplo.cvcrm.com.br");
    expect(cabecalho).toContain("Connection: close");
    expect(cabecalho).toContain("Accept-Encoding: identity");
    expect(cabecalho).toContain("email: a@b.com");
    expect(cabecalho).toContain("token: t0k3n");
    expect(cabecalho).toContain(`Content-Length: ${enc.encode(corpo).length}`); // "ç" e "ã" ocupam 2 bytes
    expect(corpoEnviado).toBe(corpo);
  });

  it("não repete cabeçalhos: com Content-Type em dobro o CV ignora o corpo e devolve a base toda", () => {
    const bytes = montarRequisicao("exemplo.cvcrm.com.br", "/x", { token: "t", accept: "application/json", "content-type": "application/json" }, "{}");
    const nomes = dec.decode(bytes).split("\r\n\r\n")[0].split("\r\n").slice(1).map((l) => l.split(":")[0].toLowerCase());
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(nomes).toContain("token");
  });
});

describe("lerResposta", () => {
  it("lê status, cabeçalhos e corpo com Content-Length", () => {
    const corpo = '{"dados":[{"nome":"José"}]}';
    const resposta = `HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${enc.encode(corpo).length}\r\n\r\n${corpo}`;
    const r = lerResposta(enc.encode(resposta));
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(r.corpo).dados[0].nome).toBe("José");
  });

  it("decodifica Transfer-Encoding: chunked (inclusive em várias partes)", () => {
    const parte1 = '{"dados":[{"a":';
    const parte2 = '"ç"}],"total_de_paginas":3}';
    const hex = (s: string) => enc.encode(s).length.toString(16);
    const resposta = `HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n${hex(parte1)}\r\n${parte1}\r\n${hex(parte2)}\r\n${parte2}\r\n0\r\n\r\n`;
    const r = lerResposta(enc.encode(resposta));
    expect(JSON.parse(r.corpo)).toEqual({ dados: [{ a: "ç" }], total_de_paginas: 3 });
  });

  it("sem tamanho informado, usa tudo até o fim da conexão", () => {
    const r = lerResposta(enc.encode("HTTP/1.1 429 Too Many Requests\r\n\r\nToo many requests"));
    expect(r.status).toBe(429);
    expect(r.corpo).toBe("Too many requests");
  });

  it("reconhece 401 e recusa resposta cortada", () => {
    expect(lerResposta(enc.encode("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n")).status).toBe(401);
    expect(() => lerResposta(enc.encode("HTTP/1.1 200 OK\r\nContent-Le"))).toThrow(/incompleta/);
  });
});
