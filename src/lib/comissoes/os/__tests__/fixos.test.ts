import { describe, expect, it } from "vitest";
import { pessoaDeBeneficiario } from "../fixos";

describe("pessoaDeBeneficiario", () => {
  it("monta a pessoa da OS com os dados do cadastro, marcados como vindos da configuração", () => {
    const p = pessoaDeBeneficiario({ nome: "Carolina Salgado", documento: "111", banco: "Itaú", agencia: "0001", conta: "9", titular: null, pix: "chave@x.com" });
    expect(p.nome).toEqual({ valor: "Carolina Salgado", origem: "config" });
    expect(p.pix.valor).toBe("chave@x.com");
    expect(p.titular.valor).toBe("Carolina Salgado");
  });
});
