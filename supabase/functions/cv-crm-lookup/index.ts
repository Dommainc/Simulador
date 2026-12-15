import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://simuladordomma.lovable.app",
  "https://688c47e7-7f73-4f84-a18f-5ec19c14cfca.lovableproject.com",
  "https://id-preview--688c47e7-7f73-4f84-a18f-5ec19c14cfca.lovable.app",
  "https://simulador-domma.vercel.app",
  "https://simulador-pi-seven.vercel.app",
  "http://localhost:5173",
  "http://localhost:8080",
  "http://localhost:8081",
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

function isVercelPreviewOrigin(origin: string) {
  // URLs de deploy do time no Vercel. O sufixo do time nao pode ser registrado
  // por terceiros, entao o padrao continua restrito.
  return /^https:\/\/simulador[a-z0-9-]*-dommaincs-projects\.vercel\.app$/i.test(origin);
}

function isAllowedOrigin(origin: string) {
  if (!origin) return true;
  return ALLOWED_ORIGINS.includes(origin) || isLovablePreviewOrigin(origin) || isVercelPreviewOrigin(origin);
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

// Mapeamento observado no CV CRM da Domma — indexação base-1
const EC: Record<number, string> = {
  1: "Casado",
  2: "Divorciado",
  3: "Separado",
  4: "Solteiro",
  5: "Viúvo",
};

/**
 * O CVCRM não documenta o nome do campo que identifica o corretor dono do
 * pré-cadastro. Tentamos os nomes plausíveis e registramos o objeto recebido,
 * para confirmar o campo real na primeira consulta em produção.
 */
function extrairIdCorretor(pre: any): string | null {
  const c = pre?.corretor;
  if (!c) return null;
  const bruto =
    c.id ?? c.idcorretor ?? c.id_corretor ?? c.idCorretor ??
    c.corretor_id ?? c.codigo ?? c.codigo_corretor ?? null;
  if (bruto === null || bruto === undefined || String(bruto).trim() === "") return null;
  return String(bruto).trim();
}

/**
 * RG da pessoa no pré-cadastro. O CVCRM não documenta o nome do campo, então
 * tentamos os nomes plausíveis (o campo existe no cadastro do cliente no CV).
 * O número chega às vezes dentro de um objeto (ex.: { numero, orgao_emissor }).
 */
function extrairRg(p: any): string {
  if (!p) return "";
  const bruto =
    p.rg ?? p.RG ?? p.numero_rg ?? p.rg_numero ?? p.documento_rg ??
    p.identidade ?? p.numero_identidade ?? p.registro_geral ?? null;
  if (bruto === null || bruto === undefined) return "";
  if (typeof bruto === "object") {
    return String(bruto.numero ?? bruto.number ?? bruto.valor ?? "").trim();
  }
  return String(bruto).trim();
}

interface DecisaoAcesso {
  permitido: boolean;
  papel: string;
  corretorUsuario: string | null;
  corretorPreCadastro: string | null;
  motivo: string;
}

/**
 * Decide se o usuário logado pode consultar este pré-cadastro. O alcance segue o
 * mesmo das simulações, porque o dado pessoal é o mesmo:
 *   ver todas as simulações → sem restrição
 *   ver as do time          → apenas pré-cadastros de corretores do seu time
 *   nenhuma das duas        → apenas os vinculados a ele
 *   sem dono                → negado (não entregamos dado pessoal de origem indefinida)
 */
async function autorizarPreCadastro(sb: any, userId: string, pre: any): Promise<DecisaoAcesso> {
  const corretorPreCadastro = extrairIdCorretor(pre);
  console.log("[cv-crm-lookup][autorizacao] corretor recebido do CVCRM:", JSON.stringify(pre?.corretor ?? null));

  // Falha na consulta conta como "não tem": cai na regra mais restrita.
  const pode = async (permissao: string) => {
    const { data, error } = await sb.rpc("has_permission", { _user_id: userId, _permissao: permissao });
    if (error) console.log("[cv-crm-lookup][autorizacao] falha ao consultar permissao:", permissao, error.message);
    return data === true;
  };

  const papel = (await pode("simulacoes.ver_todas")) || (await pode("simulacoes.gerenciar_todas"))
    ? "todas"
    : (await pode("simulacoes.ver_do_time")) ? "time" : "proprias";

  if (papel === "todas") {
    return { permitido: true, papel, corretorUsuario: null, corretorPreCadastro, motivo: "perfil ve todos os pre-cadastros" };
  }

  if (!corretorPreCadastro) {
    return { permitido: false, papel, corretorUsuario: null, corretorPreCadastro, motivo: "pre-cadastro sem corretor definido" };
  }

  const { data: perfil } = await sb
    .from("profiles").select("cvcrm_corretor_id, cvcrm_idtime")
    .eq("user_id", userId).maybeSingle();
  const corretorUsuario = perfil?.cvcrm_corretor_id ?? null;

  if (papel === "proprias") {
    if (!corretorUsuario) {
      return { permitido: false, papel, corretorUsuario, corretorPreCadastro, motivo: "usuario sem cvcrm_corretor_id vinculado" };
    }
    const ok = corretorUsuario === corretorPreCadastro;
    return {
      permitido: ok, papel, corretorUsuario, corretorPreCadastro,
      motivo: ok ? "corretor e o dono" : "pre-cadastro de outro corretor",
    };
  }

  // Gerente: liberado quando o dono do pré-cadastro está no mesmo time que ele.
  //
  // O time vem do próprio CVCRM (campo idtime do corretor, espelhado pela
  // sincronização) em vez das tabelas locais de times. Assim a permissão segue a
  // estrutura real da operação, sem depender de o cadastro daqui estar em dia.
  const timeDoGerente = perfil?.cvcrm_idtime ?? null;
  if (!timeDoGerente) {
    return { permitido: false, papel, corretorUsuario, corretorPreCadastro, motivo: "gerente sem time no CVCRM" };
  }

  // Quem é o dono do pré-cadastro dentro do simulador?
  const { data: donoPerfil } = await sb
    .from("profiles").select("cvcrm_idtime")
    .eq("cvcrm_corretor_id", corretorPreCadastro).maybeSingle();

  // Sem conta no simulador, o time do dono vem direto do CVCRM. Corretor de time
  // sem acesso ao simulador (ex.: Viabilizador) não ganha conta, mas o gerente
  // do time dele precisa enxergar os pré-cadastros. Só cai aqui quando NÃO há
  // conta: se a conta existe e está sem time, continua negado.
  const timeDoDono = donoPerfil
    ? (donoPerfil.cvcrm_idtime ?? null)
    : await timeDoCorretorNoCvcrm(corretorPreCadastro);
  if (!timeDoDono) {
    return { permitido: false, papel, corretorUsuario, corretorPreCadastro, motivo: "dono do pre-cadastro sem time conhecido" };
  }

  const ok = timeDoDono === timeDoGerente;
  return {
    permitido: ok, papel, corretorUsuario, corretorPreCadastro,
    motivo: ok ? "mesmo time do gerente" : "corretor de outro time",
  };
}

/**
 * Time (idtime) de um corretor segundo o CVCRM, ou null se não achar ou se a
 * consulta falhar — falha nega o acesso, nunca libera.
 *
 * A rota de corretores só lista (limit/offset), então percorre as páginas até
 * achar o id. É um caminho raro (dono sem conta no simulador), por isso sem cache.
 */
async function timeDoCorretorNoCvcrm(idcorretor: string): Promise<string | null> {
  const DOMAIN = Deno.env.get("CVCRM_DOMAIN") ?? "";
  const headers = {
    "email": Deno.env.get("CVCRM_EMAIL") ?? "",
    "token": Deno.env.get("CVCRM_TOKEN") ?? "",
    "Content-Type": "application/json",
  };
  const LIMITE = 500;

  try {
    for (let pagina = 0; pagina < 20; pagina++) {
      const res = await fetch(
        `${DOMAIN}/api/v1/cadastros/corretores?limit=${LIMITE}&offset=${pagina * LIMITE}`,
        { method: "GET", headers }
      );
      if (!res.ok) return null;
      const lote: any[] = (await res.json())?.corretores ?? [];
      const achado = lote.find((c) => String(c?.idcorretor) === String(idcorretor));
      if (achado) {
        return achado.idtime === null || achado.idtime === undefined ? null : String(achado.idtime);
      }
      if (lote.length < LIMITE) return null;
    }
  } catch (e) {
    console.log("[cv-crm-lookup][autorizacao] falha ao consultar time no CVCRM:", (e as Error)?.message ?? e);
  }
  return null;
}

/**
 * Gerente do time de um corretor. O time (idtime) vem da conta do corretor no
 * simulador e, se ele não tiver conta ou estiver sem time, direto do CVCRM; o
 * gerente é quem do mesmo time acompanha o time (simulacoes.ver_do_time, sem
 * ver_todas nem gerenciar_todas), a mesma regra de gerente_do_corretor().
 * Devolve os nomes separados por vírgula, ou "" se não achar. Nunca lança: o
 * gerente é um preenchimento de conveniência e não pode derrubar a consulta.
 */
async function gerenteDoTimeDoCorretor(idcorretor: string | null, contaId: string | null): Promise<string> {
  if (!idcorretor) return "";
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: perfil } = await admin
      .from("profiles").select("cvcrm_idtime")
      .eq("cvcrm_corretor_id", idcorretor).maybeSingle();
    const time = perfil?.cvcrm_idtime != null ? String(perfil.cvcrm_idtime) : await timeDoCorretorNoCvcrm(idcorretor);
    if (!time) return "";

    const { data: candidatos } = await admin
      .from("profiles").select("user_id, full_name")
      .eq("cvcrm_idtime", time);
    const tem = async (uid: string, permissao: string) => {
      const { data } = await admin.rpc("has_permission", { _user_id: uid, _permissao: permissao });
      return data === true;
    };
    const nomes: string[] = [];
    for (const g of candidatos ?? []) {
      if (g.user_id === contaId || !g.full_name) continue;
      if (!(await tem(g.user_id, "simulacoes.ver_do_time"))) continue;
      if ((await tem(g.user_id, "simulacoes.ver_todas")) || (await tem(g.user_id, "simulacoes.gerenciar_todas"))) continue;
      nomes.push(String(g.full_name));
    }
    return nomes.sort((a, b) => a.localeCompare(b, "pt-BR")).join(", ");
  } catch (e) {
    console.log("[cv-crm-lookup] falha ao descobrir o gerente do time:", (e as Error)?.message ?? e);
    return "";
  }
}

