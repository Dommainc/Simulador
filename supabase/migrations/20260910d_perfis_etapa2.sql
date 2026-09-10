-- Perfis de acesso — ETAPA 2: o banco passa a decidir por permissão.
--
-- As policies das tabelas em uso deixam de perguntar has_role() e passam a
-- perguntar has_permission(). É isto que faz um perfil montado pelo
-- administrador valer de verdade.
--
-- Roda inteira numa transação e termina conferindo, usuário a usuário, que cada
-- regra nova dá o mesmo resultado que a antiga. Se uma única divergir, a
-- migração inteira é desfeita. A atomicidade foi testada no Management API em
-- 10/09/2026 antes deste arquivo: uma tabela criada antes de um RAISE não
-- sobreviveu.
--
-- Fora daqui, de propósito: as 20 policies de tabelas que o aplicativo não usa
-- mais (proposals, proposal_clients, proposal_history, campaigns, clients,
-- corretores, imobiliarias, system_settings, teams, team_members). Convertê-las
-- seria só risco, sem efeito. Por causa delas, has_role() e user_roles continuam
-- existindo como legado.
--
-- Desenho em docs/superpowers/specs/2026-09-09-perfis-de-acesso-design.md

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Catálogo: duas permissões que faltavam
-- ════════════════════════════════════════════════════════════════════════
--
-- Hoje os 5 admins aprovam e editam qualquer simulação pela aba Simulações, mas
-- só os 2 com is_aprovador abrem a tela Aprovações. São capacidades diferentes.
-- Sem "gerenciar_todas", a policy de UPDATE teria de pendurar a edição em
-- "ver_todas" — e um perfil futuro só de leitura ganharia poder de alterar.
--
-- "mapa.gerenciar" é o que o gerente já faz no mapa (ver unidade bloqueada,
-- exportar, registrar empreendimento). Não é "ver", que o corretor tem, nem
-- "editar valores", que é só do administrador desde 20260910c.
INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('simulacoes.gerenciar_todas', 'Simulações', 'Editar e decidir sobre qualquer simulação',
   'Alterar, aprovar ou rejeitar simulações de qualquer pessoa pela aba Simulações do painel. Inclui ver todas as simulações.', 35),
  ('mapa.gerenciar', 'Mapa', 'Gerenciar o mapa',
   'Ver o status real das unidades (inclusive bloqueadas), exportar o mapa em PDF e registrar empreendimentos no espelho local.', 65)
ON CONFLICT (chave) DO UPDATE
  SET grupo = EXCLUDED.grupo,
      rotulo = EXCLUDED.rotulo,
      descricao = EXCLUDED.descricao,
      ordem = EXCLUDED.ordem;

-- Descrições revistas para dizer tudo o que a permissão libera. O administrador
-- vai montar perfis lendo isto; descrição que esconde capacidade é falha de
-- segurança, não de texto.
UPDATE public.permissoes SET
  rotulo = 'Ver e editar simulações do time',
  descricao = 'Ver, editar, aprovar e rejeitar as simulações dos corretores do mesmo time no CVCRM, e consultar os pré-cadastros deles.'
WHERE chave = 'simulacoes.ver_do_time';

UPDATE public.permissoes SET
  descricao = 'Ver as simulações de qualquer pessoa, incluindo os dados pessoais dos clientes, e consultar qualquer pré-cadastro. Não inclui editar.'
WHERE chave = 'simulacoes.ver_todas';

UPDATE public.permissoes SET
  descricao = 'Abrir a tela de Aprovações e aprovar ou rejeitar qualquer simulação enviada. Inclui ver todas as simulações.'
WHERE chave = 'simulacoes.aprovar';

UPDATE public.permissoes SET
  descricao = 'Acompanhar o próprio time na tela Meu Time. No painel, a aba Times exige também Executar sincronização, porque lista o cadastro de corretores do CVCRM.'
