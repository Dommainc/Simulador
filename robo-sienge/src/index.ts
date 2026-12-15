/** Robô de substituição da PRC pela NF: pega um pedido da fila, executa no Sienge, devolve o resultado. */
import { apiDoSienge } from "./api.ts";
import { lerConfig } from "./config.ts";
import { executarPedido } from "./executar.ts";
import { filaLocal, filaSupabase } from "./fila.ts";
import { telaDoSienge } from "./tela.ts";

const log = (texto: string) => console.log(`${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}  ${texto}`);
const motivo = (e: unknown) => (e instanceof Error ? e.message : String(e));

let config: ReturnType<typeof lerConfig>;
try {
  config = lerConfig();
} catch (e) {
  console.error(motivo(e));
  process.exit(1);
}

const fila =
  config.fila.tipo === "supabase"
    ? filaSupabase(config.fila.url, config.fila.chave, config.permiteEscrita)
    : filaLocal(config.fila.url, config.fila.segredo);
const api = apiDoSienge(config.api.subdominio, config.api.usuario, config.api.senha);
const umaVez = process.argv.includes("--uma-vez");

let bloqueio: string | null = null;
let ultimoAviso: string | null = null;
log(`Robô no ar (fila ${config.fila.tipo}).`);

for (;;) {
  let trabalhou = false;
  try {
    // Com o login recusado, não pega mais nada: insistir pode bloquear o usuário no Sienge.
    const proximo = bloqueio ? null : await fila.proximo();
    const aviso = bloqueio ? `Parado: ${bloqueio} Depois de corrigir, reinicie o robô.` : (proximo?.aviso ?? null);
    if (aviso && aviso !== ultimoAviso) log(aviso);
    ultimoAviso = aviso;

    if (proximo?.pedido && proximo.modo !== "desligado") {
      const { pedido, modo } = proximo;
      trabalhou = true;
      log(`${pedido.documento_prc} → ${pedido.documento_nf} (${modo === "ligado" ? "para valer" : "teste seco"})`);
      const tela = telaDoSienge(config.tela);
      try {
        const execucao = await executarPedido(pedido, modo, { api, tela });
        // A senha nunca vai para a fila, nem dentro de uma mensagem de erro.
        execucao.resultado.mensagem = execucao.resultado.mensagem.replaceAll(config.tela.senha, "***");
        await fila.terminar(pedido, execucao);
        log(`${execucao.resultado.ok ? "OK" : "ERRO"}: ${execucao.resultado.mensagem}`);
        bloqueio = tela.bloqueio();
      } finally {
        await tela.fechar();
      }
    } else if (umaVez && !aviso) {
      log(proximo?.modo === "desligado" ? "O robô está desligado em Configurações › Sienge." : "Nenhum pedido na fila.");
    }
  } catch (e) {
    log(`Falha: ${motivo(e)}`);
  }
  if (umaVez) break;
  if (!trabalhou) await new Promise((r) => setTimeout(r, config.intervaloSegundos * 1000));
}
