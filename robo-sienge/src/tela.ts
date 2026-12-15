/**
 * A parte que clica no Sienge. Repete o que o financeiro faz (gravação de 09/12/2026):
 *   1. Contas a Pagar › Títulos: consulta a PRC e a NF e confere que as duas estão "Completo";
 *   2. abre o título da NF › aba "Substituição";
 *   3. digita o número do título da PRC em "Título" › "Consultar";
 *   4. marca a parcela da PRC › "Salvar".
 * Na dúvida, para: nunca marca uma linha que não seja a PRC do pedido.
 */
import { existsSync } from "node:fs";
import { chromium, type Browser, type Frame, type Locator, type Page } from "playwright";
import { ErroDefinitivo, type PedidoDeTela, type Tela } from "./executar.ts";

export type OpcoesDaTela = {
  subdominio: string;
  usuario: string;
  senha: string;
  arquivoSessao: string;
  /** "chrome" ou "msedge" usam o navegador instalado; vazio usa o do Playwright. */
  navegador?: string;
  visivel: boolean;
  /** Outro endereço no lugar do Sienge, para ensaiar com uma tela de mentira. */
  endereco?: string;
};

export type TelaDoSienge = Tela & {
  /** Preenchido quando o login foi recusado: insistir pode bloquear o usuário no Sienge. */
  bloqueio: () => string | null;
  fechar: () => Promise<void>;
};

const TEMPO = 60_000;

/** As telas antigas do Sienge ficam dentro de um quadro (iframe): procura o elemento visível em qualquer um. */
async function procurar(page: Page, busca: (quadro: Frame) => Locator): Promise<{ alvo: Locator; quadro: Frame } | null> {
  for (const quadro of page.frames()) {
    const alvo = busca(quadro).filter({ visible: true }).first();
    if ((await alvo.count().catch(() => 0)) > 0) return { alvo, quadro };
  }
  return null;
}

async function achar(page: Page, busca: (quadro: Frame) => Locator, oQue: string, tempo = TEMPO) {
  const fim = Date.now() + tempo;
  for (;;) {
    const achado = await procurar(page, busca);
    if (achado) return achado;
    if (Date.now() > fim) throw new Error(`Não achei ${oQue} na tela do Sienge.`);
    await page.waitForTimeout(300);
  }
}

/** Balões de "Novidade" do Sienge ficam por cima da tela. */
async function fecharAvisos(page: Page) {
  for (const botao of await page.getByRole("button", { name: /^\s*entendi\s*$/i }).all()) {
    await botao.click({ timeout: 3000 }).catch(() => {});
  }
}

const consulta = (q: Frame) => q.getByText("Consulta de títulos a pagar").first();
const botaoSiengeId = (q: Frame) => q.getByText(/entrar com\s+sienge id/i);
const pedeVerificacao = (q: Frame) =>
  q.getByText(/código de verificação|verificação em duas etapas|verifique sua identidade|não sou um robô|sua senha expirou|crie uma nova senha|é necessário (alterar|redefinir)/i);
const acessoNegado = (q: Frame) => q.getByText(/(e-?mail|usuário|senha)[^.]{0,30}(incorret|inválid)|credenciais inválidas|conta bloqueada/i);
const campoEmail = (q: Frame) => q.locator('input[type="email"], input[name="username"], input[name="email"], input[id="username"]');
const campoSenha = (q: Frame) => q.locator('input[type="password"]');
const botaoSeguir = (q: Frame) => q.getByRole("button", { name: /^\s*(entrar|continuar|próximo|avançar|acessar)\s*$/i });

