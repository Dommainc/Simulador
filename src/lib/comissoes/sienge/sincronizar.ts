import { banco as supabase } from "@/lib/comissoes/banco";
import { buscarNoCV, type RespostaBusca } from "@/lib/comissoes/cv/cliente";
import { empreendimentosDoCV } from "@/lib/comissoes/cv/empresas";
import { normalizar } from "@/lib/comissoes/os/chave";
import { lerTudoSienge, type LeitorSienge, type LinhaSienge } from "./cliente";

/** Só leitura nas APIs: o que o Sienge e o CV informam entra aqui; nada é criado, alterado nem apagado lá. */
export type ResultadoSync = { total: number; novos: number; atualizados: number; avisos: string[]; resumo: string };

const TAMANHO_LOTE = 200;
const pedacos = <T>(lista: T[]): T[][] => Array.from({ length: Math.ceil(lista.length / TAMANHO_LOTE) }, (_, i) => lista.slice(i * TAMANHO_LOTE, (i + 1) * TAMANHO_LOTE));
const inteiro = (s: string) => (/^\d+$/.test(s) && Number(s) > 0 ? Number(s) : null);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ---- Quando foi a última sincronização (tabela `configuracoes`, chave `sync_<nome>`) ---------------------------------------

export type NomeSync = "empresas" | "centros-custo" | "catalogos" | "empreendimentos-cv";

async function registrar(nome: NomeSync): Promise<void> {
  const { error } = await supabase.from("configuracoes").upsert({ chave: `sync_${nome}`, valor: new Date().toISOString() });
  if (error) throw error;
}

export async function ultimaSincronizacao(nome: NomeSync): Promise<string | null> {
  const { data, error } = await supabase.from("configuracoes").select("valor").eq("chave", `sync_${nome}`).maybeSingle();
  if (error) throw error;
  return data?.valor ?? null;
}

// ---- Empresas ----------------------------------------------------------------------------------------------------------

/** Traz as empresas do Sienge. As novas entram como SPE; o tipo (MAD/SPE) que você já definiu é mantido. Nada é apagado. */
export async function sincronizarEmpresas(ler: LeitorSienge = lerTudoSienge): Promise<ResultadoSync> {
  const linhas = await ler("empresas");
  const { data, error } = await supabase.from("sienge_empresas").select("codigo, tipo");
  if (error) throw error;
  const tipos = new Map<number, string>((data ?? []).map((e) => [e.codigo as number, e.tipo as string]));

  const linhasValidas = linhas.map((l) => ({ l, codigo: inteiro(l.codigo) })).filter((x): x is { l: LinhaSienge; codigo: number } => x.codigo !== null);
  const rows = linhasValidas.map(({ l, codigo }) => ({ codigo, nome: l.nome || l.razao || `Empresa ${codigo}`, cnpj: l.cnpj ?? null, tipo: tipos.get(codigo) ?? "spe" }));
  for (const lote of pedacos(rows)) {
    const { error: e } = await supabase.from("sienge_empresas").upsert(lote);
    if (e) throw e;
  }
  await registrar("empresas");

  const novos = rows.filter((r) => !tipos.has(r.codigo)).length;
  const avisos: string[] = [];
  if (rows.length === 0) avisos.push("O Sienge não devolveu nenhuma empresa.");
  if (novos > 0) avisos.push("Empresas novas entraram como SPE. Se alguma for a MAD, troque o tipo.");
  return { total: rows.length, novos, atualizados: rows.length - novos, avisos, resumo: `${plural(novos, "empresa nova", "empresas novas")}, ${plural(rows.length - novos, "atualizada", "atualizadas")}.` };
}

// ---- Centros de custo --------------------------------------------------------------------------------------------------

/** Traz os centros de custo e a empresa de cada um. Sem a empresa cadastrada aqui, mantém o vínculo que já existia. */
export async function sincronizarCentrosCusto(ler: LeitorSienge = lerTudoSienge): Promise<ResultadoSync> {
  const linhas = await ler("centrosCusto");
  const [empresas, centros] = await Promise.all([supabase.from("sienge_empresas").select("codigo"), supabase.from("sienge_centros_custo").select("codigo")]);
  if (empresas.error) throw empresas.error;
  if (centros.error) throw centros.error;
  const empresasLocais = new Set((empresas.data ?? []).map((e) => e.codigo as number));
  const existentes = new Set((centros.data ?? []).map((c) => c.codigo as number));

  const comEmpresa: { codigo: number; nome: string; empresa_codigo: number }[] = [];
  const semEmpresa: { codigo: number; nome: string }[] = [];
  for (const l of linhas) {
    const codigo = inteiro(l.codigo);
    if (codigo === null) continue;
    const nome = l.nome || `Centro de custo ${codigo}`;
    const empresa = inteiro(l.empresa ?? "");
    if (empresa !== null && empresasLocais.has(empresa)) comEmpresa.push({ codigo, nome, empresa_codigo: empresa });
    else semEmpresa.push({ codigo, nome });
  }
  // Grupos com colunas diferentes: sem a empresa, a coluna fica de fora e o vínculo que já existia não é apagado.
  for (const lote of pedacos(comEmpresa)) {
    const { error } = await supabase.from("sienge_centros_custo").upsert(lote);
    if (error) throw error;
  }
  for (const lote of pedacos(semEmpresa)) {
    const { error } = await supabase.from("sienge_centros_custo").upsert(lote);
    if (error) throw error;
  }
  await registrar("centros-custo");

  const total = comEmpresa.length + semEmpresa.length;
  const novos = [...comEmpresa, ...semEmpresa].filter((c) => !existentes.has(c.codigo)).length;
  const avisos: string[] = [];
  if (total === 0) avisos.push("O Sienge não devolveu nenhum centro de custo.");
  if (semEmpresa.length > 0) avisos.push(`${plural(semEmpresa.length, "centro de custo está", "centros de custo estão")} sem empresa cadastrada aqui. Sincronize as empresas primeiro e rode de novo.`);
  return { total, novos, atualizados: total - novos, avisos, resumo: `${plural(novos, "centro de custo novo", "centros de custo novos")}, ${plural(total - novos, "atualizado", "atualizados")}.` };
}

