import jsPDF from 'jspdf';
import { formatCurrency, formatDateFull } from '@/lib/calculations';
import {
  NAVY, GRAY, TEXT, WHITE, ZEBRA, BORDER, SUB_COVER,
  carregarAssetsPdf, registerFonts, pageChrome, fillRR, txt, fit, cardTitle, addFooter,
} from '@/lib/pdfGenerator';

/** Um mês do fluxo da simulação rápida, como a tela mostra. */
export interface LinhaFluxoRapido {
  month: number;
  date: string;
  entrada: number;
  /** Taxa de obra do mês, ou a prestação do financiamento depois da obra. */
  taxa: number;
  financiamento?: boolean;
}

/** Linha do PDF: um mês, ou uma faixa de meses seguidos com os mesmos valores. */
export interface LinhaPdfRapido {
  meses: string;
  datas: string;
  entrada: number;
  taxa: number;
  total: number;
  financiamento: boolean;
}

const centavos = (v: number) => Math.round(v * 100);
/** "2029-07-15" → "07/2029": a faixa de meses cabe na coluna estreita. */
const mesAno = (data: string) => {
  const m = /^(\d{4})-(\d{2})/.exec(data);
  return m ? `${m[2]}/${m[1]}` : formatDateFull(data);
};

/**
 * Agrupa meses seguidos com a mesma entrada e a mesma taxa ("1–12"), para o fluxo
 * caber em uma página. Meses sem entrada e sem taxa ficam de fora, como na tela.
 */
export function linhasDoPdfRapido(fluxo: LinhaFluxoRapido[]): LinhaPdfRapido[] {
  const visiveis = fluxo.filter((r) => centavos(r.entrada) > 0 || centavos(r.taxa) > 0);
  const saida: (LinhaPdfRapido & { de: LinhaFluxoRapido; ate: LinhaFluxoRapido })[] = [];
  for (const r of visiveis) {
    const ult = saida[saida.length - 1];
    if (
      ult &&
      r.month === ult.ate.month + 1 &&
      centavos(r.entrada) === centavos(ult.entrada) &&
      centavos(r.taxa) === centavos(ult.taxa) &&
      !!r.financiamento === ult.financiamento
    ) {
      ult.ate = r;
      continue;
    }
    saida.push({
      de: r, ate: r, meses: '', datas: '',
      entrada: r.entrada, taxa: r.taxa, total: r.entrada + r.taxa, financiamento: !!r.financiamento,
    });
  }
  return saida.map(({ de, ate, ...l }) => ({
    ...l,
    meses: de.month === ate.month ? String(de.month) : `${de.month}–${ate.month}`,
    datas: de.month === ate.month ? formatDateFull(de.date) : `${mesAno(de.date)} a ${mesAno(ate.date)}`,
  }));
}

export interface DadosPdfRapido {
  empreendimento: string;
  bloco?: string;
  unidade?: string;
  valorVenda: number;
  desconto: number;
  valorFinal: number;
  financiamento: number;
  subsidio: number;
  fgts: number;
  documentacao: number;
  ato: number;
  proSoluto: number;
  renda: number;
  tetoMensal: number;
  fluxo: LinhaFluxoRapido[];
}

/** Pares rótulo/valor do quadro de valores; financiamento, subsídio etc. só quando houver. */
export function valoresDoPdfRapido(d: DadosPdfRapido): [string, string][] {
  const m = (v: number) => formatCurrency(Math.round(v * 100) / 100);
  const pares: [string, string][] = [['Valor de venda', m(d.valorVenda)]];
  if (d.desconto > 0) pares.push(['Desconto', m(d.desconto)]);
  pares.push(['Valor final', m(d.valorFinal)]);
  if (d.financiamento > 0) pares.push(['Financiamento', m(d.financiamento)]);
  if (d.subsidio > 0) pares.push(['Subsídio', m(d.subsidio)]);
  if (d.fgts > 0) pares.push(['FGTS', m(d.fgts)]);
  if (d.documentacao > 0) pares.push(['Documentação', m(d.documentacao)]);
  pares.push(['Ato', m(d.ato)]);
  pares.push(['Pró-soluto a parcelar', m(d.proSoluto)]);
  if (d.renda > 0) pares.push(['Renda familiar', m(d.renda)], ['Teto mensal', m(d.tetoMensal)]);
  return pares;
}

const MAX_LINHAS = 120; // 2 colunas de 60 linhas na menor altura legível

