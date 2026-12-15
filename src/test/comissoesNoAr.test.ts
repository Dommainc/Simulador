// @vitest-environment node
/** O que só existe quando o módulo de comissões roda no Supabase: cliente, função do servidor e carga dos dados. */
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { afterEach, describe, expect, it, vi } from "vitest";
import { atenderSienge, type AmbienteSienge } from "../../supabase/functions/_shared/comissoes/siengeProxy";
import { gerar, SAIDA } from "../../scripts/comissoes/gerar-funcao.mjs";
import { conferirCarga, prepararCarga } from "../../scripts/comissoes/carregar-no-supabase.mjs";

const cliente = vi.hoisted(() => {
  const select = vi.fn(() => "consulta");
  return {
    select,
    from: vi.fn(() => ({ select })),
    rpc: vi.fn(),
    invoke: vi.fn(),
    storage: vi.fn(),
  };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: cliente.from, rpc: cliente.rpc, functions: { invoke: cliente.invoke }, storage: { from: cliente.storage } },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("cliente no Supabase", () => {
  async function noSupabase() {
    vi.stubEnv("VITE_COMISSOES_BANCO", "supabase");
    return await import("@/lib/comissoes/banco");
  }

  it("usa os nomes do banco nas tabelas, relações e funções", async () => {
    const { banco, pisoLocal, comissoesDisponivel } = await noSupabase();
    banco.from("regras").select("*, regra_papeis(*)");
    expect(cliente.from).toHaveBeenCalledWith("comissoes_regras");
    expect(cliente.select).toHaveBeenCalledWith("*, regra_papeis:comissoes_regra_papeis(*)", undefined);
    await banco.rpc("emitir_os", { p_tipo: "comissao" });
    expect(cliente.rpc).toHaveBeenCalledWith("comissoes_emitir_os", { p_tipo: "comissao" });
    expect(comissoesDisponivel).toBe(true);
    // No ar valem só as permissões do banco.
    expect(pisoLocal).toBe(false);
  });

  it("chama a função única do servidor, com a rota", async () => {
    const { banco, chamarComissoes } = await noSupabase();
    cliente.invoke.mockResolvedValue({ data: { data: { consultados: 2 } }, error: null });
    await banco.functions.invoke("sienge-proxy", { body: { recurso: "empresas" } });
    expect(cliente.invoke).toHaveBeenLastCalledWith("comissoes", { body: { rota: "sienge-proxy", corpo: { recurso: "empresas" } } });
    await expect(chamarComissoes("/pagamentos")).resolves.toEqual({ consultados: 2 });
    expect(cliente.invoke).toHaveBeenLastCalledWith("comissoes", { body: { rota: "pagamentos", corpo: {} } });
  });

  it("mostra o motivo que o servidor devolveu", async () => {
    const { chamarComissoes } = await noSupabase();
    cliente.invoke.mockResolvedValue({ data: null, error: { message: "non-2xx", context: new Response('{"message":"Conta bloqueada."}', { status: 403 }) } });
    await expect(chamarComissoes("/portal")).rejects.toThrow("Conta bloqueada.");
  });
});

describe("envio ao Sienge", () => {
  it("avisa para não reenviar quando o título foi criado mas o registro falhou", async () => {
    const amb: AmbienteSienge = {
      subdominio: "exemplo", usuario: "u", senha: "s", escritaLigada: true, pode: () => true,
      fetch: (async () => new Response("", { status: 201, headers: { location: "https://x/bills/10" } })) as typeof fetch,
      jaEnviado: async () => false,
      registrarEnvio: async () => {
        throw new Error("banco fora do ar");
      },
    };
    const titulo = {
      debtorId: 1, creditorId: 2, documentIdentificationId: "PRC", documentNumber: "PRC2026-00001-2", issueDate: "2026-12-10",
      installmentsNumber: 1, indexId: 0, baseDate: "2026-12-01", billDate: "2026-12-10", dueDate: "2027-01-10", totalInvoiceAmount: 10,
      budgetCategories: [{ costCenterId: 1, paymentCategoriesId: "1", percentage: 100 }],
    };
    const r = await atenderSienge({ recurso: "criarTitulo", titulo }, amb);
    expect(r.corpo).toMatchObject({ erro: "envio_nao_registrado" });
    expect((r.corpo as { mensagem: string }).mensagem).toContain("Não envie de novo");
  });
});

/** Empacota a função do Supabase trocando a biblioteca da internet e o Deno por versões de mentira. */
async function ligarFuncao(tabelas: Record<string, Record<string, unknown>[]>, segredos: Record<string, string> = {}) {
  const r = await build({
    entryPoints: ["supabase/functions/comissoes/index.ts"],
    bundle: true, format: "iife", write: false,
    plugins: [{
      name: "supabase-de-mentira",
      setup(b) {
        b.onResolve({ filter: /^https:/ }, () => ({ path: "supabase", namespace: "mentira" }));
        b.onLoad({ filter: /.*/, namespace: "mentira" }, () => ({ contents: "export const createClient = () => globalThis.__admin;" }));
      },
    }],
  });
  const admin = {
    auth: { getUser: async (token: string) => ({ data: { user: token === "valido" ? { id: "u1" } : null }, error: null }) },
    from(tabela: string) {
      let linhas = tabelas[tabela] ?? [];
      const q = {
        select: () => q,
        order: () => q,
        eq: (c: string, v: unknown) => ((linhas = linhas.filter((l) => l[c] === v)), q),
        limit: (n: number) => ((linhas = linhas.slice(0, n)), q),
        range: (de: number, ate: number) => ((linhas = linhas.slice(de, ate + 1)), q),
        maybeSingle: async () => ({ data: linhas[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok),
      };
      return q;
    },
  };
  let atender!: (req: Request) => Promise<Response>;
  const deno = { env: { get: (n: string) => segredos[n] }, serve: (f: typeof atender) => (atender = f) };
  (globalThis as Record<string, unknown>).__admin = admin;
  new Function("Deno", r.outputFiles[0].text)(deno);
  return async (rota: string, corpo: unknown = {}, token = "valido") => {
    const resposta = await atender(new Request("https://f/comissoes", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ rota, corpo }) }));
    return { status: resposta.status, corpo: await resposta.json() };
  };
}

