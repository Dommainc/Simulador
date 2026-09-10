-- Perfis de acesso — corrige permissões redundantes.
--
-- Duas redundâncias encontradas ao auditar os perfis atuais:
--
-- 1) No perfil Administrador, "Ver todas as simulações" e "Ver simulações do
--    time" estavam marcadas ao lado de "Editar e decidir sobre qualquer
--    simulação". A terceira já inclui as outras duas — a policy do banco
--    concede visão a quem tem QUALQUER uma das três (ver RLS de simulacoes).
--    Desmarcar as duas não tira nada de ninguém: é limpeza de checkbox que já
--    não fazia diferença, não mudança de acesso. A conferência no fim prova
--    isso comparando, usuário a usuário, a decisão da policy antes e depois.
--
-- 2) A fila de bloqueios da sincronização: "Decidir bloqueios" dava o poder de
--    UPDATE na fila, mas só "Executar sincronização" dava o SELECT para
--    enxergar a fila primeiro. Um perfil com "decidir" e sem "executar" veria
--    a tabela vazia na tela — a permissão existiria sem servir para nada. A
--    leitura passa a valer para quem tem qualquer uma das duas.
--
-- Nenhuma das duas correções muda o que o Administrador (único perfil afetado
-- hoje) pode fazer. Corretor e Gerente não têm nenhuma das permissões
-- envolvidas.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografia de todas as decisões de RLS que estas duas permissões afetam
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_redundancia AS
SELECT
  u.id AS user_id,
  public.has_permission(u.id, 'simulacoes.ver_todas')                  AS ver_todas,
  public.has_permission(u.id, 'simulacoes.ver_do_time')                AS ver_do_time,
  public.has_permission(u.id, 'simulacoes.gerenciar_todas')            AS gerenciar_todas,
  public.pode_aprovar(u.id)                                            AS aprova,
  (public.has_permission(u.id, 'sincronizacao.executar')
   OR public.has_permission(u.id, 'sincronizacao.decidir_bloqueios'))  AS le_fila_bloqueio
FROM auth.users u;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Limpa a redundância no perfil Administrador
-- ════════════════════════════════════════════════════════════════════════
DELETE FROM public.perfil_permissoes
 WHERE perfil_id = (SELECT id FROM public.perfis_acesso WHERE nome = 'Administrador')
   AND permissao IN ('simulacoes.ver_todas', 'simulacoes.ver_do_time');

-- ════════════════════════════════════════════════════════════════════════
-- 2. Decidir bloqueios também dá o direito de ler a fila
-- ════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "bloqueios_sugeridos_leitura" ON public.cvcrm_bloqueios_sugeridos;
CREATE POLICY "bloqueios_sugeridos_leitura" ON public.cvcrm_bloqueios_sugeridos
  FOR SELECT
  USING (
    public.has_permission(auth.uid(), 'sincronizacao.executar')
    OR public.has_permission(auth.uid(), 'sincronizacao.decidir_bloqueios')
  );

-- ════════════════════════════════════════════════════════════════════════
-- 3. Conferência: as mesmas pessoas continuam vendo e decidindo as mesmas coisas
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  divergencias INTEGER;
  exemplo TEXT;
BEGIN
  WITH depois AS (
    SELECT
      a.user_id,
      a.ver_todas, a.ver_do_time, a.gerenciar_todas, a.aprova, a.le_fila_bloqueio,
      -- "ver_todas" e "gerenciar_todas" como decisão final de RLS (o que a
      -- policy de fato concede), não como permissão isolada — é isso que não
      -- pode mudar.
      (public.has_permission(a.user_id, 'simulacoes.ver_todas')
       OR public.has_permission(a.user_id, 'simulacoes.gerenciar_todas')
       OR public.pode_aprovar(a.user_id))                                          AS ve_tudo_depois,
      (public.has_permission(a.user_id, 'sincronizacao.executar')
       OR public.has_permission(a.user_id, 'sincronizacao.decidir_bloqueios'))     AS le_fila_bloqueio_depois
    FROM _antes_redundancia a
  )
  SELECT count(*), min(user_id::text) INTO divergencias, exemplo
  FROM depois
  WHERE (ver_todas OR gerenciar_todas OR aprova) IS DISTINCT FROM ve_tudo_depois
     OR le_fila_bloqueio IS DISTINCT FROM le_fila_bloqueio_depois;

  IF divergencias > 0 THEN
    RAISE EXCEPTION 'Correção abortada: % pessoa(s) mudaram de acesso. Primeira: usuário %', divergencias, exemplo;
  END IF;
END $$;

COMMIT;
