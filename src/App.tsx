import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageLoader } from "@/components/layout/PageLoader";
import { AdminRoute } from "@/components/guards/AdminRoute";
import { AprovadorRoute } from "@/components/guards/AprovadorRoute";
import { NovaSimulacaoGuard } from "@/components/guards/NovaSimulacaoGuard";
import { MapaGuard } from "@/components/guards/MapaGuard";

// Cada página vira um chunk separado, buscado só quando a rota é visitada.
// Antes disso o build inteiro saía num arquivo só de ~2,3 MB: um corretor
// abrindo "Nova Simulação" baixava as 7 abas do painel admin, o Mapa de
// Disponibilidade, Aprovações e as bibliotecas de PDF/DOCX/planilha juntas,
// mesmo sem nunca tocar nelas. AdminPanel puxa sozinho o maior peso (Corretores,
// Empreendimentos e as demais abas do admin, ~2500 linhas ao todo) — isolá-lo
// custa zero a quem não é admin.
const Login = lazy(() => import("./pages/Login"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const MeusRegistros = lazy(() => import("./pages/MeusRegistros"));
const NovaSimulacao = lazy(() => import("./pages/NovaSimulacao"));
const SimulacaoRapida = lazy(() => import("./pages/SimulacaoRapida"));
const Perfil = lazy(() => import("./pages/Perfil"));
const AdminPanel = lazy(() => import("./pages/admin/AdminPanel"));
const GerenteMeuTime = lazy(() => import("./pages/GerenteMeuTime"));
const MapaDisponibilidade = lazy(() => import("./pages/MapaDisponibilidade"));
const Aprovacoes = lazy(() => import("./pages/Aprovacoes"));
const NotFound = lazy(() => import("./pages/NotFound"));
// Módulo de comissões: o PDF da OS (react-pdf) fica no chunk dessas páginas, carregado só por quem as abre.
const GestaoComissoes = lazy(() => import("./pages/comissoes/GestaoComissoes"));
const MinhasComissoes = lazy(() => import("./pages/comissoes/MinhasComissoes"));
const AprovarComissoes = lazy(() => import("./pages/comissoes/AprovarComissoes"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Sem isto o padrão é staleTime: 0 — toda vez que um componente que usa
      // useQuery remonta (ex.: trocar de etapa no wizard e voltar), ele refaz a
      // busca do zero mesmo que os dados não tenham mudado. 60s cobre bem dados
      // que mudam por ação de admin (empreendimentos, evolução de obra), não por
      // segundo a segundo.
      staleTime: 60_000,
      retry: 1,
    },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Public routes */}
              <Route path="/login" element={<Login />} />
              <Route path="/reset-password" element={<ResetPassword />} />

              {/* Protected routes with Dashboard layout */}
              <Route path="/dashboard" element={<DashboardLayout />}>
                <Route index element={<MeusRegistros />} />
                <Route path="nova-simulacao" element={<NovaSimulacaoGuard><NovaSimulacao /></NovaSimulacaoGuard>} />
                <Route path="simulacao-rapida" element={<SimulacaoRapida />} />
                <Route path="perfil" element={<Perfil />} />
                <Route path="admin" element={<AdminRoute><AdminPanel /></AdminRoute>} />
                <Route path="meu-time" element={<GerenteMeuTime />} />
                <Route path="mapa-disponibilidade" element={<MapaGuard><MapaDisponibilidade /></MapaGuard>} />
                <Route path="aprovacoes" element={<AprovadorRoute><Aprovacoes /></AprovadorRoute>} />
                {/* Cada página confere a permissão (e o servidor confere de novo a cada pedido). */}
                <Route path="comissoes" element={<GestaoComissoes />} />
                <Route path="minhas-comissoes" element={<MinhasComissoes />} />
                <Route path="aprovar-comissoes" element={<AprovarComissoes />} />
              </Route>

              {/* Redirect root to dashboard */}
              <Route path="/" element={<Navigate to="/dashboard" replace />} />

              {/* 404 */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
