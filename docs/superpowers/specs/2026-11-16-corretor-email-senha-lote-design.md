# Corretor vinculado, e-mail de decisão, troca de senha, colunas e ações em lote

Data: 16/11/2026 · Branch: `design-novo-layout` · Status: aprovado pelo usuário, aguardando revisão do spec

## Contexto

Hoje a simulação pertence apenas a quem a criou (`simulacoes.user_id`). Quando o
gerente cria uma simulação para um corretor do time, o corretor não a enxerga. Não
existe aviso ao autor quando a simulação é aprovada ou reprovada (só há aviso aos
aprovadores no envio, `notificar-aprovadores`). O usuário não consegue trocar a
própria senha. Meus registros mistura gerente e corretor numa coluna só, e o ADM
age em uma simulação por vez.

O front local (`localhost:8080`) usa o Supabase de **produção**. Por isso toda
mudança de banco deste trabalho precisa ser aditiva: o site em produção deve
continuar funcionando igual até o deploy do front.

## Decisões do usuário

1. Corretor vinculado pode **ver e baixar o PDF**; não edita, não envia, não cancela.
2. E-mail de aprovação/reprovação vai para **quem criou e para o corretor vinculado**
   (se forem pessoas diferentes). Reprovação leva o motivo.
3. Troca de senha **pede a senha atual**.
4. Meus registros ganha duas colunas: **Criado por** (usuário que criou) e
   **Corretor** (corretor vinculado à simulação).
5. Ações em lote só para ADM: **Aprovar, Reprovar, Cancelar, Excluir, Exportar planilha**.
6. Teste local com mudanças de banco aditivas; o e-mail de decisão começa
   **desligado** e, no teste, só vai para uma lista de e-mails de teste.

## 1. Corretor vinculado à simulação

### Banco (migração aditiva)

- `simulacoes.corretor_user_id uuid null references auth.users(id) on delete set null`
  e índice.
- Política `simulacoes_select`: acrescenta `OR auth.uid() = corretor_user_id`.
  `simulacoes_update` e `simulacoes_delete` **não mudam**, então o corretor
  vinculado não altera nada mesmo que a tela falhe.
- Gatilho `BEFORE INSERT OR UPDATE OF corretor_user_id` (`checa_corretor_vinculado`)
  aceita o valor somente se:
  - for nulo; ou
  - for igual a `user_id` (o próprio autor); ou
  - o corretor tiver o mesmo `profiles.cvcrm_idtime` (não nulo) do autor; ou
  - quem grava tiver `simulacoes.gerenciar_todas`.
  Caso contrário, `RAISE EXCEPTION` com mensagem clara. Isso impede vincular a
  simulação a um corretor de outro time pelo console do navegador.
- Sem preenchimento retroativo: simulações antigas ficam com `corretor_user_id`
  nulo e seguem funcionando como hoje.

### Preenchimento

- **Corretor criando:** `corretor_user_id = user.id`.
- **Com pré-cadastro:** a função `cv-crm-lookup` já resolve o corretor dono
  (`corretorPreCadastro`, id do CVCRM) e consulta `profiles.cvcrm_corretor_id`.
  Ela passa a devolver também `intermediario.corretor_user_id` (o `user_id` do
  perfil com aquele `cvcrm_corretor_id`, ou `null` se o corretor não tem conta no
  simulador). O wizard grava isso em `intermediary.corretor_user_id` e trava o
  campo Corretor, como já trava o nome.
- **Sem pré-cadastro, criado por gerente:** em Intermediadores, o campo Corretor
  vira um select com os corretores do time do gerente (perfis com o mesmo
  `cvcrm_idtime`, não bloqueados, excluindo o próprio gerente). Escolher um
  preenche `corretor_user_id` e `corretor_name`. Se o gerente não tiver time, ou
  o corretor não estiver na lista, o campo de texto livre continua disponível
  (sem vínculo).
- **ADM sem pré-cadastro:** mantém o campo de texto livre (sem select), como hoje.
- `SummaryStep` grava `corretor_user_id` na coluna, a partir de
  `intermediary.corretor_user_id`.

### Tela

- Meus registros, escopo "próprias": a consulta passa de `.eq('user_id', id)` para
  `.or('user_id.eq.<id>,corretor_user_id.eq.<id>')`. Escopo "time" faz o mesmo
  com o próprio id (o gerente também pode ser o corretor vinculado); o restante
  do time continua vindo por `user_id`, como hoje.
- Para uma simulação em que o usuário é só o corretor vinculado (não é o autor e
  não tem permissão de gestão), a linha mostra apenas **Ver** e **Baixar PDF**;
  o menu "⋯" esconde editar, enviar, duplicar, cancelar e excluir.
- `ProposalWizard`: `somenteLeitura` passa a valer também quando o usuário não é
  o autor e só enxerga pela vinculação.

## 2. E-mail de aprovação ou reprovação

Segue o mesmo desenho do aviso aos aprovadores: gatilho grava o aviso,
`pg_net` chama uma edge function, que envia pelo Microsoft Graph
(`_shared/graph.ts`) e marca `enviado`/`falhou`.

### Banco

- `notificacoes_email.tipo` passa a aceitar também `'aprovada'` e `'rejeitada'`.
- Função `destinatarios_decisao(p_simulacao)` (SECURITY DEFINER, sem EXECUTE para
  `anon`/`authenticated`): autor e corretor vinculado, sem duplicar, ignorando
  contas bloqueadas e sem e-mail.
