import Link from 'next/link';
import { ContactForm } from './contact-form';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/contact', 'Contact', 'Questions about AVEN., plans, Enterprise or your data? Send us a message.');

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic } = await searchParams;
  return (
    <section className="site-page-hero">
      <div className="site-wrap site-split">
        <div className="site-contact-aside">
          <div className="site-section-head">
            <p className="site-eyebrow">Contact</p>
            <h1 className="site-h1">Talk to us.</h1>
            <p className="site-lead">Ask about plans, Enterprise, your data or anything else. We reply by email.</p>
          </div>
          <div><h2 className="site-h3">Already using AVEN.?</h2><p className="site-body">Many answers are in the <Link href="/help">Help Centre</Link>. Billing is managed from your workspace’s settings.</p></div>
          <div><h2 className="site-h3">Privacy requests</h2><p className="site-body">You can export or delete your data yourself in settings. For anything else, choose “Privacy and data” as the topic.</p></div>
        </div>
        <ContactForm initialTopic={typeof topic === 'string' ? topic : 'general'} />
      </div>
    </section>
  );
}
