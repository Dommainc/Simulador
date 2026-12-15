import { describe, expect, it, vi } from "vitest";
import { etapaDaLinha, titulosDaOS } from "../titulos";

// Estes casos descrevem o fluxo com a PRC, hoje desligada: continuam valendo para quando ela voltar.
vi.mock("@/lib/comissoes/sienge/prc", () => ({ PRC_LIGADA: true }));

describe("títulos de uma OS no Sienge", () => {
  const enviados = ["PRC2026-00003-101", "PRC2026-00003-102", "OS2026-00003-101", "PRC2026-00004-101", "OS2026-00004-205"];

  it("separa PRC e NF da OS, sem pegar as de outra OS", () => {
    expect(titulosDaOS(enviados, "OS-2026-00003")).toEqual({ prc: ["PRC2026-00003-101", "PRC2026-00003-102"], nf: ["OS2026-00003-101"] });
  });

  it("OS sem nenhum título enviado volta vazia", () => {
    expect(titulosDaOS(enviados, "OS-2026-00009")).toEqual({ prc: [], nf: [] });
  });

  it("OS 3 não confunde com OS 30 (o hífen final faz parte do prefixo)", () => {
    expect(titulosDaOS(["OS2026-00030-101"], "OS-2026-00003")).toEqual({ prc: [], nf: [] });
  });
});

describe("etapa de cada linha de comissão", () => {
  it("sem PRC: prevista, aguardando o envio da PRC", () => {
    expect(etapaDaLinha({ prc: false, nf: false, paga: false })).toEqual({ etapa: "prevista", andamento: "OS gerada, aguardando envio da PRC" });
  });

  it("PRC enviada e sem NF: prevista, aguardando a NF", () => {
    expect(etapaDaLinha({ prc: true, nf: false, paga: false })).toEqual({ etapa: "prevista", andamento: "PRC no Sienge, aguardando NF" });
  });

  it("NF criada e sem baixa: pendente", () => {
    expect(etapaDaLinha({ prc: true, nf: true, paga: false })).toEqual({ etapa: "pendente", andamento: "NF criada, aguardando baixa" });
  });

  it("NF baixada: paga", () => {
    expect(etapaDaLinha({ prc: true, nf: true, paga: true })).toEqual({ etapa: "paga", andamento: "Pago" });
  });

  it("NF criada sem PRC registrada (títulos antigos) também fica pendente", () => {
    expect(etapaDaLinha({ prc: false, nf: true, paga: false }).etapa).toBe("pendente");
  });

  it("baixa sem NF registrada não conta como paga", () => {
    expect(etapaDaLinha({ prc: true, nf: false, paga: true }).etapa).toBe("prevista");
  });
});
