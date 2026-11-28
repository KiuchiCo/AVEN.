import type { Metadata } from 'next';

/** The website's public address, for canonical links, the sitemap and social cards. Set NEXT_PUBLIC_SITE_URL when deployed. */
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

/** Title, description, canonical address and social card for one page. */
export function pageMeta(path: string, title: string, description: string): Metadata {
  return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path } };
}
