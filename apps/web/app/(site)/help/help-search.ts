/**
 * Search for the Help Centre and FAQ. Runs in the browser over the bundled articles: natural questions work ("how do I cancel?"),
 * common alternative words are understood ("unsubscribe" finds cancelling), and results are ranked by where the words matched.
 */
export type SearchDoc = { id: string; title: string; keywords: string[]; summary: string; headings: string[]; body: string };
export type SearchHit = { id: string; score: number; snippet: string; terms: string[] };

const stop = new Set('a an and are as at be but by can could do does doing for from get got had has have how i if in into is it its me my of on or our should so than that the their them then there these this to too us was we what when where which who why will with would you your yourself please want need help'.split(' '));

/** Words people use for the same thing. Each group is searched as one. */
const groups: string[][] = [
  ['cancel', 'cancellation', 'unsubscribe'],
  ['invite', 'invitation', 'add', 'teammate', 'colleague', 'join'],
  ['ai', 'intelligence', 'assistant', 'chatbot', 'chat', 'gpt'],
  ['sign', 'login', 'log', 'signin', 'password', 'authentication'],
  ['role', 'permission', 'access', 'admin', 'administrator', 'rights'],
  ['bill', 'billing', 'payment', 'pay', 'charge', 'invoice', 'card', 'subscription'],
  ['plan', 'pricing', 'price', 'upgrade', 'downgrade', 'tier'],
  ['delete', 'remove', 'erase', 'trash'],
  ['restore', 'recover', 'undo', 'undelete', 'back'],
  ['document', 'doc', 'page', 'note'],
  ['task', 'todo', 'to-do'],
  ['calendar', 'event', 'schedule', 'meeting'],
  ['google', 'gmail'],
  ['outlook', 'microsoft', 'office', 'exchange'],
  ['connect', 'sync', 'synchronise', 'synchronize', 'integration', 'link'],
  ['automation', 'workflow', 'rule', 'trigger'],
  ['credit', 'credits', 'quota', 'allowance', 'usage'],
  ['storage', 'space', 'upload', 'file', 'attachment'],
  ['export', 'download', 'backup'],
  ['import', 'csv', 'migrate', 'bring'],
  ['offline', 'connection', 'internet', 'wifi'],
  ['missing', 'gone', 'disappeared', 'lost', 'find', 'where'],
  ['error', 'broken', 'fail', 'failed', 'failing', 'problem', 'issue', 'wrong', 'working', 'work'],
  ['share', 'sharing', 'link', 'public', 'external', 'client', 'guest'],
  ['code', 'verification', 'verify', 'email'],
  ['mobile', 'phone', 'iphone', 'ipad', 'android', 'tablet', 'app'],
  ['owner', 'ownership', 'transfer'],
  ['pulse', 'briefing', 'digest', 'insight', 'insights', 'attention'],
  ['graph', 'links', 'connections', 'dependencies', 'impact'],
  ['command', 'commands', 'palette'],
  ['memory', 'remember', 'forget', 'preferences'],
  ['marketplace', 'template', 'templates', 'recipe', 'recipes'],
  ['webhook', 'webhooks', 'hook', 'incoming', 'outgoing'],
  ['seat', 'seats', 'member', 'members', 'user', 'users'],
];
const groupOf = new Map<string, number>();
groups.forEach((words, index) => words.forEach((word) => { if (!groupOf.has(word)) groupOf.set(word, index); }));

/** A rough stem, so "invites", "invited" and "inviting" all meet "invite". */
export function stem(word: string): string {
  if (word.length <= 4) return word;
  return word.replace(/(ations|ation|ings|ing|ies|ied|ed|es|s)$/, (end) => (end === 'ies' || end === 'ied' ? 'y' : '')) || word;
}
export function tokens(text: string): string[] {
  return text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter((word) => word.length > 1 || /\d/.test(word));
}
/** The query's meaningful words, each with the other words that mean the same. */
export function expand(query: string): string[][] {
  const words = tokens(query).filter((word) => !stop.has(word));
  return [...new Set(words)].map((word) => {
    const group = groupOf.get(word) ?? groupOf.get(stem(word));
    return [...new Set([word, stem(word), ...(group === undefined ? [] : groups[group])].map(stem))];
  });
}

const has = (haystack: Set<string>, variants: string[]) => variants.some((variant) => haystack.has(variant));
const bag = (text: string) => new Set(tokens(text).map(stem));

export function search(docs: SearchDoc[], query: string, limit = 12): SearchHit[] {
  const terms = expand(query);
  if (!terms.length) return [];
  const hits: SearchHit[] = [];
  for (const doc of docs) {
    const fields = { title: bag(doc.title), keywords: bag(doc.keywords.join(' ')), summary: bag(doc.summary), headings: bag(doc.headings.join(' ')), body: bag(doc.body) };
    let score = 0; let matched = 0;
    for (const variants of terms) {
      const s = (has(fields.title, variants) ? 8 : 0) + (has(fields.keywords, variants) ? 6 : 0) + (has(fields.summary, variants) ? 4 : 0) + (has(fields.headings, variants) ? 3 : 0) + (has(fields.body, variants) ? 1 : 0);
      if (s) { score += s; matched += 1; }
    }
    // Most of the question has to be about this article, not one stray word.
    if (!matched || matched < Math.ceil(terms.length / 2)) continue;
    score *= matched / terms.length;
    hits.push({ id: doc.id, score, snippet: snippet(doc, terms), terms: terms.flat() });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** The sentence that best shows why a result matched, falling back to the summary. */
export function snippet(doc: SearchDoc, terms: string[][]): string {
  const sentences = doc.body.split(/(?<=[.!?])(?<!AVEN\.)\s+/); // the brand's own full stop doesn't end a sentence
  let best = ''; let bestCount = 0;
  for (const sentence of sentences) {
    const words = bag(sentence);
    const count = terms.filter((variants) => has(words, variants)).length;
    if (count > bestCount) { best = sentence; bestCount = count; }
  }
  const text = best || doc.summary;
  return text.length > 180 ? `${text.slice(0, 177).replace(/\s+\S*$/, '')}…` : text;
}

/** Splits text into plain and highlighted parts for the words actually typed (and their stems), not their synonyms, so highlights stay meaningful. */
export function highlight(text: string, query: string): { text: string; hit: boolean }[] {
  const variants = new Set(tokens(query).filter((word) => !stop.has(word)).map(stem));
  if (!variants.size) return [{ text, hit: false }];
  return text.split(/([A-Za-zÀ-ÿ0-9']+)/).filter(Boolean).map((part) => ({ text: part, hit: /[A-Za-z0-9]/.test(part) && variants.has(stem(part.toLowerCase())) }));
}
