import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, FolderOpen, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogoMotivo } from "@/components/comissoes/os/DialogoMotivo";
import { Beneficiarios } from "@/components/comissoes/venda/Beneficiarios";
import { Campo } from "@/components/comissoes/venda/Campo";
import { RegraAplicada } from "@/components/comissoes/venda/RegraAplicada";
import { cn } from "@/lib/utils";
import { buscarVenda, ErroCV, type Etapa } from "@/lib/comissoes/cv/cliente";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import type { TipoRegra } from "@/lib/comissoes/motor/tipos";
import { centavosDe, centavosParaCampo, valorVendaCentavos, vendaEhCalculada } from "@/lib/comissoes/os/formulario";
import { temConteudo } from "@/lib/comissoes/os/rascunho";
import { useNovaVenda } from "@/lib/comissoes/os/useNovaVenda";
import { PRC_LIGADA } from "@/lib/comissoes/sienge/prc";

type Props = {
  /** Comissão ou prêmio, escolhido na caixa da lista de registros. */
  tipoInicial?: TipoRegra;
  /** ID da reserva digitado na lista de registros: a busca começa sozinha. */
  reservaInicial?: string;
  /** Volta à lista de registros. */
  onSair?: () => void;
  /** Abre o registro da OS gerada. */
  onAbrirRegistro?: (osId: string) => void;
};

const dataBR = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");

/**
 * Nova comissão (ou prêmio) numa tela só: digita o ID da reserva, a venda e quem recebe vêm prontos com a regra aplicada, e um
 * clique gera a OS e envia a PRC ao Sienge (com confirmação). Trocar a regra, mudar um valor ou corrigir um dado fica à mão, fora
 * do caminho. Os valores são sempre os da regra Domma; a situação de pagamento vem só do Sienge.
 */
