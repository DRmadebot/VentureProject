import React from 'react';
import { Link } from '../router';

export function Landing() {
  return (
    <>
      <section className="hero">
        <div className="hero-inner">
          <div className="eyebrow">For accountants &amp; compliance advisors</div>
          <h1>One ledger for every client's compliance deadlines.</h1>
          <p className="lede">
            Venture gives you a single dashboard for your whole book of MSME clients —
            every license, registration, and renewal date, with what's expiring across
            all of them surfaced first. Stop checking client folders one at a time.
          </p>
          <div className="hero-ctas">
            <Link to="/register" className="btn btn-primary">
              Start your client book
            </Link>
            <Link to="/login" className="btn btn-secondary">
              Log in
            </Link>
          </div>
          <div className="hero-fineprint">Free to start · No card required · Add your first client in minutes</div>

          <div className="ledger-preview card">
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
                <tr>
                  <td>Ravi Textiles</td>
                  <td className="num">Trade License</td>
                  <td className="num">01 Jan</td>
                  <td><span className="status-badge status-expired">Expired</span></td>
                </tr>
                <tr>
                  <td>Anand Fabrication</td>
                  <td className="num">GST Registration</td>
                  <td className="num">25 Aug</td>
                  <td><span className="status-badge status-expiring_soon">Expiring soon</span></td>
                </tr>
                <tr>
                  <td>Meera Exports</td>
                  <td className="num">MSME Certificate</td>
                  <td className="num">14 Dec</td>
                  <td><span className="status-badge status-active">Active</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="landing-section">
        <h2>Built for a portfolio, not a single business</h2>
        <p>
          Every accountant on Venture manages more than one client. So instead of
          opening client after client to check what's due, you get one screen that
          ranks everything expiring soon across your whole book — sorted by urgency,
          filterable by client.
        </p>
        <div className="feature-grid">
          <div className="feature-card">
            <h3>Cross-client dashboard</h3>
            <p>See every expiring or expired item across all your clients in one ranked list, updated automatically.</p>
          </div>
          <div className="feature-card">
            <h3>Per-client tracking</h3>
            <p>Add licenses, registrations, and certificates for each client with issue and expiry dates — nothing falls through the cracks.</p>
          </div>
          <div className="feature-card">
            <h3>Invite your clients in</h3>
            <p>Add a client's record yourself, then send them a one-time invite link when you're ready for them to have their own login.</p>
          </div>
        </div>
      </section>

      <div className="client-strip">
        <div className="icon-badge">C</div>
        <div>
          <h4>Your clients get visibility too</h4>
          <p>
            Once you invite a client, they get a simple, read-only login of their own —
            just their compliance status, nothing else. It's a nice thing to be able to
            offer, but it starts with you: clients don't sign up on their own, you bring
            them in when you're ready.
          </p>
        </div>
      </div>

      <footer className="footer">
        <span>Venture — compliance tracking for accountants</span>
        <span>ComplyEasy AI</span>
      </footer>
    </>
  );
}
