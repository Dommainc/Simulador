import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

/**
 * Sincronização de corretores e times do CVCRM para o simulador.
 *
 * O CVCRM é a fonte da verdade: o simulador espelha os cadastros de lá. Isso
 * alimenta a regra que restringe a consulta de pré-cadastros ao corretor dono
 * (ver cv-crm-lookup).
 *
 * Por ora expõe apenas a ação "inspecionar", que devolve o formato cru das rotas
 * do CVCRM. As rotas não são documentadas do nosso lado, e desenhar a
 * sincronização adivinhando nomes de campo sai mais caro do que olhar uma vez.
 */

const DEFAULT_ALLOWED_ORIGINS = [
  "https://simuladordomma.lovable.app",
  "https://simulador-domma.vercel.app",
  "https://simulador-pi-seven.vercel.app",
  "http://localhost:5173",
  "http://localhost:8080",
  "http://localhost:8081",
];

const ALLOWED_ORIGINS = Array.from(
  new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    ...(Deno.env.get("ALLOWED_ORIGIN") ?? "").split(",").map((o) => o.trim()).filter(Boolean),
  ])
);

function isVercelOrigin(origin: string) {
  return /^https:\/\/simulador[a-z0-9-]*-dommaincs-projects\.vercel\.app$/i.test(origin);
}

function isAllowedOrigin(origin: string) {
  if (!origin || origin === "null") return true;
  return ALLOWED_ORIGINS.includes(origin) || isVercelOrigin(origin);
}

function getCorsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Origin": isAllowedOrigin(origin) ? (origin || "*") : "",
  };
}

/** Chama uma rota do CVCRM e devolve status + corpo, sem estourar em erro. */
async function consultar(caminho: string) {
  const EMAIL = Deno.env.get("CVCRM_EMAIL") ?? "";
  const TOKEN = Deno.env.get("CVCRM_TOKEN") ?? "";
  const DOMAIN = Deno.env.get("CVCRM_DOMAIN") ?? "";
  const url = `${DOMAIN}${caminho}`;

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { email: EMAIL, token: TOKEN, accept: "application/json" },
    });
    const texto = await res.text();

    let corpo: unknown;
    try {
      corpo = JSON.parse(texto);
    } catch {
      // Algumas rotas devolvem HTML de erro; devolvemos o começo do texto cru.
      return { caminho, status: res.status, ok: res.ok, formato: "texto", amostra: texto.slice(0, 400) };
    }

    // Primeiro item de uma lista: é onde os nomes de campo aparecem sem precisar
    // despejar a base inteira de corretores na resposta.
    let primeiroItem: unknown = null;
    if (Array.isArray(corpo)) {
      primeiroItem = corpo[0] ?? null;
    } else if (corpo && typeof corpo === "object") {
      const lista = Object.values(corpo as Record<string, unknown>).find(Array.isArray);
      primeiroItem = Array.isArray(lista) ? (lista[0] ?? null) : null;
    }

    const bruto = JSON.stringify(corpo);
    return {
      caminho,
      status: res.status,
      ok: res.ok,
      corpo,
      formato: Array.isArray(corpo) ? "array" : typeof corpo,
      chavesDoTopo: corpo && typeof corpo === "object" ? Object.keys(corpo as object).slice(0, 25) : [],
      camposDoPrimeiroItem: primeiroItem && typeof primeiroItem === "object"
        ? Object.keys(primeiroItem as object)
        : [],
      primeiroItem,
      amostra: bruto.length > 2000 ? bruto.slice(0, 2000) + " …(truncado)" : bruto,
    };
  } catch (e) {
    return { caminho, status: 0, ok: false, erro: String((e as Error)?.message ?? e) };
  }
}

/** Busca o cadastro completo de corretores, respeitando a paginação da rota. */
async function buscarTodosCorretores(): Promise<any[]> {
  const corretores: any[] = [];
  const LIMITE = 500;
  let offset = 0;

  // Sem o laço, uma base maior que o limite seria sincronizada pela metade e
  // corretores ficariam sem vínculo, sem nada indicar o motivo.
  for (let pagina = 0; pagina < 20; pagina++) {
    const r = await consultar(`/api/v1/cadastros/corretores?limit=${LIMITE}&offset=${offset}`);
    if (!r.ok) break;
    const lote = (r as any)?.corpo?.corretores ?? [];
    corretores.push(...lote);
    if (lote.length < LIMITE) break;
    offset += LIMITE;
  }
  return corretores;
}

