import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../database/prisma.service.js';
import { hiddenLinksFor } from '../productivity/project-rules.js';

/**
 * A decision about a team-only project (linked to it or one of its tasks, or recorded from one of its meetings) is part of that project: people outside
 * the project do not see the decision at all, in lists, search, insights or by id. Returns the condition to AND into a Decision query ({} for people who see everything).
 */
export async function decisionsVisibleTo(prisma: PrismaService, workspaceId: string, userId: string): Promise<Prisma.DecisionWhereInput> {
  const hidden = [...await hiddenLinksFor(prisma, workspaceId, userId)];
  if (!hidden.length) return {};
  const meetings = await prisma.meetingRecord.findMany({ where: { workspaceId, projectId: { in: hidden } }, select: { id: true }, take: 5000 });
  const ids = [...hidden, ...meetings.map((meeting) => meeting.id)];
  // sourceId is often null, and NOT (null IN …) is unknown in SQL, so a missing source is spelled out.
  return { AND: [{ NOT: { links: { some: { targetId: { in: ids } } } } }, { OR: [{ sourceId: null }, { sourceId: { notIn: ids } }] }] };
}
