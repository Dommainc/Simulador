import { beforeEach, describe, expect, it, vi } from "vitest";

const supa = vi.hoisted(() => ({ select: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/comissoes/banco", () => ({
  banco: {
    from: () => ({
      select: () => ({ in: supa.select }),
      upsert: supa.upsert,
    }),
  },
}));

import { lerEnvioCV, lerFixos, lerParametros, salvarParametros } from "../repositorio";

beforeEach(() => vi.clearAllMocks());

describe("repositório de configurações", () => {
  it("lê os valores salvos e completa com os padrões", async () => {
    supa.select.mockResolvedValue({ data: [{ chave: "cv_enviar_erp", valor: "sim" }], error: null });
    const v = await lerParametros("cv");
    expect(v.cv_enviar_erp).toBe("sim");
    expect(v.cv_forma_pagamento).toBe("PI12");
    expect((await lerEnvioCV()).enviarErp).toBe(true);
  });

  it("sem nada salvo, devolve os padrões dos valores fixos", async () => {
    supa.select.mockResolvedValue({ data: [], error: null });
    expect(await lerFixos()).toMatchObject({ valorCoordenadorCentavos: 20000, diretorHouse: { quem: "137" } });
  });

  it("propaga o erro do banco", async () => {
    supa.select.mockResolvedValue({ data: null, error: new Error("sem acesso") });
    await expect(lerParametros("sienge")).rejects.toThrow("sem acesso");
  });

  it("grava só as chaves informadas, sem espaços nas pontas", async () => {
    supa.upsert.mockResolvedValue({ error: null });
    await salvarParametros({ cv_forma_pagamento: " PI12 ", cv_enviar_erp: "nao" });
    expect(supa.upsert).toHaveBeenCalledWith([
      { chave: "cv_forma_pagamento", valor: "PI12" },
      { chave: "cv_enviar_erp", valor: "nao" },
    ]);
    supa.upsert.mockClear();
    await salvarParametros({});
    expect(supa.upsert).not.toHaveBeenCalled();
  });
});
