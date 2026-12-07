'use client';

import { useState, type FormEvent } from 'react';
import { apiMessage } from '../../workspace/api-error';

const topics = [['general', 'General question'], ['sales', 'Plans and pricing'], ['enterprise', 'Enterprise'], ['support', 'Help with my account'], ['privacy', 'Privacy and data']] as const;
type Topic = (typeof topics)[number][0];
const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');

/** Sends to the API's /contact endpoint, which emails the team inbox. It only says "sent" when the API confirmed it. */
export function ContactForm({ initialTopic }: { initialTopic: string }) {
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'done' } | { kind: 'error'; message: string; field?: string }>({ kind: 'idle' });
  const topic: Topic = topics.some(([key]) => key === initialTopic) ? initialTopic as Topic : 'general';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    setState({ kind: 'sending' });
    try {
      if (!apiBase) throw new Error('The contact form is not set up yet, so your message could not be sent.');
      const response = await fetch(`${apiBase}/contact`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
      if (response.status === 429) throw new Error('Too many messages from this connection. Please wait a few minutes and try again.');
      if (!response.ok) throw new Error(apiMessage((await response.json().catch(() => null)) as { message?: string } | null, 'Your message could not be sent. Please try again.'));
      form.reset(); setState({ kind: 'done' });
    } catch (error) {
      setState({ kind: 'error', message: error instanceof TypeError ? 'We could not reach AVEN. Check your connection and try again.' : error instanceof Error ? error.message : 'Your message could not be sent. Please try again.' });
    }
  }

  if (state.kind === 'done') return <div className="site-form-status is-done" role="status"><strong>Thank you, your message has been sent.</strong> We will reply to the email address you gave us.</div>;
  return (
    <form className="site-form" onSubmit={submit} noValidate aria-describedby={state.kind === 'error' ? 'contact-error' : undefined}>
      <div className="site-form-row">
        <div className="site-field"><label htmlFor="contact-name">Your name</label><input id="contact-name" name="name" autoComplete="name" required maxLength={120} /></div>
        <div className="site-field"><label htmlFor="contact-email">Email address</label><input id="contact-email" name="email" type="email" autoComplete="email" required maxLength={320} /></div>
      </div>
      <div className="site-form-row">
        <div className="site-field"><label htmlFor="contact-company">Company <span className="site-field-hint">(optional)</span></label><input id="contact-company" name="company" autoComplete="organization" maxLength={160} /></div>
        <div className="site-field"><label htmlFor="contact-topic">Topic</label><select id="contact-topic" name="topic" defaultValue={topic}>{topics.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
      </div>
      <div className="site-field"><label htmlFor="contact-message">Message</label><textarea id="contact-message" name="message" required minLength={10} maxLength={5000} aria-describedby="contact-message-hint" /><span id="contact-message-hint" className="site-field-hint">At least 10 characters. Please do not include passwords or payment details.</span></div>
      <div className="site-trap" aria-hidden="true"><label htmlFor="contact-website">Leave this empty</label><input id="contact-website" name="website" tabIndex={-1} autoComplete="off" /></div>
      {state.kind === 'error' ? <p id="contact-error" className="site-form-status is-error" role="alert">{state.message}</p> : null}
      <div><button className="site-button site-button-large" type="submit" disabled={state.kind === 'sending'}>{state.kind === 'sending' ? 'Sending…' : 'Send message'}</button></div>
    </form>
  );
}
