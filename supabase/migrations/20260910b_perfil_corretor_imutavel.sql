-- O perfil Corretor não é customizável.
--
-- Decisão do produto: a personalização de perfis vale para os usuários de
-- sistema (os que aparecem na aba Usuários — admin, gerente e os perfis novos
-- que vierem). O corretor tem um conjunto fixo de permissões.
--
-- A razão é de escala e de origem: são 364 corretores contra 12 usuários de
-- sistema, e eles não são cadastrados à mão — entram e saem pela sincronização
-- horária do CVCRM. Mexer nas permissões desse perfil altera o acesso de
-- centenas de pessoas de uma vez, sem que ninguém tenha pedido.
--
-- Isto é regra do banco, não convenção de tela: um PATCH direto no PostgREST
-- também é barrado.

ALTER TABLE public.perfis_acesso
  ADD COLUMN IF NOT EXISTS permissoes_fixas BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.perfis_acesso.permissoes_fixas IS
  'Quando verdadeiro, as permissões deste perfil não podem ser alteradas. Usado '
  'no perfil Corretor, cujo acesso é definido pelo produto e não pelo administrador.';

UPDATE public.perfis_acesso
   SET permissoes_fixas = TRUE
 WHERE nome = 'Corretor';

-- ════════════════════════════════════════════════════════════════════════
-- Trigger: bloqueia alterar as permissões de um perfil fixo
-- ════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.impede_alterar_perfil_fixo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  perfil_alvo UUID;
  nome_perfil TEXT;
  eh_fixo BOOLEAN;
BEGIN
  perfil_alvo := COALESCE(NEW.perfil_id, OLD.perfil_id);

  SELECT nome, permissoes_fixas INTO nome_perfil, eh_fixo
  FROM public.perfis_acesso WHERE id = perfil_alvo;

  IF eh_fixo THEN
    RAISE EXCEPTION
      'As permissões do perfil "%" são definidas pelo produto e não podem ser alteradas.', nome_perfil
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN COALESCE(NEW, OLD);
END $$;

DROP TRIGGER IF EXISTS trg_impede_alterar_perfil_fixo ON public.perfil_permissoes;
CREATE TRIGGER trg_impede_alterar_perfil_fixo
  BEFORE INSERT OR UPDATE OR DELETE ON public.perfil_permissoes
  FOR EACH ROW EXECUTE FUNCTION public.impede_alterar_perfil_fixo();

-- ════════════════════════════════════════════════════════════════════════
-- Trigger: perfil fixo não pode ser renomeado nem excluído
-- ════════════════════════════════════════════════════════════════════════
--
-- Sem isto, dava para contornar o bloqueio acima excluindo o perfil e criando
-- outro com o mesmo nome — os 364 usuários ficariam órfãos no caminho.
CREATE OR REPLACE FUNCTION public.protege_perfil_fixo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.permissoes_fixas THEN
      RAISE EXCEPTION 'O perfil "%" é do produto e não pode ser excluído.', OLD.nome
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
  END IF;

  -- A descrição pode ser ajustada; nome e o próprio travamento, não.
  IF OLD.permissoes_fixas AND (NEW.nome IS DISTINCT FROM OLD.nome
                               OR NEW.permissoes_fixas IS DISTINCT FROM OLD.permissoes_fixas) THEN
    RAISE EXCEPTION 'O perfil "%" é do produto: nome e travamento não podem mudar.', OLD.nome
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_protege_perfil_fixo ON public.perfis_acesso;
CREATE TRIGGER trg_protege_perfil_fixo
  BEFORE UPDATE OR DELETE ON public.perfis_acesso
  FOR EACH ROW EXECUTE FUNCTION public.protege_perfil_fixo();

-- ════════════════════════════════════════════════════════════════════════
-- Perfil com usuários não pode ser excluído
-- ════════════════════════════════════════════════════════════════════════
--
-- usuario_perfil.perfil_id já é NOT NULL com FK sem ON DELETE, então o banco
-- barra por integridade referencial. O comentário fica registrado para quem for
-- construir a tela da etapa 3 não interpretar o erro como bug.
COMMENT ON TABLE public.usuario_perfil IS
  'Um perfil por usuário. A FK sem ON DELETE impede excluir um perfil que ainda '
  'tenha gente — evita deixar usuário sem perfil nenhum.';
