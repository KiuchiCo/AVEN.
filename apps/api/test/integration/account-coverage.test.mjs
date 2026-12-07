import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Data export and account deletion must cover every table that holds a person's own data. The list below is the contract: a new model
// with a per-person column fails the schema test until someone decides which side it is on.
const COVERED = ['PulsePreference', 'PulseFeedback', 'PulseDigest', 'WorkPreference', 'SchedulePlan', 'FocusSession', 'CommandRun', 'LearningCardState', 'LearningReview', 'DashboardHome', 'ChannelMessageReaction', 'AgentRun', 'NativePushDevice', 'MemoryItem', 'Dashboard', 'ExperienceProfile', 'AiConversation', 'Favourite', 'PushSubscription', 'ChannelRead', 'ChannelMember', 'ActivityReceipt', 'TaskFollower', 'ProjectMember', 'WorkspaceMember', 'ApiKey', 'CalendarConnection'];
const KEPT = {
  TaskComment: 'shared work stays, shown as "Deleted user"; exported', ChannelMessage: 'shared work stays; exported', Project: 'shared work, owner shown as Deleted user', Decision: 'shared record, owner shown as Deleted user',
  DecisionRevision: 'audit trail of shared records', WorkspaceActivity: 'shared activity feed; counted in the export', ActionRecord: 'approval history of the workspace', SystemEvent: 'workspace event log',
  AiUsage: 'credit meter of the workspace, no content', ProjectRiskFeedback: 'rating on a shared project', ClientSpaceMember: 'access row of an invited client, removed with the space or by an administrator',
};
const SHARED_NOTE = 'All tables with a per-person column must be in COVERED or KEPT.';

