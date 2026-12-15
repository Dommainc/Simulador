// Núcleo do proxy do Sienge para o módulo de comissões (porte do sienge-proxy do Domma Pay), sem Deno nem Node.
// Leituras: listagens de cadastro (empresas, centros de custo, documentos, indexadores, planos) e a situação de
// pagamento de um título. Escrita: só `criarTitulo` (POST /bills), com permissão `comissoes.enviar`, interruptor do
// ambiente ligado e trava de duplicidade pelo número do documento (nunca reenvia).
import { baseDoSienge, cabecalhoBasic, normalizarPagina, recursoValido, temMaisPaginas, urlDaPagina, validarTitulo } from "./siengeRecursos.ts";

export type AcaoSienge = "ler" | "enviar" | "configurar";

export type AmbienteSienge = {
  subdominio: string;
  usuario: string;
  senha: string;
  escritaLigada: boolean;
  pode: (acao: AcaoSienge) => boolean;
  fetch: typeof fetch;
  /** Documento já enviado? (idempotência do lado do servidor) */
  jaEnviado: (documento: string) => Promise<boolean>;
  /** Registra o envio bem-sucedido do documento. */
  registrarEnvio: (documento: string, registro: { enviadoEm: string; id: unknown; issueDate: string; resposta: unknown }) => Promise<void>;
  log?: (mensagem: string) => void;
};

export type PedidoSienge = {
  recurso?: unknown;
  pagina?: unknown;
  titulo?: unknown;
  documentNumber?: unknown;
  issueDate?: unknown;
  /** anexarTitulo: id do título no Sienge, descrição (até 500), nome e conteúdo em base64 do arquivo. */
  billId?: unknown;
  descricao?: unknown;
  nomeArquivo?: unknown;
  base64?: unknown;
  tipo?: unknown;
};

/** Limite do Sienge para anexo de título (POST /bills/{billId}/attachments): 70 MB. */
export const LIMITE_ANEXO_BYTES = 70 * 1024 * 1024;
export type RespostaProxy = { status: number; corpo: unknown };

const ok = (corpo: unknown, status = 200): RespostaProxy => ({ status, corpo });
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TEMPO = 25000;

export type SituacaoPagamento = {
  /** Todas as parcelas do título com situação "Totalmente paga". */
  pago: boolean;
  parcelas: number;
  parcelasPagas: number;
  /**
   * A API de parcelas não traz data de quitação nem valor pago (só a situação), então fica null. Se precisar dela,
   * é outro recurso do Sienge, ainda não consultado.
   */
  dataPagamento: null;
};

const numeroDe = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Interpreta as parcelas de GET /bills/{billId}/installments (documentação oficial do Sienge). Cada parcela traz
 * `situation`: "Não paga", "Parcialmente paga" ou "Totalmente paga". O título está pago só quando TODAS as parcelas
 * estão "Totalmente paga" e há ao menos uma. Não usar o `status` de /bills: ele é de consistência do cadastro (S/N/I).
 */
export function situacaoDoPagamento(parcelas: unknown): SituacaoPagamento {
  const lista = (Array.isArray(parcelas) ? parcelas : []) as Record<string, unknown>[];
  const pagas = lista.filter((p) => String(p.situation ?? "").trim().toLowerCase() === "totalmente paga").length;
  return { pago: lista.length > 0 && pagas === lista.length, parcelas: lista.length, parcelasPagas: pagas, dataPagamento: null };
}

/** Número do título em /bills (documentNumber é texto; o filtro pode não ser exato, então confere-se aqui). */
export function billIdDoTitulo(resultados: unknown, documentNumber: string): { id: number | null; motivo?: string } {
  const lista = (Array.isArray(resultados) ? resultados : []) as Record<string, unknown>[];
  const iguais = lista.filter((b) => String(b.documentNumber ?? "").trim() === documentNumber);
  if (iguais.length === 0) return { id: null, motivo: `O título ${documentNumber} não foi encontrado no Sienge nessa data de emissão.` };
  if (iguais.length > 1) return { id: null, motivo: `Há ${iguais.length} títulos com o número ${documentNumber}: confira no Sienge antes de seguir.` };
  const id = Number(iguais[0].id);
  return Number.isInteger(id) && id > 0 ? { id } : { id: null, motivo: "O Sienge não devolveu o id do título." };
}

