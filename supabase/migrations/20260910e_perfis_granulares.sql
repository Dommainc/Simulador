-- Perfis de acesso — ETAPA 3: desmembra permissões agrupadas e corrige a
-- duplicação do aprovador.
--
-- Três pedidos do administrador:
--
-- 1) "As permissões de aprovador estão redundantes. Aplicar quem é aprovador
--    tanto pelo cadastro do usuário quanto pelas permissões de perfis."
--    Hoje aprovar só existe como permissão de PERFIL, e como nenhum perfil real
--    deveria dar isso a todo mundo que o tem, a solução foi criar um perfil
--    inteiro só para as 2 pessoas que aprovam ("Administrador e aprovador") —
--    um perfil a mais só por causa de uma permissão. Isto volta a ter as duas
--    portas que existiam antes dos perfis: a permissão do perfil (para um perfil
--    dedicado a aprovar, se um dia fizer sentido) E um interruptor por pessoa em
--    Usuários (para dar a UMA pessoa sem mudar o perfil dela). Quem tem
--    qualquer uma das duas aprova. O perfil duplicado é desfeito.
--
-- 2) "O perfil de corretor pode exportar PDF com as informações das unidades,
--    ver os status." Exportar PDF do mapa vira permissão própria
--    (mapa.exportar_pdf), concedida ao Corretor. O corretor já vê os status hoje
--    (bloqueada aparece como vendida para quem não gerencia o mapa — regra de
--    negócio definida antes desta sessão, não mudada aqui).
--
-- 3) "As permissões estão muito agrupadas, desmembre mais." Duas permissões
--    guarda-chuva viram duas cada:
--      usuarios.gerenciar    → operação do dia a dia (criar, bloquear, resetar
--                               senha) continua aqui; TROCAR o perfil de alguém
--                               vira usuarios.atribuir_perfil. Sem isto, dar a
--                               alguém o poder de resetar senha também dava a
--                               ele o poder de promover qualquer pessoa a
--                               administrador — coisas de gravidade muito
--                               diferente sob o mesmo interruptor.
--      sincronizacao.executar → disparar a sincronização e ver o histórico
--                               continua aqui; DECIDIR sobre a fila de bloqueio
--                               (a ação que efetivamente tira o acesso de
--                               alguém) vira sincronizacao.decidir_bloqueios.
--    empreendimentos.gerenciar e cca.gerenciar ficam como estão: as telas
--    tratam cadastro e edição como um fluxo só, sem ponto natural de corte.
--
-- Desenho em docs/superpowers/specs/2026-09-09-perfis-de-acesso-design.md

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografia de quem aprova, para conferir no fim que ninguém mudou
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_aprovar AS
SELECT u.id AS user_id,
       (public.has_permission(u.id, 'simulacoes.aprovar')
        OR COALESCE((SELECT p.is_aprovador FROM public.profiles p WHERE p.user_id = u.id), FALSE)) AS aprova
FROM auth.users u;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Catálogo: três permissões novas, duas descrições corrigidas
-- ════════════════════════════════════════════════════════════════════════
INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('mapa.exportar_pdf', 'Mapa', 'Exportar PDF do mapa',
   'Baixar em PDF a relação de unidades e valores do empreendimento selecionado, exatamente como aparece na tela.', 62),
  ('usuarios.atribuir_perfil', 'Administração', 'Atribuir perfil de acesso',
   'Trocar o perfil de acesso de uma pessoa ou de um novo usuário. É o que de fato muda o que alguém pode fazer no sistema — separado de gerenciar usuários porque tem um peso diferente.', 111),
  ('sincronizacao.decidir_bloqueios', 'Administração', 'Decidir bloqueios da sincronização',
   'Na fila de acessos a revisar, escolher quem é bloqueado e quem mantém acesso. Aplicar o bloqueio em si continua exigindo gerenciar usuários.', 131)
ON CONFLICT (chave) DO UPDATE
  SET grupo = EXCLUDED.grupo, rotulo = EXCLUDED.rotulo, descricao = EXCLUDED.descricao, ordem = EXCLUDED.ordem;

UPDATE public.permissoes SET
  descricao = 'Criar contas, bloquear, desbloquear, resetar senha e excluir. Não inclui trocar o perfil de acesso de alguém — isso é "Atribuir perfil de acesso".'
WHERE chave = 'usuarios.gerenciar';

UPDATE public.permissoes SET
  descricao = 'Disparar a sincronização com o CVCRM e ver o histórico de execuções. Não inclui decidir quem é bloqueado — isso é "Decidir bloqueios da sincronização".'
WHERE chave = 'sincronizacao.executar';

UPDATE public.permissoes SET
  descricao = 'Abrir a tela de Aprovações e aprovar ou rejeitar qualquer simulação enviada, para quem tem esta permissão no perfil. Também pode ser concedida a uma pessoa específica na aba Usuários, sem depender do perfil dela — as duas formas valem igualmente. Inclui ver todas as simulações.'
WHERE chave = 'simulacoes.aprovar';

