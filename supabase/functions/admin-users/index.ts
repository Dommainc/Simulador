import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://simuladordomma.lovable.app",
  "https://688c47e7-7f73-4f84-a18f-5ec19c14cfca.lovableproject.com",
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

// URL pública do site, para os links que vão por e-mail. Quem clica é a
// pessoa que recebeu o e-mail — normalmente num dispositivo diferente do
// admin que apertou o botão — então não dá para usar o Origin da requisição:
// era assim antes, e sem um Origin preenchido caía num fallback que montava
// a URL a partir do endereço do Supabase — resquício de quando o site era
// hospedado no Lovable, que nem existe mais. Mandava as pessoas para uma
// página morta.
const APP_PUBLIC_URL = Deno.env.get("APP_PUBLIC_URL") ?? "https://simulador-dommaincs-projects.vercel.app";

function isVercelPreviewOrigin(origin: string) {
  // URLs de deploy do time no Vercel. O sufixo do time nao pode ser registrado
  // por terceiros, entao o padrao continua restrito.
  return /^https:\/\/simulador[a-z0-9-]*-dommaincs-projects\.vercel\.app$/i.test(origin);
}

function getCorsHeaders(origin: string) {
  const allowed = (ALLOWED_ORIGINS.includes(origin) || isVercelPreviewOrigin(origin)) ? origin : "";
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Origin": allowed,
  };
}

// ═══════════════════════════════════════════════════════════════════════
// Envio de e-mail via Microsoft Graph
// ═══════════════════════════════════════════════════════════════════════
//
// O serviço de e-mail embutido do Supabase é limitado por taxa e "não foi
// projetado para uso em produção" (aviso do próprio painel) — não dava conta
// de 370+ corretores. Em vez de configurar SMTP, o e-mail sai pela conta
// Microsoft 365 da empresa, com um app registrado no Azure AD (client
// credentials — sem usuário logado, só o app autenticando como ele mesmo)
// com a permissão de aplicativo Mail.Send.

/** Token de acesso do Graph, via client credentials — expira em ~1h, pedido de novo a cada envio. */
async function obterTokenGraph(): Promise<string> {
  const tenantId = Deno.env.get("AZURE_TENANT_ID");
  const clientId = Deno.env.get("AZURE_CLIENT_ID");
  const clientSecret = Deno.env.get("AZURE_CLIENT_SECRET");
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error("Envio de e-mail não configurado: faltam as credenciais da Microsoft no servidor.");
  }

  const resposta = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });

  if (!resposta.ok) {
    const corpo = await resposta.text();
    console.error("[admin-users] falha ao autenticar com a Microsoft:", resposta.status, corpo.slice(0, 300));
    throw new Error("Não foi possível autenticar com a Microsoft para enviar o e-mail.");
  }

  const dados = await resposta.json();
  return dados.access_token as string;
}

