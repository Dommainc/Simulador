interface WizardNavigationProps {
  onPrev?: () => void;
  onNext?: () => void;
  onSave?: () => void;
  canGoBack?: boolean;
  canGoNext?: boolean;
  isLastStep?: boolean;
  isLoading?: boolean;
}

/** Rodapé do assistente: Voltar à esquerda, Continuar (ou Salvar) à direita. */
export function WizardNavigation({
  onPrev,
  onNext,
  onSave,
  canGoBack = true,
  canGoNext = true,
  isLastStep = false,
  isLoading = false,
}: WizardNavigationProps) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#e4edf9] pt-5">
      <button
        type="button"
        onClick={onPrev}
        disabled={!canGoBack || isLoading}
        className="h-11 rounded-[12px] border border-[#c9d9f0] bg-white px-5 text-[14px] font-semibold text-[#14223d] hover:border-[#2c5fb3] hover:text-[#2c5fb3] disabled:cursor-not-allowed disabled:opacity-40"
      >
        ← Voltar
      </button>

      {onSave && (
        <button
          type="button"
          onClick={onSave}
          disabled={isLoading}
          className="rounded-[10px] px-[22px] py-[13px] font-bold text-[#44546e] hover:bg-[#f3f6fb] disabled:opacity-40"
        >
          Salvar rascunho
        </button>
      )}

      <div className="flex-1" />

      <button
        type="button"
        onClick={onNext}
        disabled={!canGoNext || isLoading}
        className="flex h-11 items-center gap-2 rounded-[12px] bg-[#2c5fb3] px-[22px] text-[14px] font-semibold text-white shadow-[0_8px_18px_-10px_rgba(29,54,88,.7)] hover:bg-[#1d3658] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {isLastStep ? 'Salvar' : 'Continuar →'}
      </button>
    </div>
  );
}