const normalizarEmail = (v: unknown) => String(v ?? "").trim().toLowerCase();

/**
 * Espelha o cadastro de corretores do CVCRM nos perfis do simulador.
 *
 * O casamento é feito por e-mail, que veio preenchido em 100% dos registros do
 * CVCRM. O que é gravado é o `idcorretor` — é ele que autoriza o acesso ao
 * pré-cadastro — junto do time, que dá ao gerente visibilidade sobre a equipe.
 *
 * Só grava em quem casou. Usuários do simulador sem correspondência são
 * devolvidos na resposta para o admin resolver, em vez de falharem em silêncio.
 */
async function sincronizar(sb: any, corsHeaders: Record<string, string>) {
  const todos = await buscarTodosCorretores();
  if (todos.length === 0) {
    return new Response(
      JSON.stringify({ error: "O CVCRM não devolveu corretores. Sincronização abortada." }),
      { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Só entram corretores que estão em algum time e com login ativo no CVCRM.
  // Sem o filtro de time, viriam centenas de cadastros que não operam nos
  // empreendimentos e nunca usariam o simulador.
  //
  // Times excluídos: o Time Viabilizador (id 1) faz análise de viabilidade, não
  // venda — seus ~197 corretores não usam o simulador. Configurável por
  // TIMES_SEM_ACESSO (ids separados por vírgula) para não exigir novo deploy
  // quando a estrutura comercial mudar.
  const timesSemAcesso = new Set(
    (Deno.env.get("TIMES_SEM_ACESSO") ?? "1")
      .split(",").map((v) => v.trim()).filter(Boolean)
  );

  const corretores = todos.filter(
    (c: any) =>
      c?.idtime !== null && c?.idtime !== undefined &&
      !timesSemAcesso.has(String(c.idtime)) &&
      String(c?.ativo_login ?? "").toUpperCase() === "S"
  );

  // Um mesmo e-mail repetido no CVCRM tornaria o vínculo ambíguo — e o índice
  // único da coluna rejeitaria o segundo. Melhor detectar e relatar.
  const porEmail = new Map<string, any>();
  const duplicados: string[] = [];
  for (const c of corretores) {
    const email = normalizarEmail(c?.email);
    if (!email) continue;
    if (porEmail.has(email)) duplicados.push(email);
    else porEmail.set(email, c);
  }

  const { data: perfis, error: erroPerfis } = await sb
    .from("profiles")
    .select("user_id, full_name, email, cvcrm_corretor_id, is_blocked");
  if (erroPerfis) {
    return new Response(
      JSON.stringify({ error: "Não foi possível ler os perfis.", detalhe: erroPerfis.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const agora = new Date().toISOString();
  const vinculados: any[] = [];
  const semCorrespondencia: any[] = [];
  const falhas: any[] = [];
  const criados: any[] = [];
  const bloqueados: any[] = [];
  const voltaramAoCvcrm: any[] = [];

  const emailsDosPerfis = new Set((perfis ?? []).map((p: any) => normalizarEmail(p.email)));

  // ── Criação das contas que ainda não existem ────────────────────────────────
  // Criar usuário exige a chave de serviço; a chave anônima não tem esse poder.
  // A conta nasce com senha aleatória que ninguém conhece: o acesso só é liberado
  // quando o admin dispara "Redefinir senha" na tela de Corretores — foi a opção
  // escolhida para não disparar centenas de e-mails de uma vez.
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  for (const c of corretores) {
    const email = normalizarEmail(c?.email);
    if (!email || emailsDosPerfis.has(email)) continue;

    const senhaAleatoria = crypto.randomUUID() + crypto.randomUUID();
    const { data: novo, error: erroCriacao } = await admin.auth.admin.createUser({
      email,
      password: senhaAleatoria,
      email_confirm: true,
      user_metadata: { full_name: c?.nome ?? email },
    });

    if (erroCriacao || !novo?.user) {
      falhas.push({ nome: c?.nome, email, motivo: erroCriacao?.message ?? "criação falhou" });
      continue;
    }

    // O gatilho on_auth_user_created já criou perfil e papel 'corretor';
    // aqui só completamos o vínculo com o CVCRM.
    const { error: erroVinculo } = await admin
      .from("profiles")
      .update({
        cvcrm_corretor_id: String(c.idcorretor),
        cvcrm_idtime: String(c.idtime),
        cvcrm_time_nome: c?.time ?? null,
        cvcrm_sincronizado_em: agora,
      })
      .eq("user_id", novo.user.id);

    if (erroVinculo) {
      falhas.push({ nome: c?.nome, email, motivo: `conta criada, vínculo falhou: ${erroVinculo.message}` });
    } else {
      criados.push({ nome: c?.nome, email, idcorretor: c.idcorretor, time: c?.time ?? null });
    }
  }

  // ── Atualização de quem já existia ──────────────────────────────────────────
  for (const perfil of perfis ?? []) {
    const encontrado = porEmail.get(normalizarEmail(perfil.email));
    if (!encontrado) {
      semCorrespondencia.push({ nome: perfil.full_name, email: perfil.email });
      continue;
    }

    const idtimeStr = encontrado.idtime === null || encontrado.idtime === undefined
      ? null
      : String(encontrado.idtime);

    const alteracao: Record<string, unknown> = {
      cvcrm_corretor_id: String(encontrado.idcorretor),
      cvcrm_sincronizado_em: agora,
    };

    // Só mexe no time quando o CVCRM informa um. Gerentes não são corretores lá,
    // então o time deles é atribuído à mão no painel — sobrescrever com null
    // apagaria esse trabalho a cada sincronização.
    if (idtimeStr !== null) {
      alteracao.cvcrm_idtime = idtimeStr;
      alteracao.cvcrm_time_nome = encontrado.time ?? null;
    }

    const { error } = await sb
      .from("profiles")
      .update(alteracao)
      .eq("user_id", perfil.user_id);

    if (error) {
      falhas.push({ nome: perfil.full_name, email: perfil.email, motivo: error.message });
    } else {
      vinculados.push({
        nome: perfil.full_name,
        idcorretor: encontrado.idcorretor,
        time: encontrado.time ?? null,
      });
    }
  }

  // ── Quem saiu do CVCRM perde o acesso ───────────────────────────────────────
  // Restrito a quem TEM papel 'corretor' e JÁ FOI sincronizado antes. Sem essas
  // duas condições, bloquearíamos admins e gerentes — que legitimamente não
  // constam no cadastro de corretores — e também qualquer conta ainda não
  // vinculada, que simplesmente nunca passou pela sincronização.
  const { data: papeisCorretor } = await sb
    .from("user_roles").select("user_id").eq("role", "corretor");
  const idsCorretores = new Set((papeisCorretor ?? []).map((r: any) => r.user_id));

  const idsElegiveis = new Set(corretores.map((c: any) => String(c.idcorretor)));

  for (const perfil of perfis ?? []) {
    if (!idsCorretores.has(perfil.user_id)) continue;
    if (!perfil.cvcrm_corretor_id) continue;

    const continuaNoCvcrm = idsElegiveis.has(String(perfil.cvcrm_corretor_id));

    if (!continuaNoCvcrm && !perfil.is_blocked) {
      const { error } = await admin
        .from("profiles").update({ is_blocked: true }).eq("user_id", perfil.user_id);
      if (error) {
        falhas.push({ nome: perfil.full_name, email: perfil.email, motivo: `bloqueio falhou: ${error.message}` });
      } else {
        bloqueados.push({ nome: perfil.full_name, email: perfil.email });
      }
    }

    // Desbloqueio não é automático de propósito: o bloqueio pode ter sido
    // manual, por decisão do administrador, e reverter isso sozinho passaria
    // por cima da decisão dele. Apenas relatamos para que ele decida.
    if (continuaNoCvcrm && perfil.is_blocked) {
      voltaramAoCvcrm.push({ nome: perfil.full_name, email: perfil.email });
    }
  }

  console.log(
    `[cv-crm-sync] sincronizacao: ${criados.length} criados, ${vinculados.length} vinculados, ` +
    `${bloqueados.length} bloqueados, ${semCorrespondencia.length} sem correspondencia, ` +
    `${falhas.length} falhas`
  );

  const excluidosPorTime = todos.filter(
    (c: any) => c?.idtime !== null && c?.idtime !== undefined && timesSemAcesso.has(String(c.idtime))
  ).length;

  return new Response(JSON.stringify({
    corretoresNoCvcrm: todos.length,
    elegiveis: corretores.length,
    timesSemAcesso: [...timesSemAcesso],
    excluidosPorTime,
    perfisAntes: (perfis ?? []).length,
    criados,
    vinculados,
    bloqueados,
    voltaramAoCvcrm,
    semCorrespondencia,
    falhas,
    emailsDuplicadosNoCvcrm: [...new Set(duplicados)],
    sincronizadoEm: agora,
  }, null, 2), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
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

    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await sb.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Somente admin: a resposta expõe o cadastro de corretores da empresa.
    const { data: papeis } = await sb.from("user_roles").select("role").eq("user_id", user.id);
    const ehAdmin = (papeis ?? []).some((r: any) => r.role === "admin");
    if (!ehAdmin) {
      return new Response(JSON.stringify({ error: "Apenas administradores." }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { action, idtime } = await req.json().catch(() => ({ action: "inspecionar" }));

    const acoes = ["inspecionar", "sincronizar", "listar-times", "listar-times-completo"];
    if (!acoes.includes(action)) {
      return new Response(
        JSON.stringify({ error: "Ação não suportada.", suportadas: acoes }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Times com a composição completa: corretores (do cadastro de corretores) e
    // gerentes (do detalhe do time — os gerentes não aparecem como corretores).
    if (action === "listar-times-completo") {
      const todos = await buscarTodosCorretores();
      const semAcesso = new Set(
        (Deno.env.get("TIMES_SEM_ACESSO") ?? "1")
          .split(",").map((v) => v.trim()).filter(Boolean)
      );

      const porTime = new Map<string, { idtime: string; nome: string; corretores: any[] }>();
      for (const c of todos) {
        if (c?.idtime === null || c?.idtime === undefined) continue;
        const chave = String(c.idtime);
        if (!porTime.has(chave)) {
          porTime.set(chave, { idtime: chave, nome: String(c.time ?? `Time ${chave}`), corretores: [] });
        }
        porTime.get(chave)!.corretores.push({
          idcorretor: c.idcorretor,
          nome: c.nome,
          email: c.email,
          ativo: String(c?.ativo_login ?? "").toUpperCase() === "S",
          imobiliaria: c?.imobiliaria?.nome_fantasia ?? null,
        });
      }

      // Os detalhes de cada time são buscados em paralelo: em série, com ~10
      // times, a tela ficaria vários segundos esperando sem necessidade.
      const times = await Promise.all(
        [...porTime.values()].map(async (t) => {
          const detalhe = await consultar(`/api/v2/configuracoes/gestoes-time/${t.idtime}`);
          const dados = (detalhe as any)?.corpo?.data?.[0] ?? null;
          const gerentes = (dados?.usuarios ?? []).map((u: any) => ({
            idusuario: u?.idusuario,
            nome: u?.usuario,
            nivel: u?.nivel ?? null,
            categoria: u?.categoria ?? null,
          }));
          return {
            ...t,
            // Times de viabilizacao nao usam o simulador: a tela sinaliza isso
            // para nao parecer que a sincronizacao deixou gente para tras.
            semAcessoAoSimulador: semAcesso.has(t.idtime),
            gerentes,
            empreendimentos: (dados?.empreendimentos ?? []).map((e: any) => e?.empreendimento).filter(Boolean),
            totalCorretores: t.corretores.length,
            totalGerentes: gerentes.length,
          };
        })
      );

      times.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      return new Response(JSON.stringify({ times }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "sincronizar") {
      return await sincronizar(sb, corsHeaders);
    }

    // Lista os times do CVCRM para o seletor do painel administrativo.
    //
    // Os times são derivados do cadastro de corretores (cada corretor traz idtime
    // e time). A rota de listagem de times do CVCRM devolve 405, então esta é a
    // única forma de enumerá-los — e tem a vantagem de já vir com a contagem de
    // corretores em cada um.
    if (action === "listar-times") {
      const corretores = await buscarTodosCorretores();
      const mapa = new Map<string, { idtime: string; nome: string; corretores: number }>();
      for (const c of corretores) {
        if (c?.idtime === null || c?.idtime === undefined) continue;
        const chave = String(c.idtime);
        const atual = mapa.get(chave);
        if (atual) atual.corretores++;
        else mapa.set(chave, { idtime: chave, nome: String(c.time ?? `Time ${chave}`), corretores: 1 });
      }
      const times = [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      return new Response(JSON.stringify({ times }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Já sabemos o formato do cadastro de corretores. O que falta é saber como a
    // BASE REAL se comporta — o registro de demonstração vem com idtime e nivel
    // nulos e não responde o que importa:
    //   1. Todo corretor tem e-mail? (é a chave para casar com o usuário daqui)
    //   2. O idtime vem preenchido? Gerentes também aparecem nesta lista?
    //   3. Que campo distingue gerente de corretor (nivel? categoria?)
    const corretores: any[] = [];
    let offset = 0;
    const LIMITE = 500;

    // A rota pagina (limit/offset). Sem o laço, uma base com mais de 500
    // corretores seria sincronizada pela metade, silenciosamente.
    for (let pagina = 0; pagina < 20; pagina++) {
      const r = await consultar(`/api/v1/cadastros/corretores?limit=${LIMITE}&offset=${offset}`);
      if (!r.ok) break;
      const lote = (r as any)?.corpo?.corretores ?? [];
      corretores.push(...lote);
      if (lote.length < LIMITE) break;
      offset += LIMITE;
    }

    const semEmail = corretores.filter((c) => !c?.email).length;
    const semTime = corretores.filter((c) => c?.idtime === null || c?.idtime === undefined).length;

    const timesPorId = new Map<string, { idtime: unknown; nome: unknown; quantos: number }>();
    for (const c of corretores) {
      if (c?.idtime === null || c?.idtime === undefined) continue;
      const chave = String(c.idtime);
      const atual = timesPorId.get(chave);
      if (atual) atual.quantos++;
      else timesPorId.set(chave, { idtime: c.idtime, nome: c.time, quantos: 1 });
    }

    const distintos = (campo: string) =>
      [...new Set(corretores.map((c) => c?.[campo]).filter((v) => v !== null && v !== undefined))].slice(0, 15);

    // Com um idtime real em mãos, dá para ver o formato do time — inclusive quem
    // é o gerente, que não aparece no registro do corretor.
    const idParaProbe = idtime ?? [...timesPorId.values()][0]?.idtime;
    const amostraTime = idParaProbe
      ? await consultar(`/api/v2/configuracoes/gestoes-time/${idParaProbe}`)
      : { caminho: "(sem idtime disponível para consultar)", status: 0, ok: false };

    return new Response(JSON.stringify({
      totalCorretores: corretores.length,
      semEmail,
      semTime,
      valoresDeNivel: distintos("nivel"),
      valoresDeCategoria: distintos("categoria"),
      valoresDeTipoCorretor: distintos("tipo_corretor"),
      times: [...timesPorId.values()],
      exemploComTime: corretores.find((c) => c?.idtime) ?? null,
      amostraTime: amostraTime.ok
        ? { status: amostraTime.status, campos: (amostraTime as any).camposDoPrimeiroItem, chaves: (amostraTime as any).chavesDoTopo, amostra: (amostraTime as any).amostra }
        : amostraTime,
    }, null, 2), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.log("[cv-crm-sync] exception:", (e as Error)?.message ?? e);
    return new Response(JSON.stringify({ error: "Erro interno" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
