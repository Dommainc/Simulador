# Tipo de venda: Normal, Futura e Direta

Data: 2026-11-24. Estado: desenho aprovado em conversa, aguardando revisão do documento.

## Objetivo

Ao iniciar uma simulação, o corretor escolhe o **tipo de venda**. O mesmo diálogo vale para os dois caminhos de entrada: o botão Nova simulação e o Mapa de disponibilidade (caixa da unidade).

| Tipo | O que muda |
|---|---|
| Venda Normal | Nada. É o fluxo atual. |
| Venda Futura | Mesmo fluxo da Normal. O corretor marca as pendências do cliente e o PDF da intenção ganha o Termo de Ciência e Assunção de Risco. |
| Venda Direta | Fluxo próprio, sem financiamento, subsídio, FGTS nem análise de crédito. Ato mínimo de 40% do valor de venda final (depois do desconto); o restante é parcelado com a construtora. Intenção adaptada. |

## 1. Escolha do tipo

- Diálogo "Tipo de venda" com três cartões, aberto antes da primeira etapa do assistente.
  - Nova simulação: abre ao entrar no assistente vazio.
  - Mapa: abre ao iniciar a simulação na caixa da unidade (`UnidadeModal`). A unidade escolhida continua pré-preenchida.
- Venda Futura: o mesmo diálogo pede as pendências (Serasa, Bacen, Atualização de documentação, IR Futuro, Endividamento). É obrigatório marcar ao menos uma.
- Gravação: `simulation_params.tipo_venda` (`'normal' | 'futura' | 'direta'`) e `simulation_params.pendencias_venda_futura` (lista). Ficam no JSON já gravado em `dados_completos`. **Não há migração de banco.**
- Simulação antiga, sem `tipo_venda`, vale como `normal`.
- O tipo fica travado depois de escolhido. Para mudar, o corretor começa outra simulação.
- Duplicar mantém o tipo e as pendências da original. O rascunho recuperado também.
- Modalidade: "Venda Direta" sai da lista de modalidades (MCMV, SBPE). Na Venda Direta a modalidade é gravada automaticamente como "Venda Direta", então PDF e listas que leem `modalidade` seguem funcionando.
- Meus registros mostra o tipo como etiqueta ao lado da modalidade.

## 2. Fluxo da Venda Direta

- Seis etapas: Clientes, Intermediadores, Imóvel, Parâmetros, Cálculos, Resumo. A Carta de Aprovação não existe. O indicador de etapas, os botões Voltar/Avançar e a barra de progresso dependem do tipo (hoje `WIZARD_STEPS` e `stepOrder` são fixos).
- As validações da Carta de Aprovação não rodam. Os valores de financiamento, subsídio, FGTS e primeira prestação ficam zerados.
- Parâmetros:
  - Somem Financiamento, Subsídio, FGTS e o seletor de Modalidade.
  - **Ato mínimo = 40% do valor de venda final** (valor de venda menos o desconto; decisão revista em 2026-11-25). Substitui o mínimo de R$ 1.000. O campo vem preenchido com 40% e pode ser aumentado. Avançar bloqueia abaixo disso.
  - Desconto e Documentação (5% da avaliação) continuam como hoje.
  - Suposição: o Fiador não aparece (só serve ao teto de renda do financiamento).
- Cálculos:
  - O motor atual (`calcularProSoluto`, `generateIncomeBasedProSolutoFlow`) não muda. Com financiamento, subsídio, FGTS e primeira prestação em zero, a taxa de obra e a prestação do financiamento ficam em zero e o pró-soluto vira o saldo depois do ato.
  - O corretor lança as parcelas no editor manual atual e o saldo precisa fechar.
  - Suposição: os alertas e colunas de comprometimento de renda (30% ou 35%) não aparecem, porque não há análise de crédito.
- Aprovação: a simulação segue o envio atual para a fila de Aprovações, com os mesmos status e permissões.

## 3. PDF da intenção

Arquivo: `src/lib/pdfGenerator.ts`. `PdfData` ganha `tipoVenda` e `pendencias`. A prévia da tela de Aprovações lê o tipo de `simulation_params`, como já faz com a modalidade.

