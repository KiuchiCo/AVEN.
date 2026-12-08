import { requireId } from '../../shared/require-id';
import { PortalSpace } from './portal-space';

export default async function PortalSpacePage({ params }: { params: Promise<{ spaceId: string }> }) {
  const { spaceId } = await params;
  return <PortalSpace spaceId={requireId(spaceId)} />;
}
