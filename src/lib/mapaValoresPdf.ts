import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';
import { STATUS_LABEL, type UnidadeStatus } from '@/types/mapa';
import {
  NAVY, GRAY, TEXT, WHITE, ZEBRA, BORDER, SUB_COVER,
  PW, PH, CARD_X, CARD_W, CONTENT_BOTTOM,
  carregarAssetsPdf, registerFonts, pageChrome, fillRR, txt, fit, sectionTitle, cardTitle, addFooter,
} from '@/lib/pdfGenerator';

const fmtCurrency = (v: number | null): string => {
  if (v == null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
};

interface UnidadeDoMapa {
  bloco: string;
  unidade: string;
  status?: UnidadeStatus;
}

/**
 * Linhas da tabela: bloco, unidade, status, valor de venda e valor de avaliação.
 *
 * Todas as unidades entram. Valores ainda não cadastrados saem como "—";
 * filtrá-las esvaziava o PDF em empreendimentos sem valores no banco local.
 * Ordem natural: por bloco e, dentro dele, por unidade.
 */
export function linhasDaTabela(allUnidades: UnidadeDoMapa[], valores: ValoresMap): string[][] {
  const rows = [...allUnidades];
  rows.sort((a, b) => {
    const blocoComp = a.bloco.localeCompare(b.bloco, 'pt-BR', { numeric: true });
    if (blocoComp !== 0) return blocoComp;
    return a.unidade.localeCompare(b.unidade, 'pt-BR', { numeric: true });
  });

  return rows.map((u) => {
    const v = valores[`${u.bloco}::${u.unidade}`];
    return [
      u.bloco,
      u.unidade,
      u.status ? STATUS_LABEL[u.status] : '—',
      fmtCurrency(v?.valor_venda ?? null),
      fmtCurrency(v?.valor_avaliacao ?? null),
    ];
  });
}

/**
 * PDF da tabela de valores de um empreendimento, no mesmo layout do PDF da
 * simulação: capa com faixa azul e título, cartão branco, cabeçalho e rodapé em
 * degradê, fonte Poppins e tabela com cabeçalho navy e linhas zebradas.
 */
export async function exportMapaValoresPdf(
  empNome: string,
  allUnidades: UnidadeDoMapa[],
  valores: ValoresMap
): Promise<void> {
  const corpo = linhasDaTabela(allUnidades, valores);

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const assets = await carregarAssetsPdf();
  await registerFonts(doc);

  // Data de emissão no fuso de Brasília, a mesma do PDF da simulação.
  const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const dataDoArquivo = hoje.split('/').reverse().join('-');
  const contagem = `${corpo.length} unidade(s)`;

  // O fundo, o cabeçalho e o cartão de cada página são desenhados ANTES do
  // conteúdo da tabela (willDrawPage), senão cobririam as linhas.
  const primeiraPagina = () => {
    pageChrome(doc, assets, 216);
    txt(doc, 'b', 38.7, WHITE, 'Tabela', 39, 102);
    txt(doc, 'b', 38.7, WHITE, 'de valores', 39, 142);
    const sub = fit(doc, 'r', 12, empNome, 440);
    txt(doc, 'r', sub.size, SUB_COVER, sub.s, 39, 165);
    txt(doc, 'r', 10, WHITE, `Data: ${hoje}`, 553, 82, 'right');

    fillRR(doc, 62, 189, 470, 563, 5.4, WHITE);
    cardTitle(doc, 'Valores por unidade', 75, 213);
    txt(doc, 'r', 8, GRAY, contagem, 520, 213, 'right');
  };

  const paginaInterna = () => {
    pageChrome(doc, assets, 72);
    fillRR(doc, CARD_X, 99, CARD_W, 653, 6, WHITE);
    sectionTitle(doc, 'Tabela de Valores', 74, 127);
    txt(doc, 'r', 8, GRAY, contagem, 520, 127, 'right');
  };

  autoTable(doc, {
    startY: 232,
    // Páginas seguintes recomeçam logo abaixo do título da seção (145), como a
    // tabela de fluxo da simulação.
    margin: { top: 145, bottom: PH - CONTENT_BOTTOM, left: 75, right: PW - 520 },
    head: [['Bloco', 'Unidade', 'Status', 'Valor de Venda', 'Valor de Avaliação']],
    body: corpo,
    theme: 'plain',
    showHead: 'everyPage',
    styles: {
      font: 'PoppinsR',
      fontSize: 8,
      cellPadding: { top: 5.5, bottom: 5, left: 6, right: 6 },
      textColor: TEXT,
      lineColor: BORDER,
      lineWidth: 0.57,
      valign: 'middle',
    },
    headStyles: {
      font: 'PoppinsS',
      fontStyle: 'normal',
      fontSize: 7,
      fillColor: NAVY,
      textColor: WHITE,
      halign: 'center',
    },
    bodyStyles: { fillColor: WHITE },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: {
      0: { cellWidth: 90, halign: 'center' },
      1: { cellWidth: 65, halign: 'center' },
      2: { cellWidth: 85, halign: 'center' },
      3: { cellWidth: 100, halign: 'right' },
      4: { cellWidth: 105, halign: 'right' },
    },
    // columnStyles vale também para o cabeçalho; os títulos ficam centralizados.
    didParseCell: (hook) => {
      if (hook.section === 'head') hook.cell.styles.halign = 'center';
    },
    willDrawPage: (hook) => {
      if (hook.pageNumber === 1) primeiraPagina();
      else paginaInterna();
    },
  });

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    addFooter(doc, p, total);
  }

  const safeName = empNome.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  doc.save(`mapa-valores-${safeName}-${dataDoArquivo}.pdf`);
}
