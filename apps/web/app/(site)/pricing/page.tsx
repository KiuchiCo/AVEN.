import Link from 'next/link';
import { faqGroups } from '../faq/faq-content';
import { Rich } from '../help/rich';
import { featureNames, formatBytes, formatLimit, loadPlans, type PublicPlan } from '../plans';
import { Cta, planHighlights } from '../site-parts';
import { isSignedIn } from '../site-auth';
import { PricingBoard } from './pricing-board';
import './pricing.css';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/pricing', 'Pricing', 'AVEN. plans in Australian dollars: Free (no card needed), Plus and Pro for the whole workspace, Business per person, and Enterprise. Monthly or yearly with two months free.');

const storage = (plan: PublicPlan) => (plan.limits.storageBytes === null ? 'Unlimited' : plan.perSeatLimits?.storageBytes ? `${formatBytes(plan.perSeatLimits.storageBytes)} per seat` : formatBytes(plan.limits.storageBytes));
const credits = (plan: PublicPlan) => (plan.limits.aiCredits === null ? 'Unlimited' : plan.perSeatLimits?.aiCredits ? `${plan.perSeatLimits.aiCredits.toLocaleString('en-AU')} per seat` : plan.limits.aiCredits.toLocaleString('en-AU'));
const rows: [string, (plan: PublicPlan) => string][] = [
  ['Members (not counting guests)', (plan) => formatLimit(plan.limits.members)],
  ['Projects', (plan) => formatLimit(plan.limits.projects)],
  ['Databases', (plan) => formatLimit(plan.limits.databases)],
  ['Automations', (plan) => formatLimit(plan.limits.workflows)],
  ['Custom AI agents', (plan) => (plan.limits.customAgents === 0 ? '—' : formatLimit(plan.limits.customAgents))],
  ['Storage', storage],
  ['AI credits each month', credits],
];

export default async function PricingPage() {
  const [plans, signedIn] = await Promise.all([loadPlans(), isSignedIn()]);
  const billing = faqGroups.find((group) => group.id === 'plans-billing')!;
  const shown = plans?.filter((plan) => plan.key !== 'ENTERPRISE').map((plan) => ({ ...plan, yearlyPriceCents: plan.yearlyPriceCents ?? null })) ?? [];
  const seatCredits = plans?.find((plan) => plan.key === 'BUSINESS')?.perSeatLimits?.aiCredits;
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
            <ul className="site-pricing-facts"><li>Free never runs out, and needs no card</li><li>Plus and Pro: one price for the whole workspace</li><li>Business: per person, and guests are free</li><li>Australian dollars, monthly or yearly (two months free), paid through Stripe</li></ul>
          </div>
        </div>
      </section>

      <section className="site-section site-pricing-board-section">
        <div className="site-wrap">
          {plans ? <PricingBoard plans={shown} highlights={Object.fromEntries(shown.map((plan) => [plan.key, planHighlights(plan)]))} enterprise={plans.find((plan) => plan.key === 'ENTERPRISE') ?? null} signedIn={signedIn} />
            : <p className="site-notice" role="status">Prices could not be loaded just now. Current prices are always shown in your workspace settings, or contact us and we will send them.</p>}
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
              <p>Each workspace gets a monthly allowance of AI credits for AVEN Intelligence. Asking a question, getting writing help, Find with AI and AI steps in automations use credits. The more text the assistant reads and writes, the more it uses, so a short question uses less than summarising a long document.</p>
              <ul className="site-pricing-facts">
                <li>Shared: everyone in the workspace uses the same allowance.{seatCredits ? ` On Business, each person adds ${seatCredits.toLocaleString('en-AU')} to it.` : ''}</li>
                <li>Monthly: credits refresh on the 1st of each month, and unused credits don’t carry over.</li>
                <li>If they run out, only the AI features pause, until the 1st or until you upgrade. Everything else keeps working.</li>
                <li>Search and your daily briefing use none, and Settings shows how many are left.</li>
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
