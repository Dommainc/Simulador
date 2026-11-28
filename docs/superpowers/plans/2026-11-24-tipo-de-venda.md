# Plano de implementação: tipo de venda

Desenho: [2026-11-24-tipo-de-venda-design.md](../specs/2026-11-24-tipo-de-venda-design.md)

Regras gerais
- Teste primeiro, depois o código, uma tarefa por vez. Cada tarefa termina com `npx vitest run <arquivo>` verde.
- Nada de commit, push, deploy nem script de banco sem pedir. Não há migração nesta funcionalidade.
- O localhost usa o banco de produção: só salvar ou enviar simulação de teste com autorização.
- No fim: `npm test`, `npx tsc --noEmit` e `npm run lint`.

## Tarefa 1. Regras do tipo de venda (módulo puro)

Criar `src/lib/tiposDeVenda.ts` e `src/test/tiposDeVenda.test.ts`.

```ts
import type { WizardStep } from '@/types/proposal';

export type TipoVenda = 'normal' | 'futura' | 'direta';
export type PendenciaVenda = 'serasa' | 'bacen' | 'documentacao' | 'ir_futuro' | 'endividamento';

export const TIPOS_DE_VENDA: { valor: TipoVenda; rotulo: string; descricao: string }[] = [
  { valor: 'normal', rotulo: 'Venda Normal', descricao: 'O fluxo de venda atual, com financiamento.' },
  { valor: 'futura', rotulo: 'Venda Futura', descricao: 'O cliente tem pendências a resolver. A intenção leva um termo de ciência.' },
  { valor: 'direta', rotulo: 'Venda Direta', descricao: 'Sem financiamento, subsídio nem FGTS. Ato mínimo de 40%, o restante parcelado com a construtora.' },
];

export const PENDENCIAS: { valor: PendenciaVenda; rotulo: string }[] = [
  { valor: 'serasa', rotulo: 'Serasa' },
  { valor: 'bacen', rotulo: 'Bacen' },
  { valor: 'documentacao', rotulo: 'Atualização de documentação' },
  { valor: 'ir_futuro', rotulo: 'IR Futuro' },
  { valor: 'endividamento', rotulo: 'Endividamento' },
];

export const PERCENTUAL_ATO_DIRETA = 0.4;

/** Simulação antiga, sem o campo, é Venda Normal. */
export function tipoDaSimulacao(params?: { tipo_venda?: TipoVenda } | null): TipoVenda {
  const t = params?.tipo_venda;
  return t === 'futura' || t === 'direta' ? t : 'normal';
}

export function rotuloDoTipo(tipo: TipoVenda): string {
  return TIPOS_DE_VENDA.find((t) => t.valor === tipo)!.rotulo;
}

/** Venda Direta não tem Carta de Aprovação. */
export function etapasDoTipo(tipo: TipoVenda, todas: WizardStep[]): WizardStep[] {
  return tipo === 'direta' ? todas.filter((e) => e !== 'approval') : todas;
}

/** 40% do valor de venda, arredondado PARA CIMA em centavos (nunca abaixo de 40%). */
export function atoMinimoDireta(valorVenda: number): number {
  if (!(valorVenda > 0)) return 0;
  return Math.ceil(valorVenda * PERCENTUAL_ATO_DIRETA * 100 - 1e-6) / 100;
}

export function validarEscolhaTipo(tipo: TipoVenda, pendencias: PendenciaVenda[]): string | null {
  if (tipo === 'futura' && pendencias.length === 0) return 'Marque ao menos uma pendência do cliente.';
  return null;
}

export function validarAtoDireta(ato: number, valorVenda: number): string | null {
  const minimo = atoMinimoDireta(valorVenda);
  return ato + 1e-9 < minimo ? `O ato mínimo da Venda Direta é 40% do valor de venda.` : null;
}
```

Testes (`tiposDeVenda.test.ts`):
- `tipoDaSimulacao(undefined)`, `({})` e `({tipo_venda:'x' as any})` devolvem `'normal'`; `'futura'` e `'direta'` passam.
- `etapasDoTipo('direta', todas)` não contém `'approval'` e tem 6 itens; `'normal'` e `'futura'` têm 7.
- `atoMinimoDireta(250000) === 100000`; `atoMinimoDireta(333333.33) === 133333.34`; `atoMinimoDireta(0) === 0`.
- `validarEscolhaTipo('futura', [])` devolve mensagem; com uma pendência devolve `null`; `'normal'` e `'direta'` com lista vazia devolvem `null`.
- `validarAtoDireta(99999.99, 250000)` devolve mensagem; `(100000, 250000)` devolve `null`.

## Tarefa 2. Texto do termo da Venda Futura (módulo puro)

Criar `src/lib/termoVendaFutura.ts` e `src/test/termoVendaFutura.test.ts`.

