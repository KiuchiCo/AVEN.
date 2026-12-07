import { en, type Dictionary, type Key } from './en.ts';

/* Plain module (no 'use client'), so server pages such as shared documents and invitations can translate too. */
export const languages = [{ code: 'en', name: 'English' }, { code: 'es', name: 'Español' }, { code: 'fr', name: 'Français' }, { code: 'de', name: 'Deutsch' }] as const;
export type LanguageCode = (typeof languages)[number]['code'];

export const isLanguage = (value: unknown): value is LanguageCode => languages.some((language) => language.code === value);

/**
 * English is always here (it is the fallback for any missing phrase). The other languages are big (about 200 KB each), so the browser loads only the one it needs,
 * on demand (`loadLanguage`); the server and tests have all of them at once so a page renders in the right language without waiting.
 * The `typeof window` test becomes `false` in the browser build, which drops the server-only import from the browser's code.
 */
const dictionaries: Partial<Record<LanguageCode, Dictionary>> = { en };
// eslint-disable-next-line @typescript-eslint/no-require-imports -- a synchronous, server-only import that the browser build removes (an `import()` would make every page wait)
if (typeof window === 'undefined' && typeof require === 'function') Object.assign(dictionaries, (require('./other-languages.ts') as typeof import('./other-languages.ts')).otherLanguages);

const loaders: Record<'de' | 'es' | 'fr', () => Promise<Dictionary>> = {
  de: () => import('./de.ts').then((module) => module.de),
  es: () => import('./es.ts').then((module) => module.es),
  fr: () => import('./fr.ts').then((module) => module.fr),
};
const pending = new Map<string, Promise<void>>();
/** An already-finished promise that React's `use` recognises as finished (it reads `status`), so waiting on it never suspends. */
const done: Promise<void> = Object.assign(Promise.resolve(), { status: 'fulfilled', value: undefined });
/** True when this language's phrases are available now (always for English and for a language that is not supported). */
export const isLoaded = (language: string | null | undefined) => !isLanguage(language) || language in dictionaries;
/** Makes sure a language's phrases are available. Resolves at once for English and for anything already loaded; the browser fetches just that language's file. */
export function loadLanguage(language: string | null | undefined): Promise<void> {
  if (!isLanguage(language) || language in dictionaries || language === 'en') return done;
  let promise = pending.get(language);
  if (!promise) { promise = loaders[language]().then((dictionary) => { dictionaries[language] = dictionary; }); pending.set(language, promise); }
  return promise;
}

/** Looks a phrase up in the person's language (English when missing) and fills in {placeholders}. */
export function translate(language: string | null | undefined, key: Key, values: Record<string, string | number> = {}): string {
  const dictionary = (isLanguage(language) ? dictionaries[language] : undefined) ?? en;
  return (dictionary[key] ?? en[key]).replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}


/** The first supported language in an Accept-Language header ("de-CH,de;q=0.9,en;q=0.8" → "de"), else English. */
export function pickLanguage(header: string | null | undefined): LanguageCode {
  const ranked = (header ?? '').split(',').map((part) => { const [tag, ...params] = part.trim().split(';'); const q = params.find((p) => p.trim().startsWith('q=')); return { code: tag.trim().slice(0, 2).toLowerCase(), q: q ? Number(q.trim().slice(2)) || 0 : 1 }; }).filter((entry) => entry.code && entry.q > 0).sort((a, b) => b.q - a.q);
  return ranked.find((entry) => isLanguage(entry.code))?.code as LanguageCode | undefined ?? 'en';
}

let active: LanguageCode = 'en';
/** The signed-in person's language, for messages built outside React (API helpers). Set by LanguageProvider. */
export const setActiveLanguage = (language: string | null | undefined) => { active = isLanguage(language) ? language : 'en'; };
export const activeLanguage = () => active;
