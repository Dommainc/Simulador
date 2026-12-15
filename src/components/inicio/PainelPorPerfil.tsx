import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { Building2, CheckCircle2, CircleAlert, Clock, Minus, PenLine, Search, TrendingDown, TrendingUp } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency } from '@/lib/calculations';
import { valorCurto } from '@/lib/inicio';
import {
  painelCorretor,
  painelGerente,
  painelVisaoGeral,
  type ChaveAba,
  type Funil,
  type PontoMensal,
  type PontoSafra,
  type RegistroPainel,
  type Variacao,
} from '@/lib/painelPerfil';

/**
 * Painéis da tela Início. Um tom só (azul), do claro ao escuro conforme a grandeza;
 * a cor viva fica para o que precisa de atenção. Um número de destaque por painel,
 * a evolução mensal ao lado dele e comparações em barras simples.
 */

// Rampa azul única (passos 200, 250, 400, 500 e 550 da paleta de referência).
const AZUL = { claro: '#9ec5f4', medio: '#86b6ef', forte: '#3987e5', destaque: '#256abf', escuro: '#1c5cab' };

/** Quando ligado (botão do Início), todo valor em dinheiro vira uma máscara. */
const ValoresOcultosContext = createContext(false);
const MASCARA_VALOR = 'R$ •••••';

/** Formata dinheiro respeitando o modo "ocultar valores". */
function useMoeda() {
  const oculto = useContext(ValoresOcultosContext);
  return {
    real: (v: number) => (oculto ? MASCARA_VALOR : formatCurrency(v)),
    curto: (v: number) => (oculto ? MASCARA_VALOR : valorCurto(v)),
  };
}

type FiltroStatus = 'rejeitada' | 'rascunho' | 'aguardando_aprovacao';

interface Props {
  aba: ChaveAba;
  registros: RegistroPainel[];
  /** Nome de cada corretor pelo id (usado no painel do gerente). */
  nomes: Record<string, string>;
  /** Leva à lista de simulações já filtrada por um status. */
  aoAbrirStatus?: (status: FiltroStatus) => void;
  /** Esconde os valores em dinheiro (botão do cabeçalho do Início). */
  ocultarValores?: boolean;
}

