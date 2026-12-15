import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  MAX_PDF_BYTES,
  exigirAprovada,
  montarEnvioDoBanco,
  nomeDeArquivoSeguro,
  validarPdfBase64,
} from '../../supabase/functions/_shared/assinaturaServidor';
import { clientesParaAssinar, marcadoresDoPdf } from '@/lib/marcadoresAssinatura';

const ler = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const migracao = ler('supabase/migrations/20261214_assinaturas_docusign.sql');
const funcao = ler('supabase/functions/docusign/index.ts');

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const cliente = (nome: string, email: string, titular = false) => ({ full_name: nome, email, isMainProponent: titular });

const base64Pdf = (extra = 'x'.repeat(50)) => Buffer.from(`%PDF-1.4\n${extra}`).toString('base64');

describe('envio para assinatura: quem assina vem do banco', () => {
  it('titular primeiro, depois os associados, com os marcadores de cada um', () => {
    const envio = montarEnvioDoBanco({
      clients: [cliente('Associada', 'b@x.com'), cliente('Titular', 'a@x.com', true)],
      property: { empreendimento_name: 'Seleto Inhaúma', block: 'BLOCO 01', unit: 'BL 01 -101' },
      simulation_params: { tipo_venda: 'normal' },
    });
    expect(envio.signatarios.map((s) => s.nome)).toEqual(['Titular', 'Associada']);
    expect(envio.marcadoresAssinatura).toEqual(['/assina_1/', '/assina_2/']);
    expect(envio.marcadoresTermo).toEqual([]);
    expect(envio.assunto).toBe('Intenção de compra · Seleto Inhaúma · BLOCO 01 · BL 01 -101');
  });

  it('na Venda Futura cada cliente também assina o termo', () => {
    const envio = montarEnvioDoBanco({
      clients: [cliente('Titular', 'a@x.com', true)],
      simulation_params: { tipo_venda: 'futura' },
    });
    expect(envio.marcadoresTermo).toEqual(['/termo_1/']);
  });

  it('usa a mesma ordem e os mesmos marcadores da tela (os dois não podem divergir)', () => {
    const clientes = [cliente('C', 'c@x.com'), cliente('A', 'a@x.com', true), cliente('B', 'b@x.com')];
    const doServidor = montarEnvioDoBanco({ clients: clientes, simulation_params: { tipo_venda: 'futura' } });
    const daTela = clientesParaAssinar(clientes);
    const marcadores = marcadoresDoPdf(daTela.length, 'futura');
    expect(doServidor.signatarios.map((s) => s.nome)).toEqual(daTela.map((c) => c.full_name));
    expect(doServidor.marcadoresAssinatura).toEqual(marcadores.assinatura);
    expect(doServidor.marcadoresTermo).toEqual(marcadores.termo);
  });

  it('recusa cliente sem e-mail válido, sem nome, e e-mail repetido', () => {
    expect(() => montarEnvioDoBanco({ clients: [cliente('Fulano', 'sem-arroba', true)] })).toThrow(/e-mail válido/);
    expect(() => montarEnvioDoBanco({ clients: [cliente('', 'a@x.com', true)] })).toThrow(/sem nome/);
    expect(() => montarEnvioDoBanco({ clients: [cliente('A', 'a@x.com', true), cliente('B', 'A@x.com')] })).toThrow(/mesmo e-mail/);
    expect(() => montarEnvioDoBanco({ clients: [] })).toThrow(/não tem clientes/);
    expect(() => montarEnvioDoBanco({})).toThrow(/não tem clientes/);
  });

  it('o assunto não leva quebra de linha nem texto longo vindo do cadastro', () => {
    const envio = montarEnvioDoBanco({
      clients: [cliente('A', 'a@x.com', true)],
      property: { empreendimento_name: 'Empreendimento\r\nBcc: alguem@x.com', unit: 'U'.repeat(500) },
    });
    expect(envio.assunto).not.toMatch(/[\r\n]/);
    expect(envio.assunto.length).toBeLessThan(200);
  });

  it('só uma simulação aprovada vai para assinatura', () => {
    expect(() => exigirAprovada('aprovada')).not.toThrow();
    for (const s of ['rascunho', 'aguardando_aprovacao', 'rejeitada', 'cancelada', null, undefined]) {
      expect(() => exigirAprovada(s)).toThrow(/aprovada/);
    }
  });
});

describe('PDF enviado para assinatura', () => {
  it('aceita um PDF e recusa o que não é PDF, o que é grande demais e o que não é base64', () => {
    expect(validarPdfBase64(base64Pdf())).toBeGreaterThan(0);
    expect(() => validarPdfBase64(Buffer.from('<html>oi</html>').toString('base64'))).toThrow(/não é um PDF/);
    expect(() => validarPdfBase64('isto não é base64!!')).toThrow(/formato inválido/);
    expect(() => validarPdfBase64('')).toThrow(/obrigatório/);
    expect(() => validarPdfBase64(undefined)).toThrow(/obrigatório/);
    expect(() => validarPdfBase64(base64Pdf('x'.repeat(MAX_PDF_BYTES)))).toThrow(/grande demais/);
  });

  it('o nome do arquivo é limpo', () => {
    expect(nomeDeArquivoSeguro('../../etc/passwd')).not.toMatch(/[\\/]/);
    expect(nomeDeArquivoSeguro('intencao')).toBe('intencao.pdf');
    expect(nomeDeArquivoSeguro('')).toBe('intencao-de-compra.pdf');
  });
});

