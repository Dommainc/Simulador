import { describe, it, expect } from 'vitest';
import { montarTermoVendaFutura, localEDataDoTermo, LINHAS_DA_TABELA } from '@/lib/termoVendaFutura';

const base = {
  clientes: [{ nome: 'Maria Souza', cpf: '12345678909' }],
  empreendimento: 'LIV Primavera',
  bloco: 'A',
  unidade: '101',
};

const juntar = (trechos: { texto: string }[]) => trechos.map((t) => t.texto).join('');

describe('termo de ciência de pendências documentais (Venda Futura)', () => {
  it('usa o título e as quatro cláusulas do documento validado', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['serasa'] });
    expect(t.titulo).toBe('TERMO DE CIÊNCIA DE PENDÊNCIAS DOCUMENTAIS PARA CONCLUSÃO DO REPASSE');
    expect(juntar(t.abertura.trechos)).toBe(
      'O(A) COMPRADOR(A) declara estar ciente de que a conclusão do financiamento habitacional junto à CAIXA ECONÔMICA FEDERAL e o consequente repasse dos recursos à PROMITENTE VENDEDORA dependem da regularização das pendências abaixo relacionadas, que lhe foram apresentadas e explicadas neste ato, e que são de sua exclusiva responsabilidade:',
    );
    expect(t.clausulas.map((c) => c.numero)).toEqual(['2.', '3.', '4.']);
    expect(juntar(t.clausulas[0].trechos)).toBe(
      'O(A) COMPRADOR(A) obriga-se a sanar todas as pendências acima e a entregar a documentação comprobatória no prazo estabelecido acima, contados da assinatura deste Termo.',
    );
    expect(juntar(t.clausulas[1].trechos)).toBe(
      'O(A) COMPRADOR(A) declara estar ciente e de acordo que, esgotado o prazo acima sem a integral regularização das pendências, ficará caracterizado o inadimplemento de sua exclusiva responsabilidade, autorizando a PROMITENTE VENDEDORA a promover o distrato do PCV, com a consequente resolução do negócio e devolução dos valores pagos nos termos e limites da cláusula de distrato do PCV e da Lei nº 13.786/2018, sem qualquer responsabilidade da PROMITENTE VENDEDORA pelo atraso ou pela não conclusão do financiamento.',
    );
    expect(juntar(t.clausulas[2].trechos)).toBe(
      'Este Termo não substitui nem altera as demais cláusulas do PCV, que permanecem em pleno vigor.',
    );
  });

  it('mantém os destaques em negrito do documento', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['serasa'] });
    expect(t.abertura.trechos.filter((x) => x.negrito).map((x) => x.texto)).toEqual(['CAIXA ECONÔMICA FEDERAL']);
    const negrito3 = t.clausulas[1].trechos.find((x) => x.negrito)!.texto;
    expect(negrito3.startsWith('esgotado o prazo acima')).toBe(true);
    expect(negrito3.endsWith('promover o distrato do PCV')).toBe(true);
  });

  it('tabela com seis linhas e as colunas do documento', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['serasa'] });
    expect(LINHAS_DA_TABELA).toBe(6);
    expect(t.linhas).toHaveLength(6);
    expect(t.cabecalhoTabela).toEqual(['#', 'Pendência identificada', 'Providência necessária', 'Prazo-limite']);
    expect(t.linhas.map((l) => l.numero)).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('lista só as pendências marcadas, na ordem do cadastro, e deixa providência e prazo em branco', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['ir_futuro', 'serasa'] });
    expect(t.linhas[0]).toEqual({ numero: '1', pendencia: 'Serasa', providencia: '', prazo: '' });
    expect(t.linhas[1]).toEqual({ numero: '2', pendencia: 'IR Futuro', providencia: '', prazo: '' });
    expect(t.linhas.slice(2).every((l) => l.pendencia === '')).toBe(true);
  });

  it('preenche nome, CPF, unidade, bloco e empreendimento', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['bacen'] });
    expect(t.compradores).toEqual([{ nome: 'Maria Souza', cpf: '123.456.789-09' }]);
    expect(t.empreendimento).toBe('LIV Primavera');
    expect(t.bloco).toBe('A');
    expect(t.unidade).toBe('101');
  });

  it('com mais de um proponente, traz todos', () => {
    const t = montarTermoVendaFutura({
      ...base,
      clientes: [...base.clientes, { nome: 'João Souza', cpf: '98765432100' }],
      pendencias: ['serasa'],
    });
    expect(t.compradores.map((c) => c.nome)).toEqual(['Maria Souza', 'João Souza']);
  });

  it('data e assinaturas ficam como no documento', () => {
    const t = montarTermoVendaFutura({ ...base, pendencias: ['serasa'] });
    expect(t.local).toBe(localEDataDoTermo());
    expect(localEDataDoTermo(new Date('2026-03-05T12:00:00-03:00'))).toBe('Rio de Janeiro, 5 de março de 2026');
    expect(t.assinaturaVendedora).toBe('PROMITENTE VENDEDORA');
    expect(t.assinaturaComprador).toBe('PROMITENTE COMPRADOR');
  });
});
