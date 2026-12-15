import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BadgeCheck, BadgeDollarSign, ChevronLeft, ChevronRight, ClipboardCheck, FileText, HandCoins, LogOut, Map, Plus, ShieldCheck, Users, Zap, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useContadoresMenu } from '@/hooks/useContadoresMenu';
import { escopoDeSimulacoes, podeAcessarPainel, podeVerMapa } from '@/lib/permissoes';
import { useAcessoComissoes } from '@/lib/comissoes/acesso';
import { comissoesDisponivel, pisoLocal } from '@/lib/comissoes/banco';
import { podeGerirComissoes } from '@/lib/comissoes/permissoes';
// Logo em letra preta sobre fundo transparente; no menu azul-marinho um filtro a pinta de branco.
import logoDomma from '@/assets/logo_preta_horizontal.png';
// Símbolo da Domma em branco, recortado, para usar sobre o azul.
import simboloBranco from '@/assets/simbolo_branco.png';

interface ItemMenu {
  url: string;
  label: string;
  icone: LucideIcon;
  grupo: 'Vendas' | 'Comissões' | 'Gestão';
  contador?: number;
}

interface Props {
  /** Menu reduzido a uma faixa de ícones. */
  recolhido?: boolean;
  /** Mostra o botão de recolher/expandir (só no desktop). */
  onAlternarRecolhido?: () => void;
  /** Chamado depois de navegar: no celular, fecha o menu. */
  onNavegou?: () => void;
}

/** Fundo azul-marinho com uma luz azul no canto, o mesmo tom do cabeçalho do Início. */
const FUNDO = {
  background:
    'radial-gradient(420px 260px at 0% 0%, rgba(57,135,229,.35), transparent 70%),' +
    'linear-gradient(180deg, #0f2140 0%, #0d1b33 55%, #0b1629 100%)',
};
const FOCO = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b]';

// Enquanto a simulação rápida está em andamento, o raio continua amarelo também no mapa de
// disponibilidade (a escolha da unidade faz parte dela). Sai quando o usuário entra em outra tela.
const CHAVE_SIMULACAO_RAPIDA = 'simulacaoRapidaAtiva';
function lerSimulacaoRapidaAtiva(): boolean {
  try {
    return sessionStorage.getItem(CHAVE_SIMULACAO_RAPIDA) === '1';
  } catch {
    return false;
  }
}
function gravarSimulacaoRapidaAtiva(ativa: boolean) {
  try {
    if (ativa) sessionStorage.setItem(CHAVE_SIMULACAO_RAPIDA, '1');
    else sessionStorage.removeItem(CHAVE_SIMULACAO_RAPIDA);
  } catch {
    // Sem armazenamento disponível, o amarelo só aparece na própria simulação rápida.
  }
}

