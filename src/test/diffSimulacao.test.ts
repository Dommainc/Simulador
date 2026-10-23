import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { diffSimulacao, formatarValor } from '@/lib/diffSimulacao';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf-8');

const base = () => ({
  clients: [
    { full_name: 'Ana Souza', cpf: '11111111111', rg: 'RG1', monthly_income: 3000, estado_civil: 'Casado', isMainProponent: true },
    { full_name: 'Bruno Souza', cpf: '22222222222', rg: 'RG2', monthly_income: 2000, estado_civil: 'Casado', vinculo: 'Cônjuge' },
  ],
  property: { empreendimento_id: 'e1', empreendimento_name: 'Prime Caxias', block: 'BL 01', unit: '708', sale_value: 257000 },
  intermediary: { corretor_name: 'Carlos', cca_company_id: 'c1', cca_company_name: 'CCA A' },
  approval_letter: { approved_value: 180000, subsidy: 10000, fgts: 0, bank: 'Caixa' },
  simulation_params: { simulation_start_date: '2026-11-01', construction_rate: 0.009, entry_ato: 2000, has_documentation: false, entry_bands: [{ id: 'a', parcels: 10 }] },
  summary: { proSolutoReal: 40000, saleValue: 257000 },
  flow: [
    { month: 1, date: '2026-11-15', proSolutoPayment: 500, constructionFee: 100, total: 600 },
    { month: 2, date: '2026-12-15', proSolutoPayment: 500, constructionFee: 110, total: 610 },
  ],
  payment_flow_json: [],
  totalFamilyIncome: 5000,
  isManualMode: true,
});

const registro = (dados: unknown) => ({ dados_completos: dados, cliente_nome: 'Ana Souza', valor_venda: 257000 });
const grupo = (g: ReturnType<typeof diffSimulacao>, titulo: string) => g.find((x) => x.titulo.startsWith(titulo));

describe('diffSimulacao', () => {
  it('sem mudança não lista nada', () => {
    expect(diffSimulacao(registro(base()), registro(base()))).toEqual([]);
  });

  it('campo simples sai com nome amigável e valor formatado', () => {
    const depois = base();
    depois.clients[0].monthly_income = 3500;
    depois.approval_letter.subsidy = 12000;
    depois.simulation_params.simulation_start_date = '2026-12-01';
    depois.simulation_params.construction_rate = 0.01;
    depois.simulation_params.has_documentation = true;
    const g = diffSimulacao(registro(base()), registro(depois));
    expect(grupo(g, 'Cliente: Ana Souza')?.mudancas).toEqual([{ campo: 'Renda mensal', de: 'R$ 3.000,00', para: 'R$ 3.500,00' }]);
    expect(grupo(g, 'Carta de aprovação')?.mudancas).toEqual([{ campo: 'Subsídio', de: 'R$ 10.000,00', para: 'R$ 12.000,00' }]);
    expect(grupo(g, 'Condições')?.mudancas).toEqual([
      { campo: 'Início do fluxo', de: '01/11/2026', para: '01/12/2026' },
      { campo: 'Taxa de obra', de: '0,9%', para: '1%' },
      { campo: 'Documentação inclusa', de: 'Não', para: 'Sim' },
    ]);
  });

  it('casa clientes pelo CPF, mesmo trocando de posição, e mostra quem entrou e saiu', () => {
    const depois = base();
    depois.clients = [
      depois.clients[1],
      { ...depois.clients[0], rg: 'RG1-novo' },
      { full_name: 'Carla', cpf: '33333333333', rg: '', monthly_income: 1000, estado_civil: 'Solteiro' } as any,
    ];
    const antes = base();
    antes.clients.push({ full_name: 'Daniel', cpf: '44444444444', rg: '', monthly_income: 0, estado_civil: '' } as any);
    const g = diffSimulacao(registro(antes), registro(depois));
    expect(grupo(g, 'Clientes')?.mudancas).toEqual([
      { campo: 'Cliente adicionado', de: '—', para: 'Carla' },
      { campo: 'Cliente removido', de: 'Daniel', para: '—' },
    ]);
    expect(grupo(g, 'Cliente: Ana Souza')?.mudancas).toEqual([{ campo: 'RG', de: 'RG1', para: 'RG1-novo' }]);
    expect(grupo(g, 'Cliente: Bruno Souza')).toBeUndefined();
  });

  it('fluxo mês a mês fica recolhido e ignora a data, que acompanha o início do fluxo', () => {
    const depois = base();
    depois.flow[1] = { ...depois.flow[1], date: '2027-01-15', proSolutoPayment: 800, total: 910 };
    depois.flow.push({ month: 3, date: '2027-02-15', proSolutoPayment: 300, constructionFee: 0, total: 300 });
    const g = grupo(diffSimulacao(registro(base()), registro(depois)), 'Fluxo de pagamento');
    expect(g?.titulo).toBe('Fluxo de pagamento: 2 meses alterados');
    expect(g?.recolhido).toBe(true);
    expect(g?.mudancas).toEqual([
      { campo: 'Mês 2 · Entrada', de: 'R$ 500,00', para: 'R$ 800,00' },
      { campo: 'Mês 2 · Total', de: 'R$ 610,00', para: 'R$ 910,00' },
      { campo: 'Mês 3', de: '—', para: 'incluído' },
    ]);
  });

  it('ids e cópias internas não aparecem; lista vira "anterior → alterado"; desconhecido vai para Outros', () => {
    const depois: any = base();
    depois.property.empreendimento_id = 'e2';
    depois.intermediary.cca_company_id = 'c2';
    depois.payment_flow_json = [{ month: 1 }];
    depois.simulation_params.entry_bands = [{ id: 'a', parcels: 12 }];
    depois.campoNovo = 'x';
    const g = diffSimulacao(registro(base()), registro(depois));
    expect(grupo(g, 'Imóvel')).toBeUndefined();
    expect(grupo(g, 'Intermediário')).toBeUndefined();
    expect(grupo(g, 'Condições')?.mudancas).toEqual([{ campo: 'Faixas de entrada', de: 'anterior', para: 'alterado' }]);
    expect(grupo(g, 'Outros campos')?.mudancas).toEqual([{ campo: 'campoNovo', de: '—', para: 'x' }]);
  });

  it('pré-cadastro e valores calculados entram em "Valores calculados"', () => {
    const depois: any = base();
    depois.precadastro_id = '12345';
    depois.summary.proSolutoReal = 45000;
    const g = grupo(diffSimulacao(registro(base()), registro(depois)), 'Valores calculados');
    expect(g?.mudancas).toEqual([
      { campo: 'Total da entrada (pró-soluto)', de: 'R$ 40.000,00', para: 'R$ 45.000,00' },
      { campo: 'Pré-cadastro (CV CRM)', de: '—', para: '12345' },
    ]);
  });
});

