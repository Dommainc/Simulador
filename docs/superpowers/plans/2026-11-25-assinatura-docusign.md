# Plano de implementação: assinatura DocuSign

Desenho: [2026-11-25-assinatura-docusign-design.md](../specs/2026-11-25-assinatura-docusign-design.md)

Regras gerais
- Teste primeiro, depois o código. Cada tarefa termina com `npx vitest run` verde e `npx tsc --noEmit -p tsconfig.app.json` limpo.
- Nada de commit, push, deploy, migração aplicada nem função publicada sem autorização expressa.
- O `supabase/functions/.env` é local e ignorado pelo git. Nunca imprimir seu conteúdo.
- Os envios reais ao sandbox só vão para e-mails do usuário.

## Tarefa 1. PDF com blocos e marcadores de assinatura

Arquivos: `src/lib/pdfGenerator.ts`, `src/test/pdfAssinatura.test.ts`.

1. Extrair a montagem do PDF de `generatePaymentFlowPdf` para uma função que devolve o `jsPDF` e o nome do arquivo; `generatePaymentFlowPdf` continua salvando como hoje. Nova `gerarPdfIntencaoBase64(dados): Promise<string>` para o envio (sempre oficial, sem marca d'água).
2. `renderObservacoes`: depois dos itens, um bloco de assinatura por cliente (linha, nome, CPF), na ordem titular e associados. Sobre cada linha, o marcador `/assina_N/` em texto branco de 1 pt. Se não couber, abre página nova (usar `CONTENT_BOTTOM`).
3. `renderTermoVendaFutura`: as linhas de assinatura existentes ganham `/termo_N/`.
4. Função pura `marcadoresDoPdf(clientes, tipo)` que devolve os marcadores esperados; usada pelo PDF e pelo módulo do DocuSign, para os dois não divergirem.
5. Testes: um marcador por cliente e na ordem; Futura tem os marcadores do termo e Normal/Direta não; o PDF oficial não contém "CÓPIA NÃO OFICIAL".

## Tarefa 2. Módulo do DocuSign

Arquivos: `supabase/functions/_shared/docusign.ts`, `src/test/docusign.test.ts`.

1. `obterToken(config)`: monta o JWT (`iss` = Integration Key, `sub` = User ID, `aud` = servidor de autenticação, `scope` = `signature impersonation`), assina com `node:crypto` (RS256, chave PKCS#1) e troca pelo token em `/oauth/token`. Guarda o token em memória até perto de expirar.
2. `criarEnvelope({ pdfBase64, nomeArquivo, assunto, corpo, signatarios, marcadores })`: um `signer` por cliente com `routingOrder` sequencial e `SignHere` ancorado em `/assina_N/` (e `/termo_N/` quando houver). Status `sent`. Retorna `envelopeId`.
3. `consultarEnvelope(envelopeId)`: status do envelope e de cada signatário, já traduzidos (`enviado`, `em_assinatura`, `assinado`, `recusado`, `anulado`, `falhou`).
4. `baixarAssinado(envelopeId)`: PDF combinado, em bytes.
5. `anularEnvelope(envelopeId, motivo)`.
6. Erros do DocuSign viram mensagens em português; `consent_required` explica como dar o consentimento.
7. Testes com `fetch` simulado: claims do JWT, corpo do envelope (ordem, âncoras, e-mails, tipo de documento), mapeamento de status, tradução de erro.

## Tarefa 3. Executor local no sandbox

Arquivos: `scripts/docusign-sandbox.ts`, `.gitignore` se precisar.

- Lê `supabase/functions/.env`, gera um PDF simples com jsPDF contendo os marcadores, envia para o e-mail passado por argumento, consulta o status e, com `--baixar`, baixa o PDF assinado.
- Uso: `npx vite-node scripts/docusign-sandbox.ts enviar voce@exemplo.com`, `... status <envelopeId>`, `... baixar <envelopeId>`.
- Checkpoint com o usuário: conferir no e-mail se o campo de assinatura caiu sobre a linha e se a ordem funciona (dois e-mails de teste).

## Tarefa 4. Tela (somente local)

Arquivos: `vite.config.ts` (plugin só em `serve`), `src/lib/assinaturaApi.ts`, `src/components/simulacoes/AssinaturaDialog.tsx`, `src/pages/MeusRegistros.tsx`, `src/components/wizard/steps/SummaryStep.tsx`.

1. Plugin de desenvolvimento que expõe `POST /api/docusign/enviar`, `GET /api/docusign/status`, `GET /api/docusign/baixar`, usando o módulo da Tarefa 2 e um arquivo local `.docusign-local/envelopes.json` (ignorado pelo git).
2. `assinaturaApi.ts`: em modo local chama o endpoint de desenvolvimento; senão chama a função do Supabase.
3. Regra pura `podeEnviarParaAssinatura(simulacao, usuario, escopo)`: aprovada, sem envelope ativo, e o usuário é autor, gerente do time ou ADM. Testada.
4. `AssinaturaDialog`: lista cada cliente (nome, e-mail, ordem), bloqueia cliente sem e-mail, envia, mostra o status e o botão Atualizar status.
5. Etiqueta de status em Meus registros e botão **Enviar para assinatura** na linha e no Resumo.
6. Testes: botão só para aprovada e para quem pode; cliente sem e-mail bloqueia.

## Tarefa 5. Servidor (escrito, não aplicado)

Arquivos: `supabase/migrations/2026112500000_assinaturas_simulacao.sql`, `supabase/functions/docusign-enviar/`, `docusign-status/`, `docusign-webhook/`, `supabase/config.toml`.

- Migração aditiva (tabela, RLS, índice de envelope ativo), com verificação final como as migrações anteriores.
- Funções com o mesmo padrão de origem e autenticação do `cv-crm-lookup`; o webhook valida o HMAC do DocuSign Connect.
- Testes de inspeção de fonte da migração e das funções. **Nada é aplicado nem publicado.**

## Tarefa 6. Verificação

1. `npm test`, `tsc` e lint dos arquivos novos.
2. Teste manual no sandbox com e-mails do usuário: envio real, assinatura do titular e do associado, status, PDF assinado.
3. Perguntar antes de commitar. A migração e as funções ficam pendentes até a autorização de publicar.
