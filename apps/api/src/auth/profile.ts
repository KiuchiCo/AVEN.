import { BadRequestException } from '@nestjs/common';

export const dashboardWidgets = ['stats', 'nextUp', 'projects', 'events', 'documents', 'activity', 'insights'] as const;

export const profileSelect = { id: true, email: true, displayName: true, notifyTeamActivity: true, notifyTaskUpdates: true, dashboardHiddenWidgets: true, emailNotifications: true, timeZone: true, language: true, dockPosition: true, motionLevel: true } as const;

export type ProfileUpdate = { displayName?: string; notifyTeamActivity?: boolean; notifyTaskUpdates?: boolean; dashboardHiddenWidgets?: string[]; emailNotifications?: boolean; timeZone?: string | null; language?: Language | null; dockPosition?: DockPosition | null; motionLevel?: MotionLevel | null };

/** Interface languages. The web app ships a dictionary for each. */
export const languages = ['en', 'es', 'fr', 'de'] as const;
export type Language = (typeof languages)[number];

/** Where the navigation dock sits. Null (or bottom) is the default. */
export const dockPositions = ['bottom', 'left', 'right'] as const;
export type DockPosition = (typeof dockPositions)[number];

/** How much the workspace moves. Null (or full) is the default. */
export const motionLevels = ['full', 'balanced', 'minimal'] as const;
export type MotionLevel = (typeof motionLevels)[number];

/** True for a real IANA time zone such as "Australia/Sydney" or "UTC". */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 64) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}

/** Validates a profile PATCH body. Unknown fields are rejected so typos never silently do nothing. */
export function parseProfileUpdate(input: unknown): ProfileUpdate {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('A JSON object is required.');
  const body = input as Record<string, unknown>;
  const allowed = ['displayName', 'notifyTeamActivity', 'notifyTaskUpdates', 'dashboardHiddenWidgets', 'emailNotifications', 'timeZone', 'language', 'dockPosition', 'motionLevel'];
  const unknown = Object.keys(body).find((key) => !allowed.includes(key));
  if (unknown) throw new BadRequestException(`Unknown setting “${unknown}”.`);

  const update: ProfileUpdate = {};
  if ('displayName' in body) {
    const name = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    if (!name || name.length > 120) throw new BadRequestException('Display name must be between 1 and 120 characters.');
    update.displayName = name;
  }
  for (const key of ['notifyTeamActivity', 'notifyTaskUpdates', 'emailNotifications'] as const) {
    if (key in body) {
      if (typeof body[key] !== 'boolean') throw new BadRequestException(`${key} must be true or false.`);
      update[key] = body[key];
    }
  }
  if ('timeZone' in body) {
    if (body.timeZone !== null && !isTimeZone(body.timeZone)) throw new BadRequestException('Choose a valid time zone, for example Australia/Sydney.');
    update.timeZone = body.timeZone as string | null;
  }
  if ('language' in body) {
    if (body.language !== null && !(languages as readonly unknown[]).includes(body.language)) throw new BadRequestException(`Choose a supported language: ${languages.join(', ')}.`);
    update.language = body.language as Language | null;
  }
  if ('dockPosition' in body) {
    if (body.dockPosition !== null && !(dockPositions as readonly unknown[]).includes(body.dockPosition)) throw new BadRequestException(`Choose a dock position: ${dockPositions.join(', ')}.`);
    update.dockPosition = body.dockPosition === 'bottom' ? null : body.dockPosition as DockPosition | null;
  }
  if ('motionLevel' in body) {
    if (body.motionLevel !== null && !(motionLevels as readonly unknown[]).includes(body.motionLevel)) throw new BadRequestException(`Choose a motion level: ${motionLevels.join(', ')}.`);
    update.motionLevel = body.motionLevel === 'full' ? null : body.motionLevel as MotionLevel | null;
  }
  if ('dashboardHiddenWidgets' in body) {
    const value = body.dashboardHiddenWidgets;
    if (!Array.isArray(value) || value.some((id) => !(dashboardWidgets as readonly string[]).includes(id as string))) throw new BadRequestException('dashboardHiddenWidgets must list known dashboard widgets.');
    update.dashboardHiddenWidgets = [...new Set(value as string[])];
  }
  if (!Object.keys(update).length) throw new BadRequestException('Provide at least one setting to change.');
  return update;
}
