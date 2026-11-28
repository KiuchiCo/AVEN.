'use client';

import { useState } from 'react';

/** Business is billed per seat: slide to see the monthly total. The price comes from the API catalogue via the page. */
export function SeatCalculator({ priceCents, storagePerSeatGb, creditsPerSeat }: { priceCents: number; storagePerSeatGb: number | null; creditsPerSeat: number | null }) {
  const [seats, setSeats] = useState(10);
  const total = (priceCents * seats) / 100;
  return (
    <div className="site-seats">
      <div style={{ display: 'grid', gap: 10 }}>
        <label htmlFor="site-seats">Business for {seats} {seats === 1 ? 'person' : 'people'}</label>
        <input id="site-seats" type="range" min={1} max={100} value={seats} onChange={(event) => setSeats(Number(event.target.value))} aria-valuetext={`${seats} seats`} />
      </div>
      <output htmlFor="site-seats" aria-live="polite">A${total.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<small style={{ fontFamily: 'var(--s-ui)', fontSize: '.875rem', color: '#a89e8f' }}> / month</small></output>
      <small>{[storagePerSeatGb && `${(storagePerSeatGb * seats).toLocaleString('en-AU')} GB storage`, creditsPerSeat && `${(creditsPerSeat * seats).toLocaleString('en-AU')} AI credits a month`].filter(Boolean).join(' and ')} for the workspace. Seats follow the number of members who are not guests.</small>
    </div>
  );
}