-- ════════════════════════════════════════════════════════════════════════
-- 2. pode_aprovar: permissão do perfil OU interruptor da pessoa
-- ════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.pode_aprovar(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_permission(_user_id, 'simulacoes.aprovar')
      OR COALESCE((SELECT p.is_aprovador FROM public.profiles p WHERE p.user_id = _user_id), FALSE);
$$;

COMMENT ON FUNCTION public.pode_aprovar(UUID) IS
  'Substitui has_permission(_, ''simulacoes.aprovar'') sozinho nas policies e no '
  'trigger de simulações: aprovar vale tanto pelo perfil quanto pelo interruptor '
  'por pessoa em profiles.is_aprovador.';

DROP POLICY IF EXISTS "simulacoes_select" ON public.simulacoes;
CREATE POLICY "simulacoes_select" ON public.simulacoes
  FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.has_permission(auth.uid(), 'simulacoes.ver_todas')
    OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
    OR public.pode_aprovar(auth.uid())
    OR (
      public.has_permission(auth.uid(), 'simulacoes.ver_do_time')
      AND public.gerente_ve_simulacao(auth.uid(), user_id)
    )
  );

DROP POLICY IF EXISTS "simulacoes_update" ON public.simulacoes;
CREATE POLICY "simulacoes_update" ON public.simulacoes
  FOR UPDATE
  USING (
    auth.uid() = user_id
    OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
    OR public.pode_aprovar(auth.uid())
    OR (
      public.has_permission(auth.uid(), 'simulacoes.ver_do_time')
      AND public.gerente_ve_simulacao(auth.uid(), user_id)
    )
  );

CREATE OR REPLACE FUNCTION public.checa_transicao_status_simulacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pode_decidir boolean;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.aprovado_por IS NOT DISTINCT FROM OLD.aprovado_por
     AND NEW.motivo_rejeicao IS NOT DISTINCT FROM OLD.motivo_rejeicao THEN
    RETURN NEW;
  END IF;

  pode_decidir :=
    auth.uid() IS NULL
    OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
    OR public.pode_aprovar(auth.uid())
    OR (
      public.has_permission(auth.uid(), 'simulacoes.ver_do_time')
      AND public.gerente_ve_simulacao(auth.uid(), NEW.user_id)
    );

  IF NOT pode_decidir THEN
    IF NEW.status IN ('aprovada', 'rejeitada') THEN
      RAISE EXCEPTION 'Apenas quem tem permissão de aprovar pode aprovar ou rejeitar uma simulação.'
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

-- ════════════════════════════════════════════════════════════════════════
-- 3. Fila de bloqueio: ver é uma coisa, decidir é outra
-- ════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "bloqueios_sugeridos_sincronizacao" ON public.cvcrm_bloqueios_sugeridos;
CREATE POLICY "bloqueios_sugeridos_leitura" ON public.cvcrm_bloqueios_sugeridos
  FOR SELECT
  USING (public.has_permission(auth.uid(), 'sincronizacao.executar'));
CREATE POLICY "bloqueios_sugeridos_decidir" ON public.cvcrm_bloqueios_sugeridos
  FOR UPDATE
  USING (public.has_permission(auth.uid(), 'sincronizacao.decidir_bloqueios'))
  WITH CHECK (public.has_permission(auth.uid(), 'sincronizacao.decidir_bloqueios'));

-- ════════════════════════════════════════════════════════════════════════
-- 4. Concessões: as três permissões novas
-- ════════════════════════════════════════════════════════════════════════

-- Corretor tem permissões fixas; a trava normal (trg_impede_alterar_perfil_fixo)
-- bloquearia até esta concessão vinda do produto. Desligada só para esta
-- transação, e só nesta tabela.
ALTER TABLE public.perfil_permissoes DISABLE TRIGGER trg_impede_alterar_perfil_fixo;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'mapa.exportar_pdf' FROM public.perfis_acesso WHERE nome = 'Corretor'
ON CONFLICT DO NOTHING;

ALTER TABLE public.perfil_permissoes ENABLE TRIGGER trg_impede_alterar_perfil_fixo;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'mapa.exportar_pdf' FROM public.perfis_acesso WHERE nome = 'Gerente'
ON CONFLICT DO NOTHING;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, k.chave
FROM public.perfis_acesso p
CROSS JOIN (VALUES ('mapa.exportar_pdf'), ('usuarios.atribuir_perfil'), ('sincronizacao.decidir_bloqueios')) AS k(chave)
WHERE p.nome = 'Administrador'
ON CONFLICT DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- 5. Desfaz o perfil duplicado "Administrador e aprovador"
-- ════════════════════════════════════════════════════════════════════════
--
-- As 2 pessoas já têm profiles.is_aprovador = TRUE (conferido antes desta
-- migração — são exatamente Admin Domma e Ana Karla Regis, ninguém mais). Só
-- precisam ser movidas para "Administrador"; o interruptor por pessoa já
-- concede a aprovação, sem precisar de um perfil próprio para isso.
UPDATE public.usuario_perfil
   SET perfil_id = (SELECT id FROM public.perfis_acesso WHERE nome = 'Administrador')
 WHERE perfil_id = (SELECT id FROM public.perfis_acesso WHERE nome = 'Administrador e aprovador');

DELETE FROM public.perfis_acesso WHERE nome = 'Administrador e aprovador';

-- ════════════════════════════════════════════════════════════════════════
-- 6. Conferência: quem aprovava continua aprovando, e só esses
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  divergencias INTEGER;
  exemplo TEXT;
BEGIN
  SELECT count(*), min(a.user_id::text) INTO divergencias, exemplo
  FROM _antes_aprovar a
  WHERE a.aprova IS DISTINCT FROM public.pode_aprovar(a.user_id);

  IF divergencias > 0 THEN
    RAISE EXCEPTION 'Etapa 3 abortada: % pessoa(s) mudaram de capacidade de aprovar. Primeira: usuário %', divergencias, exemplo;
  END IF;
END $$;

COMMIT;
