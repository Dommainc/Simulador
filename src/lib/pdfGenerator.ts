import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ProSolutoFlowRow, ProSolutoSummary } from './proSolutoCalculations';
import type { Client, Property, Intermediary } from '@/types/proposal';
import { formatCurrency, formatDate, formatDateFull } from './calculations';
import logoIconUrl from '@/assets/logo_branca.png';
import ativo19Url from '@/assets/ativo19.svg';
import ativo20Url from '@/assets/ativo20.svg';

// === BRAND COLORS (RGB) ===
const NAVY: [number, number, number] = [3, 77, 152]; // #034D98
const NAVY_LIGHT: [number, number, number] = [45, 80, 140];
const BLUE_MED: [number, number, number] = [45, 90, 158];
const WHITE: [number, number, number] = [255, 255, 255];
const GRAY_BG: [number, number, number] = [245, 247, 250];
const GRAY_BORDER: [number, number, number] = [226, 232, 240];
const ORANGE: [number, number, number] = [249, 115, 22];
const TEXT_DARK: [number, number, number] = [31, 41, 55];
const TEXT_SEC: [number, number, number] = [107, 114, 128];
const ALERT_BG: [number, number, number] = [255, 247, 237];
const BEIGE: [number, number, number] = [215, 205, 190];
const TEXT_LIGHT: [number, number, number] = [200, 210, 230];

export interface PdfData {
  clients: Client[];
  property: Property;
  intermediary: Intermediary;
  summary: ProSolutoSummary;
  flow: ProSolutoFlowRow[];
  simulationDate: string;
  constructionMonths: number;
  entryTermMonths: number;
  monthlyIncomeCeiling?: number;
  commitmentPercentage?: number;
  totalFamilyIncome?: number;
  hasResidualBalance?: boolean;
  residualBalance?: number;
  hasGuarantor?: boolean;
  guarantorName?: string;
  guarantorEmail?: string;
  modalidade?: string;
  simulationId?: string;
  bank?: string;
  amortizationSystem?: string;
  approvalObservation?: string;
}

const PW = 210;
const PH = 297;
const MARGIN = 14;
const CW = PW - MARGIN * 2;

// ─── Image loading ───
async function loadImageAsBase64(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = url;
  });
}

// ─── Gradient rectangle (horizontal) ───
function drawGradientRect(
  doc: jsPDF, x: number, y: number, w: number, h: number,
  c1: [number, number, number], c2: [number, number, number], steps = 60
) {
  const stepW = w / steps;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const r = c1[0] + (c2[0] - c1[0]) * t;
    const g = c1[1] + (c2[1] - c1[1]) * t;
    const b = c1[2] + (c2[2] - c1[2]) * t;
    doc.setFillColor(r, g, b);
    doc.rect(x + i * stepW, y, stepW + 0.3, h, 'F');
  }
}

// ─── Bottom decoration bar ───
function drawBottomBar(doc: jsPDF) {
  drawGradientRect(doc, 0, PH - 8, PW, 8, BEIGE, NAVY);
}

// ─── Standard header (pages 2+) ───
function addStdHeader(doc: jsPDF, logoIconData: string | null) {
  drawGradientRect(doc, 0, 0, PW, 16, NAVY, NAVY_LIGHT);

  // DOMMA — left, same size as cover header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...WHITE);
  doc.text('DOMMA', MARGIN, 11);

  // Logo icon — right, square to avoid stretching
  renderLogoIcon(doc, logoIconData, PW - MARGIN - 7, 4, 7, 7);
}

// ─── Fallback mountain icon ───
function drawMountainIcon(doc: jsPDF, x: number, y: number, w: number, h: number) {
  doc.setFillColor(...WHITE);
  doc.triangle(x + w * 0.35, y, x + w, y + h, x + w * 0.05, y + h, 'F');
  doc.triangle(x + w * 0.65, y + h * 0.25, x + w * 0.95, y + h, x + w * 0.35, y + h, 'F');
}

// ─── Reusable logo rendering helper ───
function renderLogoIcon(doc: jsPDF, logoIconData: string | null, x: number, y: number, w: number, h: number) {
  if (logoIconData) {
    try {
      doc.addImage(logoIconData, 'PNG', x, y, w, h);
      return;
    } catch {}
  }
  drawMountainIcon(doc, x, y, w, h);
}

// ─── Footer ───
function addFooter(doc: jsPDF, pageNum: number, totalPages: number) {
  const footerY = PH - 16;
  doc.setDrawColor(...GRAY_BORDER);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, footerY, PW - MARGIN, footerY);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Este documento não possui validade contratual. Os valores são estimativos e podem variar.', MARGIN, footerY + 5);
  doc.text(`Página ${pageNum} de ${totalPages}`, PW - MARGIN, footerY + 5, { align: 'right' });
}

// ─── Card with border ───
function drawCard(doc: jsPDF, x: number, y: number, w: number, h: number) {
  doc.setFillColor(...GRAY_BG);
  doc.roundedRect(x, y, w, h, 3, 3, 'F');
  doc.setDrawColor(...GRAY_BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 3, 3, 'S');
}

// ─── Navy banner ───
function drawNavyBanner(doc: jsPDF, x: number, y: number, w: number, h: number, text: string) {
  doc.setFillColor(...NAVY);
  doc.roundedRect(x, y, w, h, 3, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...WHITE);
  doc.text(text, x + w / 2, y + h / 2 + 3, { align: 'center' });
}

// ─── Card title with underline ───
function cardTitle(doc: jsPDF, text: string, x: number, y: number) {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.text(text, x, y);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.line(x, y + 2, x + doc.getTextWidth(text), y + 2);
}

// ─── Section title ───
function sectionTitle(doc: jsPDF, text: string, y: number): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...NAVY);
  doc.text(text, MARGIN, y);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.5);
  doc.line(MARGIN, y + 1.5, MARGIN + doc.getTextWidth(text), y + 1.5);
  return y + 8;
}

