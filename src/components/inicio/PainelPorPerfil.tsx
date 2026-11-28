import type { ReactNode } from 'react';
import { CircleAlert, Clock, Minus, PenLine, TrendingDown, TrendingUp } from 'lucide-react';
import { formatCurrency } from '@/lib/calculations';
import { valorCurto } from '@/lib/inicio';
import {
  painelCorretor,
  painelGerente,
  painelVisaoGeral,
  type ChaveAba,
  type Funil,
  type PontoMensal,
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

type FiltroStatus = 'rejeitada' | 'rascunho' | 'aguardando_aprovacao';

interface Props {
  aba: ChaveAba;
  registros: RegistroPainel[];
  /** Nome de cada corretor pelo id (usado no painel do gerente). */
  nomes: Record<string, string>;
  /** Leva à lista de simulações já filtrada por um status. */
  aoAbrirStatus?: (status: FiltroStatus) => void;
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
  const maximo = Math.max(...pontos.map((p) => p[campo]), 1);
  const alturaMax = 96;
  const formatar = (p: PontoMensal) => (campo === 'valor' ? valorCurto(p.valor) : String(p.quantidade));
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
                <div>{formatCurrency(p.valor)}</div>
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
            <tr key={p.chave}><td>{p.rotulo}</td><td>{p.quantidade}</td><td>{formatCurrency(p.valor)}</td></tr>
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
  const p = painelCorretor(registros);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Destaque
        rotulo="Aprovado neste mês"
        valor={valorCurto(p.aprovadasNoMes.valor)}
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
  const p = painelGerente(registros, nomes);
  const ranking = p.porCorretor.map((c) => ({
    nome: c.nome,
    valor: c.valorAprovado,
    texto: valorCurto(c.valorAprovado),
    apoio: `${plural(c.total, 'simulação', 'simulações')} · ${c.aprovadas} aprovadas · ${c.rejeitadas} rejeitadas${c.taxaAprovacao == null ? '' : ` · ${c.taxaAprovacao}% de aprovação`}`,
  }));
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Destaque
        rotulo="Aprovado pelo time neste mês"
        valor={valorCurto(p.aprovadasNoMes.valor)}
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

function Geral({ registros }: Pick<Props, 'registros'>) {
  const p = painelVisaoGeral(registros);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Destaque
        rotulo="Valor de venda aprovado"
        valor={valorCurto(p.vgvAprovado)}
        delta={p.variacaoValor}
        apoio={`${plural(p.aprovadasNoMes.quantidade, 'aprovada', 'aprovadas')} em ${nomeDoMes(mesAtual(p.porMes))} · ${plural(p.cancelamentos, 'cancelamento', 'cancelamentos')} no total`}
      >
        <Colunas pontos={p.porMes} campo="valor" titulo="Valor aprovado por mês" />
      </Destaque>

      <div className="grid gap-4">
        <Indicador rotulo="Aprovadas neste mês" valor={p.aprovadasNoMes.quantidade} apoio={valorCurto(p.aprovadasNoMes.valor)} />
        <Indicador rotulo="Taxa de aprovação" valor={p.funil.taxaAprovacao == null ? '—' : `${p.funil.taxaAprovacao}%`} apoio="das simulações já decididas" />
      </div>

      <Cartao titulo="Funil geral" subtitulo="Do rascunho à aprovação">
        <FunilEtapas f={p.funil} />
      </Cartao>

      <Cartao titulo="Aprovado por empreendimento" subtitulo="Valor de venda das aprovadas" className="lg:col-span-2">
        <Ranking
          itens={p.porEmpreendimento.map((e) => ({ nome: e.nome, valor: e.valor, texto: valorCurto(e.valor), apoio: plural(e.quantidade, 'aprovada', 'aprovadas') }))}
          vazio="Nenhuma simulação aprovada ainda."
        />
      </Cartao>
    </div>
  );
}

/** Painel da aba do perfil: cada acesso vê só as métricas das simulações que o banco lhe entrega. */
export function PainelPorPerfil({ aba, registros, nomes, aoAbrirStatus }: Props) {
  if (aba === 'gerente') return <Gerente registros={registros} nomes={nomes} />;
  if (aba === 'geral') return <Geral registros={registros} />;
  return <Corretor registros={registros} aoAbrirStatus={aoAbrirStatus} />;
}
