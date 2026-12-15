import { describe, expect, it, vi } from "vitest";
import { entradaExemplo } from "@/lib/comissoes/os/exemplo";
import { montarDadosOS } from "@/lib/comissoes/os/montar";
import { registroDaOS, resumirRegistros } from "@/lib/comissoes/os/registros";
import type { OrdemServico } from "@/lib/comissoes/os/emissao";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

describe("registros de comissão: etapa de cada OS", () => {
  const dados = montarDadosOS(entradaExemplo());
  const os = (numero: string, extra: Partial<OrdemServico> = {}) =>
    ({ id: numero, numero, tipo: "comissao", status: "gerada", snapshot: dados, criado_em: "2026-12-01T12:00:00Z", venda_chave: dados.vendaChave, ...extra }) as unknown as OrdemServico;

  it("sem nada no Sienge: a enviar", () => {
    const r = registroDaOS(os("OS-2026-00010"), new Set(), {});
    expect(r.etapa).toBe("a-enviar");
    expect(r.marcos).toEqual({ os: true, prc: false, nf: false, pago: false });
  });

  it("com PRC (ou NF em aberto): no Sienge; com todas as NFs baixadas: paga", () => {
    const comPRC = registroDaOS(os("OS-2026-00010"), new Set(["PRC2026-00010-1874"]), {});
    expect(comPRC.etapa).toBe("no-sienge");
    const enviados = new Set(["PRC2026-00010-1874", "OS2026-00010-1874", "OS2026-00010-15"]);
    const parcial = registroDaOS(os("OS-2026-00010"), enviados, { "OS2026-00010-1874": { pago: true, dataPagamento: "2027-01-10" } });
    expect(parcial).toMatchObject({ etapa: "no-sienge", pagos: 1, totalNF: 2 });
    const paga = registroDaOS(os("OS-2026-00010"), enviados, {
      "OS2026-00010-1874": { pago: true, dataPagamento: "2027-01-10" },
      "OS2026-00010-15": { pago: true, dataPagamento: "2027-01-12" },
    });
    expect(paga).toMatchObject({ etapa: "paga", ultimaBaixa: "2027-01-12" });
    expect(paga.marcos.pago).toBe(true);
  });

  it("cancelada fica fora do resumo", () => {
    const registros = [registroDaOS(os("OS-2026-00010"), new Set(), {}), registroDaOS(os("OS-2026-00011", { status: "cancelada" }), new Set(), {})];
    const resumo = resumirRegistros(registros, new Date("2026-12-15T12:00:00Z"));
    expect(registros[1].etapa).toBe("cancelada");
    expect(resumo.mes).toEqual({ qtd: 1, centavos: dados.totalCentavos });
    expect(resumo.aEnviar.qtd).toBe(1);
    expect(resumo.pagas.qtd).toBe(0);
  });
});
