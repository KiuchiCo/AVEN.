/**
 * How many AI runs one person, and one workspace, may have going at the same moment. The credit check happens before a run starts, so
 * without this many parallel requests could all pass it with one credit left and together spend far more than the plan allows.
 * shortcut: counted per API instance; with several instances the bound is per instance. Move to the shared store if that matters.
 */
export class RunSlots {
  private readonly active = new Map<string, number>();
  constructor(private readonly perUser = 2, private readonly perWorkspace = 6) {}

  /** A release function, or null when either limit is already reached. */
  acquire(userKey: string, workspaceKey: string): (() => void) | null {
    const user = `u:${userKey}`; const workspace = `w:${workspaceKey}`;
    if ((this.active.get(user) ?? 0) >= this.perUser || (this.active.get(workspace) ?? 0) >= this.perWorkspace) return null;
    for (const key of [user, workspace]) this.active.set(key, (this.active.get(key) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return; released = true;
      for (const key of [user, workspace]) { const left = (this.active.get(key) ?? 1) - 1; if (left > 0) this.active.set(key, left); else this.active.delete(key); }
    };
  }
}
