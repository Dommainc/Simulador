import { describe, expect, it } from "vitest";
import { documentoDoTitulo, documentoPRCdaNF } from "../documento";

describe("número do documento do título", () => {
  it("NF (padrão) mantém o formato que já foi enviado: OS2026-00003-<credor>", () => {
    expect(documentoDoTitulo("OS-2026-00003", 1234)).toBe("OS2026-00003-1234");
    expect(documentoDoTitulo("OS-2026-00003", 1234, "nf")).toBe("OS2026-00003-1234");
  });

  it("PRC usa o prefixo PRC no lugar de OS", () => {
    expect(documentoDoTitulo("OS-2026-00003", 1234, "prc")).toBe("PRC2026-00003-1234");
  });

  it("PRC e NF da mesma OS e do mesmo credor nunca têm o mesmo número", () => {
    expect(documentoDoTitulo("OS-2026-00003", 7, "prc")).not.toBe(documentoDoTitulo("OS-2026-00003", 7, "nf"));
  });
});

describe("PRC correspondente a uma NF", () => {
  it("troca só o prefixo: mesma OS, mesmo credor", () => {
    expect(documentoPRCdaNF("OS2026-00003-101")).toBe("PRC2026-00003-101");
    expect(documentoPRCdaNF("OS2026-00003-101-2")).toBe("PRC2026-00003-101-2");
  });

  it("é o inverso de gerar a PRC pelo mesmo número de OS e credor", () => {
    expect(documentoPRCdaNF(documentoDoTitulo("OS-2026-00007", 55, "nf"))).toBe(documentoDoTitulo("OS-2026-00007", 55, "prc"));
  });
});