/** Manda um e-mail HTML pela caixa configurada em AZURE_SENDER_EMAIL. */
async function enviarEmail(params: { paraEmail: string; paraNome?: string | null; assunto: string; corpoHtml: string }): Promise<void> {
  const remetente = Deno.env.get("AZURE_SENDER_EMAIL");
  if (!remetente) {
    throw new Error("Envio de e-mail não configurado: falta o remetente no servidor.");
  }

  const token = await obterTokenGraph();
  const resposta = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(remetente)}/sendMail`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        subject: params.assunto,
        body: { contentType: "HTML", content: params.corpoHtml },
        toRecipients: [{
          emailAddress: { address: params.paraEmail, name: params.paraNome ?? undefined },
        }],
      },
      saveToSentItems: false,
    }),
  });

  if (!resposta.ok) {
    const corpo = await resposta.text();
    console.error("[admin-users] falha ao enviar e-mail pela Microsoft:", resposta.status, corpo.slice(0, 300));
    throw new Error("Não foi possível enviar o e-mail. Tente novamente em instantes.");
  }
}

/** E-mail de acesso: mesmo texto/link para primeiro acesso e redefinição — só muda o que a pessoa já sabe. */
function montarEmailDeAcesso(nome: string | null | undefined, link: string, jaTinhaConta: boolean): string {
  const saudacao = nome ? `Olá, ${nome.split(" ")[0]}!` : "Olá!";
  const chamada = jaTinhaConta
    ? "Clique no botão abaixo para definir uma nova senha e entrar no Simulador Domma."
    : "Sua conta no Simulador Domma foi criada. Clique no botão abaixo para definir sua senha e acessar pela primeira vez.";

  return `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
      <h2 style="color: #1e2a4a;">${saudacao}</h2>
      <p>${chamada}</p>
      <p style="text-align: center; margin: 32px 0;">
        <a href="${link}"
           style="background: #1e2a4a; color: #ffffff; padding: 12px 28px; border-radius: 6px;
                  text-decoration: none; font-weight: bold; display: inline-block;">
          ${jaTinhaConta ? "Definir nova senha" : "Acessar pela primeira vez"}
        </a>
      </p>
      <p style="font-size: 12px; color: #666;">
        Se você não pediu isso, pode ignorar este e-mail com segurança.
      </p>
    </div>
  `;
}

const CreateSchema = z.object({
  action: z.literal("create"),
  email: z.string().email(),
  password: z.string().min(8).max(72),
  full_name: z.string().min(2).max(255),
  // Sem perfil a conta fica no perfil Corretor, que o trigger handle_new_user atribui.
  perfil_id: z.string().uuid().optional(),
  // Legado da tela anterior aos perfis. Aceito só durante a troca de versão.
  role: z.enum(["admin", "gerente", "corretor"]).optional(),
});

const DeleteSchema = z.object({
  action: z.literal("delete"),
  user_id: z.string().uuid(),
});

const AssignProfileSchema = z.object({
  action: z.literal("assign-profile"),
  user_id: z.string().uuid(),
  perfil_id: z.string().uuid(),
});

// Legado: substituída por assign-profile. Mantida só durante a troca de versão,
// para uma aba aberta com a tela antiga não receber "Dados inválidos".
const UpdateRoleSchema = z.object({
  action: z.literal("update-role"),
  user_id: z.string().uuid(),
  role: z.enum(["admin", "gerente", "corretor"]),
});

const ResetPasswordSchema = z.object({
  action: z.literal("reset-password"),
  user_id: z.string().uuid(),
});

const ListarAcessosSchema = z.object({
  action: z.literal("listar-acessos"),
});

const ToggleBlockSchema = z.object({
  action: z.literal("toggle-block"),
  user_id: z.string().uuid(),
  is_blocked: z.boolean(),
});

// Nome/telefone não têm risco nenhum de ficarem fora de sincronia com o Auth;
// e-mail tem — é ele que a pessoa usa para entrar — então recebe tratamento à
// parte no case abaixo. Os três são opcionais: a tela manda só o que mudou.
const UpdateProfileSchema = z.object({
  action: z.literal("update-profile"),
  user_id: z.string().uuid(),
  full_name: z.string().min(2).max(255).optional(),
  phone: z.string().max(30).nullable().optional(),
  email: z.string().email().optional(),
});

const BodySchema = z.discriminatedUnion("action", [
  CreateSchema,
  DeleteSchema,
  AssignProfileSchema,
  UpdateRoleSchema,
  ResetPasswordSchema,
  ToggleBlockSchema,
  UpdateProfileSchema,
  ListarAcessosSchema,
]);

const PERFIL_DO_PAPEL_LEGADO: Record<string, string> = {
  admin: "Administrador",
  gerente: "Gerente",
  corretor: "Corretor",
};

async function temPermissao(sb: any, userId: string, permissao: string): Promise<boolean> {
  const { data, error } = await sb.rpc("has_permission", { _user_id: userId, _permissao: permissao });
  if (error) throw error;
  return data === true;
}

async function perfilConcede(sb: any, perfilId: string, permissao: string): Promise<boolean> {
  const { data, error } = await sb
    .from("perfil_permissoes")
    .select("permissao")
    .eq("perfil_id", perfilId)
    .eq("permissao", permissao)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

async function idDoPerfilPorNome(sb: any, nome: string): Promise<string | null> {
  const { data } = await sb.from("perfis_acesso").select("id").eq("nome", nome).maybeSingle();
  return data?.id ?? null;
}

/** Quantas contas ativas, além do alvo, conseguem gerenciar usuários. */
async function outrosGestoresAtivos(sb: any, alvo: string): Promise<number> {
  const { data: perfis, error: e1 } = await sb
    .from("perfil_permissoes").select("perfil_id").eq("permissao", "usuarios.gerenciar");
  if (e1) throw e1;
  const idsPerfis = (perfis ?? []).map((p: any) => p.perfil_id);
  if (idsPerfis.length === 0) return 0;

  // Sem embed do PostgREST: usuario_perfil e profiles não têm FK entre si
  // (ambas apontam para auth.users).
  const { data: vinculos, error: e2 } = await sb
    .from("usuario_perfil").select("user_id").in("perfil_id", idsPerfis);
  if (e2) throw e2;
  const outros = (vinculos ?? []).map((v: any) => v.user_id).filter((id: string) => id !== alvo);
  if (outros.length === 0) return 0;

  // Bloqueados não contam: uma conta banida não consegue administrar.
  const { data: contas, error: e3 } = await sb
    .from("profiles").select("user_id, is_blocked").in("user_id", outros);
  if (e3) throw e3;
  return (contas ?? []).filter((p: any) => p.is_blocked !== true).length;
}

async function aplicarPerfil(sb: any, userId: string, perfilId: string, atribuidoPor: string): Promise<void> {
  const { error } = await sb.from("usuario_perfil").upsert(
    { user_id: userId, perfil_id: perfilId, atribuido_por: atribuidoPor, atribuido_em: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  if (error) throw error;

  // Espelho legado em user_roles. Desde a etapa 2 nenhuma policy de tabela em uso
  // lê esta tabela — só as das tabelas antigas, que o aplicativo não usa. Mantê-la
  // coerente evita que quem consulta o banco tire conclusão errada. Falha aqui não
  // desfaz o perfil, que é o que vale.
  //
  // profiles.is_aprovador NÃO entra aqui: desde a etapa 3 é um interruptor
  // independente do perfil (dá a permissão de aprovar a UMA pessoa sem mexer no
  // perfil dela). Sincronizá-lo com o perfil apagaria essa escolha a cada troca.
  try {
    const { data: perfil } = await sb
      .from("perfis_acesso").select("permissoes_fixas").eq("id", perfilId).maybeSingle();
    const papel = perfil?.permissoes_fixas
      ? "corretor"
      : (await perfilConcede(sb, perfilId, "usuarios.gerenciar")) ? "admin" : "gerente";

    const passos = [
      await sb.from("user_roles").upsert({ user_id: userId, role: papel }, { onConflict: "user_id,role" }),
      await sb.from("user_roles").delete().eq("user_id", userId).neq("role", papel),
    ];
    const falha = passos.find((p: any) => p.error)?.error;
    if (falha) console.error("[admin-users] perfil aplicado; espelho legado falhou:", falha.message);
  } catch (e) {
    console.error("[admin-users] perfil aplicado; espelho legado falhou:", String(e));
  }
}

serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const json = (corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (!ALLOWED_ORIGINS.includes(origin) && !isVercelPreviewOrigin(origin)) {
    return json({ error: "Origin not allowed" }, 403);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ error: "Not authenticated" }, 401);
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    // Verify caller
    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);

    if (userError || !user) {
      return json({ error: "Invalid user" }, 401);
    }

    // A porta de entrada aceita quem tem qualquer uma das duas permissões — o
    // gate fino por ação vem depois. Sem isto, alguém com só "atribuir perfil"
    // (e não "gerenciar usuários") ficaria sem conseguir nem tentar.
    const podeOperar = await temPermissao(supabaseAdmin, user.id, "usuarios.gerenciar");
    const podeAtribuirPerfil = await temPermissao(supabaseAdmin, user.id, "usuarios.atribuir_perfil");
    if (!podeOperar && !podeAtribuirPerfil) {
      return json({ error: "Sua conta não tem permissão para gerenciar usuários." }, 403);
    }

    // Validate input
    const body = await req.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Dados inválidos", details: parsed.error.flatten() }, 400);
    }
    const validatedBody = parsed.data;

    // Perfil de destino, para as ações que definem o perfil de alguém.
    let perfilDestino: string | null = null;
    if (validatedBody.action === "assign-profile") {
      perfilDestino = validatedBody.perfil_id;
    } else if (validatedBody.action === "update-role") {
      perfilDestino = await idDoPerfilPorNome(supabaseAdmin, PERFIL_DO_PAPEL_LEGADO[validatedBody.role]);
    } else if (validatedBody.action === "create") {
      perfilDestino = validatedBody.perfil_id
        ?? (validatedBody.role ? await idDoPerfilPorNome(supabaseAdmin, PERFIL_DO_PAPEL_LEGADO[validatedBody.role]) : null);
    }

    const trocaPerfil = validatedBody.action === "assign-profile" || validatedBody.action === "update-role";
    const pediuPerfil = trocaPerfil ||
      (validatedBody.action === "create" && (!!validatedBody.perfil_id || !!validatedBody.role));

    if (pediuPerfil) {
      const { data: existe } = perfilDestino
        ? await supabaseAdmin.from("perfis_acesso").select("id").eq("id", perfilDestino).maybeSingle()
        : { data: null };
      if (!existe) return json({ error: "Perfil de acesso não encontrado." }, 400);
    }

    // Trocar o perfil de alguém (na criação ou depois) é "atribuir perfil";
    // criar/bloquear/resetar/excluir sem mexer no perfil é "gerenciar usuários".
    // Gravidades diferentes, permissões diferentes — ver a migration da etapa 3.
    if (pediuPerfil && !podeAtribuirPerfil) {
      return json({ error: "Sua conta não tem permissão para atribuir perfil de acesso." }, 403);
    }
    if (!pediuPerfil && !podeOperar) {
      return json({ error: "Sua conta não tem permissão para gerenciar usuários." }, 403);
    }

    // --- Travas contra perda da capacidade de gerenciar usuários ---
    //
    // Sem elas, alguém podia tirar o próprio acesso, e a última conta capaz de
    // gerenciar usuários podia sumir — deixando ninguém capaz de administrar nada.
    // Não há tela de recuperação para isso: só restaria mexer direto no banco.
    //
    // As duas regras são independentes. Ninguém age destrutivamente sobre a própria
    // conta (mesmo havendo outros gestores), e a última conta gestora não pode ser
    // removida (mesmo por outra pessoa). O banco repete a segunda num trigger; aqui
    // ela existe para responder com uma mensagem clara.
    const negar = (mensagem: string) => json({ error: mensagem }, 409);
    const alvo = "user_id" in validatedBody ? validatedBody.user_id : null;

    if (alvo) {
      const perdeGestao =
        validatedBody.action === "delete" ||
        (validatedBody.action === "toggle-block" && validatedBody.is_blocked) ||
        (trocaPerfil && perfilDestino !== null &&
          !(await perfilConcede(supabaseAdmin, perfilDestino, "usuarios.gerenciar")));

      if (perdeGestao) {
        if (alvo === user.id) {
          return negar(
            "Você não pode excluir, bloquear ou tirar da própria conta a permissão de gerenciar usuários. Peça a outra pessoa que a tenha."
          );
        }

        if (
          (await temPermissao(supabaseAdmin, alvo, "usuarios.gerenciar")) &&
          (await outrosGestoresAtivos(supabaseAdmin, alvo)) === 0
        ) {
          return negar(
            "Esta é a única conta ativa capaz de gerenciar usuários. Dê essa permissão a outra pessoa antes de remover esta."
          );
        }
      }
    }

    switch (validatedBody.action) {
      case "create": {
        const { email, password, full_name } = validatedBody;

        const { data: authData, error: authError } =
          await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name },
          });

        if (authError) throw authError;

        // O trigger on_auth_user_created já deixou a conta no perfil Corretor.
        if (perfilDestino && authData.user) {
          try {
            await aplicarPerfil(supabaseAdmin, authData.user.id, perfilDestino, user.id);
          } catch (e) {
            console.error("[admin-users] conta criada, perfil nao aplicado:", String(e));
            // A conta existe mas ficou no perfil padrão. Dizer isso é melhor do
            // que reportar sucesso e deixar a inconsistência escondida.
            return json({
              error: "Conta criada, mas o perfil de acesso não pôde ser aplicado. Ajuste o perfil na lista de usuários.",
              user_id: authData.user.id,
            }, 500);
          }
        }

        return json({ success: true, user_id: authData.user?.id });
      }

      case "delete": {
        const { user_id } = validatedBody;
        const { error: deleteError } =
          await supabaseAdmin.auth.admin.deleteUser(user_id);
        if (deleteError) throw deleteError;

        return json({ success: true });
      }

      case "assign-profile":
      case "update-role": {
        await aplicarPerfil(supabaseAdmin, validatedBody.user_id, perfilDestino!, user.id);
        return json({ success: true });
      }

      case "reset-password": {
        const { user_id } = validatedBody;
        const { data: userData, error: userError } =
          await supabaseAdmin.auth.admin.getUserById(user_id);

        if (userError || !userData?.user?.email) {
          throw new Error("Usuário não encontrado.");
        }

        const nome = (userData.user.user_metadata?.full_name as string | undefined) ?? null;
        const jaTinhaConta = !!userData.user.last_sign_in_at;

        // Sem query string no redirectTo de propósito: a página de destino
        // precisa bater exatamente com o que está na lista de URLs permitidas
        // do Supabase (Authentication → URL Configuration) — acrescentar algo
        // aqui poderia rejeitar o link ou perder o parâmetro no meio do
        // caminho. O texto muda pelo conteúdo do e-mail, não pela URL.
        //
        // O serviço de e-mail embutido do Supabase avisa, no próprio painel,
        // que não é feito para produção (limite de taxa baixo) — não dava
        // conta de 370+ corretores. generateLink() aqui só GERA o link, sem
        // mandar nada; quem envia é enviarEmail(), pela Microsoft Graph.
        const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
          type: "recovery",
          email: userData.user.email,
          options: { redirectTo: `${APP_PUBLIC_URL}/reset-password` },
        });
        if (linkError) throw linkError;

        const link = linkData?.properties?.action_link;
        if (!link) throw new Error("Não foi possível gerar o link de acesso.");

        await enviarEmail({
          paraEmail: userData.user.email,
          paraNome: nome,
          assunto: jaTinhaConta ? "Redefinição de senha — Simulador Domma" : "Bem-vindo ao Simulador Domma",
          corpoHtml: montarEmailDeAcesso(nome, link, jaTinhaConta),
        });

        return json({ success: true, message: "E-mail de acesso enviado." });
      }

      // Quem nunca fez login (last_sign_in_at nulo) recebe o mesmo e-mail acima,
      // mas a tela mostra "Enviar 1º acesso" em vez de "Redefinir senha" — a
      // conta nasce com senha aleatória que ninguém conhece, então para essa
      // pessoa não existe senha nenhuma para "resetar" ainda.
      case "listar-acessos": {
        const acessos: Record<string, string | null> = {};
        let pagina = 1;
        const porPagina = 200;
        // deno-lint-ignore no-constant-condition
        while (true) {
          const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: pagina, perPage: porPagina });
          if (error) throw error;
          for (const u of data.users) acessos[u.id] = u.last_sign_in_at ?? null;
          if (data.users.length < porPagina) break;
          pagina++;
        }
        return json({ success: true, acessos });
      }

      case "update-profile": {
        const { user_id, full_name, phone, email } = validatedBody;

        // O e-mail é o que a pessoa usa para logar (auth.users.email) —
        // profiles.email é só um espelho. Gravar um sem o outro deixaria a
        // tela mostrando um e-mail que não é mais o de login, e o botão
        // "Resetar Senha" desta mesma tela mandaria o link para o antigo.
        if (email) {
          const { error: emailError } =
            await supabaseAdmin.auth.admin.updateUserById(user_id, { email, email_confirm: true });
          if (emailError) throw emailError;
        }

        const patch: Record<string, unknown> = {};
        if (full_name !== undefined) patch.full_name = full_name;
        if (phone !== undefined) patch.phone = phone;
        if (email !== undefined) patch.email = email;

        if (Object.keys(patch).length > 0) {
          const { error: profileError } = await supabaseAdmin
            .from("profiles")
            .update(patch)
            .eq("user_id", user_id);

          if (profileError) {
            // Quando o e-mail já mudou no Auth, a conta ficou com os dois
            // lados diferentes. Dizer isso é melhor do que "sucesso".
            return json({
              error: email
                ? "O e-mail foi atualizado para login, mas os demais dados do cadastro não puderam ser salvos. Tente novamente."
                : "Não foi possível salvar os dados do cadastro.",
            }, 500);
          }
        }

        return json({ success: true });
      }

      case "toggle-block": {
        const { user_id, is_blocked } = validatedBody;

        const { error: blockError } = await supabaseAdmin
          .from("profiles")
          .update({ is_blocked })
          .eq("user_id", user_id);

        if (blockError) throw blockError;

        if (is_blocked) {
          await supabaseAdmin.auth.admin.updateUserById(user_id, {
            ban_duration: "876000h",
          });
        } else {
          await supabaseAdmin.auth.admin.updateUserById(user_id, {
            ban_duration: "none",
          });
        }

        return json({ success: true });
      }

      default:
        return json({ error: "Invalid action" }, 400);
    }
  } catch (error) {
    console.error('[Admin Users Error]', error);

    // As travas do banco (trg_garante_gestor_*) respondem com
    // insufficient_privilege e uma mensagem já escrita para quem usa a tela.
    const codigo = (error as any)?.code;
    const mensagem = String((error as any)?.message ?? "");
    if (codigo === "42501" && mensagem && !mensagem.includes("row-level security")) {
      return json({ error: mensagem }, 409);
    }

    const errorStr = String(error);
    let safeMessage = 'Operação falhou. Tente novamente.';
    if (errorStr.includes('already') || errorStr.includes('duplicate')) {
      safeMessage = 'Usuário já existe.';
    } else if (errorStr.includes('invalid') || errorStr.includes('constraint')) {
      safeMessage = 'Dados inválidos.';
    } else if (errorStr.includes('permission') || errorStr.includes('denied')) {
      safeMessage = 'Operação não autorizada.';
    }
    return json({ error: safeMessage }, 500);
  }
});
