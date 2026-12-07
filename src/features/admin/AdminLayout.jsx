import { NavLink, Outlet, useLocation } from 'react-router-dom';
import AdminToaster from '../../components/ui/AdminToaster.jsx';
import {
  LayoutDashboard,
  Package,
  Calculator,
  ClipboardList,
  ShoppingBag,
  Wallet,
  CreditCard,
  ChartNoAxesCombined,
  Printer,
  Layers3,
  ChevronRight,
} from 'lucide-react';

const groups = [
  {
    label: 'Visão geral',
    items: [{ to: '/adm/painel', label: 'Painel', icon: LayoutDashboard }],
  },
  {
    label: 'Operação',
    items: [
      { to: '/adm/orcamentos', label: 'Orçamentos', icon: ClipboardList },
      { to: '/adm/vendas', label: 'Vendas', icon: ShoppingBag },
      { to: '/adm/producao', label: 'Produção', icon: Printer },
      { to: '/adm/producao/lotes', label: 'Lotes de produção', icon: Layers3 },
    ],
  },
  {
    label: 'Financeiro',
    items: [
      { to: '/adm/resultado', label: 'Resultado', icon: ChartNoAxesCombined },
      { to: '/adm/gastos', label: 'Gastos', icon: Wallet },
      { to: '/adm/infinitepay', label: 'InfinitePay', icon: CreditCard },
    ],
  },
  {
    label: 'Ferramentas',
    items: [{ to: '/adm/orcamento-3d', label: 'Calculadora 3D', icon: Calculator }],
  },
];

export default function AdminLayout() {
  const location = useLocation();
  const current = groups.flatMap((group) => group.items).find((item) => (
    location.pathname === item.to ||
    (item.to === '/adm/producao' && location.pathname.startsWith('/adm/producao/'))
  ));

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar" aria-label="Navegação administrativa">
        <NavLink to="/adm/painel" className="admin-brand">
          <span className="admin-brand-mark">CAN</span>
          <span><strong>CAN Group</strong><small>Área administrativa</small></span>
        </NavLink>
        <div className="admin-sidebar-scroll">
          {groups.map((group) => (
            <section className="admin-nav-group" key={group.label}>
              <p className="admin-nav-label">{group.label}</p>
              <nav aria-label={group.label}>
                {group.items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to !== '/adm/producao'}
                    className={({ isActive }) => `admin-nav-link${isActive ? ' is-active' : ''}`}
                  >
                    <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                    <span>{label}</span>
                    {current?.to === to && <ChevronRight className="admin-nav-chevron" size={15} aria-hidden="true" />}
                  </NavLink>
                ))}
              </nav>
            </section>
          ))}
        </div>
        <div className="admin-sidebar-footer"><span className="admin-status-dot" /> Ambiente administrativo</div>
      </aside>
      <div className="admin-workspace">
        <header className="admin-topbar">
          <div><span className="admin-topbar-kicker">CAN GROUP</span><strong>{current?.label ?? 'Administração'}</strong></div>
          <span className="admin-topbar-context">Gestão do catálogo</span>
        </header>
        <main className="admin-content"><Outlet /></main>
      </div>
      <AdminToaster />
    </div>
  );
}
