import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  BorderStyle,
  HeadingLevel,
  ShadingType,
  VerticalAlign,
  PageBreak,
  ImageRun,
} from 'docx';
import { saveAs } from 'file-saver';
import type { ProSolutoFlowRow, ProSolutoSummary } from './proSolutoCalculations';
import type { Client, Property, Intermediary } from '@/types/proposal';
import { formatCurrency, formatDate, formatDateFull } from './calculations';
import { ultimoMesComEntrada } from './parcelasEntrada';
import dommaLogo from '@/assets/simbolo-domma.png';

// Brand colors (hex)
const NAVY = '1E3A5F';
const GRAPHITE = '374151';
const WHITE = 'FFFFFF';
const LIGHT_GRAY = 'F3F4F6';
const ACCENT_BLUE = '3B82F6';
const ALERT_RED_BG = 'FEE2E2';
const ALERT_RED_TEXT = '991B1B';

interface DocxData {
  clients: Client[];
  property: Property;
  intermediary: Intermediary;
  summary: ProSolutoSummary;
  flow: ProSolutoFlowRow[];
  simulationDate: string;
  constructionMonths: number;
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
}

// ── Helpers ──

const noBorder = {
  top: { style: BorderStyle.NONE, size: 0, color: WHITE },
  bottom: { style: BorderStyle.NONE, size: 0, color: WHITE },
  left: { style: BorderStyle.NONE, size: 0, color: WHITE },
  right: { style: BorderStyle.NONE, size: 0, color: WHITE },
};

const thinBorder = {
  top: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
  bottom: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
  left: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
  right: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
};

function labelValueCell(label: string, value: string, widthPct: number): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    borders: noBorder,
    children: [
      new Paragraph({
        spacing: { after: 20 },
        children: [new TextRun({ text: label, size: 14, color: '9CA3AF', font: 'Arial' })],
      }),
      new Paragraph({
        children: [new TextRun({ text: value, size: 18, bold: true, color: GRAPHITE, font: 'Arial' })],
      }),
    ],
  });
}

function sectionHeading(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 300, after: 100 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: ACCENT_BLUE } },
    children: [
      new TextRun({ text, bold: true, size: 22, color: NAVY, font: 'Arial' }),
    ],
  });
}

function cardTable(rows: TableRow[]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 1, color: 'DCDCDC' },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: 'DCDCDC' },
      left: { style: BorderStyle.SINGLE, size: 1, color: 'DCDCDC' },
      right: { style: BorderStyle.SINGLE, size: 1, color: 'DCDCDC' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: WHITE },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: WHITE },
    },
    rows,
  });
}

function highlightBar(label: string, value: string, bgColor = NAVY): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.SOLID, color: bgColor, fill: bgColor },
            borders: noBorder,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                children: [new TextRun({ text: label, bold: true, size: 20, color: WHITE, font: 'Arial' })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.SOLID, color: bgColor, fill: bgColor },
            borders: noBorder,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({ text: value, bold: true, size: 20, color: WHITE, font: 'Arial' })],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

// ── Build sections ──

function buildHeader(data: DocxData): Paragraph[] {
  return [
    new Paragraph({ spacing: { after: 60 } }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({ text: 'Intenção de Compra', bold: true, size: 28, color: NAVY, font: 'Arial' }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({ text: 'Simulação de Fluxo de Pagamento', size: 17, color: '9CA3AF', font: 'Arial' }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 200 },
      children: [
        new TextRun({ text: `Data: ${formatDate(data.simulationDate)}  |  Validade: 30 dias`, size: 16, color: '9CA3AF', font: 'Arial' }),
      ],
    }),
  ];
}

function buildClientSection(client: Client, title: string): (Paragraph | Table)[] {
  return [
    sectionHeading(title),
    cardTable([
      new TableRow({
        children: [
          labelValueCell('Nome Completo', client.full_name, 34),
          labelValueCell('CPF', client.cpf || '—', 33),
          labelValueCell('RG', client.rg || '—', 33),
        ],
      }),
      new TableRow({
        children: [
          labelValueCell('Telefone', client.phone || '—', 34),
          labelValueCell('E-mail', client.email || '—', 33),
          labelValueCell('Profissão', client.profissao || '—', 33),
        ],
      }),
      new TableRow({
        children: [
          labelValueCell('Estado Civil', client.estado_civil || '—', 34),
          labelValueCell('Renda Mensal', formatCurrency(client.monthly_income), 33),
          labelValueCell('Endereço', client.address || '—', 33),
        ],
      }),
    ]),
  ];
}

