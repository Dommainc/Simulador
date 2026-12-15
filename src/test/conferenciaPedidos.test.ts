import { describe, it, expect } from 'vitest';
import {
  agenteParado,
  criarPedido,
  detalheConferencia,
  pedidoAtivo,
  rotuloStatusPedido,
  ultimaConferencia,
  ultimoPedido,
  type ClientePedidos,
  type Pedido,
} from '../lib/conferenciaPedidos';

type Resultado = { data: unknown; error: { message: string; code?: string } | null };

function falso(resultado: Resultado) {
  const chamadas: unknown[][] = [];
  const cliente = {
    from: (tabela: string) => ({
      insert: (valores: unknown) => ({
        select: (colunas: string) => ({
          single: async () => {
            chamadas.push(['insert', tabela, valores, colunas]);
            return resultado;
          },
        }),
      }),
      select: (colunas: string) => ({
        eq: (coluna: string, valor: unknown) => ({
          order: (por: string, opcoes: unknown) => ({
            limit: (n: number) => ({
              maybeSingle: async () => {
                chamadas.push(['select', tabela, colunas, coluna, valor, por, opcoes, n]);
                return resultado;
              },
            }),
          }),
          maybeSingle: async () => {
            chamadas.push(['select', tabela, colunas, coluna, valor]);
            return resultado;
          },
        }),
      }),
    }),
  } as unknown as ClientePedidos;
  return { cliente, chamadas };
}

const pedido = (status: Pedido['status'], criado_em = '2026-12-01T10:00:00Z'): Pedido => ({
  id: 'p1', idprecadastro: 2942, status, mensagem_erro: null, criado_em, iniciado_em: null, concluido_em: null,
});

describe('criarPedido', () => {
  it('grava o pedido pendente em nome do usuário e devolve o id', async () => {
    const { cliente, chamadas } = falso({ data: { id: 'abc' }, error: null });
    expect(await criarPedido(2942, 'u1', cliente)).toBe('abc');
    expect(chamadas[0]).toEqual(['insert', 'conferencias_cv_pedidos', { idprecadastro: 2942, solicitado_por: 'u1', status: 'pendente' }, 'id']);
  });

  it('já existe pedido ativo (índice único): mensagem em português', async () => {
    const { cliente } = falso({ data: null, error: { message: 'duplicate key', code: '23505' } });
    await expect(criarPedido(2942, 'u1', cliente)).rejects.toThrow(/em andamento/);
  });

  it('sem permissão ou com a conferência desligada (RLS recusou): mensagem em português', async () => {
    const { cliente } = falso({ data: null, error: { message: 'new row violates row-level security policy', code: '42501' } });
    await expect(criarPedido(2942, 'u1', cliente)).rejects.toThrow(/desligada|permissão/);
  });

  it('outros erros repassam a mensagem', async () => {
    const { cliente } = falso({ data: null, error: { message: 'rede caiu' } });
    await expect(criarPedido(2942, 'u1', cliente)).rejects.toThrow('rede caiu');
  });
});

describe('ultimoPedido e ultimaConferencia', () => {
  it('ultimoPedido pega o mais recente do pré-cadastro', async () => {
    const { cliente, chamadas } = falso({ data: pedido('concluido'), error: null });
    expect(await ultimoPedido(2942, cliente)).toEqual(pedido('concluido'));
    expect(chamadas[0].slice(1)).toEqual([
      'conferencias_cv_pedidos', 'id, idprecadastro, status, mensagem_erro, criado_em, iniciado_em, concluido_em',
      'idprecadastro', 2942, 'criado_em', { ascending: false }, 1,
    ]);
  });

  it('ultimaConferencia pega só o resumo da mais recente, sem o JSON de documentos', async () => {
    const { cliente, chamadas } = falso({ data: { id: 'c1' }, error: null });
    expect(await ultimaConferencia(2942, cliente)).toEqual({ id: 'c1' });
    const [, , colunas] = chamadas[0];
    expect(colunas).toBe('id, idprecadastro, veredito, contagem, link, gerado_em');
    expect(String(colunas)).not.toMatch(/documentos|\*/);
    expect(chamadas[0].slice(3)).toEqual(['idprecadastro', 2942, 'gerado_em', { ascending: false }, 1]);
  });

  it('detalheConferencia busca só os achados, pelo id', async () => {
    const docs = [{ arquivo: 'cnh.pdf', achados: [] }];
    const { cliente, chamadas } = falso({ data: { documentos: docs }, error: null });
    expect(await detalheConferencia('c1', cliente)).toEqual(docs);
    expect(chamadas[0]).toEqual(['select', 'conferencias_cv', 'documentos', 'id', 'c1']);
  });

  it('detalheConferencia devolve lista vazia quando a conferência não existe', async () => {
    expect(await detalheConferencia('x', falso({ data: null, error: null }).cliente)).toEqual([]);
  });

  it('devolve null quando não há nada e repassa erro', async () => {
    expect(await ultimoPedido(1, falso({ data: null, error: null }).cliente)).toBeNull();
    await expect(ultimaConferencia(1, falso({ data: null, error: { message: 'falhou' } }).cliente)).rejects.toThrow('falhou');
  });
});

describe('pedidoAtivo', () => {
  it('só pendente e executando contam como ativos', () => {
    expect(pedidoAtivo(pedido('pendente'))).toBe('pendente');
    expect(pedidoAtivo(pedido('executando'))).toBe('executando');
    expect(pedidoAtivo(pedido('concluido'))).toBeNull();
    expect(pedidoAtivo(pedido('erro'))).toBeNull();
    expect(pedidoAtivo(null)).toBeNull();
  });
});

describe('agenteParado', () => {
  const agora = new Date('2026-12-01T10:03:00Z');

  it('pendente há mais de 2 minutos: o agente provavelmente não está rodando', () => {
    expect(agenteParado(pedido('pendente', '2026-12-01T10:00:00Z'), agora)).toBe(true);
  });

  it('pendente há pouco tempo, ou em outro estado, não é aviso', () => {
    expect(agenteParado(pedido('pendente', '2026-12-01T10:02:00Z'), agora)).toBe(false);
    expect(agenteParado(pedido('executando', '2026-12-01T10:00:00Z'), agora)).toBe(false);
    expect(agenteParado(pedido('concluido', '2026-12-01T10:00:00Z'), agora)).toBe(false);
    expect(agenteParado(null, agora)).toBe(false);
  });
});

describe('rotuloStatusPedido', () => {
  it('traduz os quatro estados', () => {
    expect(rotuloStatusPedido('pendente')).toBe('Aguardando o agente');
    expect(rotuloStatusPedido('executando')).toBe('Em execução');
    expect(rotuloStatusPedido('concluido')).toBe('Concluída');
    expect(rotuloStatusPedido('erro')).toBe('Erro');
  });
});
