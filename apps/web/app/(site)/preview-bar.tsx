'use client';

import { useRouter } from 'next/navigation';
import { cookieFor, previewCookie } from '../experience/shared';
import '../experience/experience.css';

/** Shown while an audience is being previewed, so nobody mistakes it for their own page. */
export function PreviewBar() {
  const router = useRouter();
  return <div className="xp-preview-bar" role="status">You are previewing this website as another audience.
    <button type="button" className="xp-link" onClick={() => { document.cookie = cookieFor(previewCookie, null); router.refresh(); }}>Stop previewing</button>
  </div>;
}
