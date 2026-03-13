import { useLocation } from 'react-router-dom';
import { ProposalWizard } from '@/components/wizard/ProposalWizard';

const NovaSimulacao = () => {
  const location = useLocation();
  const loadSimulation = location.state?.loadSimulation || null;
  const simulationId = location.state?.simulationId || null;
  const resetKey = location.state?.resetKey || 'default';

  return (
    <div className="h-full">
      <ProposalWizard key={resetKey} loadSimulation={loadSimulation} simulationId={simulationId} />
    </div>
  );
};

export default NovaSimulacao;
