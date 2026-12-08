import Link from 'next/link';
import { loadPlans, formatPrice } from './plans';
import { Finale, PlanCards } from './site-parts';
import { isSignedIn } from './site-auth';
import { pageMeta, siteUrl } from './site-meta';
import { getExperience, visitorChoices } from '../experience/server';
import { byPriority, featureOfSlug } from '../experience/shared';
import { ExperienceButton, PageViewed } from '../experience/site-experience-button';
import { defaultObjectiveSlots } from '../experience/slots';
import { HeroStage } from './demos/hero-stage';
import { Chaos } from './demos/chaos';
import { DayStory } from './demos/day-story';
import { AiDemo } from './demos/ai-demo';
import { everydayFeatures } from './site-content';
import { Icon } from '../workspace/home-icons';
import { translate } from '../i18n/core';
import { requestLanguage } from '../i18n/request-language';
import type { IconName } from '../workspace/home-icons';

export const metadata = { ...pageMeta('/', 'AVEN. Your entire world, organised.', 'One app for your to-do list, projects, notes, files, calendar and team chat, with an AI helper that asks before it changes anything. For students, freelancers and small teams. Free plan, no card needed.'), title: { absolute: 'AVEN. Your entire world, organised.' } };

// Plain words first; /security has the detail. Every line describes what the product does today.
const trust = [
  ['Only the right people see your work', 'Everyone has a role, from owner to guest, and AVEN. checks it on its servers every time.'],
  ['Your data is yours', 'Download a copy or delete your account at any time. A smaller plan never deletes anything.'],
  ['We never see your password or card', 'Signing in and paying are handled by specialist sign-in and payment companies, so AVEN. never stores either.'],
  ['Keeps working when the internet drops', 'Task changes, writing and quick notes stay on your device and are sent when you are back online.'],
] as const;

/** Who AVEN. is for, each with one thing they would actually do in it. */
const audiences = [
  { icon: 'calendar' as IconName, title: 'Students', body: 'Keep assignments and deadlines for every subject in one place, and share a group project with up to two classmates on the Free plan. On Pro, a Study Coach helper suggests study sessions and writes practice questions.', href: '/features/projects', link: 'How projects work' },
  { icon: 'folder' as IconName, title: 'Freelancers and individuals', body: 'Working for your own clients? Run each job as a project with its tasks, files and deadlines, and show a client only what you choose.', href: '/features/client-spaces', link: 'How client spaces work' },
  { icon: 'users' as IconName, title: 'Small teams', body: 'Give everyone a role, so people see and change only what they should, then plan, write and talk in one place.', href: '/teams', link: 'AVEN. for teams' },
];

/** What happens after "Start free", step by step. Each step is how sign-up and the first workspace work today. */
const steps = [
  ['Create a free account', 'Sign up with your email. No card is needed, and the Free plan never runs out.'],
  ['Get your own workspace', 'A workspace is your private space in AVEN. You get one straight away and can make more later, for a team or a class.'],
  ['Add your work', 'Write your first tasks, or start a project from one of more than fifty ready-made plans.'],
  ['Bring your calendar and your people', 'Connect Google or Outlook Calendar, import tasks from a spreadsheet (CSV), and invite others by email when you are ready.'],
] as const;

/** Splits a headline into words that rise into view one after another. */
const words = (text: string) => text.split(' ').map((word, i) => <span key={word + i} className="site-line site-word"><span style={{ ['--i' as string]: i }}>{word}</span></span>);