WHERE chave = 'times.ver';

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'mapa.gerenciar'
FROM public.perfis_acesso
WHERE nome IN ('Gerente', 'Administrador', 'Administrador e aprovador')
ON CONFLICT DO NOTHING;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'simulacoes.gerenciar_todas'
FROM public.perfis_acesso
WHERE nome IN ('Administrador', 'Administrador e aprovador')
ON CONFLICT DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- 2. Toda conta nasce com perfil
-- ════════════════════════════════════════════════════════════════════════
--
-- O trigger só criava a linha em user_roles. Na etapa 1 todo mundo foi migrado,
-- mas as contas criadas depois — a sincronização horária cria corretores a toda
-- hora — nasceriam sem perfil e, com o banco decidindo por permissão, sem acesso.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, full_name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email), NEW.email);

  -- Legado: só as policies de tabelas fora de uso ainda leem user_roles.
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'corretor');

  INSERT INTO public.usuario_perfil (user_id, perfil_id)
  SELECT NEW.id, pa.id
  FROM public.perfis_acesso pa
  WHERE pa.nome = 'Corretor' AND pa.permissoes_fixas = TRUE
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Rede de segurança para qualquer conta criada entre a etapa 1 e agora. Hoje
-- são zero (conferido), mas a migração não deve depender disso.
INSERT INTO public.usuario_perfil (user_id, perfil_id)
SELECT
  u.id,
  (SELECT id FROM public.perfis_acesso WHERE nome = CASE
     WHEN r.role = 'admin' AND COALESCE(pr.is_aprovador, FALSE) THEN 'Administrador e aprovador'
     WHEN r.role = 'admin'                                     THEN 'Administrador'
     WHEN r.role = 'gerente'                                   THEN 'Gerente'
     ELSE 'Corretor'
   END)
FROM auth.users u
LEFT JOIN public.user_roles r ON r.user_id = u.id
LEFT JOIN public.profiles pr ON pr.user_id = u.id
WHERE NOT EXISTS (SELECT 1 FROM public.usuario_perfil up WHERE up.user_id = u.id)
ON CONFLICT (user_id) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- 3. Policies: de papel para permissão
-- ════════════════════════════════════════════════════════════════════════

-- CCA
DROP POLICY IF EXISTS "Admins can manage cca_companies" ON public.cca_companies;
DROP POLICY IF EXISTS "cca_gerenciar" ON public.cca_companies;
CREATE POLICY "cca_gerenciar" ON public.cca_companies
  FOR ALL
  USING (public.has_permission(auth.uid(), 'cca.gerenciar'))
  WITH CHECK (public.has_permission(auth.uid(), 'cca.gerenciar'));

-- Sincronização com o CVCRM
DROP POLICY IF EXISTS "Admins gerenciam bloqueios sugeridos" ON public.cvcrm_bloqueios_sugeridos;
DROP POLICY IF EXISTS "bloqueios_sugeridos_sincronizacao" ON public.cvcrm_bloqueios_sugeridos;
CREATE POLICY "bloqueios_sugeridos_sincronizacao" ON public.cvcrm_bloqueios_sugeridos
  FOR ALL
  USING (public.has_permission(auth.uid(), 'sincronizacao.executar'))
  WITH CHECK (public.has_permission(auth.uid(), 'sincronizacao.executar'));

DROP POLICY IF EXISTS "Admins gerenciam gerentes detectados" ON public.cvcrm_gerentes_detectados;
DROP POLICY IF EXISTS "gerentes_detectados_sincronizacao" ON public.cvcrm_gerentes_detectados;
CREATE POLICY "gerentes_detectados_sincronizacao" ON public.cvcrm_gerentes_detectados
  FOR ALL
  USING (public.has_permission(auth.uid(), 'sincronizacao.executar'))
  WITH CHECK (public.has_permission(auth.uid(), 'sincronizacao.executar'));

