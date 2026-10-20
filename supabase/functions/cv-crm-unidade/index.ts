import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://simuladordomma.lovable.app",
  "https://688c47e7-7f73-4f84-a18f-5ec19c14cfca.lovableproject.com",
  "https://id-preview--688c47e7-7f73-4f84-a18f-5ec19c14cfca.lovable.app",
  "https://simulador-domma.vercel.app",
  "https://simulador-pi-seven.vercel.app",
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
  "http://localhost:8080",
  "http://localhost:8081",
  "http://localhost:3000",
  "http://localhost:4200",
];

const ALLOWED_ORIGINS = Array.from(
  new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    ...(Deno.env.get("ALLOWED_ORIGIN") ?? "")
      .split(",").map((o) => o.trim()).filter(Boolean),
  ])
);

function isLovablePreviewOrigin(origin: string) {
  return /^https:\/\/[a-z0-9-]+\.lovable(app|project\.com)$/i.test(origin);
}
function isVercelPreviewOrigin(origin: string) {
  // URLs de deploy do time no Vercel. O sufixo do time nao pode ser registrado
  // por terceiros, entao o padrao continua restrito.
  return /^https:\/\/simulador[a-z0-9-]*-dommaincs-projects\.vercel\.app$/i.test(origin);
}
function isAllowedOrigin(origin: string) {
  if (!origin || origin === "null") return true;
  return ALLOWED_ORIGINS.includes(origin) || isLovablePreviewOrigin(origin) || isVercelPreviewOrigin(origin);
}
function getCorsHeaders(origin: string) {
  const allowed = isAllowedOrigin(origin) ? (origin || "*") : "";
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Origin": allowed,
  };
}

const cache = new Map<string, { at: number; data: unknown }>();
const TTL_MS = 5 * 60_000;

const str = (v: any) => (v == null || v === false) ? "" : String(v);
const num = (v: any): number | null => {
  if (v == null || v === '' || v === false) return null;
  const n = parseFloat(String(v).replace(/\./g, '').replace(',', '.'));
  return isNaN(n) || n <= 0 ? null : n;
};

/** Consulta uma unidade no CV CRM (com cache de 5 min). Lança erro se a API recusar. */
async function consultarUnidade(
  idEmpreendimento: string,
  idUnidade: string,
): Promise<{ data: any; cache: "HIT" | "MISS" }> {
  const cacheKey = `${idEmpreendimento}::${idUnidade}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return { data: hit.data, cache: "HIT" };

  const EMAIL  = Deno.env.get("CVCRM_UNIDADE_EMAIL")  ?? Deno.env.get("CVCRM_EMAIL")  ?? "";
  const TOKEN  = Deno.env.get("CVCRM_UNIDADE_TOKEN")  ?? Deno.env.get("CVCRM_TOKEN")  ?? "";
  const DOMAIN = Deno.env.get("CVCRM_DOMAIN") ?? "";

  const url = `${DOMAIN}/api/v1/cadastros/empreendimentos/${encodeURIComponent(String(idEmpreendimento))}/unidades/${encodeURIComponent(String(idUnidade))}`;

  const res = await fetch(url, {
    method: "GET",
    headers: { email: EMAIL, token: TOKEN, accept: "application/json" },
  });

  if (!res.ok) {
    const errBody = await res.text();
    console.log(`[cv-crm-unidade] error ${res.status}:`, errBody.slice(0, 300));
    throw new Error(`CVCRM API error: ${res.status}`);
  }

  const json = await res.json();

  let item: any = json;
  if (json && typeof json === "object") {
    if (Array.isArray(json)) {
      item = json[0] ?? {};
    } else if (Array.isArray(json.dados)) {
      item = json.dados[0] ?? {};
    } else if (json.dados && typeof json.dados === "object") {
      item = json.dados;
    }
  }

  const result = {
    area_privativa:  str(item.area_privativa  ?? item.areaPrivativa  ?? item.area_priv    ?? ""),
    area_comum:      str(item.area_comum      ?? item.areaComum      ?? item.area_external ?? ""),
    area_total:      str(item.area_total      ?? item.areaTotal      ?? item.area          ?? ""),
    tipologia:       str(item.tipologia       ?? item.tipo_unidade   ?? item.tipoUnidade   ?? item.tipo ?? ""),
    vagas_garagem:   str(item.vagas_garagem   ?? item.vagasGaragem   ?? item.vagas         ?? item.qtd_vagas ?? item.numVagas ?? ""),
    pavimento:       str(item.pavimento       ?? item.andar          ?? item.numero_andar  ?? item.andar_unidade ?? item.pavimento_unidade ?? ""),
    valor_avaliacao: num(item.valor_avaliacao ?? item.valorAvaliacao ?? item.vl_avaliacao  ?? item.valor_laudo ?? item.preco_avaliacao ?? item.precavaliacao ?? item.valor_imovel ?? item.valorImovel),
    _raw: [item],
  };

  cache.set(cacheKey, { at: Date.now(), data: result });
  return { data: result, cache: "MISS" };
}

serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (!isAllowedOrigin(origin)) {
    return new Response(JSON.stringify({ error: "Origin not allowed" }), {
      status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { idEmpreendimento, idUnidade, idsUnidade } = body;
    const json = { ...corsHeaders, "Content-Type": "application/json" };

    // Modo em lote: a Tabela de Valores (PDF) busca no CV todas as unidades de uma vez.
    // Falha em uma unidade não derruba as demais — ela volta como null e entra em `falhas`.
    if (idEmpreendimento && Array.isArray(idsUnidade)) {
      const ids = [...new Set(idsUnidade.map((v: unknown) => String(v)))];
      if (!/^[\w-]+$/.test(String(idEmpreendimento)) || ids.length === 0 || ids.length > 300 ||
          ids.some((v) => !/^[\w-]+$/.test(v))) {
        return new Response(JSON.stringify({ error: "idsUnidade inválido" }), { status: 400, headers: json });
      }

      const unidades: Record<string, unknown> = {};
      let falhas = 0;
      let amostra: any = null;
      let proximo = 0;
      const trabalhador = async () => {
        while (proximo < ids.length) {
          const id = ids[proximo++];
          try {
            const { data } = await consultarUnidade(String(idEmpreendimento), id);
            const { _raw, ...resto } = data;
            unidades[id] = resto;
            if (amostra === null) amostra = _raw?.[0] ?? null;
          } catch {
            falhas++;
            unidades[id] = null;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(8, ids.length) }, trabalhador));

      return new Response(
        JSON.stringify({ unidades, falhas, campos: amostra ? Object.keys(amostra) : [], amostra }),
        { headers: json },
      );
    }

    if (!idEmpreendimento || !idUnidade) {
      return new Response(JSON.stringify({ error: "idEmpreendimento e idUnidade são obrigatórios" }), {
        status: 400, headers: json,
      });
    }

    const { data, cache: estadoCache } = await consultarUnidade(String(idEmpreendimento), String(idUnidade));
    return new Response(JSON.stringify(data), {
      headers: { ...json, "X-Cache": estadoCache },
    });
  } catch (e: any) {
    console.log("[cv-crm-unidade] exception:", e?.message ?? e);
    return new Response(JSON.stringify({ error: e?.message ?? "Erro interno" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
