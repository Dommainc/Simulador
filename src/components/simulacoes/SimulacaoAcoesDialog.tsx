import { useRef, useState, type ReactNode } from 'react';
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
  /** Ação principal do status da simulação: sobe para o topo, em destaque. */
  destaque?: boolean;
}

interface Props {
  cliente: string | null;
  empreendimento?: string | null;
  acoes: (AcaoSimulacao | false | null | undefined)[];
  /** Botão que abre a caixa; sem ele, usa o botão "Editar" padrão. */
  gatilho?: ReactNode;
  /** Controle externo de abertura (ex.: clicar na linha da tabela). */
  aberto?: boolean;
  onAbertoChange?: (aberto: boolean) => void;
  /** Etapa atual do cliente no CV e desde quando (ver lib/andamentoCv). */
  etapaCv?: { etapa: string; desde?: string; vendidoEm?: string } | null;
}

export function SimulacaoAcoesDialog({ cliente, empreendimento, acoes, gatilho, aberto: abertoExterno, onAbertoChange, etapaCv }: Props) {
  const [abertoInterno, setAbertoInterno] = useState(false);
  const aberto = abertoExterno ?? abertoInterno;
  const setAberto = (valor: boolean) => {
    setAbertoInterno(valor);
    onAbertoChange?.(valor);
  };
  const executouAcao = useRef(false);
  const lista = acoes.filter((acao): acao is AcaoSimulacao => !!acao);
  // A ação em destaque vem primeiro; as demais mantêm a ordem.
  const disponiveis = [...lista.filter((a) => a.destaque), ...lista.filter((a) => !a.destaque)];

  return (
    <Dialog open={aberto} onOpenChange={(valor) => { executouAcao.current = false; setAberto(valor); }}>
      <DialogTrigger asChild>
        {gatilho ?? (
          <Button variant="outline" size="sm" className="gap-2" aria-label={`Editar simulação de ${cliente || 'cliente sem nome'}`}>
            <Pencil className="h-3.5 w-3.5" /> Editar
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg"
        onCloseAutoFocus={(event) => {
          // Uma ação pode abrir outra caixa, que deve receber o foco.
          if (executouAcao.current) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Ações da simulação</DialogTitle>
          <DialogDescription className="break-words">
            {cliente || 'Cliente sem nome'}{empreendimento ? ` · ${empreendimento}` : ''}
          </DialogDescription>
        </DialogHeader>
        {etapaCv?.etapa && (
          <div className="rounded-md border border-[#d6e3f5] bg-[#f4f8fd] px-3 py-2 text-sm">
            <span className="text-muted-foreground">Etapa no CV: </span>
            <b className="text-[#0d1b33]">{etapaCv.etapa}</b>
            {etapaCv.desde && <span className="text-muted-foreground"> · desde {etapaCv.desde}</span>}
            {etapaCv.vendidoEm && <div className="mt-0.5 text-[13px] font-semibold text-[#1f7a4d]">Vendido em {etapaCv.vendidoEm}</div>}
          </div>
        )}
        <p className="text-sm text-muted-foreground">Escolha a ação que deseja realizar.</p>
        <div className="grid gap-2">
          {disponiveis.map((acao) => (
            <Button
              key={acao.label}
              variant="outline"
              disabled={acao.disabled}
              className={cn('h-auto min-h-11 w-full justify-start gap-3 whitespace-normal px-4 py-3 text-left',
                acao.destructive && 'border-destructive/20 text-destructive hover:bg-destructive/10 hover:text-destructive',
                acao.destaque && 'border-[#2c4f9e] bg-[#2c4f9e] font-bold text-white hover:bg-[#213f7f] hover:text-white')}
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
