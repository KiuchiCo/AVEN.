import { PortalInvite } from './portal-invite';

export default async function PortalInvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams;
  return <PortalInvite token={token} />;
}
