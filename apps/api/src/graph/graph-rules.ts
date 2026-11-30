/**
 * Context Graph rules that need no database. Every edge the graph shows comes from a stored record (a foreign key, a link row, or an
 * AVEN link written into text); nothing is inferred silently. Suggestions and duplicates are labelled as such and scored here, with the
 * formula in plain words, so they can be explained and tested.
 */
export const nodeTypes = ['PERSON', 'PROJECT', 'TASK', 'MILESTONE', 'DOCUMENT', 'DATABASE', 'RECORD', 'MEETING', 'DECISION', 'KNOWLEDGE', 'MESSAGE', 'AUTOMATION', 'AGENT', 'CLIENT_SPACE', 'FILE', 'EVENT', 'INTEGRATION', 'MEMORY', 'FOCUS', 'LEARNING'] as const;
export type NodeType = (typeof nodeTypes)[number];
/** Relations a person may add by hand. Derived relations use the record's own meaning (BELONGS_TO, DEPENDS_ON, …). */
export const manualRelations = ['RELATES_TO', 'DEPENDS_ON', 'SUPPORTS', 'CONTRADICTS', 'DUPLICATES', 'FOLLOWS_UP', 'REFERENCES'] as const;
export type ManualRelation = (typeof manualRelations)[number];
/** Types a manual link may join: the workspace's own objects (people, messages and integrations are linked only by their records). */
export const linkableTypes: readonly NodeType[] = ['PROJECT', 'TASK', 'MILESTONE', 'DOCUMENT', 'DATABASE', 'RECORD', 'MEETING', 'DECISION', 'KNOWLEDGE', 'AUTOMATION', 'FILE', 'EVENT'];

export type GraphNode = { type: NodeType; id: string; title: string; href: string | null; projectId?: string | null; detail?: string };
/** `basis` names the stored field or table the edge was read from, so the explanation can always point at the data. */
export type GraphEdge = { from: string; to: string; relation: string; basis: string; origin: 'RECORD' | 'LINK' | 'TEXT'; since?: string | null; linkId?: string };

export const keyOf = (type: string, id: string) => `${type}:${id}`;
export function parseKey(key: string): { type: NodeType; id: string } | null {
  const [type, id] = key.split(':');
  return (nodeTypes as readonly string[]).includes(type) && /^[0-9a-f-]{36}$/i.test(id ?? '') ? { type: type as NodeType, id: id.toLowerCase() } : null;
}

export function hrefFor(type: NodeType, id: string, extra: { projectId?: string | null; databaseId?: string | null } = {}): string | null {
  switch (type) {
    case 'PROJECT': return `/workspace/projects/${id}`;
    case 'TASK': return `/workspace/tasks/${id}`;
    case 'MILESTONE': return extra.projectId ? `/workspace/projects/${extra.projectId}/milestones` : null;
    case 'DOCUMENT': return `/workspace/documents/${id}`;
    case 'DATABASE': return `/workspace/databases/${id}`;
    case 'RECORD': return extra.databaseId ? `/workspace/databases/${extra.databaseId}` : null;
    case 'MEETING': return `/workspace/meetings/${id}`;
    case 'DECISION': return `/workspace/decisions/${id}`;
    case 'KNOWLEDGE': return '/workspace/knowledge';
    case 'MESSAGE': return '/workspace/messages';
    case 'AUTOMATION': return '/workspace/automations';
    case 'AGENT': return '/workspace/intelligence';
    case 'CLIENT_SPACE': return extra.projectId ? `/workspace/projects/${extra.projectId}` : null;
    case 'FILE': return '/workspace/files';
    case 'EVENT': return '/workspace/calendar';
    case 'INTEGRATION': return '/workspace/settings/connections';
    case 'MEMORY': return '/workspace/intelligence/memory';
    case 'FOCUS': return '/workspace/intelligence/focus';
    case 'LEARNING': return '/workspace/intelligence/learning';
    case 'PERSON': return '/workspace/members';
  }
}

