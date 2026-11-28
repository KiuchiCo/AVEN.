import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { contentSecurityPolicy } from './csp';

// The website (/, /pricing, /features/…) is public; the app and client spaces are behind sign-in.
const isProtectedRoute = createRouteMatcher(['/workspace(.*)', '/portal(.*)']);
/** The iPhone and iPad app loads the site's bare address and should open the app, not the website (it adds this to its user agent). */
const nativeShell = (request: NextRequest) => request.nextUrl.pathname === '/' && /\bAVEN-iOS\b/.test(request.headers.get('user-agent') ?? '');

/** The request carries the policy and the nonce on to the page, so Next and Clerk put the nonce on the scripts they write. */
function withPolicy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', policy); headers.set('x-nonce', nonce);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}

const clerkProxy = clerkMiddleware(async (auth, request) => {
  if (isProtectedRoute(request)) {
    await auth.protect();
  }
  return withPolicy(request);
});

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (nativeShell(request)) return NextResponse.redirect(new URL('/workspace', request.url));
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    return withPolicy(request);
  }
  return clerkProxy(request, event);
}

export const config = {
  matcher: ['/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|png|jpg|jpeg|gif|svg|ico|woff2?)).*)', '/(api|trpc)(.*)'],
};
