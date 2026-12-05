import Link from 'next/link';
import { features } from './site-content';
import { getExperience } from '../experience/server';
import { PageViewed } from '../experience/site-experience-button';
import { siteSlug } from '../experience/shared';

/** "Start with these": the parts that matter most for the visitor's choices, with why. Absent without choices; it removes nothing from the page. */
export async function ForYou({ page }: Readonly<{ page: '/product' | '/teams' }>) {
  const experience = await getExperience([]);
  if (!experience) return null;
  const items = experience.config.recommended.flatMap((item) => {
    const feature = features.find((entry) => entry.slug === siteSlug(item.feature));
    return feature ? [{ ...feature, reason: item.reason }] : [];
  });
  return <>
    <PageViewed audience={experience.config.audience} page={page} />
    {items.length ? <section className="site-section" aria-labelledby="for-you-title"><div className="site-wrap">
      <h2 className="site-h2" id="for-you-title">Start with these</h2>
      <ul className="site-audiences">{items.slice(0, 3).map((item) => <li key={item.slug}><h3 className="site-h3">{item.name}</h3><p className="site-body">{item.line}</p><p className="site-body">{item.reason}</p><Link className="site-arrow-link" href={`/features/${item.slug}`}>About {item.name}</Link></li>)}</ul>
    </div></section> : null}
  </>;
}