// ---- Documentos, indexadores e planos financeiros (listas para escolher NF, Real e Comissão de venda) ------------------------

export type ItemCatalogo = { codigo: string; nome: string };
export type Catalogos = Record<"documentos" | "indexadores" | "planos", ItemCatalogo[]>;

const CHAVE_CATALOGO = { documentos: "sienge_catalogo_documentos", indexadores: "sienge_catalogo_indexadores", planos: "sienge_catalogo_planos" } as const;

/** Plano de comissão: o nome contém "comissão" (com ou sem acento, em qualquer caixa). */
export function ehPlanoDeComissao(i: ItemCatalogo): boolean {
  return /comiss/i.test(i.nome);
}

export async function lerCatalogos(): Promise<Catalogos> {
  const { data, error } = await supabase.from("configuracoes").select("chave, valor").in("chave", Object.values(CHAVE_CATALOGO));
  if (error) throw error;
  const porChave = new Map<string, string>((data ?? []).map((l) => [l.chave as string, l.valor as string]));
  const ler = (chave: string): ItemCatalogo[] => {
    try {
      const v = JSON.parse(porChave.get(chave) ?? "[]");
      if (!Array.isArray(v)) return [];
      // Dados gravados antes da correção podem ter o mesmo código repetido: mostra cada código uma vez.
      const porCodigo = new Map<string, ItemCatalogo>();
      for (const i of v) if (i && typeof i.codigo === "string" && !porCodigo.has(i.codigo)) porCodigo.set(i.codigo, i);
      return [...porCodigo.values()];
    } catch {
      return [];
    }
  };
  return { documentos: ler(CHAVE_CATALOGO.documentos), indexadores: ler(CHAVE_CATALOGO.indexadores), planos: ler(CHAVE_CATALOGO.planos).filter(ehPlanoDeComissao) };
}

/** Traz as listas de documentos, indexadores e planos financeiros do Sienge, para escolher em vez de digitar o código. */
export async function sincronizarCatalogos(ler: LeitorSienge = lerTudoSienge): Promise<ResultadoSync> {
  const contagens: Record<string, number> = {};
  for (const recurso of ["documentos", "indexadores", "planos"] as const) {
    const lidos = (await ler(recurso)).map((l) => ({ codigo: l.codigo, nome: l.nome }));
    // Só os planos de comissão: a Domma não usa o resto do plano de contas.
    const itens = recurso === "planos" ? lidos.filter(ehPlanoDeComissao) : lidos;
    const { error } = await supabase.from("configuracoes").upsert({ chave: CHAVE_CATALOGO[recurso], valor: JSON.stringify(itens) });
    if (error) throw error;
    contagens[recurso] = itens.length;
  }
  await registrar("catalogos");
  const total = contagens.documentos + contagens.indexadores + contagens.planos;
  const avisos = total === 0 ? ["O Sienge não devolveu nenhum item."] : [];
  return { total, novos: 0, atualizados: total, avisos, resumo: `${plural(contagens.documentos, "documento", "documentos")}, ${plural(contagens.indexadores, "indexador", "indexadores")} e ${plural(contagens.planos, "plano financeiro", "planos financeiros")}.` };
}

// ---- Empreendimentos do CV ---------------------------------------------------------------------------------------------

type BuscaCV = (recurso: "empreendimentoCadastro", condicoes: [], maxPaginas: undefined, opcoes: { parametros: Record<string, string> }) => Promise<Pick<RespostaBusca, "consulta">>;

/** Traz os empreendimentos do CV como linhas a preencher (SPE, obra, centro de custo). Os que já existem não mudam. */
export async function sincronizarEmpreendimentosCV(buscar: BuscaCV = buscarNoCV as BuscaCV): Promise<ResultadoSync> {
  // O cadastro do CV devolve a lista inteira, qualquer que seja o filtro (o proxy exige um).
  const r = await buscar("empreendimentoCadastro", [], undefined, { parametros: { id: "1" } });
  const chaves = [...new Set(empreendimentosDoCV(r.consulta).map((e) => normalizar(e.nome)).filter(Boolean))];
  const { data, error } = await supabase.from("sienge_empreendimentos").select("empreendimento_chave");
  if (error) throw error;
  const existentes = new Set((data ?? []).map((e) => e.empreendimento_chave as string));
  const novas = chaves.filter((c) => !existentes.has(c));
  for (const lote of pedacos(novas.map((empreendimento_chave) => ({ empreendimento_chave })))) {
    const { error: e } = await supabase.from("sienge_empreendimentos").insert(lote);
    if (e) throw e;
  }
  await registrar("empreendimentos-cv");
  const avisos: string[] = [];
  if (chaves.length === 0) avisos.push("O CV não devolveu nenhum empreendimento.");
  if (novas.length > 0) avisos.push("Os empreendimentos novos entraram sem códigos: preencha a SPE, a obra e o centro de custo de cada um.");
  return { total: chaves.length, novos: novas.length, atualizados: chaves.length - novas.length, avisos, resumo: `${plural(novas.length, "empreendimento novo", "empreendimentos novos")}, ${chaves.length - novas.length} já cadastrados.` };
}
