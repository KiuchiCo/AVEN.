import Link from 'next/link';

/** The frame shared by the legal pages. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <section className="site-page-hero">
      <div className="site-wrap">
        <div className="site-article">
          <article className="site-prose">
            <p className="site-eyebrow">Legal</p>
            <h1 className="site-h1">{title}</h1>
            <p className="site-body">Last updated {updated}</p>
            {children}
          </article>
          <aside aria-label="Legal pages">
            <h2>Legal</h2>
            <Link href="/legal/privacy">Privacy policy</Link>
            <Link href="/legal/terms">Terms of service</Link>
            <Link href="/contact?topic=privacy">Contact us about privacy</Link>
          </aside>
        </div>
      </div>
    </section>
  );
}
