import { describe, expect, it } from 'vitest';
import { abreviarNome, documentoDoTitulo, linhasDasOS, resumir, type ContextoLiberadas, type OrdemParaPortal } from '@/lib/comissoes/portal/portal';
import { acessoComissoes } from '@/lib/comissoes/permissoes';
import { colunasFisicas, funcaoFisica, nomeFisico } from '@/lib/comissoes/banco';
import { portalDoCorretor } from '../../supabase/functions/_shared/comissoes/rotinas';
import type { AmbienteSienge } from '../../supabase/functions/_shared/comissoes/siengeProxy';

const campo = (valor: string) => ({ valor, origem: 'cv' as const });
const pessoa = (nome: string, cpf: string, para: string, quem: string) => ({
  nome: campo(nome), documento: campo(cpf), banco: campo('001'), agencia: campo('1'), conta: campo('2'), pix: campo('chave-pix'), titular: campo(nome),
  cv: { para, quem },
});

function os(numero: string, reserva: string, opcoes: { status?: string; corretorPrincipal?: string; outroCorretor?: string } = {}): OrdemParaPortal {
  const { status = 'gerada', corretorPrincipal = '301', outroCorretor = '295' } = opcoes;
  return {
    numero,
    status,
    venda_cv_id: reserva,
    criado_em: '2026-11-20T10:00:00Z',
    snapshot: {
      venda: { dataVenda: '2026-11-18', empreendimento: campo('Liv Primavera'), bloco: campo('1'), unidade: campo('101'), cliente: campo('Maria da Silva Souza') },
      regra: { id: 'r1', nome: 'HOUSE' },
      principal: { papel: 'corretor', rotulo: 'Corretor', valorCentavos: 602255, valorRegraCentavos: 602255 },
      principalPessoa: pessoa('Corretor A', '111.111.111-11', 'CR', corretorPrincipal),
      beneficiarios: [
        { ...pessoa('Corretor B', '222.222.222-22', 'CC', outroCorretor), papel: 'coordenador', rotulo: 'Coordenador', tipoValor: 'Comissão', valorCentavos: 26185, valorRegraCentavos: 26185 },
        { ...pessoa('Gerente', '333.333.333-33', 'UA', '153'), papel: 'gerente', rotulo: 'Gerente', tipoValor: 'Comissão', valorCentavos: 209480, valorRegraCentavos: 209480 },
      ],
    },
  };
}

const ctx = (extra: Partial<ContextoLiberadas> = {}): ContextoLiberadas => ({
  codigoSiengePorDocumento: (doc) => ({ '11111111111': 501, '22222222222': 502 } as Record<string, number>)[doc] ?? null,
  tituloEnviado: () => false,
  pagamento: () => null,
  diaPagamento: () => 10,
  ...extra,
});

// Estes casos descrevem o fluxo com a PRC, hoje desligada: continuam valendo para quando ela voltar.
vi.mock("@/lib/comissoes/sienge/prc", () => ({ PRC_LIGADA: true }));

