import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Beneficiarios } from "@/components/comissoes/venda/Beneficiarios";
import { Campo, Cartao } from "@/components/comissoes/venda/Campo";
import { ResultadoCalculo } from "@/components/comissoes/venda/ResultadoCalculo";
import { cn } from "@/lib/utils";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { centavosDe, centavosParaCampo, valorVendaCentavos, vendaEhCalculada } from "@/lib/comissoes/os/formulario";
import { motivoBloqueio, TEXTO_BLOQUEIO } from "@/lib/comissoes/os/passos";
import type { useNovaVenda } from "@/lib/comissoes/os/useNovaVenda";
import { formatarPct, resumoTaxas, totalTaxas } from "@/lib/comissoes/regras/regras";

type Props = { v: ReturnType<typeof useNovaVenda>; onContinuar: () => void };

/** Passo 2: dados da venda (vindos da simulação), regra aplicada, beneficiários e o cálculo ao vivo. */
export function PassoVenda({ v, onContinuar }: Props) {
  const { f, set, setF, regra, regraEfetiva, candidatas, escolhida, sugerida, carregando, origemDe, pendente, dados } = v;
  // Valor de venda (contrato): o da simulação; com valor de avaliação, avaliação − bônus; senão, o que foi digitado.
  const vendaCalculada = vendaEhCalculada(f);
  // Os dados da venda vêm da simulação, mas podem ser corrigidos aqui (nada vem do CV).
  const travada = false;
  const contratoCentavos = valorVendaCentavos(f);
  const bonusAcima = vendaCalculada && f.vendaPorSeries !== true && centavosDe(f.desconto) > centavosDe(f.valorUnidade);
  const atoCentavos = centavosDe(f.valorAto);
  const bloqueio = motivoBloqueio({ regra, contratoCentavos, atoCentavos });
  const atoAcima = contratoCentavos > 0 && atoCentavos > contratoCentavos;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Cartao titulo="Venda">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Campo id="os-imob" somenteLeitura={travada} origem={origemDe("imobiliaria")} rotulo="Imobiliária" valor={f.imobiliaria} onChange={(x) => set("imobiliaria", x)} pendente={pendente("venda.imobiliaria")} />
          <Campo id="os-emp" somenteLeitura={travada} origem={origemDe("empreendimento")} rotulo="Empreendimento" valor={f.empreendimento} onChange={(x) => set("empreendimento", x)} pendente={pendente("venda.empreendimento")} className="lg:col-span-2" />
          <Campo id="os-bloco" somenteLeitura={travada} origem={origemDe("bloco")} rotulo="Bloco" valor={f.bloco} onChange={(x) => set("bloco", x)} pendente={pendente("venda.bloco")} />
          <Campo id="os-unidade" somenteLeitura={travada} origem={origemDe("unidade")} rotulo="Unidade" valor={f.unidade} onChange={(x) => set("unidade", x)} pendente={pendente("venda.unidade")} />
          <Campo id="os-cliente" somenteLeitura={travada} origem={origemDe("cliente")} rotulo="Cliente" valor={f.cliente} onChange={(x) => set("cliente", x)} pendente={pendente("venda.cliente")} />
          <Campo id="os-corretor" somenteLeitura={travada} origem={origemDe("corretor")} rotulo="Corretor(a)" valor={f.corretor} onChange={(x) => set("corretor", x)} pendente={pendente("venda.corretor")} />
          <Campo
            id="os-data-venda"
            somenteLeitura={travada}
            origem={origemDe("dataVenda")}
            rotulo="Data da venda"
            tipo="date"
            valor={f.dataVenda}
            onChange={(x) => {
              set("dataVenda", x);
              set("regraId", "");
            }}
          />
          <Campo id="os-unid-valor" somenteLeitura={travada} origem={origemDe("valorUnidade")} rotulo="Valor de avaliação" dinheiro valor={f.valorUnidade} onChange={(x) => set("valorUnidade", x)} />
          <Campo id="os-desconto" somenteLeitura={travada} origem={origemDe("desconto")} rotulo="Bônus" dinheiro valor={f.desconto} onChange={(x) => set("desconto", x)} />
          <Campo
            id="os-venda"
            origem={vendaCalculada ? "calculado" : origemDe("valorVenda")}
            rotulo="Valor de venda"
            dinheiro
            somenteLeitura={vendaCalculada}
            valor={vendaCalculada ? centavosParaCampo(contratoCentavos) : f.valorVenda}
            onChange={(x) => set("valorVenda", x)}
            pendente={pendente("venda.valorVendaCentavos")}
          />
          <Campo id="os-ato" somenteLeitura={travada} origem={origemDe("valorAto")} rotulo="Valor do ato" dinheiro valor={f.valorAto} onChange={(x) => set("valorAto", x)} />
        </div>
        <p className="text-[12.5px] text-muted-foreground">
          O <strong>Valor de venda</strong> é o valor do contrato, base de cálculo das comissões. Vem da simulação; com o valor de avaliação preenchido, vira <strong>Valor de avaliação − Bônus</strong>.
          {!vendaCalculada && " Sem o Valor de avaliação, vale o Valor de venda digitado."}
        </p>
        {bonusAcima && (
          <p role="alert" className="text-[12.5px] font-medium text-[#B42318]">
            O bônus não pode ser maior que o valor de avaliação ({formatarBRL(centavosDe(f.valorUnidade))}).
          </p>
        )}
        {atoAcima && (
          <p role="alert" className="text-[12.5px] font-medium text-[#B42318]">
            O ato não pode ser maior que o valor do contrato ({formatarBRL(contratoCentavos)}).
          </p>
        )}
      </Cartao>

      <Cartao titulo="Regra aplicada">
        {carregando ? (
          <p className="text-sm text-muted-foreground">Carregando regras…</p>
        ) : candidatas.length === 0 ? (
          <p className="text-sm text-amber-800">Não há regra de {f.tipo === "comissao" ? "comissão" : "prêmio"} vigente para esta data. Cadastre uma na tela de regras.</p>
        ) : (
          <div className="flex flex-col gap-2.5">
            <div id="os-regra-rotulo" className={cn("text-sm font-medium leading-none", !regra && "text-amber-800")}>
              Regra {candidatas.length > 1 ? "(escolha a variante)" : ""}
            </div>
            <div role="radiogroup" aria-labelledby="os-regra-rotulo" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {candidatas.map((r) => {
                const on = r.id === regra?.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    title={resumoTaxas(r)}
                    onClick={() => setF((a) => ({ ...a, regraId: r.id, canal: r.canal }))}
                    className={cn(
                      "flex min-h-[64px] cursor-pointer flex-col items-start justify-center gap-1 rounded-xl border-[1.5px] px-3.5 py-2.5 text-left transition-colors",
                      on ? "border-primary bg-[#F5F9FE] shadow-[0_0_0_4px_rgba(3,99,175,.10)]" : !regra ? "border-amber-400 bg-amber-50/40 hover:border-amber-500" : "border-[#DCE4EE] bg-white hover:border-[#C9D5E4]",
                    )}
                  >
                    <span className={cn("text-[13.5px] font-semibold leading-snug", on ? "text-primary" : "text-[#1F2A3C]")}>
                      {r.canal.toUpperCase()} · {r.variante ?? r.nome}
                    </span>
                    <span className="font-mono text-[12px] text-muted-foreground">Total {formatarPct(totalTaxas(r))}</span>
                  </button>
                );
              })}
            </div>
            {sugerida && regra?.id === sugerida.id && !escolhida && (
              <p className="text-[12.5px] text-muted-foreground">Sugerida pela imobiliária da venda ({f.imobiliaria}). Clique em outra regra se precisar trocar.</p>
            )}
          </div>
        )}
        {dados && (
          <div className="flex flex-wrap gap-6 border-t pt-4">
            <div>
              <p className="text-sm text-muted-foreground">
                {dados.tipo === "premio" ? "Prêmio" : "Comissão"} {dados.principal.rotulo.toLowerCase()}
              </p>
              <p className="font-display text-2xl font-semibold text-navy">{formatarBRL(dados.principal.valorCentavos)}</p>
              {dados.valoresDoCV && dados.principal.valorCentavos !== dados.principal.valorRegraCentavos && (
                <p className="text-xs text-muted-foreground">regra Domma: {formatarBRL(dados.principal.valorRegraCentavos)}</p>
              )}
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total de comissões</p>
              <p className="font-display text-2xl font-semibold text-primary">{formatarBRL(dados.totalCentavos)}</p>
            </div>
          </div>
        )}
      </Cartao>

      <Beneficiarios v={v} />

      {dados && regraEfetiva && contratoCentavos > 0 && !atoAcima ? (
        <ResultadoCalculo dados={dados} regra={regraEfetiva} contratoCentavos={contratoCentavos} atoCentavos={atoCentavos} />
      ) : (
        <div className="flex min-h-[200px] flex-col items-center justify-center gap-2.5 rounded-[18px] border-[1.5px] border-dashed border-[#C9D6E6] bg-white/65 px-6 py-10 text-center">
          <h3 className="text-[17px] font-semibold">{atoAcima ? "Revise o valor do ato" : "Informe os valores da venda"}</h3>
          <p className="max-w-[380px] text-sm leading-relaxed text-muted-foreground">
            {atoAcima ? "O ato está acima do valor do contrato. Ajuste os valores para ver a distribuição." : "Preencha o valor de venda e escolha a regra. A distribuição aparece aqui na hora."}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border bg-card py-[18px] pl-6 pr-5">
        <div>
          <div className="text-[14.5px] font-semibold">Pronto para emitir</div>
          <div className="text-[13px] text-muted-foreground">{bloqueio ? TEXTO_BLOQUEIO[bloqueio] : "Siga para a ordem de serviço com os dados desta venda."}</div>
        </div>
        <Button type="button" className="h-12 gap-2.5 rounded-xl px-5 text-[15px]" disabled={bloqueio !== null} onClick={onContinuar}>
          Continuar para a OS <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
