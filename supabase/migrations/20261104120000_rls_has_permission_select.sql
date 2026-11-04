-- Migration: has_permission em (select ...) nas políticas RLS
-- Motivo: has_permission(auth.uid(), ...) era reavaliada para cada linha lida,
-- relendo perfil_permissoes a cada vez (705 mil seq scans em 7 dias).
-- Envolvida em (select ...), o Postgres calcula uma vez por consulta.
-- Não muda quem vê ou altera o quê: só a forma de calcular a mesma regra.
-- Escopo: somente as políticas que chamam has_permission. pode_aprovar e
-- gerente_ve_simulacao ficam de fora (outra função, outra análise).

BEGIN;
ALTER POLICY cca_gerenciar ON public.cca_companies USING ((select has_permission(auth.uid(), 'cca.gerenciar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'cca.gerenciar'::text)));
ALTER POLICY bloqueios_sugeridos_decidir ON public.cvcrm_bloqueios_sugeridos USING ((select has_permission(auth.uid(), 'sincronizacao.executar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'sincronizacao.executar'::text)));
ALTER POLICY bloqueios_sugeridos_leitura ON public.cvcrm_bloqueios_sugeridos USING ((select has_permission(auth.uid(), 'sincronizacao.executar'::text)));
ALTER POLICY gerentes_detectados_sincronizacao ON public.cvcrm_gerentes_detectados USING ((select has_permission(auth.uid(), 'sincronizacao.executar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'sincronizacao.executar'::text)));
ALTER POLICY sync_execucoes_leitura ON public.cvcrm_sync_execucoes USING ((select has_permission(auth.uid(), 'sincronizacao.executar'::text)));
ALTER POLICY empreendimentos_gerenciar ON public.empreendimentos USING ((select has_permission(auth.uid(), 'empreendimentos.gerenciar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'empreendimentos.gerenciar'::text)));
ALTER POLICY emp_mapa_gerenciar ON public.empreendimentos_mapa USING ((select has_permission(auth.uid(), 'mapa.gerenciar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'mapa.gerenciar'::text)));
ALTER POLICY evolucao_obra_gerenciar ON public.evolucao_obra USING ((select has_permission(auth.uid(), 'empreendimentos.gerenciar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'empreendimentos.gerenciar'::text)));
ALTER POLICY notificacoes_config_leitura ON public.notificacoes_config USING ((select has_permission(auth.uid(), 'simulacoes.gerenciar_todas'::text)));
ALTER POLICY notificacoes_email_leitura ON public.notificacoes_email USING ((select has_permission(auth.uid(), 'simulacoes.gerenciar_todas'::text)));
ALTER POLICY perfil_permissoes_gerenciar ON public.perfil_permissoes USING ((select has_permission(auth.uid(), 'perfis.gerenciar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'perfis.gerenciar'::text)));
ALTER POLICY perfis_acesso_gerenciar ON public.perfis_acesso USING ((select has_permission(auth.uid(), 'perfis.gerenciar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'perfis.gerenciar'::text)));
ALTER POLICY profiles_atualizar_por_gestor ON public.profiles USING ((select has_permission(auth.uid(), 'usuarios.gerenciar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'usuarios.gerenciar'::text)));
ALTER POLICY profiles_leitura ON public.profiles USING (((auth.uid() = user_id) OR (select has_permission(auth.uid(), 'usuarios.gerenciar'::text)) OR (select has_permission(auth.uid(), 'simulacoes.ver_do_time'::text)) OR (select has_permission(auth.uid(), 'simulacoes.ver_todas'::text)) OR (select has_permission(auth.uid(), 'simulacoes.gerenciar_todas'::text))));
ALTER POLICY simulacao_alteracoes_leitura ON public.simulacao_alteracoes USING (((select has_permission(auth.uid(), 'simulacoes.ver_alteracoes'::text)) AND (select has_permission(auth.uid(), 'simulacoes.ver_historico'::text)) AND ((EXISTS ( SELECT 1
   FROM simulacoes s
  WHERE (s.id = simulacao_alteracoes.simulacao_id))) OR (select has_permission(auth.uid(), 'simulacoes.ver_todas'::text)) OR (select has_permission(auth.uid(), 'simulacoes.gerenciar_todas'::text)))));
ALTER POLICY simulacao_historico_leitura ON public.simulacao_historico USING (((select has_permission(auth.uid(), 'simulacoes.ver_historico'::text)) AND ((EXISTS ( SELECT 1
   FROM simulacoes s
  WHERE (s.id = simulacao_historico.simulacao_id))) OR (select has_permission(auth.uid(), 'simulacoes.ver_todas'::text)) OR (select has_permission(auth.uid(), 'simulacoes.gerenciar_todas'::text)))));
ALTER POLICY simulacoes_delete ON public.simulacoes USING ((((auth.uid() = user_id) AND (status = 'rascunho'::text)) OR (select has_permission(auth.uid(), 'simulacoes.excluir_de_terceiros'::text))));
ALTER POLICY simulacoes_select ON public.simulacoes USING (((auth.uid() = user_id) OR (select has_permission(auth.uid(), 'simulacoes.ver_todas'::text)) OR (select has_permission(auth.uid(), 'simulacoes.gerenciar_todas'::text)) OR pode_aprovar(auth.uid()) OR ((select has_permission(auth.uid(), 'simulacoes.ver_do_time'::text)) AND gerente_ve_simulacao(auth.uid(), user_id))));
ALTER POLICY simulacoes_update ON public.simulacoes USING (((auth.uid() = user_id) OR (select has_permission(auth.uid(), 'simulacoes.gerenciar_todas'::text)) OR pode_aprovar(auth.uid()) OR ((select has_permission(auth.uid(), 'simulacoes.ver_do_time'::text)) AND gerente_ve_simulacao(auth.uid(), user_id))));
ALTER POLICY unidade_valores_write ON public.unidade_valores USING ((select has_permission(auth.uid(), 'mapa.editar_valores'::text))) WITH CHECK ((select has_permission(auth.uid(), 'mapa.editar_valores'::text)));
ALTER POLICY user_roles_gerenciar ON public.user_roles USING ((select has_permission(auth.uid(), 'usuarios.gerenciar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'usuarios.gerenciar'::text)));
ALTER POLICY usuario_perfil_gerenciar ON public.usuario_perfil USING ((select has_permission(auth.uid(), 'usuarios.gerenciar'::text))) WITH CHECK ((select has_permission(auth.uid(), 'usuarios.gerenciar'::text)));
ALTER POLICY usuario_perfil_leitura ON public.usuario_perfil USING (((auth.uid() = user_id) OR (select has_permission(auth.uid(), 'usuarios.gerenciar'::text)) OR (select has_permission(auth.uid(), 'perfis.gerenciar'::text)) OR (select has_permission(auth.uid(), 'simulacoes.ver_do_time'::text))));

COMMIT;
