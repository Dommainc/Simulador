import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';
import { STATUS_LABEL, type UnidadeStatus } from '@/types/mapa';
import logoIconUrl from '@/assets/logo_branca.png';

const PW = 210; // A4 width mm
const MARGIN = 14;

async function loadImageAsBase64(url: string): Promise<string> {
  const res = await fetch(url);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

const fmtCurrency = (v: number | null): string => {
  if (v == null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
};

/**
 * Export a PDF table of unit values for a given empreendimento.
 */
export async function exportMapaValoresPdf(
  empNome: string,
  allUnidades: { bloco: string; unidade: string; status?: UnidadeStatus }[],
  valores: ValoresMap
): Promise<void> {
  // Todas as unidades entram no relatório. Valores ainda não cadastrados saem como "—";
  // filtrá-las esvaziava o PDF em empreendimentos sem valores no banco local.
  const rows = [...allUnidades];

  // Natural sort: by bloco then unidade
  rows.sort((a, b) => {
    const blocoComp = a.bloco.localeCompare(b.bloco, 'pt-BR', { numeric: true });
    if (blocoComp !== 0) return blocoComp;
    return a.unidade.localeCompare(b.unidade, 'pt-BR', { numeric: true });
  });

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const today = new Date();
  const dateStr = today.toISOString().slice(0, 10); // YYYY-MM-DD
  const dateDisplay = today.toLocaleDateString('pt-BR');

  // Load logo
  let logoData: string | null = null;
  try {
    logoData = await loadImageAsBase64(logoIconUrl);
  } catch {}

  // === Header ===
  // Navy background bar
  doc.setFillColor(13, 27, 64);
  doc.rect(0, 0, PW, 22, 'F');

  // Logo
  if (logoData) {
    try {
      doc.addImage(logoData, 'PNG', MARGIN, 4, 10, 10);
    } catch {}
  }

  // Title text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text('Tabela de Valores', MARGIN + 13, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(200, 210, 240);
  doc.text(empNome, MARGIN + 13, 16.5);

  // Date top-right
  doc.setFontSize(8);
  doc.text(`Gerado em ${dateDisplay}`, PW - MARGIN, 13, { align: 'right' });

  // === Table ===
  const tableData = rows.map((u) => {
    const key = `${u.bloco}::${u.unidade}`;
    const v = valores[key];
    return [
      u.bloco,
      u.unidade,
      u.status ? STATUS_LABEL[u.status] : '—',
      fmtCurrency(v?.valor_venda ?? null),
      fmtCurrency(v?.valor_avaliacao ?? null),
    ];
  });

  // Total de unidades, logo abaixo do cabeçalho
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(110, 110, 110);
  doc.text(`${rows.length} unidade(s)`, MARGIN, 26.5);

  autoTable(doc, {
    startY: 29,
    head: [['Bloco', 'Unidade', 'Status', 'Valor de Venda', 'Valor de Avaliação']],
    body: tableData,
    margin: { left: MARGIN, right: MARGIN },
    styles: {
      fontSize: 9,
      cellPadding: 3,
    },
    headStyles: {
      fillColor: [13, 27, 64],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [245, 247, 252],
    },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 22 },
      2: { cellWidth: 26 },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
    didDrawPage: (hookData) => {
      const pageNum = (doc as any).internal.getCurrentPageInfo().pageNumber;
      const totalPages = (doc as any).internal.pages.length - 1;
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text(
        `Página ${pageNum} de ${totalPages}`,
        PW / 2,
        (doc as any).internal.pageSize.height - 6,
        { align: 'center' }
      );
    },
  });

  // Save
  const safeName = empNome.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  doc.save(`mapa-valores-${safeName}-${dateStr}.pdf`);
}
