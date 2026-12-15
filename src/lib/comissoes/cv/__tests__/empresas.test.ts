import { describe, expect, it } from "vitest";
import { enderecoDaEmpresa, mascararCnpj, speDoEmpreendimento } from "../empresas";

const empreendimentos = [
  { idempreendimento: 2, nome: "Unic Primavera", idempresa: 2 },
  { idempreendimento: 3, nome: "LIV Primavera", idempresa: 3 },
];
const empresas = {
  total: 2,
  empresas: [
    { idempresa: 2, razao_social: "Unic Primavera", nome: "SPE Unic Primavera", cnpj: "41916228000103", endereco: { endereco: "Avenida das Palmeiras", numero: "S/N", complemento: "", bairro: "Jardim Primavera", cep: "25215245", cidade: { nome: "Duque de Caxias" }, estado: { nome: "Rio de Janeiro" } } },
    { idempresa: 3, razao_social: "", nome: "SPE LIV Primavera Ltda", cnpj: "", endereco: { endereco: "", bairro: "", cep: null, cidade: { nome: null }, estado: { nome: null } } },
  ],
};

describe("SPE do empreendimento (CV)", () => {
  it("acha a empresa pelo id do empreendimento e formata CNPJ e endereço", () => {
    expect(speDoEmpreendimento(empreendimentos, empresas, { idempreendimento: 2 })).toEqual({
      razaoSocial: "Unic Primavera",
      cnpj: "41.916.228/0001-03",
      endereco: "Avenida das Palmeiras, S/N - Jardim Primavera, Duque de Caxias - Rio de Janeiro, CEP 25215-245",
    });
  });

  it("sem o id, acha pelo nome (sem acento nem caixa)", () => {
    expect(speDoEmpreendimento(empreendimentos, empresas, { nome: "unic  primavera" })?.cnpj).toBe("41.916.228/0001-03");
  });

  it("sem razão social usa o nome da empresa; campos vazios do CV voltam vazios", () => {
    expect(speDoEmpreendimento(empreendimentos, empresas, { idempreendimento: 3 })).toEqual({ razaoSocial: "SPE LIV Primavera Ltda", cnpj: "", endereco: "" });
  });

  it("empreendimento ou empresa que o CV não tem: null", () => {
    expect(speDoEmpreendimento(empreendimentos, empresas, { idempreendimento: 99 })).toBeNull();
    expect(speDoEmpreendimento([{ idempreendimento: 9, nome: "X", idempresa: 77 }], empresas, { idempreendimento: 9 })).toBeNull();
    expect(speDoEmpreendimento(null, null, { idempreendimento: 2 })).toBeNull();
  });

  it("máscaras", () => {
    expect(mascararCnpj("38659633000189")).toBe("38.659.633/0001-89");
    expect(mascararCnpj("123")).toBe("123");
    expect(enderecoDaEmpresa({})).toBe("");
  });
});
