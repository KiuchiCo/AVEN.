import type { ReactNode } from 'react';
import { requireId } from '../../../shared/require-id';

export default async function DocumentLayout({ children, params }: { children: ReactNode; params: Promise<{ documentId: string }> }) {
  requireId((await params).documentId);
  return children;
}
