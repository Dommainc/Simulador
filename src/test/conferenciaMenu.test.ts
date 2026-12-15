import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Ligação do botão "Conferir documentos" em Meus Registros. A tela é grande e pesada para
 * renderizar, então, como nos outros testes dela (cvcrmSync), a ligação é conferida no código.
 */
const tela = readFileSync(join(process.cwd(), 'src/pages/MeusRegistros.tsx'), 'utf-8');

describe('Meus Registros — Conferir documentos', () => {
  it('a lista busca só o número do pré-cadastro, não o dados_completos inteiro', () => {
    const colunas = tela.slice(tela.indexOf('const COLUNAS_DA_LISTA'), tela.indexOf('function registroDaLista'));
    expect(colunas).toContain("'precadastro:dados_completos->>precadastro_id'");
    expect(colunas).not.toMatch(/pro_soluto_final, dados_completos/);
  });

  it('o número do pré-cadastro chega ao registro da lista dentro de dados_completos', () => {
    const funcao = tela.slice(tela.indexOf('function registroDaLista'), tela.indexOf('/** "R$ 280.000"'));
    expect(funcao).toContain('precadastro, ...s');
    expect(funcao).toContain('precadastro_id: precadastro ?? undefined');
  });

  it('o menu da simulação oferece a ação só com a permissão de executar', () => {
    expect(tela).toContain("can('conferencia_cv.executar') && { label: 'Conferir documentos'");
  });

  it('a ação fica no menu de quem não é só corretor vinculado, ao lado da reserva no CV', () => {
    const iReserva = tela.indexOf("label: 'Enviar reserva CV'");
    const iConferir = tela.indexOf("label: 'Conferir documentos'");
    const iVinculado = tela.indexOf('acoes={vinculado ? [');
    const iFora = tela.indexOf('] : [', iVinculado);
    expect(iConferir).toBeGreaterThan(iFora);
    expect(iConferir - iReserva).toBeLessThan(400);
  });

  it('abre o diálogo com a simulação escolhida e o fecha ao terminar', () => {
    expect(tela).toContain('onClick: () => setConferenciaAlvo(simulacao)');
    expect(tela).toMatch(/<ConferirDocumentosDialog[\s\S]*?simulacao=\{conferenciaAlvo\}/);
    expect(tela).toContain('onFechar={() => setConferenciaAlvo(null)}');
  });
});