export function telaDoSienge(opcoes: OpcoesDaTela): TelaDoSienge {
  let navegador: Browser | null = null;
  let pagina: Page | null = null;
  let recusado: string | null = null;

  const raiz = opcoes.endereco ?? `https://${opcoes.subdominio}.sienge.com.br/sienge`;
  const urlTitulos = `${raiz}/8/index.html#/financeiro/contas-pagar/titulos`;

  async function abrir(): Promise<Page> {
    navegador = await chromium.launch({ headless: !opcoes.visivel, channel: opcoes.navegador || undefined });
    const contexto = await navegador.newContext({
      viewport: { width: 1600, height: 900 },
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      storageState: existsSync(opcoes.arquivoSessao) ? opcoes.arquivoSessao : undefined,
    });
    contexto.setDefaultTimeout(TEMPO);
    pagina = await contexto.newPage();
    return pagina;
  }

  function recusar(motivo: string): never {
    recusado = motivo;
    throw new ErroDefinitivo(motivo);
  }

  /**
   * Sem usuário e senha configurados: usa a sessão salva; se ela venceu, a pessoa entra na janela aberta e o robô
   * continua daí. Sem janela, não há quem entre.
   */
  async function esperarLoginDaPessoa(page: Page) {
    const fim = Date.now() + (opcoes.visivel ? 5 : 1) * TEMPO;
    let foraDaConsulta = 0;
    while (Date.now() < fim) {
      if (await procurar(page, consulta)) {
        await page.context().storageState({ path: opcoes.arquivoSessao });
        return;
      }
      const noLogin = (await procurar(page, botaoSiengeId)) || (await procurar(page, campoEmail)) || (await procurar(page, campoSenha));
      // Depois do login o Sienge pode cair na página inicial: volta para a consulta de títulos.
      foraDaConsulta = !noLogin && page.url().startsWith(raiz) ? foraDaConsulta + 1 : 0;
      if (foraDaConsulta >= 8) {
        foraDaConsulta = 0;
        await page.goto(urlTitulos, { waitUntil: "domcontentloaded" });
      }
      await page.waitForTimeout(1000);
    }
    if (!opcoes.visivel) {
      throw new ErroDefinitivo('A sessão do Sienge venceu e o robô não tem usuário e senha. Preencha SIENGE_ROBO_USUARIO e SIENGE_ROBO_SENHA em supabase/functions/.env e clique em "Tentar de novo".');
    }
    throw new Error("Ninguém entrou no Sienge na janela que o robô abriu. Clique de novo e faça o login.");
  }

  /** Login pelo Sienge ID. Cada campo é preenchido uma vez só; captcha ou código de verificação param o robô. */
  async function entrar(page: Page) {
    await page.goto(urlTitulos, { waitUntil: "domcontentloaded" });
    if (!opcoes.usuario || !opcoes.senha) return esperarLoginDaPessoa(page);
    const feitos = new Set<string>();
    const umaVez = async (passo: string, busca: (q: Frame) => Locator, acao: (alvo: Locator) => Promise<void>) => {
      if (feitos.has(passo)) return false;
      const achado = await procurar(page, busca);
      if (!achado) return false;
      feitos.add(passo);
      await acao(achado.alvo);
      return true;
    };
    const fim = Date.now() + 2 * TEMPO;
    while (Date.now() < fim) {
      if (await procurar(page, consulta)) {
        await page.context().storageState({ path: opcoes.arquivoSessao });
        return;
      }
      if (await procurar(page, pedeVerificacao)) recusar("O login do Sienge pediu uma verificação (código, captcha ou troca de senha). Entre uma vez manualmente com o usuário do robô e resolva.");
      if (await procurar(page, acessoNegado)) recusar("O Sienge recusou o usuário ou a senha do robô. Confira SIENGE_ROBO_USUARIO e SIENGE_ROBO_SENHA.");
      const avancou =
        (await umaVez("botao", botaoSiengeId, (a) => a.click())) ||
        // Lista de contas lembradas: depois do e-mail digitado, o endereço na tela já não é um botão de conta.
        (!feitos.has("email") && (await umaVez("conta", (q) => q.getByText(opcoes.usuario, { exact: true }), (a) => a.click()))) ||
        (!feitos.has("conta") && (await umaVez("outra", (q) => q.getByText(/usar outra conta/i), (a) => a.click()))) ||
        (await umaVez("email", campoEmail, async (a) => {
          await a.fill(opcoes.usuario);
          // Em duas etapas o botão leva à senha; em uma só, quem envia é o passo da senha.
          if (!(await procurar(page, campoSenha))) await a.press("Enter");
        })) ||
        (await umaVez("senha", campoSenha, async (a) => {
          // O erro do Playwright repete o texto digitado: aqui ele nunca sai.
          await a.fill(opcoes.senha).catch(() => {
            throw new Error("Não consegui preencher a senha na tela de login.");
          });
          const seguir = await procurar(page, botaoSeguir);
          if (seguir) await seguir.alvo.click();
          else await a.press("Enter");
        }));
      await page.waitForTimeout(avancou ? 1500 : 500);
    }
    // Senha enviada e não entrou: não tenta de novo sozinho.
    if (feitos.has("senha")) recusar("O login no Sienge não terminou depois de enviar a senha. Confira o usuário e a senha do robô.");
    throw new Error("O login no Sienge não terminou a tempo.");
  }

  /** Consulta o título, confere que o cadastro está completo e devolve a linha. */
  async function consultarTitulo(page: Page, billId: number, qual: string): Promise<Locator> {
    await page.goto(urlTitulos, { waitUntil: "domcontentloaded" });
    await page.reload({ waitUntil: "domcontentloaded" });
    const campo = await achar(page, (q) => q.getByLabel("Título", { exact: true }), "o campo Título da consulta");
    await fecharAvisos(page);
    await campo.alvo.fill(String(billId));
    await campo.alvo.press("Tab");
    await (await achar(page, (q) => q.getByRole("button", { name: /^\s*consultar\s*$/i }), "o botão Consultar")).alvo.click();
    const numero = new RegExp(`^\\s*${billId}\\s*$`);
    const { alvo: linha } = await achar(page, (q) => q.locator('tr, [role="row"]').filter({ has: q.getByText(numero) }), `o título ${billId} na consulta`);
    if (/incompleto|em inclusão/i.test(await linha.innerText())) {
      throw new ErroDefinitivo(`O título da ${qual} (${billId}) está incompleto no Sienge: falta a apropriação de obra. Complete o título e clique em "Tentar de novo".`);
    }
    return linha;
  }

  async function substituir({ billIdPRC, documentoPRC, billIdNF, efetuar }: PedidoDeTela) {
    const page = await abrir();
    let avisoDoSienge: string | null = null;
    page.on("dialog", (d) => {
      // Na gravação não aparece nenhuma janela de confirmação: se aparecer, cancela e avisa.
      avisoDoSienge = d.message();
      void d.dismiss();
    });
    await entrar(page);

    await consultarTitulo(page, billIdPRC, "PRC");
    const linhaNF = await consultarTitulo(page, billIdNF, "NF");
    await fecharAvisos(page);
    // Clicar no número só seleciona a célula: quem abre o título é o lápis da coluna Ações.
    await linhaNF.getByRole("button", { name: "Editar", exact: true }).click();

    const aba = await achar(page, (q) => q.getByRole("link", { name: "Substituição", exact: true }), "a aba Substituição do título da NF");
    await aba.alvo.click();

    // O primeiro "Título" é o da própria NF (bloqueado); o editável é o da seleção para substituição.
    const { alvo: campo, quadro } = await achar(
      page,
      (q) =>
        q.locator(
          "xpath=//tr[*[self::td or self::th][normalize-space(translate(.,':*',''))='Título']]//input[not(@type='hidden') and not(@type='checkbox') and not(@type='button') and not(@type='image') and not(@readonly) and not(@disabled)]",
        ),
      "o campo Título da seleção para substituição",
    );
    await campo.fill(String(billIdPRC));
    await campo.press("Tab");
    await page.waitForTimeout(1000);
    await quadro.getByRole("button", { name: /^\s*consultar\s*$/i }).click();

    const daPRC = ({ valores }: { valores: string[] }) => valores.includes(documentoPRC);
    const prazo = Date.now() + 20_000;
    let caixas = await resultado(page);
    while (!caixas.some(daPRC)) {
      if (Date.now() > prazo) {
        throw new ErroDefinitivo(`A consulta não trouxe a PRC ${documentoPRC} (título ${billIdPRC}) para substituir. Confira no Sienge se ela já foi substituída.`);
      }
      await page.waitForTimeout(500);
      caixas = await resultado(page);
    }

    for (const { caixa } of caixas.filter(daPRC)) await caixa.check();
    for (const item of caixas) {
      if ((await item.caixa.isChecked()) && !daPRC(item)) {
        throw new ErroDefinitivo("Há uma parcela de outro título marcada na tela de substituição. Nada foi salvo.");
      }
    }

    // Procurado também no teste seco, para o teste acusar se o botão mudar.
    const salvar = await achar(page, (q) => q.getByRole("button", { name: /^\s*salvar\s*$/i }), "o botão Salvar");
    if (!efetuar) return;
    await salvar.alvo.click();
    // Quem confirma a baixa é a API; aqui só se espera a tela responder.
    await achar(page, (q) => q.getByText(/dados foram inseridos com sucesso/i), "a confirmação do Sienge", 30_000).catch(() => {});
    if (avisoDoSienge) throw new ErroDefinitivo(`O Sienge abriu um aviso ao salvar: "${avisoDoSienge}". Confira o título.`);
  }

  /**
   * Cada caixa de marcação visível, com o conteúdo de cada célula da sua linha. Na grade do Sienge o número do
   * documento é o valor de um campo, não texto. Só laços simples dentro da página: as telas antigas trocam funções
   * nativas como Array.from.
   */
  async function resultado(page: Page) {
    const itens: { caixa: Locator; valores: string[] }[] = [];
    for (const quadro of page.frames()) {
      const caixas = await quadro.locator('input[type="checkbox"]').filter({ visible: true }).all().catch(() => []);
      for (const caixa of caixas) {
        const valores = await caixa
          .evaluate((el) => {
            const lidos: string[] = [];
            const celulas = el.closest("tr")?.getElementsByTagName("td");
            for (let i = 0; celulas && i < celulas.length; i++) {
              lidos.push(String(celulas[i].textContent).trim());
              const campos = celulas[i].getElementsByTagName("input");
              for (let j = 0; j < campos.length; j++) lidos.push(String(campos[j].value).trim());
            }
            return lidos;
          })
          .catch(() => [] as string[]);
        itens.push({ caixa, valores });
      }
    }
    return itens;
  }

  return {
    substituir,
    fotografar: async () => (pagina ? await pagina.screenshot({ fullPage: true }) : null),
    bloqueio: () => recusado,
    fechar: async () => {
      await navegador?.close().catch(() => {});
      navegador = null;
      pagina = null;
    },
  };
}