function Cartao({ titulo, subtitulo, children, className = '' }: { titulo: string; subtitulo?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[16px] border border-[#e4edf9] bg-white p-5 shadow-[0_1px_2px_rgba(20,34,61,.04)] ${className}`}>
      <header className="mb-4">
        <h3 className="text-[13px] font-bold text-[#14223d]">{titulo}</h3>
        {subtitulo && <p className="mt-0.5 text-[12px] text-[#74849c]">{subtitulo}</p>}
      </header>
      {children}
    </section>
  );
}

/** Seta + percentual contra o mês anterior. Cor e ícone juntos: nunca só a cor. */
function Delta({ v, contexto = 'vs. mês anterior' }: { v: Variacao; contexto?: string }) {
  const { direcao, percentual } = v;
  const Icone = direcao === 'alta' ? TrendingUp : direcao === 'queda' ? TrendingDown : Minus;
  const cor = direcao === 'alta' ? 'text-[#006300] bg-[#e8f5e8]' : direcao === 'queda' ? 'text-[#b42318] bg-[#fdecec]' : 'text-[#5a6f92] bg-[#eef2f8]';
  const texto =
    percentual == null ? (direcao === 'alta' ? 'novo' : 'sem base') : `${percentual > 0 ? '+' : ''}${percentual}%`;
  return (
    <span className="inline-flex items-center gap-2 text-[12px] text-[#5a6f92]">
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${cor}`}>
        <Icone className="h-3.5 w-3.5" strokeWidth={2.25} />
        {texto}
      </span>
      {contexto}
    </span>
  );
}

/** O número que o painel destaca: um por painel. */
function Destaque({ rotulo, valor, apoio, delta, children }: { rotulo: string; valor: string; apoio: string; delta?: Variacao; children?: ReactNode }) {
  return (
    <section className="rounded-[16px] border border-[#e4edf9] bg-gradient-to-br from-white via-white to-[#eef5ff] p-6 shadow-[0_1px_2px_rgba(20,34,61,.04)] lg:col-span-2">
      <div className="text-[13px] font-bold text-[#14223d]">{rotulo}</div>
      <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-1">
        <span className="text-[48px] font-bold leading-none tracking-tight text-[#14223d]">{valor}</span>
        {delta && <span className="pb-1.5"><Delta v={delta} /></span>}
      </div>
      <p className="mt-2 text-[13px] text-[#5a6f92]">{apoio}</p>
      {children && <div className="mt-5">{children}</div>}
    </section>
  );
}

function Indicador({ rotulo, valor, apoio }: { rotulo: string; valor: string | number; apoio?: string }) {
  return (
    <div className="rounded-[16px] border border-[#e4edf9] bg-white p-5 shadow-[0_1px_2px_rgba(20,34,61,.04)]">
      <div className="text-[12.5px] text-[#5a6f92]">{rotulo}</div>
      <div className="mt-1.5 text-[28px] font-bold leading-none text-[#14223d]">{valor}</div>
      {apoio && <div className="mt-1.5 text-[12px] text-[#74849c]">{apoio}</div>}
    </div>
  );
}

/** Evolução mensal em colunas: o mês atual em azul forte, os anteriores em azul claro. */
function Colunas({ pontos, campo, titulo }: { pontos: PontoMensal[]; campo: 'quantidade' | 'valor'; titulo: string }) {
  const { real, curto } = useMoeda();
  const maximo = Math.max(...pontos.map((p) => p[campo]), 1);
  const alturaMax = 96;
  const formatar = (p: PontoMensal) => (campo === 'valor' ? curto(p.valor) : String(p.quantidade));
  return (
    <figure aria-label={titulo}>
      <div className="flex items-end gap-2 border-b border-[#e1e8f3]" style={{ height: alturaMax + 24 }}>
        {pontos.map((p) => {
          const altura = p[campo] > 0 ? Math.max((p[campo] / maximo) * alturaMax, 4) : 0;
          return (
            <div key={p.chave} tabIndex={0} className="group relative flex h-full flex-1 flex-col items-center justify-end outline-none">
              <span className="mb-1 text-[11.5px] font-semibold text-[#14223d]">{p.atual ? formatar(p) : ''}</span>
              <div
                className="w-6 rounded-t-[4px] transition-[filter] group-hover:brightness-90 group-focus-visible:brightness-90"
                style={{ height: altura, backgroundColor: p.atual ? AZUL.destaque : AZUL.claro }}
              />
              <div className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-[8px] bg-[#14223d] px-2.5 py-1.5 text-[11.5px] text-white shadow-lg group-hover:block group-focus-visible:block">
                <div className="font-semibold">{p.rotulo}</div>
                <div>{p.quantidade} {p.quantidade === 1 ? 'aprovada' : 'aprovadas'}</div>
                <div>{real(p.valor)}</div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-2">
        {pontos.map((p) => (
          <span key={p.chave} className={`flex-1 text-center text-[11.5px] ${p.atual ? 'font-semibold text-[#14223d]' : 'text-[#7d90b0]'}`}>{p.rotulo}</span>
        ))}
      </div>
      {/* Versão em tabela, para leitor de tela. */}
      <table className="sr-only">
        <caption>{titulo}</caption>
        <thead><tr><th>Mês</th><th>Aprovadas</th><th>Valor de venda</th></tr></thead>
        <tbody>
          {pontos.map((p) => (
            <tr key={p.chave}><td>{p.rotulo}</td><td>{p.quantidade}</td><td>{real(p.valor)}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Funil em três etapas, do azul claro ao escuro, com o que sobrou de cada etapa. */
function FunilEtapas({ f }: { f: Funil }) {
  const maximo = Math.max(f.criadas, 1);
  const etapas = [
    { rotulo: 'Criadas', valor: f.criadas, cor: AZUL.medio, apoio: '' },
    { rotulo: 'Enviadas para aprovação', valor: f.enviadas, cor: AZUL.forte, apoio: f.criadas ? `${Math.round((f.enviadas / f.criadas) * 100)}% das criadas` : '' },
    { rotulo: 'Aprovadas', valor: f.aprovadas, cor: AZUL.escuro, apoio: f.enviadas ? `${Math.round((f.aprovadas / f.enviadas) * 100)}% das enviadas` : '' },
  ];
  return (
    <div className="space-y-3.5">
      {etapas.map((e) => (
        <div key={e.rotulo}>
          <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
            <span className="font-semibold text-[#14223d]">{e.rotulo}</span>
            <span className="text-[#5a6f92]">{e.apoio}</span>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-[14px] flex-1 rounded-full bg-[#eef2f8]">
              <div className="h-full rounded-full" style={{ width: `${(e.valor / maximo) * 100}%`, backgroundColor: e.cor, minWidth: e.valor > 0 ? 8 : 0 }} />
            </div>
            <span className="w-8 text-right text-[14px] font-bold text-[#14223d]">{e.valor}</span>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-[#eef2f8] pt-3 text-[12.5px] text-[#5a6f92]">
        <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-[#b7791f]" /> {f.aguardando} aguardando</span>
        <span className="inline-flex items-center gap-1.5"><CircleAlert className="h-3.5 w-3.5 text-[#d03b3b]" /> {f.rejeitadas} rejeitadas</span>
        <span>Taxa de aprovação: <strong className="text-[#14223d]">{f.taxaAprovacao == null ? '—' : `${f.taxaAprovacao}%`}</strong></span>
      </div>
    </div>
  );
}

interface ItemRanking {
  nome: string;
  valor: number;
  texto: string;
  apoio?: string;
}

/** Ranking em barras horizontais: a primeira em destaque, as demais em azul claro. */
function Ranking({ itens, vazio }: { itens: ItemRanking[]; vazio: string }) {
  if (itens.length === 0) return <p className="py-4 text-[13px] text-[#74849c]">{vazio}</p>;
  const maximo = Math.max(...itens.map((i) => i.valor), 1);
  return (
    <ol className="space-y-3">
      {itens.map((item, i) => (
        <li key={item.nome} title={item.apoio ? `${item.nome} · ${item.apoio}` : item.nome}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="truncate font-semibold text-[#14223d]">{item.nome}</span>
            <span className="flex-none font-semibold text-[#14223d]">{item.texto}</span>
          </div>
          <div className="h-[10px] rounded-full bg-[#eef2f8]">
            <div className="h-full rounded-full" style={{ width: `${(item.valor / maximo) * 100}%`, backgroundColor: i === 0 ? AZUL.destaque : AZUL.claro, minWidth: item.valor > 0 ? 6 : 0 }} />
          </div>
          {item.apoio && <div className="mt-1 text-[11.5px] text-[#74849c]">{item.apoio}</div>}
        </li>
      ))}
    </ol>
  );
}

function LinhaPendencia({ icone, cor, rotulo, total, aoClicar }: { icone: ReactNode; cor: string; rotulo: string; total: number; aoClicar?: () => void }) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      disabled={!aoClicar}
      className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors hover:bg-[#f3f8ff] disabled:hover:bg-transparent"
    >
      <span className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] ${cor}`}>{icone}</span>
      <span className="flex-1 text-[13.5px] text-[#33496e]">{rotulo}</span>
      <span className="text-[20px] font-bold text-[#14223d]">{total}</span>
    </button>
  );
}