DROP POLICY IF EXISTS "Admins leem execucoes de sync" ON public.cvcrm_sync_execucoes;
DROP POLICY IF EXISTS "sync_execucoes_leitura" ON public.cvcrm_sync_execucoes;
CREATE POLICY "sync_execucoes_leitura" ON public.cvcrm_sync_execucoes
  FOR SELECT
  USING (public.has_permission(auth.uid(), 'sincronizacao.executar'));

-- Empreendimentos e curva de obra
DROP POLICY IF EXISTS "Admins can manage empreendimentos" ON public.empreendimentos;
DROP POLICY IF EXISTS "empreendimentos_gerenciar" ON public.empreendimentos;
CREATE POLICY "empreendimentos_gerenciar" ON public.empreendimentos
  FOR ALL
  USING (public.has_permission(auth.uid(), 'empreendimentos.gerenciar'))
  WITH CHECK (public.has_permission(auth.uid(), 'empreendimentos.gerenciar'));

DROP POLICY IF EXISTS "Admins can manage evolucao_obra" ON public.evolucao_obra;
DROP POLICY IF EXISTS "evolucao_obra_gerenciar" ON public.evolucao_obra;
CREATE POLICY "evolucao_obra_gerenciar" ON public.evolucao_obra
  FOR ALL
  USING (public.has_permission(auth.uid(), 'empreendimentos.gerenciar'))
  WITH CHECK (public.has_permission(auth.uid(), 'empreendimentos.gerenciar'));

-- Espelho de empreendimentos do mapa. Havia duas policies idênticas em efeito
-- (uma via has_role, outra lendo user_roles direto); viram uma.
DROP POLICY IF EXISTS "Admin can manage empreendimentos_mapa" ON public.empreendimentos_mapa;
DROP POLICY IF EXISTS "emp_mapa_write" ON public.empreendimentos_mapa;
DROP POLICY IF EXISTS "emp_mapa_gerenciar" ON public.empreendimentos_mapa;
CREATE POLICY "emp_mapa_gerenciar" ON public.empreendimentos_mapa
  FOR ALL
  USING (public.has_permission(auth.uid(), 'mapa.gerenciar'))
  WITH CHECK (public.has_permission(auth.uid(), 'mapa.gerenciar'));

-- Valores de unidade
DROP POLICY IF EXISTS "unidade_valores_write" ON public.unidade_valores;
CREATE POLICY "unidade_valores_write" ON public.unidade_valores
  FOR ALL
  USING (public.has_permission(auth.uid(), 'mapa.editar_valores'))
  WITH CHECK (public.has_permission(auth.uid(), 'mapa.editar_valores'));

-- Perfis de acesso
DROP POLICY IF EXISTS "Admins gerenciam permissoes do perfil" ON public.perfil_permissoes;
DROP POLICY IF EXISTS "perfil_permissoes_gerenciar" ON public.perfil_permissoes;
CREATE POLICY "perfil_permissoes_gerenciar" ON public.perfil_permissoes
  FOR ALL
  USING (public.has_permission(auth.uid(), 'perfis.gerenciar'))
  WITH CHECK (public.has_permission(auth.uid(), 'perfis.gerenciar'));

DROP POLICY IF EXISTS "Admins gerenciam perfis" ON public.perfis_acesso;
DROP POLICY IF EXISTS "perfis_acesso_gerenciar" ON public.perfis_acesso;
CREATE POLICY "perfis_acesso_gerenciar" ON public.perfis_acesso
  FOR ALL
  USING (public.has_permission(auth.uid(), 'perfis.gerenciar'))
  WITH CHECK (public.has_permission(auth.uid(), 'perfis.gerenciar'));

DROP POLICY IF EXISTS "Admins atribuem perfil" ON public.usuario_perfil;
DROP POLICY IF EXISTS "usuario_perfil_gerenciar" ON public.usuario_perfil;
CREATE POLICY "usuario_perfil_gerenciar" ON public.usuario_perfil
  FOR ALL
  USING (public.has_permission(auth.uid(), 'usuarios.gerenciar'))
  WITH CHECK (public.has_permission(auth.uid(), 'usuarios.gerenciar'));