- **Normal:** sem mudança.
- **Futura:** PDF da Normal, mais o tipo de venda no cartão "Dados do Imóvel" e uma página final de Termo de Ciência e Assunção de Risco, com linha de assinatura, nome, CPF, local e data para cada proponente. O termo cita só as pendências marcadas.
- **Direta:**
  - Capa com "Venda Direta" no título.
  - Saem os cartões Limites de Comprometimento e as linhas Banco, Sistema de Amortização, Financiamento, Subsídio e FGTS.
  - O Resumo Financeiro mostra valor de venda, desconto, ato mínimo de 40%, documentação e "Saldo parcelado com a construtora".
  - A tabela do fluxo perde as colunas Taxa de Obra e Comprometimento.
  - Em "Informações importantes", a etapa 5 passa a falar de parcelas com a construtora.
  - Em Observações, os itens sobre taxa de obra e crédito imobiliário são trocados por itens sobre pagamento direto, sem financiamento, subsídio ou FGTS.
  - As páginas de prazos de obra e de desistência não mudam.
- `docxGenerator.ts` não é usado em lugar nenhum e fica fora do escopo.

### Rascunho do termo da Venda Futura

Rascunho para revisão do jurídico da Domma. Não é parecer jurídico.

Abertura: "O(A) PROPONENTE COMPRADOR(A) [nome], CPF [número] (e demais proponentes), referente à unidade [bloco/unidade] do empreendimento [nome], DECLARA, para todos os fins de direito, que:"

1. **Natureza.** A proposta foi formalizada na modalidade Venda Futura porque existem, na data de emissão, pendências de responsabilidade exclusiva do proponente, descritas abaixo, que podem impedir ou condicionar a aprovação de crédito, a formalização do contrato ou o repasse.
2. **Pendências declaradas** (cláusula própria para cada pendência marcada):
   - Serasa: declara ter restrição cadastral em órgão de proteção ao crédito e se compromete a regularizá-la e comprovar a regularização.
   - Bacen: declara apontamento no Sistema de Informações de Crédito do Banco Central (SCR) e se compromete a regularizá-lo.
   - Atualização de documentação: declara ter documentos pessoais, de renda, de estado civil ou de endereço desatualizados ou incompletos e se compromete a atualizá-los.
   - IR Futuro: declara que ainda não possui declaração de Imposto de Renda que comprove a renda informada e se compromete a apresentá-la. (Interpretação a confirmar.)
   - Endividamento: declara nível de endividamento que pode reduzir ou impedir a aprovação de crédito.
3. **Regularização.** Prazo de 60 dias corridos, contados da assinatura, com entrega do comprovante à incorporadora. (Prazo sugerido, a confirmar.)
4. **Sem garantia de crédito.** A reserva da unidade não garante a aprovação de crédito, e a incorporadora não responde por negativa decorrente das pendências.
5. **Descumprimento.** Aplica-se o que prevê o contrato definitivo e a Lei 13.786/18, sem penalidade nova criada pelo termo.
6. **Condições revistas.** Valores, fluxo e disponibilidade da unidade podem mudar se a regularização atrasar.
7. **Consulta cadastral.** O proponente autoriza, de forma expressa e para essa finalidade, a consulta à situação cadastral no Serasa e no SCR, nos termos da LGPD.
8. **Veracidade.** As declarações são verdadeiras. Omissão ou informação falsa é de responsabilidade do proponente.
9. **Natureza preliminar.** O documento não é promessa de compra e venda.

## 4. Testes

Regras em módulo novo `src/lib/tiposDeVenda.ts`, com testes Vitest:

- etapas por tipo (Direta sem Carta de Aprovação; as outras com sete etapas);
- simulação antiga sem `tipo_venda` vale como Normal;
- ato mínimo de 40% do valor de venda final (depois do desconto), com arredondamento em centavos e bloqueio abaixo disso;
- Venda Futura exige ao menos uma pendência;
- o termo cita só as pendências marcadas;
- cálculo da Venda Direta: pró-soluto = venda − desconto + documentação − ato, com taxa de obra e prestação em zero;
- PDF da Venda Direta sem Financiamento, Subsídio, FGTS, Banco e Comprometimento;
- PDF da Venda Futura com a página do termo;
- a lista de modalidades não oferece mais "Venda Direta".

Regressão: `npm test`, `tsc` e `lint` passam.

Teste manual no localhost, logado: os três tipos pelos dois caminhos, o PDF de cada tipo (inclusive o termo com e sem várias pendências) e a Venda Direta até o Resumo. O localhost usa o banco de produção; só salvar ou enviar com autorização e com nomes de teste fáceis de apagar.

## Ordem prevista

Módulo de regras, etapas e contexto, diálogo de escolha nos dois caminhos, Parâmetros, Cálculos e Resumo, PDF, etiqueta em Meus registros.

## Pontos em aberto

- Prazo de regularização da Venda Futura (60 dias sugeridos).
- Significado de "IR Futuro" no termo.
- Revisão jurídica do texto do termo.
- Fiador e comprometimento de renda ocultos na Venda Direta (suposições aprovadas no desenho).

