import { describe, it, expect } from 'vitest';
import {
  entregaPrevista,
  etapaDoRascunho,
  fraseDoInicio,
  mesAno,
  nomeComparavel,
  quandoAprovada,
  quandoRelativo,
  valorCurto,
} from '@/lib/inicio';

const agora = new Date(2026, 10, 25, 15, 0); // 25/11/2026 15:00, horário local

describe('textos de tempo do início', () => {
  it('quandoRelativo: minutos, horas do mesmo dia, ontem e data curta', () => {
    expect(quandoRelativo(new Date(2026, 10, 25, 14, 40).toISOString(), agora)).toBe('há 20 min');
    expect(quandoRelativo(new Date(2026, 10, 25, 13, 0).toISOString(), agora)).toBe('há 2 h');
    expect(quandoRelativo(new Date(2026, 10, 24, 10, 0).toISOString(), agora)).toBe('ontem');
    expect(quandoRelativo(new Date(2026, 10, 22, 10, 0).toISOString(), agora)).toBe('22 nov');
    expect(quandoRelativo(null, agora)).toBe('');
  });

  it('quandoAprovada: hoje com hora, ontem ou data curta', () => {
    expect(quandoAprovada(new Date(2026, 10, 25, 9, 12).toISOString(), agora)).toBe('hoje, 09:12');
    expect(quandoAprovada(new Date(2026, 10, 24, 18, 0).toISOString(), agora)).toBe('ontem');
    expect(quandoAprovada(new Date(2026, 10, 19, 8, 0).toISOString(), agora)).toBe('19 nov');
  });
});

describe('frase do topo', () => {
  it('junta correções e rascunhos, no singular e no plural', () => {
    expect(fraseDoInicio(2, 3)).toBe('2 simulações voltaram para correção e 3 rascunhos esperam por você.');
    expect(fraseDoInicio(1, 0)).toBe('1 simulação voltou para correção.');
    expect(fraseDoInicio(0, 1)).toBe('1 rascunho espera por você.');
    expect(fraseDoInicio(0, 0)).toBe('Tudo em dia por aqui.');
  });
});

describe('faixa do mapa', () => {
  it('valor curto em mil', () => {
    expect(valorCurto(236_000)).toBe('R$ 236 mil');
    expect(valorCurto(249_400)).toBe('R$ 249 mil');
  });

  it('entrega é o primeiro mês da curva a 100%, contado de janeiro do ano de início', () => {
    const curva = Array.from({ length: 20 }, (_, i) => (i >= 17 ? 100 : i * 5));
    const data = entregaPrevista('2027-01-01', curva);
    expect(data && mesAno(data)).toBe('jun/2028');
    expect(entregaPrevista('2027-01-01', [10, 20])).toBeNull();
    expect(entregaPrevista(null, curva)).toBeNull();
  });

  it('compara nomes sem acento nem caixa', () => {
    expect(nomeComparavel('Parque  das Águas')).toBe(nomeComparavel('parque das aguas'));
  });
});

describe('etapa do rascunho', () => {
  it('para na primeira etapa ainda vazia (venda normal, 7 etapas)', () => {
    const dados = { clients: [{ full_name: 'Ana' }], intermediary: { imobiliaria_name: 'Imob' }, property: { sale_value: 0 } };
    expect(etapaDoRascunho(dados)).toEqual({ atual: 3, total: 7, rotulo: 'Imóvel' });
  });

  it('venda direta não tem carta de aprovação (6 etapas)', () => {
    const dados = {
      clients: [{ full_name: 'Ana' }],
      intermediary: { corretor_name: 'Bia' },
      property: { sale_value: 300000 },
      simulation_params: { tipo_venda: 'direta' },
    };
    expect(etapaDoRascunho(dados)).toEqual({ atual: 4, total: 6, rotulo: 'Parâmetros' });
  });

  it('com tudo preenchido, o rascunho está nos Cálculos', () => {
    const dados = {
      clients: [{ full_name: 'Ana' }],
      intermediary: { corretor_name: 'Bia' },
      property: { sale_value: 300000 },
      approval_letter: { financed_value: 200000 },
      simulation_params: { entry_ato: 5000 },
    };
    expect(etapaDoRascunho(dados)).toEqual({ atual: 6, total: 7, rotulo: 'Cálculos' });
  });
});
