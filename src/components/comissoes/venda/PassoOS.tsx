import { lazy, Suspense } from "react";
import { ArrowLeft, Download, FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogoMotivo } from "@/components/comissoes/os/DialogoMotivo";
import { Campo, Cartao } from "@/components/comissoes/venda/Campo";
import type { useNovaVenda } from "@/lib/comissoes/os/useNovaVenda";

const PreviaOS = lazy(() => import("@/components/comissoes/os/PreviaOS"));

type Props = { v: ReturnType<typeof useNovaVenda>; onVoltar: () => void };

/** Passo 3: dados da SPE, prévia e gerar a OS. Os recebedores e os valores ficam no passo 2; o envio ao Sienge, no 4. */
export function PassoOS({ v, onVoltar }: Props) {
  const { f, set, origemDe, dados, pendencias, pendente, gerando, baixando, duplicada, setDuplicada, baixarPrevia, executarGeracao, iniciarGeracao } = v;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Button type="button" variant="outline" className="h-10" onClick={onVoltar}>
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" /> Voltar à regra e cálculo
        </Button>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[3_1_520px] flex-col gap-5">
          <Cartao titulo="Dados da SPE (rodapé)">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Campo id="os-razao" origem={origemDe("razaoSocial")} rotulo="Razão social" valor={f.razaoSocial} onChange={(x) => set("razaoSocial", x)} pendente={pendente("spe.razaoSocial")} />
              <Campo id="os-cnpj" origem={origemDe("cnpj")} rotulo="CNPJ" valor={f.cnpj} onChange={(x) => set("cnpj", x)} pendente={pendente("spe.cnpj")} />
              <Campo id="os-endereco" origem={origemDe("endereco")} rotulo="Endereço" valor={f.endereco} onChange={(x) => set("endereco", x)} pendente={pendente("spe.endereco")} className="sm:col-span-2" />
            </div>
          </Cartao>

        </div>

        <aside className="flex min-w-0 flex-[2_1_340px] flex-col gap-5 lg:sticky lg:top-6">
          <Cartao titulo="Prévia" acao={<span className="text-xs text-muted-foreground">Atualiza ao editar</span>}>
            {dados ? (
              <Suspense fallback={<div className="aspect-[210/297] w-full animate-pulse rounded-md bg-secondary" />}>
                <PreviaOS dados={dados} />
              </Suspense>
            ) : (
              <div className="flex aspect-[210/297] w-full items-center justify-center rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Escolha a regra para ver a prévia.</div>
            )}
          </Cartao>

          <Cartao titulo={pendencias.length === 0 ? "Pronta para gerar" : `${pendencias.length} ${pendencias.length === 1 ? "pendência" : "pendências"}`}>
            {pendencias.length > 0 && (
              <>
                <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-amber-800">
                  {pendencias.map((p) => (
                    <li key={p.campo}>{p.mensagem}</li>
                  ))}
                </ul>
                {pendencias.some((p) => p.campo.startsWith("beneficiarios.") || p.campo.startsWith("venda.")) && (
                  <p className="text-xs text-muted-foreground">Os dados da venda e dos beneficiários se corrigem no passo 2 (regra e cálculo).</p>
                )}
              </>
            )}
            <Button type="button" className="h-12 text-base" disabled={!dados || pendencias.length > 0 || gerando} onClick={() => iniciarGeracao()}>
              <FileCheck2 className="mr-2 h-5 w-5" aria-hidden="true" />
              {gerando ? "Gerando…" : "Gerar OS"}
            </Button>
            <Button type="button" variant="outline" className="h-11" disabled={!dados || baixando} onClick={baixarPrevia}>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              {baixando ? "Gerando…" : "Baixar prévia (sem número)"}
            </Button>
            <p className="text-xs text-muted-foreground">Gerar OS reserva o número, baixa o PDF e guarda tudo no histórico. A prévia não fica registrada.</p>
          </Cartao>
        </aside>
      </div>

      <DialogoMotivo
        aberto={duplicada !== null}
        titulo="Já existe OS para esta venda"
        descricao={
          <>
            A <strong>{duplicada?.numero}</strong> ({f.tipo === "premio" ? "prêmio" : "comissão"}) já foi gerada para esta venda em{" "}
            {duplicada ? new Date(duplicada.criado_em).toLocaleDateString("pt-BR") : ""}. Para gerar uma nova, a anterior será cancelada e continuará no histórico.
          </>
        }
        botao="Cancelar a anterior e gerar nova"
        ocupado={gerando}
        onFechar={() => setDuplicada(null)}
        onConfirmar={(motivo) => duplicada && executarGeracao({ id: duplicada.id, motivo })}
      />
    </div>
  );
}
