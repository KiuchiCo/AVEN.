'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../workspace/home-icons';
import { everydayFeatures, featureGroups, features } from './site-content';
import { byPriority, featureOfSlug } from '../experience/shared';

// The four questions visitors ask first: is it for my team, what does it cost, can I trust it, where is help.
const links = [['Teams', '/teams'], ['Pricing', '/pricing'], ['Security', '/security'], ['Help', '/help']] as const;

/** The website's header: a Product menu (a disclosure, not an ARIA menu, so it reads as plain links), and one panel holding everything on phones. */
export function SiteHeader({ signedIn, priorities = [] }: { signedIn: boolean; priorities?: string[] }) {
  // Order only: every feature stays in the menu.
  const everyday = byPriority(everydayFeatures, (feature) => featureOfSlug(feature.slug), priorities);
  const all = byPriority(features, (feature) => featureOfSlug(feature.slug), priorities);
  const [open, setOpen] = useState<'product' | 'mobile' | null>(null);
  const [preview, setPreview] = useState(features[0]);
  const productButton = useRef<HTMLButtonElement>(null);
  const mobileButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (returnFocus: boolean) => { setOpen(null); if (returnFocus) (open === 'product' ? productButton : mobileButton).current?.focus(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(true); };
    const onPointer = (event: PointerEvent) => { if (!header.current?.contains(event.target as Node)) close(false); };
    document.addEventListener('keydown', onKey); document.addEventListener('pointerdown', onPointer);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPointer); };
  }, [open]);

  const done = () => setOpen(null);
  const account = signedIn
    ? <Link className="site-button" href="/workspace" onClick={done}>Open AVEN.</Link>
    : <><Link className="site-link-quiet" href="/sign-in" onClick={done}>Sign in</Link><Link className="site-button" href="/sign-up" onClick={done}>Start free</Link></>;

  return (
    <header className="site-header" ref={header} data-open={open ?? undefined}>
      <div className="site-wrap site-header-bar">
        <Link href="/" className="site-wordmark" onClick={done}>AVEN.</Link>
        <nav className="site-nav" aria-label="Main">
          <button ref={productButton} type="button" className="site-nav-item" aria-expanded={open === 'product'} aria-controls="site-product-menu" onClick={() => setOpen(open === 'product' ? null : 'product')}>
            Product <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          {links.map(([label, href]) => <Link key={href} className="site-nav-item" href={href}>{label}</Link>)}
        </nav>
        <div className="site-header-account">{account}</div>
        <button ref={mobileButton} type="button" className="site-menu-button" aria-expanded={open === 'mobile'} aria-controls="site-mobile-menu" aria-label={open === 'mobile' ? 'Close menu' : 'Open menu'} onClick={() => setOpen(open === 'mobile' ? null : 'mobile')}>
          <span aria-hidden="true" />
        </button>
      </div>

      {/* The Product menu: a night panel. Every part, grouped, as a quiet list; whichever one you point at or tab to is previewed beside it. */}
      <div id="site-product-menu" className="site-mega site-mega2" hidden={open !== 'product'}>
        <div className="site-wrap site-mega2-grid">
          <div className="site-mega2-groups">
            {/* Two tiers, so a first-time visitor sees six parts, not twenty-one: the everyday parts with a plain sentence, then the rest by what they are for. */}
            <section className="site-mega2-start" aria-labelledby="mega-start">
              <h2 id="mega-start">Start here: the parts you’ll use every day</h2>
              <ul>{everyday.map((feature, i) => (
                <li key={feature.slug} style={{ ['--i' as string]: i }}>
                  <Link href={`/features/${feature.slug}`} className={preview.slug === feature.slug ? 'is-on' : undefined} onClick={done} onMouseEnter={() => setPreview(feature)} onFocus={() => setPreview(feature)}>
                    <Icon name={feature.icon} size={18} /><span><strong>{feature.name}</strong><small>{feature.everyday}</small></span>
                  </Link>
                </li>
              ))}</ul>
            </section>
            <section className="site-mega2-more" aria-labelledby="mega-more">
              <h2 id="mega-more">More, when you need it</h2>
              <div>{featureGroups.map((group) => (
                <div key={group}>
                  <h3>{group}</h3>
                  <ul>{all.filter((feature) => feature.group === group && !feature.everyday).map((feature, i) => (
                    <li key={feature.slug} style={{ ['--i' as string]: i + 6 }}>
                      <Link href={`/features/${feature.slug}`} className={preview.slug === feature.slug ? 'is-on' : undefined} onClick={done} onMouseEnter={() => setPreview(feature)} onFocus={() => setPreview(feature)}>{feature.name}</Link>
                    </li>
                  ))}</ul>
                </div>
              ))}</div>
            </section>
          </div>
          <div className="site-mega2-preview" aria-hidden="true" key={preview.slug}>
            <i><Icon name={preview.icon} size={26} /></i>
            <p className="site-mega2-group">{preview.group}</p>
            <p className="site-mega2-name">{preview.name}<span className="site-dot" /></p>
            <p className="site-mega2-line">{preview.line}</p>
            <ul>{preview.capabilities.slice(0, 3).map((cap) => <li key={cap.title}>{cap.title}</li>)}</ul>
          </div>
          <div className="site-mega2-foot">
            <Link href="/product" onClick={done}>Product overview <span aria-hidden="true">→</span></Link>
            <Link href="/integrations" onClick={done}>Integrations <span aria-hidden="true">→</span></Link>
            <Link href="/pricing" onClick={done}>Pricing <span aria-hidden="true">→</span></Link>
            <Link href="/enterprise" onClick={done}>Enterprise <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </div>

      <div id="site-mobile-menu" className="site-mobile" hidden={open !== 'mobile'}>
        <nav aria-label="Main">
          <Link href="/product" onClick={done}>Product overview</Link>
          <details>
            <summary>Features</summary>
            <p className="site-mobile-tier">Start here: the parts you’ll use every day</p>
            <ul>{everyday.map((feature) => <li key={feature.slug}><Link href={`/features/${feature.slug}`} onClick={done}>{feature.name}</Link></li>)}</ul>
            <p className="site-mobile-tier">More, when you need it</p>
            <ul>{all.filter((feature) => !feature.everyday).map((feature) => <li key={feature.slug}><Link href={`/features/${feature.slug}`} onClick={done}>{feature.name}</Link></li>)}</ul>
          </details>
          <Link href="/integrations" onClick={done}>Integrations</Link>
          {links.map(([label, href]) => <Link key={href} href={href} onClick={done}>{label}</Link>)}
          <Link href="/enterprise" onClick={done}>Enterprise</Link>
          <Link href="/faq" onClick={done}>FAQ</Link>
          <Link href="/about" onClick={done}>About</Link>
          <Link href="/contact" onClick={done}>Contact</Link>
        </nav>
        <div className="site-mobile-account">{account}</div>
      </div>
    </header>
  );
}
