import Link from 'next/link';
import { translate } from './i18n/core';
import { requestLanguage } from './i18n/request-language';
import './(site)/site.css';

const brand = 'AVEN.';

export async function generateMetadata() {
  return { title: `${translate(await requestLanguage(), 'nf.title')} · AVEN.`, robots: { index: false } };
}

/** Any address that does not exist, on the website or in the app, in the visitor's language. */
export default async function NotFound() {
  const language = await requestLanguage();
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  return (
    <div className="site">
      <main id="main" className="site-page-hero is-centred site-not-found">
        <div className="site-wrap">
          <Link href="/" className="site-wordmark">{brand}</Link>
          <p className="site-eyebrow">{t('nf.title')}</p>
          <h1 className="site-h1">{t('a5.nf.heading')}</h1>
          <p className="site-lead">{t('a5.nf.body')}</p>
          <div className="site-actions">
            <Link className="site-button site-button-large" href="/">{t('a5.nf.home')}</Link>
            <Link className="site-button-quiet site-button-large" href="/workspace">{t('nf.open')}</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
