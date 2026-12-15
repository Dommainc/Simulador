import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Props = {
  aberto: boolean;
  titulo: string;
  descricao: React.ReactNode;
  botao: string;
  /** Rótulo e exemplo do campo (o padrão é o do cancelamento). */
  rotulo?: string;
  exemplo?: string;
  ocupado: boolean;
  onConfirmar: (motivo: string) => void;
  onFechar: () => void;
};

/** Pede o motivo antes de cancelar uma OS (sozinha ou para substituí-la) ou de reprovar a comissão dela. */
export function DialogoMotivo({ aberto, titulo, descricao, botao, rotulo = "Motivo do cancelamento", exemplo = "Ex.: valor do bônus corrigido", ocupado, onConfirmar, onFechar }: Props) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState(false);

  useEffect(() => {
    if (aberto) {
      setMotivo("");
      setErro(false);
    }
  }, [aberto]);

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && !ocupado && onFechar()}>
      <DialogContent className="max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!motivo.trim()) return setErro(true);
            onConfirmar(motivo.trim());
          }}
        >
          <DialogHeader>
            <DialogTitle>{titulo}</DialogTitle>
            <DialogDescription asChild>
              <div>{descricao}</div>
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="motivo-cancelamento">{rotulo}</Label>
            <Textarea
              id="motivo-cancelamento"
              value={motivo}
              aria-invalid={erro || undefined}
              onChange={(e) => {
                setMotivo(e.target.value);
                setErro(false);
              }}
              placeholder={exemplo}
            />
            {erro && (
              <p role="alert" className="text-sm text-destructive">
                Informe o motivo.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onFechar} disabled={ocupado}>
              Voltar
            </Button>
            <Button type="submit" variant="destructive" disabled={ocupado}>
              {ocupado ? "Aguarde…" : botao}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
