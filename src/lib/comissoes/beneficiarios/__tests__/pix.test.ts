import { describe, expect, it } from "vitest";
import { cnpjValido, cpfValido, validarPix } from "../pix";

describe("validarPix", () => {
  it("CPF e CNPJ válidos saem só com dígitos; com dígito errado são recusados", () => {
    expect(validarPix("529.982.247-25")).toEqual({ valido: true, tipo: "cpf", chave: "52998224725" });
    expect(validarPix("11.222.333/0001-81")).toEqual({ valido: true, tipo: "cnpj", chave: "11222333000181" });
    expect(validarPix("52998224726").valido).toBe(false);
    expect(validarPix("11222333000182").valido).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido("00000000000000")).toBe(false);
  });

  it("telefone com DDD vira +55…, com ou sem o 55 e a máscara", () => {
    expect(validarPix("(21) 99999-0000")).toEqual({ valido: true, tipo: "telefone", chave: "+5521999990000" });
    expect(validarPix("+55 21 99999-0000")).toEqual({ valido: true, tipo: "telefone", chave: "+5521999990000" });
    expect(validarPix("2133334444")).toEqual({ valido: true, tipo: "telefone", chave: "+552133334444" });
    expect(validarPix("999990000").valido).toBe(false); // sem DDD
  });

  it("e-mail em minúsculas e chave aleatória (UUID)", () => {
    expect(validarPix(" Fulano@Exemplo.com.br ")).toEqual({ valido: true, tipo: "email", chave: "fulano@exemplo.com.br" });
    expect(validarPix("fulano@").valido).toBe(false);
    expect(validarPix("123E4567-E89B-12D3-A456-426614174000")).toEqual({ valido: true, tipo: "aleatoria", chave: "123e4567-e89b-12d3-a456-426614174000" });
  });

  it("vazio e texto solto são recusados com mensagem", () => {
    expect(validarPix("  ")).toMatchObject({ valido: false });
    expect(validarPix("minha chave")).toMatchObject({ valido: false });
  });
});
