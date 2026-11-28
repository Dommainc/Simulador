import { useProposal } from '@/contexts/ProposalContext';
import type { WizardStep } from '@/types/proposal';
import { passosDoTipo, tipoDaSimulacao } from '@/lib/tiposDeVenda';

interface WizardStepperProps {
  completedSteps: WizardStep[];
}

/**
 * Etapas do assistente no formato do novo layout: uma barra por etapa, com o
 * número e o nome abaixo. Azul-marinho na atual, azul nas concluídas.
 */
export function WizardStepper({ completedSteps }: WizardStepperProps) {
  const { state, setStep } = useProposal();
  const { currentStep } = state;
  const passos = passosDoTipo(tipoDaSimulacao(state.proposal.simulation_params));
  const currentIndex = passos.findIndex((s) => s.key === currentStep);

  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${passos.length}, minmax(0, 1fr))` }}>
      {passos.map((step, index) => {
        const atual = step.key === currentStep;
        const feita = completedSteps.includes(step.key) || index < currentIndex;
        const liberada = atual || feita;
        return (
          <button
            key={step.key}
            type="button"
            onClick={() => setStep(step.key)}
            disabled={!liberada}
            aria-current={atual ? 'step' : undefined}
            className="min-w-0 text-left disabled:cursor-not-allowed"
          >
            <div
              className={`h-[3px] rounded-sm transition-colors duration-200 ${
                atual ? 'bg-[#2c5fb3]' : feita ? 'bg-[#3b7ae0]' : 'bg-[#d6e3f5]'
              }`}
            />
            <div className="mt-2.5 flex min-w-0 items-baseline gap-[7px]">
              <span className={`text-xs font-bold tabular-nums ${atual || feita ? 'text-[#2c5fb3]' : 'text-[#7d90b0]'}`}>
                {String(step.number).padStart(2, '0')}
              </span>
              <span
                className={`hidden truncate text-[13px] sm:inline ${atual ? 'font-bold' : 'font-semibold'} ${
                  atual || feita ? 'text-[#14223d]' : 'text-[#5a6f92]'
                }`}
              >
                {step.label}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