describe('portal do corretor — só as comissões do próprio corretor', () => {
  it('o corretor A vê só a linha dele; não vê a do corretor B nem a do gerente', () => {
    const linhas = linhasDasOS([os('OS-2026-00001', '1230')], '301', ctx());
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ situacao: 'prevista', valorCentavos: 602255, papel: 'Corretor', reserva: '1230', vencimento: '2026-12-10', andamento: 'OS gerada, aguardando envio da PRC' });
    // Nada de CPF, banco ou Pix na linha que vai para a tela.
    expect(JSON.stringify(linhas)).not.toMatch(/111\.111|chave-pix|Corretor B|Gerente/);
  });

  it('o corretor B vê só a dele (como outro corretor), e o id de usuário administrativo igual não conta', () => {
    expect(linhasDasOS([os('OS-2026-00001', '1230')], '295', ctx()).map((l) => l.valorCentavos)).toEqual([26185]);
    expect(linhasDasOS([os('OS-2026-00001', '1230')], '153', ctx())).toHaveLength(0);
  });

  it('OS cancelada não entra', () => {
    expect(linhasDasOS([os('OS-2026-00001', '1230', { status: 'cancelada' })], '301', ctx())).toHaveLength(0);
  });

  it('título enviado e quitado no Sienge vira "paga", com a data', () => {
    const doc = documentoDoTitulo('OS-2026-00001', 501);
    expect(doc).toBe('OS2026-00001-501');
    const linhas = linhasDasOS([os('OS-2026-00001', '1230')], '301', ctx({
      tituloEnviado: (d) => d === doc,
      pagamento: (d) => (d === doc ? { pago: true, dataPagamento: '2026-12-10' } : null),
    }));
    expect(linhas[0]).toMatchObject({ situacao: 'paga', dataPagamento: '2026-12-10' });
  });

  it('sem o código do credor no Sienge, a comissão fica prevista aguardando a PRC', () => {
    const linhas = linhasDasOS([os('OS-2026-00001', '1230')], '301', ctx({ codigoSiengePorDocumento: () => null }));
    expect(linhas[0]).toMatchObject({ situacao: 'prevista', andamento: 'OS gerada, aguardando envio da PRC' });
  });

  it('PRC enviada e ainda sem NF: continua prevista', () => {
    const prc = documentoDoTitulo('OS-2026-00001', 501, 'prc');
    expect(prc).toBe('PRC2026-00001-501');
    const linhas = linhasDasOS([os('OS-2026-00001', '1230')], '301', ctx({ tituloEnviado: (d) => d === prc }));
    expect(linhas[0]).toMatchObject({ situacao: 'prevista', andamento: 'PRC no Sienge, aguardando NF' });
  });

  it('NF criada e sem baixa: pendente', () => {
    const prc = documentoDoTitulo('OS-2026-00001', 501, 'prc');
    const nf = documentoDoTitulo('OS-2026-00001', 501, 'nf');
    const linhas = linhasDasOS([os('OS-2026-00001', '1230')], '301', ctx({ tituloEnviado: (d) => d === prc || d === nf }));
    expect(linhas[0]).toMatchObject({ situacao: 'pendente', andamento: 'NF criada, aguardando baixa', dataPagamento: null });
  });

  it('a baixa da PRC não paga a comissão: só a baixa da NF conta', () => {
    const prc = documentoDoTitulo('OS-2026-00001', 501, 'prc');
    const linhas = linhasDasOS([os('OS-2026-00001', '1230')], '301', ctx({
      tituloEnviado: (d) => d === prc,
      pagamento: () => ({ pago: true, dataPagamento: '2026-12-10' }),
    }));
    expect(linhas[0]).toMatchObject({ situacao: 'prevista', dataPagamento: null });
  });

  it('NF criada e sem PRC registrada (títulos antigos): pendente; e baixada: paga', () => {
    const nf = documentoDoTitulo('OS-2026-00001', 501, 'nf');
    expect(linhasDasOS([os('OS-2026-00001', '1230')], '301', ctx({ tituloEnviado: (d) => d === nf }))[0].situacao).toBe('pendente');
    const paga = linhasDasOS([os('OS-2026-00001', '1230')], '301', ctx({ tituloEnviado: (d) => d === nf, pagamento: (d) => (d === nf ? { pago: true, dataPagamento: null } : null) }));
    expect(paga[0]).toMatchObject({ situacao: 'paga', andamento: 'Pago' });
  });
});

describe('portal do corretor — sem CV', () => {
  it('o resumo soma só as OS (previstas, pendentes e pagas)', () => {
    const nf = documentoDoTitulo('OS-2026-00001', 501, 'nf');
    const daOS = linhasDasOS([os('OS-2026-00001', '1230')], '301', ctx({ tituloEnviado: (d) => d === nf }));
    const r = resumir(daOS);
    expect(r).toMatchObject({ pendentes: 602255, pagas: 0, quantidade: { prevista: 0, pendente: 1, paga: 0 } });
  });

  it('abrevia o nome do cliente', () => {
    expect(abreviarNome('Maria da Silva Souza')).toBe('Maria S.');
    expect(abreviarNome('Pelé')).toBe('Pelé');
    expect(abreviarNome('')).toBe('');
  });
});

