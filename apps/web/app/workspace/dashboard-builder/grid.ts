/**
 * The dashboard grid, as plain functions over widget positions on 12 columns. Every result is free of overlaps; widgets float up into free
 * rows. `compact` mirrors apps/api/src/dashboards/dashboard-rules.ts, so what is shown while editing is what gets stored.
 */
export type LayoutItem = { id: string; widget: string; x: number; y: number; w: number; h: number; pinned: boolean; hidden: boolean; collapsed: boolean; config: Record<string, unknown> };
export type Limits = { minW: number; minH: number; maxW: number; maxH: number };
export type Size = 'S' | 'M' | 'L';

export const columns = 12;
export const rowHeight = 92;
export const gap = 16;
export const maxWidgets = 60;
const presetSizes: Record<Size, { w: number; h: number }> = { S: { w: 3, h: 2 }, M: { w: 6, h: 3 }, L: { w: 12, h: 4 } };

type Box = { id: string; x: number; y: number; w: number; h: number; pinned?: boolean; hidden?: boolean };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const collides = (a: Box, b: Box) => a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const ordered = <T extends Box>(layout: T[]) => [...layout].sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || a.y - b.y || a.x - b.x);

/** The highest row the item fits in: on a clash, jump straight below what it clashed with. */
const lowest = <T extends Box>(item: T, placed: T[]) => {
  let y = 0;
  for (let hit = placed.find((other) => collides({ ...item, y }, other)); hit; hit = placed.find((other) => collides({ ...item, y }, other))) y = hit.y + hit.h;
  return y;
};

export function compact<T extends Box>(items: T[]): T[] {
  const placed: T[] = [];
  for (const item of ordered(items)) placed.push({ ...item, y: lowest(item, placed) });
  return placed;
}

/** Runs a change on the widgets that show; hidden ones keep their place and take no room. */
const onShown = (layout: LayoutItem[], change: (shown: LayoutItem[]) => LayoutItem[]) => [...change(layout.filter((item) => !item.hidden)), ...layout.filter((item) => item.hidden)];

/** `target` stays where it was asked for while everything else makes room around it, then the whole grid floats up. */
const around = (shown: LayoutItem[], target: LayoutItem) => {
  const placed: LayoutItem[] = [target];
  for (const item of ordered(shown.filter((other) => other.id !== target.id))) placed.push({ ...item, y: lowest(item, placed) });
  return compact(placed);
};

export function move(layout: LayoutItem[], id: string, x: number, y: number) {
  return onShown(layout, (shown) => {
    const item = shown.find((row) => row.id === id);
    return item ? around(shown, { ...item, x: clamp(x, 0, columns - item.w), y: Math.max(0, y) }) : shown;
  });
}

export function resize(layout: LayoutItem[], id: string, w: number, h: number, limits: Limits) {
  return onShown(layout, (shown) => {
    const item = shown.find((row) => row.id === id);
    if (!item) return shown;
    const width = clamp(w, limits.minW, Math.min(limits.maxW, columns));
    return around(shown, { ...item, w: width, h: clamp(h, limits.minH, limits.maxH), x: Math.min(item.x, columns - width) });
  });
}

export const sizeFor = (size: Size, limits: Limits) => ({ w: clamp(presetSizes[size].w, limits.minW, limits.maxW), h: clamp(presetSizes[size].h, limits.minH, limits.maxH) });
/** The sizes a widget really offers: one that its limits would turn into another is left out. */
export const sizesFor = (limits: Limits) => (['S', 'M', 'L'] as const).filter((size) => limits.minW <= presetSizes[size].w && limits.maxW >= presetSizes[size].w);
export const sizeName = (item: { w: number; h: number }, limits: Limits) => sizesFor(limits).find((size) => { const wanted = sizeFor(size, limits); return wanted.w === item.w && wanted.h === item.h; }) ?? null;

/** One keyboard step. Left and right shift a column; up and down trade places with the neighbour in that direction. */
export function step(layout: LayoutItem[], id: string, direction: 'left' | 'right' | 'up' | 'down') {
  const item = layout.find((row) => row.id === id);
  if (!item) return layout;
  if (direction === 'left' || direction === 'right') return move(layout, id, item.x + (direction === 'left' ? -1 : 1), item.y);
  const neighbours = ordered(layout.filter((row) => !row.hidden && row.id !== id && row.x < item.x + item.w && item.x < row.x + row.w && (direction === 'up' ? row.y < item.y : row.y > item.y)));
  const next = direction === 'up' ? neighbours.at(-1) : neighbours[0];
  if (!next) return layout;
  return move(layout, id, item.x, direction === 'up' ? next.y : Math.max(next.y, next.y + next.h - item.h));
}

/** Two widgets trade places: how dragging works on tablets, and "move earlier/later" on phones. */
export function swap(layout: LayoutItem[], a: string, b: string) {
  return onShown(layout, (shown) => {
    const first = shown.find((row) => row.id === a); const second = shown.find((row) => row.id === b);
    if (!first || !second || a === b) return shown;
    return compact(shown.map((row) => row.id === a ? { ...row, x: Math.min(second.x, columns - row.w), y: second.y } : row.id === b ? { ...row, x: Math.min(first.x, columns - row.w), y: first.y } : row));
  });
}

/** The first free space, reading order, so nothing already placed moves. */
export function place(layout: LayoutItem[], item: LayoutItem): LayoutItem[] {
  const shown = layout.filter((row) => !row.hidden && row.id !== item.id);
  const bottom = shown.reduce((most, row) => Math.max(most, row.y + row.h), 0);
  for (let y = 0; y <= bottom; y += 1) {
    for (let x = 0; x <= columns - item.w; x += 1) {
      const next = { ...item, x, y, hidden: false };
      if (!shown.some((other) => collides(next, other))) return [...layout.filter((row) => row.id !== item.id), next];
    }
  }
  return [...layout.filter((row) => row.id !== item.id), { ...item, x: 0, y: bottom, hidden: false }];
}

export const remove = (layout: LayoutItem[], id: string) => onShown(layout.filter((row) => row.id !== id), compact);
export const hide = (layout: LayoutItem[], id: string) => onShown(layout.map((row) => (row.id === id ? { ...row, hidden: true } : row)), compact);
export const pin = (layout: LayoutItem[], id: string, pinned: boolean) => onShown(layout.map((row) => (row.id === id ? { ...row, pinned } : row)), compact);

/**
 * What shows at a given width. 12 columns: the saved positions. 6 (tablets): small widgets pair up, the rest take the row. 1 (phones):
 * one column in reading order. The narrow views are worked out from the 12-column layout and never written back.
 */
export function view(layout: LayoutItem[], cols: 12 | 6 | 1): LayoutItem[] {
  const shown = ordered(layout.filter((item) => !item.hidden)).map((item) => (item.collapsed ? { ...item, h: 1 } : item));
  if (cols === 12) return ordered(compact(shown));
  let x = 0; let y = 0; let tall = 0;
  return shown.map((item) => {
    const w = cols === 1 ? 1 : item.w <= 3 ? 3 : 6;
    if (x + w > cols) { y += tall; x = 0; tall = 0; }
    const next = { ...item, x, y, w }; x += w; tall = Math.max(tall, item.h); return next;
  });
}

export const columnsFor = (width: number): 12 | 6 | 1 => (width >= 880 ? 12 : width >= 560 ? 6 : 1);
