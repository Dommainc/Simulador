# Restrição de acesso a pré-cadastros por corretor

**Data:** 21/07/2026
**Estado:** regra publicada em modo observação; sincronização pendente de uma confirmação

## Problema

Qualquer corretor consegue digitar o código de um pré-cadastro e ver os dados de
quem não é cliente dele — nome, CPF, RG, telefone e renda. São dados pessoais de
terceiros, o que torna isso um problema de LGPD, e não apenas de usabilidade.

## Onde a regra mora

**Na edge function `cv-crm-lookup`, não na tela.**

Se a verificação ficasse no frontend, os dados já teriam sido entregues ao
navegador: bastaria abrir a aba de rede do DevTools para lê-los, mesmo com a tela
recusando exibi-los. A função busca o pré-cadastro, decide, e devolve 403 **sem o
corpo dos dados** quando o acesso não é permitido.

## Regra de acesso

| Papel | Pode consultar |
|---|---|
| admin | qualquer pré-cadastro |
| gerente | os dos corretores do seu time |
| corretor | apenas os vinculados a ele |
| — | pré-cadastro sem corretor definido: **negado** |

Negar quando não há dono identificado é deliberado: na dúvida, não se entrega dado
pessoal. Se aparecerem casos legítimos, o cadastro no CVCRM é que precisa ser
corrigido.

## Identificação

Descartadas as alternativas mais simples:

- **nome** — sofre com abreviação, acentuação e homônimos;
- **e-mail** — o do CVCRM pode divergir do e-mail de login do simulador.

Adotado o **`idcorretor` do CVCRM**, guardado em `profiles.cvcrm_corretor_id`.

## O que a consulta às rotas do CVCRM revelou

`GET /api/v1/cadastros/corretores` (200) devolve, por corretor:

- `idcorretor` — o identificador que guardamos;
- `email` — chave para casar com o usuário do simulador;
- **`idtime` e `time`** — o time vem no próprio registro do corretor;
- paginação por `limit` / `offset` (500 por página).

`GET /api/v2/configuracoes/gestoes-time` sem id devolve **405** — não existe rota
de listagem de times.

**Consequência de desenho:** como o `idtime` já vem em cada corretor, a estrutura
de times é derivada da própria lista de corretores. Isso elimina a necessidade de
enumerar times e resolve o problema dos ids não sequenciais (na base: 15, 14, 13,
10, 9, 8, 6, 5, 2, 1). A segunda rota deixa de ser necessária para a autorização.

A regra do gerente passa a ser: *o corretor do pré-cadastro tem o mesmo `idtime`
que o gerente*.

## Gerentes não são corretores no CVCRM

A sincronização respondeu isso com dados: dos 13 perfis do simulador, 4 casaram
por e-mail e 9 não. Entre os que não casaram estão exatamente os gerentes dos
times — Pedro Ricardo, Natalia, Wallacy, Rafaela e Raquel Lima, todos nomeados
nos próprios nomes dos times.

No CVCRM, gerente é **`usuario`**, não corretor: aparece no array `usuarios` de
`/gestoes-time/{id}`, que traz `idusuario`, `usuario`, `categoria` e `nivel` —
**sem e-mail**. Casar por nome seria frágil, e casar errado aqui significa liberar
dado de outro time.

Também caiu a hipótese de usar `nivel`/`categoria` para distinguir papéis: vieram
vazios nos 606 registros.

**Decisão:** o time do gerente é atribuído à mão, num seletor no painel de
Usuários alimentado pela lista de times do CVCRM. São ~6 atribuições, feitas uma
vez, e os nomes dos times trazem o gerente entre parênteses, o que torna o
pareamento imediato.

A sincronização **não sobrescreve** esse valor: como gerentes não têm time no
cadastro de corretores, gravar `null` a cada execução apagaria o trabalho.

## Criação automática de contas

Escopo definido: só viram conta os corretores **que estão em algum time** e com
`ativo_login = "S"`. Sem o filtro de time, entrariam centenas de cadastros que não
operam nos empreendimentos.

A conta nasce com senha aleatória que ninguém conhece — o acesso é liberado quando
o admin dispara "Redefinir senha". Evita disparar centenas de e-mails de uma vez.

Quem sai do CVCRM é **bloqueado**, preservando o histórico de simulações. O
bloqueio só alcança quem tem papel `corretor` e já foi sincronizado antes; sem
essas duas condições, admins e gerentes seriam bloqueados por não constarem no
cadastro de corretores.

O desbloqueio **não** é automático: o bloqueio pode ter sido decisão do
administrador, e revertê-lo sozinho passaria por cima dela. Quem volta ao CVCRM é
apenas relatado.

## Estratégia de ativação

O campo `cvcrm_corretor_id` nasce nulo para todos. Combinada com a regra "sem dono
= bloqueia", a ativação imediata deixaria **toda a equipe comercial sem conseguir
consultar pré-cadastro** até o cadastro estar completo.

Por isso a função opera em **modo observação**: registra no log quem seria
bloqueado, sem bloquear. A variável de ambiente `PRECADASTRO_ENFORCE=true` vira a
chave quando os dados estiverem preenchidos e os logs mostrarem o casamento
correto.

## Fonte da verdade

O CVCRM manda; o simulador espelha. O admin passa a montar equipes no CVCRM, e a
sincronização é disparada por botão no painel administrativo — automatizar depois,
se fizer sentido.

## Fases

| Fase | Estado |
|---|---|
| Coluna `profiles.cvcrm_corretor_id` | SQL entregue, **aguardando execução** |
| Regra na edge function | **publicada**, em modo observação |
| Campo manual do id no painel | pronto (depende da coluna) |
| Inspeção das rotas do CVCRM | **publicada** |
| Sincronização de corretores e times | aguardando a confirmação acima |
| Ativação do bloqueio | após validar os logs |