describe('acesso ao módulo de comissões', () => {
  const de = (...chaves: string[]) => (c: string) => chaves.includes(c);

  it('com as permissões novas, vale o que o perfil concede', () => {
    expect(acessoComissoes(de('comissoes.lancar', 'comissoes.enviar'), { pisoLocal: false, temCorretorCv: false }))
      .toEqual({ lancar: true, enviar: true, configurar: false, verProprias: false });
    expect(acessoComissoes(de('comissoes.ver_proprias'), { pisoLocal: false, temCorretorCv: false }).verProprias).toBe(true);
  });

  it('sem o ambiente local, as permissões antigas não abrem nada', () => {
    expect(acessoComissoes(de('conferencia_cv.ver', 'empreendimentos.gerenciar'), { pisoLocal: false, temCorretorCv: true }))
      .toEqual({ lancar: false, enviar: false, configurar: false, verProprias: false });
  });

  it('no ambiente local, corretor e gerente veem o portal mesmo sem vínculo com o CV (a página explica o que falta)', () => {
    expect(acessoComissoes(de('simulacoes.criar_livre'), { pisoLocal: true, temCorretorCv: false }).verProprias).toBe(true);
    expect(acessoComissoes(de('times.ver', 'simulacoes.ver_do_time'), { pisoLocal: true, temCorretorCv: false }).verProprias).toBe(true);
    expect(acessoComissoes(de('simulacoes.criar_livre'), { pisoLocal: false, temCorretorCv: false }).verProprias).toBe(false);
  });

  it('no ambiente local: Backoffice lança e envia; Administrador também configura; corretor vinculado vê o portal', () => {
    expect(acessoComissoes(de('conferencia_cv.ver'), { pisoLocal: true, temCorretorCv: false })).toEqual({ lancar: true, enviar: true, configurar: false, verProprias: false });
    expect(acessoComissoes(de('empreendimentos.gerenciar'), { pisoLocal: true, temCorretorCv: false }).configurar).toBe(true);
    expect(acessoComissoes(de('mapa.ver'), { pisoLocal: true, temCorretorCv: true })).toEqual({ lancar: false, enviar: false, configurar: false, verProprias: true });
  });
});

describe('cliente do módulo: nomes no banco real', () => {
  it('tabelas, funções e relação aninhada ganham o prefixo comissoes_', () => {
    expect(nomeFisico('regras')).toBe('comissoes_regras');
    expect(funcaoFisica('emitir_os')).toBe('comissoes_emitir_os');
    expect(colunasFisicas('*, regra_papeis(*)')).toBe('*, regra_papeis:comissoes_regra_papeis(*)');
  });
});

describe('portal do corretor: ver como corretor', () => {
  const deps = (idsConsultados: string[] = []) => ({
    dados: { configuracoes: async () => new Map<string, string>(), gravarConfig: async () => {}, linhas: async () => [] },
    sienge: {} as AmbienteSienge,
    regras: { linhasDasOS: (_ordens: unknown[], id: string) => (idsConsultados.push(id), []), ordenarLinhas: (l: unknown[]) => l, resumir: () => null, diaDoPagamento: () => 10 },
  });

  it('só quem configura as comissões vê o portal de outro corretor', async () => {
    const corretor = { configurar: false, verProprias: true, idCorretorCv: '1' };
    await expect(portalDoCorretor(corretor, '301', deps())).rejects.toThrow('Só administradores veem o portal de outro corretor.');
  });

  it('o id escolhido é reduzido a dígitos', async () => {
    const ids: string[] = [];
    await portalDoCorretor({ configurar: true, verProprias: false, idCorretorCv: null }, ' CR-301 ', deps(ids));
    expect(ids[0]).toBe('301');
  });
});
