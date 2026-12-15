import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FILTROS_VAZIOS, contarFiltrosAtivos, filtrarRegistros, lerValor, normalizar,
  type ContextoFiltros, type FiltrosRegistros, type RegistroFiltravel,
} from '@/lib/filtrosRegistros';

// created_at sem "Z": é lido no horário local, que é como a tela compara as datas.
const base = (r: Partial<RegistroFiltravel> & { id: string }): RegistroFiltravel => ({
  created_at: '2026-10-10T12:00:00',
  cliente_nome: 'Cliente',
  empreendimento: 'Residencial Alfa',
  valor_venda: 200000,
  status: 'rascunho',
  user_id: 'u1',
  dados_completos: {},
  ...r,
});

const lista: RegistroFiltravel[] = [
  base({
    id: 'a', cliente_nome: 'João da Silva', status: 'aprovada', valor_venda: 250000, user_id: 'u1',
    created_at: '2026-10-01T09:00:00',
    dados_completos: { clients: [{ full_name: 'João da Silva', cpf: '123.456.789-09' }, { full_name: 'Maria Souza', cpf: '987.654.321-00' }], property: { block: 'Torre A', unit: '101' } },
  }),
  base({
    id: 'b', cliente_nome: 'Ana Conceição', status: 'aguardando_aprovacao', valor_venda: 300000, user_id: 'u2',
    empreendimento: 'Residencial Beta', created_at: '2026-10-15T18:30:00',
    dados_completos: { clients: [{ full_name: 'Ana Conceição', cpf: '111.222.333-44' }], property: { block: 'Torre B', unit: '202' } },
  }),
  base({
    id: 'c', cliente_nome: 'Pedro Lima', status: 'rejeitada', valor_venda: 180000, user_id: 'u2',
    created_at: '2026-09-20T10:00:00', dados_completos: { clients: [], property: {} },
  }),
  base({ id: 'd', cliente_nome: 'Sem status', status: null, valor_venda: null, user_id: 'u3', created_at: '2026-10-31T23:59:00' }),
];

const ctx: ContextoFiltros = {
  nomeCorretor: { u1: 'Carlos Corretor', u2: 'Beatriz Gomes', u3: 'Daniel Rocha' },
  imobiliariaPorSimulacao: { a: 'Imob Norte', b: 'Imob Sul', c: 'Imob Sul', d: 'Imob Norte' },
};

const ids = (f: Partial<FiltrosRegistros>) =>
  filtrarRegistros(lista, { ...FILTROS_VAZIOS, ...f }, ctx).map((r) => r.id).sort();

describe('normalizar / lerValor', () => {
  it('ignora acento e maiúsculas', () => {
    expect(normalizar('  São PAULO ')).toBe('sao paulo');
  });

  it('lê valores em formato brasileiro e simples', () => {
    expect(lerValor('250000')).toBe(250000);
    expect(lerValor('250.000')).toBe(250000);    // ponto de milhar, como se digita no Brasil
    expect(lerValor('1.250.000')).toBe(1250000);
    expect(lerValor('250.5')).toBe(250.5);       // ponto decimal
    expect(lerValor('250.000,50')).toBe(250000.5);
    expect(lerValor('R$ 1.250.000,00')).toBe(1250000);
    expect(lerValor('')).toBeNull();
    expect(lerValor('abc')).toBeNull();
  });
});

describe('filtrarRegistros', () => {
  it('sem filtros, devolve tudo', () => {
    expect(ids({})).toEqual(['a', 'b', 'c', 'd']);
  });

  it('busca por cliente, sem diferenciar acento ou maiúsculas', () => {
    expect(ids({ busca: 'conceicao' })).toEqual(['b']);
    expect(ids({ busca: 'JOAO' })).toEqual(['a']);
  });

  it('busca também pelos outros proponentes, pela unidade e pelo corretor', () => {
    expect(ids({ busca: 'maria souza' })).toEqual(['a']);
    expect(ids({ busca: 'torre b 202' })).toEqual(['b']);
    expect(ids({ busca: '101' })).toEqual(['a']);
    expect(ids({ busca: 'beatriz' })).toEqual(['b', 'c']);
    expect(ids({ busca: 'imob sul' })).toEqual(['b', 'c']);
  });

  it('busca por CPF com ou sem pontuação (a partir de 3 dígitos)', () => {
    expect(ids({ busca: '123.456.789-09' })).toEqual(['a']);
    expect(ids({ busca: '12345678909' })).toEqual(['a']);
    expect(ids({ busca: '987654' })).toEqual(['a']);          // CPF do segundo proponente
    expect(ids({ busca: '111222' })).toEqual(['b']);
  });

  it('1 ou 2 dígitos não procuram em CPF (evita resultado aleatório)', () => {
    // "12" só casa se estiver no texto (nenhum texto tem), nunca pelo CPF 123.456...
    expect(ids({ busca: '12' })).toEqual([]);
  });

  it('filtra por status; sem status é rascunho', () => {
    expect(ids({ status: 'aprovada' })).toEqual(['a']);
    expect(ids({ status: 'aguardando_aprovacao' })).toEqual(['b']);
    expect(ids({ status: 'rejeitada' })).toEqual(['c']);
    expect(ids({ status: 'rascunho' })).toEqual(['d']);
  });

  it('filtra por empreendimento', () => {
    expect(ids({ empreendimento: 'Residencial Beta' })).toEqual(['b']);
    expect(ids({ empreendimento: 'Residencial Alfa' })).toEqual(['a', 'c', 'd']);
  });

  it('filtra por corretor e por imobiliária', () => {
    expect(ids({ corretor: 'u2' })).toEqual(['b', 'c']);
    expect(ids({ imobiliaria: 'Imob Norte' })).toEqual(['a', 'd']);
  });

  it('período: inclui o dia inicial e o dia final inteiros', () => {
    expect(ids({ de: '2026-10-01', ate: '2026-10-15' })).toEqual(['a', 'b']);      // 15/10 às 18:30 entra
    expect(ids({ de: '2026-10-16' })).toEqual(['d']);
    expect(ids({ ate: '2026-09-30' })).toEqual(['c']);
    expect(ids({ de: '2026-10-31', ate: '2026-10-31' })).toEqual(['d']);          // 23:59 do último dia entra
  });

  it('valor de venda: mínimo, máximo e faixa; sem valor fica de fora', () => {
    expect(ids({ valorMin: '250000' })).toEqual(['a', 'b']);
    expect(ids({ valorMax: '200000' })).toEqual(['c']);
    expect(ids({ valorMin: '200.000,00', valorMax: '260000' })).toEqual(['a']);
  });

  it('valor inválido digitado não derruba a lista', () => {
    expect(ids({ valorMin: 'abc' })).toEqual(['a', 'b', 'c', 'd']);
  });

  it('os filtros se combinam (todos precisam valer)', () => {
    expect(ids({ status: 'rejeitada', corretor: 'u2' })).toEqual(['c']);
    expect(ids({ status: 'aprovada', corretor: 'u2' })).toEqual([]);
    expect(ids({ busca: 'residencial', imobiliaria: 'Imob Sul', valorMin: '200000', de: '2026-10-01' })).toEqual(['b']);
  });

  it('não altera a lista recebida', () => {
    const copia = JSON.stringify(lista);
    filtrarRegistros(lista, { ...FILTROS_VAZIOS, busca: 'joao' }, ctx);
    expect(JSON.stringify(lista)).toBe(copia);
  });
});

