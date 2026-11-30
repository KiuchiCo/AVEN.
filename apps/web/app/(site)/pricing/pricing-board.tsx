'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatPrice, planFit, type PublicPlan } from '../plans';

type Interval = 'month' | 'year';
const money = (cents: number) => `A$${(cents / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The plans as one board, with a Monthly / Yearly switch. Every figure comes from the API catalogue the app bills by: yearly is the
 * catalogue's yearly price (ten months' worth), shown as its monthly equivalent with the yearly total and the saving underneath.
 * The Business seat calculator below follows the same switch.
 */
export function PricingBoard({ plans, highlights, enterprise, signedIn }: { plans: PublicPlan[]; highlights: Record<string, string[]>; enterprise: PublicPlan | null; signedIn: boolean }) {
  const [interval, setBillingInterval] = useState<Interval>('month');
  const [seats, setSeats] = useState(10);
  const offersYearly = plans.some((plan) => plan.priceCents && plan.yearlyPriceCents); // an older API without yearly prices: no switch
  const yearly = offersYearly && interval === 'year';
  const business = plans.find((plan) => plan.key === 'BUSINESS');
  const start = (plan: PublicPlan) => (signedIn ? `/workspace/settings${yearly && plan.priceCents ? '?interval=year' : ''}` : '/sign-up');

  const price = (plan: PublicPlan) => {
    // Every price says what it covers: the whole workspace (Plus, Pro) or each member (Business).
    const who = plan.perSeat ? 'per person' : 'whole workspace';
    if (!plan.priceCents) return { amount: 'A$0', unit: 'forever', note: 'No card needed' };
    if (!yearly || plan.yearlyPriceCents === null) return { amount: formatPrice(plan.priceCents), unit: `per month, ${who}`, note: plan.yearlyPriceCents ? `or ${money(plan.yearlyPriceCents)} a year${plan.perSeat ? ' per person' : ''}` : 'Billed monthly' };
    return { amount: money(Math.round(plan.yearlyPriceCents / 12)), unit: `a month, billed yearly, ${who}`, note: `${money(plan.yearlyPriceCents)} a year${plan.perSeat ? ' per person' : ''} · save ${money(plan.priceCents * 12 - plan.yearlyPriceCents)}` };
  };
  const seatTotal = business?.priceCents ? (yearly && business.yearlyPriceCents ? business.yearlyPriceCents : business.priceCents) * seats : null;
  const storageGb = business?.perSeatLimits?.storageBytes ? Math.round(business.perSeatLimits.storageBytes / 1024 ** 3) : null;
  const credits = business?.perSeatLimits?.aiCredits ?? null;

  return (
    <div className="site-pb">
      {offersYearly ? (
        <div className="site-pb-switch" role="radiogroup" aria-label="Billing">
          <button type="button" role="radio" aria-checked={!yearly} onClick={() => setBillingInterval('month')}>Monthly</button>
          <button type="button" role="radio" aria-checked={yearly} onClick={() => setBillingInterval('year')}>Yearly <span>2 months free</span></button>
        </div>
      ) : null}

      <ol className="site-pb-board">
        {plans.map((plan) => {
          const { amount, unit, note } = price(plan);
          const featured = plan.key === 'PRO';
          return (
            <li key={plan.key} className={`site-pb-plan${featured ? ' is-featured' : ''}`} aria-labelledby={`pb-${plan.key}`}>
              <header><h3 id={`pb-${plan.key}`}>{plan.name}</h3>{featured ? <span className="site-pb-tag">Recommended</span> : null}</header>
              <p className="site-pb-tagline">{planFit[plan.key] ?? plan.tagline}</p>
              {/* keyed by the interval, so the figure re-enters when it changes */}
              <p className="site-pb-price" key={interval}><strong>{amount}</strong><span>{unit}</span></p>
              <p className="site-pb-note">{note}</p>
              <Link className={featured ? 'site-button' : 'site-button-quiet'} href={start(plan)}>{plan.priceCents ? `Choose ${plan.name}` : 'Start free'}</Link>
              <ul>{(highlights[plan.key] ?? []).map((line) => <li key={line}>{line}</li>)}</ul>
            </li>
          );
        })}
      </ol>

      {enterprise ? (
        <p className="site-pb-enterprise"><strong>{enterprise.name}</strong><span>{enterprise.tagline}. Every Business feature, with limits and terms set for your organisation.</span><Link className="site-arrow-link" href="/contact?topic=enterprise">Talk to us</Link></p>
      ) : null}

      {business && seatTotal !== null ? (
        <div className="site-seats">
          <div style={{ display: 'grid', gap: 10 }}>
            <label htmlFor="site-seats">Business for {seats} {seats === 1 ? 'person' : 'people'}</label>
            <input id="site-seats" type="range" min={1} max={100} value={seats} onChange={(event) => setSeats(Number(event.target.value))} aria-valuetext={`${seats} seats`} />
          </div>
          <output htmlFor="site-seats" aria-live="polite">{money(seatTotal)}<small style={{ fontFamily: 'var(--s-ui)', fontSize: '.875rem', color: '#a89e8f' }}> / {yearly ? 'year' : 'month'}</small></output>
          <small>{[storageGb && `${(storageGb * seats).toLocaleString('en-AU')} GB storage`, credits && `${(credits * seats).toLocaleString('en-AU')} AI credits a month`].filter(Boolean).join(' and ')} for the workspace. Seats follow the number of members who are not guests.</small>
        </div>
      ) : null}
    </div>
  );
}
