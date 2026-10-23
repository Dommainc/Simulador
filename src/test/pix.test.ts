import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cnpjCompleto, dadosPixDe, formatarCnpj } from '@/lib/pix';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf-8');

describe('CNPJ da chave PIX', () => {
  it('formata enquanto se digita e ignora o que não é dígito', () => {
    expect(formatarCnpj('38')).toBe('38');
    expect(formatarCnpj('38659')).toBe('38.659');
    expect(formatarCnpj('38659633')).toBe('38.659.633');
    expect(formatarCnpj('386596330001')).toBe('38.659.633/0001');
    expect(formatarCnpj('38659633000189')).toBe('38.659.633/0001-89');
    expect(formatarCnpj('38.659.633/0001-89')).toBe('38.659.633/0001-89');
    expect(formatarCnpj('38659633000189999')).toBe('38.659.633/0001-89');
  });

  it('exige os 14 dígitos', () => {
    expect(cnpjCompleto('38.659.633/0001-89')).toBe(true);
    expect(cnpjCompleto('38.659.633/0001')).toBe(false);
    expect(cnpjCompleto('')).toBe(false);
  });
});

describe('dadosPixDe', () => {
  it('sem chave não há PIX', () => {
    expect(dadosPixDe(null)).toBeNull();
    expect(dadosPixDe({ spe_nome: 'SPE Liv Primavera', pix_cnpj: null, pix_banco: 'Itaú' })).toBeNull();
    expect(dadosPixDe({ spe_nome: 'SPE', pix_cnpj: '  ', pix_banco: 'Itaú' })).toBeNull();
  });

  it('devolve favorecido, CNPJ formatado e banco', () => {
    expect(dadosPixDe({ spe_nome: 'SPE Liv Primavera', pix_cnpj: '48519392000126', pix_banco: 'Itaú' })).toEqual({
      favorecido: 'SPE Liv Primavera',
      cnpj: '48.519.392/0001-26',
      banco: 'Itaú',
    });
  });
});

describe('PIX no banco e no PDF', () => {
  const migration = ler('supabase/migrations/20261023b_pix_empreendimento.sql');

  it('a migração cria as três colunas e traz as 7 SPEs', () => {
    for (const coluna of ['spe_nome', 'pix_cnpj', 'pix_banco']) {
      expect(migration).toContain(`ADD COLUMN IF NOT EXISTS ${coluna}`);
    }
    for (const cnpj of [
      '38.659.633/0001-89', '41.916.228/0001-03', '48.519.392/0001-26', '51.717.702/0001-21',
      '59.411.136/0001-37', '30.109.326/0001-12', '55.421.070/0001-05',
    ]) {
      expect(migration).toContain(cnpj);
    }
  });

  it('a carga nunca sobrescreve o que já foi preenchido e só aplica nome sem ambiguidade', () => {
    expect(migration).toContain('pix_cnpj  = COALESCE(pix_cnpj,  r.cnpj)');
    expect(migration).toContain('IF achados = 1 THEN');
  });

  it('o PDF mostra o PIX dentro de Dados do Imóvel, só quando há chave', () => {
    const pdf = ler('src/lib/pdfGenerator.ts');
    expect(pdf).toContain("const imovelH = pix ? 136 : 76;");
    expect(pdf).toContain("field('Chave PIX (CNPJ):', pix.cnpj");
    expect(pdf).toContain('buscarPixDoEmpreendimento(dados.property)');
  });
});
