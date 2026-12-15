# Atualização parcial do Simulador em produção

Base: `origin/main` (produção, commit `1d3e362`). Branch de trabalho: `release/quinta` (cópia local em `C:\Users\DanielMansur\release-quinta`).
Nada foi commitado, publicado nem enviado ao Supabase por esta cópia.

## O que sobe
Home nova, Simulação Rápida, Aprovações (com tipo de venda), Tipos de Venda (Financiada, Futura, Direta), visualizar PDF sem baixar, mensagens de erro claras ao enviar para aprovação, Mapa de disponibilidade com fotos, e o termo de ciência da Venda Futura (texto validado pela advogada).
DocuSign: **ainda não** (ver "Pendências").

## O que fica de fora (escondido no build de produção)
Comissões, Gestão de Comissões, alçadas, PRC→NF, Reserva no CV e Conferência de documentos.
Chaves em `src/lib/recursos.ts`, `src/lib/comissoes/banco.ts` e `src/lib/reservaCvConfig.ts`; teste em `src/test/recursosDeFora.test.ts`.
O build de produção foi conferido: não há "Conferir documentos", "Enviar reserva CV", "Minhas comissões", "Gestão de comissões" nem `api/docusign` no pacote.

## Banco (Supabase simulador-pagamento, conferido em 14/12/2026)
Já aplicado: conferência, trava de pré-cadastro, trava da Venda Futura (20261211), gerente do corretor, permissões de reserva, tabelas de comissões, função `comissoes`, `notificar-decisao`.
Falta aplicar para o que sobe:
1. `20261130_listar_gerentes.sql` (campo Gerente em Intermediadores). Aditiva, sem alterar tabela nem política.
2. Tabelas do DocuSign (a criar, junto com a função): hoje não existe nenhuma.

Atenção: `notificacoes_config.decisao_modo` está em `teste` (e-mail de aprovação/reprovação só vai para o endereço de teste). Decidir se muda para `ligado` na quarta (16/12).

## Ordem de quarta (16/12)
1. Conferir na Vercel o commit no ar (hoje `1d3e362`).
2. Backup do banco; aplicar `20261130` (com OK).
3. Commit e push de `release/quinta` na `main` (com OK). `autoAssignCustomDomains` está `true`: o push entra no ar direto.
4. Conferir: login, nova simulação, envio para aprovação (financiada, futura sem pré-cadastro, direta), aprovação, PDF (prévia e oficial), termo da Venda Futura, mapa.

## DocuSign em produção (pronto, desligado)
Go-Live aprovado (app "Simulador Domma", Production). Escrito na release, nada publicado:
- `supabase/migrations/20261214_assinaturas_docusign.sql`: tabela `assinaturas_simulacao` (só leitura para quem vê a simulação; só a função grava) e `pode_gerir_simulacao` (mesma regra de editar a simulação; só `service_role` executa).
- `supabase/functions/docusign/index.ts`: enviar, atualizar, anular e baixar. Exige login, simulação aprovada e poder editá-la. Quem assina, e-mail, assunto e texto saem do banco, nunca da requisição. Só roda com `ASSINATURA_LIGADA=true`.
- Tela: `src/lib/assinaturaApi.ts` usa a função em produção; só aparece com `VITE_ASSINATURA=ligada` no build (Vercel). Acompanhamento automático a cada 5 min; a função não consulta o DocuSign de novo em menos de 1 min.
Para ligar (cada passo com OK):
1. Backup; aplicar `20261214_assinaturas_docusign.sql`.
2. Segredos da função (cadastrados pelo Daniel no Supabase): `DOCUSIGN_AUTH_SERVER=account.docusign.com`, `DOCUSIGN_BASE_URI` (da conta de produção), `DOCUSIGN_ACCOUNT_ID`, `DOCUSIGN_USER_ID`, `DOCUSIGN_INTEGRATION_KEY`, `DOCUSIGN_PRIVATE_KEY` (par novo, não o do sandbox), opcional `DOCUSIGN_BRAND_ID`, e por último `ASSINATURA_LIGADA=true`.
3. Consentimento da integração (JWT) no usuário de produção, uma vez.
4. Publicar a função `docusign`.
5. Teste real: simulação aprovada de teste com e-mails do Daniel, assinar como titular e associado, baixar o PDF assinado, anular.
6. Só então `VITE_ASSINATURA=ligada` na Vercel e novo deploy.
Sem webhook (Connect) por ora: o status vem do botão "Atualizar status" e da consulta a cada 5 min.

## Voltar atrás
Vercel: rollback para o deployment `dpl_9cFPFJZQaZtFciAJWLAuG3LT9arv` (commit `1d3e362`). A migração 20261130 só cria uma função e pode ficar.

## Pendências
- DocuSign em produção: código pronto e desligado (seção acima). Falta o Daniel cadastrar as credenciais de produção e os OKs de banco, função e teste real.
- Termo: "Providência necessária", "Prazo-limite" e a data ficam em branco, como no documento validado.
- Reserva Equitativa: foto de baixa resolução.
