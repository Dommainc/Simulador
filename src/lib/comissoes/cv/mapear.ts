import { mascaraDinheiro, type FormularioOS } from "@/lib/comissoes/os/formulario";

/** Campos do formulário que o CV pode preencher. */
export type CampoCV =
  | "empreendimento"
  | "bloco"
  | "unidade"
  | "cliente"
  | "imobiliaria"
  | "corretor"
  | "valorUnidade"
  | "desconto"
  | "valorVenda"
  | "valorAto"
  | "dataVenda"
  | "razaoSocial"
  | "cnpj"
  | "endereco";

export type ReservaCV = Record<string, unknown>;

/** Uma série de pagamento da reserva no CV (linha de /reservas/condicoes). */
export type SerieCV = { nome: string; valorCentavos: number; parcelas: number; vencimento: string };

export type VendaDoCV = {
  /** Valores a aplicar no formulário. */
  campos: Partial<Pick<FormularioOS, CampoCV | "vendaPorSeries">>;
  /** Campos que vieram do CV (a tela mostra a etiqueta "CV"). */
  doCV: CampoCV[];
  /** Campos calculados a partir do CV (ex.: desconto = Valor de avaliação − Valor de venda). */
  calculados: CampoCV[];
  idreserva: string;
  /** O que não deu para preencher e precisa ser digitado. */
  faltando: CampoCV[];
  /** Séries de pagamento encontradas (para conferência na tela). */
  series: SerieCV[];
  /** Observações do mapeamento que o usuário deve conferir. */
  avisos: string[];
};

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** minúsculas, sem acento, só letras e números separados por espaço. */
const norm = (s: unknown) =>
  texto(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Valor em reais vindo do CV ("352000.00", 352000, "352.000,00") → centavos; vazio/zero → null. */
export function centavosDoCV(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v > 0 ? Math.round(v * 100) : null;
  let s = String(v).trim().replace(/^R\$\s*/, "");
  if (!s) return null;
  // Formato brasileiro ("1.234,56") ou internacional ("1234.56").
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

/** Valor que pode vir negativo (desconto lançado como "-5000"): devolve o módulo em centavos. */
function centavosAbsolutos(v: unknown): number | null {
  const t = texto(v).replace(/^-/, "").replace(/^\(|\)$/g, "");
  return centavosDoCV(t);
}

const aDinheiro = (centavos: number) => mascaraDinheiro(String(centavos));

/** "2026-10-01 10:15:26" ou "2026-10-01" → "2026-10-01". */
function soData(v: unknown): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(texto(v));
  return m ? m[1] : "";
}

const INATIVO = new Set(["0", "false", "n", "nao", "inativo"]);

/** Converte as linhas de /reservas/condicoes em séries, ignorando as marcadas como inativas. */
export function lerSeries(condicoes: ReservaCV[] | null | undefined): SerieCV[] {
  const series: SerieCV[] = [];
  for (const c of condicoes ?? []) {
    if (c.ativo !== undefined && c.ativo !== null && INATIVO.has(norm(c.ativo))) continue;
    const nome = texto(c.serie);
    const valor = centavosAbsolutos(c.valor);
    if (!nome || valor === null) continue;
    series.push({
      nome,
      valorCentavos: valor,
      parcelas: Math.max(1, Math.round(Number(c.parcela_quantidade)) || 1),
      vencimento: soData(c.vencimento),
    });
  }
  return series;
}

/** Séries que não entram no valor de venda. */
const SERIE_FORA_DA_VENDA = /documenta|desconto|bonus/;

/**
 * Valor de venda: soma das séries (valor × parcelas), exceto documentação, desconto e bônus. Zero se não houver séries.
 */
export function valorDeVendaDasSeries(series: SerieCV[]): number {
  return series.filter((s) => !SERIE_FORA_DA_VENDA.test(norm(s.nome))).reduce((soma, s) => soma + s.valorCentavos * s.parcelas, 0);
}

/**
 * Converte uma reserva do CV (e, se houver, a unidade e as séries de pagamento) nos campos do formulário.
 * Nomes dos campos conforme o esquema do CVDW: idreserva, empreendimento, bloco, unidade, cliente,
 * corretor, imobiliaria, valor_contrato, data_venda; /unidades: valor; /reservas/condicoes: serie, valor.
 */
export function mapearReserva(reserva: ReservaCV, unidade?: ReservaCV | null, condicoes?: ReservaCV[] | null): VendaDoCV {
  const campos: VendaDoCV["campos"] = {};
  const doCV: CampoCV[] = [];
  const calculados: CampoCV[] = [];
  const faltando: CampoCV[] = [];
  const avisos: string[] = [];

  const texto1 = (campo: CampoCV, valor: unknown) => {
    const t = texto(valor);
    if (t) {
      campos[campo] = t as never;
      doCV.push(campo);
    } else faltando.push(campo);
  };

  texto1("empreendimento", reserva.empreendimento);
  texto1("bloco", reserva.bloco);
  texto1("unidade", reserva.unidade);
  texto1("cliente", reserva.cliente);
  texto1("imobiliaria", reserva.imobiliaria);
  texto1("corretor", reserva.corretor);

  const venda = centavosDoCV(reserva.valor_contrato);
  if (venda !== null) {
    campos.valorVenda = aDinheiro(venda);
    doCV.push("valorVenda");
  } else faltando.push("valorVenda");

  // Valor de avaliação: valor de tabela gravado na própria reserva (vgv_tabela); sem ele, o preço atual da unidade.
  const tabela = centavosDoCV(reserva.vgv_tabela) ?? centavosDoCV(unidade?.valor);
  if (tabela !== null) {
    campos.valorUnidade = aDinheiro(tabela);
    doCV.push("valorUnidade");
  } else faltando.push("valorUnidade");

  // Séries de pagamento: o valor do ato vem da série "Ato"; o desconto, de uma série "Desconto" se houver.
  const series = lerSeries(condicoes);
  const exatas = series.filter((s) => norm(s.nome) === "ato");
  const atoSeries = exatas.length > 0 ? exatas : series.filter((s) => /^ato\b/.test(norm(s.nome)));
  if (atoSeries.length > 0) {
    campos.valorAto = aDinheiro(atoSeries.reduce((soma, s) => soma + s.valorCentavos, 0));
    doCV.push("valorAto");
    if (exatas.length === 0) avisos.push(`Usei a série "${atoSeries.map((s) => s.nome).join(" + ")}" como valor do ato: confira.`);
    const parcelada = atoSeries.find((s) => s.parcelas > 1);
    if (parcelada) avisos.push(`A série "${parcelada.nome}" tem ${parcelada.parcelas} parcelas; usei o valor da série (${aDinheiro(parcelada.valorCentavos)}). Confira se é o total do ato.`);
  } else {
    faltando.push("valorAto");
    if (condicoes) avisos.push("Não achei a série “Ato” nas condições da reserva: informe o valor do ato.");
  }

  const descontoSeries = series.filter((s) => norm(s.nome).includes("desconto"));
  if (descontoSeries.length > 0) {
    campos.desconto = aDinheiro(descontoSeries.reduce((soma, s) => soma + s.valorCentavos, 0));
    doCV.push("desconto");
  } else if (tabela !== null && venda !== null && tabela > venda) {
    // Sem série de desconto no CV: o desconto é a diferença entre a tabela e o valor da venda.
    campos.desconto = aDinheiro(tabela - venda);
    calculados.push("desconto");
  }

  // Valor de venda = soma de todas as séries (parcelas mensais × quantidade, ato, financiamento, intermediárias, FGTS, subsídio...),
  // menos documentação, desconto e bônus.
  const vendaDasSeries = valorDeVendaDasSeries(series);
  if (vendaDasSeries > 0) {
    campos.valorVenda = aDinheiro(vendaDasSeries);
    campos.vendaPorSeries = true;
    if (!doCV.includes("valorVenda")) doCV.push("valorVenda");
    const i = faltando.indexOf("valorVenda");
    if (i >= 0) faltando.splice(i, 1);
  }

  const data = soData(reserva.data_venda) || soData(reserva.data_cad);
  if (data) {
    campos.dataVenda = data;
    doCV.push("dataVenda");
  }

  return { campos, doCV, calculados, idreserva: texto(reserva.idreserva), faltando, series, avisos };
}
