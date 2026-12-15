import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, CheckCircle2, Clock3, Download, Eye, Loader2, RefreshCw, Search, TrendingUp, Wallet, X } from "lucide-react";
import { CabecalhoPagina } from "@/components/layout/shell/CabecalhoPagina";
import { PageLoader } from "@/components/layout/PageLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { chamarComissoes, comissoesDisponivel } from "@/lib/comissoes/banco";
import { listarBeneficiarios } from "@/lib/comissoes/beneficiarios/repositorio";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import type { LinhaPortal, ResumoPortal, SituacaoComissao } from "@/lib/comissoes/portal/portal";
import AcessoNegado from "@/pages/comissoes/AcessoNegado";

type RespostaPortal = { vinculado: boolean; linhas: LinhaPortal[]; resumo: ResumoPortal | null; avisos: string[] };
type Filtro = SituacaoComissao | "todas";

const SITUACOES: { id: SituacaoComissao; rotulo: string; descricao: string; Icone: typeof Clock3; cor: string; fundo: string }[] = [
  { id: "prevista", rotulo: "Previstas", descricao: "OS gerada, ainda sem NF no Sienge", Icone: Clock3, cor: "text-[#b45309]", fundo: "bg-[#fef3c7]" },
  { id: "pendente", rotulo: "Pendentes", descricao: "NF criada, aguardando baixa", Icone: CalendarClock, cor: "text-[#2c5fb3]", fundo: "bg-[#dbe9fc]" },
  { id: "paga", rotulo: "Pagas", descricao: "Baixa da NF no Sienge", Icone: CheckCircle2, cor: "text-[#0f6b43]", fundo: "bg-[#d1fae5]" },
];

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

/** Últimos 12 meses pela data da venda: total da comissão e quanto já foi pago. */
function serieDoAno(linhas: LinhaPortal[], agora = new Date()) {
  const meses = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(agora.getFullYear(), agora.getMonth() - (11 - i), 1);
    return { chave: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, rotulo: MESES[d.getMonth()], total: 0, paga: 0, atual: i === 11 };
  });
  const posicao = new Map(meses.map((m, i) => [m.chave, i]));
  for (const l of linhas) {
    const i = l.dataVenda ? posicao.get(l.dataVenda.slice(0, 7)) : undefined;
    if (i === undefined) continue;
    meses[i].total += l.valorCentavos;
    if (l.situacao === "paga") meses[i].paga += l.valorCentavos;
  }
  return meses;
}

