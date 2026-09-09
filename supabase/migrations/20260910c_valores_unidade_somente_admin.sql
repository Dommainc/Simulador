-- Valores de unidade passam a ser exclusividade do administrador.
--
-- A policy unidade_valores_write liberava admin OU gerente, enquanto a tela só
-- oferecia a edição unitária ao admin — divergência preexistente entre a barreira
-- real e a interface, encontrada ao montar os perfis de acesso.
--
-- Ao investigar apareceu um segundo caminho que a tela SIM oferecia ao gerente: o
-- botão "Importar valores" (carga por planilha), dentro de `canManage`. Os dois
-- caminhos gravam na mesma tabela, sob a mesma policy.
--
-- Decisão: valor de unidade é do administrador, pelos dois caminhos. Isto RETIRA
-- uma capacidade ativa dos 7 gerentes — não é um no-op como as migrações
-- anteriores dos perfis.

DROP POLICY IF EXISTS "unidade_valores_write" ON public.unidade_valores;
CREATE POLICY "unidade_valores_write" ON public.unidade_valores
  FOR ALL
  USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

-- O perfil Gerente deixa de conceder a permissão correspondente. Sem isto, a
-- etapa 2 reabriria o acesso ao trocar has_role por has_permission.
DELETE FROM public.perfil_permissoes
 WHERE permissao = 'mapa.editar_valores'
   AND perfil_id = (SELECT id FROM public.perfis_acesso WHERE nome = 'Gerente');

-- empreendimentos_mapa continua com gerente: registrar um empreendimento no
-- espelho local não é editar valor, e a sincronização horária já faz isso
-- sozinha desde 20260909. Fora do escopo desta decisão.
