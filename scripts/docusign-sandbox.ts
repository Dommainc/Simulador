/**
 * Executor local da integração DocuSign, contra o SANDBOX. Não toca o Supabase nem a
 * produção: lê as credenciais de supabase/functions/.env e usa o mesmo módulo das
 * funções de servidor (supabase/functions/_shared/docusign.ts).
 *
 * Uso (na raiz do projeto):
 *   npx vite-node scripts/docusign-sandbox.ts autenticar
 *   npx vite-node scripts/docusign-sandbox.ts enviar <email1> [email2 ...] [--termo]
 *   npx vite-node scripts/docusign-sandbox.ts status <envelopeId>
 *   npx vite-node scripts/docusign-sandbox.ts baixar <envelopeId> [arquivo.pdf]
 *   npx vite-node scripts/docusign-sandbox.ts anular <envelopeId>
 *
 * `enviar` manda e-mail DE VERDADE ao endereço informado, mesmo no sandbox: use só
 * e-mails seus. Cada e-mail é um signatário, na ordem (o primeiro assina primeiro).
 * Nunca imprime credenciais.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import jsPDF from 'jspdf';
import { configDoAmbiente, criarClienteDocusign } from '../supabase/functions/_shared/docusign';
import { marcadoresDoPdf } from '../src/lib/marcadoresAssinatura';

/** Lê um .env simples (CHAVE=valor, com ou sem aspas). */
function lerEnv(caminho: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const linha of readFileSync(caminho, 'utf-8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let valor = m[2];
    if (/^".*"$/.test(valor) || /^'.*'$/.test(valor)) valor = valor.slice(1, -1);
    env[m[1]] = valor;
  }
  return env;
}

/** PDF de teste: uma linha de assinatura por signatário, com o marcador invisível por cima. */
function pdfDeTeste(nomes: string[], comTermo: boolean): string {
  const marcadores = marcadoresDoPdf(nomes.length, comTermo ? 'futura' : 'normal');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  doc.setFontSize(16);
  doc.text('Teste de integração DocuSign (sandbox)', 60, 80);
  doc.setFontSize(10);
  doc.text('Documento de teste do Simulador Domma. Sem valor contratual.', 60, 102);

  const bloco = (titulo: string, y0: number, marcadorDe: (i: number) => string) => {
    doc.setFontSize(12);
    doc.setTextColor(0, 0, 0);
    doc.text(titulo, 60, y0);
    nomes.forEach((nome, i) => {
      const y = y0 + 70 + i * 80;
      // Marcador: branco e minúsculo, logo acima da linha.
      doc.setFontSize(1);
      doc.setTextColor(255, 255, 255);
      doc.text(marcadorDe(i), 98, y - 3);
      doc.setTextColor(0, 0, 0);
      doc.setLineWidth(0.5);
      doc.line(98, y, 338, y);
      doc.setFontSize(9);
      doc.text(nome, 98, y + 12);
    });
  };

  bloco('Assinatura dos clientes:', 160, (i) => marcadores.assinatura[i]);
  if (comTermo) {
    doc.addPage();
    doc.setFontSize(14);
    doc.text('Termo de ciência (teste)', 60, 80);
    bloco('Assinatura no termo:', 120, (i) => marcadores.termo[i]);
  }
  return Buffer.from(doc.output('arraybuffer')).toString('base64');
}

async function principal() {
  const [comando, ...resto] = process.argv.slice(2);
  const env = lerEnv(join(process.cwd(), 'supabase', 'functions', '.env'));
  const cliente = criarClienteDocusign(configDoAmbiente(env));

  switch (comando) {
    case 'autenticar': {
      await cliente.obterToken();
      console.log('OK: autenticou no DocuSign (credenciais e consentimento válidos).');
      return;
    }
    case 'enviar': {
      const comTermo = resto.includes('--termo');
      const emails = resto.filter((a) => !a.startsWith('--'));
      if (emails.length === 0) throw new Error('Informe ao menos um e-mail: enviar voce@exemplo.com [outro@exemplo.com]');
      const nomes = emails.map((_, i) => (i === 0 ? 'Cliente Titular (teste)' : `Cliente Associado ${i} (teste)`));
      const marcadores = marcadoresDoPdf(emails.length, comTermo ? 'futura' : 'normal');
      const r = await cliente.criarEnvelope({
        pdfBase64: pdfDeTeste(nomes, comTermo),
        nomeArquivo: 'teste-intencao.pdf',
        assunto: 'TESTE - Intenção de compra para assinatura',
        corpo: 'Envio de teste do Simulador Domma no sandbox do DocuSign.',
        signatarios: emails.map((email, i) => ({ nome: nomes[i], email })),
        marcadoresAssinatura: marcadores.assinatura,
        marcadoresTermo: marcadores.termo,
      });
      console.log(`Envelope enviado: ${r.envelopeId} (${r.status}). Ordem: ${emails.join(' -> ')}`);
      return;
    }
    case 'status': {
      const id = resto[0];
      if (!id) throw new Error('Informe o envelopeId.');
      const s = await cliente.consultarEnvelope(id);
      console.log(`Envelope ${s.envelopeId}: ${s.status}`);
      for (const p of s.signatarios) console.log(`  ${p.ordem}. ${p.nome} <${p.email}>: ${p.status}${p.assinadoEm ? ` (${p.assinadoEm})` : ''}`);
      return;
    }
    case 'baixar': {
      const [id, arquivo = 'assinado.pdf'] = resto;
      if (!id) throw new Error('Informe o envelopeId.');
      const bytes = await cliente.baixarAssinado(id);
      writeFileSync(arquivo, bytes);
      console.log(`PDF salvo em ${arquivo} (${bytes.length} bytes).`);
      return;
    }
    case 'anular': {
      const id = resto[0];
      if (!id) throw new Error('Informe o envelopeId.');
      await cliente.anularEnvelope(id, 'Teste encerrado');
      console.log(`Envelope ${id} anulado.`);
      return;
    }
    default:
      console.log('Comandos: autenticar | enviar <emails...> [--termo] | status <id> | baixar <id> [arquivo] | anular <id>');
  }
}

principal().catch((e) => {
  console.error(`ERRO: ${(e as Error).message}`);
  process.exit(1);
});
