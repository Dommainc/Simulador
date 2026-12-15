import { describe, expect, it, vi } from "vitest";
import { ErroDefinitivo, executarPedido } from "../../robo-sienge/src/executar.ts";
import { novoPedido, type PedidoSubstituicao } from "@/lib/comissoes/sienge/filaSubstituicao";

const pedido: PedidoSubstituicao = {
  id: "a",
  criado_em: "2026-12-10T10:00:00.000Z",
  ...novoPedido({ documentoPRC: "PRC2026-00003-101", billIdPRC: 10, documentoNF: "OS2026-00003-101", billIdNF: 11, numeroOS: "OS-2026-00003", beneficiario: "Corretor", valorCentavos: 100 }),
};

function montar(baixado: boolean[] = [false]) {
  const leituras = [...baixado];
  const api = { tituloBaixado: vi.fn(async () => (leituras.length > 1 ? leituras.shift()! : leituras[0])) };
  const tela = { substituir: vi.fn(async () => {}), fotografar: vi.fn(async () => new Uint8Array([1])) };
  return { api, tela, esperar: async () => {} };
}

describe("robô: execução de um pedido", () => {
  it("PRC já baixada: não abre a tela", async () => {
    const d = montar([true]);
    const r = await executarPedido(pedido, "ligado", d);
    expect(r.resultado.ok).toBe(true);
    expect(d.tela.substituir).not.toHaveBeenCalled();
  });

  it("teste seco nunca pede para efetuar a baixa, e guarda o print", async () => {
    const d = montar();
    const r = await executarPedido(pedido, "teste_seco", d);
    expect(d.tela.substituir).toHaveBeenCalledWith(expect.objectContaining({ billIdPRC: 10, billIdNF: 11, efetuar: false }));
    expect(r.resultado).toMatchObject({ ok: true, testeSeco: true });
    expect(r.print).not.toBeNull();
  });

  it("ligado: só conclui quando a API confirma a baixa", async () => {
    const d = montar([false, false, true]);
    const r = await executarPedido(pedido, "ligado", d);
    expect(d.tela.substituir).toHaveBeenCalledWith(expect.objectContaining({ efetuar: true }));
    expect(r.resultado.ok).toBe(true);
  });

  it("baixa não confirmada vira erro que não se repete sozinho", async () => {
    const r = await executarPedido(pedido, "ligado", montar([false]));
    expect(r.resultado).toMatchObject({ ok: false, definitivo: true });
    expect(r.resultado.mensagem).toMatch(/não confirmada/);
  });

  it("falha na tela: erro comum repete, erro definitivo não", async () => {
    const d = montar();
    d.tela.substituir.mockRejectedValueOnce(new Error("tempo esgotado"));
    expect((await executarPedido(pedido, "ligado", d)).resultado).toMatchObject({ ok: false, definitivo: false });
    d.tela.substituir.mockRejectedValueOnce(new ErroDefinitivo("o login pediu verificação"));
    expect((await executarPedido(pedido, "ligado", d)).resultado).toMatchObject({ ok: false, definitivo: true });
  });

  it("se a API não responde, nada é feito na tela", async () => {
    const d = montar();
    d.api.tituloBaixado.mockRejectedValueOnce(new Error("Sienge fora do ar"));
    const r = await executarPedido(pedido, "ligado", d);
    expect(r.resultado.ok).toBe(false);
    expect(d.tela.substituir).not.toHaveBeenCalled();
  });
});
