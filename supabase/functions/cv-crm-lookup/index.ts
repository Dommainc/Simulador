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

    console.log("CV CRM lookup - CPF:", cpfLimpo);
    console.log("CV CRM lookup - Domain:", CV_DOMAIN);
    console.log("CV CRM lookup - Email:", CV_EMAIL);
    console.log("CV CRM lookup - Token length:", CV_TOKEN.length);

    // Tentativa 1: pré-cadastro (leads/prospectos)
    const url1 = `${CV_DOMAIN}/api/cvio/precadastro?cpf=${cpfLimpo}`;
    console.log("CV CRM lookup - Trying URL 1:", url1);
    let response = await fetch(url1, {
      headers: {
        email: CV_EMAIL,
        token: CV_TOKEN,
        "Content-Type": "application/json",
      },
    });
    const body1 = await response.text();
    console.log("CV CRM lookup - URL 1 status:", response.status, "body:", body1);

    // Tentativa 2: fallback para cliente final
    if (!response.ok) {
      const url2 = `${CV_DOMAIN}/api/v1/pessoas/clientes?cpf=${cpfLimpo}`;
      console.log("CV CRM lookup - Trying URL 2:", url2);
      response = await fetch(url2, {
        headers: {
          email: CV_EMAIL,
          token: CV_TOKEN,
          "Content-Type": "application/json",
        },
      });
      const body2 = await response.text();
      console.log("CV CRM lookup - URL 2 status:", response.status, "body:", body2);

      if (!response.ok) {
        return new Response(
          JSON.stringify({ error: "Cliente não encontrado no CV CRM", details: { url1_status: response.status, url1_body: body1, url2_body: body2 } }),
          {
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const data = JSON.parse(body2);
      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = JSON.parse(body1);
    return new Response(JSON.stringify(data), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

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