- Gatilho `AFTER UPDATE OF status` quando o status muda para `aprovada` ou
  `rejeitada`: grava uma linha por destinatário e agenda
  `functions/v1/notificar-decisao`. Falha nunca impede a mudança de status
  (bloco `EXCEPTION` com `RAISE WARNING`, como no gatilho existente).
- **Interruptor** na tabela `notificacoes_config` (lida a cada envio; o
  `ALTER DATABASE` não serve porque só vale para conexões novas):
  - chave `decisao_modo` = `'desligado'`: não grava nem envia.
  - `'teste'`: grava e envia **só** para os e-mails da chave
    `decisao_somente_email` (lista separada por vírgula).
  - `'ligado'`: envia para todos.
  A migração deixa como `desligado`. A chave `pausado` existente também
  segura o disparo.

### Edge function `notificar-decisao`

- Mesmo segredo `NOTIFICACAO_SECRET` e mesma checagem do cabeçalho.
- Lê os avisos `pendente` da simulação, monta o e-mail (`_shared/emailDecisao.ts`):
  assunto "Simulação aprovada: <cliente>" ou "Simulação reprovada: <cliente>";
  corpo com cliente, empreendimento, unidade, valor de venda, quem decidiu, data,
  motivo (se reprovada) e link para `APP_PUBLIC_URL/dashboard`.
- Marca cada aviso como `enviado` ou `falhou` com o erro.

## 3. Trocar senha em Meu perfil

- Cartão "Alterar senha" com Senha atual, Nova senha e Confirmar nova senha.
- Validação na tela: todos preenchidos, nova com pelo menos 8 caracteres, nova
  diferente da atual, confirmação igual.
- Conferência da senha atual com `supabase.auth.signInWithPassword({ email, password: atual })`;
  se falhar, "Senha atual incorreta" e nada é alterado.
- Troca com `supabase.auth.updateUser({ password: nova })`; sucesso limpa os
  campos e mostra aviso. Erros do Supabase (senha fraca, etc.) aparecem traduzidos.
- Lógica de validação em `src/lib/trocaSenha.ts` (função pura, testável).

## 4. Colunas em Meus registros

- **Criado por:** nome do perfil de `user_id` (já buscado hoje em `corretorNames`).
- **Corretor:** nome do perfil de `corretor_user_id`; se nulo, o
  `intermediary.corretor_name` digitado; se vazio, "—".
- A lista passa a trazer `corretor_user_id` e `intermediary->>corretor_name`.
- Para o corretor puro (escopo "próprias"), as duas colunas aparecem também,
  já que agora ele vê simulações criadas pelo gerente.
- A exportação .xlsx ganha as duas colunas no lugar da coluna única de corretor.
- Responsivo: em telas estreitas as duas colunas podem se empilhar na célula do cliente.

## 5. Ações em lote (ADM)

- "ADM" = `can('simulacoes.gerenciar_todas')`. Cada ação aparece só se o usuário
  tiver a permissão correspondente (aprovar: `podeAprovar`; excluir:
  `simulacoes.excluir_de_terceiros`).
- Caixa de seleção em cada linha e no cabeçalho (seleciona as linhas **filtradas**
  visíveis). A seleção é limpa ao mudar filtros.
- Barra fixa ao selecionar: "N selecionadas", Aprovar, Reprovar, Cancelar,
  Excluir, Exportar, Limpar seleção.
- Regras por ação (aplicadas antes de chamar o banco, mostradas no resumo):
  - Aprovar / Reprovar: só `aguardando_aprovacao`. Reprovar pede um motivo único.
  - Cancelar: só `aprovada` (como o diálogo atual). Pede um motivo único.
  - Excluir: confirmação com a quantidade; segue a regra de exclusão atual.
  - Exportar: gera o .xlsx só com as selecionadas.
- Execução: uma simulação por vez, usando `patchAprovar`/`patchRejeitar`, o
  mesmo update do cancelamento e o mesmo delete de hoje, para valerem gatilhos,
  históricos e e-mails. Planejamento das ações (quais podem, quais pulam e por quê)
  numa função pura `planejarLote` em `src/lib/acoesEmLote.ts`.
- Resumo no fim: "8 aprovadas · 1 ignorada (já estava cancelada) · 1 falhou".
  A lista é recarregada.

## Testes

- Unitários: `planejarLote`, validação de troca de senha, montagem do e-mail de
  decisão (`emailDecisao`), resolução do nome da coluna Corretor.
- Inspeção de código no padrão dos testes atuais: consulta de Meus registros com
  `corretor_user_id`; política e gatilhos na migração.
- Roteiro manual local, com o banco migrado e o e-mail em modo `teste`:
  1. gerente cria simulação sem pré-cadastro e escolhe corretor do time;
  2. corretor vê a simulação, baixa PDF, não consegue editar;
  3. gerente cria com pré-cadastro e o corretor do pré-cadastro aparece;
  4. ADM aprova em lote e reprova uma; e-mails chegam só para a lista de teste;
  5. troca de senha com senha atual errada e certa;
  6. colunas Criado por / Corretor e exportação.

## Fora do escopo

- Preencher `corretor_user_id` nas simulações antigas.
- Notificação de cancelamento ou de reenvio por e-mail.
- Mudanças em Aprovações, Meu time e painel administrativo além do necessário.

## Implantação

Nada vai para produção sem autorização explícita. Ordem quando autorizado:
migração (o usuário aplica no SQL Editor), deploy da edge function
`notificar-decisao`, testes locais, e só depois commit e deploy do front.
