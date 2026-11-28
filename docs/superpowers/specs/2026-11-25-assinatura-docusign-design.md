# Assinatura eletrônica da intenção de compra (DocuSign)

Data: 2026-11-25. Estado: desenho para revisão. **Nada vai para produção**: tudo é testado localmente, contra o sandbox do DocuSign.

## Decisões já tomadas

- Só os clientes assinam (titular e associados). Corretor, gerente e Domma não assinam.
- Envio **por e-mail, automático**: o sistema envia o PDF ao DocuSign e cada cliente recebe o link.
- **Ordem sequencial**: o titular assina primeiro, depois cada associado, um por vez.
- Vale para as **três variantes da intenção** (Normal, Futura e Direta). É o único PDF para cliente que o sistema gera.
- O envio só é possível com a simulação **aprovada**.
- Sem Docker: o DocuSign é testado por um executor local, no sandbox. A parte de servidor (função do Supabase, tabela, webhook) fica escrita, mas **não aplicada nem publicada**.

## 1. PDFs com marcadores de assinatura

- Todo PDF da intenção ganha, no fim da página de Observações, um bloco de assinatura por cliente: linha, nome e CPF. Hoje as variantes Normal e Direta não têm linha de assinatura.
- Sobre cada linha entra um **marcador invisível** (texto branco, corpo mínimo): `/assina_1/` para o titular, `/assina_2/` para o primeiro associado, e assim por diante. O DocuSign procura esse texto e coloca o campo de assinatura da pessoa ali.
- Na Venda Futura, o termo de ciência já tem uma linha por proponente. Ela passa a levar o marcador `/termo_1/`, `/termo_2/`... e cada cliente assina também o termo.
- A ordem dos clientes é: titular primeiro, depois os associados na ordem do cadastro.
- Se os blocos não couberem na página, o PDF abre outra.
- O PDF enviado para assinatura é o **oficial** (sem a marca "CÓPIA NÃO OFICIAL", com o selo de aprovado). Por isso só sai de simulação aprovada.

## 2. Módulo do DocuSign

Arquivo `supabase/functions/_shared/docusign.ts` (mesmo lugar do `graph.ts`). Usa só `fetch` e `node:crypto`, então roda no Deno (função do Supabase) e no Node (executor local e testes).

- **Autenticação:** token por JWT (grant de impersonação) assinado com a chave RSA. A chave vem em formato PKCS#1, que o `node:crypto` aceita.
- **Criar envelope:** recebe o PDF em base64, os signatários (nome, e-mail, ordem) e o assunto. Cada signatário recebe um campo de assinatura ancorado no marcador dele (e no do termo, na Venda Futura). Retorna o `envelopeId`.
- **Consultar status:** devolve o status do envelope e o de cada signatário.
- **Baixar o PDF assinado:** disponível quando o envelope está completo.
- Credenciais lidas do ambiente (`DOCUSIGN_*`). Nada fica no código.

## 3. Executor local (teste sem Docker)

- Script `scripts/docusign-sandbox.ts`, rodado com `vite-node`. Gera um PDF simples com os marcadores, envia ao e-mail de teste, consulta o status e baixa o PDF depois de assinado.
- Serve para provar, antes de mexer na tela, que autenticação, consentimento, posição dos campos e ordem de assinatura funcionam.

## 4. Tela

- Botão **Enviar para assinatura** na linha da simulação em Meus registros e no Resumo, **só com a simulação aprovada**. Quem pode: o autor, quem gerencia o time e o ADM (a mesma regra de baixar o PDF oficial). O corretor vinculado, que é só leitura, não envia.
- Antes de enviar, um diálogo mostra cada cliente (nome, e-mail, ordem) para conferir. Cliente sem e-mail bloqueia o envio.
- Etiqueta de status em Meus registros: Enviado, Em assinatura, Assinado, Recusado, Falhou. Botão **Atualizar status** consulta o DocuSign na hora.
- Quando assinada, o PDF assinado fica disponível para baixar.
- No ambiente local, a tela fala com um endpoint que só existe no servidor de desenvolvimento (`/api/docusign/...`), que usa o mesmo módulo e guarda o status em um arquivo local ignorado pelo git. Em produção, a mesma chamada vai para a função do Supabase.

## 5. Servidor (escrito, não aplicado)

- Migração com a tabela `assinaturas_simulacao`: `simulacao_id`, `envelope_id`, `status`, `signatarios` (json), `enviado_por`, `enviado_em`, `concluido_em`, `pdf_assinado_path`. Leitura permitida a quem enxerga a simulação; gravação só pela função (service role). Um envelope ativo por simulação; para reenviar, anula-se o anterior.
- Funções `docusign-enviar`, `docusign-status` e `docusign-webhook`, com `verify_jwt` e validação do chamador conforme o padrão das funções atuais. O webhook (DocuSign Connect) exige uma URL pública e só entra quando houver autorização para publicar.
- A migração e as funções **só são aplicadas com a sua autorização expressa**.

## 6. Cuidados

- O DocuSign envia e-mail de verdade ao endereço do signatário, mesmo no sandbox. Nos testes, usar simulações com e-mails seus.
- A chave privada colada no chat deve ser trocada por um par novo antes de ir para produção.
- Se um cliente recusar ou o envelope expirar, a simulação continua aprovada; só o status da assinatura muda.

## 7. Testes

- Módulo: com `fetch` simulado, conferir o JWT, o corpo do envelope (ordem, marcadores, e-mails), o tratamento de erro e o status.
- PDF: cada variante tem um marcador por cliente, na ordem; o termo da Futura tem os marcadores do termo; o PDF oficial não tem marca d'água.
- Tela: botão só com status aprovada e só para quem pode; cliente sem e-mail bloqueia.
- Manual: envio real no sandbox para um e-mail seu, assinando como titular e depois como associado.

## Pontos em aberto

- Posição exata do campo de assinatura em relação à linha (ajuste fino no sandbox).
- Texto do e-mail enviado ao cliente (assunto e corpo).
- Prazo de validade do envelope.
