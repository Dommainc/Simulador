import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import { formatCurrency } from '@/lib/calculations';
import { buscarMetas, nomeDoMes, percentual, primeiroDoMes, type MetaDoGerente } from '@/lib/metas';

interface Props {
  /** 'time': o gerente vê a própria meta; 'todas': diretoria vê a tabela de todos. */
  escopo: 'todas' | 'time' | 'proprias';
  usuarioId: string | undefined;
  ocultarValores?: boolean;
}

const OCULTO = '••••';

function Barra({ barra }: { barra: number }) {
  return (
    <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e6ecf5]">
      <div className="h-full rounded-full bg-[#2c5fb3]" style={{ width: `${barra}%` }} />
    </div>
  );
}

/**
 * Meta do mês no Início. Some quando não há o que mostrar: corretor, banco sem a migração,
 * gerente sem meta lançada e sem venda, ou diretoria sem nenhuma meta no mês.
 */
export function PainelMetas({ escopo, usuarioId, ocultarValores = false }: Props) {
  const mes = primeiroDoMes();
  const [metas, setMetas] = useState<MetaDoGerente[] | null>(null);

  useEffect(() => {
    if (escopo === 'proprias' || !usuarioId) return;
    let vivo = true;
    buscarMetas(mes).then((m) => { if (vivo) setMetas(m); });
    return () => { vivo = false; };
  }, [escopo, usuarioId, mes]);

  if (!metas || escopo === 'proprias') return null;
  const dinheiro = (centavos: number) => (ocultarValores ? OCULTO : formatCurrency(centavos / 100));

  if (escopo === 'time') {
    const m = metas.find((x) => x.gerente_user_id === usuarioId);
    if (!m || (m.vgv_meta_centavos === 0 && m.qtd_meta === 0 && m.qtd_atingida === 0)) return null;
    const pv = percentual(m.vgv_atingido_centavos, m.vgv_meta_centavos);
    const pq = percentual(m.qtd_atingida, m.qtd_meta);
    return (
      <section className="mt-5 rounded-2xl border border-[#d6e3f5] bg-white p-5">
        <div className="mb-3 flex items-center gap-2 text-[15px] font-bold text-[#0d1b33]">
          <Target className="h-4 w-4 text-[#2c5fb3]" /> Meta de {nomeDoMes(mes)}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <div className="text-[13px] text-[#74849c]">VGV vendido</div>
            <div className="text-xl font-bold tabular-nums text-[#0d1b33]">{dinheiro(m.vgv_atingido_centavos)}</div>
            <div className="text-[13px] text-[#74849c]">
              meta {m.vgv_meta_centavos > 0 ? dinheiro(m.vgv_meta_centavos) : 'não lançada'}
              {pv.pct !== null && !ocultarValores && ` · ${pv.pct.toLocaleString('pt-BR')}%`}
            </div>
            <Barra barra={pv.barra} />
          </div>
          <div>
            <div className="text-[13px] text-[#74849c]">Vendas</div>
            <div className="text-xl font-bold tabular-nums text-[#0d1b33]">{m.qtd_atingida}</div>
            <div className="text-[13px] text-[#74849c]">
              meta {m.qtd_meta > 0 ? m.qtd_meta : 'não lançada'}
              {pq.pct !== null && ` · ${pq.pct.toLocaleString('pt-BR')}%`}
            </div>
            <Barra barra={pq.barra} />
          </div>
        </div>
      </section>
    );
  }

  if (metas.length === 0) return null;
  return (
    <section className="mt-5 overflow-x-auto rounded-2xl border border-[#d6e3f5] bg-white">
      <div className="flex items-center gap-2 px-5 pt-4 text-[15px] font-bold text-[#0d1b33]">
        <Target className="h-4 w-4 text-[#2c5fb3]" /> Metas dos gerentes · {nomeDoMes(mes)}
      </div>
      <table className="mt-2 w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-[#e4edf9] text-left text-[12px] font-bold uppercase tracking-[0.04em] text-[#2c5fb3]">
            <th className="px-5 py-2">Gerente</th>
            <th className="px-3 py-2">VGV (atingido / meta)</th>
            <th className="px-3 py-2">Vendas (atingido / meta)</th>
            <th className="w-[180px] px-5 py-2">Percentual do VGV</th>
          </tr>
        </thead>
        <tbody>
          {metas.map((m) => {
            const pv = percentual(m.vgv_atingido_centavos, m.vgv_meta_centavos);
            return (
              <tr key={m.gerente_user_id} className="border-t border-[#eef2f8]">
                <td className="px-5 py-2.5 font-semibold text-[#0d1b33]">{m.gerente_nome}</td>
                <td className="px-3 py-2.5 tabular-nums text-[#44546e]">
                  {dinheiro(m.vgv_atingido_centavos)} / {m.vgv_meta_centavos > 0 ? dinheiro(m.vgv_meta_centavos) : '—'}
                </td>
                <td className="px-3 py-2.5 tabular-nums text-[#44546e]">{m.qtd_atingida} / {m.qtd_meta > 0 ? m.qtd_meta : '—'}</td>
                <td className="px-5 py-2.5">
                  {pv.pct === null ? <span className="text-[#9aa8bc]">sem meta</span> : (
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e6ecf5]">
                        <div className="h-full rounded-full bg-[#2c5fb3]" style={{ width: `${pv.barra}%` }} />
                      </div>
                      <span className="w-12 text-right tabular-nums text-[#44546e]">{pv.pct.toLocaleString('pt-BR')}%</span>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
