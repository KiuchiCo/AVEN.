import Link from 'next/link';
import { Cta } from '../site-parts';
import { isSignedIn } from '../site-auth';
import { ForYou } from '../for-you';
import { pageMeta } from '../site-meta';
import { RolesDemo } from '../demos/feature-demos';
import '../site-features.css';

export const metadata = pageMeta('/teams', 'AVEN. for teams', 'AVEN. for small teams: one shared workspace with roles and permissions, guests and client spaces, simple onboarding, and plans by team size.');

/** Everything a team lead needs to decide, on one page. Each fact is what the product does today (see the FAQ and apps/api/src/billing/plans.ts). */
const outside = [
  { title: 'Guests', body: 'For someone who should read along. A guest can read the whole workspace but can’t change anything. Guests are free on every plan.' },
  { title: 'Client spaces', body: 'For a client or partner. They see only the milestones, documents and files you pick from one project, can send you requests, and never become members of your workspace.' },
  { title: 'Share links', body: 'For one document. Anyone with the link can read it without an account; you choose whether they can download it, and can turn the link off at any time.' },
];

const steps = [
  ['Create the workspace', 'Sign up free and create a workspace for the team. Each workspace has its own people, plan and settings.'],
  ['Invite people with a role', 'Owners and administrators invite by email and choose a role. The invitation only works for that address, once it is verified, and expires after 7 days.'],
  ['Bring the work across', 'Import tasks from a spreadsheet (CSV), connect Google or Outlook Calendar, and start projects from more than fifty ready-made plans.'],
  ['Upgrade when you need room', 'Start on Free and move up when the team grows. Downgrading never deletes anything.'],
] as const;

const fit = [
  ['Up to 3 people', 'Free or Plus', 'Free to start; Plus adds room (25 projects, 5 GB). One price for the whole workspace.'],
  ['Up to 5 people', 'Pro', 'One price for the whole workspace, with AI agents, analytics and smarter automations.'],
  ['More than 5 people', 'Business', 'Priced per person (guests are free), with an audit log and custom permissions for each role.'],
  ['A larger organisation', 'Enterprise', 'Limits and terms arranged directly with us.'],
] as const;

export default async function TeamsPage() {
  const signedIn = await isSignedIn();
  return (
    <>
      <section className="site-page-hero">
        <div className="site-wrap site-split">
          <div>
            <p className="site-eyebrow">For teams</p>
            <h1 className="site-h1">AVEN. for small teams.</h1>
          </div>
          <div>
            <p className="site-lead">One shared workspace for your team’s projects, tasks, documents, calendar and chat, with roles that decide who can see and change what.</p>
            <div className="site-actions">
              <Link className="site-button site-button-large" href={signedIn ? '/workspace' : '/sign-up'}>{signedIn ? 'Open AVEN.' : 'Start free'}</Link>
              <Link className="site-button-quiet site-button-large" href="/contact?topic=sales">Talk to us</Link>
            </div>
          </div>
        </div>
      </section>

      <ForYou page="/teams" />

      <section className="site-section" aria-labelledby="teams-roles">
        <div className="site-wrap site-split">
          <div className="site-section-head">
            <p className="site-kicker">Roles and permissions</p>
            <h2 className="site-h2" id="teams-roles">Everyone sees and changes only what they should.</h2>
            <p className="site-lead">Five roles: Owner, Administrator, Manager, Member and Guest. AVEN. checks the role on its servers for every request, and a project can be made team-only. Pick a role to see what it can do.</p>
            <p className="site-actions"><Link className="site-arrow-link" href="/features/workspaces">More on workspaces and roles</Link></p>
          </div>
          <RolesDemo />
        </div>
      </section>

      <section className="site-section site-section-sand" aria-labelledby="teams-outside">
        <div className="site-wrap">
          <div className="site-section-head">
            <p className="site-kicker">People outside your team</p>
            <h2 className="site-h2" id="teams-outside">Three ways to let someone in, without giving them everything.</h2>
          </div>
          <div className="site-capabilities is-three">{outside.map((item) => <div key={item.title}><h3 className="site-h3">{item.title}</h3><p className="site-body">{item.body}</p></div>)}</div>
        </div>
      </section>

      <section className="site-section" aria-labelledby="teams-start">
        <div className="site-wrap site-split">
          <div className="site-section-head">
            <p className="site-kicker">Getting started</p>
            <h2 className="site-h2" id="teams-start">Bring your team in four steps.</h2>
          </div>
          <ol className="site-steps">{steps.map(([title, body]) => <li key={title}><h3 className="site-h3">{title}</h3><p className="site-body">{body}</p></li>)}</ol>
        </div>
      </section>

      <section className="site-section site-section-sand" aria-labelledby="teams-plans">
        <div className="site-wrap">
          <div className="site-section-head">
            <p className="site-kicker">Plans</p>
            <h2 className="site-h2" id="teams-plans">Which plan fits your team?</h2>
          </div>
          <div className="site-table-wrap" role="region" aria-label="Plans by team size" tabIndex={0}>
            <table className="site-table">
              <caption>Plans by team size (members, not counting guests)</caption>
              <thead><tr><th scope="col">Team</th><th scope="col">Plan</th><th scope="col">Why</th></tr></thead>
              <tbody>{fit.map(([team, plan, why]) => <tr key={team}><th scope="row">{team}</th><td>{plan}</td><td>{why}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="site-actions"><Link className="site-arrow-link" href="/pricing">See prices</Link><Link className="site-arrow-link" href="/security">Security and privacy</Link></p>
        </div>
      </section>

      <Cta signedIn={signedIn} body="Start your team on the Free plan, no card needed, and upgrade when you need more room." />
    </>
  );
}
