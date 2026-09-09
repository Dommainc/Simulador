# Continuidade entre taxa de obra e financiamento

**Data:** 09/09/2026
**Estado:** desenho aprovado

## Problema

O fluxo de pagamento tem meses sem cobrança nenhuma entre o fim da taxa de obra
e o início da prestação de financiamento.

Reproduzido com dados de produção — simulação em 09/09/2026, empreendimento LIV
Primavera:

| Mês | Data | Evolução | Taxa de obra | Financiamento |
|---|---|---|---|---|
| 1 | out/2026 | 99,08% | — | — |
| 2 | nov/2026 | 99,97% | R$ 1.364 | — |
| 3 | dez/2026 | 100% | — | — |
| 4–7 | jan–abr/2027 | 100% | — | — |
| 8 | mai/2027 | 100% | — | R$ 1.315 |

Cinco meses em branco. A causa são duas regras que não se encontram:

- a taxa de obra só é cobrada com evolução **entre 0% e 100%, exclusivo**
  (`evolutionPercentage !== 100`);
- a prestação começa **um mês após o último mês a 100%** da curva cadastrada.

As curvas reais terminam com vários meses a 100% — cinco, tanto no LIV Primavera
quanto no Seleto Primavera. Esses meses caem fora das duas regras.

### Por que a regra do financiamento não resolve sozinha

O pedido inicial foi "o financiamento deve começar no mês seguinte ao último mês
que consta 100%". Essa regra **já é a que está no ar** — e é ela que produz o
gap: ela define quando a prestação começa, não o que acontece antes.

O que fecha o intervalo é a outra ponta.

## Decisão

**A taxa de obra deixa de parar nos 100% e passa a ser cobrada até o mês anterior
ao início da prestação.**

A fórmula não muda: `primeira prestação × (evolução ÷ 100) + 50`. A 100% ela vale
`primeira prestação + 50`.

A regra do financiamento fica intacta: um mês após o último 100% cadastrado.

Resultado no exemplo: taxa de obra do mês 2 ao 7, prestação do mês 8 em diante.
Nenhum mês vazio, e as duas cobranças nunca coexistem — a taxa encerra
exatamente onde a prestação começa.

Faz sentido comercial: o juro de obra é pago enquanto o banco carrega o
financiamento na fase de construção. Ele não para porque a obra bateu 100%; para
quando a amortização começa.

## Consequência de ordem no motor

Hoje `generateIncomeBasedProSolutoFlow` calcula as taxas na fase 1 e o mês do
financiamento na fase 2. Com a nova regra a taxa depende do mês do financiamento,
então a ordem se inverte:

| Fase | Antes | Depois |
|---|---|---|
| 1 | data, índice, evolução **e taxa** | data, índice, evolução |
| 2 | mês de início do financiamento | mês de início do financiamento |
| 3 | — | taxa de obra, já sabendo onde a prestação começa |

## Primeira parcela de entrada

Passa a ser sugerida sempre no **mês 1** — 30 dias após a data da simulação —
independente da curva. Antes era derivada do primeiro mês com taxa de obra, o
que coincide no caso comum mas diverge quando a obra ainda não começou.

O início da taxa de obra não muda: mês 2, 60 dias após a simulação.

Como o valor da entrada é manual (decisão do comercial, registrada em
`2026-09-08-parcelas-entrada-manuais-design.md`), o sistema não a lança sozinho.
Além do padrão, a barra avisa quando há parcelas lançadas mas nenhuma antes do
primeiro mês de taxa de obra — sem o aviso, "deve ter uma parcela antes" vira uma
sugestão que se ignora em silêncio.

## Impacto sobre simulações existentes

A mudança **aumenta o valor cobrado**: no exemplo, cinco meses que saíam R$ 0
passam a sair ~R$ 1.365.

O PDF reconstrói o fluxo a partir de `dados_completos`, então uma proposta antiga
reaberta pode mostrar números diferentes dos que o cliente viu. Congelar o fluxo
salvo em vez de recalcular resolveria isso, mas é mudança maior e fica fora deste
desenho.

## Testes

- nenhum mês entre a primeira taxa de obra e a última prestação fica sem cobrança;
- taxa de obra e prestação nunca coexistem no mesmo mês;
- a taxa a 100% vale `primeira prestação + 50`;
- a prestação começa um mês após o último 100% cadastrado;
- a entrada é sugerida no mês 1.

## Fora de escopo

- congelar o fluxo de simulações já salvas;
- limpar os meses de 100% sobrando nas curvas cadastradas;
- alterar o início da taxa de obra (mês 2), que está correto.