- `montarTermoVendaFutura({ clientes: {nome, cpf}[], empreendimento, bloco, unidade, pendencias }): { titulo: string; abertura: string; clausulas: { titulo: string; texto: string }[] }`.
- Texto das cláusulas 1 a 9 como no rascunho do desenho. A cláusula 2 gera um item por pendência marcada, na ordem de `PENDENCIAS`. Constante `PRAZO_REGULARIZACAO_DIAS = 60` usada na cláusula 3.
- Testes:
  - o termo com `['serasa']` cita Serasa e não cita Bacen, IR Futuro nem Endividamento;
  - com as cinco pendências cita as cinco;
  - a abertura traz nome, CPF, empreendimento, bloco e unidade;
  - a cláusula 3 cita "60 dias corridos";
  - há exatamente 9 cláusulas e a cláusula de consulta cadastral cita a LGPD.

## Tarefa 3. Tipos e etapas dinâmicas

Arquivos: `src/types/proposal.ts`, `src/contexts/ProposalContext.tsx`, `src/components/wizard/WizardStepper.tsx`, `src/components/wizard/ResumoAoVivo.tsx`, `src/components/wizard/ProposalWizard.tsx`.

1. `SimulationParams` ganha `tipo_venda?: TipoVenda` e `pendencias_venda?: PendenciaVenda[]`. `modalidade` continua aceitando `'Venda Direta'` (simulações antigas e Venda Direta nova).
2. `ProposalContext`: `stepOrder` deixa de ser constante. `nextStep` e `prevStep` usam `etapasDoTipo(tipoDaSimulacao(state.proposal.simulation_params), stepOrder)`.
3. `WizardStepper` e `ResumoAoVivo`: trocar `WIZARD_STEPS` por uma lista filtrada e renumerada pelo tipo (função `passosDoTipo` em `tiposDeVenda.ts`, que devolve `{key,label,number}[]`). O `grid-cols-7` do stepper vira `style={{ gridTemplateColumns: \`repeat(${passos.length}, minmax(0, 1fr))\` }}`.
4. `ProposalWizard.tsx`: na simulação carregada (linha do `setCompletedSteps`), filtrar `'approval'` quando o tipo for direta.
5. Teste (`tiposDeVenda.test.ts`, bloco de inspeção de fonte): `passosDoTipo('direta')` renumera de 1 a 6, sem Carta de Aprovação.

## Tarefa 4. Diálogo de escolha do tipo

Arquivos: novo `src/components/wizard/EscolhaTipoVendaDialog.tsx`; `src/components/wizard/ProposalWizard.tsx`.

- O diálogo vive no assistente, para valer nos dois caminhos (Nova simulação e Mapa, que já convergem em `WizardContent`). O `UnidadeModal` não muda; a unidade escolhida continua chegando por `loadSimulation._fromMapa`.
- Condição para abrir: simulação nova, isto é, sem `simulationId` e (sem `loadSimulation` ou com `_fromMapa`) e sem `tipo_venda` no estado. Rascunho recuperado, simulação salva e duplicada já trazem o tipo ou valem como Normal e não abrem.
- Conteúdo: três cartões de `TIPOS_DE_VENDA`; ao escolher Venda Futura, mostrar as cinco caixas de `PENDENCIAS`. Botão Continuar usa `validarEscolhaTipo`. Cancelar volta para `/dashboard` (ou para o Mapa, se veio dele).
- Ao confirmar: `UPDATE_SIMULATION_PARAMS` com `tipo_venda`, `pendencias_venda` (só na Futura) e, na Direta, `modalidade: 'Venda Direta'`.
- O diálogo bloqueia o assistente até a escolha (sem fechar por clique fora).

## Tarefa 5. Parâmetros (Venda Direta)

Arquivo: `src/components/wizard/steps/SimulationStep.tsx`; validação em `ProposalWizard.tsx` (`validateStep`).

- Na Direta, ocultar os blocos Financiamento, Subsídio, FGTS (linhas 115 a 132), Fiador (187 a 231) e o seletor de Modalidade (233 a 248).
- Na Normal e Futura, tirar a opção "Venda Direta" do seletor de modalidade.
- Ato na Direta: se `entry_ato` for 0, preencher uma vez com `atoMinimoDireta(saleValue)`; texto de ajuda "Mínimo: 40% do valor de venda (R$ ...)".
- `validateStep` (etapa `simulation`): na Direta usar `validarAtoDireta` no lugar do mínimo de R$ 1.000, não exigir Modalidade nem Fiador.
- Teste: inspeção de fonte confirmando que `validateStep` chama `validarAtoDireta` e que a lista de modalidades não tem mais `Venda Direta`.

## Tarefa 6. Cálculos e Resumo

Arquivos: `src/components/wizard/steps/CalculationsStep.tsx`, `src/components/wizard/steps/SummaryStep.tsx`, `src/components/wizard/ResumoAoVivo.tsx`.

