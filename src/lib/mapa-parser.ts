import { MapaBloco, MapaEmpreendimento, MapaUnidade, UnidadeStatus } from '@/types/mapa';

/**
 * Estrutura real da API CVCRM:
 * { dados: [{ idempreendimento, nome_empreendimento, idetapa, etapa,
 *             idbloco, bloco, idunidade, unidade, situacao, ... }] }
 * Array plano paginado, cada item representa uma unidade.
 */

function normStatus(s: any): UnidadeStatus {
  const v = String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  if (v.includes('dispon'))   return 'disponivel';
  if (v.includes('reserv'))   return 'reservada';
  if (v.includes('vend'))     return 'vendida';
  if (v.includes('bloq'))     return 'bloqueada';
  if (v.includes('proc') || v.includes('distrat')) return 'em_processo';
  return 'desconhecido';
}

export function parseMapa(raw: any, idEmpreendimento: string): MapaEmpreendimento {
  // Suporta tanto o envelope { dados: [] } quanto array direto
  const items: any[] = Array.isArray(raw) ? raw : (raw?.dados ?? []);

  const blocoMap = new Map<string, MapaBloco>();
  let nomeEmpreendimento = '';

  for (const item of items) {
    if (!nomeEmpreendimento && item.nome_empreendimento) {
      nomeEmpreendimento = item.nome_empreendimento;
    }

    const fase  = String(item.etapa ?? item.idetapa ?? 'Fase 1').trim();
    const bloco = String(item.bloco ?? item.idbloco ?? 'Bloco').trim();
    const key   = `${fase}||${bloco}`;

    const unidade: MapaUnidade = {
      id:      item.idunidade,
      unidade: String(item.unidade ?? item.idunidade_int ?? item.idunidade ?? '').trim(),
      bloco,
      fase,
      status:  normStatus(item.situacao ?? item.status),
      // Área não vem neste endpoint — virá de cadastro manual
      area_total:     undefined,
      area_privativa: undefined,
      area_comum:     undefined,
      fracao_ideal:   undefined,
      vagas:          undefined,
      tipo:           undefined,
      descricao:      undefined,
      raw:            item,
    };

    if (!blocoMap.has(key)) {
      blocoMap.set(key, { fase, bloco, unidades: [] });
    }
    blocoMap.get(key)!.unidades.push(unidade);
  }

  // Ordena fases e blocos alfabeticamente
  const blocos = Array.from(blocoMap.values()).sort((a, b) => {
    const fase = a.fase.localeCompare(b.fase, 'pt-BR', { numeric: true });
    return fase !== 0 ? fase : a.bloco.localeCompare(b.bloco, 'pt-BR', { numeric: true });
  });

  const totais = blocos.reduce(
    (acc, b) => {
      for (const u of b.unidades) {
        acc[u.status] = (acc[u.status] ?? 0) + 1;
        acc.total++;
      }
      return acc;
    },
    { disponivel: 0, reservada: 0, vendida: 0, bloqueada: 0, em_processo: 0, desconhecido: 0, total: 0 } as any
  );

  return {
    id_empreendimento: idEmpreendimento,
    nome: nomeEmpreendimento,
    blocos,
    totais,
  };
}
