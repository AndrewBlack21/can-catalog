import { Navigate, Outlet } from 'react-router-dom';
import useAdminSession from './useAdminSession.js';

export default function RequireAdmin() {
  const { status, isAdmin } = useAdminSession();

  if (status === 'checking') {
    return <div className="empty-state" role="status" aria-live="polite">Verificando sessão e permissões...</div>;
  }

  if (!isAdmin) return <Navigate to="/adm" replace />;

  return <Outlet />;
}