- Teste de cálculo (em `tiposDeVenda.test.ts` ou arquivo próprio): com financiamento, subsídio, FGTS e primeira prestação em zero, `calculateProSolutoSummary` devolve `proSolutoReal = venda − desconto + documentação − ato`, e `generateIncomeBasedProSolutoFlow` devolve `constructionFee` e `financingInstallment` zerados em todos os meses.
- Na Direta, ocultar em `CalculationsStep`: o cartão "Comprometimento de Renda" (por volta da linha 375), a coluna Comprometimento do cabeçalho (308 e 537), a linha Financiamento (419) e os alertas `isOverLimit` (211).
- `SummaryStep`: a linha que hoje mostra o pró-soluto passa a se chamar "Saldo parcelado com a construtora" na Direta. Passar `tipoVenda` e `pendencias` ao PDF (linha 155).
- `ResumoAoVivo`: na Direta, esconder as linhas de financiamento, subsídio e FGTS.
- `CalculationsStep` (linha 237) também passa `tipoVenda` e `pendencias` ao PDF.

## Tarefa 7. PDF

Arquivo: `src/lib/pdfGenerator.ts`; testes em `src/test/pdfTipoVenda.test.ts` (inspeção de fonte e, se viável, geração com jsPDF em memória).

1. `PdfData` ganha `tipoVenda?: TipoVenda` e `pendencias?: PendenciaVenda[]`. Resolver como a modalidade (linha 333): `data.tipoVenda ?? data.simulation_params?.tipo_venda`, e `pendencias` de `simulation_params.pendencias_venda`. Assim a prévia de Aprovações (que passa `dados_completos` cru) funciona sem mudança.
2. `renderCover`:
   - subtítulo "Venda Direta — Simulação de Fluxo de Pagamento" na Direta;
   - cartão "Dados do Imóvel" ganha o tipo de venda;
   - na Direta, omitir o cartão "Limites de Comprometimento" e as linhas Banco, Sistema de Amortização, (−) Financiamento, (−) Subsídio e (−) FGTS do Resumo Financeiro; o total passa a "SALDO PARCELADO COM A CONSTRUTORA" e o rodapé a "Prazo do parcelamento: X meses | Prazo da Obra: Y meses". Reajustar `baselines` e `finH`.
3. `renderFlow` (linhas 406 a 421): na Direta, colunas Mês, Data, Parcela, Total e Obs.
4. `renderSteps`: etapa 5 da Direta fala de parcelas com a construtora; etapa 1 sem "aprovação de crédito".
5. `renderObservacoes`: na Direta, trocar os itens d, e e f por itens de pagamento direto, sem financiamento, subsídio ou FGTS, com ato mínimo de 40% e parcelas conforme o fluxo, remetendo ao contrato definitivo.
6. Nova `renderTermoVendaFutura(doc, data, a)`, chamada depois de `renderObservacoes` quando `tipoVenda === 'futura'`: título, abertura, cláusulas de `montarTermoVendaFutura`, e uma linha de assinatura com nome, CPF, local e data por proponente. Quebrar de página se passar de `CONTENT_BOTTOM`.
7. Callers que montam `PdfData` e precisam passar `tipoVenda` e `pendencias`: `SummaryStep.tsx:155`, `CalculationsStep.tsx:237`, `MeusRegistros.tsx:334` (dados montados na linha 318), `GerenteMeuTime.tsx:150`, `admin/AdminSimulacoes.tsx:241`. `Aprovacoes.tsx:143` já passa `dados_completos` cru.
8. Testes:
   - o PDF da Direta não contém `Financiamento`, `Subsídio`, `FGTS`, `Banco` nem `Comprometimento` nas funções da Direta (inspeção de fonte do ramo);
   - o PDF da Futura chama `renderTermoVendaFutura`;
   - Normal inalterado (a ordem de chamadas continua a mesma).

## Tarefa 8. Meus registros

Arquivo: `src/pages/MeusRegistros.tsx` (e `diffSimulacao.ts` para o histórico).

- `COLUNAS_DA_LISTA` ganha `tipo_venda:dados_completos->simulation_params->>tipo_venda`; `registroDaLista` mapeia com `tipoDaSimulacao`.
- Etiqueta do tipo ao lado da modalidade, e Normal não mostra etiqueta para não poluir a lista.
- `diffSimulacao.ts`: incluir `tipo_venda` no rótulo "Tipo de venda" e `pendencias_venda` em "Pendências".
- Duplicar (`src/lib/duplicarSimulacao.ts`): manter `tipo_venda` e `pendencias_venda` (teste em `duplicarSimulacao.test.ts`).

## Tarefa 9. Verificação final

1. `npm test`, `npx tsc --noEmit`, `npm run lint` verdes.
2. Teste manual no localhost, com o usuário logado: os três tipos pelo botão Nova simulação e pelo Mapa; PDF de cada tipo (Futura com uma e com várias pendências); Venda Direta até o Resumo. Salvar e enviar só com autorização, com nome de cliente de teste.
3. Conferir que simulações antigas abrem como Normal e que a lista de modalidades não tem mais "Venda Direta".
4. Perguntar ao usuário antes de commitar.

## Pontos em aberto que afetam o código

- `PRAZO_REGULARIZACAO_DIAS` (60) e o texto de IR Futuro: ficam em constantes fáceis de trocar em `termoVendaFutura.ts`.
- O texto do termo passa pelo jurídico da Domma antes de uso com clientes.
