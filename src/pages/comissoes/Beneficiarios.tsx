import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CabecalhoPagina } from "@/components/comissoes/CabecalhoPagina";
import { Download, Pencil, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { atualizarBeneficiario, historicoDoPix, listarBeneficiarios, type Beneficiario, type TipoBeneficiario } from "@/lib/comissoes/beneficiarios/repositorio";
import { ROTULO_TIPO_PIX, validarPix } from "@/lib/comissoes/beneficiarios/pix";
import { sincronizarComCV, type ProgressoSync } from "@/lib/comissoes/beneficiarios/sincronizar";
import { faltamTrazer, indexarPessoasDoPainel, listarPessoasDoPainel, pessoaDoBeneficiario, trazerDoPainel } from "@/lib/comissoes/beneficiarios/painel";
import { completarDadosBancarios, semDadosBancarios } from "@/lib/comissoes/beneficiarios/dadosBancarios";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";
import { gravarCodigoSienge } from "@/lib/comissoes/cienge/repositorio";
import { lerCodigo } from "@/lib/comissoes/cienge/codigos";

const ROTULO_TIPO: Record<TipoBeneficiario, string> = { corretor: "Corretor(a)", usuario: "Usuário administrativo", imobiliaria: "Imobiliária", fixo: "Fixo" };
const POR_VEZ = 50;

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function formatarDataHora(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export default function Beneficiarios({ embutida = false }: { embutida?: boolean } = {}) {
  const { configurar: admin } = useAcessoComissoes();
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<"todos" | TipoBeneficiario>("todos");
  const [soSemPix, setSoSemPix] = useState(false);
  const [soDoPainel, setSoDoPainel] = useState(false);
  const [trazendo, setTrazendo] = useState(false);
  const [mostrar, setMostrar] = useState(POR_VEZ);
  const [editando, setEditando] = useState<Beneficiario | null>(null);
  const [progresso, setProgresso] = useState<ProgressoSync | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [buscandoBanco, setBuscandoBanco] = useState<{ feitos: number; total: number; nome: string } | null>(null);
  const pararBanco = useRef(false);
  const [diagnostico, setDiagnostico] = useState("");

  const lista = useQuery({ queryKey: ["beneficiarios"], queryFn: listarBeneficiarios });
  // Corretores com acesso e gerentes que o painel administrativo já conhece (ligação pelo id do CV).
  const painel = useQuery({ queryKey: ["beneficiarios-painel"], queryFn: listarPessoasDoPainel, staleTime: 5 * 60_000 });
  const indicePainel = useMemo(() => indexarPessoasDoPainel(painel.data ?? []), [painel.data]);
  const faltamDoPainel = useMemo(() => faltamTrazer(lista.data ?? [], painel.data ?? []), [lista.data, painel.data]);

  async function trazer() {
    setTrazendo(true);
    try {
      const n = await trazerDoPainel(faltamDoPainel);
      await qc.invalidateQueries({ queryKey: ["beneficiarios"] });
      toast.success(`${n} pessoa(s) do painel viraram beneficiárias. Os dados bancários e o Pix vêm da sincronização com o CV ou do cadastro aqui.`);
    } catch (e) {
      toast.error(mensagemDeErro(e));
    } finally {
      setTrazendo(false);
    }
  }

  const resumo = useMemo(() => {
    const todos = (lista.data ?? []).filter((b) => b.ativo);
    return { total: todos.length, semPix: todos.filter((b) => !b.pix).length };
  }, [lista.data]);

  const filtrados = useMemo(() => {
    const termo = semAcento(busca.trim());
    const digitos = busca.replace(/\D/g, "");
    return (lista.data ?? []).filter((b) => {
      if (!b.ativo && !termo) return false;
      if (tipo !== "todos" && b.tipo !== tipo) return false;
      if (soSemPix && b.pix) return false;
      if (soDoPainel && !pessoaDoBeneficiario(indicePainel, b)) return false;
      if (!termo) return true;
      return semAcento(b.nome).includes(termo) || (digitos.length >= 3 && (b.documento ?? "").replace(/\D/g, "").includes(digitos));
    });
  }, [lista.data, busca, tipo, soSemPix, soDoPainel, indicePainel]);

  const pendentesBanco = useMemo(() => semDadosBancarios(lista.data ?? []), [lista.data]);

  /** Consulta o cadastro individual de cada pessoa sem dados bancários (uma por vez: o CV limita as consultas). */
  async function buscarDadosBancarios(filaPronta?: Beneficiario[]) {
    pararBanco.current = false;
    const fila = filaPronta ?? pendentesBanco;
    setBuscandoBanco({ feitos: 0, total: fila.length, nome: "" });
    try {
      const r = await completarDadosBancarios(fila, {
        aoProgredir: (feitos, total, nome) => setBuscandoBanco({ feitos, total, nome }),
        parar: () => pararBanco.current,
      });
      qc.invalidateQueries({ queryKey: ["beneficiarios"] });
      toast.success(`${r.atualizados} com dados bancários trazidos do CV, ${r.semDados} sem dados no CV${r.erros ? `, ${r.erros} com erro` : ""}${r.interrompido ? " (interrompido)" : ""}.`);
      if (r.formatos.length > 0 || r.primeiroErro) setDiagnostico([r.primeiroErro && `Erro: ${r.primeiroErro}`, ...r.formatos.map((f) => `CV devolveu → ${f}`)].filter(Boolean).join("\n"));
    } catch (e) {
      qc.invalidateQueries({ queryKey: ["beneficiarios"] });
      toast.error(mensagemDeErro(e));
    } finally {
      setBuscandoBanco(null);
    }
  }

  async function sincronizar() {
    setSincronizando(true);
    setProgresso(null);
    try {
      const r = await sincronizarComCV(setProgresso);
      const atual = await qc.fetchQuery({ queryKey: ["beneficiarios"], queryFn: listarBeneficiarios, staleTime: 0 });
      if (r.erros.length > 0) toast.error(`Sincronização incompleta: ${r.erros.join(" · ")}`);
      else toast.success(`${r.total} cadastros atualizados a partir do CV.${r.listaTemDadosBancarios ? "" : " A lista do CV não traz dados bancários: vou buscar um a um."}`);
      setSincronizando(false);
      setProgresso(null);
      // A lista do CV pode não trazer banco e conta: quem ficou sem eles é consultado um a um, em seguida.
      const fila = semDadosBancarios(atual);
      if (fila.length > 0) await buscarDadosBancarios(fila);
      return;
    } catch (e) {
      toast.error(mensagemDeErro(e));
    } finally {
      setSincronizando(false);
      setProgresso(null);
    }
  }

  return (
    <div className={cn("flex flex-col gap-6", !embutida && "p-6 md:p-8")}>
      <CabecalhoPagina
        eyebrow="Cadastros"
        titulo="Beneficiários"
        embutida={embutida}
        descricao="Quem recebe a comissão. Corretores com acesso e gerentes já cadastrados no painel são marcados e podem ser trazidos; o restante vem do CV. A chave Pix não existe no CV: é preenchida aqui e vai sozinha para as OS."
      >
        {admin && (
          <>
            <Button type="button" className="h-11" onClick={sincronizar} disabled={sincronizando || buscandoBanco !== null}>
              <RefreshCw className={cn("mr-1 h-4 w-4", sincronizando && "animate-spin")} aria-hidden="true" />
              {sincronizando ? "Sincronizando…" : "Sincronizar com o CV"}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={trazer} disabled={trazendo || faltamDoPainel.length === 0}>
              <Download className="mr-1 h-4 w-4" aria-hidden="true" />
              {trazendo ? "Trazendo…" : `Trazer do painel (${faltamDoPainel.length})`}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => buscarDadosBancarios()} disabled={sincronizando || buscandoBanco !== null || pendentesBanco.length === 0}>
              Buscar dados bancários ({pendentesBanco.length})
            </Button>
          </>
        )}
      </CabecalhoPagina>

      {sincronizando && (
        <p role="status" className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
          {progresso ? `Lendo ${progresso.etapa} do CV (página ${progresso.paginaAtual} de ${progresso.totalPaginas})…` : "Conectando ao CV…"} Pode levar alguns minutos: o CV limita as consultas.
        </p>
      )}

      {buscandoBanco && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
          <span>
            Buscando dados bancários no CV: {buscandoBanco.feitos} de {buscandoBanco.total}
            {buscandoBanco.nome ? ` (${buscandoBanco.nome})` : ""}. Uma pessoa a cada poucos segundos, porque o CV limita as consultas.
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => (pararBanco.current = true)}>
            Parar
          </Button>
        </div>
      )}

      {diagnostico && (
        <pre role="note" className="whitespace-pre-wrap rounded-lg border bg-secondary px-4 py-3 text-xs text-muted-foreground">
          Sem dados bancários nas respostas do CV. Só os nomes dos campos recebidos:{"\n"}
          {diagnostico}
        </pre>
      )}

      {!admin && <p className="rounded-lg border bg-secondary px-4 py-3 text-sm text-muted-foreground">Só administradores editam os beneficiários. Você pode consultar a lista.</p>}

      <section className="flex flex-col gap-4 painel p-5" aria-label="Lista de beneficiários">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
            <Label htmlFor="busca-beneficiario">Buscar por nome ou CPF/CNPJ</Label>
            <Input
              id="busca-beneficiario"
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setMostrar(POR_VEZ);
              }}
              placeholder="Ex.: Maria ou 123.456"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tipo-beneficiario">Tipo</Label>
            <Select
              value={tipo}
              onValueChange={(v) => {
                setTipo(v as typeof tipo);
                setMostrar(POR_VEZ);
              }}
            >
              <SelectTrigger id="tipo-beneficiario" className="w-[210px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {(Object.keys(ROTULO_TIPO) as TipoBeneficiario[]).map((t) => (
                  <SelectItem key={t} value={t}>
                    {ROTULO_TIPO[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            variant={soDoPainel ? "default" : "outline"}
            aria-pressed={soDoPainel}
            className="h-10"
            onClick={() => {
              setSoDoPainel(!soDoPainel);
              setMostrar(POR_VEZ);
            }}
          >
            Só quem está no painel ({indicePainel.size})
          </Button>
          <Button
            type="button"
            variant={soSemPix ? "default" : "outline"}
            aria-pressed={soSemPix}
            className="h-10"
            onClick={() => {
              setSoSemPix(!soSemPix);
              setMostrar(POR_VEZ);
            }}
          >
            Só sem Pix ({resumo.semPix})
          </Button>
        </div>

        <p className="text-sm text-muted-foreground">
          {lista.isLoading ? "Carregando…" : `${resumo.total} beneficiários ativos · ${resumo.semPix} sem Pix · mostrando ${Math.min(mostrar, filtrados.length)} de ${filtrados.length}`}
        </p>
        {lista.isError && (
          <p role="alert" className="text-sm text-destructive">
            Não consegui carregar os beneficiários: {mensagemDeErro(lista.error)}
          </p>
        )}

        {!lista.isLoading && filtrados.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {(lista.data ?? []).length <= 3 ? "Ainda não há beneficiários do CV. Use “Sincronizar com o CV” para trazer a lista." : "Nenhum beneficiário com esse filtro."}
          </p>
        )}

        {filtrados.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Nome</th>
                  <th className="py-2 pr-3 font-medium">Tipo</th>
                  <th className="py-2 pr-3 font-medium">CPF/CNPJ</th>
                  <th className="py-2 pr-3 font-medium">Banco · Ag · Conta</th>
                  <th className="py-2 pr-3 font-medium">Chave Pix</th>
                  <th className="py-2 pr-3 font-medium">Cód. Sienge</th>
                  {admin && <th className="py-2 font-medium" />}
                </tr>
              </thead>
              <tbody>
                {filtrados.slice(0, mostrar).map((b) => (
                  <tr key={b.id} className="border-b last:border-0">
                    <td className="py-2.5 pr-3 font-medium">
                      {b.nome}
                      {pessoaDoBeneficiario(indicePainel, b) && <span className="mt-0.5 block text-xs font-normal text-primary">{pessoaDoBeneficiario(indicePainel, b)!.rotulo}</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{ROTULO_TIPO[b.tipo]}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{b.documento || "—"}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{[b.banco, b.agencia && `Ag ${b.agencia}`, b.conta && `CC ${b.conta}`].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="py-2.5 pr-3">
                      {b.pix ? <span className="font-mono text-[13px]">{b.pix}</span> : <span className="rounded-full bg-[#FFF3E0] px-2 py-0.5 text-xs font-medium text-[#8A5300]">Sem Pix</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{b.codigo_sienge ?? "—"}</td>
                    {admin && (
                      <td className="py-1.5 text-right">
                        <Button type="button" variant="outline" size="sm" className="h-9" aria-label={`Editar ${b.nome}`} onClick={() => setEditando(b)}>
                          <Pencil className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> {b.pix ? "Editar" : "Informar Pix"}
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {filtrados.length > mostrar && (
          <Button type="button" variant="outline" className="self-center" onClick={() => setMostrar(mostrar + POR_VEZ)}>
            Mostrar mais
          </Button>
        )}
      </section>

      <DialogoBeneficiario beneficiario={editando} onFechar={() => setEditando(null)} />
    </div>
  );
}

function DialogoBeneficiario({ beneficiario, onFechar }: { beneficiario: Beneficiario | null; onFechar: () => void }) {
  const qc = useQueryClient();
  const [pix, setPix] = useState("");
  const [documento, setDocumento] = useState("");
  const [banco, setBanco] = useState("");
  const [agencia, setAgencia] = useState("");
  const [conta, setConta] = useState("");
  const [titular, setTitular] = useState("");
  const [codigoSienge, setCodigoSienge] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [confirmado, setConfirmado] = useState(false);

  // Preenche os campos ao abrir um beneficiário (só nessa hora, para não apagar o que a pessoa está digitando).
  if (beneficiario && aberto !== beneficiario.id) {
    setAberto(beneficiario.id);
    setConfirmado(false);
    setPix(beneficiario.pix ?? "");
    setDocumento(beneficiario.documento ?? "");
    setBanco(beneficiario.banco ?? "");
    setAgencia(beneficiario.agencia ?? "");
    setConta(beneficiario.conta ?? "");
    setTitular(beneficiario.titular ?? "");
    setCodigoSienge(beneficiario.codigo_sienge ? String(beneficiario.codigo_sienge) : "");
  }
  if (!beneficiario && aberto !== null) setAberto(null);

  const historico = useQuery({ queryKey: ["pix-historico", beneficiario?.id], queryFn: () => historicoDoPix(beneficiario!.id), enabled: !!beneficiario });

  const resultado = pix.trim() ? validarPix(pix) : null;
  const pixMudou = (beneficiario?.pix ?? "") !== (resultado?.valido ? resultado.chave : pix.trim());
  const precisaConfirmar = !!beneficiario?.pix && pixMudou && !confirmado;
  const codigoLido = lerCodigo(codigoSienge);
  const codigoInvalido = Number.isNaN(codigoLido);

  const salvar = useMutation({
    mutationFn: async () => {
      if (!beneficiario) return;
      if (pix.trim() && !resultado?.valido) throw new Error("Corrija a chave Pix antes de salvar.");
      if (codigoInvalido) throw new Error("O código do Sienge deve ser um número inteiro maior que zero.");
      await atualizarBeneficiario(beneficiario.id, { pix: resultado?.valido ? resultado.chave : "", documento, banco, agencia, conta, titular });
      if ((beneficiario.codigo_sienge ?? null) !== codigoLido) await gravarCodigoSienge(beneficiario.id, codigoLido);
    },
    onSuccess: () => {
      toast.success("Beneficiário salvo.");
      qc.invalidateQueries({ queryKey: ["beneficiarios"] });
      qc.invalidateQueries({ queryKey: ["pix-historico"] });
      onFechar();
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });

  const camposBancarios: [string, string, string, (v: string) => void][] = [
    ["b-doc", "CPF/CNPJ", documento, setDocumento],
    ["b-banco", "Banco", banco, setBanco],
    ["b-ag", "Agência", agencia, setAgencia],
    ["b-conta", "Conta", conta, setConta],
  ];

  return (
    <Dialog open={beneficiario !== null} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{beneficiario?.nome}</DialogTitle>
          <DialogDescription>{beneficiario ? ROTULO_TIPO[beneficiario.tipo] : ""}. O nome vem do CV e não é editado aqui.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="b-pix">Chave Pix</Label>
            <Input
              id="b-pix"
              value={pix}
              onChange={(e) => {
                setPix(e.target.value);
                setConfirmado(false);
              }}
              placeholder="CPF, CNPJ, telefone, e-mail ou chave aleatória"
              aria-invalid={resultado ? !resultado.valido : undefined}
            />
            {resultado && (
              <p role={resultado.valido ? "status" : "alert"} className={cn("text-sm", resultado.valido ? "text-muted-foreground" : "text-destructive")}>
                {resultado.valido ? `${ROTULO_TIPO_PIX[resultado.tipo]}: ${resultado.chave}` : resultado.mensagem}
              </p>
            )}
          </div>

          {precisaConfirmar && (
            <p role="alert" className="rounded-lg border border-[#F0D9A8] bg-[#FFF7E6] px-3 py-2 text-sm text-[#5B4410]">
              Esta pessoa já tem um Pix cadastrado. Trocar a chave muda para onde o dinheiro vai nas próximas OS.{" "}
              <button type="button" className="font-semibold underline" onClick={() => setConfirmado(true)}>
                Confirmar a troca
              </button>
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="b-sienge">Código do credor no Sienge</Label>
            <Input id="b-sienge" inputMode="numeric" value={codigoSienge} onChange={(e) => setCodigoSienge(e.target.value)} placeholder="Ex.: 1234" aria-invalid={codigoInvalido || undefined} />
            {codigoInvalido ? (
              <p role="alert" className="text-sm text-destructive">
                Use só números, maior que zero.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Usado para montar o envio de comissões ao Sienge. Só cadastro: nada é enviado.</p>
            )}
          </div>

          <details className="rounded-lg border px-3 py-2 text-sm">
            <summary className="cursor-pointer font-medium">Documento e dados bancários (opcional)</summary>
            <p className="mt-2 text-muted-foreground">Usados na OS só quando o CV não traz.</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {camposBancarios.map(([id, rotulo, valor, set]) => (
                <div key={id} className="flex flex-col gap-1.5">
                  <Label htmlFor={id}>{rotulo}</Label>
                  <Input id={id} value={valor} onChange={(e) => set(e.target.value)} />
                </div>
              ))}
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="b-titular">Titular da conta</Label>
                <Input id="b-titular" value={titular} onChange={(e) => setTitular(e.target.value)} />
              </div>
            </div>
          </details>

          {(historico.data ?? []).length > 0 && (
            <div className="text-sm">
              <p className="font-medium">Trocas de Pix</p>
              <ul className="mt-1 flex flex-col gap-1 text-muted-foreground">
                {(historico.data ?? []).map((h, i) => (
                  <li key={i}>
                    {formatarDataHora(h.alterado_em)} · {h.alterado_por || "—"}: {h.pix_anterior ? `${h.pix_anterior} → ` : ""}
                    {h.pix_novo || "removido"}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="button" onClick={() => salvar.mutate()} disabled={salvar.isPending || precisaConfirmar || codigoInvalido || (pix.trim() !== "" && !resultado?.valido)}>
            {salvar.isPending ? "Salvando…" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
