import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedIdentity } from './auth.types.js';
import { requireWorkspaceMember } from './workspace-access.js';
import type { PrismaService } from '../database/prisma.service.js';
import { hiddenIdsFor, type ProjectAccessor } from '../productivity/project-rules.js';
import type { Role } from '../productivity/member-rules.js';

/** Who is asking, as every intelligence system sees them: their id and role, what they may change, and the team-only projects and tasks hidden from them. */
export type MemberContext = { userId: string; role: Role; viewer: ProjectAccessor; hidden: ReadonlySet<string>; canWrite: boolean; isAdmin: boolean; isLead: boolean; workspaceId: string; identity: AuthenticatedIdentity };

export async function memberContext(prisma: PrismaService, identity: AuthenticatedIdentity, workspaceId: string, write = false): Promise<MemberContext> {
  const userId = await requireWorkspaceMember(prisma, identity, workspaceId, write);
  const { role } = await prisma.workspaceMember.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId, userId } }, select: { role: true } });
  const viewer = { userId, role } as ProjectAccessor;
  const hidden = new Set(await hiddenIdsFor(prisma as never, workspaceId, viewer));
  const isAdmin = role === 'OWNER' || role === 'ADMINISTRATOR';
  return { userId, role, viewer, hidden, canWrite: role !== 'GUEST', isAdmin, isLead: isAdmin || role === 'MANAGER', workspaceId, identity };
}

export function requireAdmin(context: MemberContext, what: string) {
  if (!context.isAdmin) throw new ForbiddenException(`Only workspace owners and administrators can ${what}.`);
}

export function requireLead(context: MemberContext, what: string) {
  if (!context.isLead) throw new ForbiddenException(`Only owners, administrators and managers can ${what}.`);
}
