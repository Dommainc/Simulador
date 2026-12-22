import { describe, it, expect } from 'vitest';
import { intermediadoresPorPerfil } from '@/lib/intermediadoresPorPerfil';

const eu = { id: 'u1', nome: 'Ana Corretora' };
const livre = { corretor: false, gerente: false };

describe('intermediadores travados pelo perfil', () => {
  it('corretor: o campo Corretor vem com o próprio nome e o vínculo, travado', () => {
    const r = intermediadoresPorPerfil({ escopo: 'proprias', eu, intermediario: { corretor_name: 'Outro' } as any, travadoPeloCv: livre });
    expect(r.mudancas).toEqual({ corretor_name: 'Ana Corretora', corretor_user_id: 'u1' });
    expect(r.travarCorretor).toBe(true);
    expect(r.travarGerente).toBe(false);
  });

  it('corretor já preenchido consigo mesmo: nada a mudar, continua travado', () => {
    const r = intermediadoresPorPerfil({ escopo: 'proprias', eu, intermediario: { corretor_name: 'Ana Corretora', corretor_user_id: 'u1' } as any, travadoPeloCv: livre });
    expect(r.mudancas).toEqual({});
    expect(r.travarCorretor).toBe(true);
  });

  it('gerente: o campo Gerente vem com o próprio nome, travado; o corretor fica livre', () => {
    const r = intermediadoresPorPerfil({ escopo: 'time', eu: { id: 'g1', nome: 'Gil Gerente' }, intermediario: {} as any, travadoPeloCv: livre });
    expect(r.mudancas).toEqual({ manager_name: 'Gil Gerente' });
    expect(r.travarGerente).toBe(true);
    expect(r.travarCorretor).toBe(false);
  });

  it('o pré-cadastro do CV tem prioridade', () => {
    const r = intermediadoresPorPerfil({ escopo: 'proprias', eu, intermediario: { corretor_name: 'Do CV' } as any, travadoPeloCv: { corretor: true, gerente: false } });
    expect(r).toEqual({ mudancas: {}, travarCorretor: false, travarGerente: false });
  });

  it('quem vê todas escolhe livremente', () => {
    const r = intermediadoresPorPerfil({ escopo: 'todas', eu, intermediario: {} as any, travadoPeloCv: livre });
    expect(r).toEqual({ mudancas: {}, travarCorretor: false, travarGerente: false });
  });

  it('sem nome no perfil não preenche nada', () => {
    const r = intermediadoresPorPerfil({ escopo: 'proprias', eu: { id: 'u1', nome: ' ' }, intermediario: {} as any, travadoPeloCv: livre });
    expect(r.travarCorretor).toBe(false);
  });
});
