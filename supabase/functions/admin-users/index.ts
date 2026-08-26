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

const CreateSchema = z.object({
  action: z.literal("create"),
  email: z.string().email(),
  password: z.string().min(8).max(72),
  full_name: z.string().min(2).max(255),
  role: z.enum(["admin", "gerente", "corretor"]).default("corretor"),
});

const DeleteSchema = z.object({
  action: z.literal("delete"),
  user_id: z.string().uuid(),
});

const UpdateRoleSchema = z.object({
  action: z.literal("update-role"),
  user_id: z.string().uuid(),
  role: z.enum(["admin", "gerente", "corretor"]),
});

const ResetPasswordSchema = z.object({
  action: z.literal("reset-password"),
  user_id: z.string().uuid(),
});

const ToggleBlockSchema = z.object({
  action: z.literal("toggle-block"),
  user_id: z.string().uuid(),
  is_blocked: z.boolean(),
});

const BodySchema = z.discriminatedUnion("action", [
  CreateSchema,
  DeleteSchema,
  UpdateRoleSchema,
  ResetPasswordSchema,
  ToggleBlockSchema,
]);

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

  if (!ALLOWED_ORIGINS.includes(origin) && !isVercelPreviewOrigin(origin)) {
    return new Response(
      JSON.stringify({ error: "Origin not allowed" }),
      { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Not authenticated" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 401 }
      );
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
      return new Response(
        JSON.stringify({ error: "Invalid user" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 401 }
      );
    }

    // A tabela permite mais de um papel por usuario -- UNIQUE (user_id, role), nao
    // UNIQUE (user_id). Com `.single()`, um admin que tivesse tambem a linha
    // 'corretor' recebia erro e ficava trancado fora de todas as acoes
    // administrativas. Perguntar pela linha 'admin' diretamente resolve.
    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();

    if (!adminRole) {
      return new Response(
        JSON.stringify({ error: "Unauthorized - admin only" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 403 }
      );
    }

    // Validate input
    const body = await req.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: "Dados inválidos", details: parsed.error.flatten() }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }
    const validatedBody = parsed.data;

    // --- Travas contra perda de acesso administrativo ---
    //
    // Um admin conseguia excluir, bloquear ou rebaixar a si mesmo, e o ultimo admin
    // do sistema podia sumir -- deixando ninguem capaz de administrar nada. Nao ha
    // tela de recuperacao para isso: so restaria mexer direto no banco.
    //
    // As duas regras sao independentes. Um admin nao age destrutivamente sobre a
    // propria conta (mesmo havendo outros admins), e o ultimo admin nao pode ser
    // removido (mesmo por outro admin).

    const acoesDestrutivas = ["delete", "toggle-block", "update-role"];
    const alvo = "user_id" in validatedBody ? validatedBody.user_id : null;

    const negar = (mensagem: string) =>
      new Response(
        JSON.stringify({ error: mensagem }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 409 }
      );

    if (alvo && acoesDestrutivas.includes(validatedBody.action)) {
      const ehSobreSiMesmo = alvo === user.id;

      // Desbloquear a si mesmo e inofensivo -- e rebaixar-se nao, mesmo para 'admin'
      // (seria no-op, mas deixar passar convida a confusao).
      const perdeAcessoProprio =
        validatedBody.action === "delete" ||
        (validatedBody.action === "toggle-block" && validatedBody.is_blocked) ||
        (validatedBody.action === "update-role" && validatedBody.role !== "admin");

      if (ehSobreSiMesmo && perdeAcessoProprio) {
        return negar(
          "Você não pode excluir, bloquear ou rebaixar a própria conta de administrador. Peça a outro administrador."
        );
      }

      // O alvo perde a condicao de admin nesta operacao?
      const alvoDeixaDeSerAdmin =
        validatedBody.action === "delete" ||
        (validatedBody.action === "toggle-block" && validatedBody.is_blocked) ||
        (validatedBody.action === "update-role" && validatedBody.role !== "admin");

      if (alvoDeixaDeSerAdmin) {
        const { data: alvoEhAdmin } = await supabaseAdmin
          .from("user_roles")
          .select("user_id")
          .eq("user_id", alvo)
          .eq("role", "admin")
          .maybeSingle();

        if (alvoEhAdmin) {
          // Sem embed do PostgREST aqui: user_roles e profiles nao tem FK entre si
          // (ambas apontam para auth.users), entao `profiles!inner(...)` falharia.
          const { data: todosAdmins } = await supabaseAdmin
            .from("user_roles")
            .select("user_id")
            .eq("role", "admin");

          const outros = (todosAdmins ?? [])
            .map((a: any) => a.user_id)
            .filter((id: string) => id !== alvo);

          // Bloqueados nao contam: um admin banido nao consegue administrar.
          let restantes: string[] = [];
          if (outros.length > 0) {
            const { data: perfis } = await supabaseAdmin
              .from("profiles")
              .select("user_id, is_blocked")
              .in("user_id", outros);

            restantes = (perfis ?? [])
              .filter((p: any) => p.is_blocked !== true)
              .map((p: any) => p.user_id);
          }

          if (restantes.length === 0) {
            return negar(
              "Esta é a única conta de administrador ativa. Promova outro administrador antes de remover esta."
            );
          }
        }
      }
    }

    switch (validatedBody.action) {
      case "create": {
        const { email, password, full_name, role } = validatedBody;

        const { data: authData, error: authError } =
          await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name },
          });

        if (authError) throw authError;

        // O trigger on_auth_user_created ja inseriu a linha com 'corretor'. O erro
        // deste update era descartado: quando ele falhava, a tela dizia "usuario
        // criado" e o usuario ficava com o papel errado, sem ninguem perceber.
        // Upsert em vez de update porque um trigger que nao rodou deixaria o update
        // sem linha para alterar -- e sem erro nenhum.
        if (role !== "corretor" && authData.user) {
          const { error: roleError } = await supabaseAdmin
            .from("user_roles")
            .upsert({ user_id: authData.user.id, role }, { onConflict: "user_id,role" });

          if (roleError) {
            // A conta existe mas ficou com o papel padrao. Dizer isso e melhor do
            // que reportar sucesso e deixar a inconsistencia escondida.
            return new Response(
              JSON.stringify({
                error: "Conta criada, mas o perfil de acesso não pôde ser aplicado. Ajuste o perfil na lista de usuários.",
                user_id: authData.user.id,
              }),
              { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
            );
          }
        }

        return new Response(
          JSON.stringify({ success: true, user_id: authData.user?.id }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "delete": {
        const { user_id } = validatedBody;
        const { error: deleteError } =
          await supabaseAdmin.auth.admin.deleteUser(user_id);
        if (deleteError) throw deleteError;

        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "update-role": {
        const { user_id, role } = validatedBody;
        const { error: roleError } = await supabaseAdmin
          .from("user_roles")
          .update({ role })
          .eq("user_id", user_id);
        if (roleError) throw roleError;

        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "reset-password": {
        const { user_id } = validatedBody;
        const { data: userData, error: userError } =
          await supabaseAdmin.auth.admin.getUserById(user_id);

        if (userError || !userData?.user?.email) {
          throw new Error("Usuário não encontrado.");
        }

        const { error: linkError } =
          await supabaseAdmin.auth.admin.generateLink({
            type: "recovery",
            email: userData.user.email,
            options: {
              redirectTo: `${req.headers.get("origin") || Deno.env.get("SUPABASE_URL")?.replace('.supabase.co', '.lovable.app')}/reset-password`,
            },
          });

        if (linkError) throw linkError;

        return new Response(
          JSON.stringify({ success: true, message: "E-mail de recuperação enviado." }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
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

        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      default:
        return new Response(
          JSON.stringify({ error: "Invalid action" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
        );
    }
  } catch (error) {
    console.error('[Admin Users Error]', error);
    const errorStr = String(error);
    let safeMessage = 'Operação falhou. Tente novamente.';
    if (errorStr.includes('already') || errorStr.includes('duplicate')) {
      safeMessage = 'Usuário já existe.';
    } else if (errorStr.includes('invalid') || errorStr.includes('constraint')) {
      safeMessage = 'Dados inválidos.';
    } else if (errorStr.includes('permission') || errorStr.includes('denied')) {
      safeMessage = 'Operação não autorizada.';
    }
    return new Response(
      JSON.stringify({ error: safeMessage }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    );
  }
});
