import Link from 'next/link';
import { faqGroups } from '../faq/faq-content';
import { Rich } from '../help/rich';
import { featureNames, formatBytes, formatLimit, loadPlans, type PublicPlan } from '../plans';
import { Cta, planHighlights } from '../site-parts';
import { isSignedIn } from '../site-auth';
import { PricingBoard } from './pricing-board';
import './pricing.css';
import { getExperience } from '../../experience/server';
import { PageViewed } from '../../experience/site-experience-button';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/pricing', 'Pricing', 'AVEN. plans in Australian dollars: Free (no card needed), Plus and Pro for the whole workspace, Business per person, and Enterprise. Monthly or yearly with two months free.');

const storage = (plan: PublicPlan) => (plan.limits.storageBytes === null ? 'Unlimited' : plan.perSeatLimits?.storageBytes ? `${formatBytes(plan.perSeatLimits.storageBytes)} per seat` : formatBytes(plan.limits.storageBytes));
const credits = (plan: PublicPlan) => (plan.limits.aiCredits === null ? 'Unlimited' : plan.perSeatLimits?.aiCredits ? `${plan.perSeatLimits.aiCredits.toLocaleString('en-AU')} per seat` : plan.limits.aiCredits.toLocaleString('en-AU'));
const rows: [string, (plan: PublicPlan) => string][] = [
  ['Workspaces you can use', (plan) => (plan.limits.workspaces === undefined ? 'See Settings' : formatLimit(plan.limits.workspaces))],
  ['Members (not counting guests)', (plan) => formatLimit(plan.limits.members)],
  ['Projects', (plan) => formatLimit(plan.limits.projects)],
  ['Databases', (plan) => formatLimit(plan.limits.databases)],
  ['Automations', (plan) => formatLimit(plan.limits.workflows)],
  ['Custom AI agents', (plan) => (plan.limits.customAgents === 0 ? '—' : formatLimit(plan.limits.customAgents))],
  ['Storage', storage],
  ['AI credits each month', credits],
];

