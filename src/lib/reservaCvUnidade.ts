import type { MapaEmpreendimento } from '@/types/mapa';

/** Ids do CV que a simulação guarda junto com o bloco e a unidade. A reserva usa estes ids, não o nome. */
export interface IdsCvUnidade {
  cv_idempreendimento: string;
  cv_idunidade: string;
}

/**
 * Procura a unidade (bloco + número) no mapa do CV e devolve os ids dela.
 * Vale para qualquer status: a disponibilidade é conferida na hora de reservar.
 * Se houver mais de uma unidade com o mesmo número no bloco, prefere a disponível.
 * Devolve null quando não há mapa, não há bloco/unidade ou a unidade não existe no mapa.
 */
export function idsCvDaUnidade(
  mapa: MapaEmpreendimento | undefined,
  idMapa: string | null,
  bloco: string | undefined,
  unidade: string | undefined,
): IdsCvUnidade | null {
  if (!mapa || idMapa == null || !bloco || !unidade) return null;
  const candidatas = mapa.blocos
    .filter((b) => b.bloco === bloco)
    .flatMap((b) => b.unidades)
    .filter((u) => u.unidade === unidade && u.id != null);
  const escolhida = candidatas.find((u) => u.status === 'disponivel') ?? candidatas[0];
  if (!escolhida) return null;
  return { cv_idempreendimento: String(idMapa), cv_idunidade: String(escolhida.id) };
}
