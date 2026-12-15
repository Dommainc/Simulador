import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PAPEIS } from "@/lib/comissoes/regras/papeis";
import { deRascunho, diaPagamentoValido, novaChave, type Rascunho, type RascunhoPapel } from "@/lib/comissoes/regras/rascunho";
import type { Regra } from "@/lib/comissoes/motor/tipos";
import type { Beneficiario } from "@/lib/comissoes/beneficiarios/repositorio";
import { PRC_LIGADA } from "@/lib/comissoes/sienge/prc";

/** Valor do seletor para "sem beneficiário fixo" (o Select não aceita vazio). */
const SEM_BENEFICIARIO = "__sem__";

type Props = {
  inicial: Rascunho;
  somenteLeitura: boolean;
  salvando: boolean;
  erroServidor: string | null;
  /** Beneficiários que podem ser vinculados a um papel (fixos ou cadastrados). */
  beneficiarios?: Beneficiario[];
  /** Exclui a regra salva (a confirmação fica a cargo de quem chama). */
  onExcluir?: (id: string) => void;
  excluindo?: boolean;
  onSalvar: (regra: Omit<Regra, "id"> & { id?: string }) => void;
  onCancelar: () => void;
};

const BASES = [
  { id: "venda", rotulo: "Valor de venda" },
  { id: "unidade", rotulo: "Valor de avaliação" },
  { id: "fixo", rotulo: "Valor fixo" },
] as const;

