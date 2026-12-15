// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { iniciarSubstituicao, substituirPendente, type Contexto } from "../../dev/comissoes/substituirAgora";
import { novoPedido } from "@/lib/comissoes/sienge/filaSubstituicao";

const pedido = {
  id: "p1",
  criado_em: "2026-12-10T10:00:00.000Z",
  ...novoPedido({ documentoPRC: "PRC2026-00008-101", billIdPRC: 10, documentoNF: "OS2026-00008-101", billIdNF: 11, numeroOS: "OS-2026-00008", beneficiario: "Corretor", valorCentavos: 100 }),
};

function montar({ modo = "teste_seco", escritaLigada = true, substituir = async () => {}, env = {} }: { modo?: string; escritaLigada?: boolean; substituir?: () => Promise<void>; env?: Record<string, string> } = {}) {
  const tela = { substituir: vi.fn(substituir), fotografar: vi.fn(async () => null), bloqueio: () => null, fechar: vi.fn(async () => {}) };
  const criarTela = vi.fn(() => tela);
  const armazem = { lerConfig: vi.fn(() => modo), linhas: vi.fn(() => [pedido]), reivindicarSubstituicao: vi.fn(() => pedido), terminarSubstituicao: vi.fn() };
  const contexto = {
    armazem,
    env: { SIENGE_SUBDOMINIO: "empresa", SIENGE_USUARIO: "api", SIENGE_SENHA: "segredo-api", ...env },
    escritaLigada,
    raiz: "/raiz",
    log: () => {},
    criarTela,
    criarApi: () => ({ tituloBaixado: async () => false }),
  } as unknown as Contexto;
  return { contexto, armazem, tela, criarTela };
}

describe("Substituir agora (robô rodando no computador local)", () => {
  it("executa o pedido clicado e grava o resultado", async () => {
    const { contexto, armazem, tela, criarTela } = montar();
    const inicio = iniciarSubstituicao("p1", contexto);
    if (!("fim" in inicio)) throw new Error(inicio.motivo);
    await inicio.fim;
    expect(armazem.reivindicarSubstituicao).toHaveBeenCalledWith("teste_seco", expect.any(Date), "p1");
    expect(tela.substituir).toHaveBeenCalledWith(expect.objectContaining({ billIdPRC: 10, billIdNF: 11, efetuar: false }));
    expect(armazem.terminarSubstituicao).toHaveBeenCalledWith("p1", expect.objectContaining({ ok: true, testeSeco: true }), null);
    expect(tela.fechar).toHaveBeenCalled();
    // Sem usuário e senha do robô, a janela precisa aparecer para a pessoa entrar.
    expect(criarTela).toHaveBeenCalledWith(expect.objectContaining({ usuario: "", visivel: true }));
  });

  it("não começa um segundo enquanto o primeiro não termina", async () => {
    let liberar = () => {};
    const { contexto, tela } = montar({ substituir: () => new Promise<void>((r) => (liberar = r)) });
    const primeiro = iniciarSubstituicao("p1", contexto);
    if (!("fim" in primeiro)) throw new Error(primeiro.motivo);
    expect(iniciarSubstituicao("p1", contexto)).toEqual({ ok: false, motivo: expect.stringContaining("já está fazendo") });
    await vi.waitFor(() => expect(tela.substituir).toHaveBeenCalled());
    liberar();
    await primeiro.fim;
  });

  it("sozinho: com usuário e senha do robô, pega o pedido da fila sem clique e sem abrir janela", async () => {
    const { contexto, armazem, criarTela } = montar({ env: { SIENGE_ROBO_USUARIO: "robo@teste.test", SIENGE_ROBO_SENHA: "senha-de-teste" } });
    const inicio = substituirPendente(contexto);
    if (!inicio || !("fim" in inicio)) throw new Error("não começou");
    await inicio.fim;
    expect(armazem.reivindicarSubstituicao).toHaveBeenCalledWith("teste_seco", expect.any(Date), "p1");
    expect(criarTela).toHaveBeenCalledWith(expect.objectContaining({ usuario: "robo@teste.test", visivel: false }));
  });

  it("sozinho: sem login configurado nem sessão salva, deixa o pedido na fila", () => {
    const { contexto, armazem } = montar();
    expect(substituirPendente(contexto)).toBeNull();
    expect(armazem.reivindicarSubstituicao).not.toHaveBeenCalled();
  });

  it("desligado, ou sem escrita liberada no modo para valer: não tira nada da fila", () => {
    for (const opcoes of [{ modo: "desligado" }, { modo: "ligado", escritaLigada: false }]) {
      const { contexto, armazem } = montar(opcoes);
      expect(iniciarSubstituicao("p1", contexto).ok).toBe(false);
      expect(armazem.reivindicarSubstituicao).not.toHaveBeenCalled();
    }
  });
});
