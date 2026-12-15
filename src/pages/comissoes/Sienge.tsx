import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { BotaoSincronizar } from "@/components/comissoes/config/BotaoSincronizar";
import { CLASSE_SELECT } from "@/components/comissoes/config/FormularioParametros";
import { lerCatalogos, sincronizarCatalogos, sincronizarEmpreendimentosCV } from "@/lib/comissoes/sienge/sincronizar";
import { normalizar } from "@/lib/comissoes/os/chave";
import { lerCodigo } from "@/lib/comissoes/cienge/codigos";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";
import {
  CHAVES_SIENGE,
  excluirEmpreendimentoSienge,
  lerPadroes,
  listarEmpreendimentosSienge,
  salvarEmpreendimentoSienge,
  salvarPadroes,
  type EmpreendimentoSienge,
  type PadroesSienge,
} from "@/lib/comissoes/cienge/repositorio";

const ROTULO_PADRAO: Record<keyof typeof CHAVES_SIENGE, { rotulo: string; ajuda: string }> = {
  empresaMAD: { rotulo: "Empresa MAD", ajuda: "Código da MAD no Sienge: paga as comissões do canal house." },
  documentoNF: { rotulo: "Documento NF", ajuda: "Código do documento “NF” dos títulos definitivos, criados em lote depois da PRC." },
  documentoPRC: { rotulo: "Documento PRC", ajuda: "Código do documento “PRC” (previsão de comissão), criada ao confirmar o envio da OS ao Sienge." },
  indexadorReal: { rotulo: "Indexador Real", ajuda: "Código do indexador “Real”." },
  planoComissao: { rotulo: "Plano financeiro “Comissão de venda”", ajuda: "Código do plano financeiro dos títulos de comissão." },
};

/** Qual lista do Sienge alimenta cada padrão (a empresa MAD vem da aba Empresas). */
const CATALOGO_DO_CAMPO: Partial<Record<keyof typeof CHAVES_SIENGE, "documentos" | "indexadores" | "planos">> = { documentoNF: "documentos", documentoPRC: "documentos", indexadorReal: "indexadores", planoComissao: "planos" };

type FormEmp = { nome: string; empresaSpe: string; buildingId: string; departmentId: string; resourceItem: string; centroCustoId: string };
const FORM_VAZIO: FormEmp = { nome: "", empresaSpe: "", buildingId: "", departmentId: "", resourceItem: "", centroCustoId: "" };

const txt = (n: number | null) => (n === null || n === undefined ? "" : String(n));

/** Padrões do Sienge: empresa MAD, documento NF, indexador Real e plano financeiro. */
export function SecaoPadroesSienge() {
  const { configurar: admin } = useAcessoComissoes();
  const qc = useQueryClient();
  const padroesQ = useQuery({ queryKey: ["sienge-padroes"], queryFn: lerPadroes });
  const catalogosQ = useQuery({ queryKey: ["sienge-catalogos"], queryFn: lerCatalogos });

  const [padroes, setPadroes] = useState<Partial<PadroesSienge>>({});
  const [padroesCarregados, setPadroesCarregados] = useState(false);
  if (padroesQ.data && !padroesCarregados) {
    setPadroes(padroesQ.data);
    setPadroesCarregados(true);
  }

  const padroesInvalidos = (["empresaMAD", "indexadorReal"] as const).filter((c) => Number.isNaN(lerCodigo(padroes[c] ?? "", c === "indexadorReal" ? 0 : 1)));

  const salvarPad = useMutation({
    mutationFn: () => salvarPadroes({ empresaMAD: padroes.empresaMAD ?? "", documentoNF: padroes.documentoNF ?? "", documentoPRC: padroes.documentoPRC ?? "", indexadorReal: padroes.indexadorReal ?? "", planoComissao: padroes.planoComissao ?? "" }),
    onSuccess: () => {
      toast.success("Padrões do Sienge salvos.");
      qc.invalidateQueries({ queryKey: ["sienge-padroes"] });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });

  return (
    <section className="flex flex-col gap-4 painel p-5" aria-label="Padrões">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Padrões</h2>
          <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">Sincronize as listas do Sienge para escolher NF, Real e o plano financeiro em vez de digitar o código.</p>
        </div>
        <BotaoSincronizar rotulo="Sincronizar listas do Sienge" chave="catalogos" origem="Sienge" executar={() => sincronizarCatalogos()} invalidar={[["sienge-catalogos"]]} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {(Object.keys(ROTULO_PADRAO) as (keyof typeof CHAVES_SIENGE)[]).map((campo) => (
          <div key={campo} className="flex flex-col gap-1.5">
            <Label htmlFor={`pad-${campo}`}>{ROTULO_PADRAO[campo].rotulo}</Label>
            {(() => {
              // Depois de sincronizar as listas do Sienge, NF, Real e o plano são escolhidos numa lista, sem digitar o código.
              const lista = CATALOGO_DO_CAMPO[campo] ? (catalogosQ.data?.[CATALOGO_DO_CAMPO[campo]!] ?? []) : [];
              const atual = padroes[campo] ?? "";
              if (lista.length > 0) {
                return (
                  <select id={`pad-${campo}`} className={CLASSE_SELECT} value={atual} disabled={!admin} onChange={(e) => setPadroes({ ...padroes, [campo]: e.target.value })}>
                    <option value="">Escolha…</option>
                    {atual && !lista.some((i) => i.codigo === atual) && <option value={atual}>{atual} (fora da lista)</option>}
                    {lista.map((i) => (
                      <option key={i.codigo} value={i.codigo}>
                        {i.codigo} · {i.nome}
                      </option>
                    ))}
                  </select>
                );
              }
              return (
                <Input
                  id={`pad-${campo}`}
                  value={atual}
                  readOnly={!admin}
                  inputMode={campo === "documentoNF" || campo === "documentoPRC" || campo === "planoComissao" ? undefined : "numeric"}
                  aria-invalid={padroesInvalidos.includes(campo as "empresaMAD" | "indexadorReal") || undefined}
                  onChange={(e) => setPadroes({ ...padroes, [campo]: e.target.value })}
                />
              );
            })()}
            <p className="text-sm text-muted-foreground">{ROTULO_PADRAO[campo].ajuda}</p>
          </div>
        ))}
      </div>
      {padroesInvalidos.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          A empresa MAD deve ser um número maior que zero. O indexador deve ser um número inteiro (0 é válido).
        </p>
      )}
      {admin && (
        <Button type="button" className="self-start" onClick={() => salvarPad.mutate()} disabled={salvarPad.isPending || padroesInvalidos.length > 0}>
          {salvarPad.isPending ? "Salvando…" : "Salvar padrões"}
        </Button>
      )}
    </section>
  );
}

