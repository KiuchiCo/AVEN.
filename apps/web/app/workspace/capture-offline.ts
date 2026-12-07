/**
 * Captures made without a connection. Each keeps the idempotency key it was given when the person pressed Capture, so sending it again
 * after a dropped reply returns the same capture on the server instead of creating a second one.
 */
export type QueuedCapture = { key: string; content: string; projectId: string | null; queuedAt: string };
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const captureQueueKey = (userId: string, workspaceId: string) => `aven:capture-queue:${userId}:${workspaceId}`;
export const newCaptureKey = () => crypto.randomUUID().replace(/-/g, '');

export function parseCaptures(raw: string | null): QueuedCapture[] {
  try {
    const value = JSON.parse(raw ?? '[]') as unknown;
    return Array.isArray(value) ? value.filter((item): item is QueuedCapture => Boolean(item) && typeof item.key === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(item.key) && typeof item.content === 'string' && typeof item.queuedAt === 'string' && (item.projectId === null || typeof item.projectId === 'string')) : [];
  } catch { return []; }
}

export function readCaptures(store: Store, key: string): QueuedCapture[] {
  try { return parseCaptures(store.getItem(key)); } catch { return []; }
}

/** False when the browser refuses to store it; the caller then says the capture was not kept. */
export function writeCaptures(store: Store, key: string, list: QueuedCapture[]): boolean {
  try { if (list.length) store.setItem(key, JSON.stringify(list)); else store.removeItem(key); return true; } catch { return false; }
}

/** Adds a capture once per key, so a double press while offline keeps one. */
export const addCapture = (list: QueuedCapture[], item: QueuedCapture) => (list.some((entry) => entry.key === item.key) ? list : [...list, item]);
export const refusedQueueKey = (userId: string, workspaceId: string) => `aven:capture-refused:${userId}:${workspaceId}`;
export const dropCapture = (list: QueuedCapture[], key: string) => list.filter((entry) => entry.key !== key);

/** What a send attempt means for a queued capture: sent (or already there), keep for later, or refused for good. */
export function outcome(status: number | null): 'sent' | 'retry' | 'refused' {
  if (status === null || status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  return status < 300 ? 'sent' : 'refused';
}
