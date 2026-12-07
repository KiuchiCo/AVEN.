import { hiddenIdsFor, viewerOf } from './project-rules.js';

type Prisma = Parameters<typeof hiddenIdsFor>[0] & Parameters<typeof viewerOf>[0];

/**
 * Ids of the receipts whose subject (a team-only project or one of its tasks) the recipient may not see. The Inbox already hides these;
 * email and push read receipts directly, so they use this too: nobody is told by email or push about something they cannot open.
 */
export async function hiddenReceiptIds(prisma: unknown, receipts: { id: string; userId: string; activity: { workspaceId: string; entityId: string } }[]): Promise<Set<string>> {
  const hiddenByPair = new Map<string, Set<string>>();
  const dropped = new Set<string>();
  for (const receipt of receipts) {
    const pair = `${receipt.activity.workspaceId}:${receipt.userId}`;
    if (!hiddenByPair.has(pair)) {
      // A person who is no longer a member has no visible projects at all: their receipts are not sent either (the callers also check membership).
      const hidden = await viewerOf(prisma as Prisma, receipt.activity.workspaceId, receipt.userId).then((viewer) => hiddenIdsFor(prisma as Prisma, receipt.activity.workspaceId, viewer)).catch(() => null);
      hiddenByPair.set(pair, new Set(hidden ?? []));
      if (hidden === null) hiddenByPair.get(pair)!.add('*');
    }
    const hidden = hiddenByPair.get(pair)!;
    if (hidden.has('*') || hidden.has(receipt.activity.entityId)) dropped.add(receipt.id);
  }
  return dropped;
}