/** Por empreendimento: SPE que paga o canal imob, obra, departamento, item de orçamento e centro de custo. */
export function SecaoEmpreendimentosSienge() {
  const { configurar: admin } = useAcessoComissoes();
  const qc = useQueryClient();
  const empsQ = useQuery({ queryKey: ["sienge-empreendimentos"], queryFn: listarEmpreendimentosSienge });

  const [form, setForm] = useState<FormEmp>(FORM_VAZIO);
  const [editandoChave, setEditandoChave] = useState<string | null>(null);

  const chave = normalizar(form.nome);
  const numeros = [form.empresaSpe, form.buildingId, form.departmentId, form.resourceItem, form.centroCustoId].map(lerCodigo);
  const formInvalido = !chave || numeros.some((n) => Number.isNaN(n));

  const salvarEmp = useMutation({
    mutationFn: () => {
      const [empresa_spe, building_id, department_id, resource_item, centro_custo_id] = numeros as (number | null)[];
      return salvarEmpreendimentoSienge({ empreendimento_chave: editandoChave ?? chave, empresa_spe, building_id, department_id, resource_item, centro_custo_id });
    },
    onSuccess: () => {
      toast.success("Empreendimento salvo.");
      setForm(FORM_VAZIO);
      setEditandoChave(null);
      qc.invalidateQueries({ queryKey: ["sienge-empreendimentos"] });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });

  const excluir = useMutation({
    mutationFn: (c: string) => excluirEmpreendimentoSienge(c),
    onSuccess: () => {
      toast.success("Empreendimento removido.");
      qc.invalidateQueries({ queryKey: ["sienge-empreendimentos"] });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });

  function editar(e: EmpreendimentoSienge) {
    setEditandoChave(e.empreendimento_chave);
    setForm({ nome: e.empreendimento_chave, empresaSpe: txt(e.empresa_spe), buildingId: txt(e.building_id), departmentId: txt(e.department_id), resourceItem: txt(e.resource_item), centroCustoId: txt(e.centro_custo_id) });
  }

  const camposEmp: [keyof FormEmp, string, string][] = [
    ["empresaSpe", "Código da SPE", "Empresa que paga o canal imob."],
    ["buildingId", "Obra", "Apropriação da despesa."],
    ["departmentId", "Departamento", "Apropriação da despesa."],
    ["resourceItem", "Item de orçamento", "Apropriação da despesa."],
    ["centroCustoId", "Centro de custo", "Centro de custo dos títulos do empreendimento."],
  ];

  return (
    <section className="flex flex-col gap-4 painel p-5" aria-label="Empreendimentos">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Empreendimentos</h2>
          <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">Sincronize com o CV para trazer os empreendimentos já cadastrados lá e só preencher a SPE, a obra e o centro de custo de cada um.</p>
        </div>
        <BotaoSincronizar rotulo="Sincronizar com o CV" chave="empreendimentos-cv" origem="CV" executar={() => sincronizarEmpreendimentosCV()} invalidar={[["sienge-empreendimentos"]]} />
      </div>

      {admin && (
        <div className="flex flex-col gap-3 rounded-lg border bg-secondary/40 p-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="emp-nome">Nome do empreendimento</Label>
            <Input id="emp-nome" value={form.nome} readOnly={editandoChave !== null} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Liv Primavera" />
            <p className="text-sm text-muted-foreground">{chave ? `Chave: ${editandoChave ?? chave} (a mesma usada nas regras).` : "Escreva o nome como aparece na venda."}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {camposEmp.map(([campo, rotulo, ajuda]) => (
              <div key={campo} className="flex flex-col gap-1.5">
                <Label htmlFor={`emp-${campo}`}>{rotulo}</Label>
                <Input id={`emp-${campo}`} inputMode="numeric" value={form[campo]} onChange={(e) => setForm({ ...form, [campo]: e.target.value })} aria-invalid={Number.isNaN(lerCodigo(form[campo])) || undefined} />
                <p className="text-xs text-muted-foreground">{ajuda}</p>
              </div>
            ))}
          </div>
          {numeros.some((n) => Number.isNaN(n)) && (
            <p role="alert" className="text-sm text-destructive">
              Os códigos devem ser números inteiros maiores que zero (ou ficar em branco).
            </p>
          )}
          <div className="flex gap-2">
            <Button type="button" onClick={() => salvarEmp.mutate()} disabled={salvarEmp.isPending || formInvalido}>
              {salvarEmp.isPending ? "Salvando…" : editandoChave ? "Salvar alterações" : "Adicionar empreendimento"}
            </Button>
            {editandoChave && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditandoChave(null);
                  setForm(FORM_VAZIO);
                }}
              >
                Cancelar
              </Button>
            )}
          </div>
        </div>
      )}

      {empsQ.isError && (
        <p role="alert" className="text-sm text-destructive">
          Não consegui carregar os empreendimentos: {mensagemDeErro(empsQ.error)}
        </p>
      )}
      {!empsQ.isLoading && (empsQ.data ?? []).length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Nenhum empreendimento cadastrado ainda.</p>}

      {(empsQ.data ?? []).length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Empreendimento</th>
                <th className="py-2 pr-3 font-medium">SPE</th>
                <th className="py-2 pr-3 font-medium">Obra</th>
                <th className="py-2 pr-3 font-medium">Depto.</th>
                <th className="py-2 pr-3 font-medium">Item orç.</th>
                <th className="py-2 pr-3 font-medium">Centro de custo</th>
                {admin && <th className="py-2 font-medium" />}
              </tr>
            </thead>
            <tbody>
              {(empsQ.data ?? []).map((e) => (
                <tr key={e.empreendimento_chave} className="border-b last:border-0">
                  <td className="py-2.5 pr-3 font-medium">{e.empreendimento_chave}</td>
                  {[e.empresa_spe, e.building_id, e.department_id, e.resource_item, e.centro_custo_id].map((n, i) => (
                    <td key={i} className="py-2.5 pr-3 text-muted-foreground">
                      {n ?? "—"}
                    </td>
                  ))}
                  {admin && (
                    <td className="flex justify-end gap-2 py-1.5">
                      <Button type="button" variant="outline" size="sm" aria-label={`Editar ${e.empreendimento_chave}`} onClick={() => editar(e)}>
                        Editar
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Remover ${e.empreendimento_chave}`}
                        onClick={() => {
                          if (window.confirm(`Remover os códigos de ${e.empreendimento_chave}? Só apaga o cadastro aqui, nada no Sienge.`)) excluir.mutate(e.empreendimento_chave);
                        }}
                      >
                        Remover
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Página antiga (/sienge): as duas seções juntas. A tela nova é a aba Comissões do painel administrativo. */
export default function Sienge() {
  const { configurar: admin } = useAcessoComissoes();
  return (
    <div className="flex flex-col gap-6 p-6 md:p-8">
      <header>
        <p className="text-sm text-muted-foreground">Cadastros</p>
        <h1 className="mt-0.5 text-[28px] font-bold leading-tight tracking-[-0.02em] text-foreground">Códigos do Sienge</h1>
        <p className="mt-1 max-w-[68ch] text-sm text-muted-foreground">
          Códigos do Sienge (CIENG) para montar o envio de comissões e títulos. Esta tela só guarda os códigos: nada é enviado nem criado no Sienge. O código de cada credor fica no cadastro de beneficiários.
        </p>
      </header>
      {!admin && <p className="rounded-lg border bg-secondary px-4 py-3 text-sm text-muted-foreground">Só administradores editam os códigos do Sienge. Você pode consultar.</p>}
      <SecaoPadroesSienge />
      <SecaoEmpreendimentosSienge />
    </div>
  );
}
