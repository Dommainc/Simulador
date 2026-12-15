import { describe, expect, it } from "vitest";
import { buscarVenda, type buscarNoCV, type RespostaBusca } from "../cliente";
import { gerentesDoTime, lerTimeDoCorretor, pessoaGerente } from "../gerentes";
import { atribuirPapeis } from "../pessoas";
import { ehGerenteTreinamento, pessoaFixa, pessoaGerenteTreinamento } from "@/lib/comissoes/os/fixos";
import { pessoaDoCV } from "../pessoas";

const timeEncontrado = {
  encontrado: true,
  incompleto: false,
  time: { idtime: "7", time: "Time Caxias" },
  usuarios: [
    { idusuario: "10", usuario: "Coordenador Exemplo", categoria: "Coordenação", nivel: "Coordenador" },
    { idusuario: "11", usuario: "Gerente Exemplo", categoria: "Gestão", nivel: "Gerente" },
  ],
};

describe("gerente pela Gestão de Times", () => {
  it("lê a resposta do proxy e ignora formatos inesperados", () => {
    expect(lerTimeDoCorretor(timeEncontrado)?.time).toEqual({ idtime: "7", time: "Time Caxias" });
    expect(lerTimeDoCorretor(undefined)).toBeNull();
    expect(lerTimeDoCorretor({ qualquer: "coisa" })).toBeNull();
  });

  it("o gerente é o usuário do time com perfil (ou nível) de gerente", () => {
    const t = lerTimeDoCorretor(timeEncontrado)!;
    expect(gerentesDoTime(t, [{ idusuario: 11, perfil: "Gerente Domma" }, { idusuario: 10, perfil: "Coordenador" }] as never).map((g) => g.usuario)).toEqual(["Gerente Exemplo"]);
    // sem o cadastro de perfis, o nível do time ainda indica
    expect(gerentesDoTime(t, []).map((g) => g.usuario)).toEqual(["Gerente Exemplo"]);
    expect(gerentesDoTime({ ...t, usuarios: [t.usuarios[0]] }, [])).toEqual([]);
  });

  it("vira um usuário administrativo (UA) com perfil de gerente, que cai no papel de gerência da regra", () => {
    const p = pessoaGerente({ idusuario: "11", usuario: "Gerente Exemplo", perfil: "" }, "Time Caxias");
    expect(p).toMatchObject({ para: "UA", quem: "11", nome: "Gerente Exemplo" });
    expect(atribuirPapeis([p], ["corretor", "gerenciaDomma"]).gerenciaDomma?.[0].nome).toBe("Gerente Exemplo");
  });
});

describe("buscarVenda traz o gerente do time do corretor", () => {
  const reserva = { idreserva: 1230, empreendimento: "Liv", bloco: "B1", unidade: "1", cliente: "C", valor_contrato: 200000, vgv_tabela: 210000, data_cad: "2026-10-01 10:00:00", idunidade: 5 };
  const comissoes = [{ id: 1, ativo: "S", para: "CR", quem: 341, valor: 5000 }];
  const resp = (r: Partial<RespostaBusca>): RespostaBusca => ({ encontrado: null, paginasLidas: 1, totalPaginas: 1, truncado: false, ...r });

  const montarBusca = (consultaTime: unknown) =>
    (async (recurso, _c, _m, opcoes) => {
      if (recurso === "reservas") return resp({ encontrado: reserva });
      if (recurso === "comissoesReserva") return resp({ encontrados: comissoes });
      if (recurso === "corretores") return resp({ encontrados: [{ idcorretor: 341, nome: "Corretor" }] });
      if (recurso === "corretorCadastro") return resp({ consulta: { corretor: [{ nome: "Corretor", documento: "22222222222", informacoes_bancarias: [{ banco: "Banco C", agencia: "1", conta: "2" }] }] } });
      if (recurso === "timeDoCorretor") {
        expect(opcoes?.parametros).toEqual({ idcorretor: "341" });
        return resp({ consulta: consultaTime });
      }
      if (recurso === "usuariosAdm") return resp({ encontrados: [{ idusuario: 11, usuario: "Gerente Exemplo", perfil: "Gerente Domma" }] });
      if (recurso === "usuarioAdmCadastro")
        return resp({ consulta: { usuarios: [{ nome: "Gerente Exemplo", documento: "33333333333", dados_faturamento: { idbanco_faturamento: 237, numero_agencia_faturamento: "0001", numero_conta_faturamento: "10", digito_conta_faturamento: "1" } }] } });
      return resp({ encontrados: [] });
    }) as typeof buscarNoCV;

  it("acha o time pelo corretor da reserva e traz o gerente com os dados bancários", async () => {
    const r = await buscarVenda({ idreserva: "1230" }, montarBusca(timeEncontrado));
    const g = r.pessoas.find((p) => p.nome === "Gerente Exemplo");
    expect(g).toMatchObject({ para: "UA", quem: "11", banco: "Bradesco", documento: "333.333.333-33" });
    expect(r.avisos.join(" ")).not.toMatch(/Gestão de Times/);
  });

  it("corretor fora de qualquer time: avisa e não inventa gerente", async () => {
    const r = await buscarVenda({ idreserva: "1230" }, montarBusca({ encontrado: false, incompleto: false, consultados: 3, totalTimes: 3 }));
    expect(r.pessoas.some((p) => p.nome === "Gerente Exemplo")).toBe(false);
    expect(r.avisos.join(" ")).toMatch(/não está em nenhum time/);
  });

  it("falha na consulta de times não derruba a busca da reserva", async () => {
    const busca = (async (recurso: string, ...resto: unknown[]) => {
      if (recurso === "timeDoCorretor") throw new Error("falhou");
      return (montarBusca(null) as unknown as (r: string, ...x: unknown[]) => Promise<RespostaBusca>)(recurso, ...resto);
    }) as unknown as typeof buscarNoCV;
    const r = await buscarVenda({ idreserva: "1230" }, busca);
    expect(r.achou).toBe(true);
    expect(r.avisos.join(" ")).toMatch(/Gestão de Times/);
  });
});

