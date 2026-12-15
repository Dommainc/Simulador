import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { pisoLocal } from "./banco";
import { acessoComissoes, type AcessoComissoes } from "./permissoes";

export type AcessoComissoesTela = AcessoComissoes & {
  email: string;
  /** Id do corretor no CV gravado no perfil (vínculo do portal). */
  idCorretorCv: string | null;
  carregando: boolean;
};

/** Id do corretor no CV do próprio perfil. O trigger do banco impede o próprio usuário de mudar este campo. */
async function lerIdCorretorCv(userId: string): Promise<string | null> {
  const { data } = await supabase.from("profiles").select("cvcrm_corretor_id").eq("user_id", userId).maybeSingle();
  const id = (data as { cvcrm_corretor_id?: unknown } | null)?.cvcrm_corretor_id;
  return id === null || id === undefined || String(id).trim() === "" ? null : String(id).trim();
}

/**
 * O que a pessoa logada pode no módulo. É conveniência de tela: o servidor confere de novo a cada pedido,
 * pelo token, antes de ler ou gravar qualquer coisa.
 */
export function useAcessoComissoes(): AcessoComissoesTela {
  const { can, user, profile, isLoading } = useAuth();
  const vinculo = useQuery({
    queryKey: ["comissoes-vinculo", user?.id],
    queryFn: () => lerIdCorretorCv(user!.id),
    enabled: !!user?.id,
    staleTime: 10 * 60_000,
  });
  const idCorretorCv = vinculo.data ?? null;
  const pode = (chave: string) => can(chave as Parameters<typeof can>[0]);
  const acesso = acessoComissoes(pode, { pisoLocal, temCorretorCv: !!idCorretorCv });
  return { ...acesso, email: profile?.email ?? user?.email ?? "", idCorretorCv, carregando: isLoading || vinculo.isLoading };
}
