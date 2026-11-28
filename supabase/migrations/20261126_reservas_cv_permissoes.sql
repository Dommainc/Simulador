-- ESCRITA, MAS NÃO APLICADA. Só entra no banco com autorização explícita.
-- Permissões da integração de reserva no CV CRM (ver
-- docs/superpowers/specs/2026-11-26-assinatura-completa-reserva-cv-design.md).
BEGIN;

INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('reservas_cv.configurar', 'Cadastros', 'Configurar a reserva no CV',
   'Definir, por empreendimento, a tabela de preço e o tipo de venda do CV e ligar ou desligar a criação automática da reserva.', 61),
  ('reservas_cv.criar', 'Simulações', 'Criar reserva no CV',
   'Disparar a criação da reserva no CV a partir de uma simulação aprovada e assinada por todos.', 62)
ON CONFLICT (chave) DO UPDATE SET rotulo = EXCLUDED.rotulo, descricao = EXCLUDED.descricao;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, chave FROM public.perfis_acesso
CROSS JOIN (VALUES ('reservas_cv.configurar'), ('reservas_cv.criar')) AS p(chave)
WHERE nome = 'Administrador'
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';
COMMIT;