describe("beneficiários fixos", () => {
  it("Diretor House e Diretor de Vendas são sempre as mesmas pessoas", () => {
    expect(pessoaFixa("diretor", [], pessoaDoCV)?.nome.valor).toBe("Carolina Salgado");
    expect(pessoaFixa("diretorVendas", [], pessoaDoCV)?.nome.valor).toBe("Yuri Ricardo Salvador");
    expect(pessoaFixa("gerente", [], pessoaDoCV)).toBeNull();
    expect(pessoaFixa("corretor", [], pessoaDoCV)).toBeNull();
  });

  it("Marcos é o gerente de treinamento e cultura: valor fixo de R$ 300, à parte do gerente do time", () => {
    const p = pessoaGerenteTreinamento([], pessoaDoCV);
    expect(p.nome.valor).toBe("Marcos Antônio da Silva Tomé");
    expect(p.valorFixoCentavos).toBe(30000);
    const doCV = [{ ...pessoaGerente({ idusuario: "9", usuario: "Marcos Antonio da Silva Tomé", perfil: "Gerente" }, ""), documento: "111.111.111-11" }];
    const comCadastro = pessoaGerenteTreinamento(doCV, pessoaDoCV);
    expect(comCadastro.documento.valor).toBe("111.111.111-11");
    expect(comCadastro.valorFixoCentavos).toBe(30000);
    expect(ehGerenteTreinamento("MARCOS ANTONIO DA SILVA TOME")).toBe(true);
    expect(ehGerenteTreinamento("Outro Gerente")).toBe(false);
  });

  it("se o CV lista a mesma pessoa, usa o cadastro do CV (com CPF e banco)", () => {
    const doCV = [{ ...pessoaGerente({ idusuario: "5", usuario: "Yuri Ricardo Salvador", perfil: "Diretor de Vendas" }, ""), documento: "111.111.111-11", banco: "Itaú" }];
    const p = pessoaFixa("diretorVendas", doCV, pessoaDoCV)!;
    expect(p.documento.valor).toBe("111.111.111-11");
    // O código do Yuri no CV é o 44 (fixo no código), mesmo que a lista traga outro idusuario.
    expect(p.cv).toEqual({ para: "UA", quem: "44" });
  });
});

describe("coordenador do time", () => {
  it("é o usuário do time com perfil de coordenador, e não o gerente", async () => {
    const { coordenadoresDoTime, pessoaCoordenador } = await import("../gerentes");
    const t = lerTimeDoCorretor(timeEncontrado)!;
    const coords = coordenadoresDoTime(t, [{ idusuario: 10, perfil: "Coordenador de Vendas" }, { idusuario: 11, perfil: "Gerente Domma" }] as never);
    expect(coords.map((c) => c.usuario)).toEqual(["Coordenador Exemplo"]);
    expect(pessoaCoordenador(coords[0])).toMatchObject({ para: "UA", quem: "10", perfil: "Coordenador de Vendas" });
    expect(coordenadoresDoTime({ ...t, usuarios: [t.usuarios[1]] }, [])).toEqual([]);
  });
});
