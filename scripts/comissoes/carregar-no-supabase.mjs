// Leva os dados do computador (.comissoes-local/) para o Supabase, depois das migrations.
//   node scripts/comissoes/carregar-no-supabase.mjs            só confere, não grava nada
//   node scripts/comissoes/carregar-no-supabase.mjs --gravar   grava
// Precisa de SUPABASE_SERVICE_ROLE_KEY em supabase/functions/.env (só para gravar). Nunca sobrescreve o que já está no
// banco: linha repetida é ignorada, então pode rodar de novo se parar no meio.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BUCKET = "comissoes-os-pdfs";

/** Na ordem de gravação (quem é referenciado vem antes). Só estas colunas vão: as das migrations. */
export const TABELAS = [
  { local: "beneficiarios", chave: "id", colunas: "id tipo id_cv nome documento banco agencia conta titular pix codigo_sienge ativo sincronizado_em banco_consultado_em criado_em atualizado_em atualizado_por" },
  { local: "regras", chave: "id", colunas: "id nome tipo canal variante empreendimento_chave vigencia_inicio vigencia_fim domma_minimo_centavos ativa enviar_sienge dia_pagamento criado_em atualizado_em" },
  { local: "regra_papeis", chave: "id", colunas: "id regra_id papel base percentual valor_fixo_centavos pct_antecipacao ordem_antecipacao beneficiario_id" },
  { local: "sienge_empresas", chave: "codigo", colunas: "codigo nome cnpj tipo atualizado_em atualizado_por" },
  { local: "sienge_centros_custo", chave: "codigo", colunas: "codigo nome empresa_codigo atualizado_em atualizado_por" },
  { local: "sienge_empreendimentos", chave: "empreendimento_chave", colunas: "empreendimento_chave empresa_spe building_id department_id resource_item centro_custo_id atualizado_em atualizado_por" },
  { local: "configuracoes", chave: "chave", colunas: "chave valor" },
  { local: "ajustes_beneficiario", chave: "documento,campo", colunas: "id documento campo valor atualizado_por atualizado_em" },
  { local: "ordens_servico", chave: "id", colunas: "id numero tipo venda_chave venda_cv_id regra_id status pdf_salvo pdf_path snapshot motivo_cancelamento criado_por criado_em cancelado_por cancelado_em" },
  { local: "contador_os", chave: "ano", colunas: "ano ultimo" },
  { local: "sienge_substituicoes", chave: "id", colunas: "id documento_prc bill_id_prc documento_nf bill_id_nf numero_os beneficiario valor_centavos status tentativas mensagem print_caminho teste_seco solicitado_por criado_em iniciado_em concluido_em" },
];

/** Lê as tabelas locais e deixa as linhas como o banco as espera. */
export function prepararCarga(ler) {
  return TABELAS.map((t) => {
    const colunas = t.colunas.split(" ");
    // Valor vazio não é enviado: a coluna fica com o padrão do banco (várias não aceitam nulo).
    let linhas = ler(t.local).map((l) => Object.fromEntries(colunas.filter((c) => l[c] !== null && l[c] !== undefined).map((c) => [c, l[c]])));
    // O robô chega ao ar em teste seco: a baixa de verdade é ligada na tela, depois de ver um teste passar.
    if (t.local === "configuracoes") linhas = linhas.map((l) => (l.chave === "sienge_robo_substituicao" ? { ...l, valor: "teste_seco" } : l));
    return { ...t, tabela: `comissoes_${t.local}`, linhas };
  });
}

/** O que o banco recusaria, dito antes de gravar. */
export function conferirCarga(carga) {
  const de = (nome) => carga.find((t) => t.local === nome).linhas;
  const problemas = [];
  const ids = (nome) => new Set(de(nome).map((l) => l.id));
  const beneficiarios = ids("beneficiarios");
  const regras = ids("regras");
  const vistos = new Set();
  for (const b of de("beneficiarios")) {
    if (b.tipo !== "fixo" && b.id_cv == null) problemas.push(`beneficiário "${b.nome}" sem id do CV`);
    const chave = b.tipo === "fixo" ? `fixo:${String(b.nome).toLowerCase()}` : `${b.tipo}:${b.id_cv}`;
    if (vistos.has(chave)) problemas.push(`beneficiário repetido (${chave})`);
    vistos.add(chave);
  }
  for (const p of de("regra_papeis")) {
    if (!regras.has(p.regra_id)) problemas.push(`papel "${p.papel}" aponta para uma regra que não existe`);
    if (p.beneficiario_id && !beneficiarios.has(p.beneficiario_id)) problemas.push(`papel "${p.papel}" aponta para um beneficiário que não existe`);
  }
  for (const os of de("ordens_servico")) if (os.regra_id && !regras.has(os.regra_id)) problemas.push(`${os.numero} usa uma regra que não existe mais`);
  const empresas = new Set(de("sienge_empresas").map((e) => e.codigo));
  for (const c of de("sienge_centros_custo")) if (c.empresa_codigo != null && !empresas.has(c.empresa_codigo)) problemas.push(`centro de custo ${c.codigo} sem a empresa ${c.empresa_codigo}`);
  return problemas;
}

