import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { checklistReserva, prontaParaReservar, type FatosReserva } from '@/lib/reservaCvProntidao';

const tudoOk: FatosReserva = {
  simulacaoAprovada: true,
  assinaturaCompleta: true,
  faltamCredenciais: [],
  criacaoLiberada: true,
  tabelaConfigurada: true,
  tipoVendaConfigurado: true,
  seriesSemId: [],
  unidadeGuardada: true,
  unidadeNoCv: true,
  pessoaConfirmada: '518',
  pessoaNoCv: null,
  corretorNoCv: true,
};

const item = (f: FatosReserva, id: string) => checklistReserva(f).find((i) => i.id === id)!;

describe('checklist da reserva no CV', () => {
  it('fica pronto quando todos os fatos estão ok', () => {
    expect(prontaParaReservar(checklistReserva(tudoOk))).toBe(true);
  });

  it('não tem dica quando o item está ok', () => {
    expect(checklistReserva(tudoOk).every((i) => i.dica === undefined)).toBe(true);
  });

  it('manda abrir e salvar a simulação quando ela ainda não tem o id da unidade', () => {
    const f = { ...tudoOk, unidadeGuardada: false };
    expect(item(f, 'unidade').ok).toBe(false);
    expect(item(f, 'unidade').dica).toContain('Abra a simulação, confira a unidade na etapa Imóvel e salve');
  });

  it('oferece confirmar o cliente quando há um id no CV e ainda não foi confirmado', () => {
    const f = { ...tudoOk, pessoaConfirmada: null, pessoaNoCv: '518' };
    expect(item(f, 'pessoa').ok).toBe(false);
    expect(item(f, 'pessoa').dica).toContain('518');
  });

  it('lista as séries sem idserie pelo nome', () => {
    const f = { ...tudoOk, seriesSemId: ['FGTS', 'Subsídio'] };
    expect(item(f, 'series').dica).toContain('FGTS, Subsídio');
    expect(prontaParaReservar(checklistReserva(f))).toBe(false);
  });

  it('nomeia as variáveis de acesso que faltam', () => {
    const f = { ...tudoOk, faltamCredenciais: ['CVCRM_TOKEN'] };
    expect(item(f, 'acesso').dica).toContain('CVCRM_TOKEN');
  });

  it('a trava de criação aparece como item próprio', () => {
    expect(item({ ...tudoOk, criacaoLiberada: false }, 'liberada').ok).toBe(false);
  });

  it('não usa linguagem técnica nos textos (sem reiniciar o servidor)', () => {
    const textos = checklistReserva({ ...tudoOk, criacaoLiberada: false, pessoaNoCv: '1' }).map((i) => i.dica ?? '').join(' ');
    expect(textos).not.toMatch(/reinicie/i);
  });
});

describe('integração do checklist e da confirmação do cliente', () => {
  it('o diálogo mostra o checklist e tem o botão de confirmar cliente', () => {
    const fonte = readFileSync('src/components/simulacoes/ReservaCvSimulacaoDialog.tsx', 'utf-8');
    expect(fonte).toContain('O que falta para reservar');
    expect(fonte).toContain('confirmarPessoaCv(simulacao.id, fatos.pessoaNoCv)');
  });

  it('o executor local lê a pessoa confirmada antes do palpite do pré-cadastro', () => {
    const fonte = readFileSync('dev/cvReservaLocal.ts', 'utf-8');
    expect(fonte).toContain("lerPessoas()[p.simulacao.id] ?? null");
    expect(fonte).toContain("'confirmado pelo corretor'");
  });

  it('a rota de confirmação existe no servidor local', () => {
    const fonte = readFileSync('dev/cvLocal.ts', 'utf-8');
    expect(fonte).toContain("acao === 'pessoa'");
  });
});

describe('idserie vem sempre do CV', () => {
  it('não existe mais campo manual de idserie na reserva nem nos parâmetros', () => {
    expect(readFileSync('src/components/simulacoes/ReservaCvSimulacaoDialog.tsx', 'utf-8')).not.toContain('Salvar idserie');
    expect(readFileSync('src/pages/admin/AdminParametros.tsx', 'utf-8')).not.toContain('Sugerir pelo catálogo');
  });
  it('o executor local resolve o idserie pelo catálogo, com cache e sem arquivo manual', () => {
    const fonte = readFileSync('dev/cvReservaLocal.ts', 'utf-8');
    expect(fonte).toContain('sugerirIdseries(await catalogoDeSeries(cred), tiposDaReserva)');
    expect(fonte).not.toContain('series.json');
  });
});
