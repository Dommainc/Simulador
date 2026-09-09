import { Loader2 } from 'lucide-react';

/**
 * Fallback de carregamento para páginas em lazy-load e para os guards de rota
 * (Admin/Aprovador). Era a mesma marcação duplicada em três lugares.
 */
export function PageLoader() {
  return (
    <div className="flex justify-center items-center min-h-[50vh]">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}