describe('formatarValor', () => {
  it('vazio, CPF e texto longo', () => {
    expect(formatarValor(null)).toBe('—');
    expect(formatarValor('')).toBe('—');
    expect(formatarValor('11111111111', 'cpf')).toBe('111.111.111-11');
    expect(formatarValor('x'.repeat(200))).toHaveLength(120);
  });
});

describe('histórico detalhado no banco e na tela', () => {
  const migration = ler('supabase/migrations/20261023c_historico_detalhado.sql');

  it('a permissão nova nasce só no Administrador', () => {
    expect(migration).toContain("SELECT id, 'simulacoes.ver_alteracoes' FROM public.perfis_acesso WHERE nome = 'Administrador'");
    expect(migration).toContain("pa.nome <> 'Administrador'");
  });

  it('ler os valores exige a permissão nova no banco, e ninguém escreve nem apaga', () => {
    expect(migration).toContain("public.has_permission(auth.uid(), 'simulacoes.ver_alteracoes')");
    expect(migration).toContain('REVOKE ALL ON public.simulacao_alteracoes FROM anon, authenticated;');
    expect(migration).toContain('GRANT SELECT ON public.simulacao_alteracoes TO authenticated;');
    expect(migration).not.toMatch(/CREATE POLICY[^;]+simulacao_alteracoes[^;]+FOR (INSERT|UPDATE|DELETE|ALL)/);
    expect(migration).toContain('BEFORE UPDATE OR DELETE ON public.simulacao_alteracoes');
  });

  it('o gatilho grava antes e depois ligados ao evento editada', () => {
    expect(migration).toContain('RETURNING id INTO v_historico;');
    expect(migration).toContain("'dados_completos', OLD.dados_completos");
    expect(migration).toContain("'dados_completos', NEW.dados_completos");
  });

  it('a tela só busca e mostra os detalhes com a permissão', () => {
    const dialog = ler('src/components/simulacoes/HistoricoAprovacaoDialog.tsx');
    expect(dialog).toContain("const verDetalhes = can('simulacoes.ver_alteracoes');");
    expect(dialog).toContain("verDetalhes\n      ? supabase.from('simulacao_alteracoes')");
    expect(dialog).toContain('Detalhes não registrados para esta alteração.');
  });
});
