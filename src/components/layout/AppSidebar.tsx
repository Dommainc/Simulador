import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ClipboardCheck, Home, LogOut, Map, Plus, ShieldCheck, Users, Zap, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useContadoresMenu } from '@/hooks/useContadoresMenu';
import { escopoDeSimulacoes, podeAcessarPainel, podeVerMapa } from '@/lib/permissoes';
// Logo em letra preta sobre fundo transparente (versão escura do logo_branca_horizontal).
import logoDomma from '@/assets/logo_preta_horizontal.png';
// Símbolo da Domma em branco, recortado, para usar sobre o azul.
import simboloBranco from '@/assets/simbolo_branco.png';

interface ItemMenu {
  url: string;
  label: string;
  icone: LucideIcon;
  grupo: 'Vendas' | 'Gestão';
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
 * Menu lateral do redesign: fundo branco, logo da Domma no topo, botão de nova
 * simulação em destaque, itens agrupados em Vendas e Gestão e o usuário logado no
 * rodapé (que leva a Meu perfil e tem a saída do sistema).
 */
export function AppSidebar({ recolhido = false, onAlternarRecolhido, onNavegou }: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const { can, podeAprovar, profile, perfilNome, signOut } = useAuth();
  const { pendentes } = useContadoresMenu();

  // Meu time é de quem acompanha um time sem ver todas as simulações.
  const acompanhaTime = can('times.ver') && escopoDeSimulacoes(can) === 'time';
  const emNovaSimulacao = location.pathname.startsWith('/dashboard/nova-simulacao');
  const emSimulacaoRapida = location.pathname.startsWith('/dashboard/simulacao-rapida');
  const nome = profile?.full_name || 'Usuário';

  const itens: ItemMenu[] = [
    { url: '/dashboard', label: 'Início', icone: Home, grupo: 'Vendas' },
    ...(podeVerMapa(can)
      ? [{ url: '/dashboard/mapa-disponibilidade', label: 'Mapa de disponibilidade', icone: Map, grupo: 'Vendas' as const }]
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
      className="absolute -right-3 top-[30px] z-10 grid h-6 w-6 place-items-center rounded-full border border-[#c9d9f0] bg-white text-[#2c5fb3] shadow-[0_4px_10px_-4px_rgba(44,95,179,.55)] transition-colors hover:border-[#2c5fb3] hover:bg-[#2c5fb3] hover:text-white"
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
        className={`relative flex flex-none items-center transition-colors duration-150 ${
          recolhido
            ? `h-11 w-11 justify-center rounded-[10px] ${
                ativo
                  ? 'bg-gradient-to-br from-[#2c5fb3] to-[#3b7ae0] text-white shadow-[0_6px_14px_-8px_rgba(44,95,179,.9)]'
                  : 'text-[#2c5fb3] hover:bg-[#dbe9fc]'
              }`
            : `h-10 w-full gap-3 rounded-[10px] px-3 text-left text-[14px] ${
                ativo
                  ? 'bg-gradient-to-r from-[#2c5fb3] to-[#3b7ae0] font-semibold text-white shadow-[0_6px_14px_-8px_rgba(44,95,179,.9)]'
                  : 'font-medium text-[#33496e] hover:bg-[#dbe9fc] hover:text-[#14223d]'
              }`
        }`}
      >
        <Icone
          className={`h-[18px] w-[18px] flex-none ${ativo ? '' : 'text-[#2c5fb3]'}`}
          strokeWidth={ativo ? 2.25 : 2}
        />
        {!recolhido && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
        {!!item.contador && !recolhido && (
          <span
            className={`flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11.5px] font-bold ${
              ativo ? 'bg-white text-[#2c5fb3]' : 'bg-[#f59e0b] text-white'
            }`}
          >
            {item.contador}
          </span>
        )}
        {!!item.contador && recolhido && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#e5484d]" />}
      </button>
    );
    return (
      <div key={item.url} className={recolhido ? 'flex w-full flex-col items-center' : ''}>
        {mostrarGrupo && !recolhido && (
          <div className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#7d90b0]">{item.grupo}</div>
        )}
        {botao}
      </div>
    );
  };

  const grupos = ['Vendas', 'Gestão'] as const;

  return (
    <div className="relative h-full flex-none">
    <aside
      className={`flex h-full flex-none flex-col overflow-hidden border-r border-[#c9d9f0] bg-gradient-to-b from-white via-[#f3f8ff] to-[#e3eefc] py-[22px] transition-[width] duration-200 ${
        recolhido ? 'w-[76px] items-center px-3' : 'w-[252px] px-4'
      }`}
    >
      {recolhido ? (
        <div className="mb-5 grid h-11 w-11 flex-none place-items-center rounded-[14px] bg-gradient-to-br from-[#1d3658] via-[#2c5fb3] to-[#3b7ae0] shadow-[0_10px_20px_-10px_rgba(44,95,179,.85)]">
          <img src={simboloBranco} alt="Domma" className="h-auto w-[26px]" />
        </div>
      ) : (
        <div className="flex items-center gap-3 px-1 pb-5">
          <div className="grid h-10 w-10 flex-none place-items-center rounded-[12px] bg-gradient-to-br from-[#1d3658] via-[#2c5fb3] to-[#3b7ae0] shadow-[0_8px_16px_-8px_rgba(44,95,179,.85)]">
            <img src={simboloBranco} alt="" className="h-auto w-6" />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <img src={logoDomma} alt="Domma" className="h-[13px] w-auto object-contain object-left" />
            <span className="text-[10.5px] font-bold uppercase leading-none tracking-[0.2em] text-[#2c5fb3]">Simulador</span>
          </div>
        </div>
      )}

      {can('simulacoes.criar_livre') && !emNovaSimulacao && (
        <button
          type="button"
          onClick={novaSimulacao}
          aria-label="Nova simulação"
          title={recolhido ? 'Nova simulação' : undefined}
          className={`flex flex-none items-center justify-center gap-2 bg-gradient-to-br from-[#1d3658] via-[#2c5fb3] to-[#3b7ae0] font-semibold text-white shadow-[0_10px_20px_-8px_rgba(44,95,179,.75)] transition hover:brightness-110 ${
            recolhido ? 'mb-5 h-11 w-11 rounded-[14px]' : 'mb-5 h-11 w-full rounded-[12px] text-[14px]'
          }`}
        >
          <Plus className="h-[18px] w-[18px]" strokeWidth={2.25} />
          {!recolhido && 'Nova simulação'}
        </button>
      )}

      {can('simulacoes.criar_livre') && (
        <button
          type="button"
          onClick={() => ir('/dashboard/simulacao-rapida')}
          aria-label="Simulação rápida"
          title={recolhido ? 'Simulação rápida' : undefined}
          aria-current={emSimulacaoRapida ? 'page' : undefined}
          className={`-mt-2 flex flex-none items-center justify-center gap-2 border font-semibold transition-colors ${
            emSimulacaoRapida
              ? 'border-[#2c5fb3] bg-[#dbe9fc] text-[#1d3658]'
              : 'border-[#c9d9f0] bg-white text-[#2c5fb3] hover:bg-[#dbe9fc]'
          } ${recolhido ? 'mb-5 h-11 w-11 rounded-[14px]' : 'mb-5 h-10 w-full rounded-[12px] text-[13.5px]'}`}
        >
          <Zap className="h-[17px] w-[17px]" strokeWidth={2.25} />
          {!recolhido && 'Simulação rápida'}
        </button>
      )}

      <nav
        className={`flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto pb-2 ${recolhido ? 'w-full items-center' : ''}`}
      >
        {grupos.map((grupo) => {
          const lista = itens.filter((item) => item.grupo === grupo);
          if (lista.length === 0) return null;
          return (
            <div key={grupo} className={`flex flex-col ${recolhido ? 'w-full items-center gap-1.5' : 'gap-0.5'}`}>
              {recolhido && grupo === 'Gestão' && <div className="mx-auto my-1.5 h-px w-8 rounded-full bg-[#c9d9f0]" />}
              {lista.map((item, i) => renderItem(item, i === 0))}
            </div>
          );
        })}
      </nav>

      <div className={`mt-3 flex items-center border-t border-[#d6e3f5] pt-3.5 ${recolhido ? 'w-full flex-col gap-2' : 'gap-2.5'}`}>
        <button
          type="button"
          onClick={() => ir('/dashboard/perfil')}
          aria-label="Meu perfil"
          title={recolhido ? 'Meu perfil' : undefined}
          className={`flex min-w-0 items-center gap-2.5 rounded-xl p-1.5 text-left transition-colors hover:bg-[#e9f1fc] ${
            recolhido ? 'justify-center' : 'flex-1'
          }`}
        >
          <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-gradient-to-br from-[#2c5fb3] to-[#3b7ae0] text-[13px] font-bold text-white">
            {iniciais(nome) || 'U'}
          </span>
          {!recolhido && (
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13.5px] font-semibold text-[#14223d]">{nome}</span>
              <span className="truncate text-[12px] text-[#5a6f92]">{perfilNome ?? ''}</span>
            </span>
          )}
        </button>
        {(
          <button
            type="button"
            onClick={sair}
            title="Sair"
            aria-label="Sair do sistema"
            className="grid h-[34px] w-[34px] flex-none place-items-center rounded-[10px] text-[#5a6f92] transition-colors hover:bg-[#fdecec] hover:text-[#b42318]"
          >
            <LogOut className="h-[17px] w-[17px]" />
          </button>
        )}
      </div>
    </aside>
    {botaoRecolher}
    </div>
  );
}
