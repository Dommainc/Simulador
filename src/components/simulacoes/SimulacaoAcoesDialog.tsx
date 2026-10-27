import { useRef, useState } from 'react';
import { Pencil, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export interface AcaoSimulacao {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

interface Props {
  cliente: string | null;
  empreendimento?: string | null;
  acoes: (AcaoSimulacao | false | null | undefined)[];
}

export function SimulacaoAcoesDialog({ cliente, empreendimento, acoes }: Props) {
  const [aberto, setAberto] = useState(false);
  const executouAcao = useRef(false);
  const disponiveis = acoes.filter((acao): acao is AcaoSimulacao => !!acao);

  return (
    <Dialog open={aberto} onOpenChange={(valor) => { executouAcao.current = false; setAberto(valor); }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2" aria-label={`Editar simulação de ${cliente || 'cliente sem nome'}`}>
          <Pencil className="h-3.5 w-3.5" /> Editar
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg"
        onCloseAutoFocus={(event) => {
          // Uma ação pode abrir outra caixa, que deve receber o foco.
          if (executouAcao.current) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Editar simulação</DialogTitle>
          <DialogDescription className="break-words">
            {cliente || 'Cliente sem nome'}{empreendimento ? ` · ${empreendimento}` : ''}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Escolha a ação que deseja realizar.</p>
        <div className="grid gap-2">
          {disponiveis.map((acao) => (
            <Button
              key={acao.label}
              variant="outline"
              disabled={acao.disabled}
              className={cn('h-auto min-h-11 w-full justify-start gap-3 whitespace-normal px-4 py-3 text-left',
                acao.destructive && 'border-destructive/20 text-destructive hover:bg-destructive/10 hover:text-destructive')}
              onClick={() => {
                executouAcao.current = true;
                setAberto(false);
                acao.onClick();
              }}
            >
              <acao.icon className="h-4 w-4 shrink-0" />
              {acao.label}
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
