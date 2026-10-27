import { useProposal } from '@/contexts/ProposalContext';
import { WIZARD_STEPS, WizardStep } from '@/types/proposal';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

interface WizardStepperProps {
  completedSteps: WizardStep[];
}

export function WizardStepper({ completedSteps }: WizardStepperProps) {
  const { state, setStep } = useProposal();
  const { currentStep } = state;

  const currentIndex = WIZARD_STEPS.findIndex(s => s.key === currentStep);

  return (
    <div className="w-full min-w-0 pb-2">
      <div className="grid grid-cols-4 gap-x-1 gap-y-4 sm:grid-cols-7">
        {WIZARD_STEPS.map((step, index) => {
          const isCompleted = completedSteps.includes(step.key);
          const isCurrent = step.key === currentStep;
          const isPast = index < currentIndex;

          return (
            <div key={step.key} className="flex min-w-0 justify-center">
              <button
                onClick={() => setStep(step.key)}
                className={cn(
                  "flex w-full min-w-0 flex-col items-center gap-1.5 transition-all",
                  (isCompleted || isPast) && "cursor-pointer",
                  !isCompleted && !isCurrent && !isPast && "cursor-not-allowed opacity-50"
                )}
                disabled={!isCompleted && !isCurrent && !isPast}
                aria-current={isCurrent ? 'step' : undefined}
              >
                <div
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold transition-all",
                    isCurrent && "bg-primary text-primary-foreground ring-4 ring-primary/20",
                    isCompleted && "bg-success text-success-foreground",
                    !isCurrent && !isCompleted && "bg-muted text-muted-foreground"
                  )}
                >
                  {isCompleted ? <Check className="h-4 w-4" /> : step.number}
                </div>
                <span
                  className={cn(
                    "w-full break-words text-center text-[10px] sm:text-xs font-medium",
                    isCurrent && "text-primary",
                    isCompleted && "text-success",
                    !isCurrent && !isCompleted && "text-muted-foreground"
                  )}
                >
                  {step.label}
                </span>
              </button>
              
            </div>
          );
        })}
      </div>
    </div>
  );
}
