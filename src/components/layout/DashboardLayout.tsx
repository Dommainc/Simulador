import { useEffect, useRef, useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { SidebarProvider, useSidebar } from '@/components/ui/sidebar';
import { AppSidebar } from './AppSidebar';
import { AppHeader } from './AppHeader';
import { Loader2 } from 'lucide-react';

export function DashboardLayout() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // O SidebarProvider continua só pelo estado aberto/fechado: o modo apresentação
  // do Resumo recolhe o menu através dele.
  return (
    <SidebarProvider>
      <Estrutura />
    </SidebarProvider>
  );
}

/**
 * Estrutura do redesign: fundo cinza-azulado claro, menu azul-marinho à esquerda e o
 * conteúdo centralizado em uma coluna de largura máxima.
 */
function Estrutura() {
  const { open, isMobile, openMobile, setOpenMobile } = useSidebar();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const [recolhido, setRecolhido] = useState(false);

  // Cada tela nova começa do topo.
  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="relative flex h-screen w-full bg-gradient-to-b from-[#d9e8fb] via-[#e8f1fd] to-[#f1f6fe] font-jakarta text-[15px] text-[#14223d] antialiased">
      {!isMobile && open && (
        <AppSidebar recolhido={recolhido} onAlternarRecolhido={() => setRecolhido((v) => !v)} />
      )}

      {isMobile && openMobile && (
        <>
          <div className="fixed inset-0 z-40 bg-[rgba(23,42,69,.45)]" onClick={() => setOpenMobile(false)} />
          <div className="fixed inset-y-0 left-0 z-50 shadow-2xl">
            <AppSidebar onNavegou={() => setOpenMobile(false)} />
          </div>
        </>
      )}

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader mostrarMenu={isMobile} onAbrirMenu={() => setOpenMobile(true)} />
        <div ref={scrollerRef} className="relative min-w-0 flex-1 overflow-y-auto px-5 pb-12 pt-1 sm:px-8">
          <div className="mx-auto w-full max-w-[1320px]">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  );
}
