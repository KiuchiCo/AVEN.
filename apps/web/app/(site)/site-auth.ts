import { auth } from '@clerk/nextjs/server';

/** Whether the visitor is signed in, so the website can offer "Open AVEN." instead of "Sign in". Never throws: without Clerk configured, nobody is. */
export async function isSignedIn(): Promise<boolean> {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return false;
  try { return Boolean((await auth()).userId); } catch { return false; }
}
