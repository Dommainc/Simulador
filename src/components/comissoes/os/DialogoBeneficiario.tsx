import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apenasDigitos, documentoValido } from "@/lib/comissoes/os/chave";
import { CAMPOS_PESSOA, type AjusteBeneficiario, type CampoPessoa, type Pessoa } from "@/lib/comissoes/os/tipos";

const ROTULOS: Record<CampoPessoa, string> = {
  nome: "Nome",
  documento: "CPF/CNPJ",
  banco: "Banco",
  agencia: "Agência",
  conta: "Conta",
  pix: "Chave Pix",
  titular: "Titular da conta",
};

type Valores = Record<CampoPessoa, string>;

type Props = {
  aberto: boolean;
  titulo: string;
  pessoa: Pessoa | null;
  ajustes: AjusteBeneficiario[];
  salvando: boolean;
  onSalvar: (valores: Valores) => void;
  onFechar: () => void;
};

const valoresDe = (p: Pessoa | null): Valores =>
  Object.fromEntries(CAMPOS_PESSOA.map((c) => [c, p?.[c].valor ?? ""])) as Valores;

/** Edita nome, CPF/CNPJ e dados bancários de um beneficiário. Ao informar um CPF já conhecido, preenche o que estiver salvo. */
export function DialogoBeneficiario({ aberto, titulo, pessoa, ajustes, salvando, onSalvar, onFechar }: Props) {
  const [v, setV] = useState<Valores>(valoresDe(pessoa));
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (aberto) {
      setV(valoresDe(pessoa));
      setErro(null);
    }
  }, [aberto, pessoa]);

  function preencherPeloDocumento() {
    const doc = apenasDigitos(v.documento);
    if (!doc) return;
    const salvos = ajustes.filter((a) => apenasDigitos(a.documento) === doc);
    if (salvos.length === 0) return;
    setV((atual) => {
      const novo = { ...atual };
      for (const a of salvos) if (!novo[a.campo]) novo[a.campo] = a.valor;
      return novo;
    });
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!v.nome.trim()) return setErro("Informe o nome.");
    if (!documentoValido(v.documento)) return setErro("Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).");
    setErro(null);
    onSalvar({ ...v, titular: v.titular.trim() || v.nome.trim() });
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-lg">
        <form onSubmit={salvar} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{titulo}</DialogTitle>
            <DialogDescription>Os dados ficam salvos pelo CPF/CNPJ e são reaproveitados nas próximas OS.</DialogDescription>
          </DialogHeader>
          <fieldset disabled={salvando} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CAMPOS_PESSOA.map((c) => {
              const doCV = pessoa?.[c].origem === "cv" && Boolean(pessoa[c].valor);
              return (
              <div key={c} className={`flex flex-col gap-1.5 ${c === "nome" || c === "pix" ? "sm:col-span-2" : ""}`}>
                <Label htmlFor={`benef-${c}`} className="flex items-center gap-1.5">
                  {ROTULOS[c]}
                  {doCV && <Lock className="h-3 w-3 text-muted-foreground" aria-label="Preenchido pelo CV: travado" />}
                </Label>
                <Input
                  id={`benef-${c}`}
                  value={v[c]}
                  readOnly={doCV}
                  className={doCV ? "cursor-not-allowed bg-secondary text-[#4a5b78]" : undefined}
                  inputMode={c === "documento" || c === "agencia" ? "numeric" : undefined}
                  onChange={(e) => setV({ ...v, [c]: e.target.value })}
                  onBlur={c === "documento" ? preencherPeloDocumento : undefined}
                />
              </div>
              );
            })}
          </fieldset>
          <p className="text-xs text-muted-foreground">Para pagamento, informe a chave Pix ou banco, agência e conta.</p>
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando}>
              {salvando ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