-- Quem monta perfis precisa contar quantos usuários cada um tem; quem enxerga o
-- time precisa resolver quem é do time.
DROP POLICY IF EXISTS "Cada um le o proprio perfil" ON public.usuario_perfil;
DROP POLICY IF EXISTS "usuario_perfil_leitura" ON public.usuario_perfil;
CREATE POLICY "usuario_perfil_leitura" ON public.usuario_perfil
  FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.has_permission(auth.uid(), 'usuarios.gerenciar')
    OR public.has_permission(auth.uid(), 'perfis.gerenciar')
    OR public.has_permission(auth.uid(), 'simulacoes.ver_do_time')
  );

DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_gerenciar" ON public.user_roles;
CREATE POLICY "user_roles_gerenciar" ON public.user_roles
  FOR ALL
  USING (public.has_permission(auth.uid(), 'usuarios.gerenciar'))
  WITH CHECK (public.has_permission(auth.uid(), 'usuarios.gerenciar'));

-- Perfis de usuário. As duas policies de leitura faziam a mesma coisa para
-- admin e gerente; viram uma. Quem vê simulações de terceiros precisa ler o
-- nome de quem as criou.
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "profiles_leitura" ON public.profiles;
CREATE POLICY "profiles_leitura" ON public.profiles
  FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.has_permission(auth.uid(), 'usuarios.gerenciar')
    OR public.has_permission(auth.uid(), 'simulacoes.ver_do_time')
    OR public.has_permission(auth.uid(), 'simulacoes.ver_todas')
    OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
  );

DROP POLICY IF EXISTS "Admins podem atualizar qualquer perfil" ON public.profiles;
DROP POLICY IF EXISTS "profiles_atualizar_por_gestor" ON public.profiles;
CREATE POLICY "profiles_atualizar_por_gestor" ON public.profiles
  FOR UPDATE
  USING (public.has_permission(auth.uid(), 'usuarios.gerenciar'))
  WITH CHECK (public.has_permission(auth.uid(), 'usuarios.gerenciar'));

-- Simulações. O recorte por time (gerente_ve_simulacao) continua igual; o que
-- muda é quem pergunta.
DROP POLICY IF EXISTS "simulacoes_select" ON public.simulacoes;
CREATE POLICY "simulacoes_select" ON public.simulacoes
  FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.has_permission(auth.uid(), 'simulacoes.ver_todas')
    OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
    OR public.has_permission(auth.uid(), 'simulacoes.aprovar')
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
    OR public.has_permission(auth.uid(), 'simulacoes.aprovar')
    OR (
      public.has_permission(auth.uid(), 'simulacoes.ver_do_time')
      AND public.gerente_ve_simulacao(auth.uid(), user_id)
    )
  );

DROP POLICY IF EXISTS "simulacoes_delete" ON public.simulacoes;
CREATE POLICY "simulacoes_delete" ON public.simulacoes
  FOR DELETE
  USING (
    (auth.uid() = user_id AND status = 'rascunho')
    OR public.has_permission(auth.uid(), 'simulacoes.excluir_de_terceiros')
  );

