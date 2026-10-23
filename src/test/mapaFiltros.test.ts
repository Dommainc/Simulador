import { describe, it, expect } from 'vitest';
import type { MapaEmpreendimento } from '@/types/mapa';
import type { UnidadeCompleta } from '@/lib/mapaTabela';
import {
  contarFiltrosMapa, filtrarMapa, filtrarUnidades, FILTROS_MAPA_VAZIOS, opcoesDosFiltros, SEM_INFORMACAO,
  type FiltrosMapa,
} from '@/lib/mapaFiltros';

const u = (p: Partial<UnidadeCompleta>): UnidadeCompleta => ({
  bloco: 'BL 01', unidade: '101', status: 'disponivel', pavimento: '1º', tipologia: '2Q',
  areaPrivativa: 44, areaComum: null, areaTotal: null, vagas: 'S/ VAGA',
  valorVenda: 250000, valorAvaliacao: null, valorM2: null, ...p,
});

const lista = [
  u({ unidade: '101' }),
  u({ unidade: '102', status: 'vendida', tipologia: '3Q', vagas: '1 vaga', valorVenda: 320000 }),
  u({ unidade: '1201', pavimento: '12º', status: 'reservada', valorVenda: null }),
  u({ bloco: 'BL 02', unidade: '1', pavimento: 'Térreo', tipologia: null, vagas: null, valorVenda: 200000 }),
  u({ bloco: 'BL 02', unidade: '201', pavimento: '2º', status: 'em_processo', valorVenda: 280000 }),
];

const com = (p: Partial<FiltrosMapa>): FiltrosMapa => ({ ...FILTROS_MAPA_VAZIOS, ...p });
const nomes = (l: UnidadeCompleta[]) => l.map((x) => `${x.bloco}-${x.unidade}`);

describe('filtrarUnidades', () => {
  it('sem filtro mostra tudo', () => {
    expect(filtrarUnidades(lista, FILTROS_MAPA_VAZIOS)).toHaveLength(5);
  });

  it('status aceita qualquer um dos marcados', () => {
    expect(nomes(filtrarUnidades(lista, com({ status: ['vendida', 'reservada'] })))).toEqual(['BL 01-102', 'BL 01-1201']);
  });

  it('bloco e andar', () => {
    expect(nomes(filtrarUnidades(lista, com({ blocos: ['BL 02'] })))).toEqual(['BL 02-1', 'BL 02-201']);
    expect(nomes(filtrarUnidades(lista, com({ andares: ['Térreo', '12º'] })))).toEqual(['BL 01-1201', 'BL 02-1']);
  });

  it('tipologia e vagas, incluindo quem está sem a informação', () => {
    expect(nomes(filtrarUnidades(lista, com({ tipologias: ['3Q'] })))).toEqual(['BL 01-102']);
    expect(nomes(filtrarUnidades(lista, com({ vagas: [SEM_INFORMACAO] })))).toEqual(['BL 02-1']);
    expect(nomes(filtrarUnidades(lista, com({ vagas: ['S/ VAGA'] })))).toEqual(['BL 01-101', 'BL 01-1201', 'BL 02-201']);
  });

  it('faixa de valor deixa de fora quem não tem valor importado', () => {
    expect(nomes(filtrarUnidades(lista, com({ valorMin: 250000 })))).toEqual(['BL 01-101', 'BL 01-102', 'BL 02-201']);
    expect(nomes(filtrarUnidades(lista, com({ valorMax: 250000 })))).toEqual(['BL 01-101', 'BL 02-1']);
    expect(nomes(filtrarUnidades(lista, com({ valorMin: 210000, valorMax: 290000 })))).toEqual(['BL 01-101', 'BL 02-201']);
  });

  it('campos diferentes se combinam (todos precisam valer)', () => {
    expect(nomes(filtrarUnidades(lista, com({ blocos: ['BL 01'], status: ['disponivel', 'reservada'], tipologias: ['2Q'] }))))
      .toEqual(['BL 01-101', 'BL 01-1201']);
  });
});

describe('opcoesDosFiltros', () => {
  it('ordena andar com Térreo primeiro e "Sem informação" por último', () => {
    const o = opcoesDosFiltros(lista);
    expect(o.andares).toEqual(['Térreo', '1º', '2º', '12º']);
    expect(o.blocos).toEqual(['BL 01', 'BL 02']);
    expect(o.tipologias).toEqual(['2Q', '3Q', SEM_INFORMACAO]);
    expect(o.vagas).toEqual(['1 vaga', 'S/ VAGA', SEM_INFORMACAO]);
  });
});

describe('contarFiltrosMapa', () => {
  it('conta cada campo usado uma vez, e a faixa de valor como um', () => {
    expect(contarFiltrosMapa(FILTROS_MAPA_VAZIOS)).toBe(0);
    expect(contarFiltrosMapa(com({ status: ['vendida', 'reservada'], valorMin: 1, valorMax: 2 }))).toBe(2);
  });
});

describe('filtrarMapa', () => {
  const mapa: MapaEmpreendimento = {
    id_empreendimento: '1', nome: 'T',
    totais: { disponivel: 3, reservada: 1, vendida: 1, bloqueada: 0, em_processo: 1, desconhecido: 0, total: 5 },
    blocos: [
      { fase: 'F', bloco: 'BL 01', unidades: [
        { bloco: 'BL 01', unidade: '101', status: 'disponivel' },
        { bloco: 'BL 01', unidade: '102', status: 'vendida' },
      ] },
      { fase: 'F', bloco: 'BL 02', unidades: [{ bloco: 'BL 02', unidade: '1', status: 'disponivel' }] },
    ],
  };

  it('mantém só as unidades filtradas, some com bloco vazio e preserva os totais gerais', () => {
    const r = filtrarMapa(mapa, filtrarUnidades(lista, com({ status: ['vendida'] })));
    expect(r.blocos).toHaveLength(1);
    expect(r.blocos[0].unidades.map((x) => x.unidade)).toEqual(['102']);
    expect(r.totais).toEqual(mapa.totais);
  });
});
