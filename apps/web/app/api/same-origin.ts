/** True only when the browser says the request comes from this site. Cookie-setting and token-forwarding routes use it so another site cannot post to them (CSRF). */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).host === request.headers.get('host'); } catch { return false; }
}
