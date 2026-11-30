/** Shapes returned by /workspaces/:id/decisions (apps/api/src/decisions). */
export type DecisionStatus = 'DRAFT' | 'UNDER_REVIEW' | 'APPROVED' | 'ACTIVE' | 'SUPERSEDED' | 'REVERSED' | 'ARCHIVED' | 'PROPOSED' | 'RETIRED';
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
  options: { title: string; pros: string; cons: string; chosen: boolean }[]; risks: { text: string; likelihood: 'LOW' | 'MEDIUM' | 'HIGH'; mitigation: string }[];
  outcome: string | null; outcomeStatus: string | null; outcomeAt: string | null; approvedAt: string | null;
};
/** Which status may follow which (the same rules the server enforces). Superseding has its own button. */
export const lifecycle: Record<DecisionStatus, DecisionStatus[]> = {
  DRAFT: ['UNDER_REVIEW', 'ARCHIVED'], UNDER_REVIEW: ['DRAFT', 'APPROVED', 'ACTIVE', 'ARCHIVED'], PROPOSED: ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'ACTIVE', 'ARCHIVED'],
  APPROVED: ['ACTIVE', 'UNDER_REVIEW', 'ARCHIVED'], ACTIVE: ['REVERSED', 'ARCHIVED', 'UNDER_REVIEW'], REVERSED: ['ARCHIVED'], SUPERSEDED: ['ARCHIVED'], RETIRED: ['UNDER_REVIEW', 'ARCHIVED'], ARCHIVED: ['UNDER_REVIEW'],
};
export const statuses: DecisionStatus[] = ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'ACTIVE', 'SUPERSEDED', 'REVERSED', 'ARCHIVED'];
export const relations: Relation[] = ['DECIDES', 'DEPENDS_ON', 'IMPLEMENTED_BY', 'EVIDENCE_FOR'];
export const statusTone = { DRAFT: 'neutral', UNDER_REVIEW: 'amber', PROPOSED: 'amber', APPROVED: 'blue', ACTIVE: 'green', SUPERSEDED: 'neutral', REVERSED: 'red', RETIRED: 'neutral', ARCHIVED: 'neutral' } as const;
/** Workspace search result types that a decision can link to. */
export const searchTypes: Record<string, TargetType> = { Task: 'TASK', Project: 'PROJECT', Document: 'DOCUMENT', Event: 'EVENT', Decision: 'DECISION', Commitment: 'DECISION' };
