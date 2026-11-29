'use client';

import Link from 'next/link';
import { useState } from 'react';

/** "Was this helpful?" It isn't sent anywhere: a no leads to the contact form, where the reader can say what was missing. */
export function ArticleFeedback() {
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(null);
  return (
    <div className="hc-feedback" aria-live="polite">
      {answer === null ? <>
        <span id="hc-feedback-q">Was this article helpful?</span>
        <div role="group" aria-labelledby="hc-feedback-q">
          <button type="button" onClick={() => setAnswer('yes')}>Yes</button>
          <button type="button" onClick={() => setAnswer('no')}>No</button>
        </div>
      </> : answer === 'yes' ? <span>Thanks, glad it helped.</span>
        : <span>Sorry it didn’t. <Link href="/contact?topic=support">Tell us what was missing</Link> and we’ll answer and improve the article.</span>}
    </div>
  );
}
