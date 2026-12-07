import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import CatalogPage from '../features/catalog/CatalogPage.jsx';
const RequireAdmin = lazy(() => import('../features/admin/RequireAdmin.jsx'));
import SeasonalExperience from '../components/SeasonalExperience.jsx';

const ProductPage = lazy(() => import('../features/catalog/ProductPage.jsx'));
const LoginPage = lazy(() => import('../features/admin/LoginPage.jsx'));
const DashboardPage = lazy(() => import('../features/admin/DashboardPage.jsx'));
const PrintCostPage = lazy(() => import('../features/admin/PrintCostPage.jsx'));
const CustomerQuotePage = lazy(() => import('../features/admin/CustomerQuotePage.jsx'));
const SalesPage = lazy(() => import('../features/admin/SalesPage.jsx'));
const ExpensesPage = lazy(() => import('../features/admin/ExpensesPage.jsx'));
const InfinitePayPage = lazy(() => import('../features/admin/InfinitePayPage.jsx'));
const ResultadoPage = lazy(() => import('../features/admin/ResultadoPage.jsx'));
const ProductionSettingsPage = lazy(() => import('../features/admin/ProductionSettingsPage.jsx'));
const ProductionBatchesPage = lazy(() => import('../features/admin/ProductionBatchesPage.jsx'));

function AdminPageFallback() {
  return <div className="empty-state" role="status" aria-live="polite">Carregando seção administrativa...</div>;
}

function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const updateVisibility = () => setVisible(window.scrollY > 320);
    updateVisibility();
    window.addEventListener('scroll', updateVisibility, { passive: true });
    return () => window.removeEventListener('scroll', updateVisibility);
  }, []);

  if (!visible) return null;

  return (
    <button
      className="back-to-top"
      type="button"
      aria-label="Voltar ao topo"
      title="Voltar ao topo"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

export default function App() {
  return (
    <SeasonalExperience>
      <Suspense fallback={<div className="empty-state">Carregando...</div>}>
        <>
          <Routes>
            <Route path="/" element={<CatalogPage />} />
            <Route path="/produto/:slug" element={<ProductPage />} />
            <Route path="/adm" element={<LoginPage />} />
            <Route element={<RequireAdmin />}>
              <Route path="/adm/painel" element={<Suspense fallback={<AdminPageFallback />}><DashboardPage /></Suspense>} />
              <Route path="/adm/orcamento-3d" element={<Suspense fallback={<AdminPageFallback />}><PrintCostPage /></Suspense>} />
              <Route path="/adm/orcamentos" element={<Suspense fallback={<AdminPageFallback />}><CustomerQuotePage /></Suspense>} />
              <Route path="/adm/vendas" element={<Suspense fallback={<AdminPageFallback />}><SalesPage /></Suspense>} />
              <Route path="/adm/gastos" element={<Suspense fallback={<AdminPageFallback />}><ExpensesPage /></Suspense>} />
              <Route path="/adm/infinitepay" element={<Suspense fallback={<AdminPageFallback />}><InfinitePayPage /></Suspense>} />
              <Route path="/adm/resultado" element={<Suspense fallback={<AdminPageFallback />}><ResultadoPage /></Suspense>} />
              <Route path="/adm/producao" element={<Suspense fallback={<AdminPageFallback />}><ProductionSettingsPage /></Suspense>} />
              <Route path="/adm/producao/lotes" element={<Suspense fallback={<AdminPageFallback />}><ProductionBatchesPage /></Suspense>} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <BackToTop />
        </>
      </Suspense>
    </SeasonalExperience>
  );
}
