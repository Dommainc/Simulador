import { useNavigate } from 'react-router-dom';
import { Bell, Menu } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useContadoresMenu } from '@/hooks/useContadoresMenu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface Props {
  /** Mostra o botão que abre o menu lateral (telas estreitas). */
  mostrarMenu: boolean;
  onAbrirMenu: () => void;
}

/**
 * Barra superior fina do redesign: no celular, o botão do menu; no desktop, só as
 * notificações. Nova simulação e o usuário logado ficam na sidebar.
 */
export function AppHeader({ mostrarMenu, onAbrirMenu }: Props) {
  const navigate = useNavigate();
  const { podeAprovar } = useAuth();
  const { pendentes } = useContadoresMenu();

  return (
    <header className="flex h-14 flex-none items-center gap-3 px-5 sm:px-8">
      {mostrarMenu && (
        <button
          type="button"
          onClick={onAbrirMenu}
          aria-label="Abrir menu"
          className="grid h-10 w-10 flex-none place-items-center rounded-[10px] border border-[#d6e3f5] bg-white text-[#14223d] hover:bg-[#e9f1fc]"
        >
          <Menu className="h-5 w-5" />
        </button>
      )}

      <div className="flex-1" />

      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Notificações"
            className="relative grid h-10 w-10 flex-none place-items-center rounded-full border border-[#d6e3f5] bg-white text-[#44587c] transition-colors hover:bg-[#e9f1fc] hover:text-[#14223d]"
          >
            <Bell className="h-[18px] w-[18px]" />
            {pendentes > 0 && <span className="absolute right-[9px] top-[8px] h-2 w-2 rounded-full bg-[#e5484d] ring-2 ring-white" />}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[340px] rounded-2xl border-[#d6e3f5] p-2.5 shadow-[0_24px_60px_-20px_rgba(23,42,69,.35)]">
          <div className="px-3 py-2.5 font-bold text-[#14223d]">Notificações</div>
          {podeAprovar && pendentes > 0 ? (
            <button
              type="button"
              onClick={() => navigate('/dashboard/aprovacoes')}
              className="w-full rounded-[10px] px-3 py-[11px] text-left text-sm leading-snug hover:bg-[#e9f1fc]"
            >
              <b className="text-[#14223d]">
                {pendentes} {pendentes === 1 ? 'simulação aguardando' : 'simulações aguardando'} aprovação
              </b>
              <div className="text-[13px] text-[#5a6f92]">Abrir a fila de aprovações</div>
            </button>
          ) : (
            <div className="px-3 py-[11px] text-sm text-[#5a6f92]">Nenhuma notificação no momento.</div>
          )}
        </PopoverContent>
      </Popover>
    </header>
  );
}
