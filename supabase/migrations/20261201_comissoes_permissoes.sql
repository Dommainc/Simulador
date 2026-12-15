-- ESCRITA, MAS NÃO APLICADA. Só entra no banco com autorização explícita.
-- Permissões do módulo de comissões (porte do Domma Pay; ver
-- docs/superpowers/specs/2026-11-30-modulo-comissoes-design.md). As tabelas vêm em 20261201b_comissoes_modulo.sql.
BEGIN;

INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('comissoes.lancar', 'Comissões', 'Lançar vendas e gerar OS de comissão',
   'Buscar a reserva no CV, calcular as comissões pelas regras, gerar a OS em PDF e consultar o histórico.', 70),
  ('comissoes.enviar', 'Comissões', 'Registrar comissão no CV e enviar ao Sienge',
   'Criar as comissões na reserva do CV e o título de pagamento no Sienge (nunca reenvia um título) e consultar o pagamento.', 71),
  ('comissoes.configurar', 'Comissões', 'Configurar o módulo de comissões',
   'Editar regras de cálculo, parâmetros, cadastros do Sienge e beneficiários, inclusive dados bancários e Pix.', 72),
  ('comissoes.ver_proprias', 'Comissões', 'Ver as próprias comissões',
   'Portal do corretor: comissões previstas, liberadas e pagas do corretor vinculado ao próprio login (só leitura).', 73)
ON CONFLICT (chave) DO UPDATE SET grupo = EXCLUDED.grupo, rotulo = EXCLUDED.rotulo, descricao = EXCLUDED.descricao;

-- Administrador: tudo da gestão.
INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, chave FROM public.perfis_acesso
CROSS JOIN (VALUES ('comissoes.lancar'), ('comissoes.enviar'), ('comissoes.configurar')) AS p(chave)
WHERE nome = 'Administrador'
ON CONFLICT DO NOTHING;

-- Backoffice: lança, gera a OS e envia ao CV e ao Sienge; não mexe em regras nem em dados bancários.
INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, chave FROM public.perfis_acesso
CROSS JOIN (VALUES ('comissoes.lancar'), ('comissoes.enviar')) AS p(chave)
WHERE nome = 'Backoffice'
ON CONFLICT DO NOTHING;

-- Corretor tem permissões fixas; a trava normal (trg_impede_alterar_perfil_fixo) bloquearia esta concessão vinda do
-- produto. Desligada só nesta transação e só nesta tabela.
ALTER TABLE public.perfil_permissoes DISABLE TRIGGER trg_impede_alterar_perfil_fixo;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'comissoes.ver_proprias' FROM public.perfis_acesso WHERE nome = 'Corretor'
ON CONFLICT DO NOTHING;

ALTER TABLE public.perfil_permissoes ENABLE TRIGGER trg_impede_alterar_perfil_fixo;

NOTIFY pgrst, 'reload schema';
COMMIT;
