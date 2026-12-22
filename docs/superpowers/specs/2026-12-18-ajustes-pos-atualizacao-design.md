# Ajustes pedidos pelos usuários após a atualização — design

Data: 18/12/2026. Árvore de trabalho: `release-quinta` (branch `release/quinta`). Tudo é feito e testado no local primeiro; commit, push, migração em produção e mudança de configuração em produção só com OK explícito.

São 13 ajustes em 4 pacotes, entregues nesta ordem (o 4 depende do 3).

---

## Pacote 1 — Simulação e PDFs

### 1.1 Providência e prazo-limite (Venda Futura)
- Onde as pendências da Venda Futura são marcadas, cada pendência marcada ganha:
  - "Providência necessária" (texto, até 200 caracteres);
  - "Prazo-limite" (data).
- Guardado em `simulation_params.pendencias_detalhe` (junto de `pendencias_venda`, dentro de `dados_completos`): `{ [valorDaPendencia]: { providencia: string, prazo: 'AAAA-MM-DD' | '' } }`. Sem migração.
- `montarTermoVendaFutura` recebe o detalhe e preenche `providencia` e `prazo` (data no formato DD/MM/AAAA) de cada linha. Pendência sem detalhe sai em branco, como hoje.
- Opcional: não bloqueia salvar nem enviar.
- Desmarcar uma pendência apaga o detalhe dela.

### 1.2 Intermediadores travados pelo perfil
- Corretor (escopo "próprias"): `corretor_name` = nome do próprio usuário e `corretor_user_id` = o próprio id, travados. Vale com ou sem pré-cadastro.
- Gerente (escopo "time"): `manager_name` = nome do próprio usuário, travado. O campo Corretor continua com a lista do time.
- Pré-cadastro do CV, quando existir, continua tendo prioridade sobre esses valores (mesma regra de trava de hoje, `useCVCRMLock`).
- O campo do próprio papel sempre recebe o nome de quem está usando (corretor no Corretor, gerente no Gerente), mesmo numa simulação aberta de novo. Quem vê todas (aprovador, admin, diretoria) não tem nada preenchido nem travado.

### 1.3 Diretor escolhe o corretor numa lista
- Quem vê todas as simulações (`simulacoes.ver_todas` ou `gerenciar_todas`) recebe no campo Corretor uma lista com busca de todos os corretores ativos (não bloqueados). Inclui "Outro corretor (digitar o nome)", como na lista do gerente.
- O escolhido é gravado em `corretor_user_id` e passa a ver a simulação (regra já existente).

### 1.4 Imobiliária no PDF da intenção
- O cartão "Dados do Intermediador" ganha o campo "Imobiliária:" (`intermediary.imobiliaria_name`). Ele fica na segunda linha, ao lado de "CCA:", e a largura do CCA diminui.

### 1.5 HOUSE e IMOB no campo Imobiliária
- Migração `20261218_profiles_imobiliaria_cv.sql`: `profiles.cvcrm_imobiliaria_id` e `profiles.cvcrm_imobiliaria_nome` (text), preenchidos pela sincronização de corretores (`cv-crm-sync`). Funções de leitura: `imobiliaria_do_corretor`, `listar_imobiliarias_cv` e `listar_corretores` (esta última para a lista do diretor).
- HOUSE é a imobiliária MAD (definido pelo usuário), no código em `src/lib/canalImobiliaria.ts`: nome "MAD" ou que começa com "MAD ".
- O corretor vinculado à simulação define o canal:
  - HOUSE: o campo Imobiliária vem preenchido com a imobiliária dele e fica travado;
  - IMOB: o campo vira uma lista com busca das imobiliárias do CV, já sugerindo a do corretor quando for conhecida.
- A lista de imobiliárias são as dos corretores sincronizados do CV, com "Outra imobiliária (digitar o nome)".
- Sem a migração aplicada, o campo continua texto livre, como hoje.

### 1.6 Bloco e unidade só da lista do mapa
- A trava de quem vem do mapa (`fromMapa`) já estava em produção.
- O pedido, confirmado pelo usuário ("Nunca digitar à mão"): bloco e unidade nunca são digitados. Saem só da lista do mapa de disponibilidade. Sem mapa (carregando, erro, empreendimento fora do mapa ou sem unidade disponível), as listas ficam desabilitadas com o aviso do motivo.

### 1.7 Fluxo novo já com o máximo de parcelas
- Simulação nova: ao abrir a etapa de cálculos com a entrada ainda sem série mensal, cria-se uma série com N = `maxParcelasEntrada` do empreendimento (padrão `LIMITE_PADRAO_PARCELAS_ENTRADA` quando não houver).
- O valor de cada parcela é o saldo da entrada (depois do ato e das outras parcelas já lançadas) ÷ N, em centavos, com a sobra de arredondamento na última parcela.
- Simulação já salva ou duplicada não muda: a série só é criada em simulação nova (o assistente passa `simulacaoNova`), sem fluxo guardado e sem parcela lançada.

