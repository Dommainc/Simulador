import { useEffect, useRef } from 'react';
import type { ProposalData } from '@/types/proposal';

const AUTOSAVE_KEY = 'simulador_draft';
const AUTOSAVE_STEP_KEY = 'simulador_draft_step';

/**
 * Strips PII (CPF, RG, phone, income) from clients before persisting to localStorage.
 */
function sanitizeForStorage(proposal: ProposalData): Partial<ProposalData> {
  return {
    property: proposal.property,
    approval_letter: proposal.approval_letter,
    simulation_params: proposal.simulation_params,
    intermediary: proposal.intermediary,
    status: proposal.status,
    notes: proposal.notes,
    // Save only non-sensitive client data (names for reference)
    clients: proposal.clients.map(c => ({
      full_name: c.full_name,
      cpf: '',
      rg: '',
      phone: '',
      email: '',
      monthly_income: 0,
      estado_civil: c.estado_civil,
      vinculo: c.vinculo,
      isMainProponent: c.isMainProponent,
    })),
  };
}

export function useAutoSave(proposal: ProposalData, currentStep: string) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      try {
        const hasData =
          proposal.clients.length > 0 ||
          proposal.property.sale_value > 0 ||
          proposal.approval_letter.financed_value > 0;

        if (hasData) {
          const safeDraft = sanitizeForStorage(proposal);
          localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(safeDraft));
          localStorage.setItem(AUTOSAVE_STEP_KEY, currentStep);
          localStorage.setItem('simulador_draft_ts', new Date().toISOString());
        }
      } catch {}
    }, 1500);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [proposal, currentStep]);
}

export function loadDraft(): { proposal: ProposalData; step: string; savedAt: string } | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    const step = localStorage.getItem(AUTOSAVE_STEP_KEY) || 'clients';
    const ts = localStorage.getItem('simulador_draft_ts') || '';
    if (!raw) return null;
    return { proposal: JSON.parse(raw), step, savedAt: ts };
  } catch {
    return null;
  }
}

export function clearDraft() {
  localStorage.removeItem(AUTOSAVE_KEY);
  localStorage.removeItem(AUTOSAVE_STEP_KEY);
  localStorage.removeItem('simulador_draft_ts');
}
