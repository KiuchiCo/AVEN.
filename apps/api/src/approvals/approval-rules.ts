/** Which fields an AI task update may change, and how to compare and restore them safely. */
export const taskFields = ['title', 'description', 'status', 'priority', 'dueAt', 'startAt', 'assigneeId', 'labels', 'milestoneId'] as const;
export const reversibleTools = new Set(['create_task', 'create_event', 'create_document', 'update_task']);
export const undoWindowMs = 7 * 86_400_000;

const norm = (value: unknown) => (value instanceof Date ? value.toISOString() : Array.isArray(value) ? JSON.stringify([...value].sort()) : value === undefined ? null : value);

/** The current values of exactly the fields an update would change. */
export function snapshot(current: Record<string, unknown>, changes: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.keys(changes).filter((key) => (taskFields as readonly string[]).includes(key)).map((key) => [key, norm(current[key])]));
}

/** True when every field still holds the expected value, so applying or undoing will not overwrite someone else's later edit. */
export function unchanged(current: Record<string, unknown>, expected: Record<string, unknown>): boolean {
  return Object.entries(expected).every(([key, value]) => {
    const now = norm(current[key]);
    if (key.endsWith('At') && typeof now === 'string' && typeof value === 'string') return now.slice(0, 16) === value.slice(0, 16);
    return JSON.stringify(now) === JSON.stringify(norm(value));
  });
}