function exportarCSV(linhas: LinhaPortal[]) {
  const cabecalho = ["Situação", "OS", "Reserva", "Empreendimento", "Unidade", "Cliente", "Venda", "Papel", "Valor", "Vencimento", "Pagamento"];
  const celula = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const corpo = linhas.map((l) =>
    [
      SITUACOES.find((s) => s.id === l.situacao)?.rotulo ?? l.situacao,
      l.numeroOS,
      l.reserva,
      l.empreendimento,
      l.unidade,
      l.cliente,
      dataBR(l.dataVenda),
      l.papel,
      (l.valorCentavos / 100).toFixed(2).replace(".", ","),
      dataBR(l.vencimento),
      dataBR(l.dataPagamento),
    ]
      .map(celula)
      .join(";"),
  );
  // BOM UTF-8 no início: sem ele o Excel mostra acentos errados.
  const blob = new Blob(["﻿" + [cabecalho.join(";"), ...corpo].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `minhas-comissoes-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function Cartao({ titulo, eyebrow, ferramentas, children, semPreenchimento }: { titulo: string; eyebrow?: string; ferramentas?: React.ReactNode; children: React.ReactNode; semPreenchimento?: boolean }) {
  return (
    <section className="rounded-2xl border border-[#c9d9f0] bg-white shadow-sm">
      <header className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5">
        <div>
          {eyebrow && <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#5a6f92]">{eyebrow}</div>}
          <h2 className="text-[16px] font-bold text-[#14223d]">{titulo}</h2>
        </div>
        {ferramentas && <div className="flex flex-wrap items-center gap-2">{ferramentas}</div>}
      </header>
      <div className={semPreenchimento ? "" : "p-5"}>{children}</div>
    </section>
  );
}

/** Barras dos últimos 12 meses: total (claro) e pago (escuro) por mês da venda. */
function GraficoMensal({ meses }: { meses: ReturnType<typeof serieDoAno> }) {
  const max = Math.max(1, ...meses.map((m) => m.total));
  return (
    <div className="flex h-56 items-end gap-2" role="img" aria-label="Comissões dos últimos 12 meses por mês da venda">
      {meses.map((m) => (
        <div key={m.chave} className="flex min-w-0 flex-1 flex-col items-center" title={`${m.rotulo}: ${formatarBRL(m.total)} · pago ${formatarBRL(m.paga)}`}>
          <div className="relative flex h-44 w-full items-end justify-center border-b border-[#e3ecf8]">
            <div className="absolute bottom-0 w-full max-w-[28px] rounded-t-md bg-[#c9d9f0]" style={{ height: `${(m.total / max) * 100}%` }} />
            <div className="absolute bottom-0 w-full max-w-[28px] rounded-t-md bg-[#2c5fb3]" style={{ height: `${(m.paga / max) * 100}%` }} />
          </div>
          <div className={`pt-2 text-[11px] font-bold uppercase ${m.atual ? "text-[#14223d]" : "text-[#5a6f92]"}`}>{m.rotulo}</div>
        </div>
      ))}
    </div>
  );
}

/** Anel com o quanto do total já foi pago. */
function Anel({ pct }: { pct: number }) {
  const p = Math.min(100, Math.max(0, pct));
  return (
    <div className="relative mx-auto h-36 w-36">
      <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90">
        <circle cx="21" cy="21" r="15.915" fill="none" stroke="#e3ecf8" strokeWidth="3.5" />
        <circle cx="21" cy="21" r="15.915" fill="none" stroke="#0f6b43" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${p} ${100 - p}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[24px] font-bold text-[#14223d]">{Math.round(p)}%</span>
        <span className="text-[11px] font-semibold text-[#5a6f92]">já pago</span>
      </div>
    </div>
  );
}

/** Portal do corretor (só leitura): as comissões do corretor logado, e só dele. */
export default function MinhasComissoes() {
  const acesso = useAcessoComissoes();
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [busca, setBusca] = useState("");
  const [recarregando, setRecarregando] = useState(false);
  // "Ver como corretor" (só administrador): mostra o portal de outro corretor, somente leitura.
  const [vendo, setVendo] = useState<{ id: string; nome: string } | null>(null);
  const [procura, setProcura] = useState("");
  const idEfetivo = vendo?.id ?? acesso.idCorretorCv;

  const corretoresQ = useQuery({ queryKey: ["beneficiarios"], queryFn: listarBeneficiarios, enabled: comissoesDisponivel && acesso.configurar });
  const corretores = useMemo(
    () => (corretoresQ.data ?? []).filter((b) => b.tipo === "corretor" && b.id_cv && b.ativo !== false),
    [corretoresQ.data],
  );
  const rotuloCorretor = (c: { nome: string; id_cv: string | null }) => `${c.nome} (${c.id_cv})`;

  const q = useQuery({
    queryKey: ["portal-comissoes", idEfetivo],
    queryFn: () => chamarComissoes<RespostaPortal>("/portal", vendo ? { comoCorretor: vendo.id } : undefined),
    // Sem corretor (próprio vínculo ou o escolhido por um administrador) não há o que consultar.
    enabled: comissoesDisponivel && !!idEfetivo && (acesso.verProprias || !!vendo),
    staleTime: 5 * 60_000,
  });

  const todas = useMemo(() => q.data?.linhas ?? [], [q.data]);
  const contagem = (s: SituacaoComissao) => q.data?.resumo?.quantidade[s] ?? 0;
  const valorDe = (s: SituacaoComissao) => (s === "prevista" ? q.data?.resumo?.previstas : s === "pendente" ? q.data?.resumo?.pendentes : q.data?.resumo?.pagas) ?? 0;
  const total = valorDe("prevista") + valorDe("pendente") + valorDe("paga");
  const pctPago = total ? (valorDe("paga") / total) * 100 : 0;
  const serie = useMemo(() => serieDoAno(todas), [todas]);

  const linhas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return todas.filter(
      (l) => (filtro === "todas" || l.situacao === filtro) && (!termo || `${l.empreendimento} ${l.unidade} ${l.cliente} ${l.numeroOS ?? ""} ${l.reserva ?? ""}`.toLowerCase().includes(termo)),
    );
  }, [todas, filtro, busca]);

  async function recarregar() {
    setRecarregando(true);
    try {
      const dados = await chamarComissoes<RespostaPortal>("/portal", { recarregar: true, ...(vendo ? { comoCorretor: vendo.id } : {}) });
      qc.setQueryData(["portal-comissoes", idEfetivo], dados);
    } catch {
      /* o erro aparece pela consulta na próxima leitura */
    } finally {
      setRecarregando(false);
    }
  }

  if (acesso.carregando) return <PageLoader />;
  if (!comissoesDisponivel) return <AcessoNegado titulo="Módulo em teste" motivo="O portal do corretor ainda roda só no ambiente local de teste." />;
  if (!acesso.verProprias && !acesso.configurar) return <AcessoNegado />;

  function escolherCorretor(texto: string) {
    setProcura(texto);
    const c = corretores.find((x) => rotuloCorretor(x) === texto);
    if (c) {
      setVendo({ id: c.id_cv as string, nome: c.nome });
      setProcura("");
      setFiltro("todas");
      setBusca("");
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <CabecalhoPagina
        sobretitulo="Comissões"
        titulo="Minhas comissões"
        descricao="Suas comissões previstas, pendentes e pagas. Só leitura: dúvidas sobre valores, fale com o back-office."
        acoes={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => exportarCSV(linhas)} disabled={linhas.length === 0} className="gap-2">
              <Download className="h-4 w-4" />
              Exportar extrato
            </Button>
            <Button type="button" variant="outline" onClick={recarregar} disabled={recarregando || q.isLoading} className="gap-2">
              {recarregando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Atualizar
            </Button>
          </div>
        }
      />

      {acesso.configurar && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#c9d9f0] bg-white p-4 shadow-sm">
          <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[#14223d]">
            <Eye className="h-4 w-4 text-[#2c5fb3]" />
            Ver como corretor
          </span>
          <Input
            value={procura}
            onChange={(e) => escolherCorretor(e.target.value)}
            list="corretores-do-portal"
            placeholder={corretoresQ.isLoading ? "Carregando corretores…" : "Digite o nome do corretor"}
            aria-label="Ver como corretor"
            className="h-9 w-72"
          />
          <datalist id="corretores-do-portal">
            {corretores.map((c) => (
              <option key={c.id} value={rotuloCorretor(c)} />
            ))}
          </datalist>
          {vendo && (
            <>
              <span role="status" className="rounded-full bg-[#dbe9fc] px-3 py-1 text-[12.5px] font-semibold text-[#2c5fb3]">
                Vendo as comissões de {vendo.nome} · somente leitura
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setVendo(null)} className="gap-1.5">
                <X className="h-4 w-4" />
                Voltar às minhas
              </Button>
            </>
          )}
        </div>
      )}

      {!idEfetivo || q.data?.vinculado === false ? (
        <div role="status" className="rounded-2xl border border-[#c9d9f0] bg-white p-6 text-sm text-[#44587c]">
          {acesso.configurar && !vendo
            ? "Seu acesso não está vinculado a um corretor no CV. Escolha um corretor acima para ver as comissões dele, ou preencha o seu id na aba Corretores do painel."
            : "Seu acesso ainda não está vinculado a um corretor no CV. Peça a um administrador para preencher o id do corretor no seu cadastro (aba Corretores do painel)."}
        </div>
      ) : q.isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#c9d9f0] bg-white p-6 text-sm text-[#44587c]" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando suas comissões…
        </div>
      ) : q.isError ? (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          Não foi possível carregar suas comissões: {(q.error as Error).message}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <article className="flex flex-col justify-between rounded-2xl bg-[#0d1b33] p-5 text-white shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-white/70">Total das comissões</span>
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#2c5fb3]">
                  <TrendingUp className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="mt-4 text-[26px] font-bold tracking-[-0.02em]">{formatarBRL(total)}</div>
              <div className="mt-1 text-[12.5px] text-white/60">{todas.length} comissão(ões)</div>
            </article>
            {SITUACOES.map(({ id, rotulo, descricao, Icone, cor, fundo }) => (
              <article key={id} className="flex flex-col justify-between rounded-2xl border border-[#c9d9f0] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[#44587c]">{rotulo}</span>
                  <span className={`grid h-9 w-9 place-items-center rounded-xl ${fundo} ${cor}`}>
                    <Icone className="h-[18px] w-[18px]" />
                  </span>
                </div>
                <div className="mt-4 text-[26px] font-bold tracking-[-0.02em] text-[#14223d]">{formatarBRL(valorDe(id))}</div>
                <div className="mt-1 text-[12.5px] text-[#5a6f92]">
                  {contagem(id)} · {descricao}
                </div>
              </article>
            ))}
          </div>

          {(q.data?.avisos ?? []).map((a) => (
            <p key={a} role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
              {a}
            </p>
          ))}

          <div className="grid gap-6 xl:grid-cols-[1.65fr_1fr]">
            <Cartao titulo="Comissões por mês da venda" eyebrow="Últimos 12 meses">
              <GraficoMensal meses={serie} />
              <div className="mt-3 flex flex-wrap gap-4 text-[12.5px] font-semibold text-[#44587c]">
                <span className="inline-flex items-center gap-2">
                  <i className="h-3 w-3 rounded bg-[#c9d9f0]" />
                  Comissão
                </span>
                <span className="inline-flex items-center gap-2">
                  <i className="h-3 w-3 rounded bg-[#2c5fb3]" />
                  Paga
                </span>
              </div>
            </Cartao>

            <Cartao titulo="Quanto já foi pago" eyebrow="Situação geral">
              <Anel pct={pctPago} />
              <div className="mt-5 space-y-3">
                {SITUACOES.map(({ id, rotulo }) => (
                  <div key={id} className="flex items-center justify-between text-[13px]">
                    <span className="text-[#44587c]">{rotulo}</span>
                    <span className="font-semibold text-[#14223d]">{formatarBRL(valorDe(id))}</span>
                  </div>
                ))}
              </div>
            </Cartao>
          </div>

          <Cartao
            titulo="Extrato de comissões"
            semPreenchimento
            ferramentas={
              <>
                <div className="flex gap-1 rounded-full bg-[#eef4fd] p-1" role="group" aria-label="Filtrar comissões">
                  {(["todas", "prevista", "pendente", "paga"] as Filtro[]).map((f) => {
                    const ativo = filtro === f;
                    const rotulo = f === "todas" ? "Todas" : SITUACOES.find((s) => s.id === f)!.rotulo;
                    const n = f === "todas" ? todas.length : contagem(f);
                    return (
                      <button
                        key={f}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() => setFiltro(f)}
                        className={`inline-flex h-8 items-center gap-2 rounded-full px-3 text-[13px] font-semibold ${ativo ? "bg-white text-[#14223d] shadow-sm" : "text-[#5a6f92]"}`}
                      >
                        {rotulo}
                        <span className="rounded-full bg-[#14223d]/10 px-1.5 text-[11px]">{n}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#5a6f92]" />
                  <Input
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar por empreendimento, unidade, cliente ou OS"
                    aria-label="Buscar comissões"
                    className="h-9 w-64 pl-8"
                  />
                </div>
              </>
            }
          >
            {linhas.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#eef4fd] text-[#2c5fb3]">
                  <Wallet className="h-6 w-6" />
                </span>
                <h3 className="text-[15px] font-bold text-[#14223d]">Nada por aqui</h3>
                <p className="text-sm text-[#5a6f92]">{todas.length ? "Nenhuma comissão com esse filtro." : "Você ainda não tem comissões registradas."}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-[#f5f8fd]">
                      <TableHead>Negócio</TableHead>
                      <TableHead>Venda</TableHead>
                      <TableHead>Papel</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead>Vencimento / pagamento</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {linhas.map((l) => {
                      const s = SITUACOES.find((x) => x.id === l.situacao)!;
                      return (
                        <TableRow key={l.chave}>
                          <TableCell>
                            <div className="font-semibold text-[#14223d]">{l.empreendimento || "Empreendimento não informado"}</div>
                            <div className="text-[12.5px] text-[#5a6f92]">
                              {[l.unidade, l.cliente && `Cliente: ${l.cliente}`, l.numeroOS, l.reserva && `Reserva ${l.reserva}`].filter(Boolean).join(" · ")}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">{dataBR(l.dataVenda)}</TableCell>
                          <TableCell>{l.papel}</TableCell>
                          <TableCell>
                            <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${s.fundo} ${s.cor}`}>{s.rotulo.slice(0, -1)}</span>
                            <div className="mt-1 text-[12px] text-[#5a6f92]">{l.andamento}</div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-[13px] text-[#44587c]">
                            {l.situacao === "paga" ? (l.dataPagamento ? `Pago em ${dataBR(l.dataPagamento)}` : "Pago no Sienge") : l.vencimento ? `Vence ${dataBR(l.vencimento)}` : "—"}
                          </TableCell>
                          <TableCell className="text-right text-[15px] font-bold tabular-nums text-[#14223d]">{formatarBRL(l.valorCentavos)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </Cartao>
        </>
      )}
    </div>
  );
}
