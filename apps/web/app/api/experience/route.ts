import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { sameOrigin } from '../same-origin';
import { serverApiBase, visitorHeader } from '../../server-api';

/**
 * Saves choices made on the public website to the signed-in account. The website has no sign-in scripts of its own, so the server adds the
 * token. Only same-origin JSON is accepted; the API checks every field.
 */
export async function PUT(request: Request) {
  if (!sameOrigin(request) || !request.headers.get('content-type')?.startsWith('application/json')) return NextResponse.json({ message: 'Not allowed.' }, { status: 403 });
  const { userId, getToken } = await auth();
  const token = userId ? await getToken() : null;
  if (!token) return NextResponse.json({ message: 'Sign in to save this to your account.' }, { status: 401 });
  const response = await fetch(`${serverApiBase()}/experience/profile`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...visitorHeader(request.headers.get('x-forwarded-for')) }, body: await request.text(), cache: 'no-store' });
  return NextResponse.json(await response.json().catch(() => ({})), { status: response.status });
}