// ─── Label + value ───
function labelVal(doc: jsPDF, label: string, value: string, x: number, y: number) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...TEXT_SEC);
  doc.text(label, x, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...TEXT_DARK);
  doc.text(value, x, y + 5);
}

// ─── Bullet with bold label and wrapped text ───
function renderBullet(doc: jsPDF, label: string, text: string, x: number, y: number, maxW: number): number {
  const bulletStr = `• ${label} `;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  const labelW = doc.getTextWidth(bulletStr);

  doc.text(bulletStr, x, y);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...TEXT_DARK);
  const availFirst = maxW - labelW;
  const words = text.split(' ');
  let currentLine = '';
  const lines: string[] = [];
  let isFirst = true;

  for (const word of words) {
    const testLine = currentLine ? currentLine + ' ' + word : word;
    const testW = doc.getTextWidth(testLine);
    const limit = isFirst ? availFirst : maxW;
    if (testW > limit && currentLine) {
      lines.push(currentLine);
      currentLine = word;
      isFirst = false;
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine) lines.push(currentLine);

  for (let i = 0; i < lines.length; i++) {
    const lx = i === 0 ? x + labelW : x + 8;
    doc.text(lines[i], lx, y + i * 3.8);
  }

  return y + Math.max(1, lines.length) * 3.8 + 2;
}

function formatCPF(cpf: string): string {
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) return cpf;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

// ════════════════════════════════════════
// PAGE 1 — Cover
// ════════════════════════════════════════
function renderPage1(doc: jsPDF, data: PdfData, logoIconData: string | null) {
  const { clients, property, summary } = data;

  // Gradient header background
  drawGradientRect(doc, 0, 0, PW, 76, NAVY, NAVY_LIGHT);

  // DOMMA name — prominent, top-left
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...WHITE);
  doc.text('DOMMA', MARGIN, 13);

  // Logo icon — small, top-right
  renderLogoIcon(doc, logoIconData, PW - MARGIN - 7, 6, 7, 7);

  // Thin separator line below identity bar
  doc.setDrawColor(...WHITE);
  doc.setGState(doc.GState({ opacity: 0.25 }));
  doc.setLineWidth(0.4);
  doc.line(MARGIN, 19, PW - MARGIN, 19);
  doc.setGState(doc.GState({ opacity: 1 }));

  // Main title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(32);
  doc.setTextColor(...WHITE);
  doc.text('Proposta', MARGIN, 40);
  doc.text('de compra', MARGIN, 55);

  // Subtitle — bottom-left
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_LIGHT);
  doc.text('Simulação de Fluxo de Pagamento', MARGIN, 66);

  // Date / validity — bottom-right, small
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(`Data: ${formatDate(data.simulationDate)}`, PW - MARGIN, 62, { align: 'right' });
  doc.text('Validade: 30 dias', PW - MARGIN, 69, { align: 'right' });

  let y = 84;

  // ─── Dados de TODOS os Clientes ───
  const main = clients.find(c => c.isMainProponent) || clients[0];
  const associates = clients.filter(c => c !== main);

  // Render one client card
  const renderClientCard = (client: Client, title: string, startY: number): number => {
    const fields: [string, string][] = [
      ['Nome Completo:', client.full_name || '—'],
      ['CPF:', formatCPF(client.cpf || '')],
      ['RG:', client.rg || '—'],
      ['Data de Nascimento:', client.birth_date ? formatDate(client.birth_date) : '—'],
      ['Estado Civil:', client.estado_civil || '—'],
      ['Profissão:', client.profissao || '—'],
      ['Telefone:', client.phone || '—'],
      ['E-mail:', client.email || '—'],
      ['CEP:', client.cep || '—'],
      ['Endereço:', client.address || '—'],
      ['Renda Mensal:', formatCurrency(client.monthly_income)],
    ];

    // 3 columns x 4 rows layout
    const colW = 60;
    const rowH = 11;
    const rows = Math.ceil(fields.length / 3);
    const cardH = rows * rowH + 10;

    drawCard(doc, 10, startY - 2, 190, cardH);
    cardTitle(doc, title, 16, startY + 5);

    for (let i = 0; i < fields.length; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const fx = 16 + col * colW;
      labelVal(doc, fields[i][0], fields[i][1], fx, startY + 12 + row * rowH);
    }

    return startY + cardH + 4;
  };

  y = renderClientCard(main, 'Dados do Cliente Principal', y);

  // Associates
  for (let i = 0; i < associates.length; i++) {
    const assoc = associates[i];
    const label = assoc.vinculo ? assoc.vinculo : `Associado ${i + 1}`;
    y = renderClientCard(assoc, `Dados do ${label}`, y);
  }

  // Guarantor
  if (data.hasGuarantor && data.guarantorName) {
    const guarantorCardH = 22;
    drawCard(doc, 10, y - 2, 190, guarantorCardH);
    cardTitle(doc, 'Fiador', 16, y + 6);
    labelVal(doc, 'Nome:', data.guarantorName, 16, y + 13);
    labelVal(doc, 'E-mail:', data.guarantorEmail || '—', 105, y + 13);
    y += guarantorCardH + 4;
  }

  // ─── Dados do Imóvel ───
  drawCard(doc, 10, y - 2, 190, 24);
  cardTitle(doc, 'Dados do Imóvel', 16, y + 5);
  labelVal(doc, 'Empreendimento:', property.empreendimento_name || '—', 16, y + 12);
  labelVal(doc, 'Bloco / Unidade:', `${property.block || '—'} / ${property.unit || '—'}`, 130, y + 12);
  y += 30;

  // ─── Limites de Comprometimento ───
  drawCard(doc, 10, y - 2, 190, 24);
  cardTitle(doc, 'Limites de Comprometimento', 16, y + 5);
  labelVal(doc, 'Renda Familiar:', formatCurrency(data.totalFamilyIncome || 0), 16, y + 12);
  labelVal(doc, 'Comprometimento:', `${data.commitmentPercentage || 30}% da renda`, 80, y + 12);
  labelVal(doc, 'Teto Mensal ideal:', formatCurrency(data.monthlyIncomeCeiling || 0), 145, y + 12);
  y += 30;

  // ─── Resumo Financeiro ───
  const rows2 = [
    ['Banco', data.bank || 'CAIXA'],
    ['Sistema de Amortização', data.amortizationSystem || 'SAC'],
    ['Valor de Venda', formatCurrency(summary.saleValue)],
    ['Financiamento', formatCurrency(summary.financedValue)],
    ['Subsídio', formatCurrency(summary.subsidy)],
    ['FGTS', formatCurrency(summary.fgts)],
    ['Desconto', formatCurrency(summary.discount)],
    ['Entrada (Ato)', formatCurrency(summary.entryAto || 0)],
    ['Documentação (5%)', formatCurrency(summary.documentationCost)],
  ];

  const rowH2 = 5.5;
  const finCardH = rows2.length * rowH2 + 36;

  // Check if financial summary fits on current page
  if (y + finCardH + 20 > PH - 20) {
    doc.addPage();
    addStdHeader(doc, logoIconData);
    y = 26;
  }

  drawCard(doc, 10, y - 2, 190, finCardH);
  cardTitle(doc, 'Resumo Financeiro', 16, y + 5);

  let ry = y + 14;
  doc.setFontSize(8.5);
  const DASHED_COLOR: [number, number, number] = [210, 215, 225];
  for (const [label, value] of rows2) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    doc.text(label, 18, ry);

    // Dashed line between label and value
    const labelW = doc.getTextWidth(label);
    const valueW = doc.getTextWidth(value);
    const dashStartX = 18 + labelW + 2;
    const dashEndX = 192 - valueW - 2;
    if (dashEndX > dashStartX + 4) {
      doc.setDrawColor(...DASHED_COLOR);
      doc.setLineWidth(0.2);
      doc.setLineDashPattern([1, 1.5], 0);
      doc.line(dashStartX, ry - 0.5, dashEndX, ry - 0.5);
      doc.setLineDashPattern([], 0);
    }

    doc.setFont('helvetica', 'bold');
    doc.text(value, 192, ry, { align: 'right' });
    ry += rowH2;
  }

  // Separator
  doc.setDrawColor(...GRAY_BORDER);
  doc.setLineWidth(0.3);
  doc.line(16, ry + 1, 194, ry + 1);

  // TOTAL DA ENTRADA bar
  ry += 3;
  doc.setFillColor(...NAVY);
  doc.roundedRect(16, ry, 178, 12, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...WHITE);
  doc.text('TOTAL DA ENTRADA', 22, ry + 8);
  doc.setFontSize(11);
  doc.text(formatCurrency(summary.proSolutoReal), 188, ry + 8, { align: 'right' });

  // Prazo info below card
  ry += 16;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_SEC);
  doc.text(
    `Prazo da Entrada: ${data.entryTermMonths} meses | Prazo da Obra: ${data.constructionMonths} meses`,
    16, ry
  );
}

