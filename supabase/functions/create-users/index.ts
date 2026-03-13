import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface UserToCreate {
  email: string;
  password: string;
  full_name: string;
  phone?: string;
}

function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return typeof email === "string" && emailRegex.test(email) && email.length <= 254;
}

function validateUser(user: any): { valid: boolean; error?: string } {
  if (!user || typeof user !== "object") {
    return { valid: false, error: "Invalid user object" };
  }
  if (!user.email || !isValidEmail(user.email)) {
    return { valid: false, error: "Invalid or missing email" };
  }
  if (!user.password || typeof user.password !== "string" || user.password.length < 6 || user.password.length > 72) {
    return { valid: false, error: "Password must be 6-72 characters" };
  }
  if (!user.full_name || typeof user.full_name !== "string" || user.full_name.length > 255) {
    return { valid: false, error: "Full name is required (max 255 chars)" };
  }
  if (user.phone !== undefined && (typeof user.phone !== "string" || user.phone.length > 20)) {
    return { valid: false, error: "Phone must be a string (max 20 chars)" };
  }
  return { valid: true };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // --- Authentication ---
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 401 }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    // Verify caller identity
    const token = authHeader.replace("Bearer ", "");
    const { data: { user: caller }, error: callerError } = await supabaseAdmin.auth.getUser(token);

    if (callerError || !caller) {
      return new Response(
        JSON.stringify({ error: "Invalid or expired token" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 401 }
      );
    }

    // --- Authorization: admin only ---
    const { data: roleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", caller.id)
      .single();

    if (!roleData || roleData.role !== "admin") {
      return new Response(
        JSON.stringify({ error: "Only administrators can create users" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 403 }
      );
    }

    // --- Input validation ---
    const body = await req.json();
    const { users } = body as { users: UserToCreate[] };

    if (!Array.isArray(users) || users.length === 0) {
      return new Response(
        JSON.stringify({ error: "'users' must be a non-empty array" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    if (users.length > 100) {
      return new Response(
        JSON.stringify({ error: "Maximum 100 users per request" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const results: { email: string; success: boolean; error?: string }[] = [];

    for (const user of users) {
      const validation = validateUser(user);
      if (!validation.valid) {
        results.push({ email: user?.email || "unknown", success: false, error: validation.error });
        continue;
      }

      try {
        const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
          email: user.email,
          password: user.password,
          email_confirm: true,
          user_metadata: { full_name: user.full_name },
        });

        if (authError) {
          const safeError = authError.message.includes('already') ? 'Email já registrado' : 'Falha ao criar usuário';
          results.push({ email: user.email, success: false, error: safeError });
          continue;
        }

        results.push({ email: user.email, success: true });
      } catch (error) {
        results.push({ email: user.email, success: false, error: "Failed to create user" });
      }
    }

    return new Response(JSON.stringify({ results }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("Error in create-users function:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
