import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/layout/PageLoader';
import { podeVerMapa } from '@/lib/permissoes';

interface MapaGuardProps {
  children: React.ReactNode;
}

/**
 * "Ver o mapa de disponibilidade" era uma permissão que todo perfil marcava e
 * nada no sistema conferia — abrir a página não passava por ela em lugar
 * nenhum. Este guard é o que faz o checkbox valer alguma coisa.
 */
export function MapaGuard({ children }: MapaGuardProps) {
  const { can, isLoading } = useAuth();

  if (isLoading) {
    return <PageLoader />;
  }

  if (!podeVerMapa(can)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