// ════════════════════════════════════════
// PAGES 2-N — Payment Flow Table
// ════════════════════════════════════════
const FINANCING_BG: [number, number, number] = [219, 234, 254]; // #DBEAFE

function renderFlowPages(doc: jsPDF, data: PdfData, logoIconData: string | null): number {
  doc.addPage();
  addStdHeader(doc, logoIconData);

  let y = 28;
  y = sectionTitle(doc, 'Fluxo de Pagamento Mês a Mês', y);

  const tableBody: (string | { content: string; styles?: any })[][] = [];
  let lastYear = '';
  const yearTotals: Record<string, { proSoluto: number; taxaObra: number; total: number }> = {};
  let grandProSoluto = 0;
  let grandTaxaObra = 0;
  let grandTotal = 0;

  // Filter out completely empty rows
  const visibleRows = data.flow.filter(row => {
    const financing = row.financingInstallment ?? 0;
    return row.proSolutoPayment > 0 || row.constructionFee > 0 || financing > 0;
  });

  // Pre-compute year totals
  visibleRows.forEach(row => {
    const dateObj = new Date(row.date + 'T12:00:00');
    const yr = dateObj.getFullYear().toString();
    if (!yearTotals[yr]) yearTotals[yr] = { proSoluto: 0, taxaObra: 0, total: 0 };
    const displayProSoluto = row.isFinancingInstallmentMonth ? (row.financingInstallment ?? 0) : row.proSolutoPayment;
    const displayTaxaObra = row.isFinancingInstallmentMonth ? 0 : row.constructionFee;
    const totalVal = displayProSoluto + displayTaxaObra;
    yearTotals[yr].proSoluto += displayProSoluto;
    yearTotals[yr].taxaObra += displayTaxaObra;
    yearTotals[yr].total += totalVal;
    grandProSoluto += displayProSoluto;
    grandTaxaObra += displayTaxaObra;
    grandTotal += totalVal;
  });

  // Track financing rows for styling
  const financingRowIndices = new Set<number>();
  const yearBadgeIndices = new Set<number>();
  const subtotalIndices = new Set<number>();
  let bodyIdx = 0;

  for (const row of visibleRows) {
    const dateObj = new Date(row.date + 'T12:00:00');
    const yearStr = dateObj.getFullYear().toString();

    if (yearStr !== lastYear) {
      // Subtotal for previous year
      if (lastYear && yearTotals[lastYear]) {
        subtotalIndices.add(bodyIdx);
        tableBody.push([
          '', '', '', '',
          `Total ${formatCurrency(Math.round(yearTotals[lastYear].total * 100) / 100)}`,
        ]);
        bodyIdx++;
      }
      lastYear = yearStr;
      // Year badge
      yearBadgeIndices.add(bodyIdx);
      tableBody.push([
        { content: yearStr, styles: { fontStyle: 'bold', fillColor: [...NAVY], textColor: [...WHITE], halign: 'center' } } as any,
        '', '', '', '',
      ]);
      bodyIdx++;
    }

    const displayProSoluto = row.isFinancingInstallmentMonth ? (row.financingInstallment ?? 0) : row.proSolutoPayment;
    const displayTaxaObra = row.isFinancingInstallmentMonth ? 0 : row.constructionFee;
    const totalValue = displayProSoluto + displayTaxaObra;

    // Obs inline in Total Comprometido column
    let totalStr = formatCurrency(Math.round(totalValue * 100) / 100);
    if (row.isFinancingInstallmentMonth) {
      totalStr += ' (Prestação de financiamento)';
      financingRowIndices.add(bodyIdx);
    }

    tableBody.push([
      row.month.toString(),
      formatDateFull(row.date),
      displayProSoluto > 0 ? formatCurrency(Math.round(displayProSoluto * 100) / 100) : '—',
      displayTaxaObra > 0 ? formatCurrency(Math.round(displayTaxaObra * 100) / 100) : '—',
      totalStr,
    ]);
    bodyIdx++;
  }

  // Last year subtotal
  if (lastYear && yearTotals[lastYear]) {
    subtotalIndices.add(bodyIdx);
    tableBody.push([
      '', '', '', '',
      `Total ${formatCurrency(Math.round(yearTotals[lastYear].total * 100) / 100)}`,
    ]);
    bodyIdx++;
  }

  // Grand total
  const grandTotalIdx = bodyIdx;
  subtotalIndices.add(bodyIdx);
  tableBody.push([
    'Total Geral', '',
    formatCurrency(Math.round(grandProSoluto * 100) / 100),
    formatCurrency(Math.round(grandTaxaObra * 100) / 100),
    formatCurrency(Math.round(grandTotal * 100) / 100),
  ]);

  autoTable(doc, {
    startY: y,
    head: [['Mês', 'Data', 'Entrada', 'Taxa de Obra Estimada', 'Total Comprometido']],
    body: tableBody,
    theme: 'plain',
    styles: {
      fontSize: 8,
      cellPadding: { top: 2, bottom: 2, left: 2, right: 2 },
      lineColor: [...GRAY_BORDER],
      lineWidth: 0.2,
      textColor: [...TEXT_DARK],
      font: 'helvetica',
    },
    headStyles: {
      fillColor: [...NAVY],
      textColor: [...WHITE],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 14 },
      1: { halign: 'center', cellWidth: 32 },
      2: { halign: 'center', cellWidth: 40 },
      3: { halign: 'center', cellWidth: 46 },
      4: { halign: 'right', cellWidth: 'auto', fontStyle: 'bold' },
    },
    alternateRowStyles: {
      fillColor: [...GRAY_BG],
    },
    margin: { left: MARGIN, right: MARGIN, bottom: 22, top: 24 },
    rowPageBreak: 'avoid',
    didParseCell(hookData) {
      if (hookData.row.section !== 'body') return;
      const ri = hookData.row.index;

      // Year badge rows
      if (yearBadgeIndices.has(ri)) {
        if (hookData.column.index === 0) {
          hookData.cell.styles.fillColor = [...NAVY];
          hookData.cell.styles.textColor = [...WHITE];
          hookData.cell.styles.fontStyle = 'bold';
        } else {
          hookData.cell.styles.fillColor = [...WHITE];
          hookData.cell.styles.textColor = [...WHITE];
        }
        return;
      }

      // Subtotal / grand total rows
      if (subtotalIndices.has(ri)) {
        hookData.cell.styles.fillColor = [...NAVY];
        hookData.cell.styles.textColor = [...WHITE];
        hookData.cell.styles.fontStyle = 'bold';
        return;
      }

      // Financing rows — light blue
      if (financingRowIndices.has(ri)) {
        hookData.cell.styles.fillColor = [...FINANCING_BG];
      }
    },
    didDrawPage() {
      addStdHeader(doc, logoIconData);
    },
  });

  // Footnote
  const afterY = (doc as any).lastAutoTable.finalY + 6;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_SEC);
  const footnoteLines = doc.splitTextToSize(
    'A Taxa de Obra é um valor estimado baseado na evolução física da obra e na liberação de recursos pelo banco, podendo sofrer variações conforme o índice de correção (TR/IPCA) e o ritmo da construção.',
    CW
  );
  doc.text(footnoteLines, MARGIN, afterY);
  return afterY + footnoteLines.length * 3.5 + 4;
}

