import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ProSolutoFlowRow, ProSolutoSummary } from './proSolutoCalculations';
import type { Client, Property, Intermediary } from '@/types/proposal';
import { formatCurrency, formatDate, formatDateFull } from './calculations';
import logoHorizontalUrl from '@/assets/logo_branca_horizontal.png';
import logoIconUrl from '@/assets/logo_branca.png';

// === BRAND COLORS (RGB) ===
const NAVY: [number, number, number] = [26, 47, 94];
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
function addStdHeader(doc: jsPDF, logoHorizData: string | null, logoIconData: string | null) {
  drawGradientRect(doc, 0, 0, PW, 18, NAVY, NAVY_LIGHT);

  if (logoHorizData) {
    try {
      doc.addImage(logoHorizData, 'PNG', MARGIN, 4, 40, 10);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...WHITE);
      doc.text('DOMMA', MARGIN, 12);
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...WHITE);
    doc.text('DOMMA', MARGIN, 12);
  }

  if (logoIconData) {
    try {
      doc.addImage(logoIconData, 'PNG', PW - MARGIN - 14, 3, 14, 12);
    } catch {
      drawMountainIcon(doc, PW - MARGIN - 12, 4, 12, 10);
    }
  } else {
    drawMountainIcon(doc, PW - MARGIN - 12, 4, 12, 10);
  }
}

// ─── Fallback mountain icon ───
function drawMountainIcon(doc: jsPDF, x: number, y: number, w: number, h: number) {
  doc.setFillColor(...WHITE);
  doc.triangle(x + w * 0.35, y, x + w, y + h, x + w * 0.05, y + h, 'F');
  doc.triangle(x + w * 0.65, y + h * 0.25, x + w * 0.95, y + h, x + w * 0.35, y + h, 'F');
}

