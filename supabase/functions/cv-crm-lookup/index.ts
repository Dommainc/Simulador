import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://simuladordomma.lovable.app",
  "https://688c47e7-7f73-4f84-a18f-5ec19c14cfca.lovableproject.com",
  "https://id-preview--688c47e7-7f73-4f84-a18f-5ec19c14cfca.lovable.app",
];

const ALLOWED_ORIGINS = Array.from(
  new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    ...(Deno.env.get("ALLOWED_ORIGIN") ?? "")
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean),
  ])
);

function isLovablePreviewOrigin(origin: string) {
  return /^https:\/\/[a-z0-9-]+\.lovable(app|project\.com)$/i.test(origin);
}

function isAllowedOrigin(origin: string) {
  if (!origin) return true;
  return ALLOWED_ORIGINS.includes(origin) || isLovablePreviewOrigin(origin);
}

function getCorsHeaders(origin: string) {
  const allowed = isAllowedOrigin(origin) ? (origin || "*") : "";
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
    "Access-Control-Allow-Origin": allowed,
  };
}

// Mapa oficial confirmado na tela "Estado Civil (Integrações)" do CV CRM da Domma
const EC: Record<number, string> = {
  1: "Solteiro",
  2: "Casado",
  3: "Viúvo",
  4: "Divorciado",
  5: "Separado",
};

serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (ALLOWED_ORIGINS.length === 0) {
    return new Response(
      JSON.stringify({ error: "ALLOWED_ORIGIN not configured" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  if (!isAllowedOrigin(origin)) {
    console.log("[cv-crm-lookup] Blocked origin:", origin, "| Allowed:", ALLOWED_ORIGINS);
    return new Response(
      JSON.stringify({ error: "Origin not allowed" }),
      { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    // Authenticate the caller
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

    const { id } = await req.json();
    if (!id || !/^[\w-]+$/.test(String(id))) {
      return new Response(JSON.stringify({ error: "ID inválido" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const EMAIL  = Deno.env.get("CVCRM_EMAIL")  ?? "";
    const TOKEN  = Deno.env.get("CVCRM_TOKEN")  ?? "";
    const DOMAIN = Deno.env.get("CVCRM_DOMAIN") ?? "";

    const url = `${DOMAIN}/api/v1/comercial/precadastro/${id}`;
    console.log("[cv-crm-lookup] Fetching:", url);

    const res = await fetch(url, {
      method: "GET",
      headers: { "email": EMAIL, "token": TOKEN, "Content-Type": "application/json" },
    });

    console.log("[cv-crm-lookup] CV CRM response status:", res.status);

    if (!res.ok) {
      const errBody = await res.text();
      console.log("[cv-crm-lookup] CV CRM error body:", errBody);
      return new Response(JSON.stringify({ error: "Pré-cadastro não encontrado" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await res.json();
    console.log("[cv-crm-lookup] CV CRM keys:", Object.keys(data));
    const pre  = data?.precadastros?.[0];
    if (!pre) {
      console.log("[cv-crm-lookup] No precadastros found in response. Full data:", JSON.stringify(data).substring(0, 500));
      return new Response(JSON.stringify({ error: "Pré-cadastro não encontrado" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const c = pre.cliente ?? {};
    const rendaTotal     = parseFloat(String(pre.renda_total             ?? "0")) || 0;
    const rendaPrincipal = parseFloat(String(pre.renda_cliente_principal ?? "0")) || 0;
    const rendaAssociado = Math.max(0, rendaTotal - rendaPrincipal);
    const numAssociados  = Math.max(1, (pre.associados ?? []).length);

    console.log("[cv-crm-lookup] Raw estado_civil principal:", JSON.stringify(c.estado_civil), "type:", typeof c.estado_civil);
    (pre.associados ?? []).forEach((a: any, i: number) => {
      console.log(`[cv-crm-lookup] Raw estado_civil associado[${i}]:`, JSON.stringify(a.estado_civil), "type:", typeof a.estado_civil);
    });

    const ecPrincipal = EC[Number(c.estado_civil)] ?? "";

    const resultado = {
      cliente: {
        nome:         c.nome      ?? "",
        documento:    c.documento ?? "",
        telefone:     c.telefone  ?? "",
        email:        c.email     ?? "",
        data_nasc:    c.data_nasc ?? "",
        estado_civil: ecPrincipal,
        renda:        rendaPrincipal,
      },
      associados: (pre.associados ?? []).map((a: any) => ({
        nome:            a.nome            ?? "",
        documento:       a.documento       ?? "",
        telefone:        a.telefone        ?? "",
        email:           a.email           ?? "",
        data_nasc:       a.data_nasc       ?? "",
        estado_civil:    EC[Number(a.estado_civil)] ?? "",
        tipo_associacao: a.tipo_associacao ?? "Segundo Proponente",
        renda:           rendaAssociado / numAssociados,
      })),
      financeiro: {
        valor_avaliacao:     pre.valor_avaliacao     ?? "0",
        valor_aprovado:      pre.valor_aprovado      ?? "0",
        valor_subsidio:      pre.valor_subsidio      ?? "0",
        valor_fgts:          pre.valor_fgts          ?? "0",
        valor_prestacao:     pre.valor_prestacao     ?? "0",
        prazo_financiamento: pre.prazo_financiamento ?? "0",
        renda_total:         rendaTotal,
      },
      intermediario: {
        imobiliaria_name: pre.imobiliaria?.nome            ?? "",
        corretor_name:    pre.corretor?.nome               ?? "",
        corretor_email:   pre.corretor?.email              ?? "",
        cca_company_name: pre.empresa_correspondente?.nome ?? "",
      },
      empreendimento_nome: pre.empreendimento?.nome ?? "",
    };

    return new Response(JSON.stringify(resultado), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Erro interno" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
