import * as React from 'react';
import { Lock } from 'lucide-react';
import { toast } from '@/hooks/use-toast';

interface LockedSelectProps {
  locked?: boolean;
  fieldLabel?: string;
  displayValue?: string;
  children: React.ReactNode;
}

export function LockedSelect({ locked, fieldLabel, displayValue, children }: LockedSelectProps) {
  if (!locked) return <>{children}</>;

  const handleClick = () => {
    toast({
      title: 'Campo bloqueado',
      description: `"${fieldLabel || 'Este campo'}" foi preenchido automaticamente pelo CV CRM e não pode ser alterado.`,
      variant: 'destructive',
    });
  };

  return (
    <div className="relative group" onClick={handleClick}>
      <div className="flex h-10 w-full items-center justify-between rounded-md border border-dashed border-input bg-muted/50 px-3 py-2 text-sm text-muted-foreground cursor-not-allowed">
        <span className="truncate">{displayValue || '—'}</span>
        <Lock className="h-3.5 w-3.5 text-muted-foreground shrink-0 ml-2" />
      </div>
      <span className="absolute -top-5 right-0 text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
        Preenchido pelo CV CRM
      </span>
    </div>
  );
}
