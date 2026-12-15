import type { CSSProperties, ReactNode } from 'react';
import { CircleAlert, Clock, Eye, EyeOff, PenLine } from 'lucide-react';

type StatusAtalho = 'rejeitada' | 'rascunho' | 'aguardando_aprovacao';

interface Aba<T extends string> {
  chave: T;
  rotulo: string;
}

interface Props<T extends string> {
  data: string;
  saudacao: string;
  nome?: string;
  frase: string;
  rejeitadas: number;
  rascunhos: number;
  aguardando: number;
  abas: readonly Aba<T>[];
  abaAtiva: T;
  aoTrocarAba: (aba: T) => void;
  aoAbrirStatus: (status: StatusAtalho) => void;
  /** Esconde os valores em dinheiro do painel; quando omitido, o botão não aparece. */
  valoresOcultos?: boolean;
  aoAlternarValores?: () => void;
}

/** Entrada escalonada e curta; desligada para quem pede menos movimento. */
const entrada = (ordem: number): CSSProperties => ({
  animation: 'hero-sobe .5s cubic-bezier(.2,.7,.2,1) both',
  animationDelay: `${ordem * 60}ms`,
});

/** Fundo: só luz. Brilho azul no canto esquerdo, âmbar sutil à direita, sobre o azul-marinho. */
const FUNDO: CSSProperties = {
  background:
    'radial-gradient(520px 260px at 0% 0%, rgba(57,135,229,.38), transparent 70%),' +
    'radial-gradient(420px 220px at 100% 0%, rgba(245,158,11,.10), transparent 70%),' +
    'linear-gradient(135deg, #0f2140 0%, #0d1b33 55%, #0b1629 100%)',
};

function Atalho({ icone, total, rotulo, tom, onClick, ordem }: { icone: ReactNode; total: number; rotulo: string; tom: string; onClick: () => void; ordem: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={entrada(ordem)}
      className="group inline-flex h-[46px] items-center gap-2.5 rounded-full border border-white/10 bg-white/[.06] pl-[7px] pr-4 text-left transition hover:-translate-y-px hover:border-white/25 hover:bg-white/[.11] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b]"
    >
      <span className={`grid h-8 w-8 place-items-center rounded-full ${tom}`}>{icone}</span>
      <span className="font-display text-[17px] font-extrabold leading-none text-white">{total.toLocaleString('pt-BR')}</span>
      <span className="text-[13.5px] font-semibold text-white/70 group-hover:text-white">{rotulo}</span>
    </button>
  );
}

/** Cabeçalho do Início: saudação, atalhos para o que pede atenção e as abas. */
export function HeroInicio<T extends string>({
  data,
  saudacao,
  nome,
  frase,
  rejeitadas,
  rascunhos,
  aguardando,
  abas,
  abaAtiva,
  aoTrocarAba,
  aoAbrirStatus,
  valoresOcultos = false,
  aoAlternarValores,
}: Props<T>) {
  const temPendencia = rejeitadas + rascunhos + aguardando > 0;
  return (
    <header
      data-hero
      style={FUNDO}
      className="relative overflow-hidden rounded-[20px] px-6 pb-[18px] pt-6 text-white shadow-[0_16px_36px_-20px_rgba(13,27,51,.6),inset_0_1px_0_rgba(255,255,255,.06)] sm:px-8 sm:pt-[26px]"
    >
      <style>{`@keyframes hero-sobe{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion: reduce){[data-hero] *{animation:none!important}}`}</style>

      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <div style={entrada(0)} className="flex items-center gap-2.5 font-display text-[11.5px] font-bold uppercase tracking-[.14em] text-[#9ec5f4]">
            <span className="h-1 w-[22px] rounded-full bg-gradient-to-r from-[#3987e5] to-[#f59e0b]" />
            {data}
          </div>
          <h1 style={entrada(1)} className="mt-2 font-display text-[28px] font-extrabold leading-[1.1] tracking-[-0.025em] sm:text-[32px]">
            {nome ? `${saudacao}, ${nome}` : saudacao}
          </h1>
          <p style={entrada(2)} className="mt-2 text-[14.5px] text-white/65">
            {temPendencia ? 'Veja o que pede a sua atenção hoje.' : frase}
          </p>
        </div>

        {temPendencia && (
          <div className="flex flex-wrap gap-2.5 lg:justify-end">
            {rejeitadas > 0 && (
              <Atalho ordem={3} total={rejeitadas} rotulo="em correção" tom="bg-[#fdecec] text-[#b42318]" icone={<CircleAlert className="h-4 w-4" />} onClick={() => aoAbrirStatus('rejeitada')} />
            )}
            {aguardando > 0 && (
              <Atalho ordem={4} total={aguardando} rotulo="aguardando aprovação" tom="bg-[#fef3c7] text-[#b45309]" icone={<Clock className="h-4 w-4" />} onClick={() => aoAbrirStatus('aguardando_aprovacao')} />
            )}
            {rascunhos > 0 && (
              <Atalho ordem={5} total={rascunhos} rotulo="rascunhos" tom="bg-[#dbe9fc] text-[#2c5fb3]" icone={<PenLine className="h-4 w-4" />} onClick={() => aoAbrirStatus('rascunho')} />
            )}
          </div>
        )}

        {aoAlternarValores && (
          <button
            type="button"
            onClick={aoAlternarValores}
            aria-pressed={valoresOcultos}
            aria-label={valoresOcultos ? 'Mostrar valores' : 'Ocultar valores'}
            title={valoresOcultos ? 'Mostrar valores' : 'Ocultar valores'}
            style={entrada(7)}
            className="inline-flex h-[46px] items-center gap-2 self-start rounded-full border border-white/10 bg-white/[.06] px-4 text-[13.5px] font-semibold text-white/70 transition hover:border-white/25 hover:bg-white/[.11] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b] lg:self-auto"
          >
            {valoresOcultos ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            {valoresOcultos ? 'Mostrar valores' : 'Ocultar valores'}
          </button>
        )}
      </div>

      <div className="mt-5 border-t border-white/[.08] pt-3.5">
        <div role="tablist" aria-label="Início" style={entrada(6)} className="inline-flex gap-1 rounded-full border border-white/[.08] bg-black/20 p-1">
          {abas.map((t) => {
            const ativa = abaAtiva === t.chave;
            return (
              <button
                key={t.chave}
                type="button"
                role="tab"
                aria-selected={ativa}
                onClick={() => aoTrocarAba(t.chave)}
                className={`h-9 rounded-full px-5 font-display text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b] ${
                  ativa ? 'bg-white font-bold text-[#0d1b33] shadow-sm' : 'font-semibold text-white/70 hover:text-white'
                }`}
              >
                {t.rotulo}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
