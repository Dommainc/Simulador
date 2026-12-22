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
 * que roda sozinho, uma vez por dia, sem ninguém conferindo.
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

/**
 * Sonda o que o CVCRM oferece para as entidades hoje cadastradas à mão no
 * simulador: empreendimentos e correspondentes (CCA).
 *
 * Devolve APENAS metadados — rota, status, nome dos campos e contagem — nunca os
 * registros. É o que permite liberar esta ação para a chamada agendada sem abrir
 * o cadastro da empresa, que era a razão de restringir as demais consultas.
 *
 * Sondar em vez de adivinhar: foi assim que se descobriu que a listagem de times
 * devolve 405 e que o idtime já vem no próprio registro do corretor.
 */
async function descobrirCatalogo(corsHeaders: Record<string, string>) {
  const candidatas = [
    // Empreendimentos: a rota de detalhe já é usada pelo cv-crm-unidade; falta
    // saber se existe listagem.
    "/api/v1/cadastros/empreendimentos",
    "/api/v1/cadastros/empreendimentos?limit=5",
    "/api/v2/cadastros/empreendimentos?limit=5",
    // Correspondentes bancários / CCA — nomes possíveis.
    "/api/v1/cadastros/correspondentes?limit=5",
    "/api/v1/cadastros/imobiliarias?limit=5",
    "/api/v2/configuracoes/correspondentes?limit=5",
    // Evolução de obra: se existir, muda o desenho do cálculo da taxa de obra.
    "/api/v1/cadastros/empreendimentos/evolucao?limit=5",
    "/api/v1/producao/obras?limit=5",
  ];

  const achados = await Promise.all(
    candidatas.map(async (caminho) => {
      const r = await consultar(caminho);
      const corpo = (r as any)?.corpo;

      // Duas formas aparecem nas rotas do CVCRM: lista sob uma chave nomeada
      // (ex.: { imobiliarias: [...] }) e objeto indexado por posição
      // (ex.: { "0": {...}, "1": {...} }, que é como vêm os empreendimentos).
      let chaveDaLista: string | null = null;
      let amostra: any = null;
      let quantidade = 0;

      if (corpo && typeof corpo === "object") {
        for (const [chave, valor] of Object.entries(corpo)) {
          if (Array.isArray(valor) && valor.length > 0) {
            chaveDaLista = chave;
            amostra = valor[0];
            quantidade = valor.length;
            break;
          }
        }

        if (!amostra) {
          const valores = Object.values(corpo).filter(
            (v) => v && typeof v === "object" && !Array.isArray(v)
          );
          if (valores.length > 0) {
            chaveDaLista = "(objeto indexado por posição)";
            amostra = valores[0];
            quantidade = valores.length;
          }
        }
      }

      return {
        caminho,
        status: r.status,
        ok: r.ok,
        chaveDaLista,
        quantidadeNaAmostra: quantidade,
        // Só os NOMES dos campos, nunca os valores.
        camposDoItem: amostra && typeof amostra === "object" ? Object.keys(amostra) : null,
        chavesDoTopo: corpo && typeof corpo === "object" ? Object.keys(corpo).slice(0, 15) : null,
      };
    })
  );

  return new Response(JSON.stringify({
    objetivo: "Quais entidades hoje cadastradas à mão existem no CVCRM e sob qual rota. Só metadados.",
    rotas: achados,
  }, null, 2), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

/**
 * Espelha os empreendimentos do CVCRM.
 *
 * Até aqui a tabela `empreendimentos_mapa` era preenchida de forma preguiçosa:
 * a linha só nascia quando alguém abria o mapa daquele empreendimento
 * (MapaDisponibilidade.tsx). Um lançamento novo ficava invisível até alguém
 * tropeçar nele — na verificação de 09/09/2026 o CVCRM tinha 7 empreendimentos
 * e o simulador espelhava 6.
 *
 * O que NÃO vem daqui: a curva de evolução de obra mês a mês, que alimenta o
 * cálculo da taxa de obra. As rotas do CVCRM não a expõem (sondagem devolveu
 * 400/405), e o campo `andamento` do empreendimento é um percentual único do
 * momento, não o cronograma. Ela segue cadastrada à mão em Empreendimentos, e é
 * por isso que esta função também aponta quem está no CVCRM sem cadastro de
 * cálculo correspondente.
 */
async function sincronizarEmpreendimentos(admin: any): Promise<{
  espelhados: number;
  novos: string[];
  semCadastroDeCalculo: string[];
  falhas: number;
}> {
  const r = await consultar("/api/v1/cadastros/empreendimentos");
  if (!r.ok) return { espelhados: 0, novos: [], semCadastroDeCalculo: [], falhas: 1 };

  // A rota devolve um objeto indexado por posição ({ "0": {...} }), não um array.
  const corpo = (r as any)?.corpo;
  const lista: any[] = corpo && typeof corpo === "object"
    ? Object.values(corpo).filter((v) => v && typeof v === "object" && !Array.isArray(v))
    : [];

  if (lista.length === 0) return { espelhados: 0, novos: [], semCadastroDeCalculo: [], falhas: 1 };

  const { data: jaEspelhados } = await admin
    .from("empreendimentos_mapa")
    .select("id_empreendimento");
  const conhecidos = new Set((jaEspelhados ?? []).map((e: any) => String(e.id_empreendimento)));

  const novos: string[] = [];
  let espelhados = 0;
  let falhas = 0;

  for (const emp of lista) {
    const id = emp?.idempreendimento;
    const nome = emp?.nome;
    if (id === null || id === undefined || !nome) continue;

    const eraNovo = !conhecidos.has(String(id));

    // `ativo` fica de fora do upsert de propósito: é decisão do administrador
    // sobre o que aparece no simulador, e sobrescrever a cada hora desfaria isso.
    const { error } = await admin
      .from("empreendimentos_mapa")
      .upsert(
        {
          id_empreendimento: String(id),
          nome: String(nome),
          cidade: emp?.cidade ?? null,
          estado: emp?.estado ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id_empreendimento" }
      );

    if (error) { falhas++; continue; }
    espelhados++;
    if (eraNovo) novos.push(String(nome));
  }

  // Empreendimento do CVCRM que não tem cadastro em `empreendimentos` não pode
  // ser simulado: é lá que moram a data de início e a curva de obra. O elo entre
  // as duas tabelas é o NOME (espaços de id diferentes), então a comparação
  // também é por nome.
  const { data: paraCalculo } = await admin.from("empreendimentos").select("name");
  const nomesDeCalculo = new Set(
    (paraCalculo ?? []).map((e: any) => String(e.name ?? "").trim().toLowerCase())
  );
  const semCadastroDeCalculo = lista
    .map((e: any) => String(e?.nome ?? "").trim())
    .filter((nome) => nome && !nomesDeCalculo.has(nome.toLowerCase()));

  return { espelhados, novos, semCadastroDeCalculo, falhas };
}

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

  // Só entram corretores com login ativo no CVCRM.
  //
  // Times excluídos: o Time Viabilizador (id 1) faz análise de viabilidade, não
  // venda — seus ~197 corretores não usam o simulador. Configurável por
  // TIMES_SEM_ACESSO (ids separados por vírgula) para não exigir novo deploy
  // quando a estrutura comercial mudar.
  //
  // Sem time NÃO é mais motivo de exclusão. Achado em produção (17/09): 53
  // corretores ativos não têm idtime no CVCRM — parte é corretor parceiro de
  // imobiliária externa (não pertence a nenhum time interno, e não precisa: o
  // acesso ao próprio pré-cadastro não depende de time, só do idcorretor), e
  // parte é gente de times internos (House Domma) que o CVCRM simplesmente não
  // marcou. Excluí-los deixava corretores ativos de verdade sem conta. Quem
  // fica sem idtime aqui entra com cvcrm_idtime nulo: continua enxergando só as
  // próprias simulações, e passa a aparecer para um gerente assim que o time for
  // preenchido no CVCRM (ou corrigido manualmente no cadastro).
  const timesSemAcesso = new Set(
    (Deno.env.get("TIMES_SEM_ACESSO") ?? "1")
      .split(",").map((v) => v.trim()).filter(Boolean)
  );

  const idtimeOuNull = (v: unknown) => (v === null || v === undefined ? null : String(v));
  // Imobiliária do corretor no CV: decide HOUSE/IMOB no campo Imobiliária da simulação.
  const imobiliariaDoCorretor = (c: any) => {
    const id = c?.imobiliaria?.idimobiliaria ?? c?.idimobiliaria;
    // O CV devolve alguns nomes com entidades HTML ("CASA &amp; TAL", "&#38;").
    const nome = String(c?.imobiliaria?.nome_fantasia ?? c?.imobiliaria?.nome ?? "")
      .replace(/&#(\d+);/g, (_: string, n: string) => String.fromCharCode(Number(n)))
      .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .trim();
    return {
      cvcrm_imobiliaria_id: id === null || id === undefined || id === "" ? null : String(id),
      cvcrm_imobiliaria_nome: nome || null,
    };
  };

  const corretores = todos.filter(
    (c: any) =>
      (c?.idtime === null || c?.idtime === undefined || !timesSemAcesso.has(String(c.idtime))) &&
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

  // O id do corretor no CVCRM é o identificador estável de "é a mesma
  // pessoa" — o e-mail não é: uma correção de digitação ou uma troca de
  // sobrenome muda o e-mail sem a pessoa ter saído da empresa. Casar só por
  // e-mail fazia o sync tratar isso como gente nova, tentar criar uma
  // segunda conta e falhar sempre no mesmo lugar (o id já pertence à conta
  // antiga) — foi exatamente o que aconteceu com um corretor cujo e-mail foi
  // corrigido no CVCRM. Por isso o id do CVCRM é conferido primeiro; e-mail
  // vira critério só na primeira sincronização de cada pessoa, quando ainda
  // não existe id nenhum para comparar.
  const porIdCorretor = new Map<string, any>();
  for (const c of corretores) porIdCorretor.set(String(c.idcorretor), c);

  const { data: perfis, error: erroPerfis } = await sb
    .from("profiles")
    .select("user_id, full_name, email, cvcrm_corretor_id, cvcrm_idtime, cvcrm_time_nome, cvcrm_imobiliaria_id, cvcrm_imobiliaria_nome, is_blocked");
  if (erroPerfis) {
    return new Response(
      JSON.stringify({ error: "Não foi possível ler os perfis.", detalhe: erroPerfis.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const agora = new Date().toISOString();
  const vinculados: any[] = [];
  // E-mail corrigido numa conta que já existia — não é "gente nova".
  const atualizados: any[] = [];
  const semCorrespondencia: any[] = [];
  const falhas: any[] = [];
  const criados: any[] = [];
  const bloqueados: any[] = [];
  const voltaramAoCvcrm: any[] = [];

  const emailsDosPerfis = new Set((perfis ?? []).map((p: any) => normalizarEmail(p.email)));

  // Criar usuário exige a chave de serviço; a chave anônima não tem esse poder.
  // A conta nasce com senha aleatória que ninguém conhece: o acesso só é liberado
  // quando o admin dispara "Redefinir senha" na tela de Corretores — foi a opção
  // escolhida para não disparar centenas de e-mails de uma vez.
  const admin = clienteAdmin();

  // Só conta em campo é do perfil Corretor: `cvcrm_corretor_id` existe para
  // autorizar a consulta de pré-cadastro de quem realmente é corretor. Uma
  // conta de sistema (Administrador, Gerente, perfil próprio) não devia ter
  // esse campo preenchido — se tiver, é resíduo de teste ou engano manual, e
  // não vale como "é a mesma pessoa" para casar id do CVCRM. Achado em
  // produção: uma conta de admin com um id de teste preso nela bloqueava para
  // sempre a criação da conta de verdade daquele corretor — e, pior, se o
  // e-mail daquele id mudasse no CVCRM, o sync teria "corrigido" o e-mail de
  // login da conta de admin para acompanhar.
  const { data: perfisFixos } = await admin
    .from("perfis_acesso").select("id").eq("permissoes_fixas", true);
  const { data: papeisCorretor } = await admin
    .from("usuario_perfil").select("user_id")
    .in("perfil_id", (perfisFixos ?? []).map((p: any) => p.id));
  const idsCorretores = new Set((papeisCorretor ?? []).map((r: any) => r.user_id));

  const perfilPorIdCorretor = new Map<string, any>();
  for (const p of perfis ?? []) {
    if (p.cvcrm_corretor_id && idsCorretores.has(p.user_id)) {
      perfilPorIdCorretor.set(String(p.cvcrm_corretor_id), p);
    }
  }
  // idcorretor já resolvido nesta execução — pelo passo 1 (já vinculado) ou
  // pelo passo 2 (vínculo novo/conta criada). Marca o que não precisa mais
  // ser tentado, e o que sobra em `perfis` sem marca é "sem correspondência".
  const idsCorretorTratados = new Set<string>();

  // ── Passo 1: quem já está vinculado por idcorretor ──────────────────────────
  // A fonte de verdade sobre "é a mesma pessoa" é o id do CVCRM. Corrige o
  // e-mail aqui quando ele mudou lá, em vez de tratar como gente nova.
  for (const [idCorretorStr, perfil] of perfilPorIdCorretor) {
    const encontrado = porIdCorretor.get(idCorretorStr);
    if (!encontrado) continue; // saiu do CVCRM ou ficou inelegível — tratado na fila de bloqueio, abaixo

    idsCorretorTratados.add(idCorretorStr);
    const emailNovo = normalizarEmail(encontrado.email);
    const alteracao: Record<string, unknown> = {
      cvcrm_sincronizado_em: agora,
      cvcrm_idtime: idtimeOuNull(encontrado.idtime),
      cvcrm_time_nome: encontrado.time ?? null,
      ...imobiliariaDoCorretor(encontrado),
    };
    const emailMudou = !!emailNovo && emailNovo !== normalizarEmail(perfil.email);

    // Nada mudou no CVCRM: não grava. Antes, cada execução regravava o perfil de
    // todo corretor só para atualizar cvcrm_sincronizado_em — centenas de
    // UPDATEs sem efeito por dia, o maior consumo de Disk IO do banco. Agora
    // cvcrm_sincronizado_em marca a última sincronização que MUDOU o vínculo.
    if (
      !emailMudou &&
      alteracao.cvcrm_idtime === idtimeOuNull(perfil.cvcrm_idtime) &&
      alteracao.cvcrm_time_nome === (perfil.cvcrm_time_nome ?? null) &&
      alteracao.cvcrm_imobiliaria_id === (perfil.cvcrm_imobiliaria_id ?? null) &&
      alteracao.cvcrm_imobiliaria_nome === (perfil.cvcrm_imobiliaria_nome ?? null)
    ) {
      vinculados.push({ nome: perfil.full_name, idcorretor: idCorretorStr, time: encontrado.time ?? null });
      continue;
    }

    if (emailMudou) {
      // Já existe outra conta com o e-mail novo: provavelmente um duplicado
      // antigo (criado antes desta correção existir). Gravar aqui criaria uma
      // colisão de e-mail no Auth; melhor parar e pedir para o admin decidir
      // qual das duas contas é a certa, do que tentar adivinhar.
      const emJaUsado = (perfis ?? []).some(
        (p: any) => p.user_id !== perfil.user_id && normalizarEmail(p.email) === emailNovo
      );
      if (emJaUsado) {
        falhas.push({
          nome: perfil.full_name,
          email: perfil.email,
          motivo: `O CVCRM mudou o e-mail para ${emailNovo}, mas já existe outra conta com esse e-mail no simulador — decida manualmente qual conta manter.`,
        });
      } else {
        alteracao.email = emailNovo;
      }
    }

    const { error } = await admin.from("profiles").update(alteracao).eq("user_id", perfil.user_id);
    if (error) {
      falhas.push({ nome: perfil.full_name, email: perfil.email, motivo: error.message });
    } else if (alteracao.email) {
      atualizados.push({ nome: perfil.full_name, emailAntigo: perfil.email, emailNovo: alteracao.email });
    } else {
      vinculados.push({ nome: perfil.full_name, idcorretor: idCorretorStr, time: encontrado.time ?? null });
    }
  }

  // ── Passo 2: primeira sincronização de cada pessoa — casa por e-mail, ou cria ──
  for (const c of corretores) {
    const idCorretorStr = String(c.idcorretor);
    if (idsCorretorTratados.has(idCorretorStr)) continue;

    const email = normalizarEmail(c?.email);
    if (!email) continue;

    // Conta que já existe no simulador (por exemplo, criada antes de haver
    // qualquer sincronização) e nunca foi ligada a um id do CVCRM.
    const perfilExistente = (perfis ?? []).find(
      (p: any) => !p.cvcrm_corretor_id && normalizarEmail(p.email) === email
    );

    if (perfilExistente) {
      const { error } = await admin.from("profiles").update({
        cvcrm_corretor_id: idCorretorStr,
        cvcrm_idtime: idtimeOuNull(c.idtime),
        cvcrm_time_nome: c?.time ?? null,
        ...imobiliariaDoCorretor(c),
        cvcrm_sincronizado_em: agora,
      }).eq("user_id", perfilExistente.user_id);

      if (error) falhas.push({ nome: perfilExistente.full_name, email, motivo: error.message });
      else vinculados.push({ nome: perfilExistente.full_name, idcorretor: idCorretorStr, time: c?.time ?? null });

      idsCorretorTratados.add(idCorretorStr);
      continue;
    }

    // E-mail já pertence a alguém, mas essa conta tem outro idcorretor (ou o
    // laço acima já teria tratado) — ambíguo demais para decidir sozinho.
    if (emailsDosPerfis.has(email)) continue;

    // Nem por id, nem por e-mail: corretor genuinamente novo.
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
        cvcrm_corretor_id: idCorretorStr,
        cvcrm_idtime: idtimeOuNull(c.idtime),
        cvcrm_time_nome: c?.time ?? null,
        ...imobiliariaDoCorretor(c),
        cvcrm_sincronizado_em: agora,
      })
      .eq("user_id", novo.user.id);

    if (erroVinculo) {
      falhas.push({ nome: c?.nome, email, motivo: `conta criada, vínculo falhou: ${erroVinculo.message}` });
    } else {
      criados.push({ nome: c?.nome, email, idcorretor: idCorretorStr, time: c?.time ?? null });
    }
    idsCorretorTratados.add(idCorretorStr);
  }

  // ── Quem não bateu com nenhum corretor elegível do CVCRM ────────────────────
  for (const perfil of perfis ?? []) {
    if (perfil.cvcrm_corretor_id && idsCorretorTratados.has(String(perfil.cvcrm_corretor_id))) continue;
    semCorrespondencia.push({ nome: perfil.full_name, email: perfil.email });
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
  // Restrito a quem está no perfil Corretor e JÁ FOI sincronizado antes. Sem
  // essas duas condições, sugeriríamos bloquear usuários de sistema — que
  // legitimamente não constam no cadastro de corretores — e também qualquer conta
  // ainda não vinculada, que simplesmente nunca passou pela sincronização.
  // `idsCorretores` já foi calculado mais acima, para a mesma finalidade de
  // separar conta de corretor de conta de sistema.
  const idsElegiveis = new Set(corretores.map((c: any) => String(c.idcorretor)));
  // Lista COMPLETA, antes dos filtros de time e login. Serve para distinguir
  // "saiu da empresa" de "continua no CVCRM, mas num time que não usa o
  // simulador" — situações diferentes, que o admin decide de formas diferentes.
  const idsNoCvcrm = new Set(todos.map((c: any) => String(c.idcorretor)));

  // Uma leitura só da fila, em vez de uma consulta por corretor: a checagem
  // roda para centenas de perfis a cada execução diária.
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

  // Empreendimentos: espelha o catálogo do CVCRM para que um lançamento novo
  // apareça sozinho, em vez de depender de alguém abrir o mapa dele.
  const empreendimentos = await sincronizarEmpreendimentos(admin);

  console.log(
    `[cv-crm-sync] sincronizacao (${origem}): ${criados.length} criados, ${vinculados.length} vinculados, ` +
    `${atualizados.length} e-mails corrigidos, ${bloqueados.length} sugeridos para bloqueio, ` +
    `${semCorrespondencia.length} sem correspondencia, ${gerentes.detectados} gerentes detectados, ` +
    `${falhas.length} falhas, busca ${buscaCompleta ? "completa" : "INCOMPLETA"}`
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
      emailsCorrigidos: atualizados.length,
      gerentesDetectados: gerentes.detectados,
      gerentesComFalha: gerentes.falhas,
      empreendimentosEspelhados: empreendimentos.espelhados,
      empreendimentosNovos: empreendimentos.novos,
      // Está no CVCRM mas não tem cadastro de cálculo (data de início + curva de
      // obra) no simulador: não dá para simular até alguém cadastrar.
      empreendimentosSemCadastroDeCalculo: empreendimentos.semCadastroDeCalculo,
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
    empreendimentos,
    criados,
    vinculados,
    atualizados,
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

/**
 * Explica, em números, por que só uma fração dos corretores do CVCRM é
 * elegível para o simulador — sem devolver nome, e-mail ou qualquer outro
 * dado pessoal, só contagens por time e por valor de `ativo_login`.
 *
 * Existe para diagnosticar reclamações de "não está puxando todo mundo" sem
 * precisar de sessão de admin: mesma lógica de "descobrir-catalogo", que já
 * passa pelo segredo do cron por ser só metadado.
 */
async function diagnosticarElegibilidade(corsHeaders: Record<string, string>) {
  const { corretores: todos, completo, falhaEm } = await buscarTodosCorretores();

  const timesSemAcesso = new Set(
    (Deno.env.get("TIMES_SEM_ACESSO") ?? "1").split(",").map((v) => v.trim()).filter(Boolean)
  );

  let semTime = 0;
  let semTimeAtivo = 0;
  const valoresDeAtivoLogin = new Map<string, number>();
  const porTime = new Map<string, { idtime: string; nome: string; total: number; ativos: number; inativos: number }>();
  const tipoCorretorSemTime = new Map<string, number>();
  const imobiliariaSemTimeAtivo = new Map<string, number>();

  for (const c of todos) {
    const valorAtivo = String(c?.ativo_login ?? "(vazio)");
    valoresDeAtivoLogin.set(valorAtivo, (valoresDeAtivoLogin.get(valorAtivo) ?? 0) + 1);

    if (c?.idtime === null || c?.idtime === undefined) {
      semTime++;
      const ativo = valorAtivo.toUpperCase() === "S";
      if (ativo) {
        semTimeAtivo++;
        const imob = String(c?.imobiliaria?.nome_fantasia ?? c?.imobiliaria?.nome ?? "(vazio)");
        imobiliariaSemTimeAtivo.set(imob, (imobiliariaSemTimeAtivo.get(imob) ?? 0) + 1);
      }
      const tipo = String(c?.tipo_corretor ?? "(vazio)");
      tipoCorretorSemTime.set(tipo, (tipoCorretorSemTime.get(tipo) ?? 0) + 1);
      continue;
    }

    const chave = String(c.idtime);
    if (!porTime.has(chave)) {
      porTime.set(chave, { idtime: chave, nome: String(c.time ?? `Time ${chave}`), total: 0, ativos: 0, inativos: 0 });
    }
    const t = porTime.get(chave)!;
    t.total++;
    if (String(c?.ativo_login ?? "").toUpperCase() === "S") t.ativos++;
    else t.inativos++;
  }

  const times = [...porTime.values()]
    .map((t) => ({ ...t, semAcessoAoSimulador: timesSemAcesso.has(t.idtime) }))
    .sort((a, b) => b.total - a.total);

  // Espelha o filtro real de `sincronizar()`: ativo + não estar num time sem
  // acesso. Sem time também entra, então soma-se semTimeAtivo à parte.
  const elegiveis = times
    .filter((t) => !t.semAcessoAoSimulador)
    .reduce((soma, t) => soma + t.ativos, 0) + semTimeAtivo;

  // Só os NOMES dos campos de um registro sem time, nunca os valores: serve
  // para checar se existe algum campo alternativo de equipe (ex.: um array de
  // equipes) que a extração de idtime esteja ignorando.
  const amostraSemTime = todos.find((c: any) => c?.idtime === null || c?.idtime === undefined);
  const amostraComTime = todos.find((c: any) => c?.idtime !== null && c?.idtime !== undefined);
  const camposComTimeOuEquipe = (obj: any) =>
    obj && typeof obj === "object"
      ? Object.keys(obj).filter((k) => /time|equipe|team/i.test(k))
      : null;

  return new Response(JSON.stringify({
    totalNoCvcrm: todos.length,
    buscaCompleta: completo,
    falhaNaBusca: falhaEm ?? null,
    semTime,
    elegiveisPelaLogicaAtual: elegiveis,
    valoresDeAtivoLogin: Object.fromEntries(valoresDeAtivoLogin),
    timesSemAcesso: [...timesSemAcesso],
    times,
    diagnosticoDeCampos: {
      camposDoRegistroSemTime: amostraSemTime ? Object.keys(amostraSemTime) : null,
      camposComTimeOuEquipeSemTime: camposComTimeOuEquipe(amostraSemTime),
      camposComTimeOuEquipeComTime: camposComTimeOuEquipe(amostraComTime),
    },
    semTimeAtivo,
    semTimePorTipoCorretor: Object.fromEntries(tipoCorretorSemTime),
    semTimeAtivoPorImobiliaria: Object.fromEntries(imobiliariaSemTimeAtivo),
  }, null, 2), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

/**
 * Situação de UM idcorretor específico — nunca nome, e-mail ou outro dado
 * pessoal, só os campos que decidem elegibilidade (time, ativo_login, tipo).
 *
 * Existe para responder "fulano está no CVCRM mas não aparece no simulador,
 * por quê?" quando quem pergunta já tem o idcorretor (veio do profiles.
 * cvcrm_corretor_id da própria conta) — não serve para descobrir o id de
 * ninguém, só para diagnosticar um id já em mãos.
 */
async function diagnosticarCorretor(
  corsHeaders: Record<string, string>,
  idcorretor: string,
  userIdConhecido?: string
) {
  const { corretores: todos, completo, falhaEm } = await buscarTodosCorretores();
  const timesSemAcesso = new Set(
    (Deno.env.get("TIMES_SEM_ACESSO") ?? "1").split(",").map((v) => v.trim()).filter(Boolean)
  );

  const encontrado = todos.find((c: any) => String(c?.idcorretor) === String(idcorretor));

  // Nunca devolve o e-mail em si — só se ele já existe em ALGUMA conta do
  // simulador, e (se um user_id já conhecido por quem pergunta for informado)
  // se é justamente aquela conta. É o suficiente para explicar por que o
  // Passo 2 não cria conta nova: e-mail já usado é tratado como ambíguo
  // demais para decidir sozinho.
  let emailJaExisteNoSimulador: boolean | null = null;
  let emailColideComContaInformada: boolean | null = null;
  let emailColideComUserId: string | null = null;
  const emailCvcrm = normalizarEmail(encontrado?.email);
  if (emailCvcrm) {
    const admin = clienteAdmin();
    const { data: perfilComEsseEmail } = await admin
      .from("profiles").select("user_id").eq("email", emailCvcrm).maybeSingle();
    emailJaExisteNoSimulador = !!perfilComEsseEmail;
    emailColideComUserId = perfilComEsseEmail?.user_id ?? null;
    if (userIdConhecido) {
      emailColideComContaInformada = perfilComEsseEmail?.user_id === userIdConhecido;
    }
  }

  return new Response(JSON.stringify({
    buscaCompleta: completo,
    falhaNaBusca: falhaEm ?? null,
    encontradoNoCvcrm: !!encontrado,
    idtime: encontrado?.idtime ?? null,
    timeSemAcesso: encontrado?.idtime !== undefined && encontrado?.idtime !== null
      ? timesSemAcesso.has(String(encontrado.idtime))
      : null,
    ativoLogin: encontrado?.ativo_login ?? null,
    tipoCorretor: encontrado?.tipo_corretor ?? null,
    idImobiliaria: encontrado?.idimobiliaria ?? null,
    temEmailCadastrado: !!emailCvcrm,
    emailJaExisteNoSimulador,
    emailColideComContaInformada,
    // Só o identificador interno da conta que já usa esse e-mail — nunca o
    // e-mail em si — para quem já tem acesso ao banco poder olhar de lá quem é.
    emailColideComUserId,
  }, null, 2), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

/**
 * Estrutura de UM pré-cadastro e de quem o CVCRM aponta como dono — só nomes de
 * campo e identificadores numéricos, nunca nome, e-mail, CPF ou valores do
 * cliente. Serve para entender por que a consulta de pré-cadastro nega acesso.
 */
async function diagnosticarPreCadastro(corsHeaders: Record<string, string>, id: string) {
  const r: any = await consultar(`/api/v1/comercial/precadastro/${encodeURIComponent(id)}`);
  const pre = r?.corpo?.precadastros?.[0] ?? null;
  const corretor = pre?.corretor ?? null;

  // Só campos que parecem identificador/time, e só se o valor for número ou código curto.
  const identificadores: Record<string, unknown> = {};
  if (corretor && typeof corretor === "object") {
    for (const [chave, valor] of Object.entries(corretor)) {
      if (/(^|_)(id|codigo|idtime|time|equipe)/i.test(chave) && (typeof valor === "number" || (typeof valor === "string" && valor.length <= 12))) {
        identificadores[chave] = valor;
      }
    }
  }

  // Mesma extração que cv-crm-lookup usa.
  const bruto = corretor
    ? (corretor.id ?? corretor.idcorretor ?? corretor.id_corretor ?? corretor.idCorretor ??
       corretor.corretor_id ?? corretor.codigo ?? corretor.codigo_corretor ?? null)
    : null;
  const idExtraido = bruto === null || bruto === undefined || String(bruto).trim() === "" ? null : String(bruto).trim();

  let timeNoCvcrm: string | null | undefined;
  let contaNoSimulador: { existe: boolean; idtime: string | null } | null = null;
  if (idExtraido) {
    const { corretores } = await buscarTodosCorretores();
    const achado = corretores.find((c: any) => String(c?.idcorretor) === idExtraido);
    timeNoCvcrm = achado ? (achado.idtime === null || achado.idtime === undefined ? null : String(achado.idtime)) : undefined;

    const { data: perfil } = await clienteAdmin()
      .from("profiles").select("cvcrm_idtime").eq("cvcrm_corretor_id", idExtraido).maybeSingle();
    contaNoSimulador = { existe: !!perfil, idtime: perfil?.cvcrm_idtime ?? null };
  }

  return new Response(JSON.stringify({
    statusHttp: r?.status ?? null,
    encontrado: !!pre,
    chavesDoPreCadastro: pre ? Object.keys(pre) : null,
    chavesDoCorretor: corretor && typeof corretor === "object" ? Object.keys(corretor) : (corretor === null ? null : typeof corretor),
    identificadoresDoCorretor: identificadores,
    idQueOLookupExtrai: idExtraido,
    timeDoCorretorNoCvcrm: timeNoCvcrm === undefined ? "corretor nao encontrado na lista" : timeNoCvcrm,
    contaNoSimulador,
  }, null, 2), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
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
      // "descobrir-catalogo", "diagnosticar-elegibilidade" e
      // "diagnosticar-corretor" devolvem só metadados (rota/status/nomes de
      // campo, contagens por time, ou status de UM id já em mãos) — nunca nome,
      // e-mail ou o cadastro completo. As demais ações de consulta continuam
      // exigindo sessão de admin, porque expõem o cadastro inteiro da empresa.
      const corpoDaChamada = await req.json().catch(() => ({}));
      if (corpoDaChamada?.action === "descobrir-catalogo") {
        return await descobrirCatalogo(corsHeaders);
      }
      if (corpoDaChamada?.action === "diagnosticar-elegibilidade") {
        return await diagnosticarElegibilidade(corsHeaders);
      }
      if (corpoDaChamada?.action === "diagnosticar-precadastro" && corpoDaChamada?.id) {
        return await diagnosticarPreCadastro(corsHeaders, String(corpoDaChamada.id));
      }
      if (corpoDaChamada?.action === "diagnosticar-corretor" && corpoDaChamada?.idcorretor) {
        return await diagnosticarCorretor(
          corsHeaders,
          String(corpoDaChamada.idcorretor),
          corpoDaChamada?.user_id ? String(corpoDaChamada.user_id) : undefined
        );
      }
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

    // Uma permissão só para a aba inteira: quem executa a sincronização
    // também decide sobre o que ela encontra (bloqueios sugeridos, vínculo de
    // gerente). Já existiu separado em três permissões — na prática isso só
    // deixava a tela sem nenhum botão para quem não fosse Administrador, sem
    // ganho real de segurança (a decisão já fica registrada por quem a tomou).
    const { data: podeExecutar } = await sb.rpc("has_permission", {
      _user_id: user.id,
      _permissao: "sincronizacao.executar",
    });
    if (podeExecutar !== true) {
      return new Response(JSON.stringify({ error: "Sua conta não tem permissão para a sincronização com o CVCRM." }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { action, idtime, gerente_detectado_id, user_id: userIdAlvo } = await req.json().catch(() => ({ action: "inspecionar" }));

    const acoes = [
      "inspecionar", "sincronizar", "listar-times", "listar-times-completo",
      "descobrir-usuarios", "descobrir-catalogo",
      "vincular-gerente", "ignorar-gerente", "reabrir-gerente",
    ];
    if (!acoes.includes(action)) {
      return new Response(
        JSON.stringify({ error: "Ação não suportada.", suportadas: acoes }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const acoesDeGerente = ["vincular-gerente", "ignorar-gerente", "reabrir-gerente"];

    // As três ações abaixo escrevem com a chave de serviço: gravar no perfil de
    // outra pessoa (profiles.cvcrm_idtime) depende de policy de admin, e quem
    // está vinculando não é necessariamente quem vai ganhar o time.
    if (acoesDeGerente.includes(action)) {
      const admin = clienteAdmin();

      if (!gerente_detectado_id || typeof gerente_detectado_id !== "string") {
        return new Response(JSON.stringify({ error: "gerente_detectado_id é obrigatório." }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: detectado, error: erroDetectado } = await admin
        .from("cvcrm_gerentes_detectados")
        .select("id, idtime, time_nome")
        .eq("id", gerente_detectado_id)
        .maybeSingle();
      if (erroDetectado || !detectado) {
        return new Response(JSON.stringify({ error: "Gerente detectado não encontrado." }), {
          status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (action === "vincular-gerente") {
        if (!userIdAlvo || typeof userIdAlvo !== "string") {
          return new Response(JSON.stringify({ error: "user_id é obrigatório para vincular." }), {
            status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // Não apaga o cvcrm_idtime de quem estava vinculado antes: um gerente
        // pode legitimamente cuidar de mais de um time. Quem não deve mais ver
        // este time é desvinculado à mão, em Usuários — "Time no CVCRM" → "Sem
        // time" — o mesmo caminho manual que já existe para qualquer correção.
        const { error: erroPerfil } = await admin
          .from("profiles")
          .update({ cvcrm_idtime: detectado.idtime, cvcrm_time_nome: detectado.time_nome })
          .eq("user_id", userIdAlvo);
        if (erroPerfil) {
          return new Response(JSON.stringify({ error: "Não foi possível vincular o time a esta conta." }), {
            status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const { error: erroDetectadoUpd } = await admin
          .from("cvcrm_gerentes_detectados")
          .update({ situacao: "vinculado", user_id: userIdAlvo, atualizado_em: new Date().toISOString() })
          .eq("id", gerente_detectado_id);
        if (erroDetectadoUpd) {
          // O time já foi vinculado à conta; só o registro da fila não
          // atualizou. Diz isso em vez de reportar sucesso pela metade.
          return new Response(JSON.stringify({
            error: "O time foi vinculado à conta, mas a fila de pendências não pôde ser atualizada. Atualize a página.",
          }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }

        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (action === "ignorar-gerente" || action === "reabrir-gerente") {
        const novaSituacao = action === "ignorar-gerente" ? "ignorado" : "pendente";
        const { error: erroSituacao } = await admin
          .from("cvcrm_gerentes_detectados")
          .update({ situacao: novaSituacao, atualizado_em: new Date().toISOString() })
          .eq("id", gerente_detectado_id);
        if (erroSituacao) {
          return new Response(JSON.stringify({ error: "Não foi possível atualizar a pendência." }), {
            status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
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
    // Sonda o que o CVCRM oferece para as entidades que hoje são cadastradas à
    // mão no simulador: empreendimentos e correspondentes (CCA).
    //
    // Devolve APENAS metadados — rota, status, nome dos campos e contagem. Nunca
    // os registros. É o que permite liberar esta ação para a chamada agendada
    // sem abrir o cadastro da empresa, que era a razão de restringir as demais.
    if (action === "descobrir-catalogo") {
      return await descobrirCatalogo(corsHeaders);
    }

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
