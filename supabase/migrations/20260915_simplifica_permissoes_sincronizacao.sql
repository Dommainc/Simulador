-- Desfaz a fragmentação de sincronizacao.executar em três permissões
-- separadas (executar / decidir_bloqueios / vincular_gerentes).
--
-- Na prática, isso deixou a aba Sincronização quase toda somente-leitura para
-- qualquer conta que não fosse uma das 5 do perfil Administrador — as únicas
-- que, por acaso, tinham as três ao mesmo tempo. Ninguém teve as permissões
-- compostas de propósito; era só quem sempre teve tudo. O resultado prático
-- foi uma tela sem nenhum botão visível, sem nenhum aviso do motivo, para
-- qualquer outro perfil — confuso, e sem ganho real de segurança, já que as
-- decisões desta tela (bloquear um corretor, vincular um gerente) já exigem
-- login válido e continuam registradas (decidido_por).
--
-- Volta a ser uma permissão só: quem executa a sincronização também decide
-- sobre o que ela encontra.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografia de quem decide/vincula hoje, para conferir depois que
--    ninguém perdeu o que já tinha.
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_simplificacao AS
SELECT
  u.id AS user_id,
  public.has_permission(u.id, 'sincronizacao.executar')            AS tinha_executar,
  public.has_permission(u.id, 'sincronizacao.decidir_bloqueios')    AS tinha_decidir,
  public.has_permission(u.id, 'sincronizacao.vincular_gerentes')    AS tinha_vincular
FROM auth.users u;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Policies: decidir bloqueios volta a valer para quem executa
-- ════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "bloqueios_sugeridos_decidir" ON public.cvcrm_bloqueios_sugeridos;
CREATE POLICY "bloqueios_sugeridos_decidir" ON public.cvcrm_bloqueios_sugeridos
  FOR UPDATE
  USING (public.has_permission(auth.uid(), 'sincronizacao.executar'))
  WITH CHECK (public.has_permission(auth.uid(), 'sincronizacao.executar'));

DROP POLICY IF EXISTS "bloqueios_sugeridos_leitura" ON public.cvcrm_bloqueios_sugeridos;
CREATE POLICY "bloqueios_sugeridos_leitura" ON public.cvcrm_bloqueios_sugeridos
  FOR SELECT
  USING (public.has_permission(auth.uid(), 'sincronizacao.executar'));

-- ════════════════════════════════════════════════════════════════════════
-- 2. Remove as duas permissões do catálogo
-- ════════════════════════════════════════════════════════════════════════
DELETE FROM public.perfil_permissoes
 WHERE permissao IN ('sincronizacao.decidir_bloqueios', 'sincronizacao.vincular_gerentes');

DELETE FROM public.permissoes
 WHERE chave IN ('sincronizacao.decidir_bloqueios', 'sincronizacao.vincular_gerentes');

-- ════════════════════════════════════════════════════════════════════════
-- 3. Conferência: ninguém que decidia bloqueios ou vinculava gerentes perde
--    a capacidade — a nova regra (só `executar`) tem que continuar
--    verdadeira para todo mundo que tinha a permissão estreita antes.
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  perdeu INTEGER;
  exemplo TEXT;
BEGIN
  SELECT count(*), min(a.user_id::text) INTO perdeu, exemplo
  FROM _antes_simplificacao a
  WHERE (a.tinha_decidir OR a.tinha_vincular)
    AND NOT public.has_permission(a.user_id, 'sincronizacao.executar');

  IF perdeu > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % pessoa(s) que decidiam bloqueios ou vinculavam gerentes ficaram sem sincronizacao.executar. Primeira: usuário %', perdeu, exemplo;
  END IF;
END $$;

COMMIT;
