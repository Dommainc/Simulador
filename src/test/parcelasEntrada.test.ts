import { describe, it, expect } from 'vitest';
import {
  criarSerie,
  conflitosDaSerie,
  definirParcela,
  removerParcela,
  limparTodasParcelas,
  resumoEntrada,
  ultimoMesComEntrada,
  linhasVisiveis,
  entradaDoMes,
  taxaObraDoMes,
} from '@/lib/parcelasEntrada';
import type { ManualFlowRow } from '@/hooks/useManualFlowEditor';

const RENDA = 10000;

/** Fluxo de N meses; alguns com taxa de obra, para provar que ela sobrevive. */
function fluxo(meses: number, taxaObraPorMes: Record<number, number> = {}): ManualFlowRow[] {
  return Array.from({ length: meses }, (_, i) => {
    const month = i + 1;
    const constructionFee = taxaObraPorMes[month] ?? 0;
    return {
      month,
      date: `2026-${String((month % 12) + 1).padStart(2, '0')}-15`,
      evolutionPercentage: 0,
      proSolutoPayment: 0,
      constructionFee,
      total: constructionFee,
      incomeCommitmentPercentage: 0,
      isConstructionFeeOverLimit: false,
      manualProSoluto: 0,
      manualConstructionFee: constructionFee,
      manualNotes: '',
    };
  });
}

const entradaDo = (f: ManualFlowRow[], mes: number) =>
  f.find((r) => r.month === mes)?.manualProSoluto ?? 0;

describe('criarSerie', () => {
  it('gera a quantidade pedida a partir do mês inicial', () => {
    const { fluxo: novo } = criarSerie(fluxo(24), { valor: 1000, mesInicial: 3, quantidade: 5 }, RENDA);

    expect(entradaDo(novo, 2)).toBe(0);
    for (const mes of [3, 4, 5, 6, 7]) expect(entradaDo(novo, mes)).toBe(1000);
    expect(entradaDo(novo, 8)).toBe(0);
  });

  it('relata os meses que já tinham parcela antes de substituir', () => {
    const comParcelas = definirParcela(definirParcela(fluxo(12), 4, 500, RENDA), 5, 700, RENDA);

    const conflitos = conflitosDaSerie(comParcelas, { mesInicial: 3, quantidade: 4 });
    expect(conflitos).toEqual([4, 5]);

    const { mesesSubstituidos, fluxo: novo } = criarSerie(
      comParcelas, { valor: 900, mesInicial: 3, quantidade: 4 }, RENDA
    );
    expect(mesesSubstituidos).toEqual([4, 5]);
    // Substitui, não soma: 900, e não 500+900.
    expect(entradaDo(novo, 4)).toBe(900);
  });

  it('avisa quando a série passa do fim do fluxo', () => {
    const { mesesForaDoHorizonte } = criarSerie(
      fluxo(10), { valor: 100, mesInicial: 9, quantidade: 4 }, RENDA
    );
    expect(mesesForaDoHorizonte).toEqual([11, 12]);
  });

  it('não altera o número de nenhum mês', () => {
    const original = fluxo(20);
    const { fluxo: novo } = criarSerie(original, { valor: 100, mesInicial: 1, quantidade: 20 }, RENDA);
    expect(novo.map((r) => r.month)).toEqual(original.map((r) => r.month));
  });

  it('preserva a taxa de obra dos meses cobertos', () => {
    const { fluxo: novo } = criarSerie(
      fluxo(12, { 5: 350 }), { valor: 1000, mesInicial: 1, quantidade: 12 }, RENDA
    );
    const mes5 = novo.find((r) => r.month === 5)!;
    expect(mes5.manualConstructionFee).toBe(350);
    expect(mes5.total).toBe(1350);
  });
});

