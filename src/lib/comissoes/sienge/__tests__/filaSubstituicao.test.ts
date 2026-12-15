import { describe, expect, it } from "vitest";
import { aoReivindicar, aoTerminar, idDoRegistro, liberarTravado, modoDoRobo, novoPedido, podeTentarDeNovo, proximoDaFila, valoresParaTentarDeNovo, type PedidoSubstituicao } from "../filaSubstituicao";

const dados = { documentoPRC: "PRC2026-00003-101", billIdPRC: 10, documentoNF: "OS2026-00003-101", billIdNF: 11, numeroOS: "OS-2026-00003", beneficiario: "Corretor", valorCentavos: 150000 };
const pedido = (extra: Partial<PedidoSubstituicao> = {}): PedidoSubstituicao => ({ id: "a", criado_em: "2026-12-10T10:00:00.000Z", ...novoPedido(dados), ...extra });
const agora = new Date("2026-12-10T12:00:00.000Z");

describe("pedido de substituição", () => {
  it("nasce pendente com os dois números de título", () => {
    expect(novoPedido(dados)).toMatchObject({ status: "pendente", bill_id_prc: 10, bill_id_nf: 11, tentativas: 0, mensagem: null });
  });

  it("sem o número de um título, nasce com erro explicando qual falta", () => {
    const p = novoPedido({ ...dados, billIdNF: null });
    expect(p.status).toBe("erro");
    expect(p.mensagem).toMatch(/título da NF/);
  });

  it("lê o número do título do registro de envio", () => {
    expect(idDoRegistro(JSON.stringify({ id: 53970 }))).toBe(53970);
    expect(idDoRegistro(JSON.stringify({ id: null }))).toBeNull();
    expect(idDoRegistro("lixo")).toBeNull();
    expect(idDoRegistro(null)).toBeNull();
  });

  it("modo desconhecido é desligado", () => {
    expect(modoDoRobo(undefined)).toBe("desligado");
    expect(modoDoRobo("sim")).toBe("desligado");
    expect(modoDoRobo("teste_seco")).toBe("teste_seco");
    expect(modoDoRobo("ligado")).toBe("ligado");
  });
});

describe("andamento na fila", () => {
  it("o robô pega o pendente mais antigo", () => {
    const lista = [pedido({ id: "novo", criado_em: "2026-12-10T11:00:00.000Z" }), pedido({ id: "velho" }), pedido({ id: "feito", status: "concluido", criado_em: "2026-12-01T00:00:00.000Z" })];
    expect(proximoDaFila(lista)?.id).toBe("velho");
    expect(proximoDaFila([])).toBeNull();
  });

  it("reivindicar conta a tentativa e marca se é teste seco", () => {
    expect(aoReivindicar(pedido(), "teste_seco", agora)).toMatchObject({ status: "executando", tentativas: 1, teste_seco: true });
    expect(aoReivindicar(pedido(), "ligado", agora).teste_seco).toBe(false);
  });

  it("falha comum volta para a fila até a terceira tentativa", () => {
    const falha = { ok: false, mensagem: "Sienge fora do ar" };
    expect(aoTerminar(pedido({ tentativas: 1 }), falha, agora).status).toBe("pendente");
    expect(aoTerminar(pedido({ tentativas: 3 }), falha, agora).status).toBe("erro");
  });

  it("falha definitiva não é repetida", () => {
    expect(aoTerminar(pedido({ tentativas: 1 }), { ok: false, mensagem: "captcha", definitivo: true }, agora).status).toBe("erro");
  });

  it("sucesso conclui e guarda se foi teste seco", () => {
    expect(aoTerminar(pedido(), { ok: true, mensagem: "ok", testeSeco: true }, agora)).toMatchObject({ status: "concluido", teste_seco: true });
    expect(aoTerminar(pedido(), { ok: true, mensagem: "ok" }, agora).teste_seco).toBe(false);
  });

  it("pedido travado há mais de 10 minutos volta para a fila", () => {
    expect(liberarTravado(pedido({ status: "executando", tentativas: 1, iniciado_em: "2026-12-10T11:55:00.000Z" }), agora)).toBeNull();
    expect(liberarTravado(pedido({ status: "executando", tentativas: 1, iniciado_em: "2026-12-10T11:00:00.000Z" }), agora)?.status).toBe("pendente");
    expect(liberarTravado(pedido({ status: "executando", tentativas: 3, iniciado_em: "2026-12-10T11:00:00.000Z" }), agora)?.status).toBe("erro");
    expect(liberarTravado(pedido(), agora)).toBeNull();
  });

  it("só tenta de novo o que deu erro ou passou apenas em teste seco", () => {
    expect(podeTentarDeNovo({ status: "erro", teste_seco: false })).toBe(true);
    expect(podeTentarDeNovo({ status: "concluido", teste_seco: true })).toBe(true);
    expect(podeTentarDeNovo({ status: "concluido", teste_seco: false })).toBe(false);
    expect(podeTentarDeNovo({ status: "pendente", teste_seco: false })).toBe(false);
    expect(valoresParaTentarDeNovo(10, 11)).toMatchObject({ status: "pendente", tentativas: 0 });
    expect(valoresParaTentarDeNovo(null, 11).status).toBe("erro");
  });
});
