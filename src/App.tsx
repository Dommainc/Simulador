import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { AdminRoute } from "@/components/guards/AdminRoute";
import { AprovadorRoute } from "@/components/guards/AprovadorRoute";
import { NovaSimulacaoGuard } from "@/components/guards/NovaSimulacaoGuard";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import MeusRegistros from "./pages/MeusRegistros";
import NovaSimulacao from "./pages/NovaSimulacao";
import Perfil from "./pages/Perfil";
import AdminPanel from "./pages/admin/AdminPanel";
import GerenteMeuTime from "./pages/GerenteMeuTime";
import MapaDisponibilidade from "./pages/MapaDisponibilidade";
import Aprovacoes from "./pages/Aprovacoes";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            {/* Public routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            
            {/* Protected routes with Dashboard layout */}
            <Route path="/dashboard" element={<DashboardLayout />}>
              <Route index element={<MeusRegistros />} />
              <Route path="nova-simulacao" element={<NovaSimulacaoGuard><NovaSimulacao /></NovaSimulacaoGuard>} />
              <Route path="perfil" element={<Perfil />} />
              <Route path="admin" element={<AdminRoute><AdminPanel /></AdminRoute>} />
              <Route path="meu-time" element={<GerenteMeuTime />} />
              <Route path="mapa-disponibilidade" element={<MapaDisponibilidade />} />
              <Route path="aprovacoes" element={<AprovadorRoute><Aprovacoes /></AprovadorRoute>} />
            </Route>
            
            {/* Redirect root to dashboard */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            
            {/* 404 */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
