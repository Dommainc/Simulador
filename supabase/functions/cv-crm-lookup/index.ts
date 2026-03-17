import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { cpf } = await req.json();
    if (!cpf) {
      return new Response(JSON.stringify({ error: "CPF obrigatório" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const CV_EMAIL = Deno.env.get("CVCRM_EMAIL") ?? "";
    const CV_TOKEN = Deno.env.get("CVCRM_TOKEN") ?? "";
    const CV_DOMAIN = Deno.env.get("CVCRM_DOMAIN") ?? "";

    const cpfLimpo = cpf.replace(/\D/g, "");

    // Tentativa 1: pré-cadastro (leads/prospectos)
    let response = await fetch(
      `${CV_DOMAIN}/api/cvio/precadastro?cpf=${cpfLimpo}`,
      {
        headers: {
          email: CV_EMAIL,
          token: CV_TOKEN,
          "Content-Type": "application/json",
        },
      }
    );

    // Tentativa 2: fallback para cliente final
    if (!response.ok) {
      response = await fetch(
        `${CV_DOMAIN}/api/v1/pessoas/clientes?cpf=${cpfLimpo}`,
        {
          headers: {
            email: CV_EMAIL,
            token: CV_TOKEN,
            "Content-Type": "application/json",
          },
        }
      );
    }

    if (!response.ok) {
      return new Response(
        JSON.stringify({ error: "Cliente não encontrado no CV CRM" }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const data = await response.json();
    return new Response(JSON.stringify(data), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: "Erro interno" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