function buildFinancialSummary(data: DocxData): (Paragraph | Table)[] {
  const rows = [
    ['Valor de Venda', formatCurrency(data.summary.saleValue)],
    ['(−) Financiamento', formatCurrency(data.summary.financedValue)],
    ['(−) Subsídio', formatCurrency(data.summary.subsidy)],
    ['(−) FGTS', formatCurrency(data.summary.fgts)],
    ['(−) Desconto', formatCurrency(data.summary.discount)],
    ['(−) Entrada (Ato)', formatCurrency(data.summary.entryAto || 0)],
    ['(+) Documentação (5%)', formatCurrency(data.summary.documentationCost)],
  ];

  const tableRows = rows.map(([label, value]) =>
    new TableRow({
      children: [
        new TableCell({
          width: { size: 60, type: WidthType.PERCENTAGE },
          borders: noBorder,
          children: [new Paragraph({ children: [new TextRun({ text: label, size: 18, color: GRAPHITE, font: 'Arial' })] })],
        }),
        new TableCell({
          width: { size: 40, type: WidthType.PERCENTAGE },
          borders: noBorder,
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [new TextRun({ text: value, bold: true, size: 18, color: GRAPHITE, font: 'Arial' })],
            }),
          ],
        }),
      ],
    })
  );

  const elements: (Paragraph | Table)[] = [
    sectionHeading('Resumo Financeiro'),
    cardTable(tableRows),
  ];

  if (data.hasResidualBalance && data.residualBalance) {
    elements.push(
      new Paragraph({
        spacing: { before: 100 },
        children: [new TextRun({ text: `⚠ Saldo Residual: ${formatCurrency(data.residualBalance)}`, bold: true, size: 16, color: ALERT_RED_TEXT, font: 'Arial' })],
      })
    );
  }

  // Derivado do fluxo, não de um valor configurado — a entrada é toda manual,
  // então o "prazo" real é a última parcela lançada.
  const ultimaParcela = ultimoMesComEntrada(data.flow);
  const prazoTexto = ultimaParcela !== null ? `${ultimaParcela} meses` : 'a combinar';

  elements.push(
    highlightBar('PRÓ-SOLUTO REAL', formatCurrency(data.summary.proSolutoReal)),
    new Paragraph({
      spacing: { before: 80, after: 200 },
      children: [
        new TextRun({
          text: `Prazo Pró-Soluto: ${prazoTexto}  |  Prazo da Obra: ${data.constructionMonths} meses`,
          size: 16,
          color: GRAPHITE,
          font: 'Arial',
        }),
      ],
    })
  );

  return elements;
}

