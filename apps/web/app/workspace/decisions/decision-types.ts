/** Shapes returned by /workspaces/:id/decisions (apps/api/src/decisions). */
export type DecisionStatus = 'PROPOSED' | 'ACTIVE' | 'SUPERSEDED' | 'RETIRED';
export type DecisionKind = 'DECISION' | 'COMMITMENT';
export type Relation = 'DECIDES' | 'DEPENDS_ON' | 'IMPLEMENTED_BY' | 'SUPERSEDES' | 'EVIDENCE_FOR';
export type TargetType = 'TASK' | 'PROJECT' | 'DOCUMENT' | 'EVENT' | 'DECISION';
export type Target = { type: TargetType; id: string; title: string; href: string };
export type DecisionSummary = {
  id: string; kind: DecisionKind; title: string; details: string; status: DecisionStatus; updatedAt: string;
  owner: { id: string; displayName: string } | null; _count?: { links: number; impacts: number };
};
export type Decision = DecisionSummary & {
  rationale: string | null; decidedBy: string | null; decidedOn: string | null; reviewOn: string | null; ownerId: string | null;
  sourceLabel: string | null; source: Target | null; createdAt: string; createdBy: { displayName: string };
  supersededBy: { id: string; title: string } | null; supersedes: { id: string; title: string }[];
  links: { id: string; relation: Relation; note: string | null; target: Target }[];
  impacts: { id: string; basis: 'LINK' | 'INDIRECT'; reason: string; state: 'OPEN' | 'DEFERRED'; createdAt: string; target: Target }[];
  revisions: { id: string; createdAt: string; changes: Record<string, { from: string; to: string }>; actor: { displayName: string } }[];
  inbound: { relation: Relation; decision: { id: string; title: string; status: DecisionStatus } }[];
};
export const statuses: DecisionStatus[] = ['PROPOSED', 'ACTIVE', 'SUPERSEDED', 'RETIRED'];
export const relations: Relation[] = ['DECIDES', 'DEPENDS_ON', 'IMPLEMENTED_BY', 'EVIDENCE_FOR'];
export const statusTone = { PROPOSED: 'amber', ACTIVE: 'green', SUPERSEDED: 'neutral', RETIRED: 'neutral' } as const;
/** Workspace search result types that a decision can link to. */
export const searchTypes: Record<string, TargetType> = { Task: 'TASK', Project: 'PROJECT', Document: 'DOCUMENT', Event: 'EVENT', Decision: 'DECISION', Commitment: 'DECISION' };
