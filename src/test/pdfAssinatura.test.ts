import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  clientesParaAssinar,
  marcadorAssinatura,
  marcadorTermo,
  marcadoresDoPdf,
} from '@/lib/marcadoresAssinatura';

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8');

describe('marcadores de assinatura', () => {
  it('um marcador por cliente, na ordem', () => {
    expect(marcadorAssinatura(1)).toBe('/assina_1/');
    expect(marcadorAssinatura(3)).toBe('/assina_3/');
    expect(marcadorTermo(2)).toBe('/termo_2/');
    expect(marcadoresDoPdf(3, 'normal').assinatura).toEqual(['/assina_1/', '/assina_2/', '/assina_3/']);
  });

  it('só a Venda Futura tem marcadores do termo', () => {
    expect(marcadoresDoPdf(2, 'normal').termo).toEqual([]);
    expect(marcadoresDoPdf(2, 'direta').termo).toEqual([]);
    expect(marcadoresDoPdf(2, 'futura').termo).toEqual(['/termo_1/', '/termo_2/']);
  });

  it('o titular assina primeiro, os demais na ordem do cadastro', () => {
    const lista = [
      { nome: 'Associado 1' },
      { nome: 'Titular', isMainProponent: true },
      { nome: 'Associado 2' },
    ];
    expect(clientesParaAssinar(lista).map((c) => c.nome)).toEqual(['Titular', 'Associado 1', 'Associado 2']);
  });

  it('sem titular marcado, o primeiro da lista é o titular; lista vazia não quebra', () => {
    const semTitular: { nome: string; isMainProponent?: boolean }[] = [{ nome: 'A' }, { nome: 'B' }];
    expect(clientesParaAssinar(semTitular).map((c) => c.nome)).toEqual(['A', 'B']);
    expect(clientesParaAssinar([])).toEqual([]);
  });
});

describe('PDF com assinatura dos clientes (inspeção de fonte)', () => {
  const pdf = ler('src/lib/pdfGenerator.ts');

  it('a página de Observações leva a assinatura dos clientes em todas as variantes', () => {
    expect(pdf).toMatch(/renderObservacoes\(doc, assets, data\.clients, tipo === 'direta'\)/);
    expect(pdf).toMatch(/blocosDeAssinatura\(doc, a, clientes, ya \+ 34, marcadorAssinatura\)/);
  });

  it('o termo da Venda Futura leva marcadores próprios', () => {
    // Uma linha por proponente, com o marcador do termo (marcadorTermo) sobre a linha.
    expect(pdf).not.toContain('assinaturaVendedora');
    expect(pdf).toMatch(/clientesParaAssinar\(data\.clients\)\.forEach\(\(c, i\) => \{\s*bloco\(termo\.assinaturaComprador, marcadorTermo\(i \+ 1\)/);
  });

  it('o marcador é texto branco de corpo mínimo, sobre a linha', () => {
    expect(pdf).toMatch(/txt\(doc, 'r', 1, WHITE, marcador\(i \+ 1\), 98, y - 3\)/);
  });

  it('os blocos seguem a ordem de assinatura e abrem página quando não cabem', () => {
    expect(pdf).toContain('clientesParaAssinar(clientes).forEach');
    expect(pdf).toMatch(/y \+ ALTURA_BLOCO_ASSINATURA > CONTENT_BOTTOM/);
  });

  it('o PDF para assinatura é sempre o oficial: sem marca d\'água e recusa simulação cancelada', () => {
    const inicio = pdf.indexOf('export async function gerarPdfIntencaoBase64');
    const corpo = pdf.slice(inicio);
    expect(corpo).toContain('montarPdfIntencao(dados, false)');
    expect(corpo).toMatch(/if \(watermark\) throw new Error\('Esta simulação foi cancelada/);
  });

  it('baixar o PDF continua funcionando como antes', () => {
    expect(pdf).toMatch(/export async function generatePaymentFlowPdf\(dados: PdfData, watermark\?: boolean\): Promise<void>/);
    expect(pdf).toContain('doc.save(nomeArquivo)');
  });
});