// ════════════════════════════════════════
// "O que acontece a partir de agora?"
// ════════════════════════════════════════
function renderStepsSection(doc: jsPDF, startY: number, logoIconData: string | null): void {
  const STEPS_HEIGHT = 170;
  let y = startY;

  if (y + STEPS_HEIGHT > PH - 20) {
    doc.addPage();
    addStdHeader(doc, logoIconData);
    y = 28;
  }

  y = sectionTitle(doc, 'Informações importantes:', y);
  drawNavyBanner(doc, MARGIN, y, CW, 12, 'O que acontece a partir de agora?');
  y += 18;

  const steps = [
    ['Etapa 1: Proposta Formalizada!', 'Sua Carta Proposta foi enviada para a aprovação! Em poucos minutos teremos um retorno se o seu fluxo foi aprovado! O primeiro passo já foi dado!'],
    ['Etapa 2: Pagamento do Ato', 'Após a Carta Proposta aprovada e enviada, você receberá um boleto para pagamento do ato! Importante: Sua unidade só será bloqueada após a conclusão desta etapa!'],
    ['Etapa 3: Assinatura do Contrato', 'Em um prazo médio de 48hrs úteis o nosso time enviará o seu contrato através do email cadastrado!'],
    ['Etapa 4: Recebimento dos Boas Vindas', 'Em um prazo de até 48hrs úteis após a assinatura do contrato, você receberá uma mensagem através do Whatsapp de atendimento da Domma! É necessário que você responda essa mensagem, pois, dessa forma, você receberá o acesso ao seu portal do cliente, e, será nele que estará disponível o seu boleto para pagamento!'],
    ['Etapa 5: Início do Fluxo de Pagamento', 'Conforme planejado e acordado, suas parcelas de entrada estarão disponíveis mensalmente no seu aplicativo do Portal do Cliente Domma!'],
    ['Etapa 6: A Jornada de Obra', 'Você poderá acompanhar a evolução da sua obra por fotos através do nosso site, ou por vídeo através do nosso canal do YouTube. Eles são postados uma vez ao mês!'],
    ['Etapa 7: Entrega das Chaves', 'O Grande dia!'],
  ];

  const textMaxW = CW - 24;

  for (let i = 0; i < steps.length; i++) {
    const [title, text] = steps[i];
    const lines = doc.splitTextToSize(text, textMaxW);
    const blockH = lines.length * 3.8 + 12;

    // Check page break
    if (y + blockH > PH - 20) {
      doc.addPage();
      addStdHeader(doc, logoIconData);
      y = 28;
    }

    // Circle with number
    doc.setFillColor(...BLUE_MED);
    doc.circle(22, y + 4, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...WHITE);
    doc.text(String(i + 1), 22, y + 5.5, { align: 'center' });

    // Vertical connector line
    if (i < steps.length - 1) {
      doc.setDrawColor(...BLUE_MED);
      doc.setLineWidth(0.5);
      doc.line(22, y + 8, 22, y + blockH);
    }

    // Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(title, 30, y + 4);

    // Description
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DARK);
    doc.text(lines, 30, y + 10);

    y += blockH;
  }
}

