import { AlertTriangle, Check, X, type LucideIcon } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import type { Veredito } from '@/lib/conferenciaTipos';
import { COR_RESULTADO, ROTULO_RESULTADO, TITULO_RESULTADO, resultadoDoVeredito, type Resultado } from '@/lib/conferenciaVisual';

const ICONE: Record<Resultado, LucideIcon> = { CORRETO: Check, INCORRETO: X, CONFERIR: AlertTriangle };

/** O ícone da resposta, num círculo da cor dela. */
export function MarcaResultado({ resultado, className }: { resultado: Resultado; className?: string }) {
  const cor = COR_RESULTADO[resultado];
  const Icone = ICONE[resultado];
  return (
    <span aria-hidden className={cn('flex h-5 w-5 flex-none items-center justify-center rounded-full', cor.fundo, cor.texto, className)}>
      <Icone className="h-[60%] w-[60%]" strokeWidth={3} />
    </span>
  );
}

/** Selo discreto da resposta, para listas. */
export function SeloResultado({ veredito }: { veredito: Veredito }) {
  const resultado = resultadoDoVeredito(veredito);
  const cor = COR_RESULTADO[resultado];
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-bold', cor.fundo, cor.texto)}>
      <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', cor.ponto)} />
      {ROTULO_RESULTADO[resultado]}
    </span>
  );
}

/** A resposta direta: está correto, não está, ou falta conferir. */
export function ConferenciaResumo({ veredito, geradoEm }: { veredito: Veredito; geradoEm?: string }) {
  const resultado = resultadoDoVeredito(veredito);
  const cor = COR_RESULTADO[resultado];
  return (
    <div className={cn('flex items-center gap-3 rounded-[14px] border px-4 py-3.5', cor.suave)}>
      <MarcaResultado resultado={resultado} className="h-9 w-9" />
      <div className="min-w-0">
        <p className={cn('text-[17px] font-extrabold leading-tight', cor.texto)}>{TITULO_RESULTADO[resultado]}</p>
        {geradoEm && (
          <p className="text-xs text-[#4b5a78]">
            Conferido em {format(new Date(geradoEm), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
          </p>
        )}
      </div>
    </div>
  );
}
