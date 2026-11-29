import assert from 'node:assert/strict';
import { test } from 'node:test';
import { helpArticles, helpCategories, helpSearchDocs } from '../app/(site)/help/help-content.ts';
import { blockText, readingMinutes } from '../app/(site)/help/help-model.ts';
import { expand, highlight, search } from '../app/(site)/help/help-search.ts';
import { faqGroups } from '../app/(site)/faq/faq-content.ts';

const slugs = new Set(helpArticles.map((article) => article.slug));
const texts = (article) => article.sections.flatMap((section) => section.blocks.flatMap((block) => (block.kind === 'p' || block.kind === 'note' ? [block.text] : block.kind === 'table' ? block.rows.flat() : block.items)));

test('every article has a unique slug, a category, sections and a date', () => {
  assert.equal(slugs.size, helpArticles.length, 'slugs are unique');
  const categories = new Set(helpCategories.map((category) => category.id));
  for (const article of helpArticles) {
    assert.ok(categories.has(article.category), article.slug);
    assert.match(article.updated, /^\d{4}-\d{2}-\d{2}$/, article.slug);
    assert.ok(article.sections.length && article.sections.every((section) => section.blocks.length), `${article.slug} has empty sections`);
    assert.ok(readingMinutes(article) >= 1);
    assert.equal(new Set(article.sections.map((section) => section.heading)).size, article.sections.length, `${article.slug}: headings are unique, so anchors are`);
  }
  for (const category of helpCategories) assert.ok(helpArticles.some((article) => article.category === category.id), `${category.id} has articles`);
});

test('every link between articles, and from the FAQ, points at an article that exists', () => {
  const broken = [];
  for (const article of helpArticles) {
    for (const slug of article.related ?? []) if (!slugs.has(slug)) broken.push(`${article.slug} related → ${slug}`);
    for (const text of texts(article)) for (const [, href] of text.matchAll(/\]\((\/help\/[^)#]+)\)/g)) if (!href.startsWith('/help/topics/') && !slugs.has(href.slice(6))) broken.push(`${article.slug} → ${href}`);
  }
  for (const group of faqGroups) for (const item of group.items) for (const slug of item.help ?? []) if (!slugs.has(slug)) broken.push(`FAQ “${item.q}” → ${slug}`);
  assert.deepEqual(broken, []);
});

test('natural questions find the right article first', () => {
  const top = (query) => search(helpSearchDocs, query, 3).map((hit) => hit.id);
  assert.equal(top('How do I invite someone?')[0], 'workspaces-and-members');
  assert.equal(top('How do I cancel?')[0], 'change-or-cancel-your-plan');
  assert.ok(top('Why is my AI not working?').includes('ai-not-working'));
  assert.ok(top('How do I connect Google Calendar?').includes('calendar-sync'));
  assert.ok(top('Where did my document go?').includes('missing-workspace-or-content'));
  assert.ok(top('How do I change my role?').includes('workspaces-and-members'));
  assert.ok(top('unsubscribe').includes('change-or-cancel-your-plan'), 'an alternative word finds cancelling');
  assert.deepEqual(search(helpSearchDocs, 'zebra crossing'), []);
  assert.deepEqual(search(helpSearchDocs, 'how do I'), [], 'filler words alone match nothing');
});

test('results carry a snippet, and highlighting marks only the words typed', () => {
  const [hit] = search(helpSearchDocs, 'storage limit reached');
  assert.ok(hit.snippet.length > 10 && hit.snippet.length <= 181);
  const parts = highlight('Storage is counted per workspace', 'storage limits');
  assert.deepEqual(parts.filter((part) => part.hit).map((part) => part.text), ['Storage']);
  assert.ok(expand('invites').some((group) => group.includes('invitation') || group.includes('invit')));
});

test('table text is searchable', () => {
  const article = helpArticles.find((item) => item.slug === 'plans-and-billing');
  assert.match(article.sections.flatMap((section) => section.blocks.map(blockText)).join(' '), /A\$19\.99/);
});
