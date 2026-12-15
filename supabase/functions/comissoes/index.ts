// Servidor do módulo de comissões no Supabase (o mesmo papel de dev/comissoesLocal.ts no computador).
//   POST { rota: "cv-proxy" | "sienge-proxy" | "pagamentos" | "portal", corpo }
// Quem chama é identificado pelo token do Supabase; as permissões vêm do perfil da pessoa. Credenciais do CV e do
// Sienge vêm dos segredos do projeto e nunca saem daqui. Escrita no CV e no Sienge só com o interruptor ligado
// (CVCRM_PERMITIR_COMISSAO / SIENGE_PERMITIR_ENVIO).
// regras.gerado.js é montado de src/ por scripts/comissoes/gerar-funcao.mjs.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { atenderCV, type AmbienteCV } from "../_shared/comissoes/cvProxy.ts";
import { atenderSienge, type AmbienteSienge } from "../_shared/comissoes/siengeProxy.ts";
import { lerResposta, montarRequisicao, type RespostaHTTP } from "../_shared/comissoes/cvHttp.ts";
import { limparSegredo } from "../_shared/comissoes/cvFiltro.ts";
import { atualizarPagamentos, ErroDeAcesso, portalDoCorretor, type DadosComissoes } from "../_shared/comissoes/rotinas.ts";
import { acessoComissoes, diaDoPagamento, linhasDasOS, ordenarLinhas, resumir } from "./regras.gerado.js";

const env = (nome: string) => (Deno.env.get(nome) ?? "").trim();
const segredo = (nome: string) => limparSegredo(env(nome)).valor;
const ligado = (nome: string) => /^(sim|true|1)$/i.test(env(nome));
const log = (mensagem: string) => console.log(`[comissoes] ${mensagem}`);

const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const ORIGENS = new Set([
  "https://simulador-domma.vercel.app",
  "https://simulador-pi-seven.vercel.app",
  "http://localhost:8080",
  ...env("ALLOWED_ORIGIN").split(",").map((o) => o.trim()).filter(Boolean),
]);
const origemLiberada = (o: string) => ORIGENS.has(o) || /^https:\/\/simulador[a-z0-9-]*-dommaincs-projects\.vercel\.app$/i.test(o);
const cors = (origem: string) => ({
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Origin": origemLiberada(origem) ? origem : "",
});

class ErroDePedido extends Error {
  constructor(public status: number, mensagem: string) {
    super(mensagem);
  }
}

type Quem = { lancar: boolean; enviar: boolean; configurar: boolean; verProprias: boolean; idCorretorCv: string | null };

function exigir<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

async function identificar(autorizacao: string | null): Promise<Quem> {
  const token = /^Bearer\s+(.+)$/i.exec(autorizacao ?? "")?.[1];
  if (!token) throw new ErroDePedido(401, "Entre no sistema para usar o módulo de comissões.");
  const { data, error } = await admin.auth.getUser(token);
  const userId = data?.user?.id;
  if (error || !userId) throw new ErroDePedido(401, "Sessão inválida.");
  const perfil = exigir(await admin.from("profiles").select("cvcrm_corretor_id, is_blocked").eq("user_id", userId).maybeSingle());
  if (perfil?.is_blocked) throw new ErroDePedido(403, "Conta bloqueada.");
  const [vinculo] = exigir(await admin.from("usuario_perfil").select("perfil_id").eq("user_id", userId).limit(1)) ?? [];
  const chaves = new Set<string>();
  if (vinculo?.perfil_id) {
    for (const p of exigir(await admin.from("perfil_permissoes").select("permissao").eq("perfil_id", vinculo.perfil_id)) ?? []) chaves.add(p.permissao);
  }
  const idCv = String(perfil?.cvcrm_corretor_id ?? "").trim() || null;
  const a = acessoComissoes((c: string) => chaves.has(c), { pisoLocal: false, temCorretorCv: !!idCv });
  return { ...a, idCorretorCv: idCv };
}

const podeNo = (quem: Quem) => (acao: "ler" | "enviar" | "configurar") =>
  acao === "ler" ? quem.lancar || quem.enviar || quem.configurar : acao === "enviar" ? quem.enviar : quem.configurar;

/** "domma", "domma.cvcrm.com.br" ou "https://domma.cvcrm.com.br/" → https://domma.cvcrm.com.br */
function baseDoCV(dominio: string): string {
  const d = dominio.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return `https://${d.includes(".") ? d : `${d}.cvcrm.com.br`}`;
}

/** GET com corpo (o CV lê os parâmetros do corpo): o fetch não permite, então a conexão é aberta à mão. */
async function requisitarComCorpo(url: URL, headers: Record<string, string>, corpo: string): Promise<RespostaHTTP> {
  const conexao = await Deno.connectTls({ hostname: url.hostname, port: Number(url.port) || 443 });
  let esgotou = false;
  const relogio = setTimeout(() => {
    esgotou = true;
    conexao.close();
  }, 25_000);
  const partes: Uint8Array[] = [];
  try {
    const pedido = montarRequisicao(url.hostname, `${url.pathname}${url.search}`, headers, corpo);
    for (let enviado = 0; enviado < pedido.length; ) enviado += await conexao.write(pedido.subarray(enviado));
    const buffer = new Uint8Array(65536);
    for (;;) {
      const n = await conexao.read(buffer);
      if (n === null) break;
      partes.push(buffer.slice(0, n));
    }
  } catch (e) {
    // Há servidores que fecham sem encerrar o TLS direito: com resposta recebida, vale o que chegou.
    if (esgotou) throw new Error("tempo esgotado ao falar com o CV");
    if (!partes.length) throw e;
  } finally {
    clearTimeout(relogio);
    if (!esgotou) conexao.close();
  }
  const tudo = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let posicao = 0;
  for (const p of partes) {
    tudo.set(p, posicao);
    posicao += p.length;
  }
  return lerResposta(tudo);
}

