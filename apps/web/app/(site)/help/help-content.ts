import { calendar, databases, documentsKnowledge } from './articles/documents-databases-calendar.ts';
import { gettingStarted } from './articles/getting-started.ts';
import { automations, intelligence } from './articles/intelligence-automations.ts';
import { plansBilling } from './articles/plans-billing.ts';
import { projectsTasks } from './articles/projects-tasks.ts';
import { platforms, security, teams } from './articles/teams-security-platforms.ts';
import { troubleshooting } from './articles/troubleshooting.ts';
import { workspaceSystems } from './articles/workspace-systems.ts';
import { articleText, type CategoryId, helpCategories, type HelpArticle } from './help-model.ts';
import type { SearchDoc } from './help-search.ts';

export { helpCategories, type HelpArticle } from './help-model.ts';

/** Every Help Centre article, in category order. */
export const helpArticles: HelpArticle[] = [...gettingStarted, ...plansBilling, ...projectsTasks, ...documentsKnowledge, ...databases, ...calendar, ...intelligence, ...workspaceSystems, ...automations, ...teams, ...security, ...platforms, ...troubleshooting];

export const helpBySlug = (slug: string) => helpArticles.find((article) => article.slug === slug);
export const categoryById = (id: string) => helpCategories.find((category) => category.id === id);
export const articlesIn = (id: CategoryId | string) => helpArticles.filter((article) => article.category === id);

/** What the search box needs for each article: the searchable text, plus where it links. */
export type HelpSearchDoc = SearchDoc & { href: string; category: string };
export const helpSearchDocs: HelpSearchDoc[] = helpArticles.map((article) => ({
  id: article.slug, href: `/help/${article.slug}`, category: categoryById(article.category)!.title,
  title: article.title, keywords: article.keywords, summary: article.summary, headings: article.sections.map((section) => section.heading), body: articleText(article),
}));
