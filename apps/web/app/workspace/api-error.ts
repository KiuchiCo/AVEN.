import { en } from '../i18n/en.ts';
import { activeLanguage, translate } from '../i18n/core.ts';

export type ApiErrorBody = { message?: string; code?: string; params?: Record<string, string | number | boolean> } | null | undefined;

const has = (key: string) => key in en;
const say = (language: string | null | undefined, key: string, values: Record<string, string | number> = {}) => translate(language, key as never, values);
/** A word from the dictionary when there is one (err.<group>.<name>), else the server's own English word. */
const word = (language: string | null | undefined, group: string, name: string | number | boolean | undefined) => (name !== undefined && has(`err.${group}.${name}`) ? say(language, `err.${group}.${name}`) : String(name ?? ''));

/**
 * The text for a failed API call. The server sends an English `message` and, for the most common refusals, a stable `code` with `params`.
 * A known code is shown in the person's language; an unknown or missing code (or a missing translation) shows the English message, so nothing is ever blank.
 */
export function apiErrorText(language: string | null | undefined, body: ApiErrorBody, status?: number, orElse?: string): string {
  const fallback = body?.message ?? orElse ?? `HTTP ${status ?? 'error'}`;
  const code = body?.code;
  const p = body?.params ?? {};
  if (!code) return fallback;
  switch (code) {
    case 'plan_limit': {
      const limit = Number(p.limit ?? 0);
      const what = word(language, limit === 1 ? 'res1' : 'res', p.resource);
      const text = say(language, limit === 0 ? 'err.plan_limit_zero' : 'err.plan_limit', { plan: String(p.plan ?? ''), limit, what });
      return p.guestsFree ? `${text} ${say(language, 'err.guests_free')}` : text;
    }
    case 'plan_feature': {
      const upgrade = String(p.upgrade ?? '');
      const values = { plan: String(p.plan ?? ''), what: word(language, 'feature', p.feature), upgrade: upgrade.split(' and ').join(` ${say(language, 'err.and')} `) };
      return say(language, upgrade ? 'err.plan_feature_only' : 'err.plan_feature', values);
    }
    case 'not_found_thing': return say(language, 'err.not_found_thing', { thing: word(language, 'thing', p.thing) });
    case 'length_between': case 'required': case 'invalid': return has(`err.${code}`) ? say(language, `err.${code}`, { ...p as Record<string, string | number>, label: has(`err.field.${String(p.label).toLowerCase()}`) ? say(language, `err.field.${String(p.label).toLowerCase()}`) : String(p.label ?? '') }) : fallback;
    default: return has(`err.${code}`) ? say(language, `err.${code}`, { ...p as Record<string, string | number>, ...(typeof p.thing === 'string' ? { thing: word(language, 'thing', p.thing) } : {}), ...(typeof p.part === 'string' ? { part: word(language, 'part', p.part) } : {}) }) : fallback;
  }
}

/** For screens that have their own wording when the server sent no message: the same as before when there is no code, the translated text when there is. */
export const apiMessage = (body: ApiErrorBody, orElse: string): string => apiErrorText(activeLanguage(), body, undefined, orElse);
