import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { CaptureService } from '../capture/capture.service.js';
import { readApiEnvironment } from '../config/api-environment.js';
import { PrismaService } from '../database/prisma.service.js';
import { renderClientSpaceEmail } from '../email/email-templates.js';
import { TransactionalEmail } from '../email/transactional-email.service.js';
import { FilesService } from '../files/files.service.js';
import { documentPlainText } from '../productivity/document-text.js';
import { createInvitationToken, hashInvitationToken } from '../productivity/invitation-token.js';
import { canAdminister, viewerOf, visibleProjectWhere } from '../productivity/project-rules.js';

const itemTypes = ['MILESTONE', 'DOCUMENT', 'FILE'] as const;
type ItemType = (typeof itemTypes)[number];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const inviteDays = 14;
const body = (input: unknown) => (input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {});

/**
 * Client and partner spaces. Outside people are never workspace members: they reach only the portal routes, which check their space
 * membership on every request and show only the items listed for the space that still belong to its project. Staff manage spaces through
 * the workspace routes, with the project's own administration rights.
 */
@Injectable()
export class PortalService {
  constructor(private readonly prisma: PrismaService, private readonly captures: CaptureService, private readonly files: FilesService, private readonly email: TransactionalEmail) {}

  // ---- staff ----------------------------------------------------------------------------------------------

