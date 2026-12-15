/**
 * No computador local o robô não fica rodando à parte: o próprio servidor do simulador executa os pedidos, sozinho
 * (substituirPendente) ou pelo botão "Substituir agora". Só é carregado quando há o que fazer, porque usa o Playwright.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { apiDoSienge } from '../../robo-sienge/src/api.ts';
import { executarPedido, type Api } from '../../robo-sienge/src/executar.ts';
import { telaDoSienge, type OpcoesDaTela, type TelaDoSienge } from '../../robo-sienge/src/tela.ts';
import { CHAVE_MODO_ROBO, liberarTravado, modoDoRobo, proximoDaFila, type PedidoSubstituicao } from '../../src/lib/comissoes/sienge/filaSubstituicao.ts';
import type { Armazem } from './armazem';

export type Contexto = {
  armazem: Pick<Armazem, 'lerConfig' | 'linhas' | 'reivindicarSubstituicao' | 'terminarSubstituicao'>;
  /** Conteúdo de supabase/functions/.env. */
  env: Record<string, string>;
  escritaLigada: boolean;
  raiz: string;
  log: (texto: string) => void;
  /** Ninguém clicou: o robô roda sem abrir janela. */
  sozinho?: boolean;
  criarApi?: (subdominio: string, usuario: string, senha: string) => Api;
  criarTela?: (opcoes: OpcoesDaTela) => TelaDoSienge;
};

export type Inicio = { ok: true; pedido: PedidoSubstituicao; fim: Promise<void> } | { ok: false; motivo: string };

const arquivoSessao = (raiz: string) => join(raiz, 'robo-sienge', '.sessao.json');

let ocupado = false;
/** Login que o Sienge recusou: insistir com a mesma senha pode bloquear o usuário. */
let recusado: { login: string; motivo: string } | null = null;

/** Confere o que é preciso, tira o pedido da fila e começa. Responde na hora; `fim` termina quando o robô terminar. */
export function iniciarSubstituicao(id: string, c: Contexto): Inicio {
  const nao = (motivo: string): Inicio => ({ ok: false, motivo });
  const { env } = c;
  const modo = modoDoRobo(c.armazem.lerConfig(CHAVE_MODO_ROBO));
  if (modo === 'desligado') return nao('A substituição está desligada. Ligue em Configurações › Sienge.');
  if (modo === 'ligado' && !c.escritaLigada) return nao('A escrita no Sienge está desligada neste computador (SIENGE_PERMITIR_ENVIO).');
  if (!env.SIENGE_SUBDOMINIO || !env.SIENGE_USUARIO || !env.SIENGE_SENHA) return nao('Falta a configuração da API do Sienge em supabase/functions/.env.');

  // Sem usuário e senha do robô: vale a sessão salva ou, no clique, a pessoa entra na janela que abrir.
  const usuario = env.SIENGE_ROBO_USUARIO ?? '';
  const senha = env.SIENGE_ROBO_SENHA ?? '';
  const login = `${usuario}\n${senha}`;
  const automatico = !!usuario && !!senha;
  if (automatico && recusado?.login === login) return nao(`${recusado.motivo} Corrija em supabase/functions/.env antes de tentar de novo.`);
  if (ocupado) return nao('O robô já está fazendo uma substituição. Espere terminar.');

  const pedido = c.armazem.reivindicarSubstituicao(modo, new Date(), id);
  if (!pedido) return nao('Este pedido não está mais aguardando substituição. Atualize a tela.');
  ocupado = true;

  const api = (c.criarApi ?? apiDoSienge)(env.SIENGE_SUBDOMINIO, env.SIENGE_USUARIO, env.SIENGE_SENHA);
  const tela = (c.criarTela ?? telaDoSienge)({
    subdominio: env.SIENGE_SUBDOMINIO,
    usuario,
    senha,
    arquivoSessao: arquivoSessao(c.raiz),
    navegador: env.ROBO_NAVEGADOR || (process.platform === 'win32' ? 'chrome' : ''),
    visivel: c.sozinho ? env.ROBO_VISIVEL === 'true' : !automatico || env.ROBO_VISIVEL !== 'false',
  });

  const fim = (async () => {
    try {
      const { resultado, print } = await executarPedido(pedido, modo, { api, tela });
      // A senha nunca vai para a fila, nem dentro de uma mensagem de erro.
      if (senha) resultado.mensagem = resultado.mensagem.split(senha).join('***');
      c.armazem.terminarSubstituicao(pedido.id, resultado, print ? Buffer.from(print) : null);
      c.log(`substituição ${pedido.documento_prc} → ${pedido.documento_nf}: ${resultado.ok ? 'OK' : 'ERRO'} ${resultado.mensagem}`);
      const bloqueio = tela.bloqueio();
      if (bloqueio) recusado = { login, motivo: bloqueio };
    } catch (e) {
      c.log(`substituição ${pedido.documento_prc}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      await tela.fechar();
      ocupado = false;
    }
  })();

  return { ok: true, pedido, fim };
}

/**
 * Sem ninguém clicar: executa o pedido mais antigo que está aguardando. Só quando o robô consegue entrar no Sienge
 * sozinho (usuário e senha no .env, ou a sessão salva de um login anterior).
 */
export function substituirPendente(c: Contexto): Inicio | null {
  const temLogin = !!c.env.SIENGE_ROBO_USUARIO && !!c.env.SIENGE_ROBO_SENHA;
  if (!temLogin && !existsSync(arquivoSessao(c.raiz))) return null;
  const agora = new Date();
  const fila = (c.armazem.linhas('sienge_substituicoes') as unknown as PedidoSubstituicao[]).map((p) => ({ ...p, ...liberarTravado(p, agora) }));
  const proximo = proximoDaFila(fila);
  return proximo ? iniciarSubstituicao(proximo.id, { ...c, sozinho: true }) : null;
}
