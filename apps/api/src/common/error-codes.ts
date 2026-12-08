/**
 * A stable machine-readable code (plus values to fill in) for the most common refusals, sent next to the English `message`,
 * which never changes, so existing clients keep working. The web app turns a known code into the person's language.
 * Anything not listed here has no code and shows its English message (inventory: docs/release/AGENT-3-REPORT.md).
 * Plan-limit and storage refusals set their own code where they are thrown; the rest are recognised here from status and message.
 */
export type ErrorCode = { code: string; params?: Record<string, string | number | boolean> };

/** The noun in "<Thing> not found in this workspace." For the web: err.thing.<key>. */
const things = ['project', 'task', 'database', 'document', 'folder', 'file', 'knowledge item', 'workflow', 'whiteboard', 'decision', 'record', 'message', 'calendar event', 'team', 'workspace member', 'workspace', 'listing', 'project template', 'share link', 'milestone', 'comment'];

const rules: { status: number; pattern: RegExp; build: (match: RegExpMatchArray) => ErrorCode }[] = [
  { status: 402, pattern: /^This workspace has used its AI credits for this billing month\. They reset on (.+)\.$/, build: (m) => ({ code: 'ai_credits_workspace', params: { date: m[1] } }) },
  { status: 402, pattern: /^You have used your personal AI credits for this month/, build: () => ({ code: 'ai_credits_member' }) },
  { status: 402, pattern: /^This run reached its limit of (\d+) credits/, build: (m) => ({ code: 'ai_credits_run', params: { limit: Number(m[1]) } }) },
  { status: 403, pattern: /^(Forbidden|Forbidden resource|You do not have permission.*)$/, build: () => ({ code: 'forbidden' }) },
  { status: 404, pattern: /^(Not found|That item was not found, or you cannot see it)\.$/, build: () => ({ code: 'not_found' }) },
  { status: 404, pattern: /^([A-Za-z ]+?) not found( (?:in|on|for) this (?:workspace|database|project|task|document))?\.$/, build: (m) => { const thing = m[1].toLowerCase(); return things.includes(thing) ? { code: 'not_found_thing', params: { thing } } : { code: 'not_found' }; } },
  { status: 429, pattern: /^Too many (requests|attempts)\b/, build: () => ({ code: 'rate_limited' }) },
  { status: 400, pattern: /^Text contains characters that are not allowed\.$/, build: () => ({ code: 'invalid_characters' }) },
  { status: 400, pattern: /^A JSON object is required\.$/, build: () => ({ code: 'json_object' }) },
  { status: 400, pattern: /^(.+) must be between 1 and (\d+) characters\.$/, build: (m) => ({ code: 'length_between', params: { label: m[1], max: Number(m[2]) } }) },
  { status: 400, pattern: /^(.+) is required\.$/, build: (m) => ({ code: 'required', params: { label: m[1] } }) },
  { status: 400, pattern: /^(.+) is invalid\.$/, build: (m) => ({ code: 'invalid', params: { label: m[1] } }) },
  { status: 400, pattern: /^The start date cannot be after the due date\.$/, build: () => ({ code: 'start_after_due' }) },
  // Any status from here on: the exact sentence is specific enough.
  { status: 0, pattern: /^Search (?:must be|for) between 2 and (\d+) characters\.$/, build: (m) => ({ code: 'search_length', params: { max: Number(m[1]) } }) },
  { status: 0, pattern: /^An? (agent|workflow) with that name already exists\.$/, build: (m) => ({ code: 'name_exists', params: { thing: m[1] } }) },
  { status: 0, pattern: /^This project template has invalid (task|milestone) data\.$/, build: (m) => ({ code: 'template_invalid', params: { part: m[1] } }) },
  { status: 0, pattern: /^Unknown field “(.+)”\.$/, build: (m) => ({ code: 'unknown_field', params: { field: m[1] } }) },
];

/** Fixed sentences with nothing to fill in, any status. */
const exact: Record<string, string> = {
  'That version does not exist.': 'version_missing',
  'The file contents are missing from storage.': 'file_contents_missing',
  'This proposal has already been handled.': 'proposal_handled',
  'This plan has already been decided.': 'plan_decided',
  'A folder with that name already exists here.': 'folder_exists',
  'Assignee must be a member of this workspace.': 'assignee_not_member',
  'This API key is not valid.': 'api_key_invalid',
  'You can only edit your own messages.': 'own_messages_only',
  'This invitation is invalid, expired, or has already been used.': 'invitation_invalid',
  'This invitation is invalid, expired or was withdrawn.': 'invitation_invalid',
  'This invitation was already used.': 'invitation_used',
  'The task no longer exists.': 'task_gone',
  'Some selected records no longer exist. Refresh and try again.': 'records_gone',
  'One or more selected tasks are not in this workspace.': 'tasks_unavailable',
  'One or more selected tasks are no longer available.': 'tasks_unavailable',
  'One of those items was not found, or you cannot see it.': 'items_not_found',
  'That risk is not showing for this project any more.': 'risk_gone',
  'Your AVEN account is not connected to a workspace yet.': 'no_workspace',
  'Only the project owner or a workspace administrator can change the team.': 'team_admin_only',
  'Only the person it was proposed to can decide this.': 'proposal_recipient_only',
  'Your experience settings changed somewhere else. Reload them first.': 'settings_changed',
  'This email is already linked to another AVEN account. Contact support to resolve it.': 'email_linked',
  'This action cannot be undone.': 'not_undoable',
  'Unknown status.': 'unknown_status',
  'That is not a valid device token.': 'bad_device_token',
  'Task IDs are required.': 'task_ids_required',
  'Subtasks cannot repeat.': 'subtasks_repeat',
  'Task label must be 1–32 letters, numbers, underscores, or hyphens.': 'task_label_invalid',
  'Something went wrong. Please try again.': 'server_error',
  'That already exists. Refresh to see the latest version.': 'already_exists',
  'That item no longer exists. It may have just been deleted.': 'item_gone',
  'This service is briefly unavailable. Please try again in a moment.': 'service_unavailable',
};

export function errorCodeFor(status: number, message: unknown): ErrorCode | null {
  if (typeof message !== 'string') return null;
  if (Object.hasOwn(exact, message)) return { code: exact[message] };
  for (const rule of rules) {
    if (rule.status !== status && rule.status !== 0) continue;
    const match = message.match(rule.pattern);
    if (match) return rule.build(match);
  }
  return null;
}
