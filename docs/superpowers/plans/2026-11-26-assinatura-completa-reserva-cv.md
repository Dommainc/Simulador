# Plano de implementação: assinatura completa e reserva no CV

Desenho: [2026-11-26-assinatura-completa-reserva-cv-design.md](../specs/2026-11-26-assinatura-completa-reserva-cv-design.md)

Regras gerais
- Teste primeiro, depois o código. Cada tarefa termina com `npx vitest run` verde (no Node 26, com `NODE_OPTIONS=--no-experimental-webstorage`) e `npx tsc --noEmit -p tsconfig.app.json` limpo.
- Nada de commit, push, deploy, migração aplicada nem função publicada sem autorização expressa.
- O app local fala com o banco **real**. Por isso, tudo o que precisaria de tabela nova (configuração por empreendimento, registro da reserva, configuração de criação automática) fica, enquanto a migração não for aplicada, em **arquivos locais** `.cv-local/` (ignorados pelo git), no mesmo padrão do `.docusign-local/`.
- Credenciais do CV em `supabase/functions/.env` (local, ignorado pelo git). Nunca imprimir o conteúdo, nunca colar no chat.
- **Nenhuma chamada de criação ao CV** sem autorização expressa do usuário, uma reserva por vez, em unidade e cliente de teste que ele indicar. O modo de simulação (dry-run) não envia nada.

## Pré-requisitos (do usuário)

Bloqueiam as tarefas 4 e seguintes; as tarefas 1 a 3 podem andar sem eles.
1. Corpo de `POST /api/v3/comercial/reservas/{idReserva}/condicoes` (campos de cada série, nomes dos tipos, formato de datas e valores).
2. Credenciais da API do CV (e-mail, token e Bearer) no arquivo local.
3. Unidade e cliente de teste para a primeira reserva real.
4. Acesso de produção do DocuSign liberado (só necessário para sair do sandbox, fora deste plano).

## Tarefa 1. Assinatura completa detectada e guardada

Arquivos: `src/lib/assinatura.ts`, `src/lib/assinaturaApi.ts`, `dev/docusignLocal.ts`, `src/components/simulacoes/AssinaturaDialog.tsx`, `src/test/assinatura.test.ts`.

1. Regra pura `assinaturaCompleta(assinatura)`: verdadeira só quando o envelope está concluído **e todos** os signatários assinaram. Testada com envelope parcial, recusado, anulado e concluído.
2. Consulta automática do status (a cada 30 segundos, só enquanto há envelope em andamento e a tela aberta), além do botão Atualizar status que já existe.
3. Ao detectar a conclusão, o executor local baixa o PDF assinado para `.docusign-local/assinados/` e marca o envelope como concluído. Um único disparo por envelope.
4. Evento interno `assinatura-concluida` (simulação e envelope), consumido pela Tarefa 6.
5. Testes: o evento dispara uma vez; envelope parcial não dispara.

## Tarefa 2. Montador da reserva (função pura)

Arquivos: `src/lib/reservaCv.ts`, `src/test/reservaCv.test.ts`.

1. `montarReserva({ simulacao, configEmpreendimento, precadastro, corretor })` devolve `{ corpo, series, bloqueios }`.
2. Agrupa o fluxo em séries: meses seguidos com valor igual viram uma série (valor, quantidade, mês inicial); parcela isolada com valor diferente da mensalidade vira Intermediária (decisão provisória do desenho).
3. Ato enviado **menos** a documentação; documentação como Parcela Mensal de uma parcela no mês do ato.
4. Financiamento, FGTS e Subsídio da carta de aprovação. Desconto e Bônus como séries gerenciais; Bônus só quando a venda é menor que a avaliação (valor = avaliação − venda).
5. Conferência: `Ato + Documentação + Parcelas + Intermediárias + Financiamento + FGTS + Subsídio = Venda − Desconto + Documentação`. Séries gerenciais não somam.
6. Bloqueios, cada um com mensagem em português: sem `idtabela` ou `idtipovenda`; pré-cadastro ausente ou sem `idpessoa_cv`; corretor sem identificador no CV; unidade não disponível; soma não fecha; assinatura não concluída por todos.
7. Segundo proponente vira `associado`. `idreserva_int` gerado de forma estável a partir da simulação (a mesma simulação sempre gera o mesmo valor).
8. Testes com o exemplo de 70 parcelas (2 séries), venda direta, bônus, soma fechando e não fechando, cada bloqueio.

## Tarefa 3. Configuração por empreendimento e permissões

Arquivos: `src/lib/reservaCvConfig.ts`, `src/pages/admin/AdminEmpreendimentos.tsx`, `src/lib/permissoes.ts`, `dev/` (endpoint local), `src/test/permissoes.test.ts`, `src/test/reservaCvConfig.test.ts`.

