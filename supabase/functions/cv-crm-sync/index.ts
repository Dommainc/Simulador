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

/**
 * Busca o cadastro completo de corretores, respeitando a paginação da rota.
 *
 * Devolve `completo: false` quando alguma página falhou. Isso importa muito:
 * a ausência de um corretor na lista é o que indica que ele saiu da empresa, e
 * uma lista truncada faria centenas de pessoas parecerem desligadas. Antes o
 * `break` engolia a falha e devolvia o resultado parcial como se fosse a base
 * inteira — aceitável quando um humano lia o relatório, inaceitável num robô
 * que roda de hora em hora.
 */
async function buscarTodosCorretores(): Promise<{ corretores: any[]; completo: boolean; falhaEm?: string }> {
  const corretores: any[] = [];
  const LIMITE = 500;
  let offset = 0;

  for (let pagina = 0; pagina < 20; pagina++) {
    const caminho = `/api/v1/cadastros/corretores?limit=${LIMITE}&offset=${offset}`;
    const r = await consultar(caminho);
    if (!r.ok) {
      return { corretores, completo: false, falhaEm: `${caminho} → HTTP ${r.status}` };
    }
    const lote = (r as any)?.corpo?.corretores ?? [];
    corretores.push(...lote);
    if (lote.length < LIMITE) return { corretores, completo: true };
    offset += LIMITE;
  }

  // Estourou 20 páginas (10 mil corretores): ou a base cresceu muito além do
  // previsto, ou a paginação não está terminando. Nos dois casos a lista não é
  // confiável para decidir quem saiu.
  return { corretores, completo: false, falhaEm: "limite de 20 páginas atingido" };
}

const normalizarEmail = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** Cliente com chave de serviço: escreve sem depender de quem chamou. */
function clienteAdmin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

/**
 * Registra a execução para o painel mostrar.
 *
 * Sem isso, uma sincronização agendada que parasse de rodar passaria
 * despercebida — ninguém sente falta do que não vê. Nunca lança: falhar ao
 * gravar o log não pode derrubar a sincronização em si.
 */
async function registrarExecucao(dados: {
  iniciada: string;
  origem: "agendada" | "manual";
  sucesso: boolean;
  buscaCompleta: boolean;
  corretoresNoCvcrm?: number;
  criados?: number;
  vinculados?: number;
  bloqueiosSugeridos?: number;
  falhas?: number;
  detalhe?: unknown;
}) {
  try {
    await clienteAdmin().from("cvcrm_sync_execucoes").insert({
      iniciada_em: dados.iniciada,
      concluida_em: new Date().toISOString(),
      origem: dados.origem,
      sucesso: dados.sucesso,
      busca_completa: dados.buscaCompleta,
      corretores_no_cvcrm: dados.corretoresNoCvcrm ?? null,
      contas_criadas: dados.criados ?? 0,
      vinculos_atualizados: dados.vinculados ?? 0,
      bloqueios_sugeridos: dados.bloqueiosSugeridos ?? 0,
      falhas: dados.falhas ?? 0,
      detalhe: dados.detalhe ?? null,
    });
  } catch (e) {
    console.log("[cv-crm-sync] falha ao registrar execucao:", (e as Error)?.message ?? e);
  }
}

/**
 * Espelha os gerentes que o CVCRM declara em cada time.
 *
 * Gerente lá é `usuario`, não corretor: vem no array `usuarios` de
 * /gestoes-time/{id} com idusuario, nome, categoria e nivel — sem e-mail. Sem
 * e-mail não há como casar com uma conta do simulador de forma segura (casar por
 * nome erra, e errar aqui libera dado de cliente de outro time).
 *
 * O que dá para fazer é DETECTAR e deixar visível: registra cada gerente do
 * CVCRM e marca se já existe conta vinculada àquele time. A promoção continua
 * sendo ato humano no painel.
 */
