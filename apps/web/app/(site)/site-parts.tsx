import Image from 'next/image';
import Link from 'next/link';
import { Icon } from '../workspace/home-icons';
import { features, type Feature } from './site-content';
import { featureNames, formatBytes, formatLimit, formatPrice, planFit, planUnit, type PublicPlan } from './plans';

/** A real screenshot of the app in a quiet window frame. */
export function Shot({ src, alt, priority = false }: { src: string; alt: string; priority?: boolean }) {
  return (
    <figure className="site-shot">
      <div className="site-shot-bar" aria-hidden="true"><i /><i /><i /></div>
      <Image src={src} alt={alt} width={1440} height={900} sizes="(min-width: 1280px) 1200px, 100vw" priority={priority} />
    </figure>
  );
}

/** The closing moment of every page: night, an orbit of every part, and the full stop. */
export function Cta({ title = 'organised', body = 'Start on the Free plan. Upgrade only when you need more room.', signedIn = false }: { title?: string; body?: string; signedIn?: boolean }) {
  return (
    <section className="site-section site-night site-finale">
      <div className="site-finale-orbit" aria-hidden="true">{features.map((feature, i) => <span key={feature.slug} style={{ ['--a' as string]: `${(i / features.length) * 360}deg` }} />)}</div>
      <div className="site-wrap">
        <p className="site-kicker" style={{ justifyContent: 'center' }}>Your entire world,</p>
        <h2 className="site-display-xl" data-reveal="scale"><em>{title}</em><span className="site-dot" /></h2>
        <p className="site-lead">{body}</p>
        <div className="site-actions">
          <Link className="site-button site-button-large" href={signedIn ? '/workspace' : '/sign-up'}>{signedIn ? 'Open AVEN.' : 'Start free'} <span className="site-arrow" aria-hidden="true">→</span></Link>
          <Link className="site-button-quiet site-button-large" href="/pricing">Compare plans</Link>
        </div>
      </div>
    </section>
  );
}
export const Finale = Cta;

export function ModuleGrid({ items = features }: { items?: Feature[] }) {
  return (
    <ul className="site-modules">
      {items.map((feature) => (
        <li key={feature.slug}><Link href={`/features/${feature.slug}`}><Icon name={feature.icon} size={22} /><strong>{feature.name}</strong><span>{feature.line}</span></Link></li>
      ))}
    </ul>
  );
}

/** What each paid plan adds, in words, from the live catalogue. */
export function planHighlights(plan: PublicPlan): string[] {
  const seat = plan.perSeatLimits;
  const storage = plan.limits.storageBytes === null ? 'Unlimited storage' : seat?.storageBytes ? `${formatBytes(seat.storageBytes)} storage per person` : `${formatBytes(plan.limits.storageBytes)} storage`;
  const credits = plan.limits.aiCredits === null ? 'Unlimited AI credits' : seat?.aiCredits ? `${seat.aiCredits.toLocaleString('en-AU')} AI credits per person each month` : `${plan.limits.aiCredits.toLocaleString('en-AU')} AI credits each month`;
  const members = plan.limits.members === null ? 'Unlimited members' : `Up to ${plan.limits.members} members`;
  const projects = plan.limits.projects === null ? 'Unlimited projects and databases' : `${formatLimit(plan.limits.projects)} projects, ${formatLimit(plan.limits.databases)} databases`;
  const workspaces = plan.limits.workspaces === undefined ? [] : [plan.limits.workspaces === null ? 'Unlimited workspaces' : plan.limits.workspaces === 1 ? '1 workspace' : `Up to ${plan.limits.workspaces} workspaces`];
  return [...workspaces, members, projects, storage, credits, ...plan.features.map((feature) => featureNames[feature])];
}

export function PlanCards({ plans, signedIn = false }: { plans: PublicPlan[] | null; signedIn?: boolean }) {
  if (!plans) return <p className="site-notice" role="status">Prices could not be loaded just now. Current prices are always shown in your workspace settings, or contact us and we will send them.</p>;
  const shown = plans.filter((plan) => plan.key !== 'ENTERPRISE');
  const enterprise = plans.find((plan) => plan.key === 'ENTERPRISE');
  const start = signedIn ? '/workspace/settings' : '/sign-up';
  return (
    <>
      <div className="site-plans">
        {shown.map((plan) => (
          <article key={plan.key} className={`site-plan${plan.key === 'PRO' ? ' is-featured' : ''}`} aria-labelledby={`plan-${plan.key}`}>
            <div>
              <h3 id={`plan-${plan.key}`}>{plan.name}{plan.key === 'PRO' ? <span className="site-plan-tag">Recommended</span> : null}</h3>
              <p className="site-body">{planFit[plan.key] ?? plan.tagline}</p>
            </div>
            <p className="site-price">
              <strong>{plan.priceCents === null ? 'Custom' : plan.priceCents === 0 ? 'A$0' : formatPrice(plan.priceCents)}</strong>
              <span>{planUnit(plan)}</span>
            </p>
            <Link className={plan.key === 'PRO' ? 'site-button' : 'site-button-quiet'} href={start}>{plan.priceCents === 0 ? 'Start free' : `Choose ${plan.name}`}</Link>
          </article>
        ))}
      </div>
      {enterprise ? (
        <div className="site-enterprise-band">
          <div><h3 className="site-h3">{enterprise.name}</h3><p className="site-body">{enterprise.tagline}, for larger organisations.</p></div>
          <Link className="site-button-quiet" href="/contact?topic=enterprise">Talk to us</Link>
        </div>
      ) : null}
    </>
  );
}
