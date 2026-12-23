/**
 * cv-andamento: atualiza a etapa no CV das simulações com pré-cadastro (só leitura no CV).
 *
 * Quem chama:
 *  - a rotina diária (pg_cron), com o cabeçalho x-cron-secret;
 *  - a tela Meus registros, com a sessão do usuário. Nesse caso só roda se a última leitura
 *    tem mais de 30 minutos (3, se ela falhou); a resposta traz só contagens, nunca dados de clientes.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { lerResposta, montarRequisicao } from "../_shared/comissoes/cvHttp.ts";
import { comEspera, LimiteDoCv, limitouConsultas, precisaAtualizar, sincronizarAndamento, type LerPagina } from "../_shared/andamentoCv.ts";
import { bancoDoAndamento, reservarRodada } from "../_shared/andamentoCvBanco.ts";

const env = (nome: string) => (Deno.env.get(nome) ?? "").trim();

const ORIGENS = new Set([
  "https://simulador-domma.vercel.app",
  "https://simulador-pi-seven.vercel.app",
  "http://localhost:5173",
  "http://localhost:8080",
  "http://localhost:8081",
  ...env("ALLOWED_ORIGIN").split(",").map((o) => o.trim()).filter(Boolean),
]);
const origemLiberada = (o: string) => ORIGENS.has(o) || /^https:\/\/simulador[a-z0-9-]*-dommaincs-projects\.vercel\.app$/i.test(o);
const cors = (origem: string) => ({
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Origin": origemLiberada(origem) ? origem : "",
});
const json = (status: number, corpo: unknown, h: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...h, "Content-Type": "application/json" } });

function hostDoCV(dominio: string): string {
  const d = dominio.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return d.includes(".") ? d : `${d}.cvcrm.com.br`;
}

/** GET com corpo no CVDW (o fetch não permite corpo em GET; a conexão é aberta à mão). */
async function getComCorpo(host: string, caminho: string, headers: Record<string, string>, corpo: string) {
  const conexao = await Deno.connectTls({ hostname: host, port: 443 });
  let esgotou = false;
  const relogio = setTimeout(() => { esgotou = true; conexao.close(); }, 25_000);
  const partes: Uint8Array[] = [];
  try {
    const pedido = montarRequisicao(host, caminho, headers, corpo);
    for (let enviado = 0; enviado < pedido.length; ) enviado += await conexao.write(pedido.subarray(enviado));
    const buffer = new Uint8Array(65536);
    for (;;) {
      const n = await conexao.read(buffer);
      if (n === null) break;
      partes.push(buffer.slice(0, n));
    }
  } catch (e) {
    if (esgotou) throw new Error("tempo esgotado ao falar com o CV");
    if (!partes.length) throw e;
  } finally {
    clearTimeout(relogio);
    if (!esgotou) conexao.close();
  }
  const tudo = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let pos = 0;
  for (const p of partes) { tudo.set(p, pos); pos += p.length; }
  return lerResposta(tudo);
}

const lerDoCvdw: LerPagina = async (caminho, pagina, aPartirDe) => {
  const parametros: Record<string, unknown> = { pagina, registros_por_pagina: 500 };
  if (aPartirDe) parametros.a_partir_data_referencia = aPartirDe;
  const r = await getComCorpo(
    hostDoCV(env("CVCRM_DOMAIN")),
    `/api/v1/cvdw${caminho}`,
    { email: env("CVCRM_EMAIL"), token: env("CVCRM_TOKEN_V3") || env("CVCRM_TOKEN"), accept: "application/json", "content-type": "application/json" },
    JSON.stringify(parametros),
  );
  if (r.status === 204) return { dados: [], total_de_paginas: 0 };
  if (r.status !== 200) {
    const limites = Object.entries(r.headers).filter(([k]) => /retry|rate|limit/.test(k)).map(([k, v]) => `${k}=${v}`).join(" ");
    console.log(`[cv-andamento] CV ${r.status} em ${caminho} pág. ${pagina}: ${r.corpo.replace(/\s+/g, " ").slice(0, 200)} ${limites}`);
  }
  if (limitouConsultas(r.status, r.corpo)) throw new LimiteDoCv(`CV respondeu ${r.status} em ${caminho}`);
  if (r.status !== 200) throw new Error(`CV respondeu ${r.status} em ${caminho}`);
  const j = JSON.parse(r.corpo || "{}");
  return { dados: Array.isArray(j?.dados) ? j.dados : [], total_de_paginas: Number(j?.total_de_paginas) || 0 };
};

serve(async (req) => {
  const origem = req.headers.get("origin") ?? "";
  const h = cors(origem);
  if (req.method === "OPTIONS") return new Response(null, { headers: h });

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const banco = bancoDoAndamento(admin);

  // Rotina diária: servidor para servidor, sem Origin. O segredo compartilhado prova quem é.
  const segredo = env("CRON_SECRET");
  const recebido = req.headers.get("x-cron-secret") ?? "";
  if (segredo && recebido) {
    if (recebido !== segredo) return json(401, { error: "Unauthorized" });
    try {
      return json(200, await sincronizarAndamento({ ...banco, ler: comEspera(lerDoCvdw) }));
    } catch (e) {
      console.log("[cv-andamento] falha na rotina:", (e as Error)?.message ?? e);
      return json(502, { error: "Falha ao ler o CV" });
    }
  }

  if (!origemLiberada(origem)) return json(403, { error: "Origin not allowed" }, h);
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization") ?? "")?.[1];
  if (!token) return json(401, { error: "Unauthorized" }, h);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return json(401, { error: "Unauthorized" }, h);

  try {
    const { data: cfg } = await admin.from("cv_andamento_config").select("sincronizado_em, ultimo_erro").eq("id", true).maybeSingle();
    if (!precisaAtualizar(cfg?.sincronizado_em, new Date(), cfg?.ultimo_erro)) return json(200, { atualizado: false, sincronizado_em: cfg?.sincronizado_em }, h);
    if (!(await reservarRodada(admin, cfg?.sincronizado_em ?? null))) return json(200, { atualizado: false }, h);
    const resumo = await sincronizarAndamento({ ...banco, ler: comEspera(lerDoCvdw) });
    return json(200, { atualizado: true, ...resumo }, h);
  } catch (e) {
    console.log("[cv-andamento] falha:", (e as Error)?.message ?? e);
    return json(502, { error: "Falha ao ler o CV" }, h);
  }
});