function iniciais(nome: string): string {
  return nome
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/**
 * Menu lateral: faixa contínua azul-marinho, logo da Domma no topo, botão de nova simulação com
 * o raio da simulação rápida, itens agrupados e o usuário logado no rodapé (que leva a
 * Meu perfil e tem a saída do sistema).
 */
export function AppSidebar({ recolhido = false, onAlternarRecolhido, onNavegou }: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const { can, podeAprovar, profile, perfilNome, signOut } = useAuth();
  const { pendentes } = useContadoresMenu();
  const comissoes = useAcessoComissoes();

  // Meu time é de quem acompanha um time sem ver todas as simulações.
  const acompanhaTime = can('times.ver') && escopoDeSimulacoes(can) === 'time';
  const podeSimular = can('simulacoes.criar_livre');
  const emNovaSimulacao = location.pathname.startsWith('/dashboard/nova-simulacao');
  const emSimulacaoRapida = location.pathname.startsWith('/dashboard/simulacao-rapida');
  const noMapa = location.pathname.startsWith('/dashboard/mapa-disponibilidade');
  const nome = profile?.full_name || 'Usuário';

  useEffect(() => {
    if (location.pathname.startsWith('/dashboard/simulacao-rapida')) gravarSimulacaoRapidaAtiva(true);
    else if (!noMapa) gravarSimulacaoRapidaAtiva(false);
  }, [location.pathname, noMapa]);

  const raioAtivo = emSimulacaoRapida || (noMapa && lerSimulacaoRapidaAtiva());

  const itens: ItemMenu[] = [
    { url: '/dashboard', label: 'Simulações', icone: FileText, grupo: 'Vendas' },
    ...(podeVerMapa(can)
      ? [{ url: '/dashboard/mapa-disponibilidade', label: 'Mapa de disponibilidade', icone: Map, grupo: 'Vendas' as const }]
      : []),
    // Módulo de comissões (por enquanto só no ambiente local de teste).
    ...(comissoesDisponivel && comissoes.verProprias
      ? [{ url: '/dashboard/minhas-comissoes', label: 'Minhas comissões', icone: HandCoins, grupo: 'Comissões' as const }]
      : []),
    ...(comissoesDisponivel && podeGerirComissoes(comissoes)
      ? [{ url: '/dashboard/comissoes', label: 'Gestão de comissões', icone: BadgeDollarSign, grupo: 'Comissões' as const }]
      : []),
    // Alçadas da comissão: quem gere o módulo e o gerente de time (por enquanto só no ambiente local).
    ...(pisoLocal && (podeGerirComissoes(comissoes) || can('simulacoes.ver_do_time'))
      ? [{ url: '/dashboard/aprovar-comissoes', label: 'Aprovar comissões', icone: BadgeCheck, grupo: 'Comissões' as const }]
      : []),
    ...(podeAprovar
      ? [{ url: '/dashboard/aprovacoes', label: 'Aprovações', icone: ClipboardCheck, grupo: 'Gestão' as const, contador: pendentes }]
      : []),
    ...(acompanhaTime ? [{ url: '/dashboard/meu-time', label: 'Meu time', icone: Users, grupo: 'Gestão' as const }] : []),
    ...(podeAcessarPainel(can)
      ? [{ url: '/dashboard/admin', label: 'Painel administrativo', icone: ShieldCheck, grupo: 'Gestão' as const }]
      : []),
  ];

  const ir = (url: string) => {
    navigate(url);
    onNavegou?.();
  };

  const novaSimulacao = () => {
    navigate('/dashboard/nova-simulacao', { state: { resetKey: Date.now() } });
    onNavegou?.();
  };

  const sair = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const botaoRecolher = onAlternarRecolhido && (
    <button
      type="button"
      onClick={onAlternarRecolhido}
      aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}
      title={recolhido ? 'Expandir menu' : 'Recolher menu'}
      className="absolute -right-3 top-[30px]z-10 grid h-6 w-6 place-items-center rounded-full border border-[#c9d9f0] bg-white text-[#2c5fb3] shadow-[0_4px_10px_-4px_rgba(13,27,51,.55)] transition-colors hover:border-[#2c5fb3] hover:bg-[#2c5fb3] hover:text-white"
    >
      {recolhido ? <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.5} /> : <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2.5} />}
    </button>
  );

  const renderItem = (item: ItemMenu, mostrarGrupo: boolean) => {
    const ativo = item.url === '/dashboard' ? location.pathname === '/dashboard' : location.pathname.startsWith(item.url);
    const Icone = item.icone;
    const botao = (
      <button
        type="button"
        onClick={() => ir(item.url)}
        aria-current={ativo ? 'page' : undefined}
        aria-label={recolhido ? item.label : undefined}
        title={recolhido ? item.label : undefined}
        className={`relative flex h-11 flex-none items-center rounded-[12px] transition-colors duration-150 ${FOCO} ${
          recolhido ? 'w-11 justify-center' : 'w-full gap-3 px-3 text-left text-[14px]'
        } ${ativo ? 'bg-white font-bold text-[#0d1b33]' : 'font-semibold text-[#c3d2ea] hover:bg-white/[.07] hover:text-white'}`}
      >
        <Icone className={`h-[19px] w-[19px] flex-none ${ativo ? 'text-[#2c5fb3]' : ''}`} strokeWidth={ativo ? 2.25 : 2} />
        {!recolhido && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
        {!!item.contador && !recolhido && (
          <span className="flex h-[22px] min-w-[24px] items-center justify-center rounded-full bg-[#f59e0b] px-1.5 text-[12px] font-extrabold text-[#1a1204]">
            {item.contador}
          </span>
        )}
        {!!item.contador && recolhido && <span className="absolute right-2 top-2 h-[9px] w-[9px] rounded-full bg-[#f59e0b]" />}
      </button>
    );
    return (
      <div key={item.url} className={recolhido ? 'flex w-full flex-col items-center' : ''}>
        {mostrarGrupo && !recolhido && (
          <div className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#8ea3c7]">{item.grupo}</div>
        )}
        {botao}
      </div>
    );
  };

  const grupos = ['Vendas', 'Comissões', 'Gestão'] as const;

  return (
    <div className="relative h-full flex-none">
      <aside
        style={FUNDO}
        className={`flex h-full flex-none flex-col overflow-hidden pb-4 pt-[22px] text-white transition-[width] duration-200 ${
          recolhido ? 'w-[76px] items-center px-3' : 'w-[264px] px-4'
        }`}
      >
        {recolhido ? (
          <div className="mb-5 flex flex-none flex-col items-center gap-2">
            <div className="grid h-11 w-11 place-items-center rounded-[13px] bg-white">
              <img src={simboloBranco} alt="Domma" className="h-auto w-[26px] brightness-0" />
            </div>
            {botaoRecolher}
          </div>
        ) : (
          <div className="flex flex-none items-center gap-3 px-1 pb-[22px]">
            <div className="grid h-[42px] w-[42px] flex-none place-items-center rounded-[13px] bg-white">
              <img src={simboloBranco} alt="" className="h-auto w-[25px] brightness-0" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <img src={logoDomma} alt="Domma" className="h-[13px] w-auto object-contain object-left brightness-0 invert" />
              <span className="text-[10.5px] font-bold uppercase leading-none tracking-[0.2em] text-[#9ec5f4]">Simulador</span>
            </div>
            {botaoRecolher}
          </div>
        )}

        {/* Botão dividido: nova simulação e, no raio, a simulação rápida. */}
        {podeSimular && !recolhido && (
          <div className="mb-6 flex h-[50px] flex-none overflow-hidden rounded-[16px] bg-gradient-to-br from-[#1d3658] via-[#2c5fb3] to-[#3b7ae0] shadow-[0_14px_24px_-14px_rgba(59,122,224,.85)] ring-1 ring-inset ring-white/15">
            {!emNovaSimulacao && (
              <button
                type="button"
                onClick={novaSimulacao}
                className={`flex flex-1 items-center justify-center gap-2 text-[14px] font-bold text-white transition-colors hover:bg-white/10 ${FOCO} focus-visible:ring-inset`}
              >
                <Plus className="h-[18px] w-[18px]" strokeWidth={2.4} />
                Nova simulação
              </button>
            )}
            <button
              type="button"
              onClick={() => ir('/dashboard/simulacao-rapida')}
              aria-label="Simulação rápida"
              title="Simulação rápida"
              aria-current={raioAtivo ? 'page' : undefined}
              className={`flex items-center justify-center gap-2 text-[14px] font-bold transition-colors ${FOCO} focus-visible:ring-inset ${
                emNovaSimulacao ? 'flex-1' : 'w-[54px] flex-none border-l border-white/30'
              } ${raioAtivo ? 'bg-[#f59e0b] text-[#1a1204]' : 'bg-white/10 text-white hover:bg-white/20'}`}
            >
              <Zap className="h-[19px] w-[19px]" strokeWidth={2.25} />
              {emNovaSimulacao && 'Simulação rápida'}
            </button>
          </div>
        )}

        {podeSimular && recolhido && (
          <div className="mb-3 flex flex-none flex-col items-center gap-2">
            {!emNovaSimulacao && (
              <button
                type="button"
                onClick={novaSimulacao}
                aria-label="Nova simulação"
                title="Nova simulação"
                className={`grid h-11 w-11 place-items-center rounded-[12px] bg-gradient-to-br from-[#2c5fb3] to-[#3b7ae0] text-white transition hover:brightness-110 ${FOCO}`}
              >
                <Plus className="h-[19px] w-[19px]" strokeWidth={2.4} />
              </button>
            )}
            <button
              type="button"
              onClick={() => ir('/dashboard/simulacao-rapida')}
              aria-label="Simulação rápida"
              title="Simulação rápida"
              aria-current={raioAtivo ? 'page' : undefined}
              className={`grid h-11 w-11 place-items-center rounded-[12px] transition-colors ${FOCO} ${
                raioAtivo ? 'bg-[#f59e0b] text-[#1a1204]' : 'border border-white/20 text-white hover:bg-white/10'
              }`}
            >
              <Zap className="h-[18px] w-[18px]" strokeWidth={2.25} />
            </button>
            <div className="mt-1 h-px w-8 bg-white/15" />
          </div>
        )}

        <nav className={`flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto pb-2 ${recolhido ? 'w-full items-center' : ''}`}>
          {grupos.map((grupo) => {
            const lista = itens.filter((item) => item.grupo === grupo);
            if (lista.length === 0) return null;
            return (
              <div key={grupo} className={`flex flex-col ${recolhido ? 'w-full items-center gap-1.5' : 'gap-0.5'}`}>
                {recolhido && grupo !== 'Vendas' && <div className="mb-1.5 h-px w-8 bg-white/15" />}
                {lista.map((item, i) => renderItem(item, i === 0))}
              </div>
            );
          })}
        </nav>

        <div
          className={`mt-3 flex flex-none items-center ${
            recolhido ? 'w-full flex-col gap-2' : 'gap-1 rounded-[16px] border border-white/[.08] bg-white/[.06] p-1.5'
          }`}
        >
          <button
            type="button"
            onClick={() => ir('/dashboard/perfil')}
            aria-label="Meu perfil"
            title={recolhido ? 'Meu perfil' : undefined}
            className={`flex min-w-0 items-center gap-2.5 rounded-[12px] p-1 text-left transition-colors hover:bg-white/[.07] ${FOCO} ${
              recolhido ? 'justify-center' : 'flex-1'
            }`}
          >
            <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-gradient-to-br from-[#2c5fb3] to-[#3b7ae0] text-[13px] font-bold text-white">
              {iniciais(nome) || 'U'}
            </span>
            {!recolhido && (
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[13.5px] font-bold text-white">{nome}</span>
                <span className="truncate text-[12px] text-[#a9bbdb]">{perfilNome ?? ''}</span>
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={sair}
            title="Sair"
            aria-label="Sair do sistema"
            className={`grid h-10 w-10 flex-none place-items-center rounded-[12px] text-[#c3d2ea] transition-colors hover:bg-[#fdecec] hover:text-[#b42318] ${FOCO}`}
          >
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      </aside>
    </div>
  );
}
