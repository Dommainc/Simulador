import { describe, it, expect } from 'vitest';
import {
  acaoDeAssinatura,
  assinaturaEmAndamento,
  emailValido,
  passaNoFiltroDeAssinatura,
  podeEnviarParaAssinatura,
  problemasDoEnvio,
  proximoASssinar,
  resumoDaAssinatura,
  signatariosDaSimulacao,
  type AssinaturaSimulacao,
} from '@/lib/assinatura';

const envelope = (status: AssinaturaSimulacao['status'], assinaram: number, total = 2): AssinaturaSimulacao => ({
  envelopeId: 'env-1',
  status,
  enviadoEm: '2026-11-25T10:00:00Z',
  signatarios: Array.from({ length: total }, (_, i) => ({
    ordem: i + 1,
    nome: `Cliente ${i + 1}`,
    email: `c${i + 1}@x.com`,
    status: i < assinaram ? 'assinado' : i === assinaram ? 'enviado' : 'aguardando',
    assinadoEm: i < assinaram ? '2026-11-25T11:00:00Z' : null,
  })),
});

describe('quem assina', () => {
  const clientes = [
    { full_name: 'Associado', email: 'a@x.com' },
    { full_name: 'Titular', email: 't@x.com', isMainProponent: true },
  ];

  it('titular primeiro, com a ordem numerada', () => {
    expect(signatariosDaSimulacao(clientes)).toEqual([
      { ordem: 1, nome: 'Titular', email: 't@x.com', titular: true },
      { ordem: 2, nome: 'Associado', email: 'a@x.com', titular: false },
    ]);
  });

  it('valida o e-mail do cadastro', () => {
    expect(emailValido('maria@exemplo.com')).toBe(true);
    expect(emailValido(' maria@exemplo.com ')).toBe(true);
    expect(emailValido('maria@')).toBe(false);
    expect(emailValido('')).toBe(false);
    expect(emailValido(undefined)).toBe(false);
  });

  it('cliente sem e-mail válido bloqueia o envio e a mensagem diz quem é', () => {
    expect(problemasDoEnvio(clientes)).toEqual([]);
    const problemas = problemasDoEnvio([{ full_name: 'Titular', email: 't@x.com', isMainProponent: true }, { full_name: 'João', email: 'sem-arroba' }]);
    expect(problemas).toEqual(['João não tem um e-mail válido no cadastro.']);
    expect(problemasDoEnvio([])).toEqual(['A simulação não tem clientes.']);
  });
});

describe('pode enviar para assinatura', () => {
  const aprovada = { status: 'aprovada' };

  it('só simulação aprovada', () => {
    expect(podeEnviarParaAssinatura(aprovada, null, false)).toBe(true);
    for (const status of ['rascunho', 'aguardando_aprovacao', 'rejeitada', 'cancelada']) {
      expect(podeEnviarParaAssinatura({ status }, null, false)).toBe(false);
    }
  });

  it('o corretor vinculado (só leitura) não envia', () => {
    expect(podeEnviarParaAssinatura(aprovada, null, true)).toBe(false);
  });

  it('não envia de novo enquanto está em andamento ou já assinada', () => {
    expect(podeEnviarParaAssinatura(aprovada, envelope('enviado', 0), false)).toBe(false);
    expect(podeEnviarParaAssinatura(aprovada, envelope('em_assinatura', 1), false)).toBe(false);
    expect(podeEnviarParaAssinatura(aprovada, envelope('assinado', 2), false)).toBe(false);
  });

  it('recusada, anulada ou com falha pode ser enviada de novo', () => {
    expect(podeEnviarParaAssinatura(aprovada, envelope('recusado', 0), false)).toBe(true);
    expect(podeEnviarParaAssinatura(aprovada, envelope('anulado', 0), false)).toBe(true);
    expect(podeEnviarParaAssinatura(aprovada, envelope('falhou', 0), false)).toBe(true);
  });
});

describe('o que o menu destaca e o que a linha mostra', () => {
  it('enviar, acompanhar ou baixar conforme o envelope', () => {
    expect(acaoDeAssinatura(null)).toBe('enviar');
    expect(acaoDeAssinatura(envelope('enviado', 0))).toBe('acompanhar');
    expect(acaoDeAssinatura(envelope('em_assinatura', 1))).toBe('acompanhar');
    expect(acaoDeAssinatura(envelope('assinado', 2))).toBe('baixar');
    expect(acaoDeAssinatura(envelope('recusado', 0))).toBe('enviar');
  });

  it('texto e cor do andamento', () => {
    expect(resumoDaAssinatura(null)).toEqual({ texto: 'Enviar para assinatura', tom: 'neutro' });
    expect(resumoDaAssinatura(envelope('enviado', 1))).toEqual({ texto: 'Assinatura 1 de 2', tom: 'andamento' });
    expect(resumoDaAssinatura(envelope('assinado', 2))).toEqual({ texto: 'Assinada', tom: 'sucesso' });
    expect(resumoDaAssinatura(envelope('recusado', 0))).toEqual({ texto: 'Recusada', tom: 'erro' });
    expect(resumoDaAssinatura(envelope('falhou', 0)).tom).toBe('erro');
    expect(resumoDaAssinatura(envelope('anulado', 0)).texto).toBe('Envio anulado');
  });

  it('o próximo a assinar é o primeiro que ainda não assinou, só em andamento', () => {
    expect(proximoASssinar(envelope('enviado', 1))?.nome).toBe('Cliente 2');
    expect(proximoASssinar(envelope('assinado', 2))).toBeNull();
    expect(proximoASssinar(null)).toBeNull();
    expect(assinaturaEmAndamento(envelope('enviado', 0))).toBe(true);
  });
});

describe('filtro de assinatura', () => {
  it('cada filtro pega o que promete', () => {
    const sem = null;
    const andamento = envelope('enviado', 1);
    const assinada = envelope('assinado', 2);
    const recusada = envelope('recusado', 0);
    const anulada = envelope('anulado', 0);

    expect(passaNoFiltroDeAssinatura(undefined, sem)).toBe(true);
    expect(passaNoFiltroDeAssinatura('todas', assinada)).toBe(true);

    expect(passaNoFiltroDeAssinatura('sem', sem)).toBe(true);
    expect(passaNoFiltroDeAssinatura('sem', anulada)).toBe(true);
    expect(passaNoFiltroDeAssinatura('sem', andamento)).toBe(false);

    expect(passaNoFiltroDeAssinatura('andamento', andamento)).toBe(true);
    expect(passaNoFiltroDeAssinatura('andamento', assinada)).toBe(false);

    expect(passaNoFiltroDeAssinatura('assinadas', assinada)).toBe(true);
    expect(passaNoFiltroDeAssinatura('assinadas', andamento)).toBe(false);

    expect(passaNoFiltroDeAssinatura('recusadas', recusada)).toBe(true);
    expect(passaNoFiltroDeAssinatura('recusadas', sem)).toBe(false);
  });
});