// ─── Footer ───
function addFooter(doc: jsPDF, pageNum: number, totalPages: number, logoHorizData: string | null, logoIconData: string | null) {
  const footerY = PH - 20;
  doc.setDrawColor(...GRAY_BORDER);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, footerY, PW - MARGIN, footerY);

  // Small logo in footer
  if (logoHorizData) {
    try {
      doc.addImage(logoHorizData, 'PNG', MARGIN, footerY + 2, 22, 5.5);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      doc.setTextColor(...TEXT_SEC);
      doc.text('DOMMA', MARGIN, footerY + 6);
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(...TEXT_SEC);
    doc.text('DOMMA', MARGIN, footerY + 6);
  }
  if (logoIconData) {
    try {
      doc.addImage(logoIconData, 'PNG', MARGIN + 24, footerY + 2, 5.5, 5, undefined, undefined, 0);
    } catch {}
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Este documento não possui validade contratual. Os valores são estimativos e podem variar.', PW / 2, footerY + 6, { align: 'center' });
  doc.text(`Página ${pageNum} de ${totalPages}`, PW - MARGIN, footerY + 6, { align: 'right' });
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
function renderPage1(doc: jsPDF, data: PdfData, logoHorizData: string | null, logoIconData: string | null) {
  const { clients, property, summary } = data;

  // Gradient header
  drawGradientRect(doc, 0, 0, PW, 70, NAVY, NAVY_LIGHT);

  // Logo — smaller "DOMMA" text
  if (logoHorizData) {
    try {
      doc.addImage(logoHorizData, 'PNG', MARGIN, 8, 40, 10);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...WHITE);
      doc.text('DOMMA', MARGIN, 14);
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...WHITE);
    doc.text('DOMMA', MARGIN, 14);
  }

  // Icon
  if (logoIconData) {
    try {
      doc.addImage(logoIconData, 'PNG', PW - MARGIN - 16, 5, 16, 14);
    } catch {
      drawMountainIcon(doc, PW - MARGIN - 14, 5, 14, 12);
    }
  } else {
    drawMountainIcon(doc, PW - MARGIN - 14, 5, 14, 12);
  }

  // Title — "Proposta de compra" BIGGER than DOMMA
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(32);
  doc.setTextColor(...WHITE);
  doc.text('Proposta', MARGIN, 36);
  doc.text('de compra', MARGIN, 50);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Simulação de Fluxo de Pagamento', MARGIN, 60);

  doc.setFontSize(9);
  doc.text(`Data: ${formatDate(data.simulationDate)}`, 148, 24);
  doc.text('Validade: 30 dias', 148, 31);

  let y = 78;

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

    let fy = startY + 12;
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
    const label = assoc.vinculo === 'Cônjuge' ? `Cônjuge` : `Associado ${i + 1}`;
    
    // Check page break
    if (y + 60 > PH - 30) {
      // Won't fit on cover, but keep on same page if possible
    }
    y = renderClientCard(assoc, `Dados do ${label}`, y);
  }

  // Guarantor
  if (data.hasGuarantor && data.guarantorName) {
    const guarantorCardH = 18;
    drawCard(doc, 10, y - 2, 190, guarantorCardH);
    cardTitle(doc, 'Fiador', 16, y + 5);
    labelVal(doc, 'Nome:', data.guarantorName, 16, y + 12);
    labelVal(doc, 'E-mail:', data.guarantorEmail || '—', 100, y + 12);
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
  if (y + finCardH > PH - 30) {
    // Need a new page for financial summary — but renderPage1 is single page
    // We'll just let it overflow for now; in practice cover data should fit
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
function renderFlowPages(doc: jsPDF, data: PdfData, logoHorizData: string | null, logoIconData: string | null): number {
  doc.addPage();
  addStdHeader(doc, logoHorizData, logoIconData);

  let y = 28;
  y = sectionTitle(doc, 'Fluxo de Pagamento Mês a Mês', y);

  const tableBody: (string | { content: string; styles?: any })[][] = [];
  let lastYear = '';

  for (const row of data.flow) {
    const dateObj = new Date(row.date + 'T12:00:00');
    const yearStr = dateObj.getFullYear().toString();

    if (yearStr !== lastYear) {
      lastYear = yearStr;
      tableBody.push([
        { content: `— ${yearStr} —`, styles: { fontStyle: 'bold', fillColor: [...GRAY_BORDER], textColor: [...NAVY], colSpan: 6, halign: 'center' } } as any,
        '', '', '', '', '',
      ]);
    }

    tableBody.push([
      row.month.toString(),
      formatDateFull(row.date),
      row.proSolutoPayment > 0 ? formatCurrency(Math.round(row.proSolutoPayment * 100) / 100) : '—',
      row.constructionFee > 0 ? formatCurrency(Math.round(row.constructionFee * 100) / 100) : '—',
      formatCurrency(Math.round(row.total * 100) / 100),
      row.notes || '',
    ]);
  }

  autoTable(doc, {
    startY: y,
    head: [['Mês', 'Data', 'Pró-Soluto', 'Previsão de Tx de Obra', 'Total Comprometido', 'Obs.']],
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
      0: { halign: 'center', cellWidth: 12 },
      1: { halign: 'left', cellWidth: 28 },
      2: { halign: 'right', cellWidth: 32 },
      3: { halign: 'right', cellWidth: 38 },
      4: { halign: 'right', cellWidth: 38, fontStyle: 'bold' },
      5: { halign: 'left', cellWidth: 'auto', fontSize: 7 },
    },
    alternateRowStyles: {
      fillColor: [...GRAY_BG],
    },
    margin: { left: MARGIN, right: MARGIN, bottom: 28 },
    rowPageBreak: 'avoid',
    didParseCell(hookData) {
      if (hookData.row.section === 'body' && hookData.row.raw) {
        const rawFirst = hookData.row.raw[0];
        if (typeof rawFirst === 'object') return;
        const flowIndex = data.flow.findIndex(r => r.month.toString() === rawFirst);
        if (flowIndex >= 0) {
          const flowRow = data.flow[flowIndex];
          if (flowRow.isConstructionFeeOverLimit || flowRow.notes?.includes('ALERTA')) {
            hookData.cell.styles.fillColor = [...ALERT_BG];
            if (hookData.column.index === 4 || hookData.column.index === 5) {
              hookData.cell.styles.textColor = [...ORANGE];
              hookData.cell.styles.fontStyle = 'bold';
            }
          }
        }
      }
    },
    didDrawPage() {
      addStdHeader(doc, logoHorizData, logoIconData);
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
function renderStepsSection(doc: jsPDF, startY: number, logoHorizData: string | null, logoIconData: string | null): void {
  const STEPS_HEIGHT = 170;
  let y = startY;

  if (y + STEPS_HEIGHT > PH - 20) {
    doc.addPage();
    addStdHeader(doc, logoHorizData, logoIconData);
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
      addStdHeader(doc, logoHorizData, logoIconData);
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
function renderConstructionPage(doc: jsPDF, logoHorizData: string | null, logoIconData: string | null) {
  doc.addPage();
  addStdHeader(doc, logoHorizData, logoIconData);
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

  // Simple house icon
  doc.setFillColor(...NAVY);
  doc.rect(houseX + 2, iconY + 4, 12, 10, 'F');
  doc.triangle(houseX, iconY + 4, houseX + 16, iconY + 4, houseX + 8, iconY - 2, 'F');
  doc.setFillColor(...WHITE);
  doc.rect(houseX + 5, iconY + 6, 3, 3, 'F');
  doc.rect(houseX + 10, iconY + 6, 3, 3, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Marco Inicial', houseX + 8, iconY + 20, { align: 'center' });

  // Timeline bar
  doc.setFillColor(...NAVY);
  doc.roundedRect(barX, iconY + 5, barW, 8, 3, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...WHITE);
  doc.text('1.095 dias (equivalente a 36 meses)', barX + barW / 2, iconY + 11, { align: 'center' });

  // Building icon
  doc.setFillColor(...NAVY);
  doc.rect(buildingX + 2, iconY + 2, 12, 12, 'F');
  doc.setFillColor(...WHITE);
  doc.rect(buildingX + 4, iconY + 4, 2.5, 2.5, 'F');
  doc.rect(buildingX + 8, iconY + 4, 2.5, 2.5, 'F');
  doc.rect(buildingX + 4, iconY + 8, 2.5, 2.5, 'F');
  doc.rect(buildingX + 8, iconY + 8, 2.5, 2.5, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Conclusão da Obra', buildingX + 8, iconY + 20, { align: 'center' });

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
function renderDesistenciaPage(doc: jsPDF, logoHorizData: string | null, logoIconData: string | null) {
  doc.addPage();
  addStdHeader(doc, logoHorizData, logoIconData);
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
  // First part normal
  const pq1 = 'O empreendimento está submetido ao regime de ';
  const pq2 = 'Patrimônio de Afetação.';
  const pq3 = ' Isso significa que os recursos da obra são separados do patrimônio da incorporadora, protegendo a construção. A lei permite uma multa maior nesses casos (Lei 13.786/18).';
  const fullPqText = pq1 + pq2 + pq3;
  const pqLines = doc.splitTextToSize(fullPqText, CW - 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text(pqLines, 22, y);

  // Draw underline under "Patrimônio de Afetação." on the first line where it appears
  const pq1W = doc.getTextWidth(pq1);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const pq2W = doc.getTextWidth(pq2);
  // Bold overlay for "Patrimônio de Afetação."
  doc.text(pq2, 22 + pq1W, y);
  // Underline
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.3);
  doc.line(22 + pq1W, y + 1, 22 + pq1W + pq2W, y + 1);

  y += pqLines.length * 3.5 + 5;

  // Prazo para Restituição
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Prazo para Restituição:', 22, y);
  const restLabelW = doc.getTextWidth('Prazo para Restituição: ');
  doc.setFont('helvetica', 'normal');
  const restFullText = 'O valor a ser restituído (após as deduções) será pago em até 30 ';
  const restBold = 'dias após a expedição do Habite-se';
  const restCombined = restFullText + restBold;
  const restLines = doc.splitTextToSize(restCombined, CW - 20 - restLabelW);
  doc.text(restLines, 22 + restLabelW, y);

  // Bold + underline "dias após a expedição do Habite-se" on the last line
  if (restLines.length > 0) {
    const lastLine = restLines[restLines.length - 1];
    const boldStart = lastLine.indexOf('dias após');
    if (boldStart >= 0) {
      const beforeBold = lastLine.substring(0, boldStart);
      const boldText = lastLine.substring(boldStart);
      const beforeW = doc.getTextWidth(beforeBold);
      const lastLineY = y + (restLines.length - 1) * 3.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...TEXT_DARK);
      const boldW = doc.getTextWidth(boldText);
      doc.text(boldText, 22 + restLabelW + beforeW, lastLineY);
      doc.setDrawColor(...NAVY);
      doc.setLineWidth(0.3);
      doc.line(22 + restLabelW + beforeW, lastLineY + 1, 22 + restLabelW + beforeW + boldW, lastLineY + 1);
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
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_DARK);
  doc.text(oqLines, 28, y + 12);

  // Bold overlay "7 dias corridos após" on the line where it appears
  for (let li = 0; li < oqLines.length; li++) {
    const line = oqLines[li];
    const boldIdx = line.indexOf('7 dias corridos após');
    if (boldIdx >= 0) {
      const before = line.substring(0, boldIdx);
      const boldPart = '7 dias corridos após';
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const beforeW = doc.getTextWidth(before);
      doc.setFont('helvetica', 'bold');
      const boldPartW = doc.getTextWidth(boldPart);
      const lineY = y + 12 + li * 3.5;
      doc.text(boldPart, 28 + beforeW, lineY);
      break;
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
function renderSignaturePage(doc: jsPDF, data: PdfData, logoHorizData: string | null, logoIconData: string | null) {
  doc.addPage();
  addStdHeader(doc, logoHorizData, logoIconData);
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

  // Left signature
  doc.setDrawColor(...TEXT_DARK);
  doc.setLineWidth(0.4);
  doc.line(25, y, 95, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Cliente (Proponente 1)', 60, y + 5, { align: 'center' });

  const mainClient = data.clients.find(c => c.isMainProponent) || data.clients[0];
  doc.setFont('helvetica', 'bold');
  doc.text(mainClient?.full_name || '', 60, y + 10, { align: 'center' });

  // Right signature
  doc.line(115, y, 185, y);
  doc.setFont('helvetica', 'normal');
  doc.text('Representante Legal – Domma', 150, y + 5, { align: 'center' });
}

// ════════════════════════════════════════
// MAIN EXPORT
// ════════════════════════════════════════
export async function generatePaymentFlowPdf(data: PdfData): Promise<void> {
  // Preload logo images
  let logoHorizData: string | null = null;
  let logoIconData: string | null = null;

  try {
    logoHorizData = await loadImageAsBase64(logoHorizontalUrl);
  } catch {
    // Fallback to text
  }
  try {
    logoIconData = await loadImageAsBase64(logoIconUrl);
  } catch {
    // Fallback to drawn icon
  }

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Page 1 — Cover
  renderPage1(doc, data, logoHorizData, logoIconData);

  // Pages 2..N — Payment Flow Table
  const afterFlowY = renderFlowPages(doc, data, logoHorizData, logoIconData);

  // Steps section
  renderStepsSection(doc, afterFlowY, logoHorizData, logoIconData);

  // Construction timelines
  renderConstructionPage(doc, logoHorizData, logoIconData);

  // Desistência
  renderDesistenciaPage(doc, logoHorizData, logoIconData);

  // Observações + Assinatura
  renderSignaturePage(doc, data, logoHorizData, logoIconData);

  // Add footers and bottom bar to all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    addFooter(doc, p, totalPages, logoHorizData, logoIconData);
    drawBottomBar(doc);
  }

  // Save
  const clientName = (data.clients.find(c => c.isMainProponent) || data.clients[0])?.full_name?.replace(/\s+/g, '_') || 'cliente';
  const hoje = new Date();
  const fileDate = hoje.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }).split('/').reverse().join('-');
  doc.save(`proposta_compra_${clientName}_${fileDate}.pdf`);
}
