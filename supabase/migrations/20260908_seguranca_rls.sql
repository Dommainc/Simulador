-- Correções de segurança no RLS — arquivo único, idempotente.
--
-- Substitui 20260821_rls_simulacoes_por_time.sql (que nunca chegou a ser
-- aplicado): recria aquelas policies e acrescenta duas falhas encontradas na
-- revisão de 08/09/2026. Rodar este arquivo resolve os três problemas.
--
--   1. Gerente lia TODAS as simulações da base, sem recorte de time.
--   2. Admin não conseguia gravar no perfil de outro usuário — as três
--      operações do painel falhavam em silêncio.
--   3. O autor da simulação podia aprovar a própria simulação pela API.

-- ════════════════════════════════════════════════════════════════════════
-- 1. Gerente só enxerga as simulações do seu time
-- ════════════════════════════════════════════════════════════════════════
--
-- A policy anterior liberava has_role(auth.uid(), 'gerente') sem qualquer
-- recorte: qualquer gerente lia todas as simulações. O filtro por time existia
-- só no frontend, o que não é barreira — bastava chamar o PostgREST direto.
-- Como dados_completos guarda nome, CPF, RG, telefone e renda do cliente, é o
-- mesmo problema de LGPD já tratado no acesso a pré-cadastro.
--
-- O time é o do CVCRM (profiles.cvcrm_idtime), fonte da verdade única.

-- SECURITY DEFINER: comparar dois perfis dentro da policy exigiria ler
-- `profiles` com as permissões do próprio usuário, o que reintroduz a recursão
-- de RLS já corrigida na migration 20260320144129.
CREATE OR REPLACE FUNCTION public.gerente_ve_simulacao(_gerente uuid, _dono uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles g
    JOIN public.profiles d ON d.cvcrm_idtime = g.cvcrm_idtime
    WHERE g.user_id = _gerente
      AND d.user_id = _dono
      AND g.cvcrm_idtime IS NOT NULL
  );
$$;

COMMENT ON FUNCTION public.gerente_ve_simulacao(uuid, uuid) IS
  'Verdadeiro quando gerente e dono da simulação compartilham o mesmo cvcrm_idtime. '
  'Gerente sem time atribuído não enxerga ninguém além de si — na dúvida, não se '
  'amplia acesso a dado pessoal de cliente.';

DROP POLICY IF EXISTS "simulacoes_select" ON public.simulacoes;
CREATE POLICY "simulacoes_select" ON public.simulacoes
  FOR SELECT USING (
    auth.uid() = user_id
    OR has_role(auth.uid(), 'admin')
    OR (
      has_role(auth.uid(), 'gerente')
      AND public.gerente_ve_simulacao(auth.uid(), user_id)
    )
    OR EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND is_aprovador = TRUE)
  );

-- Nota: aprovador mantém leitura de TODAS as simulações (não filtrado por status
-- no RLS). A tela Aprovacoes.tsx filtra por status = 'aguardando_aprovacao'.
-- Acesso amplo é intencional, decidido na migration 20260527.

DROP POLICY IF EXISTS "simulacoes_update" ON public.simulacoes;
CREATE POLICY "simulacoes_update" ON public.simulacoes
  FOR UPDATE USING (
    auth.uid() = user_id
    OR has_role(auth.uid(), 'admin')
    OR (
      has_role(auth.uid(), 'gerente')
      AND public.gerente_ve_simulacao(auth.uid(), user_id)
    )
    OR EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND is_aprovador = TRUE)
  );

-- Policy legada da época em que o time vivia nas tabelas locais. Como policies
-- permissivas se somam (OR), ela é uma SEGUNDA porta de acesso: um gerente
-- listado em team_members alcançaria as simulações daquele time mesmo sem
-- compartilhar o cvcrm_idtime, furando o recorte acima. A verificação em
-- produção em 08/09/2026 encontrou 6 registros em team_members — não era código
-- morto. Com o time unificado no CVCRM, esta policy sai.
DROP POLICY IF EXISTS "Gerentes veem simulacoes do time" ON public.simulacoes;

