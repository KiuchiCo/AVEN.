import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { PrismaService } from '../database/prisma.service.js';
import { viewerOf, visibleTaskWhere } from './project-rules.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A document, Knowledge item or calendar event that belongs to a team-only project is team-only too: for anyone outside the project, every
 * route that names it (`:documentId`, `:itemId`, `:eventId`) answers "not found", exactly as for a missing id. Put it after ClerkAuthGuard.
 */
@Injectable()
export class ProjectLinkGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request & { authenticatedIdentity?: AuthenticatedIdentity }>();
    const { workspaceId, documentId, itemId, eventId } = request.params as Record<string, string | undefined>;
    const named = [documentId, itemId, eventId].some((value) => value && uuid.test(value));
    if (!workspaceId || !uuid.test(workspaceId) || !named || !request.authenticatedIdentity) return true;
    const viewer = await viewerOf(this.prisma, workspaceId, await requireWorkspaceMember(this.prisma, request.authenticatedIdentity, workspaceId));
    const inside = visibleTaskWhere(viewer);
    if (!Object.keys(inside).length) return true;
    const outside = { workspaceId, NOT: inside };
    const hit = documentId && uuid.test(documentId) ? await this.prisma.document.findFirst({ where: { id: documentId, ...outside }, select: { id: true } })
      : itemId && uuid.test(itemId) ? await this.prisma.knowledgeItem.findFirst({ where: { id: itemId, ...outside }, select: { id: true } })
      : eventId && uuid.test(eventId) ? await this.prisma.calendarEvent.findFirst({ where: { id: eventId, ...outside }, select: { id: true } }) : null;
    if (hit) throw new NotFoundException('Not found in this workspace.');
    return true;
  }
}
