import { PrismaService } from '../database/prisma.service.js';

/**
 * Who may see what an AI run produced. A run has no project column: what it touched is found at read time from the conversations it used
 * (every id in their tool results, citations and proposals) and from its own text. A run is hidden from a viewer, whole, when it touches
 * anything the viewer cannot see (a team-only project, its tasks, or a document, knowledge item or event inside one) or quotes the title of such
 * a thing. Nothing is stored on the run, so a person who loses access stops seeing the output at once. Owners and administrators see every
 * project, so for them `hidden` is empty and nothing is hidden. Hiding the whole run is preferred over showing part of it.
 */
const uuids = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const found = (text: string) => (text.match(uuids) ?? []).map((id) => id.toLowerCase());

export type RunLook = { id: string; conversationIds: string[]; texts: string[] };

export async function hiddenRunIds(prisma: PrismaService, workspaceId: string, hidden: ReadonlySet<string>, runs: RunLook[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!hidden.size || !runs.length) return out;
  const conversationIds = [...new Set(runs.flatMap((run) => run.conversationIds))];
  const [messages, proposals, projects, tasks] = await Promise.all([
    conversationIds.length ? prisma.aiMessage.findMany({ where: { conversationId: { in: conversationIds } }, select: { conversationId: true, content: true, citations: true, pendingActions: true }, take: 5000 }) : [],
    conversationIds.length ? prisma.actionRecord.findMany({ where: { workspaceId, conversationId: { in: conversationIds } }, select: { conversationId: true, summary: true, targetId: true, before: true, after: true }, take: 2000 }) : [],
    prisma.project.findMany({ where: { workspaceId, id: { in: [...hidden] } }, select: { name: true }, take: 3000 }),
    prisma.task.findMany({ where: { workspaceId, id: { in: [...hidden] } }, select: { title: true }, take: 3000 }),
  ]);
  const titles = [...projects.map((row) => row.name), ...tasks.map((row) => row.title)].map((title) => title.trim().toLocaleLowerCase()).filter((title) => title.length >= 4);
  const perConversation = new Map<string, string[]>();
  const add = (conversationId: string | null, text: string) => { if (conversationId) perConversation.set(conversationId, [...(perConversation.get(conversationId) ?? []), text]); };
  for (const message of messages) add(message.conversationId, JSON.stringify([message.content, message.citations, message.pendingActions]));
  for (const proposal of proposals) add(proposal.conversationId, JSON.stringify([proposal.summary, proposal.targetId, proposal.before, proposal.after]));
  // Documents, knowledge items and events are hidden through the project they belong to.
  const mentioned = [...new Set([...perConversation.values(), ...runs.map((run) => run.texts)].flat().flatMap(found))].filter((id) => !hidden.has(id)).slice(0, 5000);
  const inHidden = new Set<string>();
  if (mentioned.length) {
    const inside = { workspaceId, id: { in: mentioned }, projectId: { in: [...hidden] } };
    const [documents, knowledge, events] = await Promise.all([
      prisma.document.findMany({ where: inside, select: { id: true } }), prisma.knowledgeItem.findMany({ where: inside, select: { id: true } }), prisma.calendarEvent.findMany({ where: inside, select: { id: true } }),
    ]);
    for (const row of [...documents, ...knowledge, ...events]) inHidden.add(row.id);
  }
  for (const run of runs) {
    const text = [...run.texts, ...run.conversationIds.flatMap((id) => perConversation.get(id) ?? [])].join('\n');
    const lower = text.toLocaleLowerCase();
    if (found(text).some((id) => hidden.has(id) || inHidden.has(id)) || titles.some((title) => lower.includes(title))) out.add(run.id);
  }
  return out;
}
