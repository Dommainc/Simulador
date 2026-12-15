// ARQUIVO GERADO por scripts/comissoes/gerar-funcao.mjs. Não edite.

// src/lib/comissoes/cienge/documento.ts
function documentoDoTitulo(numeroOS, codigoSienge, tipo = "nf") {
  return `${numeroOS.replace(/^OS-/, tipo === "prc" ? "PRC" : "OS")}-${codigoSienge}`;
}
var documentoPRCdaNF = (documentoNF) => documentoNF.replace(/^OS/, "PRC");

// src/lib/comissoes/sienge/prc.ts
var PRC_LIGADA = false;

// src/lib/comissoes/sienge/titulos.ts
function etapaDaLinha(e) {
  if (e.nf && e.paga) return { etapa: "paga", andamento: "Pago" };
  if (e.nf) return { etapa: "pendente", andamento: "NF criada, aguardando baixa" };
  return { etapa: "prevista", andamento: e.prc ? "PRC no Sienge, aguardando NF" : PRC_LIGADA ? "OS gerada, aguardando envio da PRC" : "OS gerada, aguardando a NF" };
}

// src/lib/comissoes/sienge/agenda.ts
var DIA_PAGAMENTO_PADRAO = 10;
function vencimentoDoPagamento(dataVenda, dia) {
  const [ano, mes] = dataVenda.split("-").map(Number);
  const d = Math.min(Math.max(Math.floor(dia), 1), 28);
  const proximoAno = mes === 12 ? ano + 1 : ano;
  const proximoMes = mes === 12 ? 1 : mes + 1;
  return `${proximoAno}-${String(proximoMes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function diaDoPagamento(diaDaRegra, diaGeral) {
  if (diaDaRegra != null) return diaDaRegra;
  const n = Number((diaGeral ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 28 ? n : DIA_PAGAMENTO_PADRAO;
}

// src/lib/comissoes/portal/portal.ts
var soDigitos = (s) => String(s ?? "").replace(/\D/g, "");
var ehCorretorCV = (para) => ["CR", "CC"].includes(String(para ?? "").toUpperCase());
function abreviarNome(nome) {
  const partes = String(nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "";
  const ultimo = partes.length > 1 ? partes[partes.length - 1] : "";
  return ultimo ? `${partes[0]} ${ultimo[0].toUpperCase()}.` : partes[0];
}
var daPessoa = (p, idCorretor) => !!p?.cv && ehCorretorCV(p.cv.para) && String(p.cv.quem) === idCorretor;
function linhasDasOS(ordens, idCorretor, ctx) {
  const saida = [];
  for (const os of ordens) {
    if (os.status !== "gerada" || !os.snapshot || typeof os.snapshot !== "object") continue;
    const d = os.snapshot;
    const parcelas = [];
    if (d.principalPessoa && daPessoa(d.principalPessoa, idCorretor)) parcelas.push({ pessoa: d.principalPessoa, papel: d.principal.rotulo, valor: d.principal.valorCentavos });
    for (const b of d.beneficiarios ?? []) if (daPessoa(b, idCorretor)) parcelas.push({ pessoa: b, papel: b.rotulo, valor: b.valorCentavos });
    const usados = /* @__PURE__ */ new Map();
    parcelas.forEach((p, i) => {
      if (!(p.valor > 0)) return;
      const codigo = ctx.codigoSiengePorDocumento(soDigitos(p.pessoa.documento?.valor));
      let documento = null;
      if (codigo != null) {
        const base = documentoDoTitulo(os.numero, codigo);
        const n = (usados.get(base) ?? 0) + 1;
        usados.set(base, n);
        documento = n === 1 ? base : `${base}-${n}`;
      }
      const nfCriada = documento ? ctx.tituloEnviado(documento) : false;
      const prcCriada = documento ? ctx.tituloEnviado(documentoPRCdaNF(documento)) : false;
      const pag = documento && nfCriada ? ctx.pagamento(documento) : null;
      const { etapa, andamento } = etapaDaLinha({ prc: prcCriada, nf: nfCriada, paga: !!pag?.pago });
      const dataVenda = d.venda?.dataVenda || null;
      const vencimento = dataVenda && /^\d{4}-\d{2}-\d{2}$/.test(dataVenda) ? vencimentoDoPagamento(dataVenda, ctx.diaPagamento(d.regra?.id ?? null)) : null;
      saida.push({
        chave: `${os.numero}#${i}`,
        situacao: etapa,
        numeroOS: os.numero,
        reserva: os.venda_cv_id,
        empreendimento: d.venda?.empreendimento?.valor ?? "",
        unidade: [d.venda?.bloco?.valor, d.venda?.unidade?.valor].filter(Boolean).join(" · "),
        cliente: abreviarNome(d.venda?.cliente?.valor),
        dataVenda,
        papel: p.papel,
        valorCentavos: p.valor,
        vencimento,
        dataPagamento: etapa === "paga" ? pag?.dataPagamento ?? null : null,
        andamento
      });
    });
  }
  return saida;
}
function resumir(linhas) {
  const r = { previstas: 0, pendentes: 0, pagas: 0, quantidade: { prevista: 0, pendente: 0, paga: 0 } };
  for (const l of linhas) {
    r.quantidade[l.situacao]++;
    if (l.situacao === "prevista") r.previstas += l.valorCentavos;
    else if (l.situacao === "pendente") r.pendentes += l.valorCentavos;
    else r.pagas += l.valorCentavos;
  }
  return r;
}
var ordenarLinhas = (linhas) => [...linhas].sort((a, b) => (b.dataVenda ?? "").localeCompare(a.dataVenda ?? "") || a.chave.localeCompare(b.chave));

// src/lib/comissoes/permissoes.ts
function acessoComissoes(pode, opcoes) {
  const piso = opcoes.pisoLocal;
  const backoffice = piso && (pode("conferencia_cv.ver") || pode("empreendimentos.gerenciar"));
  const admin = piso && pode("empreendimentos.gerenciar");
  return {
    lancar: pode("comissoes.lancar") || backoffice,
    enviar: pode("comissoes.enviar") || backoffice,
    configurar: pode("comissoes.configurar") || admin,
    // Com a permissão, a página abre mesmo sem vínculo (e explica o que falta). No piso local, abre para quem vende
    // (corretor: cria simulações) ou acompanha um time (gerente: times.ver), vinculado ou não — sem vínculo, a página
    // mostra o aviso em vez de sumir do menu.
    verProprias: pode("comissoes.ver_proprias") || piso && (opcoes.temCorretorCv || pode("simulacoes.criar_livre") || pode("times.ver"))
  };
}
export {
  acessoComissoes,
  diaDoPagamento,
  linhasDasOS,
  ordenarLinhas,
  resumir
};
