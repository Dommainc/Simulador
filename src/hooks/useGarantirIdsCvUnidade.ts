import { useEffect, useMemo } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { useEmpreendimentos, useMapaDisponibilidade } from '@/hooks/useMapaDisponibilidade';
import { idsCvDaUnidade } from '@/lib/reservaCvUnidade';

const normalizaNome = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/**
 * Mantém cv_idempreendimento e cv_idunidade da simulação em dia com bloco e unidade, em qualquer
 * etapa do wizard (a etapa Imóvel nem sempre está montada, por exemplo ao abrir uma cópia).
 * Unidade que não existe no mapa carregado limpa os ids antigos, para não reservar a unidade errada.
 */
export function useGarantirIdsCvUnidade() {
  const { state, dispatch } = useProposal();
  const { property } = state.proposal;

  const { data: mapasEmpreendimento = [] } = useEmpreendimentos();
  const idMapa = useMemo(() => {
    const alvo = normalizaNome(property.empreendimento_name);
    if (!alvo) return null;
    return mapasEmpreendimento.find((m) => normalizaNome(m.nome) === alvo)?.id_empreendimento ?? null;
  }, [mapasEmpreendimento, property.empreendimento_name]);
  const { data: mapa } = useMapaDisponibilidade(idMapa);

  useEffect(() => {
    if (!mapa || idMapa == null) return;
    const ids = idsCvDaUnidade(mapa, idMapa, property.block, property.unit);
    const idemp = ids?.cv_idempreendimento;
    const idunid = ids?.cv_idunidade;
    if (property.cv_idempreendimento === idemp && property.cv_idunidade === idunid) return;
    // Unidade vinda do mapa de disponibilidade já traz os ids; sem achar no mapa carregado, mantém-nos.
    if (!ids && (property as any)._fromMapa) return;
    dispatch({
      type: 'UPDATE_PROPERTY',
      payload: { ...property, cv_idempreendimento: idemp, cv_idunidade: idunid },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapa, idMapa, property.block, property.unit, property.cv_idempreendimento, property.cv_idunidade]);
}
