import { describe, it, expect } from 'vitest';
import { lerConfigConferencia, definirAgenteAtivo, estadoDoAgente, type ClienteConfig } from '../lib/conferenciaConfig';

type Resultado = { data: unknown; error: { message: string } | null };

function falso(leitura: Resultado, escrita: Resultado = { data: null, error: null }) {
  const chamadas: unknown[][] = [];
  const cliente = {
    from: (tabela: string) => ({
      select: (colunas: string) => ({
        maybeSingle: async () => {
          chamadas.push(['select', tabela, colunas]);
          return leitura;
        },
      }),
      update: (valores: { ativo: boolean }) => ({
        eq: (coluna: string, valor: boolean) => ({
          select: (colunas: string) => ({
            maybeSingle: async () => {
              chamadas.push(['update', tabela, valores, coluna, valor, colunas]);
              return escrita;
            },
          }),
        }),
      }),
    }),
  } as unknown as ClienteConfig;
  return { cliente, chamadas };
}

describe('lerConfigConferencia', () => {
  it('lê a única linha de conferencia_cv_config', async () => {
    const { cliente, chamadas } = falso({ data: { ativo: false, atualizado_em: '2026-12-01T10:00:00Z' }, error: null });
    expect(await lerConfigConferencia(cliente)).toEqual({ ativo: false, atualizado_em: '2026-12-01T10:00:00Z' });
    expect(chamadas[0]).toEqual(['select', 'conferencia_cv_config', 'ativo, atualizado_em']);
  });

  it('devolve null quando a linha não existe ou o RLS não deixa ver', async () => {
    expect(await lerConfigConferencia(falso({ data: null, error: null }).cliente)).toBeNull();
  });

  it('repassa a mensagem do erro', async () => {
    await expect(lerConfigConferencia(falso({ data: null, error: { message: 'falhou' } }).cliente)).rejects.toThrow('falhou');
  });
});

describe('definirAgenteAtivo', () => {
  it('atualiza só a coluna ativo da linha única', async () => {
    const { cliente, chamadas } = falso({ data: null, error: null }, { data: { ativo: false }, error: null });
    await definirAgenteAtivo(false, cliente);
    expect(chamadas[0]).toEqual(['update', 'conferencia_cv_config', { ativo: false }, 'id', true, 'ativo']);
  });

  it('avisa quando nenhuma linha foi alterada (sem permissão: o RLS filtra e não dá erro)', async () => {
    const { cliente } = falso({ data: null, error: null }, { data: null, error: null });
    await expect(definirAgenteAtivo(true, cliente)).rejects.toThrow('Sem permissão');
  });

  it('repassa a mensagem do erro', async () => {
    const { cliente } = falso({ data: null, error: null }, { data: null, error: { message: 'rede' } });
    await expect(definirAgenteAtivo(true, cliente)).rejects.toThrow('rede');
  });
});

describe('estadoDoAgente', () => {
  it('descreve ligado, desligado e sem configuração', () => {
    expect(estadoDoAgente(true)).toMatchObject({ titulo: 'Ligada', ligado: true });
    expect(estadoDoAgente(false)).toMatchObject({ titulo: 'Desligada', ligado: false });
    expect(estadoDoAgente(null)).toMatchObject({ titulo: 'Sem configuração', ligado: null });
  });

  it('desligado explica que o agente fica em espera sem gastar créditos', () => {
    expect(estadoDoAgente(false).descricao).toMatch(/espera/);
    expect(estadoDoAgente(false).descricao).toMatch(/créditos/);
  });
});