-- ════════════════════════════════════════════════════════════════════════
-- 4. Quem decide sobre uma simulação
-- ════════════════════════════════════════════════════════════════════════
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
    -- auth.uid() nulo = chamada com chave de serviço (edge function), contexto
    -- confiável. Requisição sem sessão já teria sido barrada pelo RLS antes.
    auth.uid() IS NULL
    OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
    OR public.has_permission(auth.uid(), 'simulacoes.aprovar')
    OR (
      public.has_permission(auth.uid(), 'simulacoes.ver_do_time')
      AND public.gerente_ve_simulacao(auth.uid(), NEW.user_id)
    );

  IF NOT pode_decidir THEN
    -- O autor pode enviar para aprovação e voltar para rascunho. Não pode
    -- decidir sobre a própria simulação.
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
-- 5. Travas: nunca ficar sem quem gerencie usuários
-- ════════════════════════════════════════════════════════════════════════
--
-- Com perfis editáveis, dá para tirar "gerenciar usuários" de um perfil inteiro
-- de uma vez, não só de uma pessoa. A regra antiga de "último admin" vivia só na
-- edge function; aqui ela passa a valer para qualquer caminho, inclusive edição
-- direta pela API.
CREATE OR REPLACE FUNCTION public.garante_gestor_de_usuarios()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ativos INTEGER;
BEGIN
  SELECT count(DISTINCT up.user_id) INTO ativos
  FROM public.usuario_perfil up
  JOIN public.perfil_permissoes pp
    ON pp.perfil_id = up.perfil_id AND pp.permissao = 'usuarios.gerenciar'
  JOIN public.profiles p ON p.user_id = up.user_id
  WHERE COALESCE(p.is_blocked, FALSE) = FALSE;

  IF ativos = 0 THEN
    RAISE EXCEPTION 'Esta alteração deixaria o sistema sem nenhum usuário ativo capaz de gerenciar usuários.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_garante_gestor_perfil_permissoes ON public.perfil_permissoes;
CREATE TRIGGER trg_garante_gestor_perfil_permissoes
  AFTER UPDATE OR DELETE ON public.perfil_permissoes
  FOR EACH STATEMENT EXECUTE FUNCTION public.garante_gestor_de_usuarios();

DROP TRIGGER IF EXISTS trg_garante_gestor_usuario_perfil ON public.usuario_perfil;
CREATE TRIGGER trg_garante_gestor_usuario_perfil
  AFTER UPDATE OR DELETE ON public.usuario_perfil
  FOR EACH STATEMENT EXECUTE FUNCTION public.garante_gestor_de_usuarios();

DROP TRIGGER IF EXISTS trg_garante_gestor_bloqueio ON public.profiles;
CREATE TRIGGER trg_garante_gestor_bloqueio
  AFTER UPDATE OF is_blocked ON public.profiles
  FOR EACH STATEMENT EXECUTE FUNCTION public.garante_gestor_de_usuarios();

-- Ninguém tira de si mesmo a capacidade de gerenciar usuários, mesmo havendo
-- outras pessoas com ela. Separado por operação porque, num DELETE, NEW é nulo.
CREATE OR REPLACE FUNCTION public.impede_perder_propria_gestao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  editor UUID := auth.uid();
  perfil_do_editor UUID;
  perde BOOLEAN := FALSE;
BEGIN
  -- Sem sessão = chave de serviço (edge function, migração). A edge function
  -- aplica a mesma regra do lado dela.
  IF editor IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_TABLE_NAME = 'perfil_permissoes' THEN
    IF OLD.permissao = 'usuarios.gerenciar' THEN
      IF TG_OP = 'DELETE' THEN
        perde := TRUE;
      ELSE
        perde := NEW.permissao IS DISTINCT FROM OLD.permissao
              OR NEW.perfil_id IS DISTINCT FROM OLD.perfil_id;
      END IF;

      IF perde THEN
        SELECT perfil_id INTO perfil_do_editor
        FROM public.usuario_perfil WHERE user_id = editor;

        IF perfil_do_editor = OLD.perfil_id THEN
          RAISE EXCEPTION 'Você não pode remover do seu próprio perfil a permissão de gerenciar usuários. Peça a outra pessoa que a tenha.'
            USING ERRCODE = 'insufficient_privilege';
        END IF;
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'usuario_perfil' THEN
    IF OLD.user_id = editor
       AND EXISTS (
         SELECT 1 FROM public.perfil_permissoes
         WHERE perfil_id = OLD.perfil_id AND permissao = 'usuarios.gerenciar'
       ) THEN
      IF TG_OP = 'DELETE' THEN
        perde := TRUE;
      ELSE
        perde := NOT EXISTS (
          SELECT 1 FROM public.perfil_permissoes
          WHERE perfil_id = NEW.perfil_id AND permissao = 'usuarios.gerenciar'
        );
      END IF;

      IF perde THEN
        RAISE EXCEPTION 'Você não pode trocar o próprio perfil por um sem a permissão de gerenciar usuários.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_impede_perder_propria_gestao ON public.perfil_permissoes;
