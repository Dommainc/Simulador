import type { DadosOS } from "@/lib/comissoes/os/tipos";
import { documentoDoTitulo, LIMITE_NUMERO_DOCUMENTO } from "./documento";
import type { CredorEnvio, EntradaEnvio, EnvioPlanejado, PendenciaEnvio } from "./tipos";

const soDigitos = (s: string) => (s ?? "").replace(/\D/g, "");
const reais = (centavos: number) => Number((centavos / 100).toFixed(2));
const DATA = /^\d{4}-\d{2}-\d{2}$/;
/**
 * Apropriação de obra: sem ela o título nasce "incompleto" no Sienge e não pode ser substituído. São os valores que o
 * financeiro usa enquanto as obras não têm orçamento lançado: unidade construtiva 1 e item "NÃO ORÇADO".
 */
const SEM_ORCAMENTO = { buildingUnitId: 1, costEstimationSheetId: "01.000.000.001", percentage: 100 };

/** Quem recebe e quanto: o destinatário principal e os beneficiários da OS, só os com valor. */
function credoresDaOS(dados: DadosOS, codigos: EntradaEnvio["codigos"]): CredorEnvio[] {
  type Pagamento = { valor: string } | undefined;
  const lista: { papel: string; rotulo: string; pessoa: { nome: { valor: string }; documento: { valor: string }; pix?: Pagamento; titular?: Pagamento; banco?: Pagamento; agencia?: Pagamento; conta?: Pagamento }; valorCentavos: number }[] = [];
  if (dados.principalPessoa && dados.principal) {
    lista.push({ papel: dados.principal.papel, rotulo: dados.principal.rotulo, pessoa: dados.principalPessoa, valorCentavos: dados.principal.valorCentavos });
  }
  for (const b of dados.beneficiarios ?? []) lista.push({ papel: b.papel, rotulo: b.rotulo, pessoa: b, valorCentavos: b.valorCentavos });

  return lista
    .filter((x) => x.valorCentavos > 0)
    .map((x) => {
      const documento = soDigitos(x.pessoa.documento.valor);
      return {
        papel: x.papel,
        rotulo: x.rotulo,
        nome: x.pessoa.nome.valor,
        documento,
        codigoSienge: documento ? (codigos.credores[documento] ?? null) : null,
        valorCentavos: x.valorCentavos,
        pix: x.pessoa.pix?.valor?.trim() || undefined,
        titular: x.pessoa.titular?.valor?.trim() || undefined,
        banco: x.pessoa.banco?.valor?.trim() || undefined,
        agencia: x.pessoa.agencia?.valor?.trim() || undefined,
        conta: x.pessoa.conta?.valor?.trim() || undefined,
      };
    });
}

function pendenciasDosCredores(credores: CredorEnvio[]): PendenciaEnvio[] {
  return credores
    .filter((c) => c.codigoSienge === null)
    .map((c) => ({
      codigo: "credor",
      mensagem: c.documento ? `${c.nome} (${c.rotulo}) não tem código de credor do Sienge cadastrado.` : `${c.nome} (${c.rotulo}) está sem CPF/CNPJ; não dá para achar o credor no Sienge.`,
    }));
}

function pendenciasDePrazo(e: EntradaEnvio): PendenciaEnvio[] {
  const p: PendenciaEnvio[] = [];
  if (!DATA.test(e.primeiroVencimento)) p.push({ codigo: "vencimento", mensagem: "Informe o primeiro vencimento." });
  if (!Number.isInteger(e.parcelas) || e.parcelas < 1 || e.parcelas > 200) p.push({ codigo: "parcelas", mensagem: "O número de parcelas deve ficar entre 1 e 200." });
  return p;
}

const semNulos = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
/** Canal house: um título avulso por beneficiário no Contas a Pagar, com a MAD como empresa (o módulo de comissões não permite outra empresa). */
/**
 * Títulos avulsos (Contas a Pagar), um por beneficiário. A empresa devedora segue o canal da regra:
 * House → MAD; IMOB → SPE do empreendimento. O centro de custo vem montado em codigos.empreendimento.centroCustoId.
 */
