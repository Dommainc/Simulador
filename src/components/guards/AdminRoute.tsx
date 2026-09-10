import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/layout/PageLoader';
import { podeAcessarPainel } from '@/lib/permissoes';

interface AdminRouteProps {
  children: React.ReactNode;
}

/**
 * Painel administrativo: entra quem tem permissão para alguma das abas. Cada aba
 * decide, sozinha, se aparece.
 */
export function AdminRoute({ children }: AdminRouteProps) {
  const { can, isLoading } = useAuth();

  if (isLoading) {
    return <PageLoader />;
  }

  if (!podeAcessarPainel(can)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
