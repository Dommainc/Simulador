-- Restringe o acesso do gerente às simulações do seu próprio time.
--
-- Antes desta migration, "simulacoes_select" liberava `has_role(auth.uid(), 'gerente')`
-- sem qualquer recorte: qualquer gerente lia TODAS as simulações da base. O filtro por
-- time existia apenas no frontend (MeusRegistros/Meu Time), o que não é barreira — bastava
-- chamar a API do PostgREST direto. Como `dados_completos` guarda nome, CPF, RG, telefone e
-- renda do cliente, é o mesmo problema de LGPD já tratado no acesso a pré-cadastro.
--
-- O time é o do CVCRM (`profiles.cvcrm_idtime`), fonte da verdade única do sistema.

-- Função SECURITY DEFINER: comparar dois perfis dentro da policy exigiria ler `profiles`
-- com as permissões do próprio usuário, o que reintroduz a recursão de RLS já corrigida
-- na migration 20260320144129.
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
  'Gerente sem time atribuído não enxerga ninguém além de si — na dúvida, não se amplia '
  'acesso a dado pessoal de cliente.';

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

-- Nota: aprovador mantém leitura de TODAS as simulações (não filtrado por status no RLS).
-- A tela Aprovacoes.tsx filtra por status = 'aguardando_aprovacao'. Acesso amplo é intencional
-- e decidido na migration 20260527.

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

-- A policy de DELETE não muda: já era dono-com-rascunho ou admin.
