import type { MetadataRoute } from 'next';
import { siteUrl } from './(site)/site-meta';

/** Search engines may read the public website; the signed-in app, invitations, share links and API routes stay out of their index. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/workspace', '/invite', '/shared', '/api', '/mobile'] }],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
