import type { Client } from '@/types/proposal';

export interface DadosVinculoPreCadastro {
  precadastro_id?: string | null;
  clients?: Partial<Client>[];
}

export function cpfTitular(dados: DadosVinculoPreCadastro | null | undefined): string {
  const clientes = dados?.clients ?? [];
  const titular = clientes.find((cliente) => cliente.isMainProponent) ?? clientes[0];
  return String(titular?.cpf ?? '').replace(/\D/g, '');
}

/** Recupera somente um vínculo único do mesmo titular. */
export function recuperarVinculoPreCadastro(original: DadosVinculoPreCadastro, candidatos: DadosVinculoPreCadastro[]): string | null {
  const guardado = String(original.precadastro_id ?? '').trim();
  if (guardado) return guardado;
  const cpf = cpfTitular(original);
  if (cpf.length !== 11) return null;
  const ids = new Set(candidatos.filter((dados) => cpfTitular(dados) === cpf)
    .map((dados) => String(dados.precadastro_id ?? '').trim()).filter(Boolean));
  return ids.size === 1 ? [...ids][0] : null;
}