async function detectarGerentes(idsDeTime: string[]): Promise<{ detectados: number; falhas: number }> {
  const admin = clienteAdmin();
  let detectados = 0;
  let falhas = 0;

  const resultados = await Promise.all(
    idsDeTime.map(async (idtime) => {
      const detalhe = await consultar(`/api/v2/configuracoes/gestoes-time/${idtime}`);
      if (!detalhe.ok) return { idtime, usuarios: [], nome: null, falhou: true };
      const dados = (detalhe as any)?.corpo?.data?.[0] ?? null;
      return {
        idtime,
        nome: dados?.nome ?? dados?.time ?? null,
        usuarios: dados?.usuarios ?? [],
        falhou: false,
      };
    })
  );

  for (const time of resultados) {
    if (time.falhou) { falhas++; continue; }

    for (const u of time.usuarios) {
      const idusuario = u?.idusuario;
      if (idusuario === null || idusuario === undefined) continue;

      // Alguns cadastros trazem e-mail no usuário; quando vier, guardamos — é o
      // que permitiria automatizar o vínculo mais adiante.
      const email = normalizarEmail(u?.email ?? u?.e_mail ?? u?.usuario_email);

      const { error } = await admin
        .from("cvcrm_gerentes_detectados")
        .upsert(
          {
            idusuario: String(idusuario),
            nome: String(u?.usuario ?? `Usuário ${idusuario}`),
            idtime: String(time.idtime),
            time_nome: time.nome,
            email: email || null,
            atualizado_em: new Date().toISOString(),
          },
          { onConflict: "idusuario,idtime" }
        );

      if (error) falhas++;
      else detectados++;
    }
  }

  return { detectados, falhas };
}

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
async function sincronizar(
  sb: any,
  corsHeaders: Record<string, string>,
  origem: "agendada" | "manual" = "manual"
) {
  const iniciada = new Date().toISOString();
  const { corretores: todos, completo: buscaCompleta, falhaEm } = await buscarTodosCorretores();

  if (todos.length === 0) {
    await registrarExecucao({
      iniciada, origem, sucesso: false, buscaCompleta,
      detalhe: { erro: "CVCRM não devolveu corretores", falhaEm: falhaEm ?? null },
    });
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
  const admin = clienteAdmin();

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

    // Chave de serviço, não a identidade de quem chamou: gravar no perfil de
    // outra pessoa depende de policy de admin, e a execução agendada não tem
    // usuário nenhum por trás. Enquanto isso usou o cliente do chamador, os
    // vínculos eram relatados como sucesso sem terem sido gravados.
    const { error } = await admin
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

  // ── Quem saiu do CVCRM entra na fila de bloqueio ────────────────────────────
  //
  // Nada é bloqueado aqui. A sincronização só SUGERE, e um admin decide no
  // painel. O motivo é que a evidência de "saiu da empresa" é uma ausência na
  // lista do CVCRM — e ausência é exatamente o que uma falha de API produz.
  // Enquanto isso rodava no botão, o admin lia o relatório e percebia; de hora
  // em hora, sem ninguém olhando, um bloqueio indevido passaria despercebido
  // até o corretor tentar entrar.
  //
  // Restrito a quem TEM papel 'corretor' e JÁ FOI sincronizado antes. Sem essas
  // duas condições, sugeriríamos bloquear admins e gerentes — que legitimamente
  // não constam no cadastro de corretores — e também qualquer conta ainda não
  // vinculada, que simplesmente nunca passou pela sincronização.
  const { data: papeisCorretor } = await sb
    .from("user_roles").select("user_id").eq("role", "corretor");
  const idsCorretores = new Set((papeisCorretor ?? []).map((r: any) => r.user_id));

  const idsElegiveis = new Set(corretores.map((c: any) => String(c.idcorretor)));
  // Lista COMPLETA, antes dos filtros de time e login. Serve para distinguir
  // "saiu da empresa" de "continua no CVCRM, mas num time que não usa o
  // simulador" — situações diferentes, que o admin decide de formas diferentes.
  const idsNoCvcrm = new Set(todos.map((c: any) => String(c.idcorretor)));

  // Uma leitura só da fila, em vez de uma consulta por corretor: a checagem
  // roda para centenas de perfis a cada execução horária.
  const { data: filaAtual } = await admin
    .from("cvcrm_bloqueios_sugeridos")
    .select("user_id")
    .eq("situacao", "pendente");
  const jaNaFila = new Set((filaAtual ?? []).map((r: any) => r.user_id));

  const novasSugestoes: any[] = [];
  const regularizados: string[] = [];

  for (const perfil of perfis ?? []) {
    if (!idsCorretores.has(perfil.user_id)) continue;
    if (!perfil.cvcrm_corretor_id) continue;

    const idCvcrm = String(perfil.cvcrm_corretor_id);
    const continuaNoCvcrm = idsElegiveis.has(idCvcrm);

    // Busca incompleta não é evidência de desligamento: pula a sugestão.
    if (!continuaNoCvcrm && !perfil.is_blocked && buscaCompleta) {
      if (!jaNaFila.has(perfil.user_id)) {
        novasSugestoes.push({
          user_id: perfil.user_id,
          motivo: idsNoCvcrm.has(idCvcrm)
            ? `Continua cadastrado no CVCRM (id ${idCvcrm}), mas fora dos critérios de acesso ao simulador — time sem acesso ou login inativo.`
            : `Não consta mais no cadastro de corretores do CVCRM (id ${idCvcrm}).`,
          situacao: "pendente",
        });
      }
      bloqueados.push({ nome: perfil.full_name, email: perfil.email });
    }

    // Voltou a aparecer antes de alguém decidir: sai da fila, para o admin não
    // bloquear quem já regularizou.
    if (continuaNoCvcrm && jaNaFila.has(perfil.user_id)) {
      regularizados.push(perfil.user_id);
    }

    // Desbloqueio não é automático de propósito: o bloqueio pode ter sido
    // manual, por decisão do administrador, e reverter isso sozinho passaria
    // por cima da decisão dele. Apenas relatamos para que ele decida.
    if (continuaNoCvcrm && perfil.is_blocked) {
      voltaramAoCvcrm.push({ nome: perfil.full_name, email: perfil.email });
    }
  }

  // Insert direto, sem upsert: o índice que garante uma sugestão pendente por
  // pessoa é PARCIAL (WHERE situacao = 'pendente'), e ON CONFLICT não casa com
  // índice parcial — o upsert falhava em todas as linhas. A duplicata já está
  // descartada pelo confronto com `jaNaFila`.
  if (novasSugestoes.length > 0) {
    const { error } = await admin.from("cvcrm_bloqueios_sugeridos").insert(novasSugestoes);
    if (error) {
      falhas.push({ nome: "(fila de bloqueios)", email: "", motivo: `não foi possível registrar as sugestões: ${error.message}` });
    }
  }

  if (regularizados.length > 0) {
    await admin
      .from("cvcrm_bloqueios_sugeridos")
      .update({ situacao: "resolvido", decidido_em: agora })
      .in("user_id", regularizados)
      .eq("situacao", "pendente");
  }

  // Gerentes: espelha quem o CVCRM declara como responsável por cada time. É o
  // que permite ao painel avisar "time X ganhou um gerente novo" em vez de
  // depender de alguém reparar.
  const idsDeTime = [...new Set(
    corretores
      .map((c: any) => (c?.idtime === null || c?.idtime === undefined ? null : String(c.idtime)))
      .filter((v): v is string => v !== null)
  )];
  const gerentes = await detectarGerentes(idsDeTime);

  console.log(
    `[cv-crm-sync] sincronizacao (${origem}): ${criados.length} criados, ${vinculados.length} vinculados, ` +
    `${bloqueados.length} sugeridos para bloqueio, ${semCorrespondencia.length} sem correspondencia, ` +
    `${gerentes.detectados} gerentes detectados, ${falhas.length} falhas, busca ${buscaCompleta ? "completa" : "INCOMPLETA"}`
  );

  const excluidosPorTime = todos.filter(
    (c: any) => c?.idtime !== null && c?.idtime !== undefined && timesSemAcesso.has(String(c.idtime))
  ).length;

  await registrarExecucao({
    iniciada, origem, sucesso: true, buscaCompleta,
    corretoresNoCvcrm: todos.length,
    criados: criados.length,
    vinculados: vinculados.length,
    // Só as sugestões NOVAS desta execução. Contar os candidatos faria o log
    // dizer "202 sugeridos" toda hora, sobre a mesma fila parada — e um log que
    // exagera é pior do que não ter log num sistema que ninguém fica olhando.
    bloqueiosSugeridos: novasSugestoes.length,
    falhas: falhas.length,
    detalhe: {
      elegiveis: corretores.length,
      gerentesDetectados: gerentes.detectados,
      gerentesComFalha: gerentes.falhas,
      falhaNaBusca: falhaEm ?? null,
      semCorrespondencia: semCorrespondencia.length,
      candidatosABloqueio: bloqueados.length,
      // Os motivos, não só a contagem: numa execução sem ninguém olhando, saber
      // que houve "1 falha" sem saber qual não ajuda a corrigir nada.
      motivosDasFalhas: falhas.slice(0, 25),
    },
  });

  return new Response(JSON.stringify({
    origem,
    buscaCompleta,
    falhaNaBusca: falhaEm ?? null,
    corretoresNoCvcrm: todos.length,
    elegiveis: corretores.length,
    timesSemAcesso: [...timesSemAcesso],
    excluidosPorTime,
    perfisAntes: (perfis ?? []).length,
    gerentesDetectados: gerentes.detectados,
    criados,
    vinculados,
    // Sugestões, não bloqueios: ninguém perdeu acesso nesta execução.
    bloqueiosSugeridos: bloqueados,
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

  // ── Caminho da execução agendada ─────────────────────────────────────────────
  // Vem antes da checagem de origem porque o pg_cron chama de servidor para
  // servidor: não existe Origin nesse caso, e exigi-la só criaria um cabeçalho
  // de fachada. Quem prova a identidade aqui é o segredo compartilhado.
  //
  // O agendamento só pode disparar a sincronização — nenhuma das ações de
  // consulta, que devolvem o cadastro inteiro da empresa.
  const segredoCron = Deno.env.get("CRON_SECRET") ?? "";
  const segredoRecebido = req.headers.get("x-cron-secret") ?? "";
  if (segredoCron && segredoRecebido) {
    if (segredoRecebido !== segredoCron) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { "Content-Type": "application/json" },
      });
    }
    try {
      return await sincronizar(clienteAdmin(), corsHeaders, "agendada");
    } catch (e) {
      console.log("[cv-crm-sync] excecao na execucao agendada:", (e as Error)?.message ?? e);
      return new Response(JSON.stringify({ error: "Erro interno" }), {
        status: 500, headers: { "Content-Type": "application/json" },
      });
    }
  }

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

    const acoes = ["inspecionar", "sincronizar", "listar-times", "listar-times-completo", "descobrir-usuarios"];
    if (!acoes.includes(action)) {
      return new Response(
        JSON.stringify({ error: "Ação não suportada.", suportadas: acoes }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Times com a composição completa: corretores (do cadastro de corretores) e
    // gerentes (do detalhe do time — os gerentes não aparecem como corretores).
    if (action === "listar-times-completo") {
      const { corretores: todos } = await buscarTodosCorretores();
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
      return await sincronizar(sb, corsHeaders, "manual");
    }

    // Sonda rotas candidatas a expor USUÁRIOS (gerentes) com e-mail.
    //
    // Hoje o gerente só aparece no array `usuarios` de /gestoes-time/{id}, sem
    // e-mail — e sem e-mail não dá para criar a conta dele automaticamente nem
    // casar com uma conta existente de forma segura (casar por nome erra, e
    // errar aqui libera dado de cliente de outro time).
    //
    // Sondar em vez de adivinhar: foi assim que descobrimos que a rota de
    // listagem de times devolve 405 e que o idtime vem no próprio corretor.
    if (action === "descobrir-usuarios") {
      const candidatas = [
        "/api/v1/cadastros/usuarios?limit=5",
        "/api/v2/cadastros/usuarios?limit=5",
        "/api/v1/administrativo/usuarios?limit=5",
        "/api/v2/configuracoes/usuarios?limit=5",
        "/api/v1/cadastros/corretores?limit=1",
      ];

      const achados = await Promise.all(
        candidatas.map(async (caminho) => {
          const r = await consultar(caminho);
          const corpo = (r as any)?.corpo;
          const primeiraLista = corpo && typeof corpo === "object"
            ? Object.entries(corpo).find(([, v]) => Array.isArray(v) && (v as any[]).length > 0)
            : undefined;
          const amostra = primeiraLista ? (primeiraLista[1] as any[])[0] : null;

          return {
            caminho,
            status: r.status,
            ok: r.ok,
            chaveDaLista: primeiraLista?.[0] ?? null,
            camposDoItem: amostra ? Object.keys(amostra) : null,
            // O que decide tudo: existe algum campo de e-mail?
            temEmail: amostra
              ? Object.keys(amostra).some((k) => /mail/i.test(k) && amostra[k])
              : false,
          };
        })
      );

      return new Response(JSON.stringify({
        objetivo: "Descobrir se o CVCRM expõe e-mail de usuário (gerente). Com e-mail, a conta do gerente passa a ser criada e vinculada automaticamente; sem e-mail, o vínculo continua sendo confirmado por um admin no painel.",
        rotas: achados,
      }, null, 2), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Lista os times do CVCRM para o seletor do painel administrativo.
    //
    // Os times são derivados do cadastro de corretores (cada corretor traz idtime
    // e time). A rota de listagem de times do CVCRM devolve 405, então esta é a
    // única forma de enumerá-los — e tem a vantagem de já vir com a contagem de
    // corretores em cada um.
    if (action === "listar-times") {
      const { corretores } = await buscarTodosCorretores();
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
