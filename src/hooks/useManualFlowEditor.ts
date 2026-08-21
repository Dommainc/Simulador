import { useState, useCallback, useMemo } from 'react';
import type { ProSolutoFlowRow } from '@/lib/proSolutoCalculations';

export interface ManualFlowRow extends ProSolutoFlowRow {
  manualProSoluto?: number;
  manualConstructionFee?: number;
  manualNotes?: string;
}

interface ManualFlowState {
  isManualMode: boolean;
  flow: ProSolutoFlowRow[];
}

interface UseManualFlowEditorProps {
  originalFlow: ProSolutoFlowRow[];
  proSolutoReal: number;
  monthlyIncomeCeiling: number;
  totalFamilyIncome: number;
  initialManualState?: ManualFlowState | null;
}

interface UseManualFlowEditorReturn {
  isManualMode: boolean;
  setIsManualMode: (value: boolean) => void;
  manualFlow: ManualFlowRow[];
  updateRow: (month: number, field: 'proSoluto' | 'constructionFee' | 'notes', value: number | string) => void;
  deleteRow: (month: number) => void;
  addRow: (row: ManualFlowRow) => void;
  redistributeBalance: (month: number) => void;
  resetToAutomatic: () => void;
  syncEncargosAutomaticos: (novoOriginal: ProSolutoFlowRow[]) => void;
  balanceSummary: {
    totalProSolutoToPay: number;
    sumOfManualPayments: number;
    remainingBalance: number;
    isBalanced: boolean;
  };
  hasUnsavedChanges: boolean;
  getDisplayFlow: () => ManualFlowRow[];
}

function toManualRows(flow: ProSolutoFlowRow[]): ManualFlowRow[] {
  return flow.map(row => ({
    ...row,
    manualProSoluto: row.proSolutoPayment,
    manualConstructionFee: row.constructionFee,
    manualNotes: row.notes || '',
  }));
}

