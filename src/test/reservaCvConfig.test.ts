import { describe, it, expect } from 'vitest';
import {
  CONFIG_RESERVA_PADRAO,
  configuracaoCompleta,
  normalizarConfigReserva,
} from '@/lib/reservaCvConfig';

describe('configuração da reserva no CV por empreendimento', () => {
  it('o padrão é vazio e com a criação automática desligada', () => {
    expect(CONFIG_RESERVA_PADRAO).toEqual({ idtabela: null, idtipovenda: null, automatica: false });
  });

  it('só está completa com tabela e tipo de venda', () => {
    expect(configuracaoCompleta({ idtabela: 55, idtipovenda: 3, automatica: false })).toBe(true);
    expect(configuracaoCompleta({ idtabela: 55, idtipovenda: null, automatica: false })).toBe(false);
    expect(configuracaoCompleta({ idtabela: null, idtipovenda: 3, automatica: true })).toBe(false);
    expect(configuracaoCompleta(undefined)).toBe(false);
  });

  it('normaliza entrada solta: números, vazio vira nulo, automática só se for verdadeira', () => {
    expect(normalizarConfigReserva({ idtabela: '55', idtipovenda: ' 3 ', automatica: true })).toEqual({
      idtabela: 55,
      idtipovenda: 3,
      automatica: true,
    });
    expect(normalizarConfigReserva({ idtabela: '', idtipovenda: 'abc', automatica: 'sim' })).toEqual({
      idtabela: null,
      idtipovenda: null,
      automatica: false,
    });
    expect(normalizarConfigReserva(null)).toEqual(CONFIG_RESERVA_PADRAO);
  });

  it('automática ligada sem configuração completa é desligada', () => {
    expect(normalizarConfigReserva({ idtabela: 55, idtipovenda: null, automatica: true }).automatica).toBe(false);
  });
});