export default async function HomePage() {
  const language = await requestLanguage();
  const [plans, signedIn, experience, choices] = await Promise.all([loadPlans(), isSignedIn(), getExperience(['home.hero', ...defaultObjectiveSlots]), visitorChoices()]);
  const hero = experience?.content['home.hero'];
  const priorities = experience?.config.featurePriorities ?? [];
  const usecases = experience?.config.objectives.flatMap((objective) => experience.content[`usecase.${objective}`] ?? []) ?? [];
  const everyday = byPriority(everydayFeatures, (item) => featureOfSlug(item.slug), priorities);
  // The audience card that matches comes first; all three stay.
  const first = ({ student: 'Students', freelancer: 'Freelancers and individuals', business_owner: 'Small teams', construction: 'Small teams', entrepreneur: 'Small teams' } as Record<string, string>)[experience?.config.audience ?? ''];
  const groups = [...audiences].sort((a, b) => Number(b.title === first) - Number(a.title === first));
  const from = plans?.filter((plan) => plan.priceCents).map((plan) => plan.priceCents!);
  const offers = plans?.filter((plan) => plan.priceCents !== null).map((plan) => ({ '@type': 'Offer', name: plan.name, price: (plan.priceCents! / 100).toFixed(2), priceCurrency: 'AUD' }));
  const structured = { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'AVEN.', applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: siteUrl, description: metadata.description, ...(offers?.length ? { offers } : {}) };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }} />

      <section className="site-hero2">
        <div className="site-wrap site-hero2-grid">
          <div className="site-hero2-copy">
            <p className="site-kicker">{hero?.kicker ?? 'For students, freelancers and small teams'}</p>
            {hero?.headline ? <h1 className="site-display-xl">{hero.headline}</h1> : <h1 className="site-display-xl" aria-label="Your entire world, organised.">
              <span aria-hidden="true">{words('Your entire world,')}<span className="site-line site-word"><span style={{ ['--i' as string]: 3 }}><em>organised</em><span className="site-dot" /></span></span></span>
            </h1>}
            <p className="site-hero2-lead">{hero?.lead ?? 'One app for your to-do list, projects, notes, files, calendar and team chat, with an AI helper that suggests changes and only makes them when you say yes.'}</p>
            <div className="site-actions">
              <Link className="site-button site-button-large" href={signedIn ? '/workspace' : '/sign-up'}>{signedIn ? 'Open AVEN.' : hero?.cta ?? 'Start free'} <span className="site-arrow" aria-hidden="true">→</span></Link>
              <Link className="site-button-quiet site-button-large" href="#how">{hero?.ctaSecondary ?? 'See how it works'}</Link>
            </div>
            <p className="site-hero2-meta"><span>Free plan, no card needed</span>{from?.length ? <span>Paid plans from {formatPrice(Math.min(...from))} a month</span> : null}<span>English, Deutsch, Français, Español</span></p>
            <div className="xp-flush"><ExperienceButton signedIn={signedIn} initial={choices.own} label={translate(language, 'exp.open')} /></div>
            {experience ? <PageViewed audience={experience.config.audience} page="/" /> : null}
          </div>
          <HeroStage />
        </div>
      </section>

      {usecases.length ? (
        <section className="site-section site-section-sand" aria-labelledby="goals-title">
          <div className="site-wrap">
            <div className="site-section-head"><p className="site-kicker">Your goals first</p><h2 className="site-statement" id="goals-title">What you came to <em>do</em>.</h2></div>
            <ul className="site-audiences">{usecases.map((item) => <li key={item.key}><h3 className="site-h3">{item.title}</h3><p className="site-body">{item.body}</p>{item.href ? <Link className="site-arrow-link" href={item.href}>{item.title}</Link> : null}</li>)}</ul>
          </div>
        </section>
      ) : null}

      <section className="site-section">
        <div className="site-wrap site-chaos">
          <div className="site-section-head" data-reveal="left">
            <p className="site-kicker">The problem</p>
            <h2 className="site-statement">Your work is in more places than <em>you</em> are.</h2>
            <p className="site-lead">Deadlines in one app, notes in another, files in a third, and what your group decided lost in a chat. You end up copying and searching between them, and your AI chat knows none of it.</p>
          </div>
          <Chaos />
        </div>
      </section>

      <section className="site-section site-section-sand" aria-labelledby="who-title">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">Who it’s for</p>
            <h2 className="site-statement" id="who-title">Made for students, freelancers and <em>small teams</em>.</h2>
          </div>
          <ul className="site-audiences">
            {groups.map((item) => <li key={item.title}><Icon name={item.icon} size={22} /><h3 className="site-h3">{item.title}</h3><p className="site-body">{item.body}</p><Link className="site-arrow-link" href={item.href}>{item.link}</Link></li>)}
          </ul>
        </div>
      </section>

      <section className="site-section" id="how" aria-labelledby="how-title">
        <div className="site-wrap site-split">
          <div className="site-section-head" data-reveal="left">
            <p className="site-kicker">How it works</p>
            <h2 className="site-statement" id="how-title">Four steps to <em>get going</em>.</h2>
            <p className="site-lead">Nothing to install: AVEN. runs in your browser on a computer, tablet or phone.</p>
          </div>
          <ol className="site-steps">{steps.map(([title, body]) => <li key={title}><h3 className="site-h3">{title}</h3><p className="site-body">{body}</p></li>)}</ol>
        </div>
      </section>

      <section className="site-section site-night" aria-labelledby="core-title">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">What’s inside</p>
            <h2 className="site-statement" id="core-title">The parts you’ll use <em>every day</em>.</h2>
          </div>
          <ul className="site-core">{everyday.map((item) => <li key={item.slug}><Link className="site-core-link" href={`/features/${item.slug}`}><Icon name={item.icon} size={22} /><strong>{item.name}</strong><span>{item.everyday}</span></Link></li>)}</ul>
          <p className="site-actions"><Link className="site-arrow-link" href="/product#modules">See all 28 parts</Link></p>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">A day in AVEN.</p>
            <h2 className="site-statement">From the first class to <em>done</em>.</h2>
            <p className="site-lead">An example: Mayu studies marketing and designs menus for a café on the side.</p>
          </div>
          <DayStory />
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap site-split">
          <div className="site-section-head" data-reveal="left">
            <p className="site-kicker">AVEN Intelligence</p>
            <h2 className="site-statement">An assistant that knows your work, and <em>asks first</em>.</h2>
            <p className="site-lead">It reads only what you can see and shows where each answer came from. Every change it suggests waits for your yes, and can be undone.</p>
            <p className="site-actions"><Link className="site-arrow-link" href="/features/intelligence">How AVEN Intelligence works</Link><Link className="site-arrow-link" href="/features/ai-approvals">Approvals and undo</Link></p>
          </div>
          <AiDemo />
        </div>
      </section>

      <section className="site-section site-night">
        <div className="site-wrap site-split">
          <div className="site-section-head" data-reveal="left">
            <p className="site-kicker">Trust</p>
            <h2 className="site-statement">Your work stays <em>yours</em>.</h2>
            <p className="site-lead">These are things the product does today, not promises.</p>
            <p className="site-actions"><Link className="site-arrow-link" href="/security">How AVEN. keeps your work safe</Link></p>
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
          </div>
          <PlanCards plans={plans} signedIn={signedIn} />
          <p className="site-actions"><Link className="site-arrow-link" href="/pricing">Compare every plan</Link></p>
        </div>
      </section>

      <Finale signedIn={signedIn} />
    </>
  );
}