describe('removerParcela', () => {
  it('zera a entrada mas mantém a linha e a taxa de obra do mês', () => {
    const comParcela = definirParcela(fluxo(12, { 6: 400 }), 6, 1000, RENDA);
    const novo = removerParcela(comParcela, 6, RENDA);

    const mes6 = novo.find((r) => r.month === 6);
    expect(mes6).toBeDefined();
    expect(mes6!.manualProSoluto).toBe(0);
    expect(mes6!.manualConstructionFee).toBe(400);
    expect(mes6!.total).toBe(400);
  });

  it('não renumera os meses seguintes — o bug do deleteRow antigo', () => {
    // A taxa de obra do mês 7 precisa continuar no mês 7. Renumerar fazia ela
    // virar mês 6 e descolar o cronograma do calendário real.
    const f = definirParcela(fluxo(12, { 7: 300 }), 5, 800, RENDA);
    const novo = removerParcela(f, 5, RENDA);

    expect(novo.map((r) => r.month)).toEqual(f.map((r) => r.month));
    expect(novo.find((r) => r.month === 7)!.manualConstructionFee).toBe(300);
  });
});

describe('limparTodasParcelas', () => {
  it('zera as entradas e mantém os encargos automáticos', () => {
    const f = criarSerie(fluxo(12, { 3: 200 }), { valor: 500, mesInicial: 1, quantidade: 12 }, RENDA).fluxo;
    const novo = limparTodasParcelas(f, RENDA);

    expect(novo.every((r) => r.manualProSoluto === 0)).toBe(true);
    expect(novo.find((r) => r.month === 3)!.manualConstructionFee).toBe(200);
  });
});

describe('resumoEntrada', () => {
  it('fecha quando a soma das parcelas iguala o pró-soluto', () => {
    const f = criarSerie(fluxo(24), { valor: 1000, mesInicial: 1, quantidade: 10 }, RENDA).fluxo;
    const resumo = resumoEntrada(f, 10000);

    expect(resumo.totalLancado).toBe(10000);
    expect(resumo.saldo).toBe(0);
    expect(resumo.fechou).toBe(true);
    expect(resumo.quantidadeParcelas).toBe(10);
    expect(resumo.ultimoMes).toBe(10);
  });

  it('acusa saldo em aberto', () => {
    const f = criarSerie(fluxo(24), { valor: 1000, mesInicial: 1, quantidade: 6 }, RENDA).fluxo;
    const resumo = resumoEntrada(f, 10000);

    expect(resumo.saldo).toBe(4000);
    expect(resumo.fechou).toBe(false);
  });

  it('não conta meses zerados como parcela', () => {
    const resumo = resumoEntrada(fluxo(12, { 4: 250 }), 5000);
    expect(resumo.quantidadeParcelas).toBe(0);
    expect(resumo.primeiroMes).toBeNull();
    expect(resumo.ultimoMes).toBeNull();
  });

  it('aponta o primeiro mês lançado — usado para conferir se a entrada antecede a taxa de obra', () => {
    const f = criarSerie(fluxo(24), { valor: 500, mesInicial: 3, quantidade: 4 }, RENDA).fluxo;
    const resumo = resumoEntrada(f, 2000);
    expect(resumo.primeiroMes).toBe(3);
    expect(resumo.ultimoMes).toBe(6);
  });
});

describe('ultimoMesComEntrada', () => {
  // Usado pelo PDF e pelo DOCX para imprimir o prazo real — não existe mais um
  // valor configurado, então o documento mostra o que foi de fato lançado.
  it('acha o mês da última parcela num fluxo já resolvido', () => {
    const f = criarSerie(fluxo(24), { valor: 800, mesInicial: 1, quantidade: 15 }, RENDA).fluxo
      .map((r) => ({ ...r, proSolutoPayment: r.manualProSoluto ?? 0 }));

    expect(ultimoMesComEntrada(f)).toBe(15);
  });

  it('devolve null quando nenhuma parcela foi lançada', () => {
    expect(ultimoMesComEntrada(fluxo(12).map((r) => ({ ...r, proSolutoPayment: 0 })))).toBeNull();
  });
});

