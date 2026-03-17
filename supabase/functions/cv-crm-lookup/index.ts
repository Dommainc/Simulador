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
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const CV_EMAIL  = Deno.env.get("CVCRM_EMAIL")  ?? "";
    const CV_TOKEN  = Deno.env.get("CVCRM_TOKEN")  ?? "";
    const CV_DOMAIN = (Deno.env.get("CVCRM_DOMAIN") ?? "").replace(/\/+$/, "");

    const headers = {
      "email": CV_EMAIL,
      "token": CV_TOKEN,
      "Content-Type": "application/json",
    };

    const cleanId = String(id).replace(/[^a-zA-Z0-9]/g, "");

    // Chamada 1: buscar o pré-cadastro pelo ID
    const precadastroRes = await fetch(
      `${CV_DOMAIN}/api/v1/comercial/precadastro/${cleanId}`,
      { method: "GET", headers }
    );

    const precadastroText = await precadastroRes.text();
    console.log("CV CRM precadastro - Status:", precadastroRes.status, "Body:", precadastroText);

    if (!precadastroRes.ok) {
      return new Response(
        JSON.stringify({ error: "Pré-cadastro não encontrado no CV CRM", status: precadastroRes.status }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const precadastroData = JSON.parse(precadastroText);
    const precadastro = precadastroData?.precadastros?.[0];

    if (!precadastro) {
      return new Response(
        JSON.stringify({ error: "Pré-cadastro não encontrado" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const clienteBasico = precadastro.cliente;
    const idCliente = clienteBasico?.id;

    // Chamada 2: buscar dados completos do cliente (RG, endereço, profissão etc.)
    let clienteCompleto: any = {};
    if (idCliente) {
      const clienteRes = await fetch(
        `${CV_DOMAIN}/api/v1/pessoas/clientes/${idCliente}`,
        { method: "GET", headers }
      );
      const clienteText = await clienteRes.text();
      console.log("CV CRM cliente - Status:", clienteRes.status, "Body:", clienteText);
      if (clienteRes.ok) {
        const clienteData = JSON.parse(clienteText);
        clienteCompleto = clienteData?.clientes?.[0] || clienteData || {};
      }
    }

    // Montar resposta combinada
    const resultado = {
      nome:           clienteBasico?.nome || '',
      documento:      clienteBasico?.documento || '',
      telefone:       clienteBasico?.telefone || '',
      email:          clienteBasico?.email || '',
      data_nasc:      clienteBasico?.data_nasc || '',
      estado_civil:   ESTADO_CIVIL_MAP[clienteBasico?.estado_civil] || '',
      rg:             clienteCompleto?.rg || clienteCompleto?.identidade || '',
      profissao:      clienteCompleto?.profissao || clienteCompleto?.ocupacao || '',
      cep:            clienteCompleto?.cep || clienteCompleto?.endereco?.cep || '',
      endereco:       clienteCompleto?.endereco || clienteCompleto?.logradouro || '',
      bairro:         clienteCompleto?.bairro || clienteCompleto?.endereco?.bairro || '',
      renda_principal:    precadastro?.renda_cliente_principal || '',
      valor_aprovado:     precadastro?.valor_aprovado || '',
      valor_subsidio:     precadastro?.valor_subsidio || '',
      valor_fgts:         precadastro?.valor_fgts || '',
      primeira_prestacao: precadastro?.valor_prestacao || '',
    };

    return new Response(JSON.stringify(resultado), {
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
