// Rotinas do servidor de comissões que valem no computador (dev/comissoesLocal.ts) e no Supabase
// (functions/comissoes): conferir os pagamentos no Sienge e montar o portal do corretor. Sem Deno nem Node.
import { atenderSienge, type AmbienteSienge } from "./siengeProxy.ts";

type Linha = Record<string, unknown>;

export type DadosComissoes = {
  /** Todas as configurações do módulo (chave → valor). */
  configuracoes: () => Promise<Map<string, string>>;
  gravarConfig: (chave: string, valor: string) => Promise<void>;
  linhas: (tabela: "ordens_servico" | "beneficiarios" | "regras") => Promise<Linha[]>;
};

/** As funções de tela que o portal usa (src/lib/comissoes/portal/portal.ts e sienge/agenda.ts). */
export type RegrasPortal = {
  // deno-lint-ignore no-explicit-any
  linhasDasOS: (ordens: any[], idCorretor: string, ctx: any) => any[];
  // deno-lint-ignore no-explicit-any
  ordenarLinhas: (linhas: any[]) => any[];
  // deno-lint-ignore no-explicit-any
  resumir: (linhas: any[]) => unknown;
  // deno-lint-ignore no-explicit-any
  diaDoPagamento: (daRegra: any, geral?: any) => number;
};

export type QuemNoPortal = { configurar: boolean; verProprias: boolean; idCorretorCv: string | null };

export class ErroDeAcesso extends Error {
  code = "42501";
  status = 403;
}

const PAGAMENTO_VALIDO_MS = 60 * 60 * 1000;

/** Consulta no Sienge a baixa dos títulos já enviados e guarda em comissoes_pagamento_<documento>. */
export async function atualizarPagamentos(dados: DadosComissoes, sienge: AmbienteSienge, documentos: string[] | null, forcar: boolean, limite = 30) {
  const config = await dados.configuracoes();
  // Só a NF recebe baixa: a PRC é previsão e nunca é consultada.
  const alvo = [...config.keys()]
    .filter((c) => c.startsWith("sienge_titulo_"))
    .map((c) => c.slice("sienge_titulo_".length))
    // O título em lote (LT…) é conferido pelas vendas dele, que apontam para ele.
    .filter((d) => !d.startsWith("PRC") && !d.startsWith("LT") && (!documentos || documentos.includes(d)));
  let consultados = 0;
  const erros: string[] = [];
  for (const doc of alvo) {
    if (consultados >= limite) break;
    const atual = config.get(`comissoes_pagamento_${doc}`);
    const salvo = atual ? (JSON.parse(atual) as { pago?: boolean; consultadoEm?: string }) : null;
    if (salvo?.pago) continue;
    if (!forcar && salvo?.consultadoEm && Date.now() - Date.parse(salvo.consultadoEm) < PAGAMENTO_VALIDO_MS) continue;
    const envio = JSON.parse(config.get(`sienge_titulo_${doc}`) ?? "{}") as { issueDate?: string; lote?: string };
    if (!envio.issueDate) {
      erros.push(`${doc}: a data de emissão não foi registrada no envio.`);
      continue;
    }
    consultados++;
    const r = await atenderSienge({ recurso: "situacaoTitulo", documentNumber: envio.lote ?? doc, issueDate: envio.issueDate }, sienge);
    const c = r.corpo as { situacao?: { pago: boolean; dataPagamento: string | null; parcelas: number; parcelasPagas: number }; mensagem?: string };
    if (r.status !== 200 || !c.situacao) {
      erros.push(`${doc}: ${c.mensagem ?? `erro ${r.status}`}`);
      if (r.status === 503) break; // Sienge não configurado: não adianta seguir
      continue;
    }
    await dados.gravarConfig(`comissoes_pagamento_${doc}`, JSON.stringify({ ...c.situacao, consultadoEm: new Date().toISOString() }));
  }
  return { consultados, erros };
}

/**
 * Comissões do corretor logado: liberadas/pagas pelas OS. `comoCorretor` ("ver como corretor") mostra o portal de outro
 * corretor, só para quem configura as comissões (administrador); os dados são os mesmos que o corretor vê (sem CPF,
 * banco nem regras internas) e nada é gravado além da situação de pagamento.
 */
export async function portalDoCorretor(
  quem: QuemNoPortal,
  comoCorretor: string | null,
  deps: { dados: DadosComissoes; sienge: AmbienteSienge; regras: RegrasPortal },
) {
  const vazio = { vinculado: false, linhas: [] as unknown[], resumo: null as unknown, avisos: [] as string[] };
  let id: string;
  if (comoCorretor !== null) {
    if (!quem.configurar) throw new ErroDeAcesso("Só administradores veem o portal de outro corretor.");
    id = comoCorretor.replace(/\D/g, "");
    if (!id) return vazio;
  } else {
    if (!quem.verProprias) throw new ErroDeAcesso("O portal do corretor não está liberado para o seu perfil.");
    if (!quem.idCorretorCv) return vazio;
    id = quem.idCorretorCv;
  }
  const { dados, sienge, regras: mod } = deps;
  const avisos: string[] = [];

  const [ordens, beneficiarios, regras] = await Promise.all([dados.linhas("ordens_servico"), dados.linhas("beneficiarios"), dados.linhas("regras")]);
  let config = await dados.configuracoes();
  const porDoc = new Map<string, number>();
  for (const b of beneficiarios) {
    const d = String(b.documento ?? "").replace(/\D/g, "");
    if (d && b.codigo_sienge != null && b.ativo !== false) porDoc.set(d, Number(b.codigo_sienge));
  }
  const ctx = {
    codigoSiengePorDocumento: (doc: string) => porDoc.get(doc) ?? null,
    tituloEnviado: (doc: string) => config.has(`sienge_titulo_${doc}`),
    pagamento: (doc: string) => {
      const v = config.get(`comissoes_pagamento_${doc}`);
      return v ? (JSON.parse(v) as { pago: boolean; dataPagamento: string | null }) : null;
    },
    diaPagamento: (regraId: string | null) => mod.diaDoPagamento(regras.find((r) => r.id === regraId)?.dia_pagamento ?? null, config.get("sienge_dia_pagamento")),
  };

  // Atualiza a situação de pagamento dos títulos deste corretor (no máximo uma vez por hora cada).
  const minhas = mod.linhasDasOS(ordens, id, ctx) as { numeroOS: string | null }[];
  if (minhas.length) {
    const docs = [...config.keys()]
      .filter((k) => k.startsWith("sienge_titulo_"))
      .map((k) => k.slice("sienge_titulo_".length))
      .filter((d) => minhas.some((m) => m.numeroOS && d.startsWith(m.numeroOS.replace(/^OS-/, "OS"))));
    if (docs.length) {
      const r = await atualizarPagamentos(dados, sienge, docs, false, 15);
      if (r.erros.length) avisos.push("Não foi possível conferir o pagamento de alguns títulos no Sienge agora.");
      config = await dados.configuracoes();
    }
  }

  // Só o que foi calculado e gerado aqui (OS). Nada vem do CV: a previsão é a própria OS até o Sienge dar a baixa.
  const linhas = mod.ordenarLinhas(mod.linhasDasOS(ordens, id, ctx));
  return { vinculado: true, linhas, resumo: mod.resumir(linhas), avisos };
}
