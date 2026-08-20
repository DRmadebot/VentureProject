import React from 'react';
import { RouterProvider, useRouter, matchPath } from './router';
import { AuthProvider, useAuth } from './auth-context';
import { TopBar } from './components/Shared';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Activate } from './pages/Activate';
import { Dashboard } from './pages/Dashboard';
import { Clients } from './pages/Clients';
import { ClientDetail } from './pages/ClientDetail';
import { Portal } from './pages/Portal';
import { BusinessSetup } from './pages/BusinessSetup';
import { Plan } from './pages/Plan';

function RequireRole({ role, children }: { role: 'accountant' | 'owner'; children: React.ReactNode }) {
  const { me, loading } = useAuth();
  const { navigate } = useRouter();

  if (loading) return <div className="container">Loading…</div>;
  if (!me) {
    navigate('/login');
    return null;
  }
  if (me.role !== role) {
    navigate(me.role === 'accountant' ? '/dashboard' : '/portal');
    return null;
  }
  return <>{children}</>;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { me, loading } = useAuth();
  const { navigate } = useRouter();
  if (loading) return <div className="container">Loading…</div>;
  if (!me) {
    navigate('/login');
    return null;
  }
  return <>{children}</>;
}

function Routes() {
  const { path } = useRouter();

  if (path === '/') return <Landing />;
  if (path === '/login') return <Login />;
  if (path === '/register') return <Register />;
  if (path === '/activate') return <Activate />;

  if (path === '/dashboard') {
    return (
      <RequireRole role="accountant">
        <Dashboard />
      </RequireRole>
    );
  }
  if (path === '/clients') {
    return (
      <RequireRole role="accountant">
        <Clients />
      </RequireRole>
    );
  }
  const clientMatch = matchPath('/clients/:id', path);
  if (clientMatch) {
    return (
      <RequireRole role="accountant">
        <ClientDetail clientId={Number(clientMatch.id)} />
      </RequireRole>
    );
  }
  if (path === '/business-setup') {
    return (
      <RequireRole role="owner">
        <BusinessSetup />
      </RequireRole>
    );
  }
  if (path === '/portal') {
    return (
      <RequireRole role="owner">
        <Portal />
      </RequireRole>
    );
  }
  if (path === '/plan') {
    return (
      <RequireAuth>
        <Plan />
      </RequireAuth>
    );
  }

  return (
    <div className="container">
      <div className="empty-state">
        <h3>Page not found</h3>
        <p>The page you're looking for doesn't exist.</p>
      </div>
    </div>
  );
}

function Shell() {
  return (
    <div className="app-shell">
      <TopBar />
      <Routes />
    </div>
  );
}

export function App() {
  return (
    <RouterProvider>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </RouterProvider>
  );
}
