import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import type { ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

/**
 * Sem "iniciar simulação livremente", a simulação começa pela escolha da unidade
 * no mapa — ou reabrindo uma já existente, ou duplicando uma (Meus Registros).
 */
export function NovaSimulacaoGuard({ children }: Props) {
  const { can } = useAuth();
  const location = useLocation();
  const state = location.state as any;

  const canAccess =
    can('simulacoes.criar_livre') ||
    state?._fromMapa === true ||
    state?.loadSimulation?._fromMapa === true ||
    state?.loadSimulation?._duplicada === true ||
    state?.simulationId != null;

  if (!canAccess) {
    return <Navigate to="/dashboard/mapa-disponibilidade" replace />;
  }

  return <>{children}</>;
}