export function useManualFlowEditor({
  originalFlow,
  proSolutoReal,
  monthlyIncomeCeiling,
  totalFamilyIncome,
  initialManualState,
}: UseManualFlowEditorProps): UseManualFlowEditorReturn {
  const [isManualMode, setIsManualModeInternal] = useState(() => !!initialManualState?.isManualMode);
  const [manualFlow, setManualFlow] = useState<ManualFlowRow[]>(() =>
    initialManualState?.isManualMode && initialManualState.flow?.length
      ? toManualRows(initialManualState.flow)
      : []
  );
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Initialize manual flow from original when switching to manual mode
  // Preserve manual edits when toggling between modes
  const setIsManualMode = useCallback((value: boolean) => {
    if (value && !isManualMode && manualFlow.length === 0) {
      // Switching TO manual mode for the first time - copy original flow
      setManualFlow(toManualRows(originalFlow));
      setHasUnsavedChanges(false);
    }
    setIsManualModeInternal(value);
  }, [isManualMode, originalFlow, manualFlow.length]);

  /**
   * Ressincroniza as colunas que o sistema calcula (taxa de obra, prestação de
   * financiamento, datas e evolução) preservando o que o corretor digitou na
   * coluna Entrada.
   *
   * Necessário porque o fluxo manual é uma cópia: se o empreendimento for trocado
   * numa etapa anterior, o cronograma de obra muda e a taxa de obra copiada
   * ficaria desatualizada, sem nenhum sinal na tela.
   */
  const syncEncargosAutomaticos = useCallback((novoOriginal: ProSolutoFlowRow[]) => {
    setManualFlow(prev => {
      if (prev.length === 0) return prev;

      const digitadoPorMes = new Map(
        prev.map(r => [r.month, { proSoluto: r.manualProSoluto, notas: r.manualNotes }])
      );

      return novoOriginal.map(row => {
        const digitado = digitadoPorMes.get(row.month);
        return {
          ...row,
          manualProSoluto: digitado?.proSoluto ?? 0,
          manualConstructionFee: row.constructionFee,
          manualNotes: digitado?.notas ?? (row.notes || ''),
        };
      });
    });
  }, []);
  const updateRow = useCallback((
    month: number,
    field: 'proSoluto' | 'constructionFee' | 'notes',
    value: number | string
  ) => {
    setManualFlow(prev => prev.map(row => {
      if (row.month !== month) return row;
      
      const updated = { ...row };
      if (field === 'proSoluto') {
        const raw = typeof value === 'number' ? value : parseFloat(value as string) || 0;
        updated.manualProSoluto = Math.round(raw * 100) / 100;
      } else if (field === 'constructionFee') {
        updated.manualConstructionFee = typeof value === 'number' ? value : parseFloat(value as string) || 0;
      } else if (field === 'notes') {
        updated.manualNotes = value as string;
      }
      
      // Recalculate total for this row
      const proSoluto = updated.manualProSoluto ?? updated.proSolutoPayment;
      const constructionFee = updated.manualConstructionFee ?? updated.constructionFee;
      updated.total = proSoluto + constructionFee;
      
      // Check if this row exceeds income ceiling
      updated.incomeCommitmentPercentage = totalFamilyIncome > 0
        ? (updated.total / totalFamilyIncome) * 100
        : 0;
      
      return updated;
    }));
    setHasUnsavedChanges(true);
  }, [totalFamilyIncome]);

  const deleteRow = useCallback((month: number) => {
    setManualFlow(prev => {
      const filtered = prev.filter(row => row.month !== month);
      // Resequence months
      return filtered.map((row, idx) => ({
        ...row,
        month: idx + 1,
      }));
    });
    setHasUnsavedChanges(true);
  }, []);

  const addRow = useCallback((row: ManualFlowRow) => {
    setManualFlow(prev => [...prev, row]);
    setHasUnsavedChanges(true);
  }, []);

  const redistributeBalance = useCallback((month: number) => {
    setManualFlow(prev => {
      const sumPaid = prev.reduce((sum, row) => sum + (row.manualProSoluto ?? row.proSolutoPayment), 0);
      const remaining = proSolutoReal - sumPaid;
      if (Math.abs(remaining) < 0.01) return prev;
      return prev.map(row => {
        if (row.month !== month) return row;
        const currentValue = row.manualProSoluto ?? row.proSolutoPayment;
        const newValue = Math.round((currentValue + remaining) * 100) / 100;
        const updated = { ...row, manualProSoluto: newValue };
        const constructionFee = updated.manualConstructionFee ?? updated.constructionFee;
        updated.total = newValue + constructionFee;
        return updated;
      });
    });
    setHasUnsavedChanges(true);
  }, [proSolutoReal]);

  const resetToAutomatic = useCallback(() => {
    setManualFlow([]);
    setHasUnsavedChanges(false);
    setIsManualModeInternal(false);
  }, []);

  const balanceSummary = useMemo(() => {
    const sumOfManualPayments = manualFlow.reduce(
      (sum, row) => sum + (row.manualProSoluto ?? row.proSolutoPayment), 
      0
    );
    const remainingBalance = proSolutoReal - sumOfManualPayments;
    
    return {
      totalProSolutoToPay: proSolutoReal,
      sumOfManualPayments,
      remainingBalance,
      isBalanced: Math.abs(remainingBalance) < 0.01, // Allow tiny floating point differences
    };
  }, [manualFlow, proSolutoReal]);

  const getDisplayFlow = useCallback((): ManualFlowRow[] => {
    if (!isManualMode) {
      return originalFlow.map(row => ({
        ...row,
        manualProSoluto: undefined,
        manualConstructionFee: undefined,
        manualNotes: undefined,
      }));
    }
    return manualFlow;
  }, [isManualMode, originalFlow, manualFlow]);

  return {
    isManualMode,
    setIsManualMode,
    manualFlow,
    updateRow,
    deleteRow,
    addRow,
    redistributeBalance,
    resetToAutomatic,
    syncEncargosAutomaticos,
    balanceSummary,
    hasUnsavedChanges,
    getDisplayFlow,
  };
}
