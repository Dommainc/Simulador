/**
 * Variáveis do robô. Localmente vêm de robo-sienge/.env (se existir) e de supabase/functions/.env, o mesmo arquivo do
 * simulador; no Railway, das variáveis do serviço.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { OpcoesDaTela } from "./tela.ts";

const caminho = (relativo: string) => fileURLToPath(new URL(relativo, import.meta.url));

export type Config = {
  fila: { tipo: "local"; url: string; segredo: string } | { tipo: "supabase"; url: string; chave: string };
  api: { subdominio: string; usuario: string; senha: string };
  tela: OpcoesDaTela;
  permiteEscrita: boolean;
  intervaloSegundos: number;
};

export function lerConfig(): Config {
  // O primeiro valor lido vale: ambiente, depois robo-sienge/.env, depois o .env do simulador.
  for (const arquivo of [caminho("../.env"), caminho("../../supabase/functions/.env")]) {
    if (existsSync(arquivo)) process.loadEnvFile(arquivo);
  }
  const env = process.env;
  const faltam: string[] = [];
  const exigir = (nome: string) => {
    const valor = env[nome]?.trim();
    if (!valor) faltam.push(nome);
    return valor ?? "";
  };

  const fila: Config["fila"] =
    env.ROBO_FILA === "supabase"
      ? { tipo: "supabase", url: exigir("SUPABASE_URL"), chave: exigir("SUPABASE_SERVICE_ROLE_KEY") }
      : { tipo: "local", url: env.SIMULADOR_URL || "http://localhost:8080", segredo: exigir("ROBO_SIENGE_SEGREDO") };
  const subdominio = exigir("SIENGE_SUBDOMINIO");
  const config: Config = {
    fila,
    api: { subdominio, usuario: exigir("SIENGE_USUARIO"), senha: exigir("SIENGE_SENHA") },
    tela: {
      subdominio,
      usuario: exigir("SIENGE_ROBO_USUARIO"),
      senha: exigir("SIENGE_ROBO_SENHA"),
      arquivoSessao: caminho("../.sessao.json"),
      navegador: env.ROBO_NAVEGADOR ?? (process.platform === "win32" ? "chrome" : ""),
      visivel: env.ROBO_VISIVEL === "true",
    },
    permiteEscrita: env.SIENGE_PERMITIR_ENVIO === "true",
    intervaloSegundos: Number(env.ROBO_INTERVALO_SEGUNDOS) || 30,
  };
  if (faltam.length) throw new Error(`Falta preencher: ${faltam.join(", ")}.`);
  return config;
}