export function EditorRegra({ inicial, somenteLeitura, salvando, erroServidor, beneficiarios = [], onExcluir, excluindo = false, onSalvar, onCancelar }: Props) {
  const [r, setR] = useState<Rascunho>(inicial);
  const [erros, setErros] = useState<string[]>([]);

  useEffect(() => {
    setR(inicial);
    setErros([]);
  }, [inicial]);

  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setR((atual) => ({ ...atual, [k]: v }));
  const setPapel = (chave: string, mudanca: Partial<RascunhoPapel>) =>
    setR((atual) => ({ ...atual, papeis: atual.papeis.map((p) => (p.chave === chave ? { ...p, ...mudanca } : p)) }));

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const res = deRascunho(r);
    if (!res.ok) {
      setErros(res.erros);
      return;
    }
    setErros([]);
    onSalvar(res.regra);
  }

  const titulo = r.id ? r.nome || "Regra" : `Nova regra de ${r.tipo === "comissao" ? "comissão" : "prêmio"}`;
  const listaErros = erroServidor ? [...erros, erroServidor] : erros;

  return (
    <form onSubmit={salvar} className="flex flex-col gap-5 painel p-5" aria-label="Editor de regra">
      <h2 className="text-base font-semibold">{titulo}</h2>

      <fieldset disabled={somenteLeitura || salvando} className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="regra-nome">Nome</Label>
            <Input id="regra-nome" value={r.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: IMOB · até 5 vendas" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="regra-canal">Canal</Label>
            <Select value={r.canal} onValueChange={(v) => set("canal", v as Rascunho["canal"])} disabled={somenteLeitura}>
              <SelectTrigger id="regra-canal">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="imob">IMOB</SelectItem>
                <SelectItem value="house">HOUSE</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="regra-variante">Variante</Label>
            <Input id="regra-variante" value={r.variante} onChange={(e) => set("variante", e.target.value)} placeholder="Ex.: até 5 vendas" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="regra-emp">Empreendimento</Label>
            <Input id="regra-emp" value={r.empreendimento} onChange={(e) => set("empreendimento", e.target.value)} placeholder="Todos" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="regra-minimo">Mínimo Domma (R$)</Label>
            <Input
              id="regra-minimo"
              inputMode="decimal"
              value={r.dommaMinimo}
              onChange={(e) => set("dommaMinimo", e.target.value)}
              placeholder="Vazio = sem antecipação"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="regra-inicio">Vigência início</Label>
            <Input id="regra-inicio" type="date" value={r.inicio} onChange={(e) => set("inicio", e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="regra-fim">Vigência fim</Label>
            <Input id="regra-fim" type="date" value={r.fim} onChange={(e) => set("fim", e.target.value)} />
          </div>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Switch id="regra-ativa" checked={r.ativa} onCheckedChange={(v) => set("ativa", v)} disabled={somenteLeitura} />
            <Label htmlFor="regra-ativa">Regra ativa</Label>
          </div>
          {PRC_LIGADA && (
            <div className="flex items-center gap-3 sm:col-span-2">
              <Switch id="regra-sienge" checked={r.enviarSienge ?? false} onCheckedChange={(v) => set("enviarSienge", v)} disabled={somenteLeitura} />
              <Label htmlFor="regra-sienge">Enviar a PRC ao Sienge ao gerar a OS</Label>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="regra-dia-pagamento">Dia do pagamento (mês seguinte)</Label>
            <Input
              id="regra-dia-pagamento"
              inputMode="numeric"
              value={r.diaPagamento ?? ""}
              placeholder="Vazio = o dia geral (Configurações)"
              readOnly={somenteLeitura}
              aria-invalid={r.diaPagamento !== undefined && r.diaPagamento !== "" && diaPagamentoValido(r.diaPagamento ?? "") === null ? true : undefined}
              onChange={(e) => set("diaPagamento", e.target.value.replace(/\D/g, "").slice(0, 2))}
            />
            <p className="text-xs text-muted-foreground">Entre 1 e 28. Vale o dia do mês seguinte à venda.</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Papéis da regra</caption>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="p-2 font-medium">Papel</th>
                <th className="p-2 font-medium">Base</th>
                <th className="p-2 font-medium">Taxa (%) ou valor (R$)</th>
                <th className="p-2 font-medium">Beneficiário fixo</th>
                <th className="p-2 font-medium">Antecipação (%)</th>
                <th className="p-2 font-medium">Ordem</th>
                <th className="p-2">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {r.papeis.map((p) => (
                <tr key={p.chave} className="border-t">
                  <td className="p-2">
                    <Select value={p.papel} onValueChange={(v) => setPapel(p.chave, { papel: v })} disabled={somenteLeitura}>
                      <SelectTrigger aria-label="Papel" className="min-w-40">
                        <SelectValue placeholder="Escolha" />
                      </SelectTrigger>
                      <SelectContent>
                        {PAPEIS.map((x) => (
                          <SelectItem key={x.id} value={x.id}>
                            {x.rotulo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="p-2">
                    <Select value={p.base} onValueChange={(v) => setPapel(p.chave, { base: v as RascunhoPapel["base"] })} disabled={somenteLeitura}>
                      <SelectTrigger aria-label="Base" className="min-w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BASES.map((b) => (
                          <SelectItem key={b.id} value={b.id}>
                            {b.rotulo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="p-2">
                    {p.base === "fixo" ? (
                      <Input aria-label="Valor fixo em reais" inputMode="decimal" value={p.valorFixo} onChange={(e) => setPapel(p.chave, { valorFixo: e.target.value })} placeholder="0,00" />
                    ) : (
                      <Input aria-label="Taxa em %" inputMode="decimal" value={p.taxa} onChange={(e) => setPapel(p.chave, { taxa: e.target.value })} placeholder="0,0" />
                    )}
                  </td>
                  <td className="p-2">
                    <Select
                      value={p.beneficiarioId || SEM_BENEFICIARIO}
                      onValueChange={(v) => setPapel(p.chave, { beneficiarioId: v === SEM_BENEFICIARIO ? "" : v })}
                      disabled={somenteLeitura}
                    >
                      <SelectTrigger aria-label="Beneficiário fixo" className="min-w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={SEM_BENEFICIARIO}>Nenhum (vem do CV ou da OS)</SelectItem>
                        {beneficiarios
                          .filter((b) => b.ativo)
                          .map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              {b.nome}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="p-2">
                    <Input aria-label="Antecipação em %" inputMode="decimal" value={p.antecipacao} onChange={(e) => setPapel(p.chave, { antecipacao: e.target.value })} className="w-24" />
                  </td>
                  <td className="p-2">
                    <Input aria-label="Ordem da antecipação" inputMode="numeric" value={p.ordem} onChange={(e) => setPapel(p.chave, { ordem: e.target.value })} className="w-16" />
                  </td>
                  <td className="p-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11"
                      aria-label="Remover papel"
                      onClick={() => setR((a) => ({ ...a, papeis: a.papeis.filter((x) => x.chave !== p.chave) }))}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Button
          type="button"
          variant="outline"
          className="self-start border-dashed"
          onClick={() =>
            setR((a) => ({
              ...a,
              papeis: [...a.papeis, { chave: novaChave(), papel: "", base: "venda", taxa: "", valorFixo: "", antecipacao: "0", ordem: "0", beneficiarioId: "" }],
            }))
          }
        >
          <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Adicionar papel
        </Button>
      </fieldset>

      {listaErros.length > 0 && (
        <ul role="alert" className="list-disc rounded-lg bg-destructive/10 py-3 pl-8 pr-4 text-sm text-destructive">
          {listaErros.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
        {!somenteLeitura && r.id && onExcluir && (
          <Button type="button" variant="outline" className="mr-auto border-destructive/40 text-destructive hover:bg-destructive/10" disabled={excluindo || salvando} onClick={() => onExcluir(r.id!)}>
            <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" /> {excluindo ? "Excluindo…" : "Excluir regra"}
          </Button>
        )}
        <p className="mr-auto text-xs text-muted-foreground">
          {somenteLeitura ? "Só administradores podem alterar regras." : "Alterações valem para OS geradas a partir de agora. OS já emitidas não mudam."}
        </p>
        <Button type="button" variant="outline" onClick={onCancelar}>
          {somenteLeitura ? "Fechar" : "Cancelar"}
        </Button>
        {!somenteLeitura && (
          <Button type="submit" disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar regra"}
          </Button>
        )}
      </div>
    </form>
  );
}