// ════════════════════════════════════════
// PAGE — Construction timelines
// ════════════════════════════════════════
function renderConstructionPage(doc: jsPDF, logoIconData: string | null, ativo19Data: string | null, ativo20Data: string | null) {
  doc.addPage();
  addStdHeader(doc, logoIconData);
  let y = 28;
  y = sectionTitle(doc, 'Informações importantes:', y);

  // ─── Card 1: Construção do Seu Sonho ───
  drawNavyBanner(doc, MARGIN, y, CW, 12, 'A Construção do Seu Sonho: Prazos e Etapas');
  y += 18;

  // Timeline: house icon → bar → building icon
  const iconSize = 16;
  const houseX = 30;
  const buildingX = 160;
  const barX = houseX + iconSize + 4;
  const barW = buildingX - barX - 4;
  const iconY = y;

  // Marco Inicial icon (Ativo 19)
  if (ativo19Data) {
    try {
      doc.addImage(ativo19Data, 'PNG', houseX, iconY, iconSize, iconSize);
    } catch {
      // fallback: simple house
      doc.setFillColor(...NAVY);
      doc.rect(houseX + 2, iconY + 4, 12, 10, 'F');
      doc.triangle(houseX, iconY + 4, houseX + 16, iconY + 4, houseX + 8, iconY - 2, 'F');
    }
  } else {
    doc.setFillColor(...NAVY);
    doc.rect(houseX + 2, iconY + 4, 12, 10, 'F');
    doc.triangle(houseX, iconY + 4, houseX + 16, iconY + 4, houseX + 8, iconY - 2, 'F');
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Marco Inicial', houseX + iconSize / 2, iconY + 20, { align: 'center' });

  // Timeline bar — cor #1a4fa0 igual aos ícones SVG
  doc.setFillColor(26, 79, 160);
  doc.roundedRect(barX, iconY + 4, barW, 8, 3, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...WHITE);
  doc.text('1.095 dias (equivalente a 36 meses)', barX + barW / 2, iconY + 10, { align: 'center' });

  // Conclusão da Obra icon (Ativo 20)
  if (ativo20Data) {
    try {
      doc.addImage(ativo20Data, 'PNG', buildingX, iconY, iconSize, iconSize);
    } catch {
      doc.setFillColor(...NAVY);
      doc.rect(buildingX + 2, iconY + 2, 12, 12, 'F');
    }
  } else {
    doc.setFillColor(...NAVY);
    doc.rect(buildingX + 2, iconY + 2, 12, 12, 'F');
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Conclusão da Obra', buildingX + iconSize / 2, iconY + 20, { align: 'center' });

  y = iconY + 26;

  // Demanda Mínima sub-card
  const dm1Text = 'Duração: Prazo médio de 6 meses e máximo de 12 meses, contando a partir do lançamento do empreendimento.';
  const dm2Text = 'Período de Demanda Mínima: Antes da iniciação da etapa de obras, é necessário o cumprimento da Demanda Mínima, que possui um prazo médio de 6 meses e um máximo de 12 meses, contando a partir do lançamento do empreendimento.';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const dm1Lines = doc.splitTextToSize(`• ${dm1Text}`, CW - 32);
  const dm2Lines = doc.splitTextToSize(`• ${dm2Text}`, CW - 32);
  const dmCardH = (dm1Lines.length + dm2Lines.length) * 3.5 + 16;

  drawCard(doc, 22, y, CW - 16, dmCardH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Período de Demanda Mínima:', 28, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_DARK);
  let dmY = y + 13;
  doc.text(dm1Lines, 28, dmY);
  dmY += dm1Lines.length * 3.5 + 2;
  doc.text(dm2Lines, 28, dmY);

  y += dmCardH + 8;

  // ─── Card 2: Flexibilidade ───
  drawNavyBanner(doc, MARGIN, y, CW, 12, 'Flexibilidade no Cronograma: O Prazo de Tolerância');
  y += 16;

  drawCard(doc, 30, y, CW - 32, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_DARK);
  doc.text('O contrato prevê a possibilidade de prorrogação da', PW / 2, y + 6, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...NAVY);
  doc.text('180 dias corridos', PW / 2, y + 16, { align: 'center' });
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...BLUE_MED);
  doc.text('após prazo final de 36 meses', PW / 2, y + 22, { align: 'center' });
  y += 34;

  y = renderBullet(doc, 'Fundamento Legal:', 'Esta cláusula está alinhada com o Artigo 43-A da Lei de Incorporação Imobiliária.', 22, y, CW - 16);
  y = renderBullet(doc, 'O Que Significa:', 'A incorporadora tem essa margem adicional para lidar com imprevistos na construção sem que isso configure um atraso passível de penalidade.', 22, y, CW - 16);
  y = renderBullet(doc, 'Observação:', 'O prazo de tolerância pode ser estendido em situações de força maior (ex: pandemias, falta de materiais, etc.), conforme Cláusula 11.3.', 22, y, CW - 16);
  y += 6;

  // ─── Card 3: Direitos em Caso de Atraso ───
  drawNavyBanner(doc, MARGIN, y, CW, 12, 'Seus Direitos em Caso de Atraso na entrega');
  y += 16;

  const atrasoText = '48 meses máximos (Considerando período de Obras + Período de Demanda Mínima) + 180 dias de tolerância (Caso necessário)';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const atrasoLines = doc.splitTextToSize(atrasoText, CW - 50);
  const atrasoBoxH = atrasoLines.length * 4 + 20;

  drawCard(doc, 22, y, CW - 16, atrasoBoxH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...BLUE_MED);
  doc.text('A indenização é devida se a entrega ultrapassar os', PW / 2, y + 6, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  let atY = y + 12;
  for (const line of atrasoLines) {
    doc.text(line, PW / 2, atY, { align: 'center' });
    atY += 4;
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(...TEXT_SEC);
  doc.text('e desde que o atraso não tenha sido causado por você.', PW / 2, atY + 1, { align: 'center' });

  y += atrasoBoxH + 6;

  // Penalidade
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Penalidade para a Incorporadora (Cláusula 8.2.2):', 22, y);
  y += 6;

  y = renderBullet(doc, 'Valor:', 'Indenização de 1% do valor efetivamente pago por você à incorporadora.', 22, y, CW - 16);
  y = renderBullet(doc, 'Frequência:', "Para cada mês de atraso, calculado 'pro rata die' (proporcional aos dias).", 22, y, CW - 16);
  y = renderBullet(doc, 'Correção:', 'O valor é corrigido monetariamente.', 22, y, CW - 16);
  y = renderBullet(doc, 'Período:', "A multa é devida até a data de expedição do 'Habite-se'.", 22, y, CW - 16);
}

// ════════════════════════════════════════
// PAGE — Desistência + Arrependimento
// ════════════════════════════════════════
function renderDesistenciaPage(doc: jsPDF, logoIconData: string | null) {
  doc.addPage();
  addStdHeader(doc, logoIconData);
  let y = 28;
  y = sectionTitle(doc, 'Informações importantes:', y);

  // ─── Card 1: Cenários de Desistência ───
  drawNavyBanner(doc, MARGIN, y, CW, 12, 'Cenários de Desistência: Entenda as Consequências');
  y += 18;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Situação:', 22, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Desfazimento do contrato (distrato) ou rescisão por inadimplência da compradora.', 22, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Principal Consequência (Cláusula 9.1 / 7.1):', 22, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Do valor pago por você, serão deduzidos a comissão de corretagem e a pena convencional.', 22, y);
  y += 10;

  // Pena Convencional
  drawCard(doc, 30, y, CW - 32, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  doc.text('Pena Convencional de 50% da quantia paga.', PW / 2, y + 9, { align: 'center' });
  y += 20;

  // Por que 50%?
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Por que 50%?', 22, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  const fullPqText = 'O empreendimento está submetido ao regime de Patrimônio de Afetação. Isso significa que os recursos da obra são separados do patrimônio da incorporadora, protegendo a construção. A lei permite uma multa maior nesses casos (Lei 13.786/18).';
  const pqLines = doc.splitTextToSize(fullPqText, CW - 20);

  // Segment-by-segment rendering for "Patrimônio de Afetação."
  const boldTarget = 'Patrimônio de Afetação.';
  for (let li = 0; li < pqLines.length; li++) {
    const lineY = y + li * 3.5;
    const line = pqLines[li];
    const idx = line.indexOf(boldTarget);
    if (idx < 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...TEXT_DARK);
      doc.text(line, 22, lineY);
    } else {
      const before = line.substring(0, idx);
      const after = line.substring(idx + boldTarget.length);
      let curX = 22;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...TEXT_DARK);
      if (before) { doc.text(before, curX, lineY); curX += doc.getTextWidth(before); }
      doc.setFont('helvetica', 'bold');
      const boldW = doc.getTextWidth(boldTarget);
      doc.text(boldTarget, curX, lineY);
      doc.setDrawColor(...NAVY);
      doc.setLineWidth(0.3);
      doc.line(curX, lineY + 1, curX + boldW, lineY + 1);
      curX += boldW;
      doc.setFont('helvetica', 'normal');
      if (after) { doc.text(after, curX, lineY); }
    }
  }

  y += pqLines.length * 3.5 + 5;

  // Prazo para Restituição
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Prazo para Restituição:', 22, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const restFullText = 'O valor a ser restituído (após as deduções) será pago em até 30 dias após a expedição do Habite-se';
  const restLines = doc.splitTextToSize(restFullText, CW - 20);

  // Segment-by-segment rendering for "dias após a expedição do Habite-se"
  for (let li = 0; li < restLines.length; li++) {
    const lineY = y + li * 3.5;
    const line = restLines[li];
    const idx = line.indexOf('dias após');
    if (idx < 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...TEXT_DARK);
      doc.text(line, 22, lineY);
    } else {
      const before = line.substring(0, idx);
      const boldText = line.substring(idx);
      let curX = 22;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...TEXT_DARK);
      if (before) { doc.text(before, curX, lineY); curX += doc.getTextWidth(before); }
      doc.setFont('helvetica', 'bold');
      const boldW = doc.getTextWidth(boldText);
      doc.text(boldText, curX, lineY);
      doc.setDrawColor(...NAVY);
      doc.setLineWidth(0.3);
      doc.line(curX, lineY + 1, curX + boldW, lineY + 1);
    }
  }
  y += Math.max(restLines.length, 1) * 3.5 + 10;

  // ─── Card 2: Direito de Arrependimento ───
  drawNavyBanner(doc, MARGIN, y, CW, 12, 'Sua Janela de Reflexão: O Direito de Arrependimento');
  y += 18;

  // O que é?
  const oqText = 'Você tem o direito de se arrepender da compra no prazo de 7 dias corridos após a assinatura do contrato, caso ele tenha sido firmado em estandes de vendas ou fora da sede da incorporadora (conforme Art. 49 do Código de Defesa do Consumidor).';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const oqLines = doc.splitTextToSize(oqText, CW - 36);
  const oqCardH = oqLines.length * 3.5 + 12;

  drawCard(doc, 22, y, CW - 16, oqCardH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('O que é?', 28, y + 6);

  // Segment-by-segment rendering for "7 dias corridos após"
  const boldTarget3 = '7 dias corridos após';
  for (let li = 0; li < oqLines.length; li++) {
    const lineY = y + 12 + li * 3.5;
    const line = oqLines[li];
    const boldIdx = line.indexOf(boldTarget3);
    if (boldIdx < 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...TEXT_DARK);
      doc.text(line, 28, lineY);
    } else {
      const before = line.substring(0, boldIdx);
      const after = line.substring(boldIdx + boldTarget3.length);
      let curX = 28;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...TEXT_DARK);
      if (before) { doc.text(before, curX, lineY); curX += doc.getTextWidth(before); }
      doc.setFont('helvetica', 'bold');
      doc.text(boldTarget3, curX, lineY);
      curX += doc.getTextWidth(boldTarget3);
      doc.setFont('helvetica', 'normal');
      if (after) { doc.text(after, curX, lineY); }
    }
  }
  y += oqCardH + 6;

  // Como Funciona?
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Como Funciona?', 22, y);
  y += 6;

  y = renderBullet(doc, 'Reembolso:', 'Caso exerça esse direito, todos os valores pagos, inclusive comissão de corretagem, são devolvidos integralmente.', 22, y, CW - 16);
  y = renderBullet(doc, 'Como Exercer:', 'Você deve comunicar a decisão pelos canais oficiais da incorporadora.', 22, y, CW - 16);
  y = renderBullet(doc, 'Contato para Notificação:', '(21) 2466-1959', 22, y, CW - 16);

  y += 2;
  doc.setDrawColor(...GRAY_BORDER);
  doc.setLineWidth(0.3);
  doc.line(22, y, PW - 22, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Importante:', 22, y);
  const impW = doc.getTextWidth('Importante: ');
  doc.setFont('helvetica', 'normal');
  const impLines = doc.splitTextToSize(
    'Após os 7 dias, o contrato se torna irretratável, e as regras de desistência do slide anterior passam a valer.',
    CW - 16 - impW
  );
  doc.text(impLines, 22 + impW, y);
}

