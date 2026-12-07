'use client';

import { Suspense, createContext, use, useCallback, useContext, useEffect, type ReactNode } from 'react';
import { isLanguage, loadLanguage, setActiveLanguage, translate } from './core';
import type { Key } from './en';
export { languages, isLanguage, translate, pickLanguage, loadLanguage, type LanguageCode } from './core';

const LanguageContext = createContext<string | null>(null);
/**
 * The browser only has English until a language is asked for. A page that was rendered on the server in German is already complete; hydration simply waits (the page stays
 * as the server drew it) until German's phrases arrive, so there is no flash of English and no mismatch. The server and tests already have every language.
 */
export function LanguageProvider({ language, children }: { language: string | null | undefined; children: ReactNode }) {
  return <Suspense fallback={null}><Gate language={language}>{children}</Gate></Suspense>;
}

/** Waits for the language, and has no state of its own: a component that waits and also has hooks can fail when React replays it. */
function Gate({ language, children }: { language: string | null | undefined; children: ReactNode }) {
  use(loadLanguage(language));
  return <Provider language={language}>{children}</Provider>;
}

function Provider({ language, children }: { language: string | null | undefined; children: ReactNode }) {
  // Screen readers and the browser's spell checker use this.
  setActiveLanguage(language);
  useEffect(() => {
    document.documentElement.lang = isLanguage(language) ? language : 'en';
    // Remembered on this device so sign-in pages and Clerk's screens use it too (they render before the account is known).
    if (isLanguage(language)) document.cookie = `aven-lang=${language}; path=/; max-age=31536000; samesite=lax`;
  }, [language]);
  return <LanguageContext.Provider value={language ?? null}>{children}</LanguageContext.Provider>;
}

/** `const t = useT(); t('nav.home')` */
export function useT() {
  const language = useContext(LanguageContext);
  return useCallback((key: Key, values?: Record<string, string | number>) => translate(language, key, values), [language]);
}