/**
 * Cadastra a empresa correspondente (CCA) do pré-cadastro, se for inédita.
 *
 * O CVCRM não expõe listagem de correspondentes — a sondagem de rotas devolveu
 * 405 —, então CCA nova não tem como ser puxada por varredura periódica: ela
 * aparece presa a um pré-cadastro, uma de cada vez. Registrar aqui é o único
 * ponto em que o dado passa.
 *
 * Comparação sem diferenciar maiúsculas nem espaços das pontas, porque é assim
 * que ClientsStep procura a CCA depois (ilike). Nunca lança: falhar em cadastrar
 * a CCA não pode derrubar a consulta do pré-cadastro, que é o que o corretor
 * realmente pediu.
 */
async function registrarCcaSeNova(nomeBruto: unknown): Promise<void> {
  const nome = String(nomeBruto ?? "").trim();
  if (!nome) return;

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const { data: existente } = await admin
      .from("cca_companies")
      .select("id")
      .ilike("name", nome)
      .maybeSingle();

    if (existente) return;

    const { error } = await admin.from("cca_companies").insert({ name: nome });
    if (error) {
      console.log("[cv-crm-lookup] nao foi possivel cadastrar a CCA:", error.message);
    } else {
      console.log("[cv-crm-lookup] CCA cadastrada a partir do pre-cadastro:", nome);
    }
  } catch (e) {
    console.log("[cv-crm-lookup] excecao ao cadastrar CCA:", (e as Error)?.message ?? e);
  }
}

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

    // ── Autorização ──────────────────────────────────────────────────────────
    // A verificação roda aqui, no servidor, e não na tela: se ficasse no
    // frontend os dados pessoais do cliente (CPF, RG, renda) já teriam sido
    // entregues ao navegador e apareceriam na aba de rede do DevTools.
    const decisao = await autorizarPreCadastro(supabaseClient, user.id, pre);
    if (!decisao.permitido) {
      // Enquanto PRECADASTRO_ENFORCE não for "true", opera em modo observação:
      // registra quem seria bloqueado sem interromper a operação. Serve para
      // preencher o cvcrm_corretor_id de todos os corretores com segurança
      // antes de a regra passar a valer de fato.
      const bloqueando = (Deno.env.get("PRECADASTRO_ENFORCE") ?? "false").toLowerCase() === "true";
      console.log(
        `[cv-crm-lookup][autorizacao] ${bloqueando ? "BLOQUEADO" : "OBSERVACAO"}` +
        ` user=${user.id} papel=${decisao.papel}` +
        ` corretorUsuario=${decisao.corretorUsuario ?? "(nao vinculado)"}` +
        ` corretorPreCadastro=${decisao.corretorPreCadastro ?? "(sem dono)"}` +
        ` motivo="${decisao.motivo}"`
      );
      if (bloqueando) {
        return new Response(
          JSON.stringify({
            error: "Este pré-cadastro pertence a outro corretor.",
            code: "NAO_AUTORIZADO",
          }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    const c = pre.cliente ?? {};
    // Só os nomes dos campos (sem valores), para confirmar de onde vem o RG.
    console.log("[cv-crm-lookup] campos do cliente:", Object.keys(c).join(","), "| rg encontrado:", extrairRg(c) !== "");
    const rendaTotal     = parseFloat(String(pre.renda_total             ?? "0")) || 0;
    const rendaPrincipal = parseFloat(String(pre.renda_cliente_principal ?? "0")) || 0;
    const rendaAssociado = Math.max(0, rendaTotal - rendaPrincipal);
    const numAssociados  = Math.max(1, (pre.associados ?? []).length);

    console.log("[cv-crm-lookup] Raw estado_civil principal:", JSON.stringify(c.estado_civil), "type:", typeof c.estado_civil);
    (pre.associados ?? []).forEach((a: any, i: number) => {
      console.log(`[cv-crm-lookup] Raw estado_civil associado[${i}]:`, JSON.stringify(a.estado_civil), "type:", typeof a.estado_civil);
    });

    const ecPrincipal = EC[Number(c.estado_civil)] ?? "";

    // Conta do corretor dono do pré-cadastro no simulador (se houver), para a
    // simulação ficar vinculada a ele e aparecer no Meus registros dele.
    let corretorUserId: string | null = null;
    if (decisao.corretorPreCadastro) {
      const { data: contaCorretor } = await supabaseClient
        .from("profiles").select("user_id")
        .eq("cvcrm_corretor_id", decisao.corretorPreCadastro).maybeSingle();
      corretorUserId = contaCorretor?.user_id ?? null;
    }
    // Gerente do time do corretor, para vincular na simulação mesmo quando o
    // corretor não tem conta no simulador.
    const gerenteDoTime = await gerenteDoTimeDoCorretor(decisao.corretorPreCadastro, corretorUserId);

    const resultado = {
      cliente: {
        nome:         c.nome      ?? "",
        documento:    c.documento ?? "",
        rg:           extrairRg(c),
        telefone:     c.telefone  ?? "",
        email:        c.email     ?? "",
        data_nasc:    c.data_nasc ?? "",
        estado_civil: ecPrincipal,
        renda:        rendaPrincipal,
      },
      associados: (pre.associados ?? []).map((a: any) => ({
        nome:            a.nome            ?? "",
        documento:       a.documento       ?? "",
        rg:              extrairRg(a),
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
        valor_ato:           pre.valor_ato           ?? "0",
        valor_prestacao:     pre.valor_prestacao     ?? "0",
        prazo_financiamento: pre.prazo_financiamento ?? "0",
        renda_total:         rendaTotal,
      },
      intermediario: {
        imobiliaria_name: pre.imobiliaria?.nome            ?? "",
        corretor_name:    pre.corretor?.nome               ?? "",
        corretor_email:   pre.corretor?.email              ?? "",
        corretor_user_id: corretorUserId,
        manager_name:     gerenteDoTime,
        cca_company_name: pre.empresa_correspondente?.nome ?? "",
      },
      empreendimento_nome: pre.empreendimento?.nome ?? "",
    };

    // Registra a CCA que veio no pré-cadastro, se ainda não existir.
    //
    // O CVCRM não tem rota de listagem de correspondentes (a sondagem devolveu
    // 405), então não há como puxar CCAs por varredura periódica: elas chegam
    // uma a uma, presas ao pré-cadastro. Antes, uma CCA desconhecida fazia o
    // casamento por nome em ClientsStep não encontrar nada, e a proposta seguia
    // sem vínculo — em silêncio, porque o wizard aceita o nome solto.
    await registrarCcaSeNova(pre?.empresa_correspondente?.nome);

    return new Response(JSON.stringify(resultado), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Erro interno" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
