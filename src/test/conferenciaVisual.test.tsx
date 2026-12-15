import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ConferenciaDetalhe, ConferenciaRodape } from '@/components/admin/ConferenciaDetalhe';
import { ConferenciaResumo, SeloResultado } from '@/components/admin/ConferenciaResumo';
import type { DocumentoConferido } from '@/lib/conferenciaTipos';
import { conferirDocumento, listarDocumentos, resultadoDoVeredito } from '@/lib/conferenciaVisual';

afterEach(cleanup);

const identidade: DocumentoConferido = {
  arquivo: 'IDT.pdf',
  tipo_cv: 'CNH/RG/CPF',
  achados: [
    { campo: 'Observações da leitura', status: 'INFO', detalhe: 'Foto com reflexo' },
    { campo: 'Nome', status: 'OK', valor_cv: 'ANA', valor_doc: 'ANA' },
    { campo: 'Logradouro', status: 'ATENCAO', valor_cv: 'Rua A', valor_doc: 'RUA A 5', detalhe: 'similaridade 79%' },
    { campo: 'Data de nascimento', status: 'DIVERGENTE', valor_cv: '25/12/1992', valor_doc: '25/12/1993' },
  ],
};
const renda: DocumentoConferido = {
  arquivo: 'REN.pdf',
  tipo_cv: 'Comprovante de Renda',
  achados: [{ campo: 'Renda informada', status: 'NAO_VERIFICADO', detalhe: 'O documento não mostra o valor.' }],
};
const residencia: DocumentoConferido = {
  arquivo: 'CR.pdf',
  tipo_cv: 'Comprovante de Residência',
  achados: [{ campo: 'CEP', status: 'OK' }],
};

describe('resultado: correto, incorreto ou conferir', () => {
  it('o veredito do agente vira uma das três respostas', () => {
    expect(resultadoDoVeredito('OK')).toBe('CORRETO');
    expect(resultadoDoVeredito('DIVERGENCIA')).toBe('INCORRETO');
    expect(resultadoDoVeredito('REVISAR')).toBe('CONFERIR');
    expect(resultadoDoVeredito('INCOMPLETO')).toBe('CONFERIR');
  });

  it('o documento com divergência é incorreto e traz os pontos, a divergência primeiro', () => {
    const d = conferirDocumento(identidade);
    expect(d.resultado).toBe('INCORRETO');
    expect(d.pontos.map((p) => p.campo)).toEqual(['Data de nascimento', 'Logradouro']);
  });

  it('sem divergência mas com dúvida, é conferir; só com o que bate, é correto', () => {
    expect(conferirDocumento(renda).resultado).toBe('CONFERIR');
    expect(conferirDocumento(residencia).resultado).toBe('CORRETO');
  });

  it('documento em que nada foi confirmado não passa como correto', () => {
    expect(conferirDocumento({ arquivo: 'x.pdf', achados: [] }).resultado).toBe('CONFERIR');
    expect(conferirDocumento({ arquivo: 'y.pdf', achados: undefined as never }).resultado).toBe('CONFERIR');
  });

  it('os incorretos vêm primeiro, depois os a conferir, depois os corretos', () => {
    expect(listarDocumentos([residencia, renda, identidade]).map((d) => d.arquivo)).toEqual(['IDT.pdf', 'REN.pdf', 'CR.pdf']);
    expect(listarDocumentos(null)).toEqual([]);
  });
});

describe('ConferenciaResumo', () => {
  it('responde direto', () => {
    render(<ConferenciaResumo veredito="DIVERGENCIA" geradoEm="2026-12-02T14:35:00Z" />);
    expect(screen.getByText('Não está correto')).toBeTruthy();
    expect(screen.getByText(/Conferido em 02\/12\/2026/)).toBeTruthy();
  });

  it('o selo da lista usa as mesmas palavras', () => {
    render(
      <>
        <SeloResultado veredito="OK" />
        <SeloResultado veredito="INCOMPLETO" />
      </>,
    );
    expect(screen.getByText('Correto')).toBeTruthy();
    expect(screen.getByText('Conferir')).toBeTruthy();
  });
});

describe('ConferenciaDetalhe', () => {
  it('mostra tudo de uma vez, sem nada para expandir', () => {
    render(<ConferenciaDetalhe documentos={[residencia, renda, identidade]} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Incorreto')).toBeTruthy();
    expect(screen.getByText('Conferir')).toBeTruthy();
    expect(screen.getByText('Correto')).toBeTruthy();
    expect(screen.getByText('25/12/1992')).toBeTruthy();
    expect(screen.getByText('25/12/1993')).toBeTruthy();
    expect(screen.getByText('O documento não mostra o valor.')).toBeTruthy();
    expect(screen.getAllByText('No pré-cadastro:').length).toBe(2);
  });

  it('não polui: sem jargão do agente nem observações da leitura', () => {
    render(<ConferenciaDetalhe documentos={[identidade]} />);
    expect(screen.queryByText('similaridade 79%')).toBeNull();
    expect(screen.queryByText('Foto com reflexo')).toBeNull();
    expect(screen.queryByText('Nome')).toBeNull();
  });

  it('na lista do painel, mostra só o que não está correto', () => {
    render(<ConferenciaDetalhe documentos={[residencia, identidade]} soPendentes />);
    expect(screen.getByText('CNH/RG/CPF')).toBeTruthy();
    expect(screen.queryByText('Comprovante de Residência')).toBeNull();
  });

  it('dois arquivos do mesmo tipo aparecem com o nome do arquivo', () => {
    render(<ConferenciaDetalhe documentos={[residencia, { ...residencia, arquivo: 'CR2.pdf' }]} />);
    expect(screen.getByText('CR.pdf')).toBeTruthy();
    expect(screen.getByText('CR2.pdf')).toBeTruthy();
  });

  it('sem documentos, diz isso', () => {
    render(<ConferenciaDetalhe documentos={[]} />);
    expect(screen.getByText('Nenhum documento foi conferido.')).toBeTruthy();
  });
});

describe('ConferenciaRodape', () => {
  it('avisa que é IA e leva ao CV quando há endereço', () => {
    render(<ConferenciaRodape link="https://cv/x" />);
    expect(screen.getByText(/Feita por IA/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Abrir no CV/ })).toBeTruthy();
  });

  it('sem endereço, não mostra o link', () => {
    render(<ConferenciaRodape link={null} />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});
