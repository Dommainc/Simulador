import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ProposalWizard } from '@/components/wizard/ProposalWizard';
import { loadDraft, clearDraft } from '@/hooks/useAutoSave';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const NovaSimulacao = () => {
  const location = useLocation();
  const loadSimulation = location.state?.loadSimulation || null;
  const simulationId = location.state?.simulationId || null;
  const resetKey = location.state?.resetKey || 'default';

  const [draft, setDraft] = useState(() => loadSimulation ? null : loadDraft());
  const [draftDismissed, setDraftDismissed] = useState(false);
  const [recoveredData, setRecoveredData] = useState<any>(null);

  const handleRecoverDraft = () => {
    if (!draft) return;
    setRecoveredData(draft.proposal);
    setDraft(null);
    setDraftDismissed(true);
  };

  const handleDiscardDraft = () => {
    clearDraft();
    setDraft(null);
    setDraftDismissed(true);
  };

  const activeLoadSimulation = recoveredData || loadSimulation;

  return (
    <div className="h-full flex flex-col">
      {draft && !draftDismissed && (
        <Card className="mx-4 mt-4 border-primary/30 bg-primary/5">
          <CardContent className="flex items-center justify-between py-3 px-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-primary/10">
                <RotateCcw className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">Rascunho encontrado</p>
                <p className="text-xs text-muted-foreground">
                  Salvo automaticamente em{' '}
                  {draft.savedAt
                    ? format(new Date(draft.savedAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })
                    : 'data desconhecida'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={handleDiscardDraft}>
                Descartar
              </Button>
              <Button size="sm" onClick={handleRecoverDraft}>
                Recuperar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      <div className="flex-1">
        <ProposalWizard key={resetKey} loadSimulation={activeLoadSimulation} simulationId={simulationId} />
      </div>
    </div>
  );
};

export default NovaSimulacao;
