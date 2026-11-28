# Assinatura completa e reserva no CV

Data: 2026-11-26. Estado: desenho para revisão. **Tudo local**: nada é publicado, nenhuma migração é aplicada e nenhum endereço público é usado. A parte de servidor fica escrita, sem publicar.

## Objetivo

Quando a intenção de compra estiver **assinada por todos** no DocuSign, o simulador cria sozinho a reserva no CV CRM, com o fluxo (séries) feito no simulador e o cliente do pré-cadastro.

Este documento cobre a assinatura completa e a reserva. O pagamento do ato (boleto, Pix, link) é um desenho à parte.

## Decisões combinadas

- A Domma tem conta DocuSign de produção; o acesso à integração será liberado por alguém da empresa. Enquanto isso, tudo roda local.
- Sem endereço público não há webhook do DocuSign. Localmente o sistema **consulta** o status do envelope (o botão "Atualizar status" já existe) e passa a consultar sozinho enquanto há envio em andamento.
- Criação da reserva: **automática ao detectar a assinatura completa, com uma configuração que liga ou desliga**. Desligada por padrão. Com ela desligada, aparece o botão "Criar reserva no CV".
- O CV só tem o ambiente real (sem homologação). Por isso existe o **modo de simulação (dry-run)**: monta e valida o que seria enviado, sem enviar. O envio real só acontece com autorização expressa do responsável, uma reserva por vez, em unidade e cliente de teste indicados por ele.
- Tabela de preço (`idtabela`) e tipo de venda (`idtipovenda`) são **cadastrados pelo administrador por empreendimento**. O corretor não escolhe.
- O pré-cadastro do CV já traz o identificador da pessoa (`idpessoa_cv`); a reserva usa esse dado. Se vier vazio, o envio é bloqueado com aviso.
- Padrão de código igual ao do DocuSign: módulo único, executor local para teste, versão de servidor escrita e não publicada.

## API do CV usada (conforme a documentação informada)

| Passo | Chamada | Autenticação |
|---|---|---|
| Criar a reserva | `POST /api/v1/comercial/reservas` | e-mail e token nos headers |
| Criar cada série | `POST /api/v3/comercial/reservas/{idReserva}/condicoes` | Bearer |

A reserva recebe cliente, empreendimento, unidade, corretor, `idtipovenda`, `idtabela`, `condicoes` e associado. Pontos que a documentação deixa em aberto, a resolver no modo de simulação e no teste aprovado:

- A resposta da criação **não devolve o ID da reserva** (só código e mensagem).
- Os pares de identificadores (`idpessoa_cv` / `idpessoa_int` e semelhantes) aparecem todos como obrigatórios, mas a descrição diz que basta um de cada par.
- Com `idtabela` informado, as condições **não são validadas** contra a tabela.
- O erro 422 é genérico.

## Peças

1. **Montador da reserva**: função pura. Entrada: simulação aprovada, configuração do empreendimento e pré-cadastro. Saída: o corpo da reserva e das séries, ou a lista de bloqueios.
2. **Cliente do CV**: cria a reserva, descobre o ID e cria cada série. Cuida das duas autenticações. Local: módulo compartilhado com executor local. Servidor: função escrita, sem publicar.
3. **Configuração por empreendimento**: `idtabela` e `idtipovenda`, na aba Empreendimentos do painel.
4. **Registro da reserva**: tabela com uma linha por simulação (no máximo uma): status, o que foi enviado, ID no CV, erro e tentativas. Migração escrita e não aplicada; localmente, arquivo ignorado pelo git, como no DocuSign.
5. **Tela**: etiqueta de status, botão "Criar reserva no CV" com o resumo do que será enviado, modo de simulação e a configuração de criação automática.

## Fluxo

