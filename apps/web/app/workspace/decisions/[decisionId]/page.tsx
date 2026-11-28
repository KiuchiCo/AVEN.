import { DecisionDetail } from '../decision-detail';

export default async function DecisionPage({ params }: { params: Promise<{ decisionId: string }> }) {
  return <DecisionDetail decisionId={(await params).decisionId} />;
}
