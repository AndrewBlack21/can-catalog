import { Navigate, Outlet } from 'react-router-dom';
import useAdminSession from './useAdminSession.js';
import '../../styles/admin-ui.css';

export default function RequireAdmin() {
  const { status, isAdmin } = useAdminSession();

  if (status === 'checking') {
    return <div className="empty-state" role="status" aria-live="polite">Verificando sessão e permissões...</div>;
  }

  if (!isAdmin) return <Navigate to="/adm" replace />;

  return <div className="admin-shell"><Outlet /></div>;
}