describe('export and deletion cover the newer personal tables', { skip }, () => {
  let t; let W; const U = {};
  before(async () => {
    t = await boot();
    for (const name of ['own', 'pat']) U[name] = await t.user(name);
    W = await t.workspace('own', 'Shared'); await t.member(W.id, 'pat', 'MEMBER');
    const p = t.prisma; const base = { workspaceId: W.id, userId: U.pat.id };
    await p.memoryItem.create({ data: { workspaceId: W.id, ownerId: U.pat.id, scope: 'PERSONAL', kind: 'FACT', subject: 'Pat memory', content: 'PATMEMORY', status: 'ACTIVE', sourceType: 'MANUAL', fingerprint: 'pat-fp', updatedAt: new Date() } });
    await p.whiteboard.create({ data: { workspaceId: W.id, createdById: U.pat.id, name: 'PATBOARD', content: { elements: [] } } });
    await p.decision.create({ data: { workspaceId: W.id, createdById: U.pat.id, title: 'PATDECISION' } });
    await p.meetingRecord.create({ data: { workspaceId: W.id, createdById: U.pat.id, title: 'PATMEETING' } });
    await p.captureItem.create({ data: { workspaceId: W.id, channel: 'PORTAL', title: 'PATINTAKE', content: 'x', suggestion: {}, submitterId: U.pat.id } });
    const owned = await p.task.create({ data: { workspaceId: W.id, createdById: U.pat.id, title: 'Pat task' } });
    await p.taskChecklistItem.create({ data: { workspaceId: W.id, taskId: owned.id, createdById: U.pat.id, title: 'PATCHECK' } });
    await p.pulsePreference.create({ data: { ...base, frequency: 'WEEKLY', categories: [] } });
    await p.pulseDigest.create({ data: { ...base, scope: 'PERSONAL', scopeId: '', period: 'DAILY', day: new Date(), total: 1, high: 0, insights: [{ key: 'x:1', title: 'PATDIGEST' }] } });
    await p.focusSession.create({ data: { ...base, startedAt: new Date(), plannedMinutes: 25, notes: 'PATFOCUS' } });
    await p.commandRun.create({ data: { ...base, text: 'PATCOMMAND', intent: 'search', entities: [], plan: [], status: 'PREVIEW' } });
    await p.nativePushDevice.create({ data: { userId: U.pat.id, token: 'tok-pat-0123456789', environment: 'production' } });
  });
  after(async () => { await t?.close(); });

  test('the export carries them, and no one else’s', async () => {
    const body = JSON.stringify((await t.call('pat', 'GET', '/session/export')).body);
    for (const mark of ['PATMEMORY', 'PATFOCUS', 'WEEKLY', 'PATBOARD', 'PATDECISION', 'PATMEETING', 'PATINTAKE', 'PATCHECK']) assert.ok(body.includes(mark), `${mark} is exported`);
    assert.ok(!body.includes('tok-pat'), 'device tokens are secrets and never exported');
    assert.ok(!JSON.stringify((await t.call('own', 'GET', '/session/export')).body).includes('PATMEMORY'), 'nobody else’s memory');
  });

  test('deleting the account removes them', async () => {
    const r = await t.call('pat', 'POST', '/session/delete-account', { confirmEmail: U.pat.email });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const where = { userId: U.pat.id };
    for (const [name, count] of [['memoryItem', await t.prisma.memoryItem.count({ where: { ownerId: U.pat.id } })], ['pulsePreference', await t.prisma.pulsePreference.count({ where })], ['pulseDigest', await t.prisma.pulseDigest.count({ where })], ['focusSession', await t.prisma.focusSession.count({ where })], ['commandRun', await t.prisma.commandRun.count({ where })], ['nativePushDevice', await t.prisma.nativePushDevice.count({ where })]]) assert.equal(count, 0, `${name} rows remain`);
  });

  test('every model with an author column is exported or listed as unexportable', () => {
    const EXPORTED = ['Task', 'Document', 'KnowledgeItem', 'TaskComment', 'DocumentComment', 'ChannelMessage', 'StoredFile', 'Whiteboard', 'Decision', 'MeetingRecord', 'TaskChecklistItem', 'CaptureItem', 'MemoryItem', 'Dashboard', 'AiConversation'];
    const NOT_EXPORTED = { Project: 'shared work', ProjectMilestone: 'shared work', Workspace: 'owned by the workspace', DecisionRevision: 'audit trail', WorkspaceActivity: 'counted', FileVersion: 'a version of an exported file', KnowledgeVersion: 'a version of an exported item', DocumentVersion: 'a version of an exported document', Workflow: 'workspace automation', ApiKey: 'secret', ActionRecord: 'approval history', Scenario: 'shared project model', ClientSpace: 'shared project space', DocumentShare: 'secret link', AiAgent: 'workspace configuration', AgentTeam: 'workspace configuration', LearningPack: 'study material of the workspace', MarketplaceListing: 'published to others', ProjectTemplate: 'workspace template', SavedView: 'personal view setting', WorkspaceDatabase: 'shared work', DocumentSuggestion: 'other people’s suggestions on a document', WorkspaceInvite: 'holds another person’s email address', WorkspaceTaskView: 'saved filter settings, no content', DocumentFolder: 'folder structure of the workspace', FileFolder: 'folder structure of the workspace', AutomationRule: 'workspace automation', FileAttachment: 'a link row; the file itself is exported', Channel: 'workspace chat room; messages the person wrote are exported', DecisionLink: 'a link row; the decision is exported', GraphLink: 'a link row between records', WorkflowVersion: 'workspace automation history' };
    const schema = readFileSync(new URL('../../prisma/schema.prisma', import.meta.url), 'utf8');
    const authored = [...schema.matchAll(/^model (\w+) \{([^]*?)^\}/gm)].filter((m) => /^\s+(createdById|authorId|submitterId)\s+String/m.test(m[2])).map((m) => m[1]);
    const missing = authored.filter((name) => !EXPORTED.includes(name) && !(name in NOT_EXPORTED) && !COVERED.includes(name) && !(name in KEPT));
    assert.deepEqual(missing, [], `Add to the export or say why not: ${missing}`);
  });

  test('every model with a per-person column is on one side or the other', () => {
    const schema = readFileSync(new URL('../../prisma/schema.prisma', import.meta.url), 'utf8');
    const personal = [...schema.matchAll(/^model (\w+) \{([^]*?)^\}/gm)].filter((m) => /^\s+(userId|ownerId|actorId|authorId|proposedById|connectedById)\s+String/m.test(m[2])).map((m) => m[1]);
    const missing = personal.filter((name) => !COVERED.includes(name) && !(name in KEPT));
    assert.deepEqual(missing, [], `${SHARED_NOTE} Decide for: ${missing}`);
  });

  // The account row is anonymised, never deleted, so no database cascade runs on deletion: every table that points at a user must be decided here.
  test('every model that points at a user is deleted, kept for a stated reason, or authored shared work', () => {
    const AUTHORED_SHARED = ['Workspace', 'WorkspaceInvite', 'Task', 'TaskChecklistItem', 'ProjectTemplate', 'WorkspaceTaskView', 'Document', 'DocumentFolder', 'KnowledgeItem', 'KnowledgeVersion', 'DocumentVersion', 'DocumentComment', 'CalendarEvent', 'AutomationRule', 'FileFolder', 'StoredFile', 'FileVersion', 'FileAttachment', 'AiAgent', 'Workflow', 'Whiteboard', 'Channel', 'DocumentShare'];
    const schema = readFileSync(new URL('../../prisma/schema.prisma', import.meta.url), 'utf8');
    const pointing = [...schema.matchAll(/^model (\w+) \{([^]*?)^\}/gm)].filter((m) => m[1] !== 'User' && /^\s+\w+\s+User\??\s+@relation/m.test(m[2])).map((m) => m[1]);
    const undecided = pointing.filter((name) => !COVERED.includes(name) && !(name in KEPT) && !AUTHORED_SHARED.includes(name));
    console.log(`# account deletion: ${pointing.length} models point at a user: ${pointing.filter((n) => COVERED.includes(n)).length} deleted, ${pointing.filter((n) => n in KEPT).length} kept with a reason, ${AUTHORED_SHARED.length} authored shared work kept under "Deleted user"`);
    assert.deepEqual(undecided, [], `Decide for: ${undecided}`);
  });
});
