import type { TipoVenda, PendenciaVenda } from '@/lib/tiposDeVenda';

export interface Client {
  id?: string;
  full_name: string;
  cpf: string;
  rg: string;
  birth_date?: string;
  phone?: string;
  email?: string;
  address?: string;
  bairro?: string;
  cep?: string;
  monthly_income: number;
  estado_civil: string;
  profissao?: string;
  vinculo?: 'Cônjuge' | 'Segundo Proponente';
  notes?: string;
  isMainProponent?: boolean;
}

export interface Intermediary {
  imobiliaria_id?: string;
  imobiliaria_name?: string;
  corretor_id?: string;
  corretor_name?: string;
  /** Conta do corretor no simulador: ele passa a ver a simulação (somente leitura). */
  corretor_user_id?: string | null;
  coordinator_name?: string;
  manager_name?: string;
  cca_company_id?: string;
  cca_company_name?: string;
}

export interface Property {
  empreendimento_id?: string;
  empreendimento_name?: string;
  address?: string;
  block?: string;
  unit?: string;
  sale_value: number;
  appraisal_value?: number;
  /** Ids do CV da unidade escolhida no mapa; usados na reserva. */
  cv_idempreendimento?: string;
  cv_idunidade?: string;
}

export interface ApprovalLetter {
  approved_value: number;
  subsidy: number;
  fgts: number;
  entry_value: number;
  financed_value: number;
  first_installment: number;
  bank: string;
  amortization_system: 'SAC' | 'PRICE';
  approval_observation?: string;
}

export interface EntryBand {
  id: string;
  parcels: number;
  percentage: number;
}

export interface ConstructionPhase {
  id: string;
  name: string;
  percentage: number;
  duration_months: number;
}

export interface SimulationParams {
  simulation_start_date: string;
  construction_months: number;
  habite_se_date?: string;
  construction_rate: number;
  entry_bands: EntryBand[];
  construction_phases: ConstructionPhase[];
  apply_annual_adjustment: boolean;
  // Campos para cálculo de fechamento
  has_documentation: boolean;
  discount: number;
  has_guarantor: boolean;
  guarantor_name?: string;
  guarantor_email?: string;
  entry_ato: number; // Entrada no ato (valor pago na assinatura)
  construction_start_month: number; // Mês de início da cobrança de taxa de obra
  payment_day: number; // Dia de vencimento: 10, 15 ou 20
  financing_interest_rate: number; // Taxa de juros do financiamento (% a.a.) - padrão 9%
  modalidade?: 'MCMV' | 'SBPE' | 'Venda Direta';
  /** Tipo de venda escolhido ao iniciar. Ausente (simulação antiga) vale como 'normal'. */
  tipo_venda?: TipoVenda;
  /** Pendências do cliente, só na Venda Futura (aparecem no termo de ciência do PDF). */
  pendencias_venda?: PendenciaVenda[];
  /** Providência e prazo-limite (AAAA-MM-DD) de cada pendência, para o termo de ciência. */
  pendencias_detalhe?: Partial<Record<PendenciaVenda, { providencia: string; prazo: string }>>;
}


export interface PaymentFlowRow {
  month: number;
  date: string;
  entry_payment: number;
  financing_installment: number;
  construction_fee: number;
  total: number;
  phase: string;
  phase_percentage: number;
  accumulated_released: number;
  notes?: string;
}

export interface IncomeCommitment {
  worst_phase: number;
  average: number;
  is_over_limit: boolean;
}

export interface ProposalData {
  id?: string;
  status: 'rascunho' | 'enviada' | 'aprovada' | 'cancelada';
  clients: Client[];
  intermediary: Intermediary;
  property: Property;
  approval_letter: ApprovalLetter;
  simulation_params: SimulationParams;
  /** Número do pré-cadastro no CV CRM, guardado na primeira busca bem-sucedida. */
  precadastro_id?: string;

  payment_flow?: PaymentFlowRow[];
  income_commitment?: IncomeCommitment;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export type WizardStep = 
  | 'clients'
  | 'intermediaries'
  | 'property'
  | 'approval'
  | 'simulation'
  | 'calculations'
  | 'summary';

export const WIZARD_STEPS: { key: WizardStep; label: string; number: number }[] = [
  { key: 'clients', label: 'Clientes', number: 1 },
  { key: 'intermediaries', label: 'Intermediadores', number: 2 },
  { key: 'property', label: 'Imóvel', number: 3 },
  { key: 'approval', label: 'Carta de Aprovação', number: 4 },
  { key: 'simulation', label: 'Parâmetros', number: 5 },
  { key: 'calculations', label: 'Cálculos', number: 6 },
  { key: 'summary', label: 'Resumo', number: 7 },
];