const mesAtual = (pontos: PontoMensal[]) => pontos[pontos.length - 1];
const NOMES_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeDoMes = (p?: PontoMensal) => (p ? NOMES_MESES[Number(p.chave.slice(5)) - 1] : '');

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

function Corretor({ registros, aoAbrirStatus }: Pick<Props, 'registros' | 'aoAbrirStatus'>) {
  const { real, curto } = useMoeda();
  const p = painelCorretor(registros);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Destaque
        rotulo="Aprovado neste mês"
        valor={curto(p.aprovadasNoMes.valor)}
        delta={p.variacaoValor}
        apoio={`${plural(p.aprovadasNoMes.quantidade, 'simulação aprovada', 'simulações aprovadas')} em ${nomeDoMes(mesAtual(p.porMes))}`}
      >
        <Colunas pontos={p.porMes} campo="valor" titulo="Valor aprovado por mês" />
      </Destaque>

      <Cartao titulo="Para resolver" subtitulo="Toque para ver a lista">
        <div className="-mx-1 space-y-0.5">
          <LinhaPendencia icone={<CircleAlert className="h-[18px] w-[18px] text-[#d03b3b]" />} cor="bg-[#fdecec]" rotulo="Voltaram para correção" total={p.pendencias.rejeitadas} aoClicar={aoAbrirStatus && (() => aoAbrirStatus('rejeitada'))} />
          <LinhaPendencia icone={<PenLine className="h-[18px] w-[18px] text-[#2c5fb3]" />} cor="bg-[#e9f1fc]" rotulo="Rascunhos" total={p.pendencias.rascunhos} aoClicar={aoAbrirStatus && (() => aoAbrirStatus('rascunho'))} />
          <LinhaPendencia icone={<Clock className="h-[18px] w-[18px] text-[#b7791f]" />} cor="bg-[#fdf3dc]" rotulo="Aguardando aprovação" total={p.pendencias.aguardando} aoClicar={aoAbrirStatus && (() => aoAbrirStatus('aguardando_aprovacao'))} />
        </div>
      </Cartao>

      <Cartao titulo="Minhas simulações" subtitulo="Do rascunho à aprovação" className="lg:col-span-2">
        <FunilEtapas f={p.funil} />
      </Cartao>

      <Cartao titulo="Onde mais simulo" subtitulo="Simulações por empreendimento">
        <Ranking
          itens={p.empreendimentos.map((e) => ({ nome: e.nome, valor: e.quantidade, texto: String(e.quantidade) }))}
          vazio="Sem simulações ainda."
        />
      </Cartao>
    </div>
  );
}

