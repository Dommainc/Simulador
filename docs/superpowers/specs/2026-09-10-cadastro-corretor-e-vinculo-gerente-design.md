# Editar corretor, terminar o vínculo de gerente e preencher o gerente em Intermediadores

**Data:** 10/09/2026
**Estado:** desenho aprovado; implementação a seguir

## Problema

Três pedidos, mas o segundo é a raiz dos outros dois:

1. Não dá para editar nome, e-mail ou telefone de um corretor já cadastrado —
   só criar, bloquear, resetar senha e vincular o ID do CVCRM.
2. O vínculo entre um gerente e o time que ele lidera está confuso. Existem
   **três mecanismos que não se falam**:
   - **Gestão de Times** — espelho ao vivo do CVCRM (`listar-times-completo`),
     só leitura. Mostra certo quem é gerente de cada time, mas não grava nada.
   - **`cvcrm_gerentes_detectados`** — a sincronização horária já detecta esses
     gerentes e guarda aqui, com `situacao` 'pendente' / 'vinculado' /
     'ignorado' e uma coluna `user_id` para apontar a conta do simulador. A
     tela que lista isso (Sincronização → "Gerentes no CVCRM") nunca ganhou a
     ação de resolver a pendência — o comentário original no código já previa
     esse passo humano, mas ele nunca foi construído. Toda linha fica presa em
     'pendente' para sempre.
   - **`profiles.cvcrm_idtime`** — o único campo que **de fato** controla o
     que o gerente vê (RLS de simulações, Meus Registros, autorização de
     pré-cadastro). Só é editado à mão, um por um, em Usuários → "Time no
     CVCRM" — sem nenhuma ligação com os dois mecanismos acima.
3. O campo "Gerente" em Intermediadores é texto livre. Deveria vir preenchido
   com o gerente do time do corretor — o que só é possível depois que o
   vínculo do item 2 for confiável.

## Decisão 1 — editar cadastro do corretor

Na aba Corretores, cada linha ganha um botão "Editar" (lápis) abrindo um
diálogo com **nome completo, e-mail e telefone**. O ID no CVCRM continua
editável como já é hoje, inline na lista — fora deste diálogo.

Grava direto em `profiles` via `supabase-js`, com o mesmo padrão já usado
nesta tela (`.select()` + checagem de linhas afetadas). Nenhuma mudança de RLS
é necessária: a policy `profiles_atualizar_por_gestor` já exige
`usuarios.gerenciar`, que é a mesma permissão que já abre a aba Corretores —
e o trigger `protege_colunas_de_acesso` já libera todas as colunas, inclusive
e-mail, para quem tem essa permissão.

Se o e-mail for alterado e a linha já tiver `cvcrm_corretor_id` preenchido, o
diálogo mostra um aviso não-bloqueante: mudar o e-mail aqui não muda no
CVCRM, e a próxima sincronização pode não reconhecer mais esta conta pelo
e-mail antigo.

## Decisão 2 — termina o vínculo gerente↔time

Em Sincronização → "Gerentes no CVCRM", cada linha detectada ganha ações
conforme `situacao`:

| Situação | Ação disponível | Efeito |
|---|---|---|
| `pendente` | **Vincular** | abre diálogo com busca entre contas fora do perfil Corretor; ao escolher, grava `profiles.cvcrm_idtime`/`cvcrm_time_nome` na conta e marca `situacao = 'vinculado'`, `user_id` = a conta escolhida |
| `pendente` | **Ignorar** | marca `situacao = 'ignorado'` — para times que não precisam de gerente vinculado (ex.: Viabilizador) |
| `vinculado` | mostra o nome da conta vinculada, com link **Trocar vínculo** | reabre o diálogo de vincular |
| `ignorado` | mostra badge com **Desfazer** | volta a `situacao = 'pendente'` |

Quando o pedido é só vincular a uma conta que **já existe** (decisão tomada
na conversa): se a pessoa ainda não tem conta no simulador, o caminho
continua sendo Usuários → Novo Usuário primeiro, e depois voltar para
vincular. Sem criação de conta embutida no diálogo.

