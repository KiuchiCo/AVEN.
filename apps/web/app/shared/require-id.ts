import { notFound } from 'next/navigation';

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An address whose id is not even shaped like one can only be a wrong link: answer 404 with the shared page instead of loading a screen that will fail. */
export function requireId(id: string): string {
  if (!idPattern.test(id)) notFound();
  return id;
}
