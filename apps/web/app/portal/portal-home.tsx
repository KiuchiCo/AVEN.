'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import { usePortalApi } from './portal-frame';

type Space = { id: string; name: string; projectName: string; workspaceName: string };

/** The client spaces this person was invited to. */
export function PortalHome() {
  const t = useT();
  const { call } = usePortalApi();
  const [spaces, setSpaces] = useState<Space[] | null>(null);
  useEffect(() => {
    let live = true;
    call<Space[]>('/portal/spaces').then((found) => { if (live) setSpaces(found); }, () => { if (live) setSpaces([]); });
    return () => { live = false; };
  }, [call]);
  return <section className="portal__card">
    <h1>{t('po.mine')}</h1>
    {spaces === null ? <p role="status">{t('dc.loading')}</p> : spaces.length === 0 ? <p>{t('po.noneYet')}</p> : <ul className="portal__list">{spaces.map((space) => <li key={space.id}><Link href={`/portal/${space.id}`}><strong>{space.name}</strong><small>{space.workspaceName} · {space.projectName}</small></Link></li>)}</ul>}
  </section>;
}
