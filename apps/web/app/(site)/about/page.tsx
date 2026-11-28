import Link from 'next/link';
import { Cta } from '../site-parts';
import { isSignedIn } from '../site-auth';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/about', 'About AVEN.', 'Why AVEN. exists: one calm, connected place for your work, your knowledge and your time.');

const principles = [
  { title: 'Calm over busy', body: 'Software should lower the noise in your day. AVEN. uses quiet colours, clear type and as few interruptions as it can.' },
  { title: 'Connected by default', body: 'A task, a document and a meeting about the same thing should know about each other without anyone copying them.' },
  { title: 'Honest about what it does', body: 'We describe what the product does today. If something is coming later, we say so.' },
  { title: 'You stay in charge', body: 'The assistant proposes; you decide. Your data can be exported, and deleting it is your choice.' },
];

export default async function AboutPage() {
  const signedIn = await isSignedIn();
  return (
    <>
      <section className="site-page-hero">
        <div className="site-wrap">
          <p className="site-eyebrow">About</p>
          <h1 className="site-h1">Your entire world, organised.</h1>
          <p className="site-lead">AVEN. exists because modern work is spread across too many places. We are building one workspace where planning, writing, knowing, talking and scheduling happen together.</p>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap site-split">
          <div className="site-section-head"><p className="site-eyebrow">Why</p><h2 className="site-h2">The cost of scattered work</h2></div>
          <div className="site-prose">
            <p>Most people run their week across a task app, a notes app, a file drive, a calendar, a chat tool and, lately, an AI chat window that knows none of it. Each one is good on its own. Together they make you the integration: copying, checking and remembering where things are.</p>
            <p>AVEN. starts from the opposite end. Everything you work with shares the same people, the same permissions and the same search, so a decision, its task, its document and its deadline stay connected. An assistant can then help with the whole picture rather than a corner of it.</p>
          </div>
        </div>
      </section>

      <section className="site-section site-night">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal><p className="site-kicker">Principles</p><h2 className="site-statement">What <em>guides</em> the product.</h2></div>
          <div className="site-capabilities">{principles.map((item) => <div key={item.title}><h3 className="site-h3">{item.title}</h3><p className="site-body">{item.body}</p></div>)}</div>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap site-split">
          <div className="site-section-head"><p className="site-eyebrow">The name</p><h2 className="site-h2">Why the full stop</h2></div>
          <div className="site-prose">
            <p>AVEN. is written with a full stop because the point is to finish things: one place, settled, done. The ivory, sand and bronze of the brand come from paper, linen and well-used tools, things that stay useful for years.</p>
            <p><Link href="/contact">Get in touch</Link> if you would like to know more.</p>
          </div>
        </div>
      </section>

      <Cta signedIn={signedIn} />
    </>
  );
}
