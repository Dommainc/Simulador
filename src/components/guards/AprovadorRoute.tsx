import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/layout/PageLoader';

interface AprovadorRouteProps {
  children: React.ReactNode;
}

export function AprovadorRoute({ children }: AprovadorRouteProps) {
  const { isAprovador, isLoading } = useAuth();

  if (isLoading) {
    return <PageLoader />;
  }

  if (!isAprovador) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
