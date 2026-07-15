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
  "http://localhost:3000",
  "http://localhost:8080",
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
  // Sem origin = Electron app ou chamada server-side → permitir
  if (!origin || origin === "null") return true;
  return (
    ALLOWED_ORIGINS.includes(origin) ||
    isLovablePreviewOrigin(origin) ||
    isVercelPreviewOrigin(origin)
  );
}
function getCorsHeaders(origin: string) {
  const allowed = isAllowedOrigin(origin) ? (origin || "*") : "";
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Origin": allowed,
  };
}

// Cache em memória por 60s
const cache = new Map<string, { at: number; data: unknown }>();
const TTL_MS = 60_000;

/** Busca todas as páginas e retorna o array completo de dados */
async function fetchAllPages(baseUrl: string, email: string, token: string): Promise<any[]> {
  const all: any[] = [];
  let pagina = 1;

  while (true) {
    const url = `${baseUrl}?pagina=${pagina}`;
    const res = await fetch(url, {
      method: "GET",
      headers: { email, token, accept: "application/json" },
    });

    if (!res.ok) {
      const body = await res.text();
      console.log(`[cv-crm-mapa] page ${pagina} error ${res.status}:`, body.slice(0, 200));
      throw new Error(`CVCRM API error: ${res.status}`);
    }

    const json = await res.json();
    const dados: any[] = json.dados ?? [];
    all.push(...dados);

    const pag = json.paginacao ?? {};
    const totalPaginas: number = pag.total_de_paginas ?? 1;

    console.log(`[cv-crm-mapa] page ${pagina}/${totalPaginas} — ${dados.length} units`);

    if (pagina >= totalPaginas) break;
    pagina++;
  }

  return all;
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

    const { idEmpreendimento } = await req.json();
    if (!idEmpreendimento || !/^[\w-]+$/.test(String(idEmpreendimento))) {
      return new Response(JSON.stringify({ error: "idEmpreendimento inválido" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const key = String(idEmpreendimento);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) {
      return new Response(JSON.stringify(hit.data), {
        headers: { ...corsHeaders, "Content-Type": "application/json", "X-Cache": "HIT" },
      });
    }

    const EMAIL  = Deno.env.get("CVCRM_EMAIL")  ?? "";
    const TOKEN  = Deno.env.get("CVCRM_TOKEN")  ?? "";
    const DOMAIN = Deno.env.get("CVCRM_DOMAIN") ?? "";

    const baseUrl = `${DOMAIN}/api/v1/comercial/mapadisponibilidade/${encodeURIComponent(key)}`;
    const dados = await fetchAllPages(baseUrl, EMAIL, TOKEN);

    // Log dos campos disponíveis no primeiro item para diagnóstico
    if (dados.length > 0) {
      console.log("[cv-crm-mapa] campos disponíveis no item:", Object.keys(dados[0]).join(", "));
      console.log("[cv-crm-mapa] amostra item[0]:", JSON.stringify(dados[0]));
    }

    const result = { dados };
    cache.set(key, { at: Date.now(), data: result });

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json", "X-Cache": "MISS" },
    });
  } catch (e: any) {
    console.log("[cv-crm-mapa] exception:", e?.message ?? e);
    return new Response(JSON.stringify({ error: e?.message ?? "Erro interno" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
