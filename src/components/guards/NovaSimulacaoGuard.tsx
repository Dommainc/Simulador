import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import type { ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

export function NovaSimulacaoGuard({ children }: Props) {
  const { isAdmin, isGerente } = useAuth();
  const location = useLocation();
  const state = location.state as any;

  const canAccess =
    isGerente ||
    isAdmin ||
    state?._fromMapa === true ||
    state?.loadSimulation?._fromMapa === true ||
    state?.simulationId != null;

  if (!canAccess) {
    return <Navigate to="/dashboard/mapa-disponibilidade" replace />;
  }

  return <>{children}</>;
}
