/**
 * Leitura e gravação do andamento no CV no banco, com um cliente Supabase de service_role.
 * Usado pela função cv-andamento e pelo modo local (dev/andamentoLocal.ts).
 */
import type { AtualizacaoAndamento, ConfigAndamento, DependenciasAndamento, SimulacaoComPre } from './andamentoCv.ts';

// deno-lint-ignore no-explicit-any
type Cliente = any;

function exigir<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

const LOTE = 10;

/**
 * Reserva a rodada para quem chamou: só um consegue trocar o horário que todos leram. Evita
 * que duas telas abertas juntas leiam o CV em dobro.
 */
export async function reservarRodada(admin: Cliente, sincronizadoEm: string | null): Promise<boolean> {
  const troca = admin.from('cv_andamento_config').update({ sincronizado_em: new Date().toISOString() }).eq('id', true);
  const filtrada = sincronizadoEm ? troca.eq('sincronizado_em', sincronizadoEm) : troca.is('sincronizado_em', null);
  return (exigir(await filtrada.select('id')) as unknown[]).length > 0;
}

export function bancoDoAndamento(admin: Cliente): Omit<DependenciasAndamento, 'ler' | 'agora'> {
  return {
    async config(): Promise<ConfigAndamento> {
      const c = exigir(await admin.from('cv_andamento_config')
        .select('situacoes_venda, situacoes_conhecidas, ref_precadastros, ref_reservas').eq('id', true).maybeSingle()) as ConfigAndamento | null;
      return {
        situacoes_venda: c?.situacoes_venda ?? [3],
        situacoes_conhecidas: Array.isArray(c?.situacoes_conhecidas) ? c!.situacoes_conhecidas : [],
        ref_precadastros: c?.ref_precadastros ?? null,
        ref_reservas: c?.ref_reservas ?? null,
      };
    },

    async simulacoes(): Promise<SimulacaoComPre[]> {
      const todas: SimulacaoComPre[] = [];
      for (let de = 0; ; de += 1000) {
        const lote = exigir(await admin.from('simulacoes')
          .select('id, precadastro:dados_completos->>precadastro_id, cv_etapa, cv_etapa_em, cv_idreserva, cv_vendido_em')
          .neq('status', 'cancelada')
          .not('dados_completos->>precadastro_id', 'is', null)
          .order('id')
          .range(de, de + 999)) as SimulacaoComPre[];
        todas.push(...lote.filter((s) => String(s.precadastro ?? '').trim() !== ''));
        if (lote.length < 1000) break;
      }
      return todas;
    },

    async gravar(atualizacoes: AtualizacaoAndamento[], consultadoEm: string) {
      for (let i = 0; i < atualizacoes.length; i += LOTE) {
        await Promise.all(atualizacoes.slice(i, i + LOTE).map(async ({ id, ...campos }) => {
          exigir(await admin.from('simulacoes').update({ ...campos, cv_consultado_em: consultadoEm }).eq('id', id));
        }));
      }
    },

    async marcarConsultadas(ids: string[], consultadoEm: string) {
      for (let i = 0; i < ids.length; i += 200) {
        exigir(await admin.from('simulacoes').update({ cv_consultado_em: consultadoEm }).in('id', ids.slice(i, i + 200)));
      }
    },

    async gravarConfig(c) {
      exigir(await admin.from('cv_andamento_config').update({ ...c, atualizado_em: new Date().toISOString() }).eq('id', true));
    },
  };
}