CREATE TRIGGER trg_impede_perder_propria_gestao
  BEFORE UPDATE OR DELETE ON public.perfil_permissoes
  FOR EACH ROW EXECUTE FUNCTION public.impede_perder_propria_gestao();

DROP TRIGGER IF EXISTS trg_impede_perder_propria_gestao ON public.usuario_perfil;
CREATE TRIGGER trg_impede_perder_propria_gestao
  BEFORE UPDATE OR DELETE ON public.usuario_perfil
  FOR EACH ROW EXECUTE FUNCTION public.impede_perder_propria_gestao();

-- ════════════════════════════════════════════════════════════════════════
-- 6. Colunas de acesso em profiles só mudam por quem gerencia usuários
-- ════════════════════════════════════════════════════════════════════════
--
-- Brecha encontrada ao montar esta etapa: a policy "Users can update own
-- profile" deixa cada um alterar a PRÓPRIA linha inteira, e o papel
-- authenticated tem UPDATE em todas as colunas (conferido em
-- information_schema.column_privileges). Pela API, sem passar pela tela:
--   · quem acompanha time trocava o próprio cvcrm_idtime e passava a ver as
--     simulações — com dados pessoais de clientes — de outro time;
--   · um corretor preenchia cvcrm_corretor_id com o id de um corretor ainda não
--     vinculado e consultava os pré-cadastros dele;
--   · trocar o próprio e-mail fazia a sincronização casar a conta com o cadastro
--     de outra pessoa no CVCRM;
--   · até esta etapa, marcar is_aprovador liberava todas as simulações.
-- Nome e telefone continuam editáveis pelo próprio usuário.
CREATE OR REPLACE FUNCTION public.protege_colunas_de_acesso()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Sem sessão = chave de serviço (sincronização, edge functions).
  IF auth.uid() IS NULL OR public.has_permission(auth.uid(), 'usuarios.gerenciar') THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id                  IS DISTINCT FROM OLD.user_id
     OR NEW.email                 IS DISTINCT FROM OLD.email
     OR NEW.is_blocked            IS DISTINCT FROM OLD.is_blocked
     OR NEW.is_aprovador          IS DISTINCT FROM OLD.is_aprovador
     OR NEW.cvcrm_corretor_id     IS DISTINCT FROM OLD.cvcrm_corretor_id
     OR NEW.cvcrm_idtime          IS DISTINCT FROM OLD.cvcrm_idtime
     OR NEW.cvcrm_time_nome       IS DISTINCT FROM OLD.cvcrm_time_nome
     OR NEW.cvcrm_sincronizado_em IS DISTINCT FROM OLD.cvcrm_sincronizado_em THEN
    RAISE EXCEPTION 'E-mail, bloqueio e vínculos com o CVCRM só podem ser alterados por quem gerencia usuários.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protege_colunas_de_acesso ON public.profiles;
CREATE TRIGGER trg_protege_colunas_de_acesso
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protege_colunas_de_acesso();

-- ════════════════════════════════════════════════════════════════════════
-- 7. Conferência final: papel e permissão dão o mesmo resultado?
-- ════════════════════════════════════════════════════════════════════════
--
-- Para cada usuário, compara a condição antiga de cada policy (has_role e
-- is_aprovador) com a nova (has_permission). O recorte por time entra nos dois
-- casos possíveis: o dono da simulação é do time, ou não é.
--
-- Uma única divergência aborta a transação inteira.
DO $$
DECLARE
  divergencias INTEGER;
  exemplo TEXT;