function Gerente({ registros, nomes }: Pick<Props, 'registros' | 'nomes'>) {
  const { real, curto } = useMoeda();
  const p = painelGerente(registros, nomes);
  const ranking = p.porCorretor.map((c) => ({
    nome: c.nome,
    valor: c.valorAprovado,
    texto: curto(c.valorAprovado),
    apoio: `${plural(c.total, 'simulação', 'simulações')} · ${c.aprovadas} aprovadas · ${c.rejeitadas} rejeitadas${c.taxaAprovacao == null ? '' : ` · ${c.taxaAprovacao}% de aprovação`}`,
  }));
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Destaque
        rotulo="Aprovado pelo time neste mês"
        valor={curto(p.aprovadasNoMes.valor)}
        delta={p.variacaoValor}
        apoio={`${plural(p.aprovadasNoMes.quantidade, 'simulação aprovada', 'simulações aprovadas')} em ${nomeDoMes(mesAtual(p.porMes))}`}
      >
        <Colunas pontos={p.porMes} campo="valor" titulo="Valor aprovado pelo time por mês" />
      </Destaque>

      <div className="grid gap-4">
        <Indicador rotulo="Fila de aprovação" valor={p.filaDeAprovacao} apoio={p.filaDeAprovacao === 1 ? 'aguarda a sua decisão' : 'aguardam a sua decisão'} />
        <Indicador rotulo="Taxa de aprovação" valor={p.funil.taxaAprovacao == null ? '—' : `${p.funil.taxaAprovacao}%`} apoio="das simulações já decididas" />
      </div>

      <Cartao titulo="Funil do time" subtitulo="Do rascunho à aprovação">
        <FunilEtapas f={p.funil} />
      </Cartao>

      <Cartao titulo="Valor aprovado por corretor" subtitulo="Passe o mouse para ver o detalhe" className="lg:col-span-2">
        <Ranking itens={ranking} vazio="O time ainda não tem simulações." />
      </Cartao>
    </div>
  );
}

/* ---------- Visão geral: mesma estrutura do painel Minhas comissões ---------- */