export default function NovaVenda({ tipoInicial, reservaInicial, onSair, onAbrirRegistro }: Props = {}) {
  const v = useNovaVenda();
  const { f, set, setF, regra, dados, pendencias, pendente, origemDe, gerando, duplicada, setDuplicada, executarGeracao, iniciarGeracao, osRecente, resultadoPRC, admin, novaOS, estadoBusca, setEstadoBusca, aplicarVendaDoCV, regrasQ, configQ } = v;

  // O tipo pedido na lista vale para uma venda nova; um rascunho em andamento mantém o dele.
  const tipoAplicado = useRef(false);
  useEffect(() => {
    if (tipoAplicado.current || !tipoInicial) return;
    tipoAplicado.current = true;
    if (!temConteudo(f) && f.tipo !== tipoInicial) setF((a) => ({ ...a, tipo: tipoInicial, regraId: "" }));
  }, [tipoInicial, f, setF]);

  const [reserva, setReserva] = useState(reservaInicial ?? estadoBusca?.idreserva ?? "");
  // ID novo vindo da lista: a tela já abre "buscando", sem mostrar o que estava no rascunho.
  const [buscando, setBuscando] = useState(() => Boolean(reservaInicial) && estadoBusca?.ok?.idreserva !== reservaInicial?.trim());
  const [etapaBusca, setEtapaBusca] = useState<Etapa>("reserva");
  const [erro, setErro] = useState<string | null>(null);
  const [trocandoRegra, setTrocandoRegra] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  async function buscar(id = reserva, tipo?: TipoRegra) {
    const idreserva = id.trim();
    if (!idreserva) return setErro("Digite o ID da reserva.");
    setErro(null);
    setBuscando(true);
    setEtapaBusca("reserva");
    // Zera tudo antes de consultar: nada da reserva anterior fica na tela.
    novaOS(tipo);
    setConfirmando(false);
    setTrocandoRegra(false);
    // Relê as regras a cada busca: uma falha anterior não fica presa na tela.
    void regrasQ.refetch();
    try {
      const r = await buscarVenda({ idreserva }, undefined, setEtapaBusca);
      if (!r.achou) return setErro(r.mensagem);
      aplicarVendaDoCV(r);
      setEstadoBusca({
        modo: "reserva",
        idreserva,
        empreendimento: "",
        bloco: "",
        unidade: "",
        ok: { idreserva: r.venda.idreserva, avisos: r.avisos, faltando: r.venda.faltando.length, series: r.venda.series ?? [], regras: r.brutos?.comissoes.length ?? 0, pessoas: r.pessoas?.length ?? 0 },
        brutos: null,
      });
    } catch (e) {
      setErro(e instanceof ErroCV ? e.message : "Não foi possível buscar a reserva. Tente de novo.");
    } finally {
      setBuscando(false);
    }
  }

  // ID vindo da lista: busca logo ao abrir (a não ser que essa reserva já esteja carregada no rascunho).
  const buscouInicial = useRef(false);
  useEffect(() => {
    if (buscouInicial.current || !reservaInicial) return;
    buscouInicial.current = true;
    if (estadoBusca?.ok?.idreserva !== reservaInicial.trim()) void buscar(reservaInicial, tipoInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservaInicial]);

  const proxima = () => {
    novaOS();
    setReserva("");
    setConfirmando(false);
    setTrocandoRegra(false);
  };
  const abrirRegistro = () => {
    const id = osRecente?.id;
    proxima();
    if (id) onAbrirRegistro?.(id);
  };

  const carregada = Boolean(estadoBusca?.ok) || temConteudo(f);
  const contrato = valorVendaCentavos(f);
  // O que a busca preencheu fica travado; só se digita no que veio vazio.
  const doCV = (campo: Parameters<typeof origemDe>[0], valor: string) => ({ origem: origemDe(campo), travado: Boolean(origemDe(campo) && valor) });
  const enviaPRC = PRC_LIGADA && admin && f.tipo === "comissao";
  const qtdPRC = dados ? dados.beneficiarios.length + (dados.principalPessoa ? 1 : 0) : 0;
  const pronto = Boolean(dados) && pendencias.length === 0 && !gerando;
  const venda = [
    { rotulo: "Cliente", valor: f.cliente },
    { rotulo: "Unidade", valor: [f.empreendimento, f.bloco && `Bl ${f.bloco}`, f.unidade && `Un ${f.unidade}`].filter(Boolean).join(" · ") },
    { rotulo: "Corretor(a)", valor: [f.corretor, f.imobiliaria].filter(Boolean).join(" · ") },
    { rotulo: "Valor de venda", valor: contrato ? formatarBRL(contrato) : "" },
    { rotulo: "Ato", valor: centavosDe(f.valorAto) ? formatarBRL(centavosDe(f.valorAto)) : "" },
    { rotulo: "Data da venda", valor: dataBR(f.dataVenda) },
  ];

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Reserva" className="flex flex-col gap-2 rounded-2xl bg-navy p-4 text-white">
        <form
          className="flex flex-wrap items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void buscar();
          }}
        >
          {onSair && (
            <button type="button" aria-label="Voltar aos registros" onClick={onSair} className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 hover:bg-white/20">
              <ArrowLeft className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          )}
          <label htmlFor="nv-reserva" className="text-sm font-bold text-[#c9d8ef]">
            ID da reserva
          </label>
          <input
            id="nv-reserva"
            inputMode="numeric"
            value={reserva}
            onChange={(e) => setReserva(e.target.value)}
            placeholder="Ex.: 1230"
            disabled={Boolean(osRecente)}
            className="h-11 w-40 rounded-[10px] border-0 px-3.5 text-[17px] font-extrabold text-navy focus:outline focus:outline-[3px] focus:outline-[#f5a40b]/60"
          />
          <Button type="submit" disabled={buscando || Boolean(osRecente)} className="h-11 gap-2 rounded-[10px] bg-[#f5a40b] px-5 font-extrabold text-navy hover:bg-[#e69800]">
            {buscando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
            {buscando ? "Buscando…" : "Buscar"}
          </Button>
          {estadoBusca?.ok && !buscando && (
            <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-300/15 px-3 py-1.5 text-[13px] font-bold text-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Reserva {estadoBusca.ok.idreserva} carregada
            </span>
          )}
          <div role="group" aria-label="Tipo de OS" className="ml-auto flex gap-0.5 rounded-xl bg-white/10 p-1">
            {(["comissao", "premio"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={f.tipo === t}
                disabled={Boolean(osRecente)}
                onClick={() => setF((a) => ({ ...a, tipo: t, regraId: "" }))}
                className={cn("h-9 rounded-lg px-4 text-sm font-extrabold", f.tipo === t ? "bg-white text-navy" : "text-[#c9d8ef] hover:text-white")}
              >
                {t === "comissao" ? "Comissão" : "Prêmio"}
              </button>
            ))}
          </div>
        </form>
        {buscando && (
          <p role="status" className="text-xs text-[#c9d8ef]">
            {etapaBusca === "reserva" ? "Procurando a reserva" : etapaBusca === "unidade" ? "Lendo o preço da unidade" : "Lendo as condições de pagamento"}…
          </p>
        )}
        {erro && (
          <p role="alert" className="text-sm font-semibold text-[#ffd59a]">
            {erro}
          </p>
        )}
        {estadoBusca?.ok?.avisos.map((a) => (
          <p key={a} className="text-xs text-[#ffd59a]">
            {a}
          </p>
        ))}
      </section>

      {configQ.isError && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          Não foi possível carregar os dados fixos da OS. Recarregue a página.
        </div>
      )}

      {!carregada && !buscando && <p className="px-1 text-sm text-muted-foreground">Digite o ID da reserva e aperte Enter. A venda, a regra e quem recebe aparecem aqui, já calculados.</p>}

      {(carregada || buscando) && (
        <section aria-label="Venda" aria-busy={buscando} className="grid grid-cols-2 overflow-hidden rounded-2xl border border-[#cfdcf0] bg-white md:grid-cols-3 xl:grid-cols-6">
          {venda.map((x) => (
            <div key={x.rotulo} className="flex flex-col gap-1 border-b border-r border-[#eef2f8] px-4 py-3">
              <span className="text-xs font-normal text-[#4a5b78]">{x.rotulo}</span>
              {buscando ? (
                <span aria-hidden="true" className="mt-1 h-4 w-3/4 animate-pulse rounded bg-[#e8eff9]" />
              ) : (
                <span className={cn("text-[15px] font-semibold", !x.valor && "text-amber-700")}>{x.valor || "Falta"}</span>
              )}
            </div>
          ))}
        </section>
      )}

      {carregada && !buscando && (
        <>
          <details className="rounded-2xl border border-[#cfdcf0] bg-white px-4 py-3 text-sm" open={pendencias.some((p) => p.campo.startsWith("venda.") || p.campo.startsWith("spe."))}>
            <summary className="cursor-pointer font-bold text-primary">Dados da venda e da SPE</summary>
            <p className="mt-2 text-[12.5px] text-muted-foreground">O que veio da busca fica travado (cadeado). Para corrigir, ajuste no CV e busque a reserva de novo. Só os campos vazios aceitam digitação.</p>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Campo id="os-emp" {...doCV("empreendimento", f.empreendimento)} rotulo="Empreendimento" valor={f.empreendimento} onChange={(x) => set("empreendimento", x)} pendente={pendente("venda.empreendimento")} />
              <Campo id="os-bloco" {...doCV("bloco", f.bloco)} rotulo="Bloco" valor={f.bloco} onChange={(x) => set("bloco", x)} pendente={pendente("venda.bloco")} />
              <Campo id="os-unidade" {...doCV("unidade", f.unidade)} rotulo="Unidade" valor={f.unidade} onChange={(x) => set("unidade", x)} pendente={pendente("venda.unidade")} />
              <Campo id="os-cliente" {...doCV("cliente", f.cliente)} rotulo="Cliente" valor={f.cliente} onChange={(x) => set("cliente", x)} pendente={pendente("venda.cliente")} />
              <Campo id="os-imob" {...doCV("imobiliaria", f.imobiliaria)} rotulo="Imobiliária" valor={f.imobiliaria} onChange={(x) => set("imobiliaria", x)} pendente={pendente("venda.imobiliaria")} />
              <Campo id="os-corretor" {...doCV("corretor", f.corretor)} rotulo="Corretor(a)" valor={f.corretor} onChange={(x) => set("corretor", x)} pendente={pendente("venda.corretor")} />
              <Campo
                id="os-data-venda"
                {...doCV("dataVenda", f.dataVenda)}
                rotulo="Data da venda"
                tipo="date"
                valor={f.dataVenda}
                onChange={(x) => {
                  set("dataVenda", x);
                  set("regraId", "");
                }}
              />
              <Campo id="os-avaliacao" {...doCV("valorUnidade", f.valorUnidade)} rotulo="Valor de avaliação" dinheiro valor={f.valorUnidade} onChange={(x) => set("valorUnidade", x)} />
              <Campo id="os-bonus" {...doCV("desconto", f.desconto)} rotulo="Bônus" dinheiro valor={f.desconto} onChange={(x) => set("desconto", x)} />
              <Campo
                id="os-venda"
                {...doCV("valorVenda", f.valorVenda)}
                origem={vendaEhCalculada(f) ? "calculado" : origemDe("valorVenda")}
                rotulo="Valor de venda"
                dinheiro
                somenteLeitura={vendaEhCalculada(f) && f.vendaPorSeries !== true}
                valor={vendaEhCalculada(f) ? centavosParaCampo(contrato) : f.valorVenda}
                onChange={(x) => set("valorVenda", x)}
                pendente={pendente("venda.valorVendaCentavos")}
              />
              <Campo id="os-ato" {...doCV("valorAto", f.valorAto)} rotulo="Valor do ato" dinheiro valor={f.valorAto} onChange={(x) => set("valorAto", x)} />
              <Campo id="os-razao" {...doCV("razaoSocial", f.razaoSocial)} rotulo="Razão social" valor={f.razaoSocial} onChange={(x) => set("razaoSocial", x)} pendente={pendente("spe.razaoSocial")} />
              <Campo id="os-cnpj" {...doCV("cnpj", f.cnpj)} rotulo="CNPJ" valor={f.cnpj} onChange={(x) => set("cnpj", x)} pendente={pendente("spe.cnpj")} />
              <Campo id="os-endereco" {...doCV("endereco", f.endereco)} rotulo="Endereço" valor={f.endereco} onChange={(x) => set("endereco", x)} pendente={pendente("spe.endereco")} />
            </div>
          </details>

          <RegraAplicada v={v} trocando={trocandoRegra} onTrocando={setTrocandoRegra} />

          {regra && <Beneficiarios v={v} />}

          {pendencias.length > 0 && !osRecente && (
            <section aria-label="Falta para gerar" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <p className="font-bold">Falta para gerar a OS</p>
              <ul className="mt-1 list-disc pl-5">
                {pendencias.map((p) => (
                  <li key={p.campo}>{p.mensagem}</li>
                ))}
              </ul>
            </section>
          )}

          {!osRecente && !confirmando && (
            <footer className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#cfdcf0] bg-white px-4 py-3.5">
              <div className="mr-auto flex flex-col">
                <span className="text-xs font-bold text-[#4a5b78]">Total da OS</span>
                <span className="font-display text-2xl font-extrabold text-navy">{dados ? formatarBRL(dados.totalCentavos) : "—"}</span>
              </div>
              {enviaPRC && (
                <Button type="button" variant="outline" className="h-12 rounded-xl px-4 font-bold" disabled={!pronto} onClick={() => iniciarGeracao()}>
                  Só gerar a OS
                </Button>
              )}
              <Button
                type="button"
                className="h-[52px] rounded-xl bg-[#f5a40b] px-6 text-[15px] font-extrabold text-navy hover:bg-[#e69800]"
                disabled={!pronto}
                onClick={() => (enviaPRC ? setConfirmando(true) : iniciarGeracao())}
              >
                {gerando ? "Gerando…" : enviaPRC ? "Gerar OS e enviar PRC ao Sienge" : "Gerar OS"}
              </Button>
            </footer>
          )}

          {!osRecente && confirmando && dados && (
            <footer role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border-[1.5px] border-[#f5a40b] bg-[#fff7e6] px-4 py-3.5">
              <span className="mr-auto text-[15px]">
                Vou gerar a OS e criar <strong>{qtdPRC} {qtdPRC === 1 ? "PRC" : "PRCs"}</strong> no Sienge (uma por beneficiário), total <strong>{formatarBRL(dados.totalCentavos)}</strong>. Confirma?
              </span>
              <Button type="button" variant="outline" className="h-12 rounded-xl" disabled={gerando} onClick={() => setConfirmando(false)}>
                Voltar
              </Button>
              <Button type="button" className="h-12 rounded-xl px-6 font-extrabold" disabled={gerando} onClick={() => iniciarGeracao({ enviarPRC: true })}>
                {gerando ? "Gerando e enviando…" : "Confirmar"}
              </Button>
            </footer>
          )}

          {osRecente && (
            <footer role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-emerald-700/70 bg-white px-4 py-3.5">
              <span className="mr-auto inline-flex items-center gap-2 text-[15px] font-extrabold text-emerald-800">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                {osRecente.numero} gerada
                {resultadoPRC
                  ? resultadoPRC.estado === "enviado"
                    ? ` e ${resultadoPRC.resultados.length} PRCs criadas no Sienge.`
                    : `. PRC: ${resultadoPRC.motivo ?? "verifique no registro"}`
                  : enviaPRC
                    ? ". A PRC fica para enviar no registro."
                    : "."}
              </span>
              <Button type="button" variant="outline" className="h-12 rounded-xl" onClick={proxima}>
                Próxima reserva
              </Button>
              <Button type="button" className="h-12 gap-2 rounded-xl px-5 font-extrabold" onClick={abrirRegistro}>
                <FolderOpen className="h-4 w-4" aria-hidden="true" /> Abrir o registro
              </Button>
            </footer>
          )}
        </>
      )}

      <DialogoMotivo
        aberto={duplicada !== null}
        titulo="Já existe OS para esta venda"
        descricao={
          <>
            A <strong>{duplicada?.numero}</strong> ({f.tipo === "premio" ? "prêmio" : "comissão"}) já foi gerada para esta venda em {duplicada ? new Date(duplicada.criado_em).toLocaleDateString("pt-BR") : ""}. Para gerar
            uma nova, a anterior será cancelada e continuará nos registros.
          </>
        }
        botao="Cancelar a anterior e gerar nova"
        ocupado={gerando}
        onFechar={() => {
          setDuplicada(null);
          setConfirmando(false);
        }}
        onConfirmar={(motivo) => duplicada && executarGeracao({ id: duplicada.id, motivo })}
      />
    </div>
  );
}