// ---- text: AVEN links written into documents, descriptions and messages ------------------------------------------

const linkPattern = /\/workspace\/(tasks|projects|documents|decisions|databases)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
const linkTypes: Record<string, NodeType> = { tasks: 'TASK', projects: 'PROJECT', documents: 'DOCUMENT', decisions: 'DECISION', databases: 'DATABASE' };

/** The AVEN objects a text links to, each once, in the order they first appear. */
export function linkedObjects(text: string, limit = 25): { type: NodeType; id: string }[] {
  const seen = new Set<string>(); const out: { type: NodeType; id: string }[] = [];
  for (const match of text.matchAll(linkPattern)) {
    const type = linkTypes[match[1].toLowerCase()]; const id = match[2].toLowerCase();
    if (seen.has(`${type}:${id}`)) continue;
    seen.add(`${type}:${id}`); out.push({ type, id });
    if (out.length >= limit) break;
  }
  return out;
}

// ---- similarity: duplicates and missing links ---------------------------------------------------------------------

const stop = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'onto', 'our', 'your', 'are', 'was', 'were', 'will', 'about', 'draft', 'new', 'update', 'notes', 'task', 'tasks', 'doc', 'document', 'der', 'die', 'das', 'und', 'les', 'des', 'pour', 'para', 'con', 'los', 'las']);

/** Significant words of a title: lowercase letters and digits, three or more characters, common words removed. */
export function tokens(text: string): Set<string> {
  return new Set(text.toLocaleLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3 && !stop.has(word)));
}

/** Jaccard similarity of significant words: shared words divided by all distinct words (0 to 1). Identical normalised titles score 1. */
export function similarity(a: string, b: string): number {
  const normal = (value: string) => value.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  if (normal(a) && normal(a) === normal(b)) return 1;
  const left = tokens(a); const right = tokens(b);
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
}

export type Comparable = { id: string; title: string; projectId?: string | null; updatedAt?: Date | string };
export type DuplicatePair = { a: Comparable; b: Comparable; score: number; reason: string };

/**
 * Possible duplicates: pairs whose titles score at least `threshold` (0.75 by default). Items in the same project get +0.1, because a
 * repeated title there is more likely the same work. Scores are capped at 1. Only a suggestion: nothing is merged.
 */
export function findDuplicates(items: Comparable[], threshold = 0.75, limit = 30): DuplicatePair[] {
  const pairs: DuplicatePair[] = [];
  const capped = items.slice(0, 600);
  for (let i = 0; i < capped.length; i += 1) for (let j = i + 1; j < capped.length; j += 1) {
    const base = similarity(capped[i].title, capped[j].title);
    if (base < threshold - 0.1) continue;
    const sameProject = Boolean(capped[i].projectId && capped[i].projectId === capped[j].projectId);
    const score = Math.min(1, base + (sameProject ? 0.1 : 0));
    if (score < threshold) continue;
    pairs.push({ a: capped[i], b: capped[j], score: Number(score.toFixed(2)), reason: `${Math.round(base * 100)}% of the significant words in the titles match${sameProject ? ', and both are in the same project' : ''}.` });
  }
  return pairs.sort((x, y) => y.score - x.score).slice(0, limit);
}

export type Suggestion = { node: GraphNode; score: number; reason: string; relation: ManualRelation };

/**
 * Missing-link suggestions for one object: candidates sharing two or more significant title words (score = shared ÷ the smaller title's
 * words), or whose whole title appears in the object's own text (score 0.9). Candidates already connected are skipped. Top `limit` only.
 */
