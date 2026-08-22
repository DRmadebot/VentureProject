import React from 'react';
import { Link, useRouter } from '../router';
import { useAuth } from '../auth-context';
import { api, ItemStatus } from '../api';
import { NotificationsBell } from './NotificationsBell';

const STATUS_LABEL: Record<ItemStatus, string> = {
  active: 'Active',
  expiring_soon: 'Expiring soon',
  expired: 'Expired',
};

export function StatusBadge({ status }: { status: ItemStatus }) {
  return <span className={`status-badge status-${status}`}>{STATUS_LABEL[status]}</span>;
}

export function LoginStatusBadge({ status }: { status: 'not_invited' | 'invited' | 'active' }) {
  const label = status === 'not_invited' ? 'Not invited' : status === 'invited' ? 'Invite pending' : 'Active login';
  return <span className={`login-status-badge ${status === 'active' ? 'active' : status === 'invited' ? 'invited' : ''}`}>{label}</span>;
}

export function TopBar() {
  const { me, setMe } = useAuth();
  const { navigate } = useRouter();

  async function handleLogout() {
    await api.logout();
    setMe(null);
    navigate('/');
  }

  return (
    <header className="topbar">
      <Link to={me ? (me.role === 'accountant' ? '/dashboard' : '/portal') : '/'} className="brand-mark">
        Venture<span className="dot">·</span>
      </Link>
      <div className="topbar-right">
        {me ? (
          <>
            {me.role === 'accountant' && (
              <>
                <Link to="/dashboard">Dashboard</Link>
                <Link to="/clients">Clients</Link>
              </>
            )}
            {me.role === 'owner' && <Link to="/portal">Dashboard</Link>}
            <Link to="/plan">Plan</Link>
            <NotificationsBell />
            <span>{me.role === 'accountant' ? me.firmName : me.businessName}</span>
            <button className="btn-ghost btn" onClick={handleLogout}>
              Log out
            </button>
          </>
        ) : (
          <>
            <Link to="/login">Log in</Link>
            <Link to="/register" className="btn btn-primary">
              Get started
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
