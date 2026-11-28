'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import { usePortalApi } from '../portal-frame';

type Invitation = { spaceId: string; spaceName: string; workspaceName: string; email: string; expiresAt: string; accepted: boolean };

/** Accepting an invitation to a client space. It joins that space only, never the workspace. */
export function PortalInvite({ token }: { token: string }) {
  const t = useT();
  const router = useRouter();
  const { call, raw } = usePortalApi();
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    // A first-time visitor has no AVEN account record yet; setting it up is what every sign-in does.
    raw('/session/bootstrap', { method: 'POST', body: {} }).catch(() => undefined)
      .then(() => call<Invitation>(`/portal/invites/${encodeURIComponent(token)}`))
      .then((found) => { if (live) setInvite(found); }, (reason: unknown) => { if (live) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => { live = false; };
  }, [call, raw, token]);
  async function accept() {
    setBusy(true); setError('');
    try { const { spaceId } = await call<{ spaceId: string }>(`/portal/invites/${encodeURIComponent(token)}/accept`, { method: 'POST', body: {} }); router.replace(`/portal/${spaceId}`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); setBusy(false); }
  }
  return <section className="portal__card" aria-live="polite">
    {invite ? <>
      <p className="workspace-eyebrow">{invite.workspaceName}</p>
      <h1>{t('po.inviteTitle', { name: invite.spaceName })}</h1>
      <p>{t('po.inviteText', { email: invite.email })}</p>
      {error ? <p className="invite-error" role="alert">{error}</p> : null}
      <button type="button" className="invite-primary" disabled={busy} onClick={() => void accept()}>{invite.accepted ? t('po.open') : t('po.accept')}</button>
    </> : error ? <><h1>{t('inv.unavailable')}</h1><p role="alert">{error}</p></> : <p role="status">{t('inv.checking')}</p>}
  </section>;
}
