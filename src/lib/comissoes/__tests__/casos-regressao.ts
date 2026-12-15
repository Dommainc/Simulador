import type { CommissionRule } from "../commission-calculator";

export const REGRAS: CommissionRule[] = [
  "imob_ate_5",
  "imob_ate_10",
  "imob_mais_10",
  "house_novo",
  "house_antigo",
];

// Cada caso exercita um ramo do algoritmo de antecipação atual.
export const CASOS: { nome: string; valorAto: number; valorContrato: number }[] = [
  { nome: "ato abaixo do mínimo", valorAto: 1500, valorContrato: 352000 },
  { nome: "ato igual ao mínimo", valorAto: 2000, valorContrato: 352000 },
  { nome: "ato pequeno, nenhum teto", valorAto: 2500, valorContrato: 352000 },
  // HOUSE: disponível 10.000 → corretor bate o teto (8.800), sobra vai ao gerente.
  { nome: "primário no teto (house)", valorAto: 12000, valorContrato: 352000 },
  // IMOB: disponível 16.500 → imobiliária bate o teto (14.784), sobra vai ao viabilizador.
  { nome: "primário no teto (imob)", valorAto: 18500, valorContrato: 352000 },
  { nome: "ato cobre todas as comissões", valorAto: 40000, valorContrato: 352000 },
  { nome: "valores quebrados", valorAto: 7333.33, valorContrato: 287654.32 },
];