describe('tabela e permissão no banco (migração)', () => {
  it('só quem vê a simulação lê, e ninguém grava pelo navegador', () => {
    expect(migracao).toContain('ALTER TABLE public.assinaturas_simulacao ENABLE ROW LEVEL SECURITY;');
    expect(migracao).toMatch(/CREATE POLICY assinaturas_simulacao_select[\s\S]*FOR SELECT TO authenticated/);
    expect(migracao).toContain('SELECT 1 FROM public.simulacoes s WHERE s.id = simulacao_id');
    expect(migracao).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)/i);
    expect(migracao).toContain('GRANT SELECT ON public.assinaturas_simulacao TO authenticated;');
    expect(migracao).not.toMatch(/GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*TO (anon|authenticated)/i);
  });

  it('um envelope ativo por simulação', () => {
    expect(migracao).toMatch(/UNIQUE INDEX IF NOT EXISTS assinaturas_simulacao_ativa_uq[\s\S]*WHERE status IN \('enviado', 'em_assinatura', 'assinado'\)/);
  });

  it('a regra de quem pode enviar espelha a política de editar e só a função de servidor a chama', () => {
    expect(migracao).toContain('SECURITY DEFINER');
    expect(migracao).toContain('SET search_path = public');
    expect(migracao).toContain("has_permission(_usuario, 'simulacoes.gerenciar_todas')");
    expect(migracao).toContain('public.pode_aprovar(_usuario)');
    expect(migracao).toContain("has_permission(_usuario, 'simulacoes.ver_do_time')");
    expect(migracao).toContain('gerente_ve_simulacao(_usuario, s.user_id)');
    expect(migracao).toContain('REVOKE ALL ON FUNCTION public.pode_gerir_simulacao(UUID, UUID) FROM PUBLIC, anon, authenticated;');
    expect(migracao).toContain('GRANT EXECUTE ON FUNCTION public.pode_gerir_simulacao(UUID, UUID) TO service_role;');
    // O corretor vinculado só consulta: a regra não menciona corretor_user_id.
    expect(migracao).not.toContain('corretor_user_id');
  });
});

describe('função docusign (código)', () => {
  it('só roda ligada, com login, e confere a permissão e o status', () => {
    expect(funcao).toContain('Deno.env.get("ASSINATURA_LIGADA") !== "true"');
    expect(funcao).toContain('servico.auth.getUser(token)');
    expect(funcao).toContain('"pode_gerir_simulacao"');
    expect(funcao).toContain('exigirAprovada(simulacao.status)');
    expect(funcao).toContain('montarEnvioDoBanco(simulacao.dados_completos)');
  });

  it('não usa destinatário, assunto nem texto vindos da requisição', () => {
    expect(funcao).not.toMatch(/corpo\.(signatarios|assunto|corpo|marcadores)/);
    expect(funcao).toContain('assunto: envio.assunto');
    expect(funcao).toContain('signatarios: envio.signatarios');
  });

  it('anular exige poder editar; ver o andamento vale para quem enxerga a simulação', () => {
    expect(funcao).toMatch(/if \(acao === "anular"\) await exigirGestao\(\);/);
    expect(funcao).toContain('doUsuario.from("simulacoes").select("id").eq("id", simulacaoId)');
  });

  it('não fica aberta sem login e devolve erro genérico para falhas internas', () => {
    const config = ler('supabase/config.toml');
    expect(config).not.toMatch(/\[functions\.docusign\][\s\S]{0,40}verify_jwt\s*=\s*false/);
    expect(funcao).toContain('"Erro interno na assinatura."');
  });
});

describe('cliente da tela', () => {
  it('em produção a assinatura só aparece com VITE_ASSINATURA=ligada', async () => {
    vi.doMock('@/integrations/supabase/client', () => ({ supabase: {} }));
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_ASSINATURA', '');
    vi.resetModules();
    expect((await import('@/lib/assinaturaApi')).assinaturaDisponivel).toBe(false);

    vi.stubEnv('VITE_ASSINATURA', 'ligada');
    vi.resetModules();
    expect((await import('@/lib/assinaturaApi')).assinaturaDisponivel).toBe(true);
  });

  it('mostra o último envio de cada simulação', async () => {
    vi.doMock('@/integrations/supabase/client', () => ({ supabase: {} }));
    const { ultimaPorSimulacao } = await import('@/lib/assinaturaApi');
    const sig = (status: string, enviado_em: string, envelope_id: string) => ({
      simulacao_id: 's1',
      envelope_id,
      status: status as 'recusado',
      signatarios: [],
      enviado_em,
    });
    const r = ultimaPorSimulacao([sig('assinado', '2026-12-10T12:00:00Z', 'novo'), sig('recusado', '2026-12-01T12:00:00Z', 'antigo')]);
    expect(r.s1.envelopeId).toBe('novo');
    expect(r.s1.status).toBe('assinado');
  });
});