-- A policy de DELETE não muda: já era dono-com-rascunho ou admin.

-- ════════════════════════════════════════════════════════════════════════
-- 2. Admin pode gravar no perfil de outro usuário
-- ════════════════════════════════════════════════════════════════════════
--
-- `profiles` tinha uma única policy de UPDATE: USING (auth.uid() = user_id).
-- Sem exceção para admin, um UPDATE do painel sobre a linha de outra pessoa
-- casava com ZERO linhas — o Postgres não acusa erro nesse caso, então o
-- supabase-js devolvia sucesso e a tela mostrava "salvo" sem ter salvo nada.
--
-- Três operações do painel caíam nisso, todas centrais para a integração CVCRM:
--   • AdminCorretores  → cvcrm_corretor_id (chave da autorização de pré-cadastro)
--   • AdminUsuarios    → cvcrm_idtime / cvcrm_time_nome (time do gerente)
--   • AdminUsuarios    → is_aprovador (conceder e, pior, REVOGAR aprovador)
--
-- A revogação silenciosa é o lado de segurança: quem tivesse is_aprovador não
-- deixava de ter pela tela, e o admin não tinha como saber.
--
-- Papéis continuam em user_roles, com policy própria — esta permissão não abre
-- caminho novo de escalonamento.
DROP POLICY IF EXISTS "Admins podem atualizar qualquer perfil" ON public.profiles;
CREATE POLICY "Admins podem atualizar qualquer perfil" ON public.profiles
  FOR UPDATE
  USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

-- ════════════════════════════════════════════════════════════════════════
-- 3. Ninguém aprova a própria simulação
-- ════════════════════════════════════════════════════════════════════════
--
-- "simulacoes_update" libera o dono da linha e não tinha WITH CHECK nenhum, ou
-- seja: o corretor podia mandar um PATCH na própria simulação com
-- status = 'aprovada' e liberar o PDF oficial (sem marca d'água) sem passar por
-- ninguém. A tela nunca ofereceu esse botão, mas a API aceitava.
--
-- Trigger em vez de WITH CHECK porque a regra é sobre a TRANSIÇÃO, não sobre o
-- estado final: o dono precisa continuar editando a própria simulação (salvar,
-- reenviar), e uma checagem sobre o estado final barraria até salvar uma
-- simulação já aprovada. Só o trigger enxerga OLD e NEW.
CREATE OR REPLACE FUNCTION public.checa_transicao_status_simulacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pode_decidir boolean;
BEGIN
  -- Parecer inalterado: é edição comum de conteúdo, não decisão de aprovação.
  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.aprovado_por IS NOT DISTINCT FROM OLD.aprovado_por
     AND NEW.motivo_rejeicao IS NOT DISTINCT FROM OLD.motivo_rejeicao THEN
    RETURN NEW;
  END IF;

  pode_decidir :=
    -- auth.uid() nulo = chamada com service role (edge function), contexto
    -- confiável. Requisição sem sessão já teria sido barrada pelo RLS antes
    -- de chegar aqui.
    auth.uid() IS NULL
    OR public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.is_aprovador = TRUE
    )
    OR (
      public.has_role(auth.uid(), 'gerente')
      AND public.gerente_ve_simulacao(auth.uid(), NEW.user_id)
    );

  IF NOT pode_decidir THEN
    -- O autor pode enviar para aprovação e voltar para rascunho. Não pode
    -- decidir sobre a própria simulação.
    IF NEW.status IN ('aprovada', 'rejeitada') THEN
      RAISE EXCEPTION 'Apenas aprovador, gerente do time ou administrador pode aprovar ou rejeitar uma simulação.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NEW.aprovado_por IS NOT NULL THEN
      RAISE EXCEPTION 'O registro de quem aprovou não pode ser preenchido pelo autor da simulação.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_checa_transicao_status_simulacao ON public.simulacoes;
CREATE TRIGGER trg_checa_transicao_status_simulacao
  BEFORE UPDATE ON public.simulacoes
  FOR EACH ROW EXECUTE FUNCTION public.checa_transicao_status_simulacao();