function ambienteCV(quem: Quem): AmbienteCV | null {
  const token = limparSegredo(env("CVCRM_TOKEN"));
  if (!env("CVCRM_DOMAIN") || !token.valido) return null;
  return {
    base: baseDoCV(env("CVCRM_DOMAIN")),
    token: token.valor,
    email: segredo("CVCRM_EMAIL") || undefined,
    senha: segredo("CVCRM_SENHA") || undefined,
    tokenV3: segredo("CVCRM_TOKEN_V3") || undefined,
    reservasEscrita: env("CVCRM_RESERVAS_ESCRITA").split(",").map((s) => s.trim()).filter(Boolean),
    escritaLigada: ligado("CVCRM_PERMITIR_COMISSAO"),
    pode: podeNo(quem),
    requisitarComCorpo,
    fetch,
    log,
  };
}

function ambienteSienge(quem: Quem): AmbienteSienge {
  return {
    subdominio: segredo("SIENGE_SUBDOMINIO"),
    usuario: segredo("SIENGE_USUARIO"),
    senha: segredo("SIENGE_SENHA"),
    escritaLigada: ligado("SIENGE_PERMITIR_ENVIO"),
    pode: podeNo(quem),
    fetch,
    // Sem conseguir conferir a trava, não envia (o erro sobe).
    jaEnviado: async (documento) => !!exigir(await admin.from("comissoes_configuracoes").select("chave").eq("chave", `sienge_titulo_${documento}`).maybeSingle()),
    registrarEnvio: async (documento, registro) => {
      for (let tentativa = 1; ; tentativa++) {
        const { error } = await admin.from("comissoes_configuracoes").upsert({ chave: `sienge_titulo_${documento}`, valor: JSON.stringify(registro) });
        if (!error) return;
        if (tentativa === 3) throw new Error(error.message);
        await new Promise((r) => setTimeout(r, 1000 * tentativa));
      }
    },
    log,
  };
}

/** Lê a tabela inteira em partes (o Supabase devolve no máximo 1000 linhas por consulta). */
async function lerTudo(tabela: string, ordem: string): Promise<Record<string, unknown>[]> {
  const todas: Record<string, unknown>[] = [];
  for (let de = 0; ; de += 1000) {
    const parte = exigir(await admin.from(tabela).select("*").order(ordem).range(de, de + 999)) ?? [];
    todas.push(...parte);
    if (parte.length < 1000) return todas;
  }
}

const dados: DadosComissoes = {
  configuracoes: async () => new Map((await lerTudo("comissoes_configuracoes", "chave")).map((c) => [String(c.chave), String(c.valor)])),
  gravarConfig: async (chave, valor) => {
    exigir(await admin.from("comissoes_configuracoes").upsert({ chave, valor }));
  },
  linhas: (tabela) => lerTudo(`comissoes_${tabela}`, "id"),
};

async function atender(rota: string, corpo: Record<string, unknown>, quem: Quem): Promise<{ status: number; corpo: unknown }> {
  if (rota === "cv-proxy") {
    const ambiente = ambienteCV(quem);
    if (!ambiente) return { status: 503, corpo: { erro: "cv_nao_configurado", mensagem: "Faltam CVCRM_DOMAIN e CVCRM_TOKEN nos segredos do Supabase." } };
    return await atenderCV(corpo, ambiente);
  }
  if (rota === "sienge-proxy") return await atenderSienge(corpo, ambienteSienge(quem));
  // A leitura de pagamento no Sienge vale mesmo para quem não lança vendas.
  const sienge = ambienteSienge({ ...quem, lancar: true });
  if (rota === "pagamentos") {
    if (!quem.enviar) throw new ErroDePedido(403, "Só quem envia ao Sienge atualiza os pagamentos.");
    const documentos = Array.isArray(corpo.documentos) ? corpo.documentos.map(String) : null;
    return { status: 200, corpo: { data: await atualizarPagamentos(dados, sienge, documentos, true) } };
  }
  if (rota === "portal") {
    const comoCorretor = corpo.comoCorretor != null ? String(corpo.comoCorretor) : null;
    const regras = { linhasDasOS, ordenarLinhas, resumir, diaDoPagamento };
    return { status: 200, corpo: { data: await portalDoCorretor(quem, comoCorretor, { dados, sienge, regras }) } };
  }
  throw new ErroDePedido(404, "Rota desconhecida.");
}

Deno.serve(async (req: Request) => {
  const cabecalhos = cors(req.headers.get("origin") ?? "");
  const json = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...cabecalhos, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cabecalhos });
  if (req.method !== "POST") return json(405, { message: "Use POST." });
  try {
    const quem = await identificar(req.headers.get("authorization"));
    const pedido = await req.json().catch(() => ({}));
    const r = await atender(String(pedido?.rota ?? ""), pedido?.corpo ?? {}, quem);
    return json(r.status, r.corpo);
  } catch (e) {
    if (e instanceof ErroDePedido || e instanceof ErroDeAcesso) return json(e.status, { message: e.message });
    const motivo = e instanceof Error ? e.message : String(e);
    log(`falha: ${motivo}`);
    return json(500, { message: motivo });
  }
});