describe('linhasVisiveis', () => {
  it('mostra o mês 1 mesmo zerado, quando a taxa de obra só começa no mês 2', () => {
    // O bug relatado: o mês 1 (janela da entrada, antes de qualquer digitação)
    // sumia da tabela porque nada nele era > 0 ainda, e não sobrava nenhuma
    // linha onde o corretor pudesse lançar a entrada diretamente.
    const f = fluxo(12, { 2: 174.44, 3: 128.41 });
    const visiveis = linhasVisiveis(f, true);

    expect(visiveis.map((r) => r.month)).toContain(1);
    expect(visiveis[0].month).toBe(1);
  });

  it('esconde os meses vazios depois do último mês com encargo', () => {
    const f = fluxo(12, { 2: 100 });
    const visiveis = linhasVisiveis(f, true);

    // Só o mês 1 (janela da entrada) e o 2 (taxa de obra) — o 3 em diante está
    // vazio e não tem razão de aparecer.
    expect(visiveis.map((r) => r.month)).toEqual([1, 2]);
  });

  it('mantém visível qualquer mês em que o corretor já lançou entrada', () => {
    const f = definirParcela(fluxo(12, { 3: 100 }), 1, 500, RENDA);
    const visiveis = linhasVisiveis(f, true);

    expect(visiveis.map((r) => r.month)).toEqual([1, 2, 3]);
  });

  it('em modo automático, ignora manualProSoluto e olha só o valor calculado', () => {
    // definirParcela só grava em manualProSoluto — proSolutoPayment continua 0.
    const f = definirParcela(fluxo(12), 5, 999, RENDA);

    expect(linhasVisiveis(f, false).map((r) => r.month), 'modo automático não vê valor manual').toEqual([]);
    expect(linhasVisiveis(f, true).map((r) => r.month)).toContain(5);
  });

  it('considera a prestação de financiamento como encargo, não só entrada e taxa de obra', () => {
    const f = fluxo(12).map((r) => (r.month === 5 ? { ...r, financingInstallment: 1300 } : r));
    const visiveis = linhasVisiveis(f, true);
    expect(visiveis.map((r) => r.month)).toEqual([1, 2, 3, 4, 5]);
  });

  it('fluxo sem nenhum encargo em lugar algum não força nenhum mês a aparecer', () => {
    const f = fluxo(12);
    expect(linhasVisiveis(f, true)).toEqual([]);
  });
});

/**
 * Bug relatado: o gráfico "Evolução do Fluxo Mensal" não mostrava a barra de
 * Pró-Soluto conforme o corretor lançava parcelas de entrada na tabela abaixo
 * dele. Causa: o gráfico lia `row.proSolutoPayment` (sempre 0 — não existe mais
 * distribuição automática), enquanto a tabela já lia `manualProSoluto` com
 * fallback. `entradaDoMes`/`taxaObraDoMes` são a leitura única agora
 * compartilhada pela tabela e pelo gráfico — exatamente para essa divergência
 * não se repetir num terceiro lugar.
 */
describe('entradaDoMes / taxaObraDoMes — leitura única do valor exibido', () => {
  it('entradaDoMes usa o valor digitado (manualProSoluto) quando presente', () => {
    const f = definirParcela(fluxo(12), 3, 850, RENDA);
    const linha = f.find((r) => r.month === 3)!;
    expect(entradaDoMes(linha)).toBe(850);
  });

  it('entradaDoMes cai no valor calculado quando não há nada digitado', () => {
    const linha = fluxo(12)[0];
    linha.manualProSoluto = undefined;
    expect(entradaDoMes(linha)).toBe(linha.proSolutoPayment);
  });

  it('taxaObraDoMes usa a prestação de financiamento no mês em que ela assume, não a taxa de obra', () => {
    const linha: ManualFlowRow = {
      ...fluxo(1, { 1: 0 })[0],
      isFinancingInstallmentMonth: true,
      financingInstallment: 1315,
      constructionFee: 0,
    };
    expect(taxaObraDoMes(linha)).toBe(1315);
  });

  it('taxaObraDoMes usa a taxa de obra digitada (manualConstructionFee) fora do financiamento', () => {
    const linha: ManualFlowRow = { ...fluxo(1, { 1: 500 })[0], manualConstructionFee: 620 };
    expect(taxaObraDoMes(linha)).toBe(620);
  });
});
