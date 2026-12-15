import { Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DialogoBeneficiario } from "@/components/comissoes/os/DialogoBeneficiario";
import { EtiquetaOrigem } from "@/components/comissoes/os/EtiquetaOrigem";
import { Cartao } from "@/components/comissoes/venda/Campo";
import { cn } from "@/lib/utils";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { centavosDe, centavosParaCampo, mascaraDinheiro } from "@/lib/comissoes/os/formulario";
import type { useNovaVenda } from "@/lib/comissoes/os/useNovaVenda";
import { rotuloPapel } from "@/lib/comissoes/regras/papeis";

type Props = { v: ReturnType<typeof useNovaVenda> };

/** Quem recebe cada comissão: dados de pagamento e o valor, que pode ser alterado à mão (o da regra fica como referência). */
export function Beneficiarios({ v }: Props) {
  const {
    ajustesQ, dados, pendente, blocos, itens, excluidos, editando, salvarPessoa,
    setEditando, aplicarPessoa, aplicarBeneficiarioCadastrado, beneficiariosCadastrados, incluirPapel, excluirPapel, restaurarPapel, adicionarPessoa, removerPessoa, editarValor, restaurarValor,
  } = v;

  return (
    <>
      <Cartao titulo="Beneficiários">
        {itens.length === 0 && <p className="text-sm text-muted-foreground">Os beneficiários aparecem quando a regra e o valor da venda estiverem preenchidos.</p>}
        {itens.length > 0 && (
          <p className="text-[12.5px] text-muted-foreground">
            O valor de cada comissão vem da regra. Se precisar, altere direto no campo; o valor da regra fica ao lado como referência e dá para restaurar.
          </p>
        )}
        {dados && dados.semComissaoNoCV.length > 0 && (
          <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            <p className="mb-2 font-medium text-foreground">Sem comissão nesta reserva no CV</p>
            <ul className="flex flex-col gap-2">
              {dados.semComissaoNoCV.map((x) => (
                <li key={x.papel} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {x.rotulo} (pela regra Domma seria {formatarBRL(x.valorRegraCentavos)})
                  </span>
                  <Button type="button" variant="outline" size="sm" className="h-9" aria-label={`Incluir ${x.rotulo} mesmo assim`} onClick={() => incluirPapel(x.papel)}>
                    Incluir mesmo assim
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {excluidos.length > 0 && (
          <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            <p className="mb-2 font-medium text-foreground">Removidos desta OS</p>
            <ul className="flex flex-col gap-2">
              {excluidos.map((papel) => (
                <li key={papel} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{rotuloPapel(papel)} não entra no cálculo nem no PDF</span>
                  <Button type="button" variant="outline" size="sm" className="h-9" aria-label={`Desfazer a remoção de ${rotuloPapel(papel)}`} onClick={() => restaurarPapel(papel)}>
                    Desfazer
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul className="flex flex-col gap-3">
          {itens.map(({ b, i, indice, principal }) => {
            const faltando = !principal && pendente(`beneficiarios.${i}`);
            const pagamento = b.pix.valor ? `Pix ${b.pix.valor}` : [b.banco.valor, b.agencia.valor && `Ag ${b.agencia.valor}`, b.conta.valor && `CC ${b.conta.valor}`].filter(Boolean).join(" · ");
            const origemPagamento = b.pix.valor ? b.pix.origem : b.conta.origem;
            const quantosNoPapel = blocos.filter((x) => x.b.papel === b.papel).length;
            const nomeParaRotulo = `${b.rotulo} ${b.nome.valor}`.trim();
            return (
              <li key={`${b.papel}-${indice}`} className={cn("flex flex-wrap items-center gap-3 rounded-lg border p-3", faltando && "border-amber-500 bg-amber-50")}>
                <div className="min-w-0 flex-[1_1_200px]">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {b.nome.valor || <span className="text-amber-800">Sem nome</span>}
                    {b.nome.valor && <EtiquetaOrigem origem={b.nome.origem} />}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {b.rotulo} · {b.tipoValor.toLowerCase()}
                    {principal ? " · destinatário da OS" : ""}
                  </p>
                  {!b.nome.valor && beneficiariosCadastrados.length > 0 && (
                    <Select value="" onValueChange={(id) => aplicarBeneficiarioCadastrado(b.papel, indice, id)}>
                      <SelectTrigger aria-label={`Escolher ${b.rotulo} na base de beneficiários`} className="mt-2 h-9 max-w-xs text-xs">
                        <SelectValue placeholder="Escolher na base de beneficiários" />
                      </SelectTrigger>
                      <SelectContent>
                        {beneficiariosCadastrados.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.nome}
                            {c.documento ? ` (${c.documento})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <div className="min-w-0 flex-[1_1_200px] text-sm">
                  {pagamento ? (
                    <span className="text-muted-foreground">
                      {pagamento} <EtiquetaOrigem origem={origemPagamento} />
                    </span>
                  ) : principal ? (
                    <span className="text-muted-foreground">Dados de pagamento não informados</span>
                  ) : (
                    <span className="font-medium text-amber-800">Sem dados de pagamento</span>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <div className="relative">
                    <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      R$
                    </span>
                    <Input
                      inputMode="numeric"
                      autoComplete="off"
                      aria-label={`Valor da comissão de ${nomeParaRotulo}`}
                      value={centavosParaCampo(b.valorCentavos)}
                      onChange={(e) => editarValor(b.papel, indice, centavosDe(mascaraDinheiro(e.target.value)))}
                      className={cn("h-11 w-36 pl-9 text-right font-display text-base font-semibold tabular-nums", b.editado && "border-primary bg-[#F5F9FE]")}
                    />
                  </div>
                  {b.valorCentavos !== b.valorRegraCentavos && (b.editado || dados?.valoresDoCV) && <p className="text-xs text-muted-foreground">regra Domma: {formatarBRL(b.valorRegraCentavos)}</p>}
                  {b.editado && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                      aria-label={`Restaurar o valor de ${nomeParaRotulo}`}
                      onClick={() => restaurarValor(b.papel, indice)}
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" /> Restaurar valor
                    </button>
                  )}
                </div>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant={faltando ? "default" : "outline"}
                    className="h-11"
                    aria-label={`Editar ${nomeParaRotulo}`}
                    onClick={() => setEditando({ papel: b.papel, indice, titulo: `${b.rotulo}${b.nome.valor ? ` · ${b.nome.valor}` : ""}`, pessoa: b })}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    <span className="ml-1">{faltando || (principal && !pagamento) ? "Preencher" : "Editar"}</span>
                  </Button>
                  {!principal && (
                    <>
                      <Button type="button" variant="ghost" size="icon" className="h-11 w-11" aria-label={`Adicionar outra pessoa como ${b.rotulo}`} onClick={() => adicionarPessoa(b.papel)}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      {/* Com mais de uma pessoa no papel, tira só esta; sendo a única, tira o papel inteiro da OS. */}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-muted-foreground hover:text-destructive"
                        aria-label={`Remover ${nomeParaRotulo}`}
                        title={quantosNoPapel > 1 ? "Remover esta pessoa" : "Tirar esta comissão da OS"}
                        onClick={() => (quantosNoPapel > 1 ? removerPessoa(b.papel, indice) : excluirPapel(b.papel))}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Cartao>

      <DialogoBeneficiario
        aberto={editando !== null}
        titulo={editando?.titulo ?? ""}
        pessoa={editando?.pessoa ?? null}
        ajustes={ajustesQ.data ?? []}
        salvando={salvarPessoa.isPending}
        onFechar={() => setEditando(null)}
        onSalvar={(valores) => {
          if (!editando) return;
          aplicarPessoa(editando.papel, editando.indice, valores);
          salvarPessoa.mutate({ valores });
          setEditando(null);
        }}
      />
    </>
  );
}
