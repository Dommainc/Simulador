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

**Nome e telefone** gravam direto em `profiles` via `supabase-js`, com o
mesmo padrão já usado nesta tela (`.select()` + checagem de linhas afetadas).

**E-mail é o campo que exige cuidado**, achado na revisão deste desenho:
`profiles.email` é só um espelho — quem o corretor usa para entrar é
`auth.users.email`, e nada no sistema hoje sincroniza os dois. Gravar só em
`profiles` deixaria a tela mostrando um e-mail que não é mais o de login, e
o botão "Resetar Senha" (que já existe nesta aba) continuaria mandando o link
para o e-mail antigo — uma inconsistência silenciosa, pior do que não editar.

Por isso a troca de e-mail passa por uma ação nova na edge function
`admin-users` (`update-profile`), que atualiza os dois na mesma chamada:

1. `supabaseAdmin.auth.admin.updateUserById(user_id, { email, email_confirm: true })`
2. `profiles.full_name`, `profiles.phone`, `profiles.email`

Se o passo 1 for bem-sucedido e o passo 2 falhar, a resposta diz isso
explicitamente (mesmo padrão já usado na ação `create`, que avisa quando a
conta foi criada mas o perfil não pôde ser aplicado) — nunca "sucesso" quando
os dois lados ficaram diferentes. Nome e telefone, que não têm esse risco,
podem ir na mesma chamada de `update-profile` mesmo quando o e-mail não muda.

Autorização: a mesma permissão que já abre a aba Corretores,
`usuarios.gerenciar` — sem mudança de RLS, e consistente com o padrão já
usado por `create`/`delete`/`toggle-block`/`reset-password` nesta função.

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
function `cv-crm-sync`, autorizadas por uma permissão **nova**:
`sincronizacao.vincular_gerentes`.

Achado na revisão deste desenho: gatear as duas pela mesma
`sincronizacao.executar` que já abre a aba quebraria o padrão que o próprio
sistema estabeleceu nesta sessão para essa tela — `sincronizacao.executar`
só dá para ver a fila e rodar a sincronização; **decidir** algo sobre ela
(bloquear alguém) já exige uma permissão à parte,
`sincronizacao.decidir_bloqueios`, justamente porque decidir é mais sensível
que olhar. Vincular um gerente é decidir quem passa a enxergar os dados
pessoais dos clientes de um time inteiro — pelo menos tão sensível quanto
bloquear uma conta, senão mais. Reaproveitar `sincronizacao.executar` teria
deixado quem só acompanha a sincronização capaz de reatribuir o acesso de um
time inteiro.

`sincronizacao.vincular_gerentes` entra em `PERMISSOES_SENSIVEIS` (concede
passa por confirmação na aba Perfis) e é concedida só ao perfil
Administrador — o mesmo tratamento que `sincronizacao.decidir_bloqueios` já
recebeu. `Ignorar`/`Desfazer` usam a mesma permissão: mesmo não concedendo
acesso, decidem o destino da pendência.

Achado na revisão: `cv-crm-sync` hoje tem **um único portão** antes de
despachar para qualquer ação — `sincronizacao.executar`, sozinho, decide
quem entra na função inteira. Criar a permissão nova sem mexer nesse portão
não teria efeito nenhum: quem tem só `executar` continuaria conseguindo
chamar `vincular-gerente`. O portão vira igual ao que `admin-users` já faz
para `usuarios.gerenciar`/`usuarios.atribuir_perfil` — entrada franqueada a
quem tiver qualquer uma das duas permissões da função, e dentro dela,
`vincular-gerente`/`ignorar-gerente` conferem especificamente
`sincronizacao.vincular_gerentes` (recusando quem só tem `executar`); as
ações existentes continuam conferindo `executar` como sempre.

O seletor manual "Time no CVCRM" em Usuários **continua existindo**, para
correção pontual, mas ganha uma nota deixando claro que o caminho normal
passa a ser por aqui.

### Vínculo anterior ao trocar

"Trocar vínculo" grava o time na conta nova escolhida; **não** apaga
`cvcrm_idtime` da conta antiga automaticamente. Um gerente pode
legitimamente cuidar de mais de um time, então apagar sem perguntar poderia
tirar acesso que ainda é válido por outro motivo. Se a conta antiga não deve
mais ver este time, a remoção continua sendo o mesmo passo manual de sempre:
Usuários → "Time no CVCRM" → "Sem time" naquela conta. `gerente_do_meu_time()`
(decisão 3) já lida bem com o meio-tempo: se as duas contas ficarem
apontando para o mesmo time, ele mostra os dois nomes em vez de escolher um
errado.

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

Busca acontece **uma vez**, na inicialização do assistente (`ProposalWizard`,
junto de onde os outros dados iniciais já são carregados — `data.intermediary`
etc.), não a cada vez que a etapa Intermediadores é visitada. Achado na
revisão: essa etapa remonta toda vez que o corretor volta a ela (o
`ProposalWizard` troca de componente por `switch` a cada etapa), então buscar
de novo a cada montagem sobrescreveria silenciosamente um valor que o
corretor já tivesse destravado e editado à mão. Rodando uma vez só no início,
e gravando o resultado no estado da proposta como qualquer outro dado
carregado, esse risco não existe.

Segundo achado, no mesmo ponto: `WizardContent` também é onde uma simulação
**salva** é recarregada (`loadSimulation`, inclusive `data.intermediary` com
o nome do gerente já gravado na época) — e essa carga é assíncrona, disparada
no mesmo `useEffect` de inicialização. Sem cuidado, a resposta de
`gerente_do_meu_time()` podia chegar depois e sobrescrever o nome histórico
pelo gerente atual do time — o mesmo tipo de sobrescrita silenciosa que a
correção acima existe para evitar, só que por outro caminho. A busca só roda
quando **não há** `loadSimulation` (nem o caminho vindo do Mapa,
`data._fromMapa`, que também dispensa preenchimento de intermediador) — ou
seja, só numa simulação nova, começada do zero.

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
  `ignorar-gerente` para quem tem `sincronizacao.executar` mas não
  `sincronizacao.vincular_gerentes` — a separação é o ponto central desta
  decisão, não só "tem alguma permissão".
- Teste cobrindo que editar e-mail de um corretor sem `usuarios.gerenciar` é
  recusado pelo RLS (mesmo padrão dos testes de segurança já existentes).
- Teste cobrindo `update-profile`: e-mail alterado grava em `auth.users` e em
  `profiles`; se a gravação em `profiles` falhar depois do e-mail já ter
  mudado no Auth, a resposta relata a inconsistência em vez de "sucesso".
- Teste de catálogo (`permissoes.test.ts`) cobrindo que
  `sincronizacao.vincular_gerentes` existe nas migrations e no código, e que
  está em `PERMISSOES_SENSIVEIS`.
- Teste cobrindo que o preenchimento automático do Gerente **não** roda
  quando `loadSimulation` (ou `data._fromMapa`) está presente — só em
  simulação nova.
