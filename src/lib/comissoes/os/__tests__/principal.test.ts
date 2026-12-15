import { describe, expect, it } from "vitest";
import { entradaExemplo, pessoaExemplo } from "../exemplo";
import { montarDadosOS } from "../montar";

describe("destinatário principal da OS (principalPessoa)", () => {
  it("sem pessoa informada, usa o nome da imobiliária da venda", () => {
    const os = montarDadosOS({ ...entradaExemplo(), pessoas: {} });
    expect(os.principalPessoa?.nome.valor).toBe("Imobiliária Exemplo");
    expect(os.principalPessoa?.banco.valor).toBe("");
  });

  it("com pessoa do CV no papel principal, traz os dados de pagamento dela", () => {
    const e = entradaExemplo();
    const comDados = { ...pessoaExemplo("Imobiliária CV", "12.345.678/0001-90", { banco: "Banco A", agencia: "0001", conta: "123-4" }), valorCvCentavos: 100 };
    const os = montarDadosOS({ ...e, pessoas: { ...e.pessoas, imobiliaria: [comDados] } });
    expect(os.principalPessoa).toMatchObject({ nome: { valor: "Imobiliária CV" }, banco: { valor: "Banco A" }, conta: { valor: "123-4" } });
    // o principal não vira um bloco de beneficiário (já vai no topo da OS)
    expect(os.beneficiarios.some((b) => b.papel === "imobiliaria")).toBe(false);
  });

  it("dados salvos pelo CPF/CNPJ completam o principal", () => {
    const e = entradaExemplo();
    const salvo = (campo: "banco" | "pix", valor: string) => ({ documento: "12345678000190", campo, valor });
    const os = montarDadosOS({
      ...e,
      pessoas: { ...e.pessoas, imobiliaria: [pessoaExemplo("Imobiliária CV", "12.345.678/0001-90", { banco: "", pix: "" })] },
      ajustes: [salvo("banco", "Banco Salvo"), salvo("pix", "pix-salvo")],
    });
    expect(os.principalPessoa).toMatchObject({ banco: { valor: "Banco Salvo", origem: "editado" }, pix: { valor: "pix-salvo", origem: "editado" } });
  });

  it("excluir um papel da regra tira a comissão dele do total e do PDF", () => {
    const e = entradaExemplo();
    const completo = montarDadosOS(e);
    const semViab = montarDadosOS({ ...e, regra: { ...e.regra, papeis: e.regra.papeis.filter((p) => p.papel !== "viabilizador") } });
    expect(semViab.beneficiarios.some((b) => b.papel === "viabilizador")).toBe(false);
    expect(semViab.totalCentavos).toBeLessThan(completo.totalCentavos);
    expect(semViab.principal.valorCentavos).toBe(completo.principal.valorCentavos);
  });
});