/** PDF de 1 página da simulação rápida, no visual do PDF da intenção. Sem dados de cliente. */
export async function baixarPdfSimulacaoRapida(d: DadosPdfRapido): Promise<void> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const assets = await carregarAssetsPdf();
  await registerFonts(doc);

  const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const unidade = [d.bloco, d.unidade].filter(Boolean).join(' / ');

  // Cabeçalho
  pageChrome(doc, assets, 150);
  txt(doc, 'b', 30, WHITE, 'Simulação rápida', 39, 106);
  const sub = fit(doc, 'r', 12, [d.empreendimento, unidade].filter(Boolean).join(' · '), 440);
  txt(doc, 'r', sub.size, SUB_COVER, sub.s, 39, 128);
  txt(doc, 'r', 10, WHITE, `Data: ${hoje}`, 553, 82, 'right');

  fillRR(doc, 60, 166, 475, 586, 6, WHITE);

  // Valores, em duas colunas
  cardTitle(doc, 'Valores', 75, 190);
  const pares = valoresDoPdfRapido(d);
  const porColuna = Math.ceil(pares.length / 2);
  pares.forEach(([rot, val], i) => {
    const col = i < porColuna ? 0 : 1;
    const lin = i % porColuna;
    const x = col === 0 ? 75 : 305;
    const y = 210 + lin * 17;
    txt(doc, 'r', 8, GRAY, rot, x, y);
    txt(doc, 's', 9, TEXT, val, x + 215, y, 'right');
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.5);
    doc.line(x, y + 5, x + 215, y + 5);
  });

  // Fluxo da entrada
  const topoFluxo = 210 + porColuna * 17 + 22;
  cardTitle(doc, 'Fluxo da entrada', 75, topoFluxo);
  let linhas = linhasDoPdfRapido(d.fluxo);
  const cortado = linhas.length > MAX_LINHAS;
  if (cortado) linhas = linhas.slice(0, MAX_LINHAS);

  const inicio = topoFluxo + 14;
  const fim = 720;
  const cab = 15;
  const duasColunas = linhas.length * 12 > fim - inicio - cab;
  const porTabela = duasColunas ? Math.ceil(linhas.length / 2) : linhas.length;
  const alt = Math.max(5.5, Math.min(13, (fim - inicio - cab) / Math.max(1, porTabela)));
  const fonte = Math.min(7, Math.max(4.6, alt * 0.6));

  // Colunas: Mês | Data | Entrada | Taxa/Prestação | Total
  const tabela = (x0: number, w: number, fatia: typeof linhas) => {
    const prop = [0.12, 0.3, 0.2, 0.19, 0.19];
    const xs = prop.reduce<number[]>((acc, p) => [...acc, acc[acc.length - 1] + p * w], [x0]);
    const cabecalho = ['Mês', 'Data', 'Entrada', w < 300 ? 'Taxa obra' : 'Taxa de obra', 'Total'];
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.5);
    cabecalho.forEach((h, c) => {
      doc.setFillColor(...NAVY);
      doc.rect(xs[c], inicio, xs[c + 1] - xs[c], cab, 'FD');
      const f = fit(doc, 's', 6.5, h, xs[c + 1] - xs[c] - 3);
      txt(doc, 's', f.size, WHITE, f.s, (xs[c] + xs[c + 1]) / 2, inicio + 10, 'center');
    });
    fatia.forEach((l, i) => {
      const y = inicio + cab + i * alt;
      const bg = l.financiamento ? ([219, 234, 254] as [number, number, number]) : i % 2 ? ZEBRA : WHITE;
      for (let c = 0; c < 5; c++) {
        doc.setFillColor(...bg);
        doc.rect(xs[c], y, xs[c + 1] - xs[c], alt, 'FD');
      }
      const by = y + alt / 2 + fonte * 0.35;
      const din = (v: number) => (v > 0 ? formatCurrency(Math.round(v * 100) / 100) : '—');
      const cel = (s: string, c: number, al: 'center' | 'right') => {
        const f = fit(doc, 's', fonte, s, xs[c + 1] - xs[c] - 4);
        txt(doc, 's', f.size, TEXT, f.s, al === 'center' ? (xs[c] + xs[c + 1]) / 2 : xs[c + 1] - 3, by, al);
      };
      cel(l.meses, 0, 'center');
      cel(l.datas, 1, 'center');
      cel(din(l.entrada), 2, 'right');
      cel(din(l.taxa), 3, 'right');
      cel(din(l.total), 4, 'right');
    });
  };

  if (linhas.length === 0) {
    txt(doc, 'r', 9, GRAY, 'Nenhuma parcela de entrada lançada.', 75, inicio + 12);
  } else if (duasColunas) {
    tabela(75, 218, linhas.slice(0, porTabela));
    tabela(302, 218, linhas.slice(porTabela));
  } else {
    tabela(75, 445, linhas);
  }

  const notas = [
    'Meses seguidos com os mesmos valores aparecem numa linha só. Em azul, a prestação do financiamento.',
    'A taxa de obra é estimada pela evolução da obra e pode variar. Simulação sem validade contratual.',
  ];
  if (cortado) notas.unshift('O fluxo é longo demais para uma página: veja o fluxo completo na simulação completa.');
  notas.forEach((n, i) => txt(doc, 'r', 6.5, GRAY, n, 75, 732 + i * 8));
  addFooter(doc, 1, 1);

  const dataArq = hoje.split('/').reverse().join('-');
  const nome = [d.empreendimento, unidade].filter(Boolean).join('-').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
  doc.save(`simulacao-rapida-${nome || 'unidade'}-${dataArq}.pdf`);
}
