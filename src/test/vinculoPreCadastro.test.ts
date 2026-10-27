import { describe, expect, it } from 'vitest';
import { recuperarVinculoPreCadastro } from '@/lib/vinculoPreCadastro';

const dados = (cpf: string, id?: string) => ({
  clients: [{ cpf, isMainProponent: true }], precadastro_id: id,
});

describe('vínculo automático do pré-cadastro', () => {
  it('prioriza o ID da própria simulação', () => {
    expect(recuperarVinculoPreCadastro(dados('11111111111', '123'), [dados('11111111111', '456')])).toBe('123');
  });
  it('recupera ID único do mesmo titular, independentemente da máscara do CPF', () => {
    expect(recuperarVinculoPreCadastro(dados('111.111.111-11'), [dados('11111111111', '123'), dados('11111111111', '123')])).toBe('123');
  });
  it('não escolhe entre dois pré-cadastros do mesmo CPF', () => {
    expect(recuperarVinculoPreCadastro(dados('11111111111'), [dados('11111111111', '123'), dados('11111111111', '456')])).toBeNull();
  });
  it('não usa pré-cadastro de outro titular nem CPF vazio', () => {
    expect(recuperarVinculoPreCadastro(dados('11111111111'), [dados('22222222222', '123')])).toBeNull();
    expect(recuperarVinculoPreCadastro(dados(''), [dados('', '123')])).toBeNull();
  });
  it('não confunde um associado com o titular', () => {
    expect(recuperarVinculoPreCadastro(dados('11111111111'), [{
      clients: [{ cpf: '11111111111' }, { cpf: '22222222222', isMainProponent: true }], precadastro_id: '123',
    }])).toBeNull();
  });
});
