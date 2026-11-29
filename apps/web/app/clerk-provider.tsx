import { ClerkProvider } from '@clerk/nextjs';
import { deDE, esES, frFR } from '@clerk/localizations';
import { headers } from 'next/headers';
import { requestLanguage } from './i18n/request-language';

/** Clerk's own wording for AVEN's languages; English is Clerk's default. */
const clerkLocales = { de: deDE, es: esES, fr: frFR } as const;

/**
 * Clerk in the browser, for the screens that sign in or call the API as the person (app, client spaces, invites, sign-in).
 * The public website only asks the server whether someone is signed in, so it skips Clerk's ~1 MB of browser scripts.
 */
export async function WithClerk({ children }: Readonly<{ children: React.ReactNode }>) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!publishableKey) return children;
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const language = await requestLanguage();
  return <ClerkProvider publishableKey={publishableKey} nonce={nonce} localization={language === 'en' ? undefined : clerkLocales[language]}>{children}</ClerkProvider>;
}
