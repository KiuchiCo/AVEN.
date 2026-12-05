import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext } from '../auth/member-context.js';
import { body, int, list, onlyKeys, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import { widgets, readLayout } from '../dashboards/dashboard-rules.js';
import { appSlots, builtInContent } from './experience-content.js';
import { adapts, emptyProfile, mergeRegistry, parseEvent, parseProfileChange, parseRegistryEntry, parseVariant, propose, readProfile, resolve, selectContent, type Profile, type Variant } from './experience-rules.js';

const json = (value: unknown) => value as Prisma.InputJsonValue;
type Stored = { selectors: Variant['selectors']; payload: Variant['payload'] };

/** Who may manage website copy and registries: only the sign-in ids listed in EXPERIENCE_ADMIN_IDS. Unset means nobody. Workspace roles never count. */
export const isExperienceAdmin = (identity: AuthenticatedIdentity, listed = process.env.EXPERIENCE_ADMIN_IDS) =>
  (listed ?? '').split(',').map((value) => value.trim()).filter(Boolean).includes(identity.subject);

const slotList = (value: unknown) => list(value, 'Slots', 40, (item) => text(item, 'A slot', 80)!);

@Injectable()
export class ExperienceService {
  constructor(private readonly prisma: PrismaService) {}

  async registry() {
    // shortcut: read on every request; cache with invalidation on publish if the website's traffic makes these two small queries matter.
    return mergeRegistry(await this.prisma.experienceRegistryEntry.findMany({ take: 500 }));
  }

  /** What is live now: shipped copy, replaced or switched off by the administrators' rows with the same key. Drafts are never in here. */
  async published(): Promise<Variant[]> {
    const rows = await this.prisma.experienceContent.findMany({ take: 1000 });
    const live = new Map(builtInContent.map((variant) => [variant.key, variant]));
    for (const row of rows) {
      if (row.disabled) live.delete(row.key);
      else if (row.published) live.set(row.key, { key: row.key, slot: row.slot, ...(row.published as unknown as Stored) });
    }
    return [...live.values()];
  }

  private async userId(identity: AuthenticatedIdentity) {
    const user = await this.prisma.user.findUnique({ where: { identityIssuer_identitySubject: { identityIssuer: identity.issuer, identitySubject: identity.subject } }, select: { id: true } });
    if (!user) throw new UnauthorizedException('Finish setting up your AVEN account first.');
    return user.id;
  }

  private async answer(profile: Profile, slots: string[], context?: string) {
    const [registry, content] = await Promise.all([this.registry(), this.published()]);
    return { config: resolve(profile, registry, context), content: selectContent(content, profile, slots) };
  }

  /** For website visitors: the choices come with the request, and nothing is stored. */
  async resolveVisitor(input: unknown) {
    const data = body(input); onlyKeys(data, ['profile', 'slots', 'feature']);
    return this.answer(readProfile(data.profile, await this.registry()), slotList(data.slots), text(data.feature, 'Feature', 40, false));
  }

  async resolveMine(identity: AuthenticatedIdentity, input: unknown) {
    const data = body(input); onlyKeys(data, ['slots', 'feature']);
    const row = await this.prisma.experienceProfile.findUnique({ where: { userId: await this.userId(identity) } });
    return this.answer(row ? readProfile(row.data, await this.registry()) : emptyProfile, slotList(data.slots), text(data.feature, 'Feature', 40, false));
  }

  async get(identity: AuthenticatedIdentity) {
    const row = await this.prisma.experienceProfile.findUnique({ where: { userId: await this.userId(identity) } });
    const registry = await this.registry();
    const profile = row ? readProfile(row.data, registry) : null;
    return { profile, version: row?.version ?? 0, createdAt: row?.createdAt ?? null, updatedAt: row?.updatedAt ?? null, isAdmin: isExperienceAdmin(identity), registry, ...await this.answer(profile ?? emptyProfile, appSlots) };
  }

  /** A partial change, checked against the registry. `version`, when sent, must be the one the change started from. */
  async update(identity: AuthenticatedIdentity, input: unknown) {
    const userId = await this.userId(identity);
    const { version, ...changes } = body(input);
    const row = await this.prisma.experienceProfile.findUnique({ where: { userId } });
    if (version !== undefined && int(version, 'version', 0, 1_000_000_000) !== (row?.version ?? 0)) throw new ConflictException('Your experience settings changed somewhere else. Reload them first.');
    const registry = await this.registry();
    const data = json(parseProfileChange(changes, row ? readProfile(row.data, registry) : emptyProfile, registry));
    if (row) {
      const written = await this.prisma.experienceProfile.updateMany({ where: { userId, version: row.version }, data: { data, version: { increment: 1 } } });
      if (!written.count) throw new ConflictException('Your experience settings changed somewhere else. Reload them first.');
    } else await this.prisma.experienceProfile.upsert({ where: { userId }, create: { userId, data }, update: { data, version: { increment: 1 } } });
    return this.get(identity);
  }

  async reset(identity: AuthenticatedIdentity) {
    await this.prisma.experienceProfile.deleteMany({ where: { userId: await this.userId(identity) } });
    return this.get(identity);
  }

  /** Suggested changes from a sentence about their work. Reads only; applying them is an ordinary update the person sends. */
  async propose(identity: AuthenticatedIdentity, input: unknown) {
    const data = body(input); onlyKeys(data, ['text']);
    const row = await this.prisma.experienceProfile.findUnique({ where: { userId: await this.userId(identity) } });
    const registry = await this.registry();
    const current = row ? readProfile(row.data, registry) : emptyProfile;
    const changes = propose(text(data.text, 'A description', 600)!, current, registry);
    return { changes, preview: resolve({ ...current, ...changes }, registry) };
  }

  /** Widgets for this person in this workspace: only ones their role may use and that are on none of the dashboards they can see. Writes nothing. */
  async dashboardRecommendations(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const row = await this.prisma.experienceProfile.findUnique({ where: { userId: ctx.userId } });
    if (!row) return { recommendations: [] };
    const registry = await this.registry();
    const profile = readProfile(row.data, registry);
    const dashboards = await this.prisma.dashboard.findMany({ where: { workspaceId, OR: [{ ownerId: ctx.userId }, { ownerId: null }] }, select: { layout: true, gridVersion: true }, take: 100 });
    const placed = new Set<string>(dashboards.flatMap((dashboard) => readLayout(dashboard.layout, dashboard.gridVersion).map((item) => item.widget)));
    const catalogue: Record<string, { lead: boolean }> = widgets;
    return { recommendations: resolve(profile, registry).dashboard.filter((item) => catalogue[item.widget] && (!catalogue[item.widget].lead || ctx.isLead) && !placed.has(item.widget) && !profile.dismissed.includes(`widget.${item.widget}`)) };
  }

  async track(input: unknown) {
    await this.prisma.experienceEvent.create({ data: parseEvent(input, await this.registry()) });
  }

  // ---- administration ----

  private admin(identity: AuthenticatedIdentity) {
    if (!isExperienceAdmin(identity)) throw new ForbiddenException('Only AVEN experience administrators can do this.');
  }

  async content(identity: AuthenticatedIdentity) {
    this.admin(identity);
    const rows = new Map((await this.prisma.experienceContent.findMany({ take: 1000 })).map((row) => [row.key, row]));
    const builtIn = new Map(builtInContent.map((variant) => [variant.key, variant]));
    const versions = await this.prisma.experienceContentVersion.findMany({ orderBy: [{ contentKey: 'asc' }, { version: 'desc' }], take: 2000 });
    return [...new Set([...builtIn.keys(), ...rows.keys()])].sort().map((key) => {
      const row = rows.get(key); const shipped = builtIn.get(key);
      const live = row?.published ? row.published as unknown as Stored : shipped ? { selectors: shipped.selectors, payload: shipped.payload } : null;
      return { key, slot: row?.slot ?? shipped!.slot, live: row?.disabled ? null : live, draft: row?.draft ?? null, approved: row?.approved ?? null, disabled: row?.disabled ?? false, builtIn: Boolean(shipped), publishedVersion: row?.publishedVersion ?? 0, versions: versions.filter((version) => version.contentKey === key).map((version) => ({ version: version.version, body: version.body, createdAt: version.createdAt })) };
    });
  }

  /** Writing a draft never changes what visitors see, and takes away an earlier approval. */
  async saveDraft(identity: AuthenticatedIdentity, input: unknown) {
    this.admin(identity);
    const variant = parseVariant(input);
    const draft = json({ selectors: variant.selectors, payload: variant.payload });
    const existing = await this.prisma.experienceContent.findUnique({ where: { key: variant.key } });
    const slot = existing?.slot ?? builtInContent.find((item) => item.key === variant.key)?.slot ?? variant.slot;
    if (slot !== variant.slot) throw new ConflictException('That key already belongs to another slot.');
    await this.prisma.experienceContent.upsert({ where: { key: variant.key }, create: { key: variant.key, slot, draft, updatedBy: identity.subject }, update: { draft, approved: Prisma.DbNull, updatedBy: identity.subject } });
    return { saved: true };
  }

  private async row(key: string) {
    const row = await this.prisma.experienceContent.findUnique({ where: { key } });
    if (!row) throw new NotFoundException('There is no draft or published copy with that key.');
    return row;
  }

  async act(identity: AuthenticatedIdentity, key: string, input: unknown) {
    this.admin(identity);
    const data = body(input); onlyKeys(data, ['action', 'version']);
    const action = data.action;
    // A shipped variation can be switched off before anyone has edited it.
    if (action === 'disable' || action === 'enable') {
      const shipped = builtInContent.find((item) => item.key === key);
      const slot = shipped?.slot ?? (await this.row(key)).slot;
      await this.prisma.experienceContent.upsert({ where: { key }, create: { key, slot, disabled: action === 'disable', updatedBy: identity.subject }, update: { disabled: action === 'disable', updatedBy: identity.subject } });
      return { done: true };
    }
    const row = await this.row(key);
    if (action === 'approve') {
      if (!row.draft) throw new ConflictException('There is no draft to approve.');
      await this.prisma.experienceContent.update({ where: { key }, data: { approved: json(row.draft), updatedBy: identity.subject } });
      return { done: true };
    }
    let next: unknown;
    if (action === 'publish') {
      if (!row.approved) throw new ConflictException('Approve the draft before publishing it.');
      next = row.approved;
    } else if (action === 'rollback') {
      const earlier = await this.prisma.experienceContentVersion.findUnique({ where: { contentKey_version: { contentKey: key, version: int(data.version, 'version', 1, 1_000_000) } } });
      if (!earlier) throw new NotFoundException('That version does not exist.');
      next = earlier.body;
    } else throw new ConflictException('Choose approve, publish, rollback, disable or enable.');
    const version = row.publishedVersion + 1;
    await this.prisma.$transaction([
      this.prisma.experienceContentVersion.create({ data: { contentKey: key, version, body: json(next), publishedBy: identity.subject } }),
      this.prisma.experienceContent.update({ where: { key }, data: { published: json(next), publishedVersion: version, ...(action === 'publish' ? { draft: Prisma.DbNull, approved: Prisma.DbNull } : {}), updatedBy: identity.subject } }),
    ]);
    return { done: true, version };
  }

  /** The page content a given set of choices would get, with the unpublished draft of one key laid in if asked. */
  async preview(identity: AuthenticatedIdentity, input: unknown) {
    this.admin(identity);
    const data = body(input); onlyKeys(data, ['profile', 'slots', 'draftKey']);
    const registry = await this.registry();
    const profile = readProfile(data.profile, registry);
    let content = await this.published();
    const draftKey = text(data.draftKey, 'Draft', 80, false);
    if (draftKey) {
      const row = await this.row(draftKey);
      if (row.draft) content = [...content.filter((variant) => variant.key !== draftKey), { key: draftKey, slot: row.slot, ...(row.draft as unknown as Stored) }];
    }
    return { adapts: adapts(profile), config: resolve(profile, registry), content: selectContent(content, profile, slotList(data.slots)) };
  }

  async saveRegistry(identity: AuthenticatedIdentity, input: unknown) {
    this.admin(identity);
    const { kind, key, entry, enabled } = parseRegistryEntry(input);
    await this.prisma.experienceRegistryEntry.upsert({ where: { kind_key: { kind, key } }, create: { kind, key, data: json(entry), enabled }, update: { data: json(entry), enabled } });
    return this.registry();
  }

  /** Totals by event and audience for the last 30 days. */
  async summary(identity: AuthenticatedIdentity) {
    this.admin(identity);
    const rows = await this.prisma.experienceEvent.groupBy({ by: ['name', 'audience'], where: { createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _count: { _all: true } });
    return rows.map((row) => ({ name: row.name, audience: row.audience, count: row._count._all }));
  }
}
