import { describe, expect, it } from "vitest";
import { REGRAS_SEED } from "@/lib/comissoes/motor/seed";
import { centavosDe, entradaDoFormulario, formularioVazio, mascaraDinheiro, valorVendaCentavos, vendaEhCalculada } from "../formulario";
import { montarDadosOS } from "../montar";

const config = { diretor_vendas: "", diretor_financeiro: "", aviso: "" };

describe("máscara de dinheiro", () => {
  it("formata dígitos como centavos", () => {
    expect(mascaraDinheiro("35200000")).toBe("352.000,00");
    expect(mascaraDinheiro("R$ 1.234,5")).toBe("123,45");
    expect(mascaraDinheiro("0005")).toBe("0,05");
    expect(mascaraDinheiro("")).toBe("");
  });

  it("lê de volta em centavos", () => {
    expect(centavosDe("352.000,00")).toBe(35200000);
    expect(centavosDe("")).toBe(0);
  });
});

describe("entradaDoFormulario", () => {
  it("monta a OS a partir do formulário manual", () => {
    const f = {
      ...formularioVazio("comissao"),
      empreendimento: "Liv Primavera",
      bloco: "01",
      unidade: "305",
      valorUnidade: "364.000,00",
      desconto: "12.000,00",
      valorVenda: "352.000,00",
      valorAto: "2.000,00",
    };
    const os = montarDadosOS(entradaDoFormulario(f, REGRAS_SEED.imob_ate_5, config, []));
    expect(os.principal.valorCentavos).toBe(1478400);
    expect(os.venda.empreendimentoChave).toBe("liv-primavera");
    expect(os.venda.empreendimento.origem).toBe("manual");
    expect(os.vendaChave).toBe("liv-primavera|1|305");
  });

  it("o Valor de venda é Valor de avaliação − Bônus, mesmo que outro valor esteja digitado", () => {
    const f = { ...formularioVazio("comissao"), valorUnidade: "364.000,00", desconto: "12.000,00", valorVenda: "999.999,00" };
    expect(valorVendaCentavos(f)).toBe(35200000);
    expect(vendaEhCalculada(f)).toBe(true);
    const os = entradaDoFormulario(f, REGRAS_SEED.imob_ate_5, config, []);
    expect(os.venda.valorVendaCentavos.valor).toBe(35200000);
    expect(os.venda.valorUnidadeCentavos.valor).toBe(36400000);
  });

  it("com a venda vinda das séries do CV, vale o Valor de venda delas, não avaliação − bônus", () => {
    const f = { ...formularioVazio("comissao"), valorUnidade: "334.000,00", desconto: "61.000,00", valorVenda: "293.000,00", vendaPorSeries: true };
    expect(vendaEhCalculada(f)).toBe(true);
    expect(valorVendaCentavos(f)).toBe(29300000);
  });

  it("bônus maior que o Valor de avaliação deixa o Valor de venda em zero, nunca negativo", () => {
    expect(valorVendaCentavos({ ...formularioVazio("comissao"), valorUnidade: "10.000,00", desconto: "20.000,00" })).toBe(0);
  });

  it("sem Valor de avaliação, vale o Valor de venda digitado", () => {
    const f = { ...formularioVazio("comissao"), valorVenda: "100.000,00", desconto: "5.000,00" };
    expect(vendaEhCalculada(f)).toBe(false);
    expect(valorVendaCentavos(f)).toBe(10000000);
  });

  it("sem Valor de avaliação, usa o valor da venda", () => {
    const f = { ...formularioVazio("comissao"), valorVenda: "100.000,00" };
    expect(entradaDoFormulario(f, REGRAS_SEED.imob_ate_5, config, []).venda.valorUnidadeCentavos.valor).toBe(10000000);
  });
});
