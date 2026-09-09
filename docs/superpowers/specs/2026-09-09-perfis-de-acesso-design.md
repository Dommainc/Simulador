# Perfis de acesso montados pelo administrador

**Data:** 09/09/2026
**Estado:** desenho aprovado; etapa 1 em implementação

## Problema

O sistema tem três papéis fixos no enum `app_role` — admin, gerente, corretor —
e isso já apertou antes: quando surgiu a necessidade de alguém aprovar
simulações sem virar admin, a saída foi pendurar `is_aprovador`, uma coluna
booleana solta em `profiles`, fora do enum.

Ou seja, o quarto papel já existe; ele só não tem nome. Acrescentar valores no
enum repetiria o padrão a cada necessidade nova, e cada uma exigiria mexer nas
33 policies de RLS.

## Superfície real de permissão hoje

Mapeada antes de desenhar. Já são cinco dimensões, não três:

| Dimensão | Como está implementada |
|---|---|
| Papel | `app_role`: admin, gerente, corretor |
| Aprovar simulações | `is_aprovador`, fora do enum |
| Iniciar simulação livremente | só gerente/admin; corretor precisa vir do mapa |
| Editar valores de unidade | RLS permite admin e gerente; a tela só mostra para admin |
| Alcance dos dados | próprio / do time / tudo |

A linha "editar valores de unidade" é uma divergência preexistente entre o que a
RLS permite e o que a interface oferece. Na migração vale a **RLS**, que é a
barreira real.

## Decisão: perfis são seus, permissões são do sistema

O administrador cria e edita perfis. O catálogo de permissões, não.

Cada permissão só significa alguma coisa porque existe código que a verifica.
Uma permissão inventada na tela seria um botão desligado de tudo. Então o sistema
publica um catálogo fixo, versionado junto com o código, e o administrador compõe
perfis livremente a partir dele.

## Estrutura

| Tabela | Papel |
|---|---|
| `permissoes` | catálogo fixo; uma linha por permissão que o código enforce |
| `perfis_acesso` | criados pelo administrador: nome e descrição |
| `perfil_permissoes` | quais permissões cada perfil concede |
| `usuario_perfil` | qual perfil cada usuário tem (um por usuário) |

`has_permission(auth.uid(), 'chave')` substitui `has_role(auth.uid(), 'papel')`
nas policies. A barreira continua no banco.

Um perfil por usuário, e não vários: hoje ninguém acumula papéis (verificado — 0
usuários com mais de um), e somar perfis criaria a pergunta "o que vence quando
um concede e outro nega", que não precisa existir.

## Catálogo inicial

Derivado do que o sistema já faz, não de suposição.

| Chave | Efeito | Quem tem hoje |
|---|---|---|
| `simulacoes.criar_livre` | iniciar simulação sem passar pelo mapa | gerente, admin |
| `simulacoes.ver_do_time` | ver as simulações do próprio time | gerente |
| `simulacoes.ver_todas` | ver todas as simulações | admin, aprovador |
| `simulacoes.aprovar` | aprovar/rejeitar e abrir a tela Aprovações | `is_aprovador` |
| `simulacoes.excluir_de_terceiros` | excluir simulação de outra pessoa | admin |
| `mapa.ver` | abrir o mapa de disponibilidade | todos |
| `mapa.editar_valores` | alterar valores de unidade | admin, gerente |
| `empreendimentos.gerenciar` | cadastro e curva de obra | admin |
| `cca.gerenciar` | empresas correspondentes | admin |
| `times.ver` | abas Times e Meu Time | admin, gerente |
| `usuarios.gerenciar` | criar, bloquear, atribuir perfil | admin |
| `perfis.gerenciar` | criar e editar perfis de acesso | admin |
| `sincronizacao.executar` | disparar a sincronização do CVCRM | admin |

**Fora do catálogo, de propósito:** ver e criar as próprias simulações. É o piso
de qualquer usuário autenticado, não algo a conceder.

`is_aprovador` deixa de existir como coluna e vira `simulacoes.aprovar`.

## Perfis iniciais, espelhando a base atual

As combinações foram levantadas em produção, não assumidas:

| Perfil | Usuários | Permissões |
|---|---|---|
| Corretor | 364 | `mapa.ver` |
| Gerente | 7 | `mapa.ver`, `mapa.editar_valores`, `simulacoes.criar_livre`, `simulacoes.ver_do_time`, `times.ver` |
| Administrador | 3 | todas, exceto `simulacoes.aprovar` |
| Administrador e aprovador | 2 | todas |

Os dois perfis de administrador existem porque a diferença é real: a tela de
Aprovações é liberada só por `is_aprovador`, e 3 dos 5 admins não o têm. Fundi-los
tiraria acesso de duas pessoas ou daria acesso a três. Depois da etapa 3, o
próprio administrador consolida os dois se quiser — é exatamente para isso que a
tela serve.

## O perfil Corretor não é customizável

A personalização vale para os **usuários de sistema** — os que aparecem na aba
Usuários (admin, gerente e os perfis novos que vierem). O corretor tem um
conjunto fixo, definido pelo produto.

A divisão não é nova: `AdminUsuarios` já filtra a lista para admin e gerente, e
corretor vive numa aba própria, alimentada pela sincronização do CVCRM.

A razão é de escala e de origem: são 364 corretores contra 12 usuários de
sistema, e eles não são cadastrados à mão — entram e saem pela sincronização
horária. Alterar as permissões desse perfil mudaria o acesso de centenas de
pessoas de uma vez.

Isso é regra do banco, não convenção de tela — `permissoes_fixas` mais dois
triggers barram alterar as permissões, renomear ou excluir o perfil, inclusive
por chamada direta ao PostgREST. Verificado tentando violar as três.

Como consequência, a etapa 2 fica bem menos arriscada: o acesso dos 364
corretores não muda de forma alguma.

## Etapas

Cada uma verificável sozinha, e as duas primeiras sem nenhuma mudança de
comportamento — com 376 usuários ativos, o corte não pode ser um salto no escuro.

**1. Fundação.** Tabelas, catálogo, `has_permission`, perfis iniciais e migração
dos usuários. Nada lê `has_permission` ainda: o sistema segue decidindo por
`has_role`. Dá para conferir a atribuição de cada pessoa antes de prosseguir.

**2. Troca da barreira.** As 33 policies, as 4 edge functions e as 37 checagens
do frontend passam a perguntar por permissão. Comportamento idêntico, porque os
perfis concedem o mesmo que os papéis concediam.

**3. A tela.** Criar, editar e atribuir perfis. Só aqui a capacidade nova fica
utilizável.

O risco concentra-se na etapa 2, e ela roda quando o comportamento é
comprovadamente igual — divergência aparece como diferença, não como surpresa.

## Travas que precisam sobreviver

As proteções de administrador construídas em `20260908_seguranca_rls.sql`
continuam, traduzidas para permissão:

- não salvar um perfil que deixe ninguém com `usuarios.gerenciar`;
- não remover `usuarios.gerenciar` de si mesmo;
- não excluir nem bloquear o último usuário que a tem;
- perfil do sistema não pode ser excluído enquanto tiver usuários.

## Fora de escopo

- permissões criadas pelo administrador (exigiriam código que as enforce);
- acumular mais de um perfil por usuário;
- permissões por empreendimento ou por time específico;
- remover o enum `app_role` — sai só depois da etapa 2, quando nada mais o ler.