export async function atenderSienge(pedido: PedidoSienge, amb: AmbienteSienge): Promise<RespostaProxy> {
  if (!amb.pode("ler")) return ok({ erro: "nao_autorizado", mensagem: "Acesso ao módulo de comissões não liberado." }, 403);
  if (!amb.usuario || !amb.senha || !amb.subdominio) {
    const faltam = [!amb.subdominio && "SIENGE_SUBDOMINIO", !amb.usuario && "SIENGE_USUARIO", !amb.senha && "SIENGE_SENHA"].filter(Boolean).join(", ");
    return ok({ erro: "sienge_nao_configurado", mensagem: `O acesso ao Sienge ainda não foi configurado: falta ${faltam} em supabase/functions/.env.` }, 503);
  }
  if (!/^[a-z0-9-]+$/i.test(amb.subdominio)) return ok({ erro: "sienge_nao_configurado", mensagem: "SIENGE_SUBDOMINIO deve ter só o subdomínio (sem https nem barras)." }, 503);
  const base = baseDoSienge(amb.subdominio);
  const auth = cabecalhoBasic(amb.usuario, amb.senha);

  if (pedido.recurso === "criarTitulo") {
    if (!amb.pode("enviar")) return ok({ erro: "nao_autorizado", mensagem: "Você não tem a permissão de enviar títulos ao Sienge." }, 403);
    if (!amb.escritaLigada) return ok({ erro: "escrita_desligada", mensagem: "O envio de títulos ao Sienge está desligado neste ambiente (SIENGE_PERMITIR_ENVIO)." }, 403);
    const erroTitulo = validarTitulo(pedido.titulo);
    if (erroTitulo) return ok({ erro: "pedido", mensagem: erroTitulo }, 400);
    const documento = String((pedido.titulo as { documentNumber: string }).documentNumber);
    if (await amb.jaEnviado(documento)) return ok({ erro: "ja_enviado", mensagem: `O título ${documento} já foi enviado ao Sienge; não reenviei.` }, 409);
    try {
      amb.log?.(`criarTitulo documento=${documento}`);
      const r = await amb.fetch(`${base}/bills`, {
        method: "POST",
        headers: { Authorization: auth, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(pedido.titulo),
        signal: AbortSignal.timeout(TEMPO),
      });
      const corpo = await r.text();
      let dados: unknown;
      try {
        dados = corpo ? JSON.parse(corpo) : null;
      } catch {
        dados = corpo.slice(0, 3000);
      }
      // O Sienge costuma devolver o id no cabeçalho Location (…/bills/123) e corpo vazio.
      const local = r.headers.get("location") ?? "";
      const idLocal = /\/bills\/(\d+)/.exec(local)?.[1];
      if (idLocal && (dados === null || typeof dados !== "object")) dados = { id: Number(idLocal) };
      if (r.status >= 200 && r.status < 300) {
        try {
          await amb.registrarEnvio(documento, { enviadoEm: new Date().toISOString(), id: (dados as { id?: unknown } | null)?.id ?? null, issueDate: String((pedido.titulo as { issueDate: string }).issueDate), resposta: dados });
        } catch (e) {
          // O título existe no Sienge: dizer "erro de rede" aqui levaria alguém a reenviar e duplicar.
          amb.log?.(`criarTitulo documento=${documento} criado SEM registro: ${e instanceof Error ? e.message : String(e)}`);
          return ok({ erro: "envio_nao_registrado", mensagem: `O Sienge CRIOU o título ${documento}, mas não consegui registrar o envio aqui. Não envie de novo: confira no Sienge e avise o suporte.` }, 500);
        }
      }
      return ok({ status: r.status, resposta: dados });
    } catch (e) {
      return ok({ erro: "sienge_rede", mensagem: `Não foi possível falar com o Sienge: ${e instanceof Error ? e.message : String(e)}` }, 502);
    }
  }

  // Anexo do título (POST /bills/{billId}/attachments, multipart/form-data, campo "file"; descrição na query).
  if (pedido.recurso === "anexarTitulo") {
    if (!amb.pode("enviar")) return ok({ erro: "nao_autorizado", mensagem: "Você não tem a permissão de enviar títulos ao Sienge." }, 403);
    if (!amb.escritaLigada) return ok({ erro: "escrita_desligada", mensagem: "O envio de títulos ao Sienge está desligado neste ambiente (SIENGE_PERMITIR_ENVIO)." }, 403);
    const billId = numeroDe(pedido.billId);
    if (billId === null || !Number.isInteger(billId) || billId <= 0) return ok({ erro: "pedido", mensagem: "Informe o id do título no Sienge." }, 400);
    const descricao = String(pedido.descricao ?? "").trim().slice(0, 500);
    const nome = String(pedido.nomeArquivo ?? "anexo.pdf").trim().slice(0, 100) || "anexo.pdf";
    const tipo = String(pedido.tipo ?? "application/pdf");
    const base64 = String(pedido.base64 ?? "");
    if (!base64) return ok({ erro: "pedido", mensagem: "Falta o conteúdo do arquivo." }, 400);
    const binario = atob(base64);
    if (binario.length > LIMITE_ANEXO_BYTES) return ok({ erro: "pedido", mensagem: "O arquivo passa de 70 MB, o limite do Sienge." }, 400);
    const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
    const formulario = new FormData();
    formulario.append("file", new Blob([bytes], { type: tipo }), nome);
    try {
      amb.log?.(`anexarTitulo billId=${billId} arquivo=${nome}`);
      const r = await amb.fetch(`${base}/bills/${billId}/attachments?description=${encodeURIComponent(descricao)}`, {
        method: "POST",
        headers: { Authorization: auth, Accept: "application/json" },
        body: formulario,
        signal: AbortSignal.timeout(TEMPO),
      });
      const corpo = await r.text();
      let dados: unknown;
      try {
        dados = corpo ? JSON.parse(corpo) : null;
      } catch {
        dados = corpo.slice(0, 3000);
      }
      return ok({ status: r.status, resposta: dados });
    } catch (e) {
      return ok({ erro: "sienge_rede", mensagem: `Não foi possível anexar o arquivo no Sienge: ${e instanceof Error ? e.message : String(e)}` }, 502);
    }
  }

  // Pagamento (só leituras, duas chamadas): 1) /bills?startDate&endDate&documentNumber acha o título pelo número e
  // pela data de emissão (ambas obrigatórias); 2) /bills/{billId}/installments traz as parcelas e a situação.
  if (pedido.recurso === "situacaoTitulo") {
    const documento = String(pedido.documentNumber ?? "").trim();
    const emissao = String(pedido.issueDate ?? "").trim();
    if (!documento || documento.length > 20) return ok({ erro: "pedido", mensagem: "Informe o número do documento do título (até 20 caracteres)." }, 400);
    if (!DATA_ISO.test(emissao)) return ok({ erro: "pedido", mensagem: "Informe a data de emissão do título (AAAA-MM-DD)." }, 400);
    const get = (caminho: string) => amb.fetch(`${base}${caminho}`, { method: "GET", headers: { Authorization: auth, Accept: "application/json" }, signal: AbortSignal.timeout(TEMPO) });
    try {
      const q = new URLSearchParams({ startDate: emissao, endDate: emissao, documentNumber: documento });
      const r1 = await get(`/bills?${q.toString()}`);
      if (r1.status === 401 || r1.status === 403) return ok({ erro: "sienge_credenciais", mensagem: `O Sienge recusou a consulta do título (HTTP ${r1.status}).` }, 502);
      if (!r1.ok) return ok({ erro: "sienge_resposta", mensagem: `O Sienge respondeu HTTP ${r1.status} ao buscar o título.` }, 502);
      const busca = (await r1.json()) as { results?: unknown };
      const { id, motivo } = billIdDoTitulo(busca.results, documento);
      if (id === null) return ok({ erro: "sienge_nao_encontrado", mensagem: motivo }, 404);

      const r2 = await get(`/bills/${id}/installments`);
      if (r2.status === 404) return ok({ situacao: situacaoDoPagamento([]), billId: id, mensagem: "Sem parcelas no Sienge." });
      if (!r2.ok) return ok({ erro: "sienge_resposta", mensagem: `O Sienge respondeu HTTP ${r2.status} às parcelas.` }, 502);
      const parcelas = (await r2.json()) as unknown;
      const lista = Array.isArray(parcelas) ? parcelas : ((parcelas as { results?: unknown })?.results ?? []);
      return ok({ situacao: situacaoDoPagamento(lista), billId: id });
    } catch (e) {
      return ok({ erro: "sienge_rede", mensagem: `Não foi possível falar com o Sienge: ${e instanceof Error ? e.message : String(e)}` }, 502);
    }
  }

  if (!amb.pode("configurar")) return ok({ erro: "nao_autorizado", mensagem: "Só quem configura o módulo pode sincronizar com o Sienge." }, 403);
  if (!recursoValido(pedido.recurso)) return ok({ erro: "recurso", mensagem: "Recurso não permitido." }, 400);
  const pagina = Math.max(1, Math.min(500, Math.floor(Number(pedido.pagina)) || 1));
  const url = urlDaPagina(base, pedido.recurso, pagina);
  try {
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const r = await amb.fetch(url, { method: "GET", headers: { Authorization: auth, Accept: "application/json" }, signal: AbortSignal.timeout(TEMPO) });
      if (r.status === 429) {
        await dormir(3500);
        continue;
      }
      if (r.status === 401 || r.status === 403) return ok({ erro: "sienge_credenciais", mensagem: `O Sienge recusou o usuário de API (HTTP ${r.status}).` }, 502);
      const corpo = await r.text();
      let dados: unknown;
      try {
        dados = JSON.parse(corpo);
      } catch {
        return ok({ erro: "sienge_resposta", mensagem: `Resposta inesperada do Sienge (HTTP ${r.status}): ${corpo.slice(0, 160)}` }, 502);
      }
      if (!r.ok) return ok({ erro: "sienge_resposta", mensagem: `O Sienge respondeu HTTP ${r.status}.` }, 502);
      const { linhas, total } = normalizarPagina(dados);
      return ok({ linhas, total, pagina, temMais: temMaisPaginas(pagina, linhas.length, total) });
    }
    return ok({ erro: "sienge_limite", mensagem: "O Sienge limitou as consultas (200 por minuto). Aguarde um minuto e tente de novo." }, 504);
  } catch (e) {
    return ok({ erro: "sienge_rede", mensagem: `Não foi possível falar com o Sienge: ${e instanceof Error ? e.message : String(e)}` }, 502);
  }
}
