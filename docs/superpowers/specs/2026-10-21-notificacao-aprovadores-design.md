# Aviso por e-mail aos aprovadores

Data: 2026-10-21 — desenho aprovado em conversa; implantado.

## Objetivo
Quando uma simulação é enviada para aprovação, os aprovadores recebem um e-mail com o resumo e um botão para abrir a tela de Aprovações.

## Decisões
- **Destinatários:** todos os que podem aprovar, como a tela de Aprovações decide — perfil com `simulacoes.aprovar` ou marcação individual `is_aprovador`. Ficam de fora contas bloqueadas, sem e-mail e o autor da simulação. `simulacoes.gerenciar_todas` sozinho não aprova na tela, então não entra.
- **Disparo:** gatilho no banco (`trg_notifica_aprovadores`), não no navegador — cobre as três telas que enviam (Resumo do wizard, Meus Registros e painel Administrativo).
- **Conteúdo:** corretor, cliente, empreendimento, unidade, valor de venda, renda familiar e data do envio, com o botão "Analisar" para `/dashboard/aprovacoes`. Sem o fluxo de pagamento.
- **Reenvio:** cada entrada em `aguardando_aprovacao` avisa de novo; o assunto indica "Reenvio" quando a simulação vinha de `rejeitada`.

## Como funciona
1. A simulação entra em `aguardando_aprovacao` (INSERT ou UPDATE do status).
2. O gatilho grava uma linha `pendente` em `notificacoes_email` por aprovador e agenda, pelo `pg_net`, a chamada de `notificar-aprovadores`.
3. A função envia cada e-mail pelo Microsoft Graph (módulo `_shared/graph.ts`, o mesmo dos e-mails de acesso) e marca a linha `enviado` ou `falhou`.

Nada disso impede o envio da simulação: o gatilho captura qualquer erro e o transforma em aviso no log do banco; linhas que não saíram ficam `pendente` ou `falhou` para conferência.

## Segurança
- `notificar-aprovadores` só aceita o cabeçalho `x-notificacao-secret` igual a `NOTIFICACAO_SECRET`; **sem segredo configurado, recusa tudo** (não há modo aberto). O gateway fica com `verify_jwt = false` (o `pg_net` não manda JWT); a proteção é o segredo.
- O segredo mora no Vault (`notificacao_aprovadores_secret`) e em `NOTIFICACAO_SECRET` do Supabase; nunca no repositório.
- `notificacoes_email` tem RLS: leitura só para quem tem `simulacoes.gerenciar_todas`; nenhuma escrita por usuário.
- `aprovadores_da_simulacao()` lista e-mails e tem `EXECUTE` revogado de `PUBLIC`, `anon` e `authenticated`.
- O texto do e-mail escapa HTML (nome do cliente não injeta marcação).

## Quem recebe: opção no cadastro do usuário
Cada usuário tem `profiles.recebe_aviso_aprovacao` (padrão ligado), editável no **Painel → Usuários**, coluna **Aviso por e-mail**. A opção aparece só para quem pode aprovar (perfil com "Aprovar e rejeitar" ou marcado como Aprovador); para os demais mostra um traço.

- A opção **só restringe**: quem não pode aprovar não recebe mesmo com ela ligada.
- Só quem gerencia usuários altera a coluna (ela entra na guarda `protege_colunas_de_acesso`); um usuário comum não liga nem desliga o aviso pela API.
- O autor da simulação nunca recebe o próprio aviso: para testar, envie a simulação de uma conta diferente da que recebe.

## Operação (interruptores de emergência)
Ficam na tabela `notificacoes_config` (valem na hora; `ALTER DATABASE` só valeria para conexões novas, por isso não é usado).

- **Pausar tudo:** `INSERT INTO notificacoes_config (chave, valor) VALUES ('pausado', 'on');` — os avisos continuam sendo gravados como `pendente`, mas nenhum e-mail sai. Voltar: `DELETE FROM notificacoes_config WHERE chave = 'pausado';`
- **Modo de teste (só alguns e-mails):** `INSERT INTO notificacoes_config (chave, valor) VALUES ('somente_email', 'fulano@x.com');` — aceita vários separados por vírgula. Desligar: `DELETE FROM notificacoes_config WHERE chave = 'somente_email';`
- **Conferir envios:** `SELECT * FROM notificacoes_email ORDER BY criado_em DESC;` (como Administrador).
- **Reprocessar pendentes:** chamar a função de novo para a simulação (envia só as `pendente`).

## Verificação feita
- Ensaio da migração com ROLLBACK, sem resíduo; depois aplicada.
- Teste de comportamento no banco, desfeito ao final: 5 aprovadores, autor fora da lista, rascunho não avisa, envio gera 5 avisos, mesmo status não duplica, reenvio gera mais 5, corretor não lê o registro, administrador lê, RPC da lista não exposta.
- Função: 401 sem segredo e com segredo errado; 200 com o segredo do Vault (simulação inexistente → 0 envios).
- Suíte: 216 testes passando; `tsc` sem erros.
- **Não feito:** envio real de ponta a ponta (avisaria os aprovadores de verdade).

## Pendência relacionada
`cv-crm-sync` aceita chamadas sem verificação quando `CRON_SECRET` não está configurado; não foi alterada aqui.
