import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { CabecalhoPagina } from '@/components/layout/shell/CabecalhoPagina';
import { useAuth } from '@/contexts/AuthContext';
import { useContadoresMenu } from '@/hooks/useContadoresMenu';
import type { Pode } from '@/lib/permissoes';
import AdminUsuarios from './AdminUsuarios';
import AdminCorretores from './AdminCorretores';
import AdminSimulacoes from './AdminSimulacoes';
import AdminEmpreendimentos from './AdminEmpreendimentos';
import AdminCCA from './AdminCCA';
import AdminTimes from './AdminTimes';
import AdminSincronizacao from './AdminSincronizacao';
import AdminPerfis from './AdminPerfis';
import AdminConferenciaCV from './AdminConferenciaCV';
import AdminParametros from './AdminParametros';
import AdminMetas from './AdminMetas';
import { SecoesComissoes } from './AdminComissoes';
import { comissoesDisponivel, pisoLocal } from '@/lib/comissoes/banco';
import { acessoComissoes, podeGerirComissoes } from '@/lib/comissoes/permissoes';
import { podeConfigurarReservaCv, reservaCvDisponivel } from '@/lib/reservaCvConfig';
import { agruparPorArea, itensVisiveis, resolverAberto, type AreaId, type GrupoVisivel, type ItemVisivel } from '@/lib/painelAdmin';

const FOCO = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1f5fe0] focus-visible:ring-offset-2';

/** O conteúdo de cada item (e parte) do painel. As telas são as mesmas de antes, só mudaram de lugar. */
function conteudo(item: string, parte: string | undefined): ReactNode {
  switch (item) {
    case 'usuarios':
      return parte === 'corretores' ? <AdminCorretores /> : <AdminUsuarios />;
    case 'perfis':
      return <AdminPerfis />;
    case 'times':
      return <AdminTimes />;
    case 'simulacoes':
      return <AdminSimulacoes />;
    case 'conferencia':
      return <AdminConferenciaCV />;
    case 'empreendimentos':
      return <AdminEmpreendimentos />;
    case 'cca':
      return <AdminCCA />;
    case 'cv':
      if (parte === 'comissoes') return <SecoesComissoes ids={['cv']} />;
      return <AdminSincronizacao />;
    case 'reservas':
      return <AdminParametros />;
    case 'metas':
      return <AdminMetas />;
    case 'sienge':
      return <SecoesComissoes ids={['sienge']} />;
    case 'regras':
      return <SecoesComissoes ids={['regras']} />;
    case 'beneficiarios':
      return <SecoesComissoes ids={['beneficiarios']} />;
    case 'empresas':
      return <SecoesComissoes ids={['empresas', 'centros-custo']} />;
    case 'fixos':
      return <SecoesComissoes ids={['fixos']} />;
    default:
      return null;
  }
}