---

## Pacote 2 — Simulação rápida e Meus registros

### 2.1 Desconto na simulação rápida
- Campo "Desconto" (R$) com o mesmo limite da simulação completa (`MAX_DISCOUNT` = R$ 60.000). O valor final de venda e o fluxo passam a usar valor − desconto.

### 2.2 Baixar a simulação rápida
- Botão "Baixar PDF". Gera 1 página no mesmo visual da intenção: empreendimento, bloco, unidade, valor de venda, desconto, valor final, financiamento/subsídio quando houver, fluxo da entrada e data. Não tem dados de cliente nem nada salvo no banco.

### 2.3 Agrupar por cliente
- Botão "Agrupar por cliente" em Meus registros.
- Ligado: título com o nome e o CPF do primeiro cliente e, logo abaixo, as simulações dele, na ordem atual. Não há expandir/recolher.
- Chave do grupo: CPF (só dígitos); sem CPF, o nome normalizado.
- A escolha fica guardada no navegador (mesmo esquema de "Ocultar valores"). Filtros e busca continuam valendo.

---

## Pacote 3 — Andamento do cliente no CV

- Migração em `simulacoes`:
  - `cv_etapa` (text);
  - `cv_etapa_em` (timestamptz): data da etapa no CV;
  - `cv_idreserva` (int);
  - `cv_vendido_em` (timestamptz, nulo até a venda);
  - `cv_consultado_em` (timestamptz).
- Uma função no servidor lê, para cada simulação com pré-cadastro, a situação do pré-cadastro e da reserva ligada a ele no CV e grava esses campos. A etapa mostrada é a da reserva, quando houver; senão, a do pré-cadastro.
- "Vendido": a etapa (ou as etapas) que contam como venda ficam num parâmetro do painel admin, escolhido de uma lista das situações lidas do CV. Na primeira vez que uma simulação chega a uma dessas etapas, grava-se `cv_vendido_em` com a data da etapa.
- Quando atualiza:
  - ao abrir Meus registros, só para as simulações da tela cujo `cv_consultado_em` tem mais de 30 minutos (em segundo plano, sem travar a lista);
  - uma rotina diária para todas as simulações com pré-cadastro que não estão canceladas.
- Tela:
  - coluna "Etapa no CV" em Meus registros;
  - no detalhe da simulação, a etapa atual e a data.
- Falha de leitura no CV não apaga a última etapa conhecida.
- Antes de codificar: conferir no CV (só leitura) os campos de situação do pré-cadastro e da reserva, e o nome das etapas.

---

## Pacote 4 — Meta mensal por gerente

- Migração: tabela `metas_gerente` com `gerente_user_id`, `mes` (date, dia 1), `vgv_meta_centavos` (bigint), `qtd_meta` (int), quem gravou e quando. A chave única é gerente + mês. Só quem gerencia todas as simulações grava.
- Painel admin, aba "Metas": escolhe o mês e lança VGV e quantidade de cada gerente (`listar_gerentes`).
- Atingido no mês M de um gerente:
  - entram as simulações com `cv_vendido_em` dentro de M cujo corretor (vinculado, ou o autor) é do time do gerente (`gerente_do_corretor`);
  - cada pré-cadastro conta uma vez: vale a simulação que gerou a reserva no simulador e, se nenhuma gerou, a última aprovada;
  - VGV = valor de venda − desconto da simulação válida; quantidade = número de pré-cadastros vendidos.
- O cálculo fica numa função do banco (`metas_do_mes(mes)`) que devolve uma linha por gerente: meta e atingido de VGV e de quantidade, e o percentual.
- Quem vê:
  - o gerente vê a própria meta no Início (dois números: VGV e quantidade, meta x atingido, e a barra de percentual);
  - diretor e admin veem uma tabela com todos os gerentes no Início e na aba Metas.

---

## Testes
- Unitários (vitest) para:
  - termo com providência e prazo;
  - divisão da série máxima;
  - trava de intermediadores por perfil;
  - regra HOUSE/IMOB;
  - agrupamento por cliente;
  - escolha da simulação válida por pré-cadastro;
  - cálculo de meta x atingido;
  - leitura da etapa do CV (com respostas de exemplo).
- Telas: render dos campos novos e travas; conferência manual no local (5174) com usuários de teste de cada perfil.
- PDF: geração do PDF da intenção e do PDF da rápida sem erro, conferindo o texto extraído.

## Fora do escopo
- Mudar o texto jurídico do termo.
- Escrever qualquer coisa no CV (só leitura).
- Meta por corretor.