BEGIN
  WITH base AS (
    SELECT
      u.id,
      public.has_role(u.id, 'admin')   AS a,
      public.has_role(u.id, 'gerente') AS g,
      COALESCE((SELECT p.is_aprovador FROM public.profiles p WHERE p.user_id = u.id), FALSE) AS ap,
      public.has_permission(u.id, 'cca.gerenciar')                   AS p_cca,
      public.has_permission(u.id, 'sincronizacao.executar')          AS p_sync,
      public.has_permission(u.id, 'empreendimentos.gerenciar')       AS p_emp,
      public.has_permission(u.id, 'mapa.gerenciar')                  AS p_mapa,
      public.has_permission(u.id, 'mapa.editar_valores')             AS p_valores,
      public.has_permission(u.id, 'perfis.gerenciar')                AS p_perfis,
      public.has_permission(u.id, 'usuarios.gerenciar')              AS p_usu,
      public.has_permission(u.id, 'simulacoes.ver_do_time')          AS p_vdt,
      public.has_permission(u.id, 'simulacoes.ver_todas')            AS p_vt,
      public.has_permission(u.id, 'simulacoes.gerenciar_todas')      AS p_gt,
      public.has_permission(u.id, 'simulacoes.aprovar')              AS p_apr,
      public.has_permission(u.id, 'simulacoes.excluir_de_terceiros') AS p_exc
    FROM auth.users u
  ),
  checagens AS (
              SELECT id, 'cca_companies'                    AS regra, a              AS antes, p_cca                               AS depois FROM base
    UNION ALL SELECT id, 'sincronizacao (3 tabelas)',                  a,                        p_sync                                          FROM base
    UNION ALL SELECT id, 'empreendimentos e evolucao_obra',            a,                        p_emp                                           FROM base
    UNION ALL SELECT id, 'empreendimentos_mapa',                       (a OR g),                 p_mapa                                          FROM base
    UNION ALL SELECT id, 'unidade_valores',                            a,                        p_valores                                       FROM base
    UNION ALL SELECT id, 'perfis_acesso e perfil_permissoes',          a,                        p_perfis                                        FROM base
    UNION ALL SELECT id, 'user_roles / usuario_perfil gerenciar',      a,                        p_usu                                           FROM base
    UNION ALL SELECT id, 'usuario_perfil leitura',                     (a OR g),                 (p_usu OR p_perfis OR p_vdt)                    FROM base
    UNION ALL SELECT id, 'profiles leitura',                           (a OR g),                 (p_usu OR p_vdt OR p_vt OR p_gt)                FROM base
    UNION ALL SELECT id, 'profiles atualizar',                         a,                        p_usu                                           FROM base
    UNION ALL SELECT id, 'simulacoes delete (terceiros)',              a,                        p_exc                                           FROM base
    UNION ALL SELECT id, 'simulacoes select (dono no time)',           (a OR g OR ap),           (p_vt OR p_gt OR p_apr OR p_vdt)                FROM base
    UNION ALL SELECT id, 'simulacoes select (dono fora do time)',      (a OR ap),                (p_vt OR p_gt OR p_apr)                         FROM base
    UNION ALL SELECT id, 'simulacoes update/decidir (dono no time)',   (a OR g OR ap),           (p_gt OR p_apr OR p_vdt)                        FROM base
    UNION ALL SELECT id, 'simulacoes update/decidir (fora do time)',   (a OR ap),                (p_gt OR p_apr)                                 FROM base
  )
  SELECT count(*), min(regra || ' / usuário ' || id::text)
    INTO divergencias, exemplo
  FROM checagens
  WHERE antes IS DISTINCT FROM depois;

  IF divergencias > 0 THEN
    RAISE EXCEPTION 'Etapa 2 abortada: % divergência(s) entre papel e permissão. Primeira: %', divergencias, exemplo;
  END IF;
END $$;

COMMIT;
