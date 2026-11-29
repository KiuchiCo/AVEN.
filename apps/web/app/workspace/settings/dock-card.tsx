'use client';

import { useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { dockPositions, useDock, type DockPosition } from '../dock';

const names: Record<DockPosition, Key> = { bottom: 'set.dock.bottom', left: 'set.dock.left', right: 'set.dock.right' };

/** Where the navigation dock sits. The workspace moves at once; the choice is saved on the account, so other devices follow. */
export function DockCard() {
  const t = useT();
  const { position, setPosition } = useDock();
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  async function choose(next: DockPosition) {
    setStatus(null);
    try { await setPosition(next); setStatus({ tone: 'ok', text: t('set.dock.saved') }); }
    catch { setStatus({ tone: 'error', text: t('set.dock.failed') }); }
  }
  return <div className="workspace-settings-card dock-card">
    <div><h2>{t('set.dock.title')}</h2><p>{t('set.dock.hint')}</p></div>
    <fieldset className="dock-choices">
      <legend className="visually-hidden">{t('set.dock.title')}</legend>
      {dockPositions.map((value) => <label key={value} className={`dock-choice${position === value ? ' is-selected' : ''}`}>
        <input type="radio" name="dock-position" value={value} checked={position === value} onChange={() => void choose(value)} />
        <span className="dock-choice__preview" data-position={value} aria-hidden="true"><i /><b><em /><em /><em /><em /></b></span>
        <span className="dock-choice__name">{t(names[value])}{value === 'bottom' && <small>{t('set.dock.default')}</small>}</span>
      </label>)}
    </fieldset>
    {status && <p className={`workspace-settings-status${status.tone === 'error' ? ' is-error' : ''}`} role={status.tone === 'error' ? 'alert' : 'status'}>{status.text}</p>}
  </div>;
}
