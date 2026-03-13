import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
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

    const supabaseUser = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      {
        global: { headers: { Authorization: authHeader } },
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );

    const {
      data: { user },
    } = await supabaseUser.auth.getUser();

    if (!user) {
      return new Response(
        JSON.stringify({ error: "Invalid user" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 401 }
      );
    }

    const { data: roleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .single();

    if (!roleData || roleData.role !== "admin") {
      return new Response(
        JSON.stringify({ error: "Unauthorized - admin only" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 403 }
      );
    }

    const body = await req.json();
    const { action } = body;

    switch (action) {
      case "create": {
        const { email, password, full_name, role = "corretor" } = body;

        const { data: authData, error: authError } =
          await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name },
          });

        if (authError) throw authError;

        if (role !== "corretor" && authData.user) {
          await supabaseAdmin
            .from("user_roles")
            .update({ role })
            .eq("user_id", authData.user.id);
        }

        return new Response(
          JSON.stringify({ success: true, user_id: authData.user?.id }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "delete": {
        const { user_id } = body;

        const { error: deleteError } =
          await supabaseAdmin.auth.admin.deleteUser(user_id);

        if (deleteError) throw deleteError;

        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "update-role": {
        const { user_id, role } = body;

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
        const { user_id } = body;

        // Get user email
        const { data: userData, error: userError } =
          await supabaseAdmin.auth.admin.getUserById(user_id);

        if (userError || !userData?.user?.email) {
          throw new Error("Usuário não encontrado.");
        }

        // Generate password reset link
        const { data: linkData, error: linkError } =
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
        const { user_id, is_blocked } = body;

        const { error: blockError } = await supabaseAdmin
          .from("profiles")
          .update({ is_blocked })
          .eq("user_id", user_id);

        if (blockError) throw blockError;

        // If blocking, also invalidate their sessions
        if (is_blocked) {
          // Sign out the user from all sessions
          await supabaseAdmin.auth.admin.updateUserById(user_id, {
            ban_duration: "876000h", // ~100 years
          });
        } else {
          // Unban the user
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