export default function AdminPanel() {
  const { can } = useAuth();
  const { pendentes } = useContadoresMenu();
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState('');

  const itens = useMemo(() => itensVisiveis({
    pode: can,
    gereComissoes: comissoesDisponivel && podeGerirComissoes(acessoComissoes((c) => can(c as Parameters<Pode>[0]), { pisoLocal, temCorretorCv: false })),
    configuraReserva: reservaCvDisponivel && podeConfigurarReservaCv(can),
  }), [can]);
  const lista = useMemo(() => itens.filter((i) => i.id !== 'geral'), [itens]);
  const grupos = useMemo(() => agruparPorArea(lista), [lista]);

  // O item aberto vai na URL (?aba=cv&sub=sincronizacao), para outras telas poderem apontar direto para ele.
  // Sem ?aba= abre o Início (pendências e situação de tudo).
  const { item, parte } = resolverAberto(params.get('aba'), params.get('sub'), itens);
  const abrir = (id: string, sub?: string) => setParams(sub ? { aba: id, sub } : { aba: id }, { replace: true });
  const inicio = !item || item.id === 'geral';
  const areaAtual = inicio ? undefined : grupos.find((g) => g.area.id === item.area);

  const pendentesVisiveis = lista.some((i) => i.id === 'simulacoes') ? pendentes : 0;
  const contadorDa = (areaId: AreaId) => (areaId === 'vendas' ? pendentesVisiveis : 0);

  return (
    <div className="space-y-7 animate-fade-in">
      <CabecalhoPagina sobretitulo="Configurações" titulo="Painel administrativo" />

      {lista.length === 0 ? (
        <p className="text-sm text-[#5b6b8a]">Você não tem acesso a nenhuma área do painel.</p>
      ) : (
        <div className="flex flex-col gap-6">
          <nav aria-label="Áreas do painel" className="flex flex-wrap gap-1.5 rounded-[16px] border border-[#e6ebf4] bg-white p-1.5">
            <BotaoArea ativo={inicio} nome="Início" onClick={() => setParams({}, { replace: true })} />
            {grupos.map((g) => (
              <BotaoArea
                key={g.area.id}
                ativo={areaAtual?.area.id === g.area.id}
                nome={g.area.nome}
                contador={contadorDa(g.area.id)}
                onClick={() => abrir(g.itens[0].id)}
              />
            ))}
          </nav>

          <main className="min-w-0">
            {inicio || !areaAtual || !item ? (
              <Inicio grupos={grupos} pendentes={pendentesVisiveis} busca={busca} onBusca={setBusca} onAbrir={abrir} />
            ) : (
              <section className="flex flex-col gap-5">
                <p className="text-[14.5px] text-[#5b6b8a]">{areaAtual.area.descricao}</p>
                {areaAtual.itens.length > 1 && (
                  <div role="tablist" aria-label={`Módulos de ${areaAtual.area.nome}`} className="flex flex-wrap border-b border-[#dfe5f1]">
                    {areaAtual.itens.map((i) => {
                      const ativa = i.id === item.id;
                      return (
                        <button
                          key={i.id}
                          type="button"
                          role="tab"
                          aria-selected={ativa}
                          onClick={() => abrir(i.id)}
                          className={`-mb-px h-11 border-b-[3px] px-[18px] text-[14.5px] font-bold transition-colors ${FOCO} ${ativa ? 'border-[#1f5fe0] text-[#14378a]' : 'border-transparent text-[#5b6b8a] hover:text-[#14223d]'}`}
                        >
                          {i.rotulo}
                          {i.id === 'simulacoes' && pendentes > 0 && (
                            <span className="ml-2 inline-grid h-[20px] min-w-[20px] place-items-center rounded-full bg-[#14378a] px-1.5 text-[12px] font-extrabold text-white">{pendentes}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
                <TelaDoItem item={item} parte={parte} onParte={(p) => abrir(item.id, p)} />
              </section>
            )}
          </main>
        </div>
      )}
    </div>
  );
}

function BotaoArea({ ativo, nome, contador = 0, onClick }: { ativo: boolean; nome: string; contador?: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={ativo ? 'page' : undefined}
      className={`flex h-11 items-center gap-2 rounded-xl px-4 text-[14.5px] font-extrabold transition-colors ${FOCO} ${ativo ? 'bg-[#1f5fe0] text-white' : 'text-[#2b3954] hover:bg-[#eef1f8]'}`}
    >
      {nome}
      {contador > 0 && (
        <span className={`grid h-[20px] min-w-[20px] place-items-center rounded-full px-1.5 text-[12px] font-extrabold ${ativo ? 'bg-white text-[#14378a]' : 'bg-[#14378a] text-white'}`}>{contador}</span>
      )}
    </button>
  );
}

function Inicio({ grupos, pendentes, busca, onBusca, onAbrir }: { grupos: GrupoVisivel[]; pendentes: number; busca: string; onBusca: (v: string) => void; onAbrir: (id: string, sub?: string) => void }) {
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const filtrados = grupos
    .map((g) => ({ ...g, itens: g.itens.filter((i) => !termo || `${i.rotulo} ${g.area.nome} ${i.partes.map((p) => p.rotulo).join(' ')}`.toLocaleLowerCase('pt-BR').includes(termo)) }))
    .filter((g) => g.itens.length > 0);
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3 rounded-[18px] border border-[#e6ebf4] bg-white px-6 py-4">
        <span className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-[#14378a]">Precisa de atenção</span>
        {pendentes > 0 ? (
          <>
            <span className="min-w-[220px] flex-1 text-[15px] font-semibold text-[#14223d]">
              {pendentes === 1 ? '1 simulação aguardando aprovação' : `${pendentes} simulações aguardando aprovação`}
            </span>
            <button type="button" onClick={() => onAbrir('simulacoes')} className={`h-10 rounded-[10px] border border-[#cfd8ea] bg-white px-4 text-[14px] font-bold text-[#14223d] hover:bg-[#f7f9fd] ${FOCO}`}>Abrir</button>
          </>
        ) : (
          <span className="flex-1 text-[15px] text-[#5b6b8a]">Nada pendente por aqui.</span>
        )}
      </div>

      <label className="flex h-[48px] max-w-[560px] items-center gap-2.5 rounded-[14px] border border-[#dfe5f1] bg-white px-4 focus-within:ring-2 focus-within:ring-[#1f5fe0]">
        <Search className="h-4 w-4 flex-none text-[#5b6b8a]" aria-hidden="true" />
        <span className="sr-only">Buscar configuração</span>
        <input
          type="search"
          value={busca}
          onChange={(e) => onBusca(e.target.value)}
          placeholder="Buscar: perfil, regra, CCA, sincronização…"
          className="min-w-0 flex-1 bg-transparent text-[15px] text-[#14223d] outline-none placeholder:text-[#7c8aa5]"
        />
      </label>

      <div className="overflow-hidden rounded-[18px] border border-[#e6ebf4] bg-white">
        {filtrados.map((g) => (
          <div key={g.area.id}>
            <div className="flex items-center gap-2 border-t border-[#eef1f7] bg-[#f4f6fb] px-4 py-2.5 first:border-t-0">
              <span className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-[#3a4a6b]">{g.area.nome} · {g.itens.length}</span>
            </div>
            {g.itens.map((i) => {
              const atencao = i.id === 'simulacoes' && pendentes > 0;
              return (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => onAbrir(i.id)}
                  className={`grid min-h-[56px] w-full grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_auto] items-center gap-3 border-t border-[#eef1f7] bg-white px-4 py-2.5 text-left text-[14.5px] hover:bg-[#f7f9fd] ${FOCO}`}
                >
                  <span className="font-extrabold text-[#14223d]">{i.rotulo}</span>
                  <span className="text-[#3a4a6b]">{atencao ? (pendentes === 1 ? '1 aguardando aprovação' : `${pendentes} aguardando aprovação`) : i.partes.length > 1 ? i.partes.map((p) => p.rotulo).join(' · ') : g.area.descricao}</span>
                  <span className={`text-[13.5px] font-bold ${atencao ? 'text-[#14378a]' : 'text-[#5b6b8a]'}`}>{atencao ? 'Pendente' : 'Ativo'}</span>
                </button>
              );
            })}
          </div>
        ))}
        {filtrados.length === 0 && <p className="px-4 py-5 text-sm text-[#5b6b8a]">Nada encontrado para “{busca}”.</p>}
      </div>
    </section>
  );
}

function TelaDoItem({ item, parte, onParte }: { item: ItemVisivel; parte: string | undefined; onParte: (p: string) => void }) {
  return (
    <section className="flex flex-col gap-5">
      {item.partes.length > 1 && (
        <div role="tablist" aria-label={`Partes de ${item.rotulo}`} className="flex flex-wrap gap-1.5 self-start rounded-[14px] bg-[#e9edf5] p-1.5">
          {item.partes.map((p) => {
            const ativa = p.id === parte;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={ativa}
                onClick={() => onParte(p.id)}
                className={`h-[38px] rounded-[10px] px-4 text-[14px] transition-colors ${FOCO} ${ativa ? 'bg-white font-extrabold text-[#14378a] shadow-sm' : 'font-bold text-[#3a4a6b] hover:bg-white/60'}`}
              >
                {p.rotulo}
              </button>
            );
          })}
        </div>
      )}

      <div key={`${item.id}:${parte ?? ''}`}>{conteudo(item.id, parte)}</div>
    </section>
  );
}