function CartaoGeral({ titulo, eyebrow, ferramentas, children, semPreenchimento }: { titulo: string; eyebrow?: string; ferramentas?: ReactNode; children: ReactNode; semPreenchimento?: boolean }) {
  return (
    <section className="rounded-2xl border border-[#c9d9f0] bg-white shadow-sm">
      <header className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5">
        <div>
          {eyebrow && <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#5a6f92]">{eyebrow}</div>}
          <h2 className="text-[16px] font-bold text-[#14223d]">{titulo}</h2>
        </div>
        {ferramentas && <div className="flex flex-wrap items-center gap-2">{ferramentas}</div>}
      </header>
      <div className={semPreenchimento ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

/** Barras dos últimos 12 meses pela data de criação: simulado (claro) e o que disso já foi aprovado (escuro). */
function GraficoSafra({ meses }: { meses: PontoSafra[] }) {
  const { real, curto } = useMoeda();
  const max = Math.max(1, ...meses.map((m) => m.simulado));
  return (
    <figure aria-label="Valor simulado e aprovado nos últimos 12 meses">
      <div className="flex h-56 items-end gap-2">
        {meses.map((m) => (
          <div key={m.chave} tabIndex={0} className="group relative flex min-w-0 flex-1 flex-col items-center outline-none">
            <div className="relative flex h-44 w-full items-end justify-center border-b border-[#e3ecf8]">
              <div className="absolute bottom-0 w-full max-w-[28px] rounded-t-md bg-[#c9d9f0] transition-[filter] group-hover:brightness-95" style={{ height: `${(m.simulado / max) * 100}%` }} />
              <div className="absolute bottom-0 w-full max-w-[28px] rounded-t-md bg-[#2c5fb3] transition-[filter] group-hover:brightness-110" style={{ height: `${(m.aprovado / max) * 100}%` }} />
            </div>
            <div className={`pt-2 text-[11px] font-bold uppercase ${m.atual ? 'text-[#14223d]' : 'text-[#5a6f92]'}`}>{m.rotulo}</div>
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-[8px] bg-[#14223d] px-2.5 py-1.5 text-[11.5px] text-white shadow-lg group-hover:block group-focus-visible:block">
              <div className="font-semibold uppercase">{m.rotulo}</div>
              <div>Simulado: {real(m.simulado)} ({m.criadas})</div>
              <div>Aprovado: {real(m.aprovado)} ({m.aprovadas})</div>
            </div>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Valor simulado e aprovado por mês de criação</caption>
        <thead><tr><th>Mês</th><th>Simulado</th><th>Aprovado</th></tr></thead>
        <tbody>
          {meses.map((m) => (
            <tr key={m.chave}><td>{m.rotulo}</td><td>{real(m.simulado)}</td><td>{real(m.aprovado)}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Anel com a taxa de aprovação das simulações já decididas. */
function AnelAprovacao({ pct }: { pct: number | null }) {
  const p = Math.min(100, Math.max(0, pct ?? 0));
  return (
    <div className="relative mx-auto h-36 w-36">
      <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="21" cy="21" r="15.915" fill="none" stroke="#e3ecf8" strokeWidth="3.5" />
        {p > 0 && <circle cx="21" cy="21" r="15.915" fill="none" stroke="#0f6b43" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${p} ${100 - p}`} />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[24px] font-bold text-[#14223d]">{pct == null ? '—' : `${Math.round(p)}%`}</span>
        <span className="text-[11px] font-semibold text-[#5a6f92]">aprovadas</span>
      </div>
    </div>
  );
}

type FiltroEmp = 'todos' | 'aguardando' | 'aprovadas' | 'rejeitadas';

function Geral({ registros, aoAbrirStatus }: Pick<Props, 'registros' | 'aoAbrirStatus'>) {
  const { real, curto } = useMoeda();
  const p = useMemo(() => painelVisaoGeral(registros), [registros]);
  const [filtro, setFiltro] = useState<FiltroEmp>('todos');
  const [busca, setBusca] = useState('');

  const cartoes = [
    {
      chave: 'aguardando',
      rotulo: 'Aguardando aprovação',
      valor: p.aguardando.valor,
      apoio: `${p.aguardando.quantidade} · na fila de decisão`,
      Icone: Clock,
      cor: 'text-[#b45309]',
      fundo: 'bg-[#fef3c7]',
      abrir: aoAbrirStatus && (() => aoAbrirStatus('aguardando_aprovacao')),
    },
    {
      chave: 'correcao',
      rotulo: 'Em correção',
      valor: p.rejeitadas.valor,
      apoio: `${p.rejeitadas.quantidade} · voltaram ao corretor`,
      Icone: CircleAlert,
      cor: 'text-[#b42318]',
      fundo: 'bg-[#fdecec]',
      abrir: aoAbrirStatus && (() => aoAbrirStatus('rejeitada')),
    },
    {
      chave: 'mes',
      rotulo: 'Aprovado neste mês',
      valor: p.aprovadasNoMes.valor,
      apoio: `${p.aprovadasNoMes.quantidade} · em ${nomeDoMes(mesAtual(p.porMes))}`,
      Icone: CheckCircle2,
      cor: 'text-[#0f6b43]',
      fundo: 'bg-[#d1fae5]',
      delta: p.variacaoValor,
    },
  ];

  const situacao = [
    { rotulo: 'Aprovadas', n: p.funil.aprovadas, cor: 'bg-[#0f6b43]' },
    { rotulo: 'Aguardando aprovação', n: p.funil.aguardando, cor: 'bg-[#b45309]' },
    { rotulo: 'Em correção', n: p.funil.rejeitadas, cor: 'bg-[#b42318]' },
    { rotulo: 'Rascunhos', n: p.funil.rascunhos, cor: 'bg-[#2c5fb3]' },
    { rotulo: 'Canceladas', n: p.cancelamentos, cor: 'bg-[#94a3b8]' },
  ];

  const contagemFiltro = (f: FiltroEmp) =>
    f === 'todos' ? p.empreendimentos.length : p.empreendimentos.filter((e) => (f === 'aguardando' ? e.aguardando : f === 'aprovadas' ? e.aprovadas : e.rejeitadas) > 0).length;
  const linhas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return p.empreendimentos.filter(
      (e) =>
        (filtro === 'todos' || (filtro === 'aguardando' ? e.aguardando : filtro === 'aprovadas' ? e.aprovadas : e.rejeitadas) > 0) &&
        (!termo || e.nome.toLowerCase().includes(termo)),
    );
  }, [p.empreendimentos, filtro, busca]);

  const ROTULOS_FILTRO: Record<FiltroEmp, string> = { todos: 'Todos', aguardando: 'Aguardando', aprovadas: 'Com aprovadas', rejeitadas: 'Em correção' };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="flex flex-col justify-between rounded-2xl bg-[#0d1b33] p-5 text-white shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-white/70">Valor de venda aprovado</span>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#2c5fb3]">
              <TrendingUp className="h-[18px] w-[18px]" />
            </span>
          </div>
          <div className="mt-4 text-[26px] font-bold tracking-[-0.02em]">{real(p.vgvAprovado)}</div>
          <div className="mt-1 text-[12.5px] text-white/60">
            {plural(p.totalAprovadas, 'simulação aprovada', 'simulações aprovadas')} · {plural(p.funil.criadas, 'criada', 'criadas')}
          </div>
        </article>
        {cartoes.map(({ chave, rotulo, valor, apoio, Icone, cor, fundo, abrir, delta }) => {
          const conteudo = (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-[#44587c]">{rotulo}</span>
                <span className={`grid h-9 w-9 place-items-center rounded-xl ${fundo} ${cor}`}>
                  <Icone className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="mt-4 text-[26px] font-bold tracking-[-0.02em] text-[#14223d]">{real(valor)}</div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-[#5a6f92]">
                <span>{apoio}</span>
                {delta && <Delta v={delta} contexto="" />}
              </div>
            </>
          );
          const classe = 'flex flex-col justify-between rounded-2xl border border-[#c9d9f0] bg-white p-5 text-left shadow-sm';
          return abrir ? (
            <button key={chave} type="button" onClick={abrir} title="Ver a lista" className={`${classe} transition-colors hover:border-[#9ec5f4] hover:bg-[#f7faff]`}>
              {conteudo}
            </button>
          ) : (
            <article key={chave} className={classe}>{conteudo}</article>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.65fr_1fr]">
        <CartaoGeral titulo="Valor de venda por mês de criação" eyebrow="Últimos 12 meses">
          <GraficoSafra meses={p.safra} />
          <div className="mt-3 flex flex-wrap gap-4 text-[12.5px] font-semibold text-[#44587c]">
            <span className="inline-flex items-center gap-2"><i className="h-3 w-3 rounded bg-[#c9d9f0]" />Simulado</span>
            <span className="inline-flex items-center gap-2"><i className="h-3 w-3 rounded bg-[#2c5fb3]" />Aprovado</span>
          </div>
        </CartaoGeral>

        <CartaoGeral titulo="Taxa de aprovação" eyebrow="Situação geral">
          <AnelAprovacao pct={p.funil.taxaAprovacao} />
          <p className="mt-2 text-center text-[12px] text-[#5a6f92]">das simulações já decididas</p>
          <div className="mt-4 space-y-3">
            {situacao.map((s) => (
              <div key={s.rotulo} className="flex items-center justify-between text-[13px]">
                <span className="inline-flex items-center gap-2 text-[#44587c]"><i className={`h-2.5 w-2.5 rounded-full ${s.cor}`} />{s.rotulo}</span>
                <span className="font-semibold text-[#14223d]">{s.n}</span>
              </div>
            ))}
          </div>
        </CartaoGeral>
      </div>

      <CartaoGeral
        titulo="Desempenho por empreendimento"
        semPreenchimento
        ferramentas={
          <>
            <div className="flex gap-1 rounded-full bg-[#eef4fd] p-1" role="group" aria-label="Filtrar empreendimentos">
              {(['todos', 'aguardando', 'aprovadas', 'rejeitadas'] as FiltroEmp[]).map((f) => {
                const ativo = filtro === f;
                return (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => setFiltro(f)}
                    className={`inline-flex h-8 items-center gap-2 rounded-full px-3 text-[13px] font-semibold ${ativo ? 'bg-white text-[#14223d] shadow-sm' : 'text-[#5a6f92]'}`}
                  >
                    {ROTULOS_FILTRO[f]}
                    <span className="rounded-full bg-[#14223d]/10 px-1.5 text-[11px]">{contagemFiltro(f)}</span>
                  </button>
                );
              })}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#5a6f92]" />
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empreendimento" aria-label="Buscar empreendimento" className="h-9 w-64 pl-8" />
            </div>
          </>
        }
      >
        {linhas.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#eef4fd] text-[#2c5fb3]">
              <Building2 className="h-6 w-6" />
            </span>
            <h3 className="text-[15px] font-bold text-[#14223d]">Nada por aqui</h3>
            <p className="text-sm text-[#5a6f92]">{p.empreendimentos.length ? 'Nenhum empreendimento com esse filtro.' : 'Ainda não há simulações.'}</p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#f5f8fd]">
                  <TableHead>Empreendimento</TableHead>
                  <TableHead className="text-right">Simulações</TableHead>
                  <TableHead className="text-right">Aguardando</TableHead>
                  <TableHead className="text-right">Aprovadas</TableHead>
                  <TableHead className="text-right">Em correção</TableHead>
                  <TableHead className="text-right">Taxa</TableHead>
                  <TableHead className="text-right">Valor aprovado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhas.map((e) => (
                  <TableRow key={e.nome}>
                    <TableCell>
                      <div className="font-semibold text-[#14223d]">{e.nome === '—' ? 'Empreendimento não informado' : e.nome}</div>
                      {e.valorAguardando > 0 && <div className="text-[12.5px] text-[#5a6f92]">{real(e.valorAguardando)} aguardando decisão</div>}
                    </TableCell>
                    <TableCell className="text-right">{e.total}</TableCell>
                    <TableCell className="text-right">{e.aguardando}</TableCell>
                    <TableCell className="text-right">{e.aprovadas}</TableCell>
                    <TableCell className="text-right">{e.rejeitadas}</TableCell>
                    <TableCell className="text-right">{e.taxaAprovacao == null ? '—' : `${e.taxaAprovacao}%`}</TableCell>
                    <TableCell className="whitespace-nowrap text-right font-bold text-[#14223d]">{real(e.valorAprovado)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CartaoGeral>
    </div>
  );
}

/** Painel da aba do perfil: cada acesso vê só as métricas das simulações que o banco lhe entrega. */
export function PainelPorPerfil({ aba, registros, nomes, aoAbrirStatus, ocultarValores = false }: Props) {
  const painel =
    aba === 'gerente' ? <Gerente registros={registros} nomes={nomes} />
    : aba === 'geral' ? <Geral registros={registros} aoAbrirStatus={aoAbrirStatus} />
    : <Corretor registros={registros} aoAbrirStatus={aoAbrirStatus} />;
  return <ValoresOcultosContext.Provider value={ocultarValores}>{painel}</ValoresOcultosContext.Provider>;
}
