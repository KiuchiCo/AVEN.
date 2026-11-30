import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, CanActivate, Controller, Delete, ExecutionContext, ForbiddenException, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Query, Body, UnauthorizedException, UseGuards, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { PrismaService } from '../database/prisma.service.js';
import { visibleProjectWhere, visibleTaskWhere, type ProjectAccessor } from './project-rules.js';
import { taskSummarySelect } from './task-overview-rules.js';

/**
 * AVEN's public API, version 1: read-only access to a workspace's projects and tasks for scripts and other tools.
 * A key belongs to one workspace and reads exactly what the owner or administrator who made it may see; it stops working when it is
 * revoked or when that person is no longer an owner or administrator there. Keys are stored only as SHA-256 hashes.
 */
export const KEY_PREFIX = 'aven_';
export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');
export const newKey = () => `${KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
/** Paging for list endpoints: `limit` 1–100 (default 50) and an opaque `cursor` from the previous page. */
export function parsePage(query: Record<string, unknown>) {
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new BadRequestException('limit must be a whole number from 1 to 100.');
  const cursor = query.cursor === undefined || query.cursor === '' ? undefined : String(query.cursor);
  if (cursor !== undefined && !/^[0-9a-f-]{36}$/i.test(cursor)) throw new BadRequestException('cursor is invalid.');
  return { limit, cursor };
}
const admins = ['OWNER', 'ADMINISTRATOR'];
type ApiContext = { keyId: string; workspaceId: string; actor: ProjectAccessor };

@Injectable()
export class PublicApiService {
  constructor(private readonly prisma: PrismaService) {}

  private async admin(identity: AuthenticatedIdentity, workspaceId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const member = await this.prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId } }, select: { role: true } });
    if (!member || !admins.includes(member.role)) throw new ForbiddenException('Only workspace owners and administrators can manage API keys.');
    return userId;
  }

  async list(identity: AuthenticatedIdentity, workspaceId: string) {
    await this.admin(identity, workspaceId);
    return this.prisma.apiKey.findMany({ where: { workspaceId }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true, revokedAt: true, createdBy: { select: { displayName: true } } } });
  }

  async create(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const userId = await this.admin(identity, workspaceId);
    const name = typeof (input as { name?: unknown })?.name === 'string' ? (input as { name: string }).name.trim() : '';
    if (!name || name.length > 80) throw new BadRequestException('Give the key a name of 1 to 80 characters.');
    if (await this.prisma.apiKey.count({ where: { workspaceId, revokedAt: null } }) >= 20) throw new BadRequestException('A workspace can have at most 20 active API keys. Revoke one first.');
    const key = newKey();
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.apiKey.create({ data: { workspaceId, createdById: userId, name, prefix: key.slice(0, 12), keyHash: hashKey(key) }, select: { id: true, name: true, prefix: true, createdAt: true } });
      await tx.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'WORKSPACE', entityId: row.id, message: `created API key “${name}”` } });
      return row;
    });
    return { ...created, key };
  }

  async revoke(identity: AuthenticatedIdentity, workspaceId: string, keyId: string) {
    const userId = await this.admin(identity, workspaceId);
    const key = await this.prisma.apiKey.findFirst({ where: { id: keyId, workspaceId }, select: { id: true, name: true, revokedAt: true } });
    if (!key) throw new NotFoundException('API key not found in this workspace.');
    if (!key.revokedAt) await this.prisma.$transaction([
      this.prisma.apiKey.update({ where: { id: key.id }, data: { revokedAt: new Date() } }),
      this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'WORKSPACE', entityId: key.id, message: `revoked API key “${key.name}”` } }),
    ]);
    return { id: key.id, revoked: true };
  }

  /** Checks a presented key. Every failure is the same 401, so a caller learns nothing about which keys exist. */
  async authenticate(header: string | undefined): Promise<ApiContext> {
    const token = /^Bearer (aven_[A-Za-z0-9_-]{20,80})$/.exec(header ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Send an API key as: Authorization: Bearer aven_…');
    const key = await this.prisma.apiKey.findUnique({ where: { keyHash: hashKey(token) }, select: { id: true, workspaceId: true, createdById: true, revokedAt: true, lastUsedAt: true } });
    if (!key || key.revokedAt) throw new UnauthorizedException('This API key is not valid.');
    const member = await this.prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: key.workspaceId, userId: key.createdById } }, select: { role: true } });
    if (!member || !admins.includes(member.role)) throw new UnauthorizedException('This API key is not valid.');
    if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) await this.prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
    return { keyId: key.id, workspaceId: key.workspaceId, actor: { userId: key.createdById, role: member.role } };
  }

  async workspace(context: ApiContext) {
    return this.prisma.workspace.findUniqueOrThrow({ where: { id: context.workspaceId }, select: { id: true, name: true } });
  }

  async projects(context: ApiContext, query: Record<string, unknown>) {
    const { limit, cursor } = parsePage(query);
    const rows = await this.prisma.project.findMany({ where: { workspaceId: context.workspaceId, ...visibleProjectWhere(context.actor) }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true, name: true, description: true, status: true, startAt: true, dueAt: true, createdAt: true, updatedAt: true } });
    return { data: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
  }

  async tasks(context: ApiContext, query: Record<string, unknown>) {
    const { limit, cursor } = parsePage(query);
    const projectId = query.projectId === undefined ? undefined : String(query.projectId);
    if (projectId !== undefined && !/^[0-9a-f-]{36}$/i.test(projectId)) throw new BadRequestException('projectId is invalid.');
    const rows = await this.prisma.task.findMany({ where: { workspaceId: context.workspaceId, AND: [visibleTaskWhere(context.actor)], ...(projectId ? { projectId } : {}) }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: taskSummarySelect });
    return { data: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
  }
}

type KeyedRequest = Request & { apiContext?: ApiContext; authenticatedIdentity?: AuthenticatedIdentity };

/** Lets a request in only with a valid key, and names the key as the caller so the rate limit counts per key. */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly api: PublicApiService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<KeyedRequest>();
    request.apiContext = await this.api.authenticate(request.headers.authorization);
    request.authenticatedIdentity = { issuer: 'aven-api-key', subject: request.apiContext.keyId } as AuthenticatedIdentity;
    return true;
  }
}
const Api = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<KeyedRequest>().apiContext!);

@Controller('public')
@UseGuards(ApiKeyGuard, RateLimitGuard.strict(120))
export class PublicApiController {
  constructor(private readonly api: PublicApiService) {}
  @Get('workspace') workspace(@Api() context: ApiContext) { return this.api.workspace(context); }
  @Get('projects') projects(@Api() context: ApiContext, @Query() query: Record<string, unknown>) { return this.api.projects(context, query); }
  @Get('tasks') tasks(@Api() context: ApiContext, @Query() query: Record<string, unknown>) { return this.api.tasks(context, query); }
}

@Controller('workspaces/:workspaceId/api-keys')
@UseGuards(ClerkAuthGuard)
export class ApiKeysController {
  constructor(private readonly api: PublicApiService) {}
  @Get() list(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string) { return this.api.list(who, ws); }
  @Post() @UseGuards(RateLimitGuard.strict(20)) create(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Body() body: unknown) { return this.api.create(who, ws, body); }
  @Delete(':keyId') revoke(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('keyId', new ParseUUIDPipe()) id: string) { return this.api.revoke(who, ws, id); }
}
