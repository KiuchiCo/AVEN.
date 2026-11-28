import Link from 'next/link';
import { integrations } from '../site-content';
import { Cta } from '../site-parts';
import { isSignedIn } from '../site-auth';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/integrations', 'Integrations', 'Two-way Google Calendar and Outlook sync, webhooks, web search, CSV, PDF and Word export, and Office file reading in AVEN.');

export default async function IntegrationsPage() {
  const signedIn = await isSignedIn();
  return (
    <>
      <section className="site-page-hero">
        <div className="site-wrap">
          <p className="site-eyebrow">Integrations</p>
          <h1 className="site-h1">Connected where it matters.</h1>
          <p className="site-lead">AVEN. does most of the work in one place, so it needs fewer connections. The ones it has go both ways where they should, and disconnecting always removes access.</p>
        </div>
      </section>
      <section className="site-section">
        <div className="site-wrap">
          <div className="site-table-wrap" role="region" aria-label="Integrations table" tabIndex={0}>
            <table className="site-table">
              <caption>What AVEN. connects to today</caption>
              <thead><tr><th scope="col">Connection</th><th scope="col">Area</th><th scope="col">What it does</th><th scope="col">Status</th></tr></thead>
              <tbody>{integrations.map((item) => (
                <tr key={item.name}><th scope="row">{item.name}</th><td>{item.kind}</td><td>{item.body}</td><td><span className={`site-state${item.status === 'Available' ? ' is-ready' : ''}`}>{item.status === 'Available' ? 'Connect in Settings' : 'Built in'}</span></td></tr>
              ))}</tbody>
            </table>
          </div>
          <p className="site-body site-actions">Need something that is not listed? Automations can send webhooks to most services today. <Link className="site-arrow-link" href="/contact?topic=general">Tell us what you need</Link></p>
        </div>
      </section>
      <Cta signedIn={signedIn} />
    </>
  );
}
