// Monta supabase/functions/comissoes/regras.gerado.js a partir de src/, para a função do Supabase calcular o portal e
// as permissões exatamente como a tela. Rode depois de mexer em portal, agenda ou permissões:
//   node scripts/comissoes/gerar-funcao.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const raiz = fileURLToPath(new URL("../../", import.meta.url));
export const SAIDA = `${raiz}supabase/functions/comissoes/regras.gerado.js`;

export async function gerar() {
  const r = await build({
    stdin: {
      contents: [
        'export { linhasDasOS, ordenarLinhas, resumir } from "@/lib/comissoes/portal/portal";',
        'export { diaDoPagamento } from "@/lib/comissoes/sienge/agenda";',
        'export { acessoComissoes } from "@/lib/comissoes/permissoes";',
      ].join("\n"),
      resolveDir: raiz,
      loader: "ts",
    },
    alias: { "@": "./src" },
    absWorkingDir: raiz,
    bundle: true,
    format: "esm",
    target: "es2022",
    charset: "utf8",
    write: false,
    banner: { js: "// ARQUIVO GERADO por scripts/comissoes/gerar-funcao.mjs. Não edite." },
  });
  return r.outputFiles[0].text;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(SAIDA, await gerar(), "utf-8");
  console.log(`Gerado: ${SAIDA}`);
}