function buildFlowTable(data: DocxData): (Paragraph | Table)[] {
  const headerCells = ['Mês', 'Data', '% Evol.', 'Pró-Soluto', 'Taxa Obra', 'Total', 'Obs.'];
  const colWidths = [8, 16, 10, 18, 16, 18, 14];

  const headerRow = new TableRow({
    tableHeader: true,
    children: headerCells.map((text, i) =>
      new TableCell({
        width: { size: colWidths[i], type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.SOLID, color: NAVY, fill: NAVY },
        borders: thinBorder,
        verticalAlign: VerticalAlign.CENTER,
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text, bold: true, size: 16, color: WHITE, font: 'Arial' })],
          }),
        ],
      })
    ),
  });

  const bodyRows: TableRow[] = [];
  let lastYear = '';

  for (const row of data.flow) {
    const dateObj = new Date(row.date + 'T12:00:00');
    const yearStr = dateObj.getFullYear().toString();

    if (yearStr !== lastYear) {
      lastYear = yearStr;
      bodyRows.push(
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 7,
              shading: { type: ShadingType.SOLID, color: 'E5E7EB', fill: 'E5E7EB' },
              borders: thinBorder,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: `— ${yearStr} —`, bold: true, size: 16, color: NAVY, font: 'Arial' })],
                }),
              ],
            }),
          ],
        })
      );
    }

    const isAlert = row.isConstructionFeeOverLimit;
    const bgColor = isAlert ? ALERT_RED_BG : bodyRows.length % 2 === 0 ? LIGHT_GRAY : WHITE;
    const textColor = isAlert ? ALERT_RED_TEXT : GRAPHITE;

    const cellValues = [
      row.month.toString(),
      formatDateFull(row.date),
      row.evolutionPercentage > 0 ? `${row.evolutionPercentage.toFixed(0)}%` : '—',
      row.proSolutoPayment > 0 ? formatCurrency(Math.round(row.proSolutoPayment * 100) / 100) : '—',
      row.constructionFee > 0 ? formatCurrency(Math.round(row.constructionFee * 100) / 100) : '—',
      formatCurrency(Math.round(row.total * 100) / 100),
      row.notes || '',
    ];

    const aligns = [
      AlignmentType.CENTER,
      AlignmentType.LEFT,
      AlignmentType.RIGHT,
      AlignmentType.RIGHT,
      AlignmentType.RIGHT,
      AlignmentType.RIGHT,
      AlignmentType.LEFT,
    ];

    bodyRows.push(
      new TableRow({
        children: cellValues.map((text, i) =>
          new TableCell({
            width: { size: colWidths[i], type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.SOLID, color: bgColor, fill: bgColor },
            borders: thinBorder,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: aligns[i],
                children: [
                  new TextRun({
                    text,
                    size: i === 5 ? 16 : 15,
                    bold: i === 5,
                    color: textColor,
                    font: 'Arial',
                  }),
                ],
              }),
            ],
          })
        ),
      })
    );
  }

  return [
    new Paragraph({ children: [new PageBreak()] }),
    sectionHeading('Fluxo de Pagamento Mês a Mês'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [headerRow, ...bodyRows],
    }),
    new Paragraph({
      spacing: { before: 100 },
      children: [
        new TextRun({
          text: 'A Taxa de Obra é um valor estimado baseado na evolução física da obra e na liberação de recursos pelo banco, podendo sofrer variações conforme o índice de correção (TR/IPCA) e o ritmo da construção.',
          italics: true,
          size: 14,
          color: '9CA3AF',
          font: 'Arial',
        }),
      ],
    }),
  ];
}

function buildSignatures(data: DocxData): (Paragraph | Table)[] {
  const mainClient = data.clients.find((c) => c.isMainProponent) || data.clients[0];
  const signatures: { label: string; name: string }[] = [];

  if (mainClient) signatures.push({ label: 'Proponente Principal', name: mainClient.full_name });
  if (data.clients.length > 1) {
    const second = data.clients.find((c) => !c.isMainProponent) || data.clients[1];
    if (second) signatures.push({ label: second.vinculo || 'Segundo Proponente', name: second.full_name });
  }
  if (data.hasGuarantor && (data.guarantorName || data.guarantorEmail)) {
    signatures.push({ label: 'Fiador', name: data.guarantorName || '________________________________' });
  }
  signatures.push({ label: 'Representante Legal – Domma', name: '________________________________' });

  const elements: Paragraph[] = [
    new Paragraph({ spacing: { before: 400 } }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [
        new TextRun({ text: 'Declaro que tomei ciência das condições apresentadas neste documento.', italics: true, size: 16, color: '9CA3AF', font: 'Arial' }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 300 },
      children: [
        new TextRun({ text: 'Este documento não possui validade contratual.', italics: true, size: 16, color: '9CA3AF', font: 'Arial' }),
      ],
    }),
  ];

  for (const sig of signatures) {
    elements.push(
      new Paragraph({ spacing: { before: 200 } }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 10 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 1, color: GRAPHITE } },
        children: [new TextRun({ text: ' ', size: 18, font: 'Arial' })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 10 },
        children: [new TextRun({ text: sig.label, bold: true, size: 17, color: NAVY, font: 'Arial' })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
        children: [new TextRun({ text: sig.name, size: 15, color: GRAPHITE, font: 'Arial' })],
      })
    );
  }

  return elements;
}

