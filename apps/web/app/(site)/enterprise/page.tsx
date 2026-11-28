import Link from 'next/link';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/enterprise', 'Enterprise', 'AVEN. for organisations: custom limits and terms, roles and custom permissions, audit log, server-side access control and direct support.');

const areas = [
  { title: 'Administration', body: 'Five roles (Owner, Administrator, Manager, Member and Guest), custom permissions for each role, ownership transfer and member management in one place.' },
  { title: 'Access control', body: 'Every request is checked on the server against the person’s role and the workspace it belongs to. Workspaces are kept strictly apart.' },
  { title: 'Accountability', body: 'An audit log of important changes, plus the full history of every task and document.' },
  { title: 'Safe onboarding', body: 'Invitations only work for the verified email address they were sent to, and guests can read without being able to change anything.' },
  { title: 'AI with boundaries', body: 'AVEN Intelligence works within each person’s permissions, shows its sources and asks before it changes anything. Usage is measured in credits per workspace.' },
  { title: 'Your data, portable', body: 'Export workspace data whenever you need it. Downgrading or leaving never deletes content without you asking.' },
];

export default function EnterprisePage() {
  return (
    <>
      <section className="site-page-hero">
        <div className="site-wrap site-split">
          <div>
            <p className="site-eyebrow">Enterprise</p>
            <h1 className="site-h1">AVEN. for the whole organisation.</h1>
          </div>
          <div>
            <p className="site-lead">Every Business feature, with limits and terms arranged for you: as many members, projects, automations and agents as you need, and a direct line to the people who build AVEN.</p>
            <div className="site-actions">
              <Link className="site-button site-button-large" href="/contact?topic=enterprise">Talk to us</Link>
              <Link className="site-button-quiet site-button-large" href="/pricing">Compare plans</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap">
          <div className="site-section-head"><h2 className="site-h2">What larger teams rely on</h2></div>
          <div className="site-fcaps" style={{ gridTemplateColumns: '1fr' }}><ol>{areas.map((area) => <li key={area.title} data-reveal><h3 className="site-h3">{area.title}</h3><p className="site-body">{area.body}</p></li>)}</ol></div>
        </div>
      </section>

      <section className="site-section site-night">
        <div className="site-wrap site-split">
          <div className="site-section-head"><p className="site-kicker">How it works</p><h2 className="site-statement">Three steps to <em>Enterprise</em>.</h2></div>
          <ol className="site-prose">
            <li><strong>Tell us about your organisation.</strong> How many people, what you use today, and anything you need from security, billing or data handling.</li>
            <li><strong>We agree limits and terms.</strong> Enterprise plans are set up directly rather than through self-service checkout.</li>
            <li><strong>Your workspace is moved to Enterprise.</strong> Existing content stays exactly where it is.</li>
          </ol>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap site-split">
          <div className="site-section-head"><h2 className="site-h2">Questions about security?</h2></div>
          <div className="site-prose">
            <p>We are glad to answer questionnaires and explain how AVEN. handles your data. We only describe what the product does today; we do not claim certifications we do not hold.</p>
            <p><Link href="/legal/privacy">Read the privacy policy</Link> or <Link href="/contact?topic=privacy">ask a privacy question</Link>.</p>
          </div>
        </div>
      </section>
    </>
  );
}
