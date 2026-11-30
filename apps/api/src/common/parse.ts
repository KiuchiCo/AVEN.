import { BadRequestException } from '@nestjs/common';

/**
 * Small request-body checks shared by the intelligence systems (graph, memory, pulse, scheduling…). Nothing from a request is trusted:
 * each helper returns a clean value or throws a 400 that says what to fix.
 */
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (message: string): never => { throw new BadRequestException(message); };

export function body(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : bad('A JSON object is required.');
}

export function onlyKeys(input: Record<string, unknown>, allowed: readonly string[]) {
  const extra = Object.keys(input).find((key) => !allowed.includes(key));
  if (extra) bad(`Unknown field “${extra}”.`);
}

export function text(value: unknown, label: string, max: number, required = true): string | undefined {
  if (value === undefined || value === null || value === '') return required ? bad(`${label} is required.`) : undefined;
  if (typeof value !== 'string') return bad(`${label} must be text.`);
  const clean = value.trim();
  if (required && !clean) return bad(`${label} is required.`);
  if (clean.length > max) return bad(`${label} can be at most ${max} characters.`);
  return clean || undefined;
}

export function id(value: unknown, label: string, required = true): string | undefined {
  if (value === undefined || value === null || value === '') return required ? bad(`${label} is required.`) : undefined;
  return typeof value === 'string' && uuidPattern.test(value) ? value.toLowerCase() : bad(`${label} must be an id.`);
}

export function pick<T extends string>(value: unknown, allowed: readonly T[], label: string, fallback?: T): T {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback;
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : bad(`${label} must be one of ${allowed.join(', ')}.`);
}

export function int(value: unknown, label: string, min: number, max: number, fallback?: number): number {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback;
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : bad(`${label} must be a whole number from ${min} to ${max}.`);
}

export function bool(value: unknown, label: string, fallback?: boolean): boolean {
  if (value === undefined && fallback !== undefined) return fallback;
  return typeof value === 'boolean' ? value : bad(`${label} must be true or false.`);
}

export function date(value: unknown, label: string, required = false): Date | null {
  if (value === undefined || value === null || value === '') return required ? bad(`${label} is required.`) : null;
  const parsed = typeof value === 'string' ? new Date(value) : null;
  return parsed && Number.isFinite(parsed.getTime()) ? parsed : bad(`${label} must be an ISO 8601 date.`);
}

export function list<T>(value: unknown, label: string, max: number, each: (item: unknown, index: number) => T): T[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > max) return bad(`${label} must be a list of at most ${max} items.`);
  return value.map(each);
}
