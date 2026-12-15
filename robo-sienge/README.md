# Robô de substituição da PRC pela NF

Quando o simulador cria o título de NF no Sienge, o robô entra no Sienge e baixa a PRC por substituição. A API do
Sienge não tem essa ação, por isso ele clica na tela, igual ao financeiro:

1. **Contas a Pagar › Títulos**: confere que a PRC e a NF estão **Completo**.
2. Abre o título da **NF** › aba **Substituição**.
3. Digita o número do título da **PRC** › **Consultar**.
4. Marca a parcela › **Salvar**.

Depois confere pela API: a PRC precisa aparecer como "Totalmente paga". Sem isso, o pedido fica com erro.

O andamento aparece no registro da OS, em **Substituição da PRC pela NF**.

## Antes de usar

- A PRC e a NF precisam estar **completas** (com apropriação de obra). No canal House o simulador já envia a
  apropriação ao criar o título. No IMOB, e em títulos criados antes disso, complete no Sienge e clique em
  **Tentar de novo**.
- O parâmetro **Configurações › Sienge › Robô de substituição da PRC** decide o que o robô faz:
  `Desligado` (padrão), `Teste seco` (faz tudo menos clicar em Salvar e guarda um print) ou `Ligado`.

## No computador: automático

Com o simulador aberto, o próprio servidor olha a fila a cada 15 segundos e executa sozinho, sem janela e sem clique.
Para a substituição de verdade: parâmetro em **Ligado** e `SIENGE_PERMITIR_ENVIO=true`.

Para o robô entrar sozinho no Sienge, preencha em `supabase/functions/.env` (nunca no código):

```
SIENGE_ROBO_USUARIO=e-mail do usuário do robô
SIENGE_ROBO_SENHA=senha dele
```

Sem isso ele usa a sessão salva em `robo-sienge/.sessao.json` por um login anterior, até ela vencer. Para criar a
sessão, clique em **Substituir agora** (em teste seco, **Testar agora**) no registro da OS e entre na janela que abrir.
Para ver o robô trabalhando, acrescente `ROBO_VISIVEL=true`.

### Rodar o robô separado, sem o botão

Precisa também de `ROBO_SIENGE_SEGREDO=um texto longo qualquer` no mesmo arquivo. Na raiz do projeto:

```powershell
$env:ROBO_VISIVEL="true"; node robo-sienge/src/index.ts --uma-vez
```

## Publicar no Railway

Só depois que o módulo de comissões estiver no Supabase. O passo a passo, com as variáveis do serviço, está em
[docs/comissoes-colocar-no-ar.md](../docs/comissoes-colocar-no-ar.md).

## Quando ele para

- **Verificação, captcha, troca de senha ou senha recusada**: para de pegar pedidos. Resolva entrando manualmente com
  o usuário do robô e reinicie.
- **"Baixa não confirmada"**: olhe o título no Sienge antes de tentar de novo.
