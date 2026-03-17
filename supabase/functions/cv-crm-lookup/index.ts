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
    const { id } = await req.json();

    if (!id) {
      return new Response(JSON.stringify({ error: "ID obrigatório" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const CV_EMAIL  = Deno.env.get("CVCRM_EMAIL")  ?? "";
    const CV_TOKEN  = Deno.env.get("CVCRM_TOKEN")  ?? "";
    const CV_DOMAIN = (Deno.env.get("CVCRM_DOMAIN") ?? "").replace(/\/+$/, "");

    // Sanitiza o ID: remove #, espaços e caracteres especiais
    const cleanId = String(id).replace(/[^a-zA-Z0-9]/g, "");
    const url = `${CV_DOMAIN}/api/v1/comercial/precadastro/${cleanId}`;
    console.log("CV CRM lookup - URL:", url);

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "email": CV_EMAIL,
        "token": CV_TOKEN,
        "Content-Type": "application/json",
      },
    });

    const bodyText = await response.text();
    console.log("CV CRM lookup - Status:", response.status, "Body:", bodyText);

    if (!response.ok) {
      return new Response(
        JSON.stringify({ error: "Pré-cadastro não encontrado no CV CRM", status: response.status }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = JSON.parse(bodyText);
    return new Response(JSON.stringify(data), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("CV CRM lookup - Error:", error);
    return new Response(
      JSON.stringify({ error: "Erro interno na Edge Function" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
