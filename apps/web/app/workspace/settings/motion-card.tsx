'use client';

import { useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { motionLevels, type MotionLevel } from '../motion/core';
import { useMotionPreference, useReducedMotion } from '../motion/use-motion';

const names: Record<MotionLevel, [Key, Key]> = { full: ['set.motion.full', 'set.motion.fullHint'], balanced: ['set.motion.balanced', 'set.motion.balancedHint'], minimal: ['set.motion.minimal', 'set.motion.minimalHint'] };

/** How much the workspace moves. Applied at once and saved on the account. */
export function MotionCard() {
  const t = useT();
  const { saved, setLevel } = useMotionPreference();
  const reduced = useReducedMotion();
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  async function choose(next: MotionLevel) {
    setStatus(null);
    try { await setLevel(next); setStatus({ tone: 'ok', text: t('set.motion.saved') }); }
    catch { setStatus({ tone: 'error', text: t('set.motion.failed') }); }
  }
  return <div className="workspace-settings-card">
    <div><h2>{t('set.motion.title')}</h2><p>{t('set.motion.hint')}</p>{reduced && <p className="workspace-settings-note">{t('set.motion.reduced')}</p>}</div>
    <fieldset className="dock-choices">
      <legend className="visually-hidden">{t('set.motion.title')}</legend>
      {motionLevels.map((value) => <label key={value} className={`dock-choice mo-press${saved === value ? ' is-selected' : ''}`}>
        <input type="radio" name="motion-level" value={value} checked={saved === value} onChange={() => void choose(value)} />
        <span className="dock-choice__name">{t(names[value][0])}</span>
        <small>{t(names[value][1])}</small>
      </label>)}
    </fieldset>
    {status && <p className={`workspace-settings-status${status.tone === 'error' ? ' is-error' : ''}`} role={status.tone === 'error' ? 'alert' : 'status'}>{status.text}</p>}
  </div>;
}
