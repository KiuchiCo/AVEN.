import Link from 'next/link';
import { Cta, Shot } from '../site-parts';
import { Ecosystem } from '../demos/ecosystem';
import { features } from '../site-content';
import { WorkTrail } from '../demos/capability-demos';
import { isSignedIn } from '../site-auth';
import { ForYou } from '../for-you';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/product', 'Product overview', 'How AVEN. brings tasks, projects, documents, databases, calendar, files, knowledge, messages, whiteboards, automations and AI into one workspace.');

const connections = [
  { title: 'One search', body: 'One search finds projects, tasks, documents, databases, events and knowledge together, and only shows what you are allowed to see.' },
  { title: 'One set of people', body: 'Members and roles are set once per workspace and apply everywhere, from a channel to a database.' },
  { title: 'Real links, not copies', body: 'Attach a file to a task, place a project on a whiteboard, embed a database in a document. Change it in one place and it changes everywhere.' },
  { title: 'One assistant across all of it', body: 'AVEN Intelligence can look across projects, tasks, documents and your calendar at once, within your permissions.' },
  { title: 'Live by default', body: 'Messages, documents and boards update for everyone as changes happen, without refreshing.' },
  { title: 'Calm when the connection is not', body: 'Documents and tasks keep working offline and catch up when you are back, telling you if something needs a decision.' },
];

const platforms = [
  { name: 'Web', status: 'Available', body: 'Every feature, in any modern browser on a computer, tablet or phone.' },
  { name: 'Installable app', status: 'Available', body: 'Install AVEN. from your browser for its own window and icon, with an offline page when the network drops.' },
  { name: 'Mac and Windows', status: 'Coming soon', body: 'A desktop app that opens your workspace in its own secure window.' },
  { name: 'iPhone and iPad', status: 'Coming soon', body: 'A native app with document scanning, notifications and an app lock.' },
];

export default async function ProductPage() {
  const signedIn = await isSignedIn();
  return (
    <>
      <section className="site-page-hero is-centred">
        <div className="site-wrap">
          <p className="site-eyebrow">Product overview</p>
          <h1 className="site-display-xl" style={{ fontSize: 'clamp(2.8rem, 1.2rem + 5vw, 6rem)' }}>One workspace for every kind of <em>work</em><span className="site-dot" /></h1>
          <p className="site-lead">AVEN. replaces the separate apps for planning, writing, storing, discussing and scheduling with one place where all of it is connected.</p>
          <div className="site-actions">
            <Link className="site-button site-button-large" href={signedIn ? '/workspace' : '/sign-up'}>{signedIn ? 'Open AVEN.' : 'Start free'}</Link>
            <Link className="site-button-quiet site-button-large" href="/pricing">See plans</Link>
          </div>
        </div>
      </section>

      <ForYou page="/product" />

      <section className="site-wrap"><Shot src="/site/workspace/home.jpg" alt="The AVEN. home screen" priority /></section>

      <section className="site-section">
        <div className="site-wrap">
          <div className="site-section-head">
            <p className="site-eyebrow">How it fits together</p>
            <h2 className="site-h2">Built as one product, not stitched together.</h2>
          </div>
          <div className="site-capabilities is-three">{connections.map((item) => <div key={item.title}><h3 className="site-h3">{item.title}</h3><p className="site-body">{item.body}</p></div>)}</div>
        </div>
      </section>

      <section className="site-section site-night" id="modules">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">{features.length} parts, one product</p>
            <h2 className="site-statement">Explore how it <em>fits together</em>.</h2>
            <p className="site-lead">Most people start with six: Tasks, Projects, Calendar, Documents, Messages and AVEN Intelligence. The rest are there when you need them. Choose any part to see what it does and which parts it works with.</p>
          </div>
          <Ecosystem />
        </div>
      </section>

      <section className="site-section site-section-sand">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">Connected work</p>
            <h2 className="site-statement">From the first request to the <em>decision</em>, and after.</h2>
            <p className="site-lead">A request is captured once, discussed with its context, decided with a reason, and watched until it is done. Follow one through.</p>
          </div>
          <WorkTrail />
        </div>
      </section>

      <section className="site-section site-section-sand" id="platforms">
        <div className="site-wrap">
          <div className="site-section-head">
            <p className="site-eyebrow">Platforms</p>
            <h2 className="site-h2">Wherever you work.</h2>
            <p className="site-lead">One workspace, the same on every screen. Available in English, German, French and Spanish, in light and dark.</p>
          </div>
          <div className="site-platforms">
            {platforms.map((platform) => (
              <div key={platform.name}>
                <span className={`site-status${platform.status === 'Available' ? ' is-ready' : ''}`}>{platform.status}</span>
                <h3 className="site-h3">{platform.name}</h3>
                <p className="site-body">{platform.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Cta signedIn={signedIn} />
    </>
  );
}
