import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import GestaoComissoes from "../GestaoComissoes";

const acesso = vi.hoisted(() => ({ atual: { lancar: false, enviar: false, configurar: false, verProprias: false, email: "", idCorretorCv: null, carregando: false } }));
vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => acesso.atual }));
const pagina = vi.hoisted(() => (nome: string) => async () => {
  const React = await import("react");
  return {
    default: ({ embutida, reservaInicial, tipoInicial }: { embutida?: boolean; reservaInicial?: string; tipoInicial?: string }) =>
      React.createElement("div", null, "página " + nome + (embutida ? " (embutida)" : "") + (reservaInicial ? ` (reserva ${reservaInicial}, ${tipoInicial})` : "")),
  };
});
vi.mock("@/pages/comissoes/Historico", pagina("histórico"));
vi.mock("@/pages/comissoes/NovaVenda", pagina("nova venda"));
vi.mock("@/pages/comissoes/RegistroComissao", pagina("registro"));
vi.mock("@/pages/comissoes/APagar", pagina("a pagar"));
vi.mock("@/components/comissoes/AvisoModoTeste", () => ({ AvisoModoTeste: () => null }));

const como = (p: Partial<typeof acesso.atual>) => {
  acesso.atual = { lancar: false, enviar: false, configurar: false, verProprias: false, email: "", idCorretorCv: null, carregando: false, ...p };
};
const renderizar = (url = "/dashboard/comissoes") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <GestaoComissoes />
    </MemoryRouter>,
  );

afterEach(cleanup);

describe("gestão de comissões (operação)", () => {
  it("abre direto nos registros por simulação, sem abas, com atalho para os parâmetros no painel", async () => {
    como({ lancar: true, enviar: true });
    renderizar();
    expect(await screen.findByText("página histórico (embutida)")).toBeTruthy();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(screen.getByRole("link", { name: /Parâmetros de comissões/ }).getAttribute("href")).toBe("/dashboard/admin?aba=comissoes");
  });

  it("?aba=pagar mostra o que há a pagar no lugar dos registros", async () => {
    como({ enviar: true });
    renderizar("/dashboard/comissoes?aba=pagar");
    expect(await screen.findByText("página a pagar")).toBeTruthy();
    expect(screen.queryByText("página histórico (embutida)")).toBeNull();
    expect(screen.getByRole("button", { name: "A pagar" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("?novo=comissao abre o fluxo de nova comissão para quem lança", async () => {
    como({ lancar: true });
    renderizar("/dashboard/comissoes?novo=comissao");
    expect(await screen.findByText("página nova venda")).toBeTruthy();
  });

  it("?novo=premio também abre o fluxo (prêmio)", async () => {
    como({ lancar: true });
    renderizar("/dashboard/comissoes?novo=premio");
    expect(await screen.findByText("página nova venda")).toBeTruthy();
  });

  it("?reserva=<id>&tipo= abre a tela da reserva com o ID e o tipo", async () => {
    como({ lancar: true });
    renderizar("/dashboard/comissoes?reserva=1230&tipo=premio");
    expect(await screen.findByText("página nova venda (reserva 1230, premio)")).toBeTruthy();
  });

  it("quem só configura não abre a reserva: fica nos registros", async () => {
    como({ configurar: true });
    renderizar("/dashboard/comissoes?reserva=1230");
    expect(await screen.findByText("página histórico (embutida)")).toBeTruthy();
  });

  it("quem só configura não abre o fluxo de nova comissão: fica nos registros", async () => {
    como({ configurar: true });
    renderizar("/dashboard/comissoes?novo=comissao");
    expect(await screen.findByText("página histórico (embutida)")).toBeTruthy();
  });

  it("?os=<id> abre o registro da OS", async () => {
    como({ enviar: true });
    renderizar("/dashboard/comissoes?os=os-1");
    expect(await screen.findByText("página registro")).toBeTruthy();
  });

  it("sem nenhuma permissão do módulo, mostra acesso não liberado", async () => {
    como({});
    renderizar();
    expect(await screen.findByText("Acesso não liberado")).toBeTruthy();
  });
});

describe("painel administrativo: aba Comissões", () => {
  const painel = readFileSync(join(process.cwd(), "src/pages/admin/AdminPanel.tsx"), "utf-8");

  it("a área Comissões só aparece no ambiente local e para quem tem alguma permissão do módulo", () => {
    expect(painel).toMatch(/gereComissoes: comissoesDisponivel && podeGerirComissoes\(/);
    expect(painel).toContain("<SecoesComissoes ids={['regras']} />");
  });

  it("a aba aberta vai na URL (?aba=), para a Gestão apontar direto para ela", () => {
    expect(painel).toContain("params.get('aba')");
  });
});
