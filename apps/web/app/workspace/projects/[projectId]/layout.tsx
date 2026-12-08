import type { ReactNode } from 'react';
import { requireId } from '../../../shared/require-id';
import ProjectShell from './project-shell';

export default async function ProjectLayout({ children, params }: { children: ReactNode; params: Promise<{ projectId: string }> }) {
  requireId((await params).projectId);
  return <ProjectShell>{children}</ProjectShell>;
}
