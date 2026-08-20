import React, { useEffect, useState } from 'react';
import { Link, useRouter } from '../router';
import { api, DashboardSummary, AccountSummary, exportCsvUrl } from '../api';
import { StatusBadge } from '../components/Shared';
import { HealthSummaryCard } from '../components/AiComponents';

export function Dashboard() {
  const { navigate } = useRouter();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [filterClient, setFilterClient] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.dashboardSummary().then(setSummary).catch((e) => setError(e.message));
    api.getAccount().then(setAccount).catch(() => {});
  }, []);

  if (error) return <div className="container"><div className="form-error">{error}</div></div>;
  if (!summary) return <div className="container">Loading…</div>;

  const clientNames = Array.from(new Set(summary.urgentItems.map((i) => i.clientName))).sort();
  const filtered =
    filterClient === 'all' ? summary.urgentItems : summary.urgentItems.filter((i) => i.clientName === filterClient);

  return (
    <div className="container">
      <div className="eyebrow">Your whole book, one screen</div>
      <div className="section-head">
        <h2 style={{ fontSize: 26 }}>Dashboard</h2>
        <div style={{ display: 'flex', gap: 10 }}>
          {account && (
            account.limits.csvExport ? (
              <a href={exportCsvUrl.accountant} className="btn btn-secondary">
                Export CSV
              </a>
            ) : (
              <button className="btn btn-secondary" onClick={() => navigate('/plan')} title="Upgrade to Pro to export">
                Export CSV 🔒
              </button>
            )
          )}
          <Link to="/clients" className="btn btn-secondary">
            Manage clients
          </Link>
        </div>
      </div>

      <div className="stat-row stat-row-4">
        <div className="stat-tile">
          <div className="stat-label">Total clients</div>
          <div className="stat-value">{summary.totalClients}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Active items</div>
          <div className="stat-value" style={{ color: 'var(--active)' }}>{summary.active}</div>
        </div>
        <div className="stat-tile warn">
          <div className="stat-label">Expiring in 30 days</div>
          <div className="stat-value">{summary.expiringSoon}</div>
        </div>
        <div className="stat-tile danger">
          <div className="stat-label">Already expired</div>
          <div className="stat-value">{summary.expired}</div>
        </div>
      </div>

      <HealthSummaryCard title="Portfolio Health" health={summary.portfolioHealth} />

      <div className="card card-pad">
        <div className="section-head">
          <h2>Most urgent, across all clients</h2>
          {clientNames.length > 0 && (
            <select
              value={filterClient}
              onChange={(e) => setFilterClient(e.target.value)}
              style={{ border: '1px solid var(--hairline)', borderRadius: 8, padding: '7px 10px', fontSize: 13 }}
            >
              <option value="all">All clients</option>
              {clientNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>Nothing urgent right now</h3>
            <p>Items expiring within 30 days, or already expired, will show up here across every client you manage.</p>
          </div>
        ) : (
          <table className="ledger">
            <thead>
              <tr>
                <th>Client</th>
                <th>Item</th>
                <th>Expires</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr key={item.id} className="clickable" onClick={() => navigate(`/clients/${item.clientId}`)}>
                  <td>{item.clientName}</td>
                  <td className="num">{item.name}</td>
                  <td className="num">
                    {item.expiryDate} ({item.daysUntilExpiry < 0 ? `${Math.abs(item.daysUntilExpiry)}d ago` : `in ${item.daysUntilExpiry}d`})
                  </td>
                  <td>
                    <StatusBadge status={item.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
