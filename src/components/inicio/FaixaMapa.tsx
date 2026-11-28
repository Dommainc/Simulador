import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Map as IconeMapa } from 'lucide-react';
import { useEmpreendimentos, useMapaDisponibilidade, useUnidadeValores, type EmpreendimentoMapaRow } from '@/hooks/useMapaDisponibilidade';
import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { entregaPrevista, mesAno, nomeComparavel, valorCurto } from '@/lib/inicio';

/** Quantos empreendimentos aparecem na faixa do início. */
const MAXIMO = 3;

/**
 * Faixa azul do início: convite para começar pelo mapa e um cartão por
 * empreendimento ativo, com unidades disponíveis, entrega e menor valor de venda.
 */
export function FaixaMapa() {
  const navigate = useNavigate();
  const { data: empreendimentos = [] } = useEmpreendimentos();
  const lista = empreendimentos.slice(0, MAXIMO);

  return (
    <section className="grid gap-3 rounded-[20px] bg-gradient-to-br from-[#1d3658] to-[#28518a] p-[22px] text-white shadow-[0_18px_40px_-24px_rgba(29,54,88,.7)] [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
      <div className="flex flex-col gap-2 py-1.5 pl-1 pr-2.5">
        <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#b9cfee]">
          <IconeMapa className="h-[15px] w-[15px]" />
          Mapa de disponibilidade
        </div>
        <div className="text-[20px] font-bold leading-tight tracking-[-0.01em]">Comece pela unidade</div>
        <p className="text-[13.5px] leading-normal text-[#d4e1f4]">
          Escolha no mapa e a simulação já abre com os dados do imóvel preenchidos.
        </p>
        <button
          type="button"
          onClick={() => navigate('/dashboard/mapa-disponibilidade')}
          className="mt-auto flex h-9 items-center gap-2 self-start rounded-[10px] border border-white/[.28] bg-white/[.08] px-3.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-white/[.16]"
        >
          Abrir mapa completo
          <ArrowRight className="h-[15px] w-[15px]" />
        </button>
      </div>

      {lista.map((e) => (
        <CartaoEmpreendimento key={e.id_empreendimento} empreendimento={e} />
      ))}
    </section>
  );
}

function CartaoEmpreendimento({ empreendimento }: { empreendimento: EmpreendimentoMapaRow }) {
  const navigate = useNavigate();
  const id = empreendimento.id_empreendimento;
  const { data: mapa, isLoading } = useMapaDisponibilidade(id);
  const { data: valores = {} } = useUnidadeValores(id);
  const { empreendimentos: cadastros } = useEmpreendimentoData();

  // Menor valor de venda entre as unidades disponíveis que têm valor cadastrado.
  const aPartirDe = useMemo(() => {
    if (!mapa) return null;
    let menor: number | null = null;
    for (const bloco of mapa.blocos) {
      for (const u of bloco.unidades) {
        if (u.status !== 'disponivel') continue;
        const v = valores[`${u.bloco}::${u.unidade}`]?.valor_venda;
        if (v != null && v > 0 && (menor == null || v < menor)) menor = v;
      }
    }
    return menor;
  }, [mapa, valores]);

  // Entrega: do cadastro do empreendimento com o mesmo nome (curva de obra a 100%).
  const entrega = useMemo(() => {
    const alvo = nomeComparavel(empreendimento.nome);
    const cadastro = cadastros.find((c) => nomeComparavel(c.name) === alvo)
      ?? cadastros.find((c) => alvo.includes(nomeComparavel(c.name)) || nomeComparavel(c.name).includes(alvo));
    const data = cadastro ? entregaPrevista(cadastro.startDate, cadastro.monthlyEvolutionPercentages) : null;
    return data ? mesAno(data) : null;
  }, [cadastros, empreendimento.nome]);

  const disponiveis = mapa?.totais.disponivel ?? 0;
  const total = mapa?.totais.total ?? 0;
  const pct = total > 0 ? Math.round((disponiveis / total) * 100) : 0;
  const rodape = [entrega && `Entrega ${entrega}`, aPartirDe != null && `a partir de ${valorCurto(aPartirDe)}`]
    .filter(Boolean)
    .join(' · ');

  return (
    <button
      type="button"
      onClick={() => navigate('/dashboard/mapa-disponibilidade', { state: { empreendimentoId: id } })}
      className="flex min-w-0 flex-col gap-3 rounded-[14px] border border-white/[.14] bg-white/[.07] p-4 text-left text-white transition-colors hover:border-white/[.28] hover:bg-white/[.13]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[14px] font-semibold">{empreendimento.nome}</span>
        <ArrowUpRight className="h-4 w-4 flex-none text-[#b9cfee]" />
      </div>
      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <span className="text-[30px] font-bold leading-none tracking-[-0.02em]">{isLoading ? '—' : disponiveis}</span>
        <span className="text-[13px] text-[#d4e1f4]">{isLoading ? 'carregando…' : `disponíveis de ${total}`}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-md bg-white/[.14]">
        <div className="h-full rounded-md bg-[#7fd1a8] transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      {rodape && <div className="text-[12.5px] text-[#d4e1f4]">{rodape}</div>}
    </button>
  );
}
