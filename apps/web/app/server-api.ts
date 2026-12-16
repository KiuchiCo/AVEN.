import { isIP } from 'node:net';

/**
 * Calls the web server makes to the API for a visitor (sign-in bootstrap, shared links, website choices).
 * Without the visitor's address every such call reaches the API as the web server, so the API's per-address limits would count all visitors
 * together: one person guessing share links could lock every share link out, and busy hours would refuse sign-ins.
 * API_INTERNAL_URL (server only, e.g. http://api:4000/api/v1) lets these calls go straight to the API, which trusts the forwarded address
 * from the web server under TRUST_PROXY; see docs/security/HARDENING.md. Without it the public address is used, as before.
 */
export const serverApiBase = () => (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/$/, '');

/**
 * The visitor's address as the one proxy in front of the web app recorded it: the LAST entry, the same one-hop rule the API applies with
 * TRUST_PROXY=1. Entries further left were sent by the client and can say anything. (Next only fills the header in when it is missing.)
 * Null when there is none or it is not an address.
 */
export function visitorAddress(forwardedFor: string | null | undefined): string | null {
  const last = forwardedFor?.split(',').at(-1)?.trim();
  return last && isIP(last) ? last : null;
}

/** The header that passes the visitor's address on to the API. Callers give it `(await headers()).get('x-forwarded-for')`. */
export function visitorHeader(forwardedFor: string | null | undefined): Record<string, string> {
  const address = visitorAddress(forwardedFor);
  return address ? { 'X-Forwarded-For': address } : {};
}