function lerEnv(raiz) {
  const env = {};
  const arquivo = join(raiz, "supabase", "functions", ".env");
  if (existsSync(arquivo)) {
    for (const linha of readFileSync(arquivo, "utf-8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(linha);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return { ...env, ...process.env };
}

function arquivos(pasta, prefixo = "") {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? arquivos(join(pasta, e.name), `${prefixo}${e.name}/`) : [{ caminho: `${prefixo}${e.name}`, arquivo: join(pasta, e.name) }],
  );
}

async function main() {
  const raiz = fileURLToPath(new URL("../../", import.meta.url));
  const local = join(raiz, ".comissoes-local");
  const ler = (nome) => (existsSync(join(local, `${nome}.json`)) ? JSON.parse(readFileSync(join(local, `${nome}.json`), "utf-8")) : []);
  const carga = prepararCarga(ler);
  const pdfs = arquivos(join(local, "arquivos", BUCKET));

  for (const t of carga) console.log(`${String(t.linhas.length).padStart(5)}  ${t.tabela}`);
  console.log(`${String(pdfs.length).padStart(5)}  arquivos (PDF das OS e imagens do robô)`);
  const problemas = conferirCarga(carga);
  if (problemas.length) {
    console.log(`\n${problemas.length} problema(s):\n- ${problemas.slice(0, 20).join("\n- ")}`);
    process.exitCode = 1;
    return;
  }
  console.log("\nDados conferidos: nada que o banco recusaria.");
  if (!process.argv.includes("--gravar")) return console.log("Nada foi gravado. Para gravar, rode com --gravar.");

  const env = lerEnv(raiz);
  const projeto = /project_id\s*=\s*"([a-z0-9]+)"/.exec(readFileSync(join(raiz, "supabase", "config.toml"), "utf-8"))?.[1];
  const url = (env.SUPABASE_URL || `https://${projeto}.supabase.co`).replace(/\/$/, "");
  const chave = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error("Preencha SUPABASE_SERVICE_ROLE_KEY em supabase/functions/.env (Supabase › Project Settings › API keys).");
  const cabecalhos = { apikey: chave, Authorization: `Bearer ${chave}` };

  console.log(`\nGravando em ${url}`);
  for (const t of carga) {
    for (let i = 0; i < t.linhas.length; i += 200) {
      const r = await fetch(`${url}/rest/v1/${t.tabela}?on_conflict=${t.chave}&columns=${t.colunas.split(" ").filter((c) => t.linhas.some((l) => c in l)).join(",")}`, {
        method: "POST",
        headers: { ...cabecalhos, "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,missing=default,return=minimal" },
        body: JSON.stringify(t.linhas.slice(i, i + 200)),
      });
      if (!r.ok) throw new Error(`${t.tabela}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
    }
    const conta = await fetch(`${url}/rest/v1/${t.tabela}?select=*`, { method: "HEAD", headers: { ...cabecalhos, Prefer: "count=exact" } });
    console.log(`  ${t.tabela}: ${conta.headers.get("content-range")?.split("/")[1] ?? "?"} linhas no banco`);
  }
  for (const { caminho, arquivo } of pdfs) {
    const r = await fetch(`${url}/storage/v1/object/${BUCKET}/${caminho}`, {
      method: "POST",
      headers: { ...cabecalhos, "Content-Type": caminho.endsWith(".png") ? "image/png" : "application/pdf" },
      body: readFileSync(arquivo),
    });
    const texto = r.ok ? "" : await r.text();
    if (!r.ok && !/already exists|Duplicate/i.test(texto)) throw new Error(`${caminho}: HTTP ${r.status} ${texto.slice(0, 200)}`);
  }
  console.log(`  ${pdfs.length} arquivos no armazenamento\n\nPronto.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
