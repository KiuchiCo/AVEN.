import { Prisma } from '../generated/prisma/client.js';
import type { Role } from './member-rules.js';

export type ProjectAccessor = { userId: string; role: Role };
type OwnedProject = { ownerId: string | null; createdById: string };

/** Owners and administrators of the workspace, and the project's own owner or creator, may administer it. */
export function canAdminister(actor: ProjectAccessor, project: OwnedProject): boolean {
  return actor.role === 'OWNER' || actor.role === 'ADMINISTRATOR' || project.ownerId === actor.userId || project.createdById === actor.userId;
}

/** Which projects a member may see: everything shared with the workspace, plus team-only projects they run or belong to. Administrators see all. */
export function visibleProjectWhere(actor: ProjectAccessor) {
  if (actor.role === 'OWNER' || actor.role === 'ADMINISTRATOR') return {};
  return { OR: [{ visibility: 'WORKSPACE' as const }, { ownerId: actor.userId }, { createdById: actor.userId }, { members: { some: { userId: actor.userId } } }] };
}

/** A project start date may not fall after its due date. */
export function startBeforeDue(startAt: Date | null, dueAt: Date | null): boolean {
  return !startAt || !dueAt || startAt.getTime() <= dueAt.getTime();
}

/** Which tasks a member may see or change: those with no project, and those in a project they may see. A team-only project hides its tasks too, not just its page. */
export function visibleTaskWhere(actor: ProjectAccessor) {
  const projects = visibleProjectWhere(actor);
  return Object.keys(projects).length ? { OR: [{ projectId: null }, { project: projects }] } : {};
}

/**
 * visibleTaskWhere as SQL, for the few queries Prisma cannot express (counting labels with unnest). `task` is the tasks alias
 * and `project` a LEFT JOIN of projects on the task's projectId (a join, not a per-row subquery: 143 ms became 57 ms on 50,000
 * tasks). Keep the two in step: test/integration/task-overview.test.mjs checks they agree for every role.
 */
export function visibleTaskSql(actor: ProjectAccessor, task: string, project: string) {
  if (actor.role === 'OWNER' || actor.role === 'ADMINISTRATOR') return Prisma.sql`TRUE`;
  const t = Prisma.raw(`"${task.replace(/"/g, '')}"`); const p = Prisma.raw(`"${project.replace(/"/g, '')}"`);
  return Prisma.sql`(${t}."projectId" IS NULL OR ${p}.visibility = 'WORKSPACE' OR ${p}."ownerId" = ${actor.userId}::uuid OR ${p}."createdById" = ${actor.userId}::uuid OR EXISTS (SELECT 1 FROM project_members pm WHERE pm."projectId" = ${p}.id AND pm."userId" = ${actor.userId}::uuid))`;
}

/** The member as the visibility rules see them. */
export async function viewerOf(prisma: { workspaceMember: { findUniqueOrThrow: (args: { where: { workspaceId_userId: { workspaceId: string; userId: string } }; select: { role: true } }) => Promise<{ role: Role }> } }, workspaceId: string, userId: string): Promise<ProjectAccessor> {
  const member = await prisma.workspaceMember.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId, userId } }, select: { role: true } });
  return { userId, role: member.role };
}

/** Ids of the team-only projects this member is outside, and of their tasks, so their names and activity can be kept out of feeds and notifications. */
export async function hiddenIdsFor(prisma: { project: { findMany: (args: unknown) => Promise<{ id: string; tasks: { id: string }[] }[]> }; fileAttachment?: { findMany: (args: unknown) => Promise<{ fileId: string }[]> } }, workspaceId: string, viewer: ProjectAccessor): Promise<string[]> {
  const visible = visibleProjectWhere(viewer);
  if (!Object.keys(visible).length) return [];
  const hidden = await prisma.project.findMany({ where: { workspaceId, NOT: visible }, select: { id: true, tasks: { select: { id: true }, take: 5000 } } });
  const ids = hidden.flatMap((project) => [project.id, ...project.tasks.map((task) => task.id)]);
  // Files attached to them are hidden too (their upload line in the activity feed would otherwise show the file name).
  const files = ids.length && prisma.fileAttachment ? await prisma.fileAttachment.findMany({ where: { workspaceId, OR: [{ taskId: { in: ids } }, { projectId: { in: ids } }] }, select: { fileId: true }, take: 5000 }) : [];
  return [...ids, ...files.map((file) => file.fileId)];
}

/** The ids of team-only projects and tasks this member is outside, as a set. */
export async function hiddenLinksFor(prisma: unknown, workspaceId: string, userId: string): Promise<ReadonlySet<string>> {
  return new Set(await hiddenIdsFor(prisma as never, workspaceId, await viewerOf(prisma as never, workspaceId, userId)));
}

/** Takes the name (and id) of a project or task the viewer may not see out of an item that merely links to it, such as a document, a Knowledge item or an event. */
export function unlinkHidden<T>(item: T, hidden: ReadonlySet<string>): T {
  if (!hidden.size || !item || typeof item !== 'object') return item;
  const row = { ...(item as Record<string, unknown>) };
  for (const key of ['project', 'task'] as const) {
    const link = row[key] as { id?: string } | null | undefined;
    if (link?.id && hidden.has(link.id)) { row[key] = null; row[`${key}Id`] = null; }
  }
  return row as T;
}

/** Which calendar events a person may see: everything shared with the workspace, plus events private to them (imported from their own calendar). */
export function visibleEventWhere(userId: string) {
  return { OR: [{ privateToId: null }, { privateToId: userId }] };
}
