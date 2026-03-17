import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ESTADO_CIVIL_MAP: Record<number, string> = {
  1: "Solteiro",
  2: "Casado",
  3: "Divorciado",
  4: "Viúvo",
  5: "Separado Judicialmente",
  6: "União Estável",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { id } = await req.json();
    if (!id) {
      return new Response(JSON.stringify({ error: "ID obrigatório" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const CV_EMAIL  = Deno.env.get("CVCRM_EMAIL")  ?? "";
    const CV_TOKEN  = Deno.env.get("CVCRM_TOKEN")  ?? "";
    const CV_DOMAIN = Deno.env.get("CVCRM_DOMAIN") ?? "";

    const response = await fetch(
      `${CV_DOMAIN}/api/v1/comercial/precadastro/${id}`,
      {
        method: "GET",
        headers: {
          "email": CV_EMAIL,
          "token": CV_TOKEN,
          "Content-Type": "application/json",
        },
      }
    );

    if (!response.ok) {
      return new Response(
        JSON.stringify({ error: "Pré-cadastro não encontrado no CV CRM" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    const pre = data?.precadastros?.[0];

    if (!pre) {
      return new Response(
        JSON.stringify({ error: "Pré-cadastro não encontrado" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const c = pre.cliente;

    const associados = (pre.associados || []).map((a: any) => ({
      nome:            a.nome            || '',
      documento:       a.documento       || '',
      telefone:        a.telefone        || '',
      email:           a.email           || '',
      data_nasc:       a.data_nasc       || '',
      estado_civil:    ESTADO_CIVIL_MAP[a.estado_civil] || '',
      tipo_associacao: a.tipo_associacao || 'Segundo Proponente',
    }));

    const resultado = {
      cliente: {
        nome:         c?.nome         || '',
        documento:    c?.documento    || '',
        telefone:     c?.telefone     || '',
        email:        c?.email        || '',
        data_nasc:    c?.data_nasc    || '',
        estado_civil: ESTADO_CIVIL_MAP[c?.estado_civil] || '',
        renda:        pre.renda_cliente_principal || '0',
      },
      associados,
      financeiro: {
        valor_avaliacao:     pre.valor_avaliacao     || '0',
        valor_aprovado:      pre.valor_aprovado      || '0',
        valor_subsidio:      pre.valor_subsidio      || '0',
        valor_fgts:          pre.valor_fgts          || '0',
        valor_prestacao:     pre.valor_prestacao     || '0',
        prazo_financiamento: pre.prazo_financiamento || '0',
        renda_total:         pre.renda_total         || '0',
      },
    };

    return new Response(JSON.stringify(resultado), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch {
    return new Response(
      JSON.stringify({ error: "Erro interno na Edge Function" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