As duas ações novas (`vincular-gerente`, `ignorar-gerente`) entram na edge
function `cv-crm-sync`, autorizadas pela mesma permissão que já abre esta
aba — `sincronizacao.executar`. Nenhuma permissão nova: resolver uma
pendência de sincronização é a própria razão de ser dessa permissão.

O seletor manual "Time no CVCRM" em Usuários **continua existindo**, para
correção pontual, mas ganha uma nota deixando claro que o caminho normal
passa a ser por aqui.

### Por que não os outros dois caminhos considerados

- **Automático por e-mail**, do mesmo jeito que já funciona para corretor —
  descartado porque muda de quem um gerente enxerga os clientes sem
  confirmação humana. Isto é dado pessoal de time inteiro; o próprio
  comentário original no código já dizia "promover a gerente continua sendo
  ato humano". Automatizar isso silenciosamente contrariaria uma decisão de
  desenho já tomada.
- **Manter manual, só com a mesma lista de times** — resolveria a
  inconsistência entre as duas listas de times (`listar-times` vs.
  `listar-times-completo`), mas manteria o admin caçando, um por um, qual
  gerente falta vincular. Não fecha o ciclo.

## Decisão 3 — gerente automático em Intermediadores

Quando quem está logado é **Corretor** e tem `cvcrm_idtime` preenchido, o
campo Gerente chega preenchido com o nome de quem tem perfil Gerente no
mesmo time — e trava, no mesmo padrão dos campos que já vêm do CVCRM nesta
tela (`LockedInput`, destravável).

Um corretor comum não tem permissão de RLS para ler o cadastro de outra
pessoa (a policy de leitura de `profiles` exige `ver_do_time`/`ver_todas`,
que ele não tem). Por isso o preenchimento passa por uma função nova e
propositalmente estreita:

```sql
CREATE FUNCTION public.gerente_do_meu_time()
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT string_agg(g.full_name, ', ' ORDER BY g.full_name)
  FROM public.profiles eu
  JOIN public.profiles g
    ON g.cvcrm_idtime = eu.cvcrm_idtime AND g.user_id <> eu.user_id
  JOIN public.usuario_perfil up ON up.user_id = g.user_id
  JOIN public.perfis_acesso pa ON pa.id = up.perfil_id
  WHERE eu.user_id = auth.uid()
    AND eu.cvcrm_idtime IS NOT NULL
    AND pa.nome = 'Gerente';
$$;
```

Devolve só o nome — nunca e-mail, telefone ou qualquer outro dado do gerente
— e só responde sobre o time de quem está logado (usa `auth.uid()`
internamente; não aceita parâmetro para consultar o time de outra pessoa).
Se houver mais de um gerente no mesmo time, junta os nomes com vírgula em vez
de escolher um arbitrariamente.

Casos sem resposta (corretor sem `cvcrm_idtime` ainda, time sem gerente
vinculado, ou a função devolve vazio) deixam o campo em branco e destravado
— o corretor preenche à mão, como hoje. Gerente/administrador preenchendo uma
simulação livre não passam por este preenchimento (a pergunta "gerente do
meu time" não faz sentido para quem já é gerente).

## Fora de escopo

- Unificar `listar-times` e `listar-times-completo` num só endpoint — as duas
  continuam existindo; o pedido não menciona isso, e mexer aumentaria o
  risco sem necessidade.
- Excluir uma detecção de `cvcrm_gerentes_detectados` (só existe
  vincular/ignorar, ambos reversíveis).
- Criar conta nova a partir do diálogo de vincular (decisão tomada na
  conversa: dois passos, não um).

## Testes

- `permissoesJaIncluidas`/RLS não mudam nesta feature — sem novo teste de
  equivalência de migração.
- Teste de unidade para a função `gerente_do_meu_time`: corretor com time e
  gerente vinculado → nome certo; sem `cvcrm_idtime` → vazio; time sem
  gerente → vazio; dois gerentes no mesmo time → nomes concatenados.
- Teste cobrindo que a edge function recusa `vincular-gerente`/
  `ignorar-gerente` para quem não tem `sincronizacao.executar`.
- Teste cobrindo que editar e-mail de um corretor sem `usuarios.gerenciar` é
  recusado pelo RLS (mesmo padrão dos testes de segurança já existentes).
