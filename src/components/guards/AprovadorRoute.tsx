import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/layout/PageLoader';

interface AprovadorRouteProps {
  children: React.ReactNode;
}

export function AprovadorRoute({ children }: AprovadorRouteProps) {
  const { can, isLoading } = useAuth();

  if (isLoading) {
    return <PageLoader />;
  }

  if (!can('simulacoes.aprovar')) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
