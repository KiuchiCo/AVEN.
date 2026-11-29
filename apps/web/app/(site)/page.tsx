import Link from 'next/link';
import { loadPlans, formatPrice } from './plans';
import { Finale, PlanCards } from './site-parts';
import { isSignedIn } from './site-auth';
import { pageMeta, siteUrl } from './site-meta';
import { HeroStage } from './demos/hero-stage';
import { Chaos } from './demos/chaos';
import { Ecosystem } from './demos/ecosystem';
import { DayStory } from './demos/day-story';
import { TaskBoard } from './demos/task-board';
import { AiDemo } from './demos/ai-demo';
import { AutomationFlow } from './demos/automation-flow';
import { WorkTrail } from './demos/capability-demos';

export const metadata = { ...pageMeta('/', 'AVEN. Your entire world, organised.', 'One calm workspace for tasks, projects, documents, databases, your calendar, files, messages and an AI assistant that knows your work.'), title: { absolute: 'AVEN. Your entire world, organised.' } };

const trust = [
  ['Checked on the server', 'Every request is checked against the person’s role in that workspace. Hiding a button is never the only protection.'],
  ['Asks before acting', 'AVEN Intelligence proposes; you see exactly what would change and confirm. It works with your permissions, never around them.'],
  ['Yours to take', 'Export everything at any time, or delete your account. Downgrading a plan never deletes anything.'],
  ['Clients see only what you share', 'A client space shows chosen milestones, documents and files from one project. Outside people never become members of your workspace.'],
  ['Keeps going offline', 'Task edits, document drafts and captures wait on your device and are sent once when you reconnect. AVEN. says plainly what needs a connection.'],
  ['Specialists for secrets', 'Sign-in is handled by Clerk and payments by Stripe, so AVEN. never stores your password or card number.'],
] as const;

/** Splits a headline into words that rise into view one after another. */
const words = (text: string) => text.split(' ').map((word, i) => <span key={word + i} className="site-line site-word"><span style={{ ['--i' as string]: i }}>{word}</span></span>);

export default async function HomePage() {
  const [plans, signedIn] = await Promise.all([loadPlans(), isSignedIn()]);
  const from = plans?.filter((plan) => plan.priceCents).map((plan) => plan.priceCents!);
  const offers = plans?.filter((plan) => plan.priceCents !== null).map((plan) => ({ '@type': 'Offer', name: plan.name, price: (plan.priceCents! / 100).toFixed(2), priceCurrency: 'AUD' }));
  const structured = { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'AVEN.', applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: siteUrl, description: metadata.description, ...(offers?.length ? { offers } : {}) };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }} />

      <section className="site-hero2">
        <div className="site-wrap site-hero2-grid">
          <div className="site-hero2-copy">
            <p className="site-kicker">Projects · Tasks · Documents · Calendar · AI</p>
            <h1 className="site-display-xl" aria-label="Your entire world, organised.">
              <span aria-hidden="true">{words('Your entire world,')}<span className="site-line site-word"><span style={{ ['--i' as string]: 3 }}><em>organised</em><span className="site-dot" /></span></span></span>
            </h1>
            <p className="site-hero2-lead">Your projects, tasks, documents, calendar, files and conversations, in one calm workspace with an assistant that knows your work and asks before it acts.</p>
            <div className="site-actions">
              <Link className="site-button site-button-large" href={signedIn ? '/workspace' : '/sign-up'}>{signedIn ? 'Open AVEN.' : 'Start free'} <span className="site-arrow" aria-hidden="true">→</span></Link>
              <Link className="site-button-quiet site-button-large" href="#tour">Take the tour</Link>
            </div>
            <p className="site-hero2-meta"><span>Free plan</span>{from?.length ? <span>Paid from {formatPrice(Math.min(...from))} a month</span> : null}<span>English, Deutsch, Français, Español</span></p>
          </div>
          <HeroStage />
        </div>
      </section>

      <section className="site-section" id="tour">
        <div className="site-wrap site-chaos">
          <div className="site-section-head" data-reveal="left">
            <p className="site-kicker">The problem</p>
            <h2 className="site-statement">Your work is in more places than <em>you</em> are.</h2>
            <p className="site-lead">A plan in one app, notes in another, files in a third, the decision in a chat nobody can find, and an AI that knows none of it. You become the glue.</p>
          </div>
          <Chaos />
        </div>
      </section>

      <section className="site-section site-night">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">One workspace</p>
            <h2 className="site-statement">Every part <em>already knows</em> the others.</h2>
            <p className="site-lead">Same people, same permissions, same search. Choose any part to see what it does and what it works with.</p>
          </div>
          <Ecosystem />
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">A day in AVEN.</p>
            <h2 className="site-statement">From the first coffee to <em>done</em>.</h2>
          </div>
          <DayStory />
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

      <section className="site-section site-night">
        <div className="site-wrap site-split">
          <div className="site-section-head" data-reveal="left">
            <p className="site-kicker">Try it</p>
            <h2 className="site-statement">Move the work. Watch the <em>project</em> follow.</h2>
            <p className="site-lead">In AVEN., progress is calculated from real tasks, never typed in by hand. Move a card and see.</p>
            <span className="site-demo-note">Demo board, nothing is saved</span>
          </div>
          <TaskBoard />
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap site-split">
          <div className="site-section-head" data-reveal="left">
            <p className="site-kicker">AVEN Intelligence</p>
            <h2 className="site-statement">An assistant that knows your work, and <em>asks first</em>.</h2>
            <p className="site-lead">It reads only what you can see, shows where an answer came from and says when a source may be out of date. Every change it suggests waits for your yes, and can be undone.</p>
            <p className="site-actions"><Link className="site-arrow-link" href="/features/intelligence">How AVEN Intelligence works</Link><Link className="site-arrow-link" href="/features/ai-approvals">Approvals and undo</Link></p>
          </div>
          <AiDemo />
        </div>
      </section>

      <section className="site-section site-section-sand">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">Automations</p>
            <h2 className="site-statement">Let the routine <em>run itself</em>.</h2>
            <p className="site-lead">Triggers, conditions and steps, built visually. Pick one and watch it run.</p>
          </div>
          <AutomationFlow />
        </div>
      </section>

      <section className="site-section site-night">
        <div className="site-wrap site-split">
          <div className="site-section-head" data-reveal="left">
            <p className="site-kicker">Trust</p>
            <h2 className="site-statement">Careful with <em>everything</em>.</h2>
            <p className="site-lead">If AVEN. holds your whole world, it has to earn it. These are things the product does today, not promises.</p>
          </div>
          <ol className="site-trust-list">
            {trust.map(([title, body]) => <li key={title} data-reveal><h3 className="site-h3">{title}</h3><p className="site-body">{body}</p></li>)}
          </ol>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">Pricing</p>
            <h2 className="site-statement">Start free. <em>Grow</em> when you need to.</h2>
            <p className="site-lead">Prices in Australian dollars per workspace, billed monthly or yearly.</p>
          </div>
          <PlanCards plans={plans} signedIn={signedIn} />
          <p className="site-actions"><Link className="site-arrow-link" href="/pricing">Compare every plan</Link></p>
        </div>
      </section>

      <Finale signedIn={signedIn} />
    </>
  );
}
