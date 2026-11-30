import { BadRequestException, ConflictException } from '@nestjs/common';

/** The statuses a status property offers until someone changes them (the list every database used before statuses could be edited). */
export const DEFAULT_STATUSES = ['Planning', 'In progress', 'On track', 'At risk', 'Completed'] as const;
export const statusLimits = { options: 20, name: 40 } as const;

/** A status list: 1 to 20 names, each 1 to 40 characters, no two the same (ignoring case). Order is kept: it is the board's column order. */
export function parseStatusOptions(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > statusLimits.options) throw new BadRequestException(`A status property needs between 1 and ${statusLimits.options} statuses.`);
  const names = value.map((item) => (typeof item === 'string' ? item.trim() : ''));
  if (names.some((name) => !name || name.length > statusLimits.name)) throw new BadRequestException(`Each status needs a name of 1 to ${statusLimits.name} characters.`);
  if (new Set(names.map((name) => name.toLocaleLowerCase())).size !== names.length) throw new BadRequestException('Two statuses can’t have the same name.');
  return names;
}

export type StatusChange = { options: string[]; moves: Array<[from: string, to: string]> };

/**
 * Works out how records move when a status list changes. `renames` keeps a status's records under its new name; a status that is
 * removed while records still use it needs a `replacements` entry naming the status they move to, otherwise nothing changes and the
 * answer says how many records are affected, so a status can never be deleted in a way that silently loses what records said.
 */
export function planStatusChange(previous: readonly string[], input: { options: unknown; renames?: unknown; replacements?: unknown }, usage: ReadonlyMap<string, number>): StatusChange {
  const options = parseStatusOptions(input.options);
  const renames = stringMap(input.renames, 'renames'); const replacements = stringMap(input.replacements, 'replacements');
  const moves: Array<[string, string]> = [];
  for (const [from, to] of Object.entries(renames)) {
    if (!previous.includes(from)) throw new BadRequestException(`“${from}” isn’t one of this property’s statuses.`);
    if (!options.includes(to)) throw new BadRequestException(`“${from}” is renamed to “${to}”, which isn’t in the new list.`);
    if (from !== to) moves.push([from, to]);
  }
  const removed = previous.filter((name) => !options.includes(name) && !(name in renames));
  const stranded: string[] = [];
  for (const name of removed) {
    const count = usage.get(name) ?? 0;
    if (!count) continue;
    const to = replacements[name];
    if (to === undefined) { stranded.push(`“${name}” (${count} record${count === 1 ? '' : 's'})`); continue; }
    if (!options.includes(to)) throw new BadRequestException(`Records with “${name}” can only move to a status in the new list.`);
    moves.push([name, to]);
  }
  if (stranded.length) throw new ConflictException(`Choose where the records go before removing ${stranded.join(', ')}.`);
  return { options, moves };
}

function stringMap(value: unknown, label: string): Record<string, string> {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException(`${label} must be an object.`);
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > statusLimits.options || entries.some(([, to]) => typeof to !== 'string')) throw new BadRequestException(`${label} is invalid.`);
  return Object.fromEntries(entries.map(([from, to]) => [from, (to as string).trim()]));
}