describe('contarFiltrosAtivos', () => {
  it('conta cada grupo uma vez', () => {
    expect(contarFiltrosAtivos(FILTROS_VAZIOS)).toBe(0);
    expect(contarFiltrosAtivos({ ...FILTROS_VAZIOS, busca: 'x', status: 'aprovada' })).toBe(2);
    expect(contarFiltrosAtivos({ ...FILTROS_VAZIOS, de: '2026-10-01', ate: '2026-10-31' })).toBe(1);
    expect(contarFiltrosAtivos({ ...FILTROS_VAZIOS, valorMin: '1', valorMax: '2' })).toBe(1);
    expect(contarFiltrosAtivos({ ...FILTROS_VAZIOS, busca: '   ' })).toBe(0);
  });
});

describe('tela Meus Registros', () => {
  const tela = readFileSync(join(process.cwd(), 'src/pages/MeusRegistros.tsx'), 'utf-8');

  it('usa o módulo de filtros e não tem mais a lógica antiga', () => {
    expect(tela).toContain('filtrarRegistros(simulacoes, { ...filtros, busca }');
    expect(tela).not.toContain('setFilterEmp');
    expect(tela).not.toContain('filterEmp');
  });

  it('usa os campos de filtro compartilhados, repassando se o usuário vê a equipe', () => {
    expect(tela).toContain('<FiltrosRegistrosCampos');
    expect(tela).toContain('veEquipe={veEquipe}');
  });

  it('há mensagem quando nada é encontrado', () => {
    expect(tela).toContain('Nenhuma simulação encontrada');
    expect(tela).toContain('Ajuste os filtros ou comece uma nova simulação.');
  });
});

describe('campos de filtro compartilhados', () => {
  const campos = readFileSync(join(process.cwd(), 'src/components/simulacoes/FiltrosRegistrosCampos.tsx'), 'utf-8');

  it('corretor e imobiliária só aparecem para quem vê a equipe', () => {
    const corretor = campos.indexOf('Todos os corretores');
    const imob = campos.indexOf('Todas as imobiliárias');
    expect(campos.slice(campos.lastIndexOf('{veEquipe && (', corretor), corretor)).toContain('veEquipe');
    expect(campos.slice(campos.lastIndexOf('{veEquipe && (', imob), imob)).toContain('veEquipe');
  });

  it('há botão de limpar com a contagem de filtros ativos', () => {
    expect(campos).toContain('Limpar filtros');
    expect(campos).toContain('filtrosAtivos');
  });
});

describe('painel administrativo — Simulações', () => {
  const tela = readFileSync(join(process.cwd(), 'src/pages/admin/AdminSimulacoes.tsx'), 'utf-8');

  it('usa os mesmos filtros de Meus Registros, com corretor e imobiliária sempre visíveis', () => {
    expect(tela).toContain('filtrarRegistros(simulacoes, filtros, contextoFiltros)');
    expect(tela).toMatch(/<FiltrosRegistrosCampos[\s\S]*?veEquipe\s/);
    expect(tela).not.toContain('filterCliente');
    expect(tela).not.toContain('filterEmpreendimento');
  });

  it('a imobiliária de cada simulação vem do campo intermediary, como em Meus Registros', () => {
    expect(tela).toContain('dados_completos?.intermediary?.imobiliaria_name');
  });
});

describe('filtro Criado por', () => {
  it('mostra só as simulações criadas pela pessoa escolhida', () => {
    expect(ids({ criadoPor: 'u2' })).toEqual(['b', 'c']);
    expect(ids({ criadoPor: 'u3' })).toEqual(['d']);
  });

  it('combina com os outros filtros por E e conta como filtro ativo', () => {
    expect(ids({ criadoPor: 'u2', status: 'rejeitada' })).toEqual(['c']);
    expect(contarFiltrosAtivos({ ...FILTROS_VAZIOS, criadoPor: 'u2' })).toBe(1);
  });
});