  async listForProject(identity: AuthenticatedIdentity, workspaceId: string, projectId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    await this.visibleProject(workspaceId, userId, projectId);
    const spaces = await this.prisma.clientSpace.findMany({ where: { workspaceId, projectId }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { items: true } }, people: { where: { revokedAt: null }, select: { acceptedAt: true } } } });
    return spaces.map(({ people, _count, ...space }) => ({ ...space, items: _count.items, people: people.length, joined: people.filter((person) => person.acceptedAt).length }));
  }

  async create(identity: AuthenticatedIdentity, workspaceId: string, projectId: string, input: unknown) {
    const userId = await this.requireAdmin(identity, workspaceId, projectId);
    const { name, intro } = body(input);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) throw new BadRequestException('Name the space (up to 120 characters).');
    if (intro !== undefined && (typeof intro !== 'string' || intro.length > 2000)) throw new BadRequestException('The introduction can be at most 2,000 characters.');
    const space = await this.prisma.clientSpace.create({ data: { workspaceId, projectId, name: name.trim(), intro: typeof intro === 'string' ? intro.trim() : '', createdById: userId } });
    await this.activity(workspaceId, userId, space.id, `created the client space “${space.name}” (nothing is shared yet)`);
    return this.detail(identity, workspaceId, space.id);
  }

  /** The space as staff see it: what is shared, what could be, who has access, and its audit trail. */
  async detail(identity: AuthenticatedIdentity, workspaceId: string, spaceId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const space = await this.prisma.clientSpace.findFirst({ where: { id: spaceId, workspaceId }, include: { items: true, people: { orderBy: { createdAt: 'asc' } }, project: { select: { id: true, name: true, ownerId: true, createdById: true } } } });
    if (!space) throw new NotFoundException('Client space not found.');
    await this.visibleProject(workspaceId, userId, space.projectId);
    const [milestones, documents, attachments, trail] = await Promise.all([
      this.prisma.projectMilestone.findMany({ where: { workspaceId, projectId: space.projectId }, orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }], select: { id: true, title: true, dueAt: true, completedAt: true } }),
      this.prisma.document.findMany({ where: { workspaceId, projectId: space.projectId }, orderBy: { updatedAt: 'desc' }, take: 200, select: { id: true, title: true, updatedAt: true } }),
      this.prisma.fileAttachment.findMany({ where: { workspaceId, projectId: space.projectId, file: { deletedAt: null } }, take: 200, select: { file: { select: { id: true, name: true, sizeBytes: true } } } }),
      this.prisma.workspaceActivity.findMany({ where: { workspaceId, entityType: 'CLIENT_SPACE', entityId: spaceId }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, message: true, createdAt: true, actor: { select: { displayName: true } } } }),
    ]);
    const shared = new Set(space.items.map((item) => `${item.itemType}:${item.itemId}`));
    const tag = <T extends { id: string }>(type: ItemType, rows: T[]) => rows.map((row) => ({ ...row, shared: shared.has(`${type}:${row.id}`) }));
    const role = (await viewerOf(this.prisma, workspaceId, userId));
    return {
      id: space.id, name: space.name, intro: space.intro, revokedAt: space.revokedAt, project: { id: space.project.id, name: space.project.name }, canManage: canAdminister(role, space.project),
      candidates: { milestones: tag('MILESTONE', milestones), documents: tag('DOCUMENT', documents), files: tag('FILE', [...new Map(attachments.map((row) => [row.file.id, row.file])).values()]) },
      people: space.people.map((person) => ({ id: person.id, email: person.email, invitedAt: person.createdAt, expiresAt: person.expiresAt, acceptedAt: person.acceptedAt, revokedAt: person.revokedAt })),
      trail: trail.map((row) => ({ id: row.id, at: row.createdAt, actor: row.actor?.displayName ?? null, message: row.message })),
    };
  }

  /** Replaces what the space shares. Each item must belong to the space's project; anything else is refused, not silently dropped. */
  async setItems(identity: AuthenticatedIdentity, workspaceId: string, spaceId: string, input: unknown) {
    await requireWorkspaceMember(this.prisma, identity, workspaceId, true); // guests are refused before anything is looked up
    const space = await this.space(workspaceId, spaceId);
    const userId = await this.requireAdmin(identity, workspaceId, space.projectId);
    const list = body(input).items;
    if (!Array.isArray(list) || list.length > 300) throw new BadRequestException('Send the list of items to share (up to 300).');
    const items = list.map((item) => body(item)).map((item) => ({ itemType: item.type as ItemType, itemId: item.id as string }));
    if (items.some((item) => !(itemTypes as readonly string[]).includes(item.itemType) || typeof item.itemId !== 'string' || !uuid.test(item.itemId))) throw new BadRequestException('Each item needs a type (MILESTONE, DOCUMENT or FILE) and an id.');
    const ids = (type: ItemType) => [...new Set(items.filter((item) => item.itemType === type).map((item) => item.itemId))];
    const [milestones, documents, files] = await Promise.all([
      this.prisma.projectMilestone.count({ where: { workspaceId, projectId: space.projectId, id: { in: ids('MILESTONE') } } }),
      this.prisma.document.count({ where: { workspaceId, projectId: space.projectId, id: { in: ids('DOCUMENT') } } }),
      this.prisma.storedFile.count({ where: { workspaceId, deletedAt: null, id: { in: ids('FILE') }, attachments: { some: { projectId: space.projectId } } } }),
    ]);
    if (milestones !== ids('MILESTONE').length || documents !== ids('DOCUMENT').length || files !== ids('FILE').length) throw new BadRequestException('Only milestones, documents and files of this project can be shared in its client space.');
    const before = await this.prisma.clientSpaceItem.count({ where: { spaceId } });
    const unique = [...new Map(items.map((item) => [`${item.itemType}:${item.itemId}`, item])).values()];
    await this.prisma.$transaction([this.prisma.clientSpaceItem.deleteMany({ where: { spaceId } }), this.prisma.clientSpaceItem.createMany({ data: unique.map((item) => ({ spaceId, ...item, addedById: userId })) })]);
    await this.activity(workspaceId, userId, spaceId, `changed what the client space “${space.name}” shares (${before} → ${unique.length} items)`);
    return this.detail(identity, workspaceId, spaceId);
  }

  async invite(identity: AuthenticatedIdentity, workspaceId: string, spaceId: string, input: unknown) {
    await requireWorkspaceMember(this.prisma, identity, workspaceId, true); // guests are refused before anything is looked up
    const space = await this.space(workspaceId, spaceId);
    const userId = await this.requireAdmin(identity, workspaceId, space.projectId);
    if (space.revokedAt) throw new ConflictException('This client space was closed.');
    const email = typeof body(input).email === 'string' ? (body(input).email as string).trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) throw new BadRequestException('Enter a valid email address.');
    if (await this.prisma.clientSpaceMember.findFirst({ where: { spaceId, email, revokedAt: null, OR: [{ acceptedAt: { not: null } }, { expiresAt: { gt: new Date() } }] } })) throw new ConflictException('This person already has access or an open invitation.');
    const token = createInvitationToken();
    const person = await this.prisma.clientSpaceMember.create({ data: { spaceId, email, tokenHash: hashInvitationToken(token), invitedById: userId, expiresAt: new Date(Date.now() + inviteDays * 86_400_000) } });
    const link = `${readApiEnvironment().webBaseUrl.replace(/\/$/, '')}/portal/invite?token=${encodeURIComponent(token)}`;
    const [inviter, workspace] = await Promise.all([this.prisma.user.findUnique({ where: { id: userId }, select: { displayName: true } }), this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { name: true } })]);
    // Sent only because a person with rights on the project asked for it, through the email service the app already uses for invitations.
    const emailed = await this.email.send({ to: email, idempotencyKey: `client-space-${person.id}`, ...renderClientSpaceEmail({ inviterName: inviter?.displayName ?? '', spaceName: space.name, workspaceName: workspace?.name ?? '', link, expiresAt: person.expiresAt }) });
    await this.activity(workspaceId, userId, spaceId, `invited ${email} to the client space “${space.name}”`);
    return { id: person.id, email, expiresAt: person.expiresAt, link, emailed };
  }

  async revokePerson(identity: AuthenticatedIdentity, workspaceId: string, spaceId: string, personId: string) {
    await requireWorkspaceMember(this.prisma, identity, workspaceId, true); // guests are refused before anything is looked up
    const space = await this.space(workspaceId, spaceId);
    const userId = await this.requireAdmin(identity, workspaceId, space.projectId);
    const person = await this.prisma.clientSpaceMember.findFirst({ where: { id: personId, spaceId, revokedAt: null } });
    if (!person) throw new NotFoundException('That person does not have access.');
    await this.prisma.clientSpaceMember.update({ where: { id: person.id }, data: { revokedAt: new Date() } });
    await this.activity(workspaceId, userId, spaceId, `removed ${person.email}’s access to the client space “${space.name}”`);
    return this.detail(identity, workspaceId, spaceId);
  }

  async close(identity: AuthenticatedIdentity, workspaceId: string, spaceId: string) {
    await requireWorkspaceMember(this.prisma, identity, workspaceId, true); // guests are refused before anything is looked up
    const space = await this.space(workspaceId, spaceId);
    const userId = await this.requireAdmin(identity, workspaceId, space.projectId);
    if (space.revokedAt) throw new ConflictException('This client space is already closed.');
    await this.prisma.clientSpace.update({ where: { id: spaceId }, data: { revokedAt: new Date() } });
    await this.activity(workspaceId, userId, spaceId, `closed the client space “${space.name}”; nobody outside the workspace can open it now`);
    return this.detail(identity, workspaceId, spaceId);
  }

  // ---- outside people -------------------------------------------------------------------------------------

  async invitation(identity: AuthenticatedIdentity, token: string) {
    await this.user(identity);
    const person = await this.prisma.clientSpaceMember.findUnique({ where: { tokenHash: hashInvitationToken(token) }, include: { space: { select: { name: true, revokedAt: true, workspace: { select: { name: true } } } } } });
    if (!person || person.revokedAt || person.space.revokedAt || (!person.acceptedAt && person.expiresAt <= new Date())) throw new NotFoundException('This invitation is invalid, expired or was withdrawn.');
    return { spaceId: person.spaceId, spaceName: person.space.name, workspaceName: person.space.workspace.name, email: person.email, expiresAt: person.expiresAt, accepted: Boolean(person.acceptedAt) };
  }

  async accept(identity: AuthenticatedIdentity, token: string) {
    const user = await this.user(identity);
    const person = await this.prisma.clientSpaceMember.findUnique({ where: { tokenHash: hashInvitationToken(token) }, include: { space: { select: { workspaceId: true, name: true, revokedAt: true } } } });
    if (!person || person.revokedAt || person.space.revokedAt || (!person.acceptedAt && person.expiresAt <= new Date())) throw new NotFoundException('This invitation is invalid, expired or was withdrawn.');
    if (person.email !== user.email.toLowerCase()) throw new ForbiddenException(`This invitation was sent to ${person.email}. Sign in with that email address.`);
    if (person.acceptedAt) { if (person.userId === user.id) return { spaceId: person.spaceId }; throw new ConflictException('This invitation was already used.'); }
    const claimed = await this.prisma.clientSpaceMember.updateMany({ where: { id: person.id, acceptedAt: null, revokedAt: null }, data: { userId: user.id, acceptedAt: new Date() } });
    if (claimed.count !== 1) throw new ConflictException('This invitation was already used.');
    await this.activity(person.space.workspaceId, user.id, person.spaceId, `${person.email} joined the client space “${person.space.name}”`);
    return { spaceId: person.spaceId };
  }

  async mySpaces(identity: AuthenticatedIdentity) {
    const user = await this.user(identity);
    const rows = await this.prisma.clientSpaceMember.findMany({ where: { userId: user.id, revokedAt: null, acceptedAt: { not: null }, space: { revokedAt: null } }, select: { space: { select: { id: true, name: true, project: { select: { name: true } }, workspace: { select: { name: true } } } } } });
    return rows.map(({ space }) => ({ id: space.id, name: space.name, projectName: space.project.name, workspaceName: space.workspace.name }));
  }

  /** Only shared items that still belong to the project, with just the fields an outside person needs. */
  async view(identity: AuthenticatedIdentity, spaceId: string) {
    const { space, user } = await this.member(identity, spaceId);
    const ids = (type: ItemType) => space.items.filter((item) => item.itemType === type).map((item) => item.itemId);
    const [milestones, documents, files, requests] = await Promise.all([
      this.prisma.projectMilestone.findMany({ where: { workspaceId: space.workspaceId, projectId: space.projectId, id: { in: ids('MILESTONE') } }, orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }], select: { id: true, title: true, dueAt: true, completedAt: true } }),
      this.prisma.document.findMany({ where: { workspaceId: space.workspaceId, projectId: space.projectId, id: { in: ids('DOCUMENT') } }, orderBy: { updatedAt: 'desc' }, select: { id: true, title: true, updatedAt: true } }),
      this.prisma.storedFile.findMany({ where: { workspaceId: space.workspaceId, deletedAt: null, id: { in: ids('FILE') }, attachments: { some: { projectId: space.projectId } } }, select: { id: true, name: true, sizeBytes: true, updatedAt: true } }),
      this.prisma.captureItem.findMany({ where: { workspaceId: space.workspaceId, channel: 'PORTAL', projectId: space.projectId, submitterId: user.id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, title: true, status: true, createdAt: true } }),
    ]);
    return { id: space.id, name: space.name, intro: space.intro, projectName: space.project.name, workspaceName: space.workspace.name, milestones, documents, files, requests: requests.map((request) => ({ ...request, status: request.status === 'NEW' ? 'RECEIVED' : request.status === 'ROUTED' ? 'ACCEPTED' : 'CLOSED' })) };
  }

  async document(identity: AuthenticatedIdentity, spaceId: string, documentId: string) {
    const { space, user } = await this.member(identity, spaceId);
    if (!space.items.some((item) => item.itemType === 'DOCUMENT' && item.itemId === documentId)) throw new NotFoundException('Not found.');
    const document = await this.prisma.document.findFirst({ where: { id: documentId, workspaceId: space.workspaceId, projectId: space.projectId }, select: { id: true, title: true, content: true, updatedAt: true } });
    if (!document) throw new NotFoundException('Not found.');
    await this.activity(space.workspaceId, user.id, spaceId, `${user.email} opened “${document.title}” in the client space “${space.name}”`);
    return { id: document.id, title: document.title, updatedAt: document.updatedAt, text: documentPlainText(document.content) };
  }

  async file(identity: AuthenticatedIdentity, spaceId: string, fileId: string) {
    const { space, user } = await this.member(identity, spaceId);
    if (!space.items.some((item) => item.itemType === 'FILE' && item.itemId === fileId)) throw new NotFoundException('Not found.');
    const file = await this.prisma.storedFile.findFirst({ where: { id: fileId, workspaceId: space.workspaceId, deletedAt: null, attachments: { some: { projectId: space.projectId } } }, select: { name: true } });
    if (!file) throw new NotFoundException('Not found.');
    await this.activity(space.workspaceId, user.id, spaceId, `${user.email} downloaded “${file.name}” from the client space “${space.name}”`);
    return this.files.openShared(space.workspaceId, fileId);
  }

  /** A request from an outside person lands in the workspace's capture inbox for this project, for a member to triage. */
  async request(identity: AuthenticatedIdentity, spaceId: string, input: unknown) {
    const { space, user } = await this.member(identity, spaceId);
    const raw = body(input);
    const item = await this.captures.capture(space.workspaceId, { userId: user.id, name: user.displayName, email: user.email, actorLabel: `${user.displayName} (client space “${space.name}”)` }, { content: raw.content, title: raw.title, idempotencyKey: raw.idempotencyKey }, { channel: 'PORTAL', projectId: space.projectId });
    return { id: item.id, title: item.title, status: 'RECEIVED', createdAt: item.createdAt };
  }

  // ---- helpers ---------------------------------------------------------------------------------------------

  private async user(identity: AuthenticatedIdentity) {
    const user = await this.prisma.user.findUnique({ where: { identityIssuer_identitySubject: { identityIssuer: identity.issuer, identitySubject: identity.subject } }, select: { id: true, email: true, displayName: true } });
    if (!user) throw new ForbiddenException('Finish setting up your account first.');
    return user;
  }

  /** Checked on every portal request: an accepted, unrevoked place in an open space. Anything else is "not found", revealing nothing. */
  private async member(identity: AuthenticatedIdentity, spaceId: string) {
    const user = await this.user(identity);
    const person = await this.prisma.clientSpaceMember.findFirst({ where: { spaceId, userId: user.id, revokedAt: null, acceptedAt: { not: null }, space: { revokedAt: null } }, select: { space: { include: { items: true, project: { select: { name: true } }, workspace: { select: { name: true } } } } } });
    if (!person) throw new NotFoundException('Not found.');
    return { space: person.space, user };
  }

  private async space(workspaceId: string, spaceId: string) {
    const space = await this.prisma.clientSpace.findFirst({ where: { id: spaceId, workspaceId } });
    if (!space) throw new NotFoundException('Client space not found.');
    return space;
  }

  private async visibleProject(workspaceId: string, userId: string, projectId: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId, ...visibleProjectWhere(await viewerOf(this.prisma, workspaceId, userId)) }, select: { id: true, ownerId: true, createdById: true } });
    if (!project) throw new NotFoundException('Project not found in this workspace.');
    return project;
  }

  private async requireAdmin(identity: AuthenticatedIdentity, workspaceId: string, projectId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const project = await this.visibleProject(workspaceId, userId, projectId);
    if (!canAdminister(await viewerOf(this.prisma, workspaceId, userId), project)) throw new ForbiddenException('Only the project’s owner or a workspace administrator can manage its client spaces.');
    return userId;
  }

  private activity(workspaceId: string, actorId: string, entityId: string, message: string) { return this.prisma.workspaceActivity.create({ data: { workspaceId, actorId, entityType: 'CLIENT_SPACE', entityId, message: message.slice(0, 500) } }); }
}
