/** Motion logic with no React or DOM, so `node --test` can check it. Durations and easings live in ../motion.css. */
export const motionLevels = ['full', 'balanced', 'minimal'] as const;
export type MotionLevel = (typeof motionLevels)[number];

export const isMotionLevel = (value: unknown): value is MotionLevel => (motionLevels as readonly unknown[]).includes(value);

/** The level actually in force: the saved choice (nothing saved = full), but the system's reduce-motion request always wins. */
export function resolveMotionLevel(saved: unknown, reduced: boolean): MotionLevel {
  if (reduced) return 'minimal';
  return isMotionLevel(saved) ? saved : 'full';
}

/** A CSS time ("240ms", ".4s") in milliseconds. */
export function parseMs(value: string, fallback: number): number {
  const match = /^\s*(\d*\.?\d+)(ms|s)\s*$/.exec(value);
  return match ? Number(match[1]) * (match[2] === 's' ? 1000 : 1) : fallback;
}

export type Point = { x: number; y: number };
/** Reorders bigger than this are not animated: the cost grows with every item and the eye cannot follow them. */
export const flipLimit = 50;

/** For FLIP: how far each surviving item has to start from its new place to look like it has not moved yet. */
export function flipMoves(before: ReadonlyMap<string, Point>, after: ReadonlyMap<string, Point>): [string, Point][] {
  if (after.size > flipLimit) return [];
  const moves: [string, Point][] = [];
  for (const [key, to] of after) {
    const from = before.get(key);
    if (from && (from.x !== to.x || from.y !== to.y)) moves.push([key, { x: from.x - to.x, y: from.y - to.y }]);
  }
  return moves;
}

/** The number to show at `progress` (0 to 1) of a count from one value to another, easing out. Whole numbers stay whole. */
export function countFrame(from: number, to: number, progress: number): number {
  if (progress >= 1) return to;
  const value = from + (to - from) * (1 - (1 - Math.max(0, progress)) ** 3);
  return Number.isInteger(from) && Number.isInteger(to) ? Math.round(value) : value;
}