1. Campos `cv_idtabela` e `cv_idtipovenda` por empreendimento, na aba Empreendimentos. Enquanto a migração não for aplicada, gravados em `.cv-local/config.json` pelo endpoint de desenvolvimento.
2. Interruptor de criação automática (desligado por padrão), no mesmo arquivo.
3. Permissões novas no catálogo: configurar a integração e disparar a reserva. O teste que confere o catálogo contra as migrações é atualizado junto, e a migração correspondente é escrita (Tarefa 7), sem aplicar.
4. Testes: automático desligado por padrão; tela e interruptor só para quem tem a permissão.

## Tarefa 4. Cliente do CV (depende dos pré-requisitos 1 e 2)

Arquivos: `supabase/functions/_shared/cvreserva.ts`, `src/test/cvreserva.test.ts`.

1. `criarReserva(corpo)`: `POST /api/v1/comercial/reservas` com e-mail e token nos headers.
2. `buscarReserva(idreserva_int)`: descobre o ID da reserva, já que a resposta da criação não o devolve.
3. `criarSerie(idReserva, serie)`: `POST /api/v3/comercial/reservas/{idReserva}/condicoes` com Bearer.
4. `criarReservaCompleta`: cria, busca o ID, cria as séries em ordem. Uma nova tentativa **procura antes de criar**, para nunca duplicar, e continua das séries que faltam.
5. Erro 422 genérico: guarda o que foi enviado e a resposta, e traduz para mensagem em português.
6. Testes com `fetch` simulado: ordem das chamadas, as duas autenticações, nova tentativa sem duplicar, 422.

## Tarefa 5. Executor local e modo de simulação

Arquivos: `dev/cvLocal.ts`, `scripts/cv-reserva.ts`, `vite.config.ts` (plugin só em `serve`).

- Endpoints de desenvolvimento: simular, criar, status. **Simular** monta e valida o corpo e as séries com os dados reais da simulação e mostra o que seria enviado, sem chamar o CV. **Criar** só funciona com a confirmação explícita, e o executor exige `--enviar` na linha de comando.
- Registro da reserva em `.cv-local/reservas.json`: status, o que foi enviado, resposta, ID, erro, tentativas.
- Checkpoint com o usuário: rodar o modo de simulação com um caso real e conferir o corpo, a soma e as séries antes de qualquer envio.

## Tarefa 6. Tela

Arquivos: `src/components/simulacoes/ReservaCvDialog.tsx`, `src/pages/MeusRegistros.tsx`, `src/components/wizard/steps/SummaryStep.tsx`, `src/lib/reservaCvApi.ts`, `src/test/reservaCvTela.test.ts`.

1. Etiqueta de status da reserva (não iniciada, simulada, criando, ID pendente, séries pendentes, concluída, erro) ao lado da etiqueta de assinatura.
2. Botão **Criar reserva no CV**, com o resumo do que será enviado (unidade, cliente, séries), os bloqueios em português e o botão Simular.
3. Com o interruptor ligado, a reserva é criada automaticamente ao receber `assinatura-concluida`; com ele desligado, só pelo botão.
4. Falha mostra o que foi enviado e a resposta do CV, com Tentar de novo.
5. Tudo restrito por permissão e só em modo local (mesma regra do DocuSign).
6. Testes: botão só para quem pode e só com assinatura concluída; automático desligado não cria nada.

## Tarefa 7. Servidor (escrito, não aplicado)

Arquivos: `supabase/migrations/2026112600000_reservas_cv.sql`, `supabase/functions/cv-reserva-criar/`, `supabase/functions/cv-reserva-status/`, `supabase/config.toml`.

- Migração aditiva: colunas de configuração em `empreendimentos`, tabela `reservas_cv` (uma por simulação, com RLS), permissões novas no catálogo, verificação final como nas migrações anteriores.
- Funções com o mesmo padrão de origem e autenticação do `cv-crm-lookup`, usando o módulo da Tarefa 4.
- Testes de inspeção de fonte. **Nada é aplicado nem publicado.**

## Tarefa 8. Verificação

1. `npm test`, `tsc` e lint dos arquivos novos.
2. Modo de simulação com um caso real; conferir corpo, soma e séries com o usuário.
3. **Só com autorização expressa:** uma única reserva real de teste na unidade indicada; conferir no CV, inclusive o ID e as séries.
4. Perguntar antes de commitar. A migração e as funções ficam pendentes até a autorização de publicar.

## Pendências já conhecidas

- Corpo e nomes de tipo das séries (pré-requisito 1).
- Regra das Intermediárias e fórmula da soma, a confirmar no modo de simulação.
- Contradição dos campos obrigatórios (`idpessoa_cv`/`idpessoa_int`), a resolver no primeiro teste.
- Pagamento do ato (boleto, Pix, link): desenho e plano à parte.