// ════════════════════════════════════════
// LAST PAGE — Observações + Assinatura
// ════════════════════════════════════════
function renderSignaturePage(doc: jsPDF, data: PdfData, logoIconData: string | null) {
  doc.addPage();
  addStdHeader(doc, logoIconData);
  let y = 28;
  y = sectionTitle(doc, 'Observações:', y);

  // Navy intro banner
  drawNavyBanner(doc, MARGIN, y, CW, 10, 'O PROPONENTE COMPRADOR declara, para todos os fins de direito, que:');
  y += 15;

  const items = [
    'Tem plena ciência de que o presente documento possui natureza meramente preliminar e declaratória, não constituindo promessa de compra e venda, contrato definitivo ou qualquer obrigação de transferência de propriedade, a qual somente ocorrerá mediante a assinatura da Promessa de Compra e Venda ou instrumento definitivo equivalente;',
    'Reconhece que todas as condições comerciais, jurídicas e financeiras definitivas, incluindo valores, prazos, índices de correção, penalidades, hipóteses de rescisão, direitos e deveres das partes, estarão exclusivamente previstas na Promessa de Compra e Venda, a qual prevalecerá sobre qualquer informação anterior;',
    'Declara estar ciente de que os prazos informados neste momento possuem caráter estimativo e meramente previsional, podendo sofrer alterações em razão de fatores técnicos, administrativos, comerciais, legais ou de mercado, sendo que os prazos válidos e exigíveis serão aqueles expressamente previstos na Promessa de Compra e Venda;',
    'Declara ter sido informado e estar plenamente ciente da existência da taxa de obra, a qual poderá ser cobrada durante o período de construção do empreendimento, conforme previsto na legislação aplicável e no contrato definitivo;',
    'Reconhece que os valores da taxa de obra podem sofrer variações, em razão de fatores como evolução do saldo devedor, índices de atualização, cronograma físico-financeiro da obra e condições do financiamento à produção, não se tratando de valor fixo ou imutável;',
    'Declara ciência de que eventual aprovação de crédito imobiliário, condições de financiamento, taxas, prazos e valores dependem exclusivamente das instituições financeiras, não sendo garantidos pela incorporadora ou construtora;',
    'Reconhece que o presente instrumento tem por finalidade formalizar a intenção de compra, a reserva da unidade (após o pagamento do ato acordado) e a ciência das condições gerais do empreendimento, representando um compromisso de boa-fé entre as partes, sem, contudo, gerar obrigação definitiva de compra ou venda;',
    'Declara que recebeu as informações necessárias de forma clara e suficiente, tendo oportunidade de esclarecer dúvidas antes da assinatura do presente documento.',
  ];
  const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  const indentX = 28;
  const prefixX = 22;
  const textW = CW - (indentX - MARGIN) - 4;

  for (let i = 0; i < items.length; i++) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_DARK);
    doc.text(`${letters[i]}.`, prefixX, y);

    doc.setFont('helvetica', 'normal');
    const bodyLines = doc.splitTextToSize(items[i], textW);
    doc.text(bodyLines, indentX, y);
    y += bodyLines.length * 3.5 + 3;
  }

  // ─── Signature area ───
  y = Math.max(y + 8, 220);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Declaro que tomei ciência das condições apresentadas neste documento.', PW / 2, y, { align: 'center' });
  doc.text('Este documento não possui validade contratual.', PW / 2, y + 5, { align: 'center' });
  y += 18;

  // Build signatories list dynamically
  const mainClient = data.clients.find(c => c.isMainProponent) || data.clients[0];
  const associates = data.clients.filter(c => !c.isMainProponent);

  const signatories: Array<{ label: string; name: string }> = [
    { label: 'Cliente Principal', name: mainClient?.full_name || '' },
    ...associates.map((assoc, i) => ({
      label: assoc.vinculo ? assoc.vinculo : `Associado ${i + 1}`,
      name: assoc.full_name || '',
    })),
    ...(data.hasGuarantor && data.guarantorName
      ? [{ label: 'Fiador', name: data.guarantorName }]
      : []),
  ];

  doc.setDrawColor(...TEXT_DARK);
  doc.setLineWidth(0.4);

  // Electronic signature anchor tags (invisible — white text, size 0.5)
  const sigAnchorMap: Record<string, string> = {
    'Cliente Principal': '${[[ASSINATURA_ELETRONICA][ASSINATURA_CLIENTE]]}',
    'Fiador': '${[[ASSINATURA_ELETRONICA][6][ASSINATURA_ASSOCIADO]]}',
  };
  // Associates get sequential anchors starting at index 1
  let associateAnchorIndex = 1;

  for (let i = 0; i < signatories.length; i += 2) {
    const left = signatories[i];
    const right = signatories[i + 1];

    // Left block — center at x=57
    doc.line(20, y, 95, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_SEC);
    doc.text(left.label, 57, y + 5, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_DARK);
    doc.text(left.name, 57, y + 10, { align: 'center' });

    // Invisible anchor for left signatory
    let leftAnchor: string;
    if (sigAnchorMap[left.label]) {
      leftAnchor = sigAnchorMap[left.label];
    } else {
      leftAnchor = `\${[[ASSINATURA_ELETRONICA][${associateAnchorIndex++}][ASSINATURA_ASSOCIADO]]}`;
    }
    doc.setFontSize(0.5);
    doc.setTextColor(255, 255, 255);
    doc.text(leftAnchor, 57, y + 12, { align: 'center' });

    if (right) {
      doc.line(115, y, 190, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...TEXT_SEC);
      doc.text(right.label, 152, y + 5, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...TEXT_DARK);
      doc.text(right.name, 152, y + 10, { align: 'center' });

      // Invisible anchor for right signatory
      let rightAnchor: string;
      if (sigAnchorMap[right.label]) {
        rightAnchor = sigAnchorMap[right.label];
      } else {
        rightAnchor = `\${[[ASSINATURA_ELETRONICA][${associateAnchorIndex++}][ASSINATURA_ASSOCIADO]]}`;
      }
      doc.setFontSize(0.5);
      doc.setTextColor(255, 255, 255);
      doc.text(rightAnchor, 152, y + 12, { align: 'center' });
    }

    y += 22;
  }
}

