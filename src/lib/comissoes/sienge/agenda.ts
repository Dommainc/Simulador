/**
 * Regras de data e de liberação do envio ao Sienge. Funções puras, sem acesso ao banco.
 */

/** Dia do pagamento geral quando nada foi configurado. */
export const DIA_PAGAMENTO_PADRAO = 10;

/**
 * Vencimento do título: o dia escolhido do mês seguinte ao da venda (AAAA-MM-DD).
 * Venda em novembro com dia 10 → 10/12. O dia é limitado a 28, para existir em todo mês.
 */
export function vencimentoDoPagamento(dataVenda: string, dia: number): string {
  const [ano, mes] = dataVenda.split("-").map(Number);
  const d = Math.min(Math.max(Math.floor(dia), 1), 28);
  const proximoAno = mes === 12 ? ano + 1 : ano;
  const proximoMes = mes === 12 ? 1 : mes + 1;
  return `${proximoAno}-${String(proximoMes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Dia do pagamento de uma regra: o dela, se tiver; senão o geral de Configurações; senão o padrão. */
export function diaDoPagamento(diaDaRegra: number | null | undefined, diaGeral: string | undefined): number {
  if (diaDaRegra != null) return diaDaRegra;
  const n = Number((diaGeral ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 28 ? n : DIA_PAGAMENTO_PADRAO;
}

/**
 * Pode enviar sozinho ao gerar a OS? Só se a chave geral estiver ligada, a regra estiver liberada e não houver nenhum bloqueio.
 * Qualquer outra situação deixa a OS como "pendente", e o envio só acontece por clique.
 */
export function podeEnviarAutomatico(chaveGeral: string | undefined, regraLiberada: boolean, bloqueios: number): boolean {
  return chaveGeral === "sim" && regraLiberada && bloqueios === 0;
}

/** Texto para comparar nomes: sem acento, minúsculo, só letras e números separados por espaço. */
const soTexto = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Centro de custo do título: o da empresa DEVEDORA do título (o Sienge exige isso) cujo nome contém o do empreendimento.
 * Ex.: título House (pagador MAD) do Seleto Inhaúma → "Mad Imobiliaria - SELETO INHAUMA". Null se não achar.
 */
export function acharCentroDoEmpreendimento(centros: { codigo: number; nome: string; empresa_codigo: number | null }[], empresaPagadora: number | null, nomeEmpreendimento: string): number | null {
  if (empresaPagadora == null) return null;
  const alvo = soTexto(nomeEmpreendimento);
  if (!alvo) return null;
  const c = centros.find((x) => x.empresa_codigo === empresaPagadora && soTexto(x.nome).includes(alvo));
  return c ? c.codigo : null;
}

/** Centro de custo do título IMOB: o "Receitas / Comissões" da própria SPE (a empresa devedora). Null se não achar. */
export function acharCentroReceitasComissoes(centros: { codigo: number; nome: string; empresa_codigo: number | null }[], empresaSpe: number | null): number | null {
  if (empresaSpe == null) return null;
  const c = centros.find((x) => x.empresa_codigo === empresaSpe && /receitas.*comiss/i.test(x.nome));
  return c ? c.codigo : null;
}
