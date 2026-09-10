import * as React from 'react';
import { cn } from '@/lib/utils';
import { Input } from './input';
import { Lock } from 'lucide-react';
import { toast } from '@/hooks/use-toast';

interface LockedInputProps extends React.ComponentProps<'input'> {
  locked?: boolean;
  fieldLabel?: string;
  /**
   * De onde veio o valor, para a mensagem de bloqueio ("foi ___ e não pode ser
   * alterado") e a dica ao passar o mouse. Default cobre o caso mais comum
   * (dado vindo do CVCRM); um campo preenchido por outra lógica — como o
   * gerente do time, resolvido dentro do próprio simulador — passa seu próprio
   * texto em vez de atribuir a origem errada.
   */
  motivo?: { bloqueio: string; dica: string };
}

const ORIGEM_PADRAO = { bloqueio: 'preenchido automaticamente pelo CV CRM', dica: 'Preenchido pelo CV CRM' };

export const LockedInput = React.forwardRef<HTMLInputElement, LockedInputProps>(
  ({ locked, fieldLabel, motivo, className, ...props }, ref) => {
    if (!locked) {
      return <Input ref={ref} className={className} {...props} />;
    }

    const origem = motivo ?? ORIGEM_PADRAO;

    const handleClick = () => {
      toast({
        title: 'Campo bloqueado',
        description: `"${fieldLabel || 'Este campo'}" foi ${origem.bloqueio} e não pode ser alterado.`,
        variant: 'destructive',
      });
    };

    return (
      <div className="relative group" onClick={handleClick}>
        <Input
          ref={ref}
          readOnly
          tabIndex={-1}
          onChange={() => {}}
          onFocus={(e) => e.target.blur()}
          className={cn(
            'bg-muted/50 text-muted-foreground cursor-not-allowed pr-8 border-dashed',
            className,
          )}
          {...props}
        />
        <Lock className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
        <span className="absolute -top-5 right-0 text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
          {origem.dica}
        </span>
      </div>
    );
  },
);
LockedInput.displayName = 'LockedInput';
