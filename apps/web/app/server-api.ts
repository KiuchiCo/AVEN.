import { isIP } from 'node:net';

/**
 * Calls the web server makes to the API for a visitor (sign-in bootstrap, shared links, website choices).
 * Without the visitor's address every such call reaches the API as the web server, so the API's per-address limits would count all visitors
 * together: one person guessing share links could lock every share link out, and busy hours would refuse sign-ins.
 * API_INTERNAL_URL (server only, e.g. http://api:4000/api/v1) lets these calls go straight to the API, which trusts the forwarded address
 * from the web server under TRUST_PROXY; see docs/security/HARDENING.md. Without it the public address is used, as before.
 */
export const serverApiBase = () => (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/$/, '');

/** The visitor's address as the proxy in front of the web app wrote it (the first entry), or null when there is none or it is not an address. */
export function visitorAddress(forwardedFor: string | null | undefined): string | null {
  const first = forwardedFor?.split(',')[0]?.trim();
  return first && isIP(first) ? first : null;
}

/** The header that passes the visitor's address on to the API. Callers give it `(await headers()).get('x-forwarded-for')`. */
export function visitorHeader(forwardedFor: string | null | undefined): Record<string, string> {
  const address = visitorAddress(forwardedFor);
  return address ? { 'X-Forwarded-For': address } : {};
}
