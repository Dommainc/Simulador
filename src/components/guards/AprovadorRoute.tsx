import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Loader2 } from 'lucide-react';

interface AprovadorRouteProps {
  children: React.ReactNode;
}

export function AprovadorRoute({ children }: AprovadorRouteProps) {
  const { isAprovador, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex justify-center items-center min-h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAprovador) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