const pessoa = (permissoes: string[], idCv: string | null = null) => ({
  profiles: [{ user_id: "u1", cvcrm_corretor_id: idCv, is_blocked: false }],
  usuario_perfil: [{ user_id: "u1", perfil_id: "p1" }],
  perfil_permissoes: permissoes.map((permissao) => ({ perfil_id: "p1", permissao })),
});

describe("função comissoes no Supabase", () => {
  it("recusa quem não está logado", async () => {
    const chamar = await ligarFuncao(pessoa([]));
    expect((await chamar("portal", {}, "outro")).status).toBe(401);
  });

  it("não aceita a permissão antiga do computador como permissão de enviar", async () => {
    const chamar = await ligarFuncao(pessoa(["empreendimentos.gerenciar", "conferencia_cv.ver"]));
    expect((await chamar("pagamentos")).status).toBe(403);
  });

  it("entrega o portal vazio a quem não tem vínculo com o CV", async () => {
    const chamar = await ligarFuncao(pessoa(["comissoes.ver_proprias"]));
    const r = await chamar("portal");
    expect(r).toMatchObject({ status: 200, corpo: { data: { vinculado: false, linhas: [] } } });
  });

  it("monta o portal do corretor a partir do banco", async () => {
    const chamar = await ligarFuncao({ ...pessoa(["comissoes.ver_proprias"], "77"), comissoes_ordens_servico: [], comissoes_beneficiarios: [], comissoes_regras: [], comissoes_configuracoes: [] });
    expect(await chamar("portal")).toMatchObject({ status: 200, corpo: { data: { vinculado: true, linhas: [], avisos: [] } } });
  });

  it("diz o que falta quando o CV não foi configurado", async () => {
    const chamar = await ligarFuncao(pessoa(["comissoes.lancar"]));
    expect(await chamar("cv-proxy")).toMatchObject({ status: 503, corpo: { erro: "cv_nao_configurado" } });
  });

  it("não envia título com a escrita no Sienge desligada", async () => {
    const chamar = await ligarFuncao(pessoa(["comissoes.enviar"]), { SIENGE_SUBDOMINIO: "exemplo", SIENGE_USUARIO: "u", SIENGE_SENHA: "s" });
    expect(await chamar("sienge-proxy", { recurso: "criarTitulo", titulo: {} })).toMatchObject({ status: 403, corpo: { erro: "escrita_desligada" } });
  });

  it("usa as mesmas regras da tela (arquivo gerado em dia)", async () => {
    const limpo = (s: string) => s.replace(/\r\n/g, "\n");
    expect(limpo(readFileSync(SAIDA, "utf-8"))).toBe(limpo(await gerar()));
  });
});

describe("carga dos dados", () => {
  const dados: Record<string, Record<string, unknown>[]> = {
    configuracoes: [{ chave: "sienge_robo_substituicao", valor: "ligado" }],
    sienge_empresas: [{ codigo: 1, nome: "MAD", tipo: "mad", cnpj: null, criado_em: "2026-01-01" }],
    regra_papeis: [{ id: "p", regra_id: "sumiu", papel: "gerente" }],
  };
  const carga = prepararCarga((n: string) => dados[n] ?? []);
  const linhas = (n: string) => carga.find((t: { local: string }) => t.local === n).linhas;

  it("leva o robô em teste seco", () => {
    expect(linhas("configuracoes")).toEqual([{ chave: "sienge_robo_substituicao", valor: "teste_seco" }]);
  });

  it("manda só as colunas do banco e deixa o vazio com o padrão", () => {
    expect(linhas("sienge_empresas")).toEqual([{ codigo: 1, nome: "MAD", tipo: "mad" }]);
  });

  it("aponta referência quebrada antes de gravar", () => {
    expect(conferirCarga(carga)).toEqual(['papel "gerente" aponta para uma regra que não existe']);
  });
});
