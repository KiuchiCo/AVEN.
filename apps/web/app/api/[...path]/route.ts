import { NextResponse } from 'next/server';

/** Any /api address this app does not define answers with JSON, never the HTML not-found page. */
const notFound = () => NextResponse.json({ statusCode: 404, error: 'Not Found', message: 'This address does not exist.' }, { status: 404 });
export { notFound as GET, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE, notFound as HEAD, notFound as OPTIONS };
