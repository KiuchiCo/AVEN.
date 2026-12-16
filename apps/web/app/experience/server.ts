import { auth } from '@clerk/nextjs/server';
import { cookies, headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { cache } from 'react';
import { serverApiBase, visitorHeader } from '../server-api';
import { parseCookie, previewCookie, visitorCookie, hasChoices, type Resolved, type Selection } from './shared';

async function post(path: string, body: unknown, token?: string): Promise<Resolved | null> {
  const response = await fetch(`${serverApiBase()}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...visitorHeader((await headers()).get('x-forwarded-for')) }, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(1500) });
  return response.ok ? await response.json() as Resolved : null;
}

const signedInToken = cache(async () => {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return null;
  try { const { userId, getToken } = await auth(); return userId ? await getToken() : null; } catch { return null; }
});

/** Whose choices this page is being shown for: an audience being previewed, else the account's profile (asked for by the API), else this browser's. */
export const visitorChoices = cache(async () => {
  const jar = await cookies();
  return { preview: parseCookie(jar.get(previewCookie)?.value), own: parseCookie(jar.get(visitorCookie)?.value) };
});

/**
 * The adapted version of a public page, or null for the ordinary page. With no choices nothing is asked of the API, so search engines and
 * first-time visitors get exactly the page as written; if the API is down, everyone does.
 */
export async function getExperience(slots: string[], feature?: string): Promise<(Resolved & { previewing: boolean }) | null> {
  if (!serverApiBase()) return null;
  try {
    const { preview, own } = await visitorChoices();
    const visitor = async (profile: Selection | null) => (profile && hasChoices(profile) ? post('/public/experience/resolve', { profile, slots, feature }) : null);
    let found = await visitor(preview);
    if (found) return { ...found, previewing: true };
    const token = await signedInToken();
    if (token) found = await post('/experience/resolve', { slots, feature }, token);
    if (!found?.config.personalised) found = await visitor(own);
    return found?.config.personalised ? { ...found, previewing: false } : null;
  } catch (error) { unstable_rethrow(error); return null; }
}
