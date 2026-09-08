# Lançamento manual das parcelas de entrada

**Data:** 08/09/2026
**Estado:** desenho aprovado, implementação pendente

## Problema

A distribuição automática do pró-soluto foi removida a pedido do setor comercial:
quem monta o parcelamento da entrada é o corretor, caso a caso. A remoção
funcionou, mas deixou a tela sem um jeito de lançar as parcelas.

### O corretor não alcança a maioria dos meses

A tabela de fluxo esconde linhas vazias
(`CalculationsStep.tsx`, filtro `visibleRows`): uma linha só aparece se tiver
pró-soluto, taxa de obra ou prestação de financiamento maior que zero.

Com o pró-soluto nascendo zerado, **só aparecem os meses que já têm encargo
automático**. Um mês sem taxa de obra não existe na tela, e não há onde clicar
para lançar a parcela de entrada daquele mês.

### Excluir uma linha desalinha o cronograma de obra

`useManualFlowEditor.deleteRow` remove a linha e renumera as restantes
(`month: idx + 1`). Apagar o mês 5 faz a taxa de obra do mês 6 passar a valer
como mês 5, e assim por diante — o cronograma inteiro descola do calendário
real, silenciosamente.

O defeito é anterior a esta mudança, mas fica mais alcançável agora que excluir
linha é a única ferramenta de edição disponível.

### O campo de prazo não gera mais nada

`entry_term_months` (slider em Parâmetros, máx. 52) sobrou como fatia
estatística: `displayFlow.slice(0, entry_term_months)` alimenta o
comprometimento médio e máximo, e o número vai para o PDF. Nada cria parcelas.

O slider diz 50 e a tabela não tem 50 parcelas. O campo e o fluxo estão
desconectados.

## Decisão central

A parcela de entrada deixa de ser **um campo que o corretor encontra** e passa a
ser **uma coisa que ele cria**.

A linha do mês existe porque o corretor lançou algo ali, ou porque o mês tem
encargo automático. Isso resolve o problema do filtro sem exibir dezenas de
linhas vazias: os meses aparecem conforme são preenchidos.

## As duas ações de lançamento

| Ação | Entradas | Para quê |
|---|---|---|
| **Criar série** | valor, mês inicial, quantidade | O parcelamento base: "R$ 1.000 a partir do mês 1, 20 vezes" |
| **Adicionar parcela** | mês, valor | Os reforços pontuais |

O caso comum — mensalidade fixa mais um reforço — se monta em duas ações. Uma
parcela por vez exigiria vinte cliques para o mesmo resultado.

O seletor de mês oferece todo o horizonte do fluxo, não apenas os meses
visíveis; é o que permite lançar num mês que hoje não aparece.

### Série de valor constante

A série gera parcelas de valor igual. Um parcelamento com faixas diferentes
(10× R$ 500, depois 10× R$ 800) se monta com duas séries.

Construtor de faixas foi descartado por YAGNI: duas séries resolvem, e não se
sabe ainda se faixas múltiplas acontecem na prática.

### Conflito: substituir avisando

Série que cobre meses já preenchidos **substitui**, com o diálogo informando
antes quantos meses serão afetados.

Somar foi descartado: o valor final deixa de ser óbvio e erro de digitação passa
despercebido. Bloquear foi descartado: obrigaria a apagar antes de refazer um
parcelamento, que é justamente a operação mais frequente ao renegociar.

## Excluir vira limpar

A ação da linha passa a ser **limpar a parcela de entrada**, não excluir a
linha: zera a coluna Entrada e preserva a taxa de obra do mês.

A linha desaparece sozinha quando não sobra nada nela — o filtro de linhas
vazias, que era o problema, passa a trabalhar a favor.

Nenhuma operação renumera meses. O número do mês é a âncora entre a parcela e o
cronograma de obra; mexer nele corrompe a taxa de obra.

## As duas validações

**Saldo — bloqueia.** A soma das parcelas precisa fechar com o pró-soluto para
liberar o PDF. Regra já existente (`balanceSummary.isBalanced` →
`canExportPdf`), mantida.

**Prazo — apenas avisa.** Parcela além de `entry_term_months` acende alerta
dizendo quantos meses ultrapassaram, sem travar. O prazo deixa de gerar
parcelas e vira contrato de conferência.

Decisão deliberada: o prazo é referência comercial, não limite rígido; travar
impediria a exceção legítima e o corretor não teria como registrar o que já
negociou.

## Estrutura

**`src/lib/parcelasEntrada.ts`** (novo) — funções puras sobre o fluxo, sem
React:

| Função | Devolve |
|---|---|
| `criarSerie(flow, { valor, mesInicial, quantidade })` | novo fluxo + meses substituídos |
| `definirParcela(flow, mes, valor)` | novo fluxo |
| `removerParcela(flow, mes)` | novo fluxo, com a taxa de obra do mês preservada |
| `resumoEntrada(flow, prazo, proSolutoTotal)` | total lançado, saldo, último mês, meses além do prazo |

**`useManualFlowEditor`** passa a delegar a essas funções; perde `deleteRow` e
`addRow`, cujas semânticas atuais (renumerar, anexar ao fim) não servem mais.

**`CalculationsStep`** ganha a barra de ações acima da tabela — os dois botões
mais o resumo de lançamento — e troca a ação de linha.

A separação existe porque a regra de conflito e a integridade dos meses são
exatamente o que precisa de teste. `manualFlowEditor.test.ts` cobre hoje a cópia
inicial, a ressincronização dos encargos e o saldo — mas nada sobre `deleteRow`
e `addRow`, que é onde mora a renumeração de meses.

## Testes

- série gera a quantidade certa nos meses certos;
- substituição relata os meses afetados antes de aplicar;
- limpar parcela preserva a taxa de obra daquele mês;
- nenhuma operação altera o número de nenhum mês;
- aviso de prazo dispara no mês correto e não bloqueia;
- saldo fecha quando a soma das parcelas iguala o pró-soluto.

## Fora de escopo

- construtor de faixas com valores variáveis (duas séries resolvem);
- reintrodução de qualquer cálculo automático de distribuição;
- alteração da fórmula da taxa de obra ou do início do financiamento, que
  continuam automáticos e validados.
