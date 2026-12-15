import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ProposalWizard } from '@/components/wizard/ProposalWizard';
import { loadDraft, clearDraft } from '@/hooks/useAutoSave';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface NovaSimulacaoInnerProps {
  loadSimulation: any;
  simulationId: string | null;
  isReset: boolean;
}

const NovaSimulacaoInner = ({ loadSimulation, simulationId, isReset }: NovaSimulacaoInnerProps) => {
  // When this is a reset (user clicked "Nova Simulação"), ignore any saved draft
  const [draft, setDraft] = useState(() => (loadSimulation || isReset ? null : loadDraft()));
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
    <div className="h-full min-w-0 max-w-full flex flex-col">
      {draft && !draftDismissed && (
        <Card className="mx-4 mt-4 border-amber-300/50 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-700/40 shadow-sm">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3 px-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="p-2 rounded-full bg-amber-100 dark:bg-amber-900/40">
                <RotateCcw className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                  Simulação em andamento encontrada
                </p>
                <p className="text-xs text-amber-700/80 dark:text-amber-400/80">
                  Salva automaticamente em{' '}
                  {draft.savedAt
                    ? format(new Date(draft.savedAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })
                    : 'data desconhecida'}
                  {draft.proposal?.property?.sale_value ? ` · Imóvel: R$ ${draft.proposal.property.sale_value.toLocaleString('pt-BR')}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" className="text-amber-700 hover:text-amber-900 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-900/30" onClick={handleDiscardDraft}>
                Descartar
              </Button>
              <Button size="sm" className="bg-amber-600 hover:bg-amber-700 text-white" onClick={handleRecoverDraft}>
                Continuar simulação
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      <div className="min-w-0 max-w-full flex-1">
        <ProposalWizard
          loadSimulation={activeLoadSimulation}
          simulationId={simulationId}
          adiarEscolhaTipo={!!draft && !draftDismissed}
        />
      </div>
    </div>
  );
};

const NovaSimulacao = () => {
  const location = useLocation();
  const loadSimulation = location.state?.loadSimulation || null;
  const simulationId = location.state?.simulationId || null;
  const resetKey = location.state?.resetKey ?? 'default';
  const isReset = Boolean(location.state?.resetKey);

  // Using `resetKey` as key forces a full remount of the inner component,
  // guaranteeing all local state (recoveredData, draft, wizard) is reset.
  return (
    <NovaSimulacaoInner
      key={resetKey}
      loadSimulation={loadSimulation}
      simulationId={simulationId}
      isReset={isReset}
    />
  );
};

export default NovaSimulacao;
