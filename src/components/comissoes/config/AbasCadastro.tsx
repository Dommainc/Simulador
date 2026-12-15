import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { lerCodigo } from "@/lib/comissoes/cienge/codigos";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";
import {
  excluirCentroCustoSienge,
  excluirEmpresaSienge,
  listarCentrosCustoSienge,
  listarEmpresasSienge,
  salvarCentroCustoSienge,
  salvarEmpresaSienge,
  type CentroCustoSienge,
  type EmpresaSienge,
} from "@/lib/comissoes/config/repositorio";
import { sincronizarCentrosCusto, sincronizarEmpresas } from "@/lib/comissoes/sienge/sincronizar";
import { SecaoEmpreendimentosSienge } from "@/pages/comissoes/Sienge";
import { BotaoSincronizar } from "./BotaoSincronizar";
import { CLASSE_SELECT } from "./FormularioParametros";

const ROTULO_TIPO_EMPRESA: Record<EmpresaSienge["tipo"], string> = { mad: "MAD", spe: "SPE" };

type FormEmpresa = { codigo: string; nome: string; cnpj: string; tipo: EmpresaSienge["tipo"] };
const EMPRESA_VAZIA: FormEmpresa = { codigo: "", nome: "", cnpj: "", tipo: "spe" };

/** Cadastro local das empresas do Sienge: a MAD e cada SPE, com código, nome e CNPJ. */
export function AbaEmpresas() {
  const { configurar: admin } = useAcessoComissoes();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["sienge-empresas"], queryFn: listarEmpresasSienge });
  const [form, setForm] = useState<FormEmpresa>(EMPRESA_VAZIA);
  const [editando, setEditando] = useState(false);

  const codigo = lerCodigo(form.codigo);
  const invalido = codigo === null || Number.isNaN(codigo) || form.nome.trim() === "";

  const salvar = useMutation({
    mutationFn: () => salvarEmpresaSienge({ codigo: codigo as number, nome: form.nome.trim(), cnpj: form.cnpj.trim() || null, tipo: form.tipo }),
    onSuccess: () => {
      toast.success("Empresa salva.");
      setForm(EMPRESA_VAZIA);
      setEditando(false);
      qc.invalidateQueries({ queryKey: ["sienge-empresas"] });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });
  const excluir = useMutation({
    mutationFn: (c: number) => excluirEmpresaSienge(c),
    onSuccess: () => {
      toast.success("Empresa removida.");
      qc.invalidateQueries({ queryKey: ["sienge-empresas"] });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });

  return (
    <section className="flex flex-col gap-4 painel p-5" aria-label="Empresas">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Empresas</h2>
          <p className="mt-1 max-w-[68ch] text-sm text-muted-foreground">A MAD (paga o canal house) e as SPEs (pagam o canal imob). A sincronização só lê o Sienge: nada é criado nem alterado lá.</p>
        </div>
        <BotaoSincronizar rotulo="Sincronizar com o Sienge" chave="empresas" origem="Sienge" executar={() => sincronizarEmpresas()} invalidar={[["sienge-empresas"]]} />
      </div>

      {admin && (
        <div className="flex flex-col gap-3 rounded-lg border bg-secondary/40 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="empresa-codigo">Código no Sienge</Label>
              <Input id="empresa-codigo" inputMode="numeric" value={form.codigo} readOnly={editando} aria-invalid={(codigo !== null && Number.isNaN(codigo)) || undefined} onChange={(e) => setForm({ ...form, codigo: e.target.value })} />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="empresa-nome">Nome da empresa</Label>
              <Input id="empresa-nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="empresa-tipo">Tipo</Label>
              <select id="empresa-tipo" className={CLASSE_SELECT} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as EmpresaSienge["tipo"] })}>
                <option value="spe">SPE</option>
                <option value="mad">MAD</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="empresa-cnpj">CNPJ</Label>
              <Input id="empresa-cnpj" value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} />
            </div>
          </div>
          {codigo !== null && Number.isNaN(codigo) && (
            <p role="alert" className="text-sm text-destructive">
              O código deve ser um número inteiro maior que zero.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={invalido || salvar.isPending} onClick={() => salvar.mutate()}>
              {salvar.isPending ? "Salvando…" : editando ? "Salvar alterações" : "Adicionar empresa"}
            </Button>
            {editando && (
              <Button type="button" variant="outline" onClick={() => (setForm(EMPRESA_VAZIA), setEditando(false))}>
                Cancelar
              </Button>
            )}
          </div>
        </div>
      )}

      {q.isError && (
        <p role="alert" className="text-sm text-destructive">
          Não consegui carregar as empresas: {mensagemDeErro(q.error)}
        </p>
      )}
      {!q.isLoading && !q.isError && (q.data ?? []).length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma empresa cadastrada ainda.</p>}
      {(q.data ?? []).length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Código</th>
                <th className="py-2 pr-3 font-medium">Nome</th>
                <th className="py-2 pr-3 font-medium">Tipo</th>
                <th className="py-2 pr-3 font-medium">CNPJ</th>
                {admin && <th className="py-2 font-medium" />}
              </tr>
            </thead>
            <tbody>
              {(q.data ?? []).map((e) => (
                <tr key={e.codigo} className="border-b last:border-0">
                  <td className="py-2.5 pr-3 font-medium">{e.codigo}</td>
                  <td className="py-2.5 pr-3">{e.nome}</td>
                  <td className="py-2.5 pr-3 text-muted-foreground">{ROTULO_TIPO_EMPRESA[e.tipo] ?? e.tipo}</td>
                  <td className="py-2.5 pr-3 text-muted-foreground">{e.cnpj ?? "—"}</td>
                  {admin && (
                    <td className="flex justify-end gap-2 py-1.5">
                      <Button type="button" variant="outline" size="sm" aria-label={`Editar ${e.nome}`} onClick={() => (setForm({ codigo: String(e.codigo), nome: e.nome, cnpj: e.cnpj ?? "", tipo: e.tipo }), setEditando(true))}>
                        Editar
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Remover ${e.nome}`}
                        onClick={() => window.confirm(`Remover ${e.nome}? Só apaga o cadastro aqui, nada no Sienge.`) && excluir.mutate(e.codigo)}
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

type FormCentro = { codigo: string; nome: string; empresa: string };
const CENTRO_VAZIO: FormCentro = { codigo: "", nome: "", empresa: "" };

/** Catálogo de centros de custo por empresa e, abaixo, o vínculo de cada empreendimento (SPE, obra, departamento, item, centro de custo). */
export function AbaCentrosCusto() {
  const { configurar: admin } = useAcessoComissoes();
  const qc = useQueryClient();
  const empresasQ = useQuery({ queryKey: ["sienge-empresas"], queryFn: listarEmpresasSienge });
  const centrosQ = useQuery({ queryKey: ["sienge-centros-custo"], queryFn: listarCentrosCustoSienge });
  const [form, setForm] = useState<FormCentro>(CENTRO_VAZIO);
  const [editando, setEditando] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);

  /** Ao clicar em Editar, leva o foco e a rolagem ao formulário, que fica no topo da lista e pode estar fora da tela. */
  function editarCentro(c: CentroCustoSienge) {
    setForm({ codigo: String(c.codigo), nome: c.nome, empresa: c.empresa_codigo === null ? "" : String(c.empresa_codigo) });
    setEditando(true);
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      nomeRef.current?.focus();
      nomeRef.current?.select();
    });
  }

  const codigo = lerCodigo(form.codigo);
  const invalido = codigo === null || Number.isNaN(codigo) || form.nome.trim() === "";
  const nomeDaEmpresa = (c: number | null) => (c === null ? "—" : ((empresasQ.data ?? []).find((e) => e.codigo === c)?.nome ?? `Empresa ${c}`));

  const salvar = useMutation({
    mutationFn: () => salvarCentroCustoSienge({ codigo: codigo as number, nome: form.nome.trim(), empresa_codigo: form.empresa ? Number(form.empresa) : null } as CentroCustoSienge),
    onSuccess: () => {
      toast.success("Centro de custo salvo.");
      setForm(CENTRO_VAZIO);
      setEditando(false);
      qc.invalidateQueries({ queryKey: ["sienge-centros-custo"] });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });
  const excluir = useMutation({
    mutationFn: (c: number) => excluirCentroCustoSienge(c),
    onSuccess: () => {
      toast.success("Centro de custo removido.");
      qc.invalidateQueries({ queryKey: ["sienge-centros-custo"] });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 painel p-5" aria-label="Centros de custo">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Centros de custo por empresa</h2>
            <p className="mt-1 max-w-[68ch] text-sm text-muted-foreground">Catálogo de centros de custo do Sienge e a empresa de cada um. Sincronize as empresas antes, para o vínculo ser feito. Os empreendimentos usam esses códigos abaixo.</p>
          </div>
          <BotaoSincronizar rotulo="Sincronizar com o Sienge" chave="centros-custo" origem="Sienge" executar={() => sincronizarCentrosCusto()} invalidar={[["sienge-centros-custo"]]} />
        </div>

        {admin && (
          <div ref={formRef} className={`flex scroll-mt-24 flex-col gap-3 rounded-lg border p-4 ${editando ? "border-primary bg-primary/5" : "bg-secondary/40"}`}>
            {editando && <p className="text-sm font-medium text-primary">Editando o centro {form.codigo}. Altere o que precisar e clique em Salvar alterações.</p>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="centro-codigo">Código do centro de custo</Label>
                <Input id="centro-codigo" inputMode="numeric" value={form.codigo} readOnly={editando} aria-invalid={(codigo !== null && Number.isNaN(codigo)) || undefined} onChange={(e) => setForm({ ...form, codigo: e.target.value })} />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="centro-nome">Nome do centro de custo</Label>
                <Input id="centro-nome" ref={nomeRef} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="centro-empresa">Empresa</Label>
                <select id="centro-empresa" className={CLASSE_SELECT} value={form.empresa} onChange={(e) => setForm({ ...form, empresa: e.target.value })}>
                  <option value="">Sem empresa</option>
                  {(empresasQ.data ?? []).map((e) => (
                    <option key={e.codigo} value={String(e.codigo)}>
                      {e.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {codigo !== null && Number.isNaN(codigo) && (
              <p role="alert" className="text-sm text-destructive">
                O código deve ser um número inteiro maior que zero.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={invalido || salvar.isPending} onClick={() => salvar.mutate()}>
                {salvar.isPending ? "Salvando…" : editando ? "Salvar alterações" : "Adicionar centro de custo"}
              </Button>
              {editando && (
                <Button type="button" variant="outline" onClick={() => (setForm(CENTRO_VAZIO), setEditando(false))}>
                  Cancelar
                </Button>
              )}
            </div>
          </div>
        )}

        {centrosQ.isError && (
          <p role="alert" className="text-sm text-destructive">
            Não consegui carregar os centros de custo: {mensagemDeErro(centrosQ.error)}
          </p>
        )}
        {!centrosQ.isLoading && !centrosQ.isError && (centrosQ.data ?? []).length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Nenhum centro de custo cadastrado ainda.</p>}
        {(centrosQ.data ?? []).length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Código</th>
                  <th className="py-2 pr-3 font-medium">Centro de custo</th>
                  <th className="py-2 pr-3 font-medium">Empresa</th>
                  {admin && <th className="py-2 font-medium" />}
                </tr>
              </thead>
              <tbody>
                {(centrosQ.data ?? []).map((c) => (
                  <tr key={c.codigo} className={`border-b last:border-0 ${editando && form.codigo === String(c.codigo) ? "bg-primary/10" : ""}`}>
                    <td className="py-2.5 pr-3 font-medium">{c.codigo}</td>
                    <td className="py-2.5 pr-3">{c.nome}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{nomeDaEmpresa(c.empresa_codigo)}</td>
                    {admin && (
                      <td className="flex justify-end gap-2 py-1.5">
                        <Button type="button" variant="outline" size="sm" aria-label={`Editar ${c.nome}`} onClick={() => editarCentro(c)}>
                          Editar
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Remover ${c.nome}`}
                          onClick={() => window.confirm(`Remover ${c.nome}? Só apaga o cadastro aqui, nada no Sienge.`) && excluir.mutate(c.codigo)}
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

      <SecaoEmpreendimentosSienge />
    </div>
  );
}