assinatura concluída por todos → montador valida → (modo de simulação mostra o resumo) → automático ligado ou botão → gera `idreserva_int` e cria a reserva → busca o ID pelo `idreserva_int` → cria as séries → grava o resultado. Qualquer erro interrompe e fica visível, com "Tentar de novo". A nova tentativa **procura antes de criar**, para nunca duplicar.

Estados da reserva: `nao_iniciada`, `simulada`, `criando`, `criada_sem_id`, `series_pendentes`, `concluida`, `erro`.

## Mapeamento do fluxo para as séries do CV

| Simulador | Série no CV | Observação |
|---|---|---|
| Ato | Ato (boleto) | Valor do ato **menos** a documentação |
| Documentação (5% da avaliação) | Parcela Mensal (boleto) | Uma parcela, vencimento no mês do ato |
| Parcelas do pró-soluto | Parcela Mensal (boleto) | Meses seguidos com valor igual viram uma série (valor, quantidade, mês inicial) |
| Reforços pontuais | Intermediária | Regra de identificação em aberto (ver abaixo) |
| Valor financiado | Financiamento | Da carta de aprovação |
| FGTS | FGTS | Da carta de aprovação |
| Subsídio | Subsídio | Da carta de aprovação |
| Desconto | Desconto (gerencial) | Não soma |
| Avaliação menos venda | Bônus (gerencial) | Só existe quando a venda é **menor** que a avaliação; não soma |

Taxa de obra e prestação do financiamento não são enviadas (não aparecem entre as séries). A série "Bônus" não tem outra origem no simulador.

### Conferência antes de enviar

**Ato + Parcela de documentação + Parcelas + Intermediárias + Financiamento + FGTS + Subsídio = Valor de venda − Desconto + Documentação**

As séries gerenciais (Desconto e Bônus) não entram na soma; são conferidas à parte contra o valor calculado pelo simulador. Esta fórmula deve ser confirmada no modo de simulação com um caso real antes do primeiro envio. Se a soma não fechar, o envio é bloqueado com o motivo.

### Intermediárias (decisão provisória)

O simulador só guarda parcelas por mês. Provisoriamente, **parcela isolada com valor diferente da mensalidade é Intermediária** (automático). Alternativa, se errar em casos reais: o corretor marcar na etapa Cálculos. A decidir após o primeiro teste.

## Bloqueios (cada um com mensagem em português)

Empreendimento sem `idtabela` ou `idtipovenda`; pré-cadastro ausente ou sem `idpessoa_cv`; corretor sem identificador no CV; unidade não disponível; soma das séries não fecha; assinatura não concluída por todos.

## Segurança

- Credenciais do CV (e-mail, token e Bearer) fora do repositório e fora do chat: arquivo local ignorado pelo git; no servidor, segredos do Supabase.
- Quem edita a configuração por empreendimento, liga a criação automática ou dispara a reserva precisa de permissão própria no catálogo.
- O que foi enviado e a resposta do CV ficam registrados para auditoria.
- Uma reserva por simulação; reserva criada nunca é recriada.

## Testes

- **Montador** (sem CV): agrupamento em séries, ato menos documentação, Bônus só com venda menor que a avaliação, soma que fecha e que bloqueia.
- **Cliente do CV** (respostas simuladas): ordem das chamadas, as duas autenticações, nova tentativa que procura antes de criar.
- **Permissões e configuração:** automático desligado por padrão, acesso restrito.
- **Teste manual:** envio real de **uma** reserva de teste, só com autorização expressa.

## Fora do escopo

Comissões, contratos, documentos, mensagens, kit de decoração, cessão, boleto de parcela (`/cadastrarboleto-2`) e qualquer publicação em produção.

## Pendências

1. Corpo de `POST .../condicoes` (campos de cada série).
2. Nome exato do tipo de cada série no CV e formato de datas e valores.
3. Credenciais da API (e-mail, token e Bearer), guardadas localmente, nunca no chat.
4. Unidade e cliente de teste para a primeira reserva real.
5. Confirmar a regra das Intermediárias e a fórmula da soma com um caso real.