function titulosDoCanal(e: EntradaEnvio): EnvioPlanejado[] {
  const { dados, codigos } = e;
  const emp = codigos.empreendimento ?? {};
  const imob = dados.venda.canal === "imob";
  const devedor = imob ? { tipo: "SPE" as const, codigo: codigos.empresaSPE ?? null } : { tipo: "MAD" as const, codigo: codigos.empresaMAD ?? null };
  const v = dados.venda;
  const tipo = e.tipoTitulo ?? "nf";
  const usados = new Map<string, number>();

  return credoresDaOS(dados, codigos).map((c) => {
    // O Sienge aceita até 20 caracteres no número do documento: OS2026-00003-<código do credor> (PRC2026-… na PRC).
    const base = documentoDoTitulo(e.numeroOS, c.codigoSienge ?? "sem-codigo", tipo);
    const n = (usados.get(base) ?? 0) + 1;
    usados.set(base, n);
    const documentNumber = n === 1 ? base : `${base}-${n}`;

    const pendencias: PendenciaEnvio[] = [];
    if (devedor.codigo == null) pendencias.push(imob ? { codigo: "empresa-spe", mensagem: "Falta o código da SPE do empreendimento no Sienge (aba Centros de custo › Empreendimentos)." } : { codigo: "empresa-mad", mensagem: "Falta o código da empresa MAD no Sienge." });
    if (tipo === "nf" && !codigos.documentoNF) pendencias.push({ codigo: "documento-nf", mensagem: "Falta o código do documento NF." });
    if (tipo === "prc" && !codigos.documentoPRC) pendencias.push({ codigo: "documento-prc", mensagem: "Falta o código do documento PRC (aba Sienge, padrões)." });
    if (documentNumber.length > LIMITE_NUMERO_DOCUMENTO) pendencias.push({ codigo: "documento-numero", mensagem: `O número do documento (${documentNumber}) passa de ${LIMITE_NUMERO_DOCUMENTO} caracteres, o limite do Sienge.` });
    if (codigos.indexadorReal == null) pendencias.push({ codigo: "indexador-real", mensagem: "Falta o código do indexador Real." });
    if (!codigos.planoComissao) pendencias.push({ codigo: "plano-comissao", mensagem: "Falta o código do plano financeiro Comissão de venda." });
    if (emp.centroCustoId == null) pendencias.push({ codigo: "centro-custo", mensagem: imob ? 'Não achei o centro de custo "Receitas / Comissões" da SPE: sincronize os centros de custo.' : 'Não achei o centro de custo da MAD com o nome do empreendimento (ex.: "Mad Imobiliaria - NOME"): sincronize os centros de custo.' });
    pendencias.push(...pendenciasDePrazo(e), ...pendenciasDosCredores([c]));

    const conta = [c.banco ? `Banco ${c.banco}` : null, c.agencia ? `Ag ${c.agencia}` : null, c.conta ? `Conta ${c.conta}` : null].filter(Boolean).join(" ");
    const notes = [
      `${tipo === "prc" ? "PRC " : ""}${e.numeroOS} - reserva CV ${e.reservaCv}`,
      `Cliente: ${v.cliente?.valor || "-"}`,
      `Empreendimento: ${v.empreendimento.valor} - Bloco ${v.bloco.valor} - Unidade ${v.unidade.valor}`,
      `Corretor: ${c.nome} (${c.rotulo})`,
      c.pix ? `Pix: ${c.pix}` : null,
      c.titular ? `Titular: ${c.titular}` : null,
      conta || null,
    ]
      .filter(Boolean)
      .join(" | ")
      .replace(/\s+/g, " ")
      .slice(0, 500);

    return {
      rota: "titulo",
      metodo: "POST",
      caminho: "/bills",
      empresaPagadora: devedor,
      credores: [c],
      payload: semNulos({
        debtorId: devedor.codigo,
        creditorId: c.codigoSienge,
        documentIdentificationId: tipo === "prc" ? codigos.documentoPRC : codigos.documentoNF,
        documentNumber,
        issueDate: e.hoje,
        installmentsNumber: e.parcelas,
        indexId: codigos.indexadorReal,
        baseDate: v.dataVenda,
        dueDate: e.primeiroVencimento,
        billDate: v.dataVenda,
        totalInvoiceAmount: reais(c.valorCentavos),
        discount: 0,
        notes,
        budgetCategories: codigos.planoComissao && emp.centroCustoId != null ? [{ costCenterId: emp.centroCustoId, paymentCategoriesId: codigos.planoComissao, percentage: 100 }] : undefined,
        // No House, a obra tem o mesmo código do centro de custo.
        buildingsCost: !imob && emp.centroCustoId != null ? [{ buildingId: emp.centroCustoId, ...SEM_ORCAMENTO }] : undefined,
      }),
      pendencias: dedupe(pendencias),
    } satisfies EnvioPlanejado;
  });
}

function dedupe(p: PendenciaEnvio[]): PendenciaEnvio[] {
  const vistos = new Set<string>();
  return p.filter((x) => {
    const k = `${x.codigo}|${x.mensagem}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/**
 * Monta o que seria enviado ao Sienge para uma OS, sem enviar nada.
 * Imob: uma comissão no contrato da SPE. House: um título avulso por beneficiário, pago pela MAD.
 */
export function montarEnvio(e: EntradaEnvio): EnvioPlanejado[] {
  return titulosDoCanal(e);
}
