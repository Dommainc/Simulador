import { describe, it, expect } from 'vitest';
import { montarTermoVendaFutura, PRAZO_REGULARIZACAO_DIAS } from '@/lib/termoVendaFutura';

const base = {
  clientes: [{ nome: 'Maria Souza', cpf: '12345678909' }],
  empreendimento: 'LIV Primavera',
  bloco: 'A',
  unidade: '101',
};

const textoTodo = (t: ReturnType<typeof montarTermoVendaFutura>) =>
  [t.titulo, t.abertura, ...t.clausulas.flatMap((c) => [c.titulo, c.texto])].join('\n');

describe('termo de ciência da Venda Futura', () => {
  it('cita só as pendências marcadas na cláusula de pendências', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['serasa'] });
    const pend = t.clausulas.find((c) => c.titulo === 'Pendências declaradas')!.texto;
    expect(pend).toMatch(/Serasa/);
    expect(pend).not.toMatch(/Banco Central/);
    expect(pend).not.toMatch(/IR Futuro/);
    expect(pend).not.toMatch(/endividamento/i);
    expect(pend).not.toMatch(/documentos/i);
  });

  it('cita as cinco quando todas estão marcadas', () => {
    const txt = textoTodo(
      montarTermoVendaFutura({ ...base, pendencias: ['serasa', 'bacen', 'documentacao', 'ir_futuro', 'endividamento'] }),
    );
    expect(txt).toMatch(/Serasa/);
    expect(txt).toMatch(/Banco Central/);
    expect(txt).toMatch(/documentos/i);
    expect(txt).toMatch(/Imposto de Renda/);
    expect(txt).toMatch(/endividamento/i);
  });

  it('a abertura traz o proponente, o CPF e a unidade', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['bacen'] });
    expect(t.abertura).toMatch(/Maria Souza/);
    expect(t.abertura).toMatch(/123\.456\.789-09/);
    expect(t.abertura).toMatch(/LIV Primavera/);
    expect(t.abertura).toMatch(/Bloco A/);
    expect(t.abertura).toMatch(/Unidade 101/);
  });

  it('lista todos os proponentes na abertura', () => {
    const t = montarTermoVendaFutura({
      ...base,
      clientes: [...base.clientes, { nome: 'João Souza', cpf: '98765432100' }],
      pendencias: ['serasa'],
    });
    expect(t.abertura).toMatch(/Maria Souza/);
    expect(t.abertura).toMatch(/João Souza/);
  });

  it('a regularização cita o prazo de 60 dias corridos', () => {
    expect(PRAZO_REGULARIZACAO_DIAS).toBe(60);
    const txt = textoTodo(montarTermoVendaFutura({ ...base, pendencias: ['serasa'] }));
    expect(txt).toMatch(/60 dias corridos/);
  });

  it('tem 9 cláusulas e a consulta cadastral cita a LGPD', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['serasa'] });
    expect(t.clausulas).toHaveLength(9);
    const consulta = t.clausulas.find((c) => /consulta cadastral/i.test(c.titulo));
    expect(consulta?.texto).toMatch(/LGPD/);
  });

  it('não cria penalidade própria: o descumprimento remete ao contrato e à Lei 13.786/18', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['serasa'] });
    const desc = t.clausulas.find((c) => /descumprimento/i.test(c.titulo));
    expect(desc?.texto).toMatch(/13\.786/);
    expect(desc?.texto).not.toMatch(/\d+\s?%/);
  });
});
