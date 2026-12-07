import { Navigate } from 'react-router-dom';
import AdminLayout from './AdminLayout.jsx';
import useAdminSession from './useAdminSession.js';
import '../../styles/admin-ui.css';
import '../../styles/admin-refresh.css';

export default function RequireAdmin() {
  const { status, isAdmin } = useAdminSession();

  if (status === 'checking') {
    return <div className="empty-state" role="status" aria-live="polite">Verificando sessão e permissões...</div>;
  }

  if (!isAdmin) return <Navigate to="/adm" replace />;

  return <div className="admin-shell"><AdminLayout /></div>;
}