export function suggestLinks(subject: { title: string; text: string }, candidates: GraphNode[], connected: ReadonlySet<string>, limit = 8): Suggestion[] {
  const own = tokens(subject.title);
  const haystack = subject.text.toLocaleLowerCase();
  const out: Suggestion[] = [];
  for (const candidate of candidates) {
    if (connected.has(keyOf(candidate.type, candidate.id))) continue;
    const theirs = tokens(candidate.title);
    let shared = 0; const words: string[] = [];
    for (const word of theirs) if (own.has(word)) { shared += 1; words.push(word); }
    const mentioned = candidate.title.trim().length >= 6 && haystack.includes(candidate.title.trim().toLocaleLowerCase());
    if (mentioned) out.push({ node: candidate, score: 0.9, reason: `Its title “${candidate.title}” appears in this item’s text.`, relation: 'REFERENCES' });
    else if (shared >= 2) out.push({ node: candidate, score: Number((shared / Math.max(1, Math.min(own.size, theirs.size))).toFixed(2)), reason: `Shares the words ${words.slice(0, 4).map((word) => `“${word}”`).join(', ')} with this item’s title.`, relation: 'RELATES_TO' });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

// ---- walking the graph --------------------------------------------------------------------------------------------

export type Expand = (key: string) => Promise<{ nodes: GraphNode[]; edges: GraphEdge[] }>;

/** The shortest chain of stored relationships between two objects (breadth-first, up to `maxDepth` hops and `maxVisited` objects). */
export async function shortestTrail(from: string, to: string, expand: Expand, maxDepth = 4, maxVisited = 60): Promise<{ nodes: GraphNode[]; edges: GraphEdge[] } | null> {
  if (from === to) return { nodes: [], edges: [] };
  const previous = new Map<string, { edge: GraphEdge; node: GraphNode }>();
  const seen = new Set([from]); let frontier = [from];
  for (let depth = 0; depth < maxDepth && frontier.length; depth += 1) {
    const next: string[] = [];
    for (const key of frontier) {
      if (seen.size > maxVisited) return null;
      const { nodes, edges } = await expand(key);
      const byKey = new Map(nodes.map((node) => [keyOf(node.type, node.id), node]));
      for (const edge of edges) {
        const other = edge.from === key ? edge.to : edge.to === key ? edge.from : null;
        if (!other || seen.has(other) || !byKey.has(other)) continue;
        seen.add(other); previous.set(other, { edge, node: byKey.get(other)! }); next.push(other);
        if (other === to) {
          const trail: { nodes: GraphNode[]; edges: GraphEdge[] } = { nodes: [], edges: [] };
          for (let at = to; previous.has(at); ) { const step = previous.get(at)!; trail.nodes.unshift(step.node); trail.edges.unshift(step.edge); at = step.edge.from === at ? step.edge.to : step.edge.from; }
          return trail;
        }
      }
    }
    frontier = next;
  }
  return null;
}

export type Impacted = { node: GraphNode; depth: number; via: string[]; reason: string };

/**
 * What a change to one object may affect: objects reached by following "depends on this" relationships downstream, up to `maxDepth`
 * hops. Each result keeps the chain of titles it was reached through. This flags work to look at; it never changes anything.
 */
export async function impactOf(start: GraphNode, downstream: (node: GraphNode) => Promise<{ node: GraphNode; reason: string }[]>, maxDepth = 3, maxResults = 60): Promise<Impacted[]> {
  const seen = new Set([keyOf(start.type, start.id)]);
  const out: Impacted[] = [];
  let frontier: { node: GraphNode; via: string[] }[] = [{ node: start, via: [] }];
  for (let depth = 1; depth <= maxDepth && frontier.length; depth += 1) {
    const next: typeof frontier = [];
    for (const { node, via } of frontier) for (const hit of await downstream(node)) {
      const key = keyOf(hit.node.type, hit.node.id);
      if (seen.has(key)) continue;
      seen.add(key);
      const chain = [...via, node.title];
      out.push({ node: hit.node, depth, via: chain, reason: depth === 1 ? hit.reason : `Indirect (${depth} steps): ${hit.reason}` });
      if (out.length >= maxResults) return out;
      next.push({ node: hit.node, via: chain });
    }
    frontier = next;
  }
  return out;
}
