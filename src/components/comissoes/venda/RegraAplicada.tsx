import { CheckCircle2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import type { Regra } from "@/lib/comissoes/motor/tipos";
import type { useNovaVenda } from "@/lib/comissoes/os/useNovaVenda";
import { rotuloPapel } from "@/lib/comissoes/regras/papeis";
import { formatarPct, totalTaxas } from "@/lib/comissoes/regras/regras";

type Props = { v: ReturnType<typeof useNovaVenda>; trocando: boolean; onTrocando: (aberto: boolean) => void };

const dataBR = (iso: string) => iso.split("-").reverse().join("/");
const titulo = (r: Regra) => `${r.canal.toUpperCase()} · ${r.variante ?? r.nome}`;
const taxa = (p: Regra["papeis"][number]) => (p.base === "fixo" ? formatarBRL(p.valorFixoCentavos ?? 0) : formatarPct(p.percentual));

/** Qual regra calcula a OS, por que foi ela, quando ela vale e quanto cada papel leva. */
export function RegraAplicada({ v, trocando, onTrocando }: Props) {
  const { f, setF, regra, regraEfetiva, candidatas, escolhida, sugerida, carregando, regrasQ } = v;
  const tipo = f.tipo === "comissao" ? "comissão" : "prêmio";
  const aberta = trocando || (!regra && candidatas.length > 1);
  // Falha ao ler o cadastro não é o mesmo que não haver regra: cada caso diz o que aconteceu.
  const falhou = regrasQ.isError && !regrasQ.data;
  const cadastradas = regrasQ.data?.length ?? 0;
  const semRegra = () => {
    if (falhou) return `As regras continuam salvas, mas a leitura falhou: ${regrasQ.error instanceof Error ? regrasQ.error.message : ((regrasQ.error as { message?: string } | null)?.message ?? "erro desconhecido")}`;
    if (!cadastradas) return `Cadastre uma regra de ${tipo} que valha na data da venda.`;
    return `Há ${cadastradas} ${cadastradas === 1 ? "regra cadastrada" : "regras cadastradas"}, mas nenhuma de ${tipo} está ativa e vigente ${f.dataVenda ? `em ${dataBR(f.dataVenda)}, a data desta venda` : "hoje"}.`;
  };

  const motivo = !regra
    ? candidatas.length
      ? `Há ${candidatas.length} regras vigentes para esta venda. Escolha uma para calcular.`
      : semRegra()
    : escolhida
      ? "Você escolheu esta regra."
      : candidatas.length === 1
        ? `É a única regra de ${tipo} vigente na data da venda.`
        : sugerida
          ? `Escolhida automaticamente pela imobiliária da venda: ${f.imobiliaria}.`
          : "";

  const condicoes = regra
    ? [
        { rotulo: "Tipo", valor: f.tipo === "comissao" ? "Comissão" : "Prêmio" },
        { rotulo: "Canal", valor: regra.canal === "house" ? "House" : "Imobiliária" },
        { rotulo: "Empreendimento", valor: regra.empreendimentoChave ? f.empreendimento : "Todos" },
        { rotulo: "Vigência", valor: regra.vigenciaFim ? `${dataBR(regra.vigenciaInicio)} a ${dataBR(regra.vigenciaFim)}` : `desde ${dataBR(regra.vigenciaInicio)}` },
      ]
    : [];

  return (
    <section aria-label="Regra" className="flex flex-col gap-4 rounded-2xl border border-[#cfdcf0] bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-xs font-normal text-[#4a5b78]">Regra aplicada</span>
          <h2 className={cn("flex items-center gap-2 text-[17px] font-semibold", regra ? "text-navy" : "text-amber-800")}>
            {regra && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />}
            {carregando ? "Carregando…" : regra ? titulo(regra) : candidatas.length ? "Escolha a regra" : falhou ? "Não consegui carregar as regras" : `Não há regra de ${tipo} vigente`}
          </h2>
          {!carregando && motivo && <p className="text-[13px] text-muted-foreground">{motivo}</p>}
        </div>
        {falhou && !carregando && (
          <Button type="button" variant="outline" className="h-9 gap-2 rounded-lg text-[13px] font-bold" disabled={regrasQ.isFetching} onClick={() => void regrasQ.refetch()}>
            <RotateCw className={cn("h-3.5 w-3.5", regrasQ.isFetching && "animate-spin")} aria-hidden="true" /> Tentar de novo
          </Button>
        )}
        {candidatas.length > 1 && regra && (
          <button type="button" className="h-9 rounded-lg border border-[#cfdcf0] px-3.5 text-[13px] font-bold text-primary hover:bg-[#F5F9FE]" onClick={() => onTrocando(!trocando)} aria-expanded={aberta}>
            {trocando ? "Fechar" : "Trocar regra"}
          </button>
        )}
      </div>

      {regra && regraEfetiva && !aberta && (
        <>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 border-t border-[#eef2f8] pt-3">
            {condicoes.map((c) => (
              <div key={c.rotulo} className="flex items-baseline gap-1.5 text-[13px]">
                <dt className="text-muted-foreground">{c.rotulo}:</dt>
                <dd className="font-bold text-navy">{c.valor}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-stretch gap-2">
            {regraEfetiva.papeis.map((p, i) => (
              <div key={`${p.papel}-${i}`} className="flex flex-col rounded-xl bg-[#f5f8fd] px-3.5 py-2">
                <span className="text-xs text-[#4a5b78]">{rotuloPapel(p.papel)}</span>
                <span className="text-[15px] font-extrabold tabular-nums text-navy">{taxa(p)}</span>
              </div>
            ))}
            <div className="flex flex-col rounded-xl bg-[#dbe9fc] px-3.5 py-2">
              <span className="text-xs text-[#1f4a8f]">Total sobre a venda</span>
              <span className="text-[15px] font-extrabold tabular-nums text-[#1f4a8f]">{formatarPct(totalTaxas(regraEfetiva))}</span>
            </div>
          </div>
        </>
      )}

      {aberta && (
        <div role="radiogroup" aria-label="Regra" className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {candidatas.map((r) => {
            const marcada = r.id === regra?.id;
            return (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={marcada}
                onClick={() => {
                  setF((a) => ({ ...a, regraId: r.id, canal: r.canal }));
                  onTrocando(false);
                }}
                className={cn("flex flex-col gap-1 rounded-xl border-[1.5px] px-3.5 py-3 text-left", marcada ? "border-primary bg-[#F5F9FE]" : "border-[#DCE4EE] bg-white hover:border-primary/60")}
              >
                <span className="flex justify-between gap-3 text-sm font-semibold text-navy">
                  <span>{titulo(r)}</span>
                  <span className="tabular-nums text-primary">{formatarPct(totalTaxas(r))}</span>
                </span>
                <span className="text-[12.5px] text-muted-foreground">{r.papeis.map((p) => `${rotuloPapel(p.papel)} ${taxa(p)}`).join(" · ")}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
