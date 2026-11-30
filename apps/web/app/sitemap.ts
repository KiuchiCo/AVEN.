import type { MetadataRoute } from 'next';
import { features } from './(site)/site-content';
import { helpArticles, helpCategories } from './(site)/help/help-content';
import { siteUrl } from './(site)/site-meta';

/** Public website pages only. The app (/workspace), invitations and share links are never listed. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ['', '/product', '/teams', '/pricing', '/security', '/integrations', '/enterprise', '/about', '/contact', '/faq', '/help', '/legal/privacy', '/legal/terms', '/sign-up', '/sign-in',
    ...features.map((feature) => `/features/${feature.slug}`), ...helpCategories.map((category) => `/help/topics/${category.id}`), ...helpArticles.map((article) => `/help/${article.slug}`)];
  return pages.map((path) => ({ url: `${siteUrl}${path}`, changeFrequency: path.startsWith('/legal') ? 'yearly' : 'monthly', priority: path === '' ? 1 : path.startsWith('/features') || path === '/pricing' ? 0.8 : 0.5 }));
}
