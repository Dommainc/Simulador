import { describe, expect, it } from "vitest";
import type { ReservaCV } from "../mapear";
import { atribuirPapeis, idsDeCorretores, idsDeUsuarios, linhasDePessoas, montarPessoasCV } from "../pessoas";

const comissoes = [
  { id: 1, ativo: "S", para: "CR", quem: 301, valor: "6022.55", porcentagem: 2.5 },
  { id: 2, ativo: "S", para: "UA", quem: 44, valor: "785.55", descricao: "Diretor de Vendas" },
  { id: 3, ativo: "N", para: "CR", quem: 999, valor: "1.00" }, // versão antiga: não conta
  { id: 4, ativo: "S", para: "CC", quem: 295, valor: "261.85" },
] as unknown as ReservaCV[];

describe("corretor da reserva (CR) como recebedor", () => {
  it("por padrão o CR fica fora das pessoas; com a opção, entra só a regra atual dele", () => {
    expect(linhasDePessoas(comissoes).map((l) => l.id)).toEqual([2, 4]);
    expect(linhasDePessoas(comissoes, { corretorDaReserva: true }).map((l) => l.id)).toEqual([1, 2, 4]);
  });

  it("o CR vai para a consulta de corretores, não para a de usuários administrativos", () => {
    const op = { corretorDaReserva: true };
    expect(idsDeCorretores(comissoes, op)).toEqual(["301", "295"]);
    expect(idsDeUsuarios(comissoes, op)).toEqual(["44"]);
    expect(idsDeCorretores(comissoes)).toEqual(["295"]);
  });

  it("monta a pessoa do CR com nome do cadastro de corretores, valor da regra e dados de pagamento", () => {
    const corretores = [{ idcorretor: 301, nome: "Corretor da Reserva" }] as unknown as ReservaCV[];
    const cadastros = { "CR|301": { documento: "111.111.111-11", banco: "Banco A", agencia: "0001", conta: "123-4" } };
    const pessoas = montarPessoasCV(comissoes, [], corretores, cadastros, { corretorDaReserva: true });
    const cr = pessoas.find((p) => p.para === "CR");
    expect(cr).toMatchObject({ nome: "Corretor da Reserva", perfil: "Corretor", valorCentavos: 602255, documento: "111.111.111-11", banco: "Banco A", agencia: "0001", conta: "123-4" });
    expect(montarPessoasCV(comissoes, [], corretores).some((p) => p.para === "CR")).toBe(false);
  });

  it("vira o papel corretor quando a regra (house) tem corretor; no imob fica só no seletor", () => {
    const pessoas = montarPessoasCV(comissoes, [], [], {}, { corretorDaReserva: true });
    expect(atribuirPapeis(pessoas, ["corretor", "gerente"]).corretor?.map((p) => p.quem)).toEqual(["301"]);
    expect(atribuirPapeis(pessoas, ["imobiliaria", "gerente"]).corretor).toBeUndefined();
    // o outro corretor (CC) continua sendo um papel à parte
    expect(atribuirPapeis(pessoas, ["corretor"]).corretorExtra?.map((p) => p.quem)).toEqual(["295"]);
  });
});