export default async function PricingPage() {
  const [plans, signedIn, experience] = await Promise.all([loadPlans(), isSignedIn(), getExperience(['pricing.intro'])]);
  // Wording only: the plans and prices below come from the billing catalogue and are the same for everyone.
  const note = experience?.content['pricing.intro'];
  const billing = faqGroups.find((group) => group.id === 'plans-billing')!;
  const shown = plans?.filter((plan) => plan.key !== 'ENTERPRISE').map((plan) => ({ ...plan, yearlyPriceCents: plan.yearlyPriceCents ?? null })) ?? [];
  const seatCredits = plans?.find((plan) => plan.key === 'BUSINESS')?.perSeatLimits?.aiCredits;
  // The most short questions an allowance covers: each assistant step sends its built-in instructions (about 1,300 tokens), so 2 credits is the
  // usual minimum per question (measured on recorded usage, docs/website-clarity-audit/09-CLARITY-COMPRESSION-AUDIT.md). An upper limit, never an average.
  const creditRows = (plans ?? []).filter((plan) => plan.limits.aiCredits !== null).map((plan) => {
    const perSeat = plan.perSeatLimits?.aiCredits;
    const credits = perSeat ?? plan.limits.aiCredits!;
    const suffix = perSeat ? ' per paid seat' : '';
    return [plan.name, `${credits.toLocaleString('en-AU')}${suffix}`, `about ${Math.floor(credits / 2).toLocaleString('en-AU')}${suffix}`] as const;
  });
  return (
    <>
      <section className="site-pricing-hero">
        <div className="site-wrap">
          <p className="site-kicker">Pricing</p>
          <div className="site-pricing-hero-grid">
            <div>
              <h1 className="site-pricing-title">Start free. Upgrade when you need <em>more</em><span className="site-dot" /></h1>
              <p className="site-lead">Every plan includes tasks, projects, documents, calendar, files, messages and AVEN Intelligence. Paid plans add room, and Pro and Business add a few advanced features.</p>
            </div>
            <ul className="site-pricing-facts"><li>Free never runs out, and needs no card</li><li>Plus and Pro: one price for the whole workspace</li><li>Business: per person, and guests are free</li><li>Australian dollars, monthly or yearly (two months free)</li></ul>
          </div>
        </div>
      </section>

      {experience ? <PageViewed audience={experience.config.audience} page="/pricing" /> : null}
      {note ? <section className="site-section" aria-labelledby="for-you"><div className="site-wrap xp-stack"><h2 className="site-h2" id="for-you">{note.title}</h2><p className="site-body">{note.body}</p></div></section> : null}

      <section className="site-section site-pricing-board-section">
        <div className="site-wrap">
          {plans ? <PricingBoard plans={shown} highlights={Object.fromEntries(shown.map((plan) => [plan.key, planHighlights(plan)]))} enterprise={plans.find((plan) => plan.key === 'ENTERPRISE') ?? null} signedIn={signedIn} />
            : <p className="site-notice" role="status">Prices could not be loaded just now. Current prices are always shown in your workspace settings, or contact us and we will send them.</p>}
          {plans ? <p className="site-body">Your plan sets how many workspaces you can use at once, counting your personal one. If you move to a plan with fewer, nothing is deleted: the extra workspaces stay readable but become view-only, and the oldest ones stay fully usable. Upgrade again and they open back up.</p> : null}
        </div>
      </section>

      {plans ? (
        <section className="site-section">
          <div className="site-wrap">
            <div className="site-section-head"><h2 className="site-h2">Compare plans</h2></div>
            <div className="site-table-wrap" role="region" aria-label="Plan comparison table" tabIndex={0}>
              <table className="site-table">
                <caption>Limits and features by plan</caption>
                <thead><tr><th scope="col">Plan</th>{plans.map((plan) => <th key={plan.key} scope="col">{plan.name}</th>)}</tr></thead>
                <tbody>
                  {rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th>{plans.map((plan) => <td key={plan.key}>{value(plan)}</td>)}</tr>)}
                  {(Object.keys(featureNames) as (keyof typeof featureNames)[]).map((feature) => (
                    <tr key={feature}><th scope="row">{featureNames[feature]}</th>{plans.map((plan) => <td key={plan.key}>{plan.features.includes(feature) ? <span className="site-yes" aria-label="Included">✓</span> : <span aria-label="Not included">—</span>}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="site-body site-actions">All plans include tasks, projects, documents, databases, calendar, files, the Knowledge Hub, messages, whiteboards, automations and AVEN Intelligence.</p>
          </div>
        </section>
      ) : null}

      {plans ? (
        <section className="site-section site-section-sand" aria-labelledby="ai-credits">
          <div className="site-wrap site-split">
            <div className="site-section-head"><h2 className="site-h2" id="ai-credits">What are AI credits?</h2></div>
            <div className="site-prose">
              <p>AI credits are what AVEN Intelligence runs on. Asking a question, getting writing help, Find with AI and AI steps in automations use them. Search and your daily briefing use none.</p>
              <p>One credit covers 1,000 tokens (small pieces of words) that the assistant reads or writes in one step. Every step also includes the assistant’s built-in instructions, so a short question usually uses at least 2 credits. A question that makes it look through your work takes several steps, and summarising a long document uses more.</p>
              <table className="site-table site-credit-table">
                <caption>The most short questions each plan’s credits cover in a month</caption>
                <thead><tr><th scope="col">Plan</th><th scope="col">AI credits a month</th><th scope="col">Short questions, at most</th></tr></thead>
                <tbody>{creditRows.map(([name, credits, questions]) => <tr key={name}><th scope="row">{name}</th><td>{credits}</td><td>{questions}</td></tr>)}</tbody>
              </table>
              <p className="site-note">Upper limits at 2 credits a question, not averages: you get fewer when the assistant reads documents or looks things up. Typical figures will be published once there is enough real use to measure.</p>
              <ul className="site-pricing-facts">
                <li>Shared: everyone in the workspace uses one allowance.{seatCredits ? ` On Business, each paid seat adds ${seatCredits.toLocaleString('en-AU')}; guests share it but don’t add to it.` : ''}</li>
                <li>Monthly: credits refresh on your billing day (on the 1st on Free), and unused credits don’t carry over.</li>
                <li>If they run out, only the AI features pause, until the 1st or until you upgrade. Everything else keeps working. Settings shows how many are left.</li>
              </ul>
            </div>
          </div>
        </section>
      ) : null}

      <section className="site-section">
        <div className="site-wrap site-split">
          <div className="site-section-head"><h2 className="site-h2">Billing questions</h2><Link className="site-arrow-link" href="/faq">All questions</Link></div>
          <div className="site-faq">
            <div className="site-faq-group">{billing.items.map((item) => <details key={item.q}><summary>{item.q}</summary><p><Rich text={item.a} /></p></details>)}</div>
          </div>
        </div>
      </section>

      <Cta signedIn={signedIn} />
    </>
  );
}