// ════════════════════════════════════════
// MAIN EXPORT
// ════════════════════════════════════════
export async function generatePaymentFlowPdf(data: PdfData): Promise<void> {
  // Preload logo images
  let logoIconData: string | null = null;
  let ativo19Data: string | null = null;
  let ativo20Data: string | null = null;

  try {
    logoIconData = await loadImageAsBase64(logoIconUrl);
  } catch {
    // Fallback to drawn icon
  }
  try { ativo19Data = await loadImageAsBase64(ativo19Url); } catch {}
  try { ativo20Data = await loadImageAsBase64(ativo20Url); } catch {}

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Page 1 — Cover
  renderPage1(doc, data, logoIconData);

  // Pages 2..N — Payment Flow Table
  const afterFlowY = renderFlowPages(doc, data, logoIconData);

  // Steps section
  renderStepsSection(doc, afterFlowY, logoIconData);

  // Construction timelines
  renderConstructionPage(doc, logoIconData, ativo19Data, ativo20Data);

  // Desistência
  renderDesistenciaPage(doc, logoIconData);

  // Observações + Assinatura
  renderSignaturePage(doc, data, logoIconData);

  // Add footer to all pages (no bottom bar)
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    addFooter(doc, p, totalPages);
  }

  // Save
  const clientName = (data.clients.find(c => c.isMainProponent) || data.clients[0])?.full_name?.replace(/\s+/g, '_') || 'cliente';
  const hoje = new Date();
  const fileDate = hoje.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }).split('/').reverse().join('-');
  doc.save(`proposta_compra_${clientName}_${fileDate}.pdf`);
}
