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

    // Tenta extrair número de qualquer campo — retorna undefined se nulo/zero
    const toNum = (v: any) => {
      if (v == null || v === '' || v === 0) return undefined;
      const n = parseFloat(String(v).replace(',', '.'));
      return isNaN(n) || n <= 0 ? undefined : n;
    };
    const toStr = (v: any) => {
      const s = String(v ?? '').trim();
      return s && s !== '0' ? s : undefined;
    };

    const unidade: MapaUnidade = {
      id:      item.idunidade,
      unidade: String(item.unidade ?? item.idunidade_int ?? item.idunidade ?? '').trim(),
      bloco,
      fase,
      status:  normStatus(item.situacao ?? item.status),
      // Tenta todas as variações de nomes de campo que o CVCRM pode retornar
      area_total:     toNum(item.area_total     ?? item.areaTotal     ?? item.area         ?? item.area_util      ?? item.areaUtil      ?? item.metragem),
      area_privativa: toNum(item.area_privativa ?? item.areaPrivativa ?? item.area_priv    ?? item.areaPriv       ?? item.area_interna  ?? item.areaInterna),
      area_comum:     toNum(item.area_comum     ?? item.areaComum     ?? item.area_externa ?? item.areaExterna),
      fracao_ideal:   toNum(item.fracao_ideal   ?? item.fracaoIdeal   ?? item.fracao),
      vagas:          toNum(item.vagas          ?? item.vaga          ?? item.garagem      ?? item.qtd_vagas      ?? item.qtdVagas      ?? item.num_vagas     ?? item.numVagas),
      tipo:           toStr(item.tipo           ?? item.tipologia     ?? item.tipo_imovel  ?? item.tipoImovel     ?? item.tipo_unidade  ?? item.tipoUnidade   ?? item.planta ?? item.modelo),
      descricao:      toStr(item.descricao      ?? item.observacao    ?? item.obs),
      raw:            item,
    };

    if (!blocoMap.has(key)) {
      blocoMap.set(key, { fase, bloco, unidades: [] });
    }
    blocoMap.get(key)!.unidades.push(unidade);
  }

  // Ordena fases e blocos, e unidades numericamente dentro de cada bloco
  const blocos = Array.from(blocoMap.values()).sort((a, b) => {
    const fase = a.fase.localeCompare(b.fase, 'pt-BR', { numeric: true });
    return fase !== 0 ? fase : a.bloco.localeCompare(b.bloco, 'pt-BR', { numeric: true });
  });

  for (const bloco of blocos) {
    bloco.unidades.sort((a, b) =>
      a.unidade.localeCompare(b.unidade, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
  }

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