// ── Main export ──

export async function generatePaymentFlowDocx(data: DocxData): Promise<void> {
  const mainClient = data.clients.find((c) => c.isMainProponent) || data.clients[0];

  // Build all sections
  const children: (Paragraph | Table)[] = [];

  // Try to load logo as image
  try {
    const response = await fetch(dommaLogo);
    const blob = await response.blob();
    const arrayBuffer = await blob.arrayBuffer();
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 100 },
        children: [
          new ImageRun({
            data: arrayBuffer,
            transformation: { width: 120, height: 72 },
            type: 'png',
          }),
        ],
      })
    );
  } catch {
    // Logo unavailable, skip
  }

  children.push(...buildHeader(data));

  // Main client
  if (mainClient) {
    children.push(...buildClientSection(mainClient, 'Dados do Proponente'));
  }

  // Co-proponent
  if (data.clients.length > 1) {
    const second = data.clients.find((c) => !c.isMainProponent) || data.clients[1];
    if (second) {
      const vinculo = second.vinculo || 'Segundo Proponente';
      children.push(...buildClientSection(second, `Dados do Co-proponente (${vinculo})`));
    }
  }

  // Modalidade
  if (data.modalidade) {
    children.push(
      sectionHeading('Dados Adicionais'),
      highlightBar('Modalidade de Venda', data.modalidade)
    );
  }

  // Fiador
  if (data.hasGuarantor && (data.guarantorName || data.guarantorEmail)) {
    children.push(
      cardTable([
        new TableRow({
          children: [
            labelValueCell('Fiador', data.guarantorName || '—', 50),
            labelValueCell('E-mail do Fiador', data.guarantorEmail || '—', 50),
          ],
        }),
      ])
    );
  }

  // Property
  children.push(sectionHeading('Dados do Imóvel'));
  const propCells = [labelValueCell('Empreendimento', data.property.empreendimento_name || '—', 50)];
  if (data.property.block && data.property.unit) {
    propCells.push(labelValueCell('Bloco / Unidade', `${data.property.block} / ${data.property.unit}`, 50));
  } else {
    propCells.push(labelValueCell('', '', 50));
  }
  children.push(cardTable([new TableRow({ children: propCells })]));

  // Income limits
  if (data.monthlyIncomeCeiling && data.commitmentPercentage) {
    children.push(sectionHeading('Limites de Comprometimento'));
    const limitCells = [];
    if (data.totalFamilyIncome) {
      limitCells.push(labelValueCell('Renda Familiar', formatCurrency(data.totalFamilyIncome), 34));
    }
    limitCells.push(labelValueCell('Comprometimento', `${data.commitmentPercentage}% da renda`, 33));
    limitCells.push(labelValueCell('Teto Mensal', formatCurrency(data.monthlyIncomeCeiling), 33));
    children.push(cardTable([new TableRow({ children: limitCells })]));
  }

  // Financial summary
  children.push(...buildFinancialSummary(data));

  // Flow table
  children.push(...buildFlowTable(data));

  // Signatures
  children.push(...buildSignatures(data));

  // Footer
  const generatedAt = new Date().toLocaleString('pt-BR');
  children.push(
    new Paragraph({ spacing: { before: 300 } }),
    new Paragraph({
      spacing: { after: 20 },
      children: [
        new TextRun({
          text: `Gerado em: ${generatedAt}${data.simulationId ? '  |  ID: ' + data.simulationId.substring(0, 8) : ''}`,
          italics: true,
          size: 14,
          color: '9CA3AF',
          font: 'Arial',
        }),
      ],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: 'Este documento não possui validade contratual. Os valores são estimativos e podem variar.',
          italics: true,
          size: 14,
          color: '9CA3AF',
          font: 'Arial',
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const clientName = mainClient?.full_name?.replace(/\s+/g, '_') || 'cliente';
  const fileName = `fluxo_pagamento_${clientName}_${new Date().toISOString().split('T')[0]}.docx`;
  saveAs(blob, fileName);
}
