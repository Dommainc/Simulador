import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import type { Regra } from "@/lib/comissoes/motor/tipos";
import { rotuloPapel } from "@/lib/comissoes/regras/papeis";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import logoMark from "@/assets/comissoes/domma-mark.png";

const PCT = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const PCT0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const pct = (pontos: number) => `${PCT.format(pontos)}%`;

const nomeRegra = (r: Regra) => r.variante ?? r.nome;
const taxaPapel = (r: Regra, papel: string) => {
  const p = r.papeis.find((x) => x.papel === papel);
  return p && p.base !== "fixo" ? pct(p.percentual) : null;
};

const cartao = "rounded-[18px] border bg-card";
const CORES = ["bg-[#0363AF]", "bg-[#5E9EE0]", "bg-[#7FB6EA]", "bg-[#A9CDF0]"];

type Props = {
  /** Cálculo da venda (o mesmo que alimenta a OS e o PDF). */
  dados: DadosOS;
  /** Regra usada no cálculo (já sem os papéis removidos da OS). */
  regra: Regra;
  contratoCentavos: number;
  atoCentavos: number;
};

/** Resultado ao vivo: total, distribuição do ato e pagamentos por participante, sempre com a REGRA Domma (não os valores do CV). */
export function ResultadoCalculo({ dados, regra, contratoCentavos, atoCentavos }: Props) {
  const [memoria, setMemoria] = useState(false);
  const res = dados.calculo;
  const comAto = regra.dommaMinimoCentavos !== null;
  const taxaTotal = regra.papeis.reduce((s, p) => (p.base === "fixo" ? s : s + p.percentual), 0);
  const total = res.totalComissoesCentavos;

  const linhas = useMemo(
    () =>
      res.porPapel.map((p) => ({
        papel: p.papel,
        rotulo: rotuloPapel(p.papel),
        taxa: taxaPapel(regra, p.papel),
        antecipa: (regra.papeis.find((x) => x.papel === p.papel)?.pctAntecipacao ?? 0) > 0,
        antecipacao: p.antecipacaoCentavos,
        final: p.comissaoCentavos,
        repasse: p.comissaoCentavos - p.antecipacaoCentavos,
      })),
    [res, regra],
  );
  const antecipado = linhas.reduce((s, l) => s + l.antecipacao, 0);

  // Como o ato é distribuído: taxa fixa da Domma, antecipações e o excedente que também fica com a Domma.
  const fixo = comAto ? Math.min(atoCentavos, regra.dommaMinimoCentavos ?? 0) : 0;
  const excedente = comAto ? Math.max(0, res.dommaCentavos - fixo) : 0;
  const trechos = comAto
    ? [
        { r: "Domma · taxa fixa", v: fixo, cor: "bg-navy" },
        ...linhas.filter((l) => l.antecipa).map((l, i) => ({ r: `Antecipação · ${l.rotulo}`, v: l.antecipacao, cor: CORES[i % CORES.length] })),
        { r: "Domma · excedente", v: excedente, cor: "bg-[repeating-linear-gradient(135deg,#0B315F_0_4px,#4A6C9E_4px_8px)]" },
      ].filter((t) => t.v > 0)
    : [];

  return (
    <section aria-label="Resultado da simulação" className="flex min-w-0 flex-col gap-5">
      <div className="relative overflow-hidden rounded-[18px] bg-navy p-[clamp(20px,3vw,28px)] text-white">
        <img src={logoMark} alt="" aria-hidden="true" className="absolute -bottom-[26px] -right-[30px] h-[168px] opacity-[0.08] brightness-0 invert" />
        <div className="relative flex flex-wrap justify-between gap-2.5">
          <span className="text-[13px] text-navy-foreground">Total em comissões</span>
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[12.5px]">
            {regra.canal === "house" ? "House" : "Canal Imob"} · {nomeRegra(regra)}
          </span>
        </div>
        <div aria-live="polite" className="relative mt-2.5 text-[clamp(34px,4.2vw,46px)] font-semibold leading-[1.05] tracking-[-0.025em] tabular-nums">
          {formatarBRL(total)}
        </div>
        <p className="relative mt-2 text-[13.5px] text-navy-foreground">
          {pct(taxaTotal)} sobre o contrato de {formatarBRL(contratoCentavos)}
        </p>
        {comAto && (
          <div className="relative mt-[22px] grid gap-4 border-t border-white/15 pt-[18px]" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
            {(
              [
                ["Fica com a Domma", res.dommaCentavos],
                ["Antecipado no ato", antecipado],
                ["Repasse a pagar", total - antecipado],
              ] as const
            ).map(([t, v]) => (
              <div key={t}>
                <div className="text-[12.5px] text-navy-foreground">{t}</div>
                <div className="mt-1 text-[19px] font-semibold tabular-nums">{formatarBRL(v)}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {comAto && trechos.length > 0 && atoCentavos > 0 && (
        <div className={cn(cartao, "px-[clamp(16px,3vw,24px)] py-[22px]")}>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold">Como o ato é distribuído</h3>
              <p className="mt-[3px] text-[13px] text-muted-foreground">Pagamento imediato, a partir da entrada do cliente</p>
            </div>
            <div className="text-[13px] text-muted-foreground">
              Ato <b className="text-[17px] text-foreground">{formatarBRL(atoCentavos)}</b>
            </div>
          </div>
          <div role="img" aria-label={trechos.map((t) => `${t.r} ${formatarBRL(t.v)}`).join("; ")} className="mt-[18px] flex h-4 gap-[3px] overflow-hidden rounded-lg">
            {trechos.map((t) => (
              <div key={t.r} title={`${t.r}: ${formatarBRL(t.v)}`} className={cn("min-w-1 transition-[flex-grow] duration-300", t.cor)} style={{ flex: `${t.v} 1 0` }} />
            ))}
          </div>
          <div className="mt-3 grid gap-x-7" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
            {trechos.map((t) => (
              <div key={t.r} className="flex items-center gap-2.5 border-b border-[#EEF2F7] py-2.5">
                <span className={cn("h-2.5 w-2.5 shrink-0 rounded-[3px]", t.cor)} />
                <span className="flex-1 text-[13.5px] text-[#3C4A5F]">{t.r}</span>
                <span className="text-xs text-muted-foreground">{PCT0.format((t.v / atoCentavos) * 100)}%</span>
                <b className="text-sm tabular-nums">{formatarBRL(t.v)}</b>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={cn(cartao, "overflow-hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-[clamp(16px,3vw,24px)] pb-4 pt-5">
          <div>
            <h3 className="text-base font-semibold">Pagamentos por participante</h3>
            <p className="mt-[3px] text-[13px] text-muted-foreground">{comAto ? "A antecipação sai do ato; o repasse completa a comissão final" : "Comissão final de cada participante"}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={memoria}
            onClick={() => setMemoria(!memoria)}
            className="flex h-10 items-center gap-2.5 rounded-[10px] pl-2 pr-3 text-[13px] font-medium text-[#3C4A5F] transition-colors hover:bg-secondary"
          >
            <span className={cn("relative h-5 w-[34px] rounded-full transition-colors", memoria ? "bg-primary" : "bg-[#C9D5E4]")}>
              <span className={cn("absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform", memoria && "translate-x-[14px]")} />
            </span>
            Memória de cálculo
          </button>
        </div>
        {comAto && (
          <div className="hidden grid-cols-[minmax(200px,1.2fr)_repeat(3,minmax(0,1fr))] gap-3 border-t border-[#EDF1F6] bg-secondary px-[clamp(16px,3vw,24px)] py-2.5 text-xs font-semibold text-[#3C4A5F] md:grid">
            <span>Participante</span>
            <span className="text-right">Antecipação</span>
            <span className="text-right">Repasse</span>
            <span className="text-right">Comissão final</span>
          </div>
        )}
        {linhas.map((l) => (
          <div key={l.papel} className={cn("grid items-center gap-x-3 gap-y-2 border-t border-[#EDF1F6] px-[clamp(16px,3vw,24px)] py-4", comAto ? "grid-cols-2 md:grid-cols-[minmax(200px,1.2fr)_repeat(3,minmax(0,1fr))]" : "grid-cols-2")}>
            <div className="col-span-2 flex items-center gap-3 md:col-span-1">
              <span aria-hidden="true" className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[11px] bg-[#EAF2FB] text-[12.5px] font-bold text-primary">
                {l.rotulo
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <div>
                <div className="text-[14.5px] font-semibold">{l.rotulo}</div>
                <div className="text-[12.5px] text-muted-foreground">{l.taxa ? `${l.taxa} do contrato` : "Valor fixo"}</div>
              </div>
            </div>
            {comAto && (
              <>
                <div className="text-right text-[14.5px] font-medium tabular-nums">
                  {l.antecipa ? formatarBRL(l.antecipacao) : <span className="inline-block rounded-full bg-secondary px-2.5 py-[3px] text-[11.5px] font-normal text-muted-foreground">Sem antecipação</span>}
                </div>
                <div className="text-right text-[14.5px] font-medium tabular-nums">
                  {formatarBRL(l.repasse)}
                  {memoria && <div className="mt-1 text-[11.5px] font-normal text-muted-foreground">{l.antecipa ? `${formatarBRL(l.final)} − ${formatarBRL(l.antecipacao)}` : "Comissão integral"}</div>}
                </div>
              </>
            )}
            <div className={cn("text-right text-[15.5px] font-bold tabular-nums text-primary", !comAto && "col-start-2")}>
              {formatarBRL(l.final)}
              {memoria && <div className="mt-1 text-[11.5px] font-normal text-muted-foreground">{l.taxa ? `${l.taxa} × ${formatarBRL(contratoCentavos)}` : "Valor fixo da regra"}</div>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
