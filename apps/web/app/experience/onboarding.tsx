'use client';

import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import type { Key } from '../i18n/en';
import { apiBase, emptySelection, hasChoices, selectionOf, track, type Entry, type Registry, type Resolved, type Selection } from './shared';
import './experience.css';

const levels = ['beginner', 'intermediate', 'advanced', 'expert'] as const;
const styles = ['simple', 'balanced', 'technical'] as const;
const headings: Key[] = ['exp.who', 'exp.industry', 'exp.goals', 'exp.level', 'exp.interests', 'exp.preview'];
const draftKey = 'aven-experience-draft';

const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((item) => item !== key) : [...list, key]);

function Choices({ entries, chosen, onToggle, legend }: { entries: [string, Entry][]; chosen: string[]; onToggle: (key: string) => void; legend: string }) {
  return <fieldset className="xp-choices"><legend className="xp-hidden">{legend}</legend>
    {entries.map(([key, entry]) => <label key={key} className={chosen.includes(key) ? 'is-on' : ''}><input type="checkbox" checked={chosen.includes(key)} onChange={() => onToggle(key)} />{entry.label}</label>)}
  </fieldset>;
}

/**
 * The six-step dialog. It only collects choices: `onSave` decides where they go (the account, or this browser for a visitor). A native
 * <dialog> keeps focus inside and closes on Escape; choices are kept for this tab until saved, so closing loses nothing.
 */
export function Onboarding({ initial, registry, onSave, onClose, visitor = false }: Readonly<{ initial?: Partial<Selection> | null; registry?: Registry | null; onSave: (choices: Selection, complete: boolean) => Promise<void>; onClose: () => void; visitor?: boolean }>) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [options, setOptions] = useState(registry ?? null);
  const [step, setStep] = useState(0);
  const [value, setValue] = useState<Selection>(() => {
    if (typeof window !== 'undefined') try { const kept = window.sessionStorage.getItem(draftKey); if (kept) return selectionOf(JSON.parse(kept) as Selection); } catch { /* storage unavailable */ }
    return selectionOf(initial ?? emptySelection);
  });
  const [suggested, setSuggested] = useState<Resolved['config']['recommended']>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const done = useRef(false);

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); track('onboarding_started'); }, []);
  useEffect(() => { heading.current?.focus(); }, [step, options]);
  useEffect(() => { try { window.sessionStorage.setItem(draftKey, JSON.stringify(value)); } catch { /* storage unavailable */ } }, [value]);
  useEffect(() => {
    if (options || !apiBase) return;
    fetch(`${apiBase}/public/experience/registry`, { credentials: 'omit' }).then((response) => (response.ok ? response.json() as Promise<Registry> : Promise.reject(new Error()))).then(setOptions).catch(() => setError(t('exp.failed')));
  }, [options, t]);
  useEffect(() => {
    if (step !== 5 || !apiBase) return;
    fetch(`${apiBase}/public/experience/resolve`, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: value, slots: [] }) })
      .then((response) => (response.ok ? response.json() as Promise<Resolved> : null)).then((found) => setSuggested(found?.config.recommended ?? [])).catch(() => undefined);
  }, [step, value]);

  function close() {
    if (!done.current) track('onboarding_abandoned', value.primaryRole);
    done.current = true;
    onClose();
  }

  async function save(complete: boolean) {
    if (!hasChoices(value)) { setError(t('exp.chooseOne')); return; }
    setBusy(true); setError('');
    try {
      await onSave(value, complete);
      done.current = true;
      try { window.sessionStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
      if (complete) track('onboarding_completed', value.primaryRole);
      onClose();
    } catch (reason) { setError(reason instanceof Error && reason.message ? reason.message : t('exp.failed')); setBusy(false); }
  }

  const entries = (kind: keyof Registry) => Object.entries(options?.[kind] ?? {});
  const label = (kind: keyof Registry, keys: (string | null)[]) => keys.map((key) => (key ? options?.[kind][key]?.label : null)).filter(Boolean).join(', ') || t('exp.none');
  const roles = [value.primaryRole, ...value.secondaryRoles].filter((key): key is string => Boolean(key));
  const setRoles = (primary: string | null, all: string[]) => setValue({ ...value, primaryRole: primary, secondaryRoles: all.filter((key) => key !== primary), subcategories: value.subcategories.filter((item) => all.includes(item.split(':')[0])) });
  const toggleRole = (key: string) => { const all = toggle(roles, key); setRoles(value.primaryRole && all.includes(value.primaryRole) ? value.primaryRole : all[0] ?? null, all); };

  return (
    <dialog ref={dialog} className="xp-dialog" aria-labelledby="xp-heading" onClose={close}>
      <div className="xp-top">
        <p>{t('exp.step', { n: step + 1, total: headings.length })}</p>
        <button type="button" className="xp-link" onClick={() => dialog.current?.close()}>{t('exp.close')}</button>
      </div>
      <progress value={step + 1} max={headings.length} aria-label={t('exp.step', { n: step + 1, total: headings.length })} />
      <div className="xp-body">
        <h2 id="xp-heading" ref={heading} tabIndex={-1}>{t(headings[step])}</h2>
        {!options && !error ? <p aria-busy="true">…</p> : null}
        {step === 0 && options ? <>
          <p>{t('exp.whoHint')}</p>
          <Choices legend={t('exp.who')} entries={entries('role').filter(([, entry]) => entry.core)} chosen={roles} onToggle={toggleRole} />
          <details><summary>{t('exp.more')}</summary><Choices legend={t('exp.more')} entries={entries('role').filter(([, entry]) => !entry.core)} chosen={roles} onToggle={toggleRole} /></details>
          {roles.length ? <ul className="xp-roles">{roles.map((key) => <li key={key}>
            <strong>{options.role[key]?.label}</strong>
            {key === value.primaryRole ? <span>{t('exp.main')}</span> : <button type="button" className="xp-link" onClick={() => setRoles(key, roles)}>{t('exp.makeMain')}</button>}
            {options.role[key]?.sub?.length ? <select aria-label={`${options.role[key].label}: ${t('exp.type')}`} value={value.subcategories.find((item) => item.startsWith(`${key}:`))?.slice(key.length + 1) ?? ''}
              onChange={(event) => setValue({ ...value, subcategories: [...value.subcategories.filter((item) => !item.startsWith(`${key}:`)), ...(event.target.value ? [`${key}:${event.target.value}`] : [])] })}>
              <option value="">{t('exp.none')}</option>{options.role[key].sub.map((name) => <option key={name}>{name}</option>)}
            </select> : null}
          </li>)}</ul> : null}
        </> : null}
        {step === 1 ? <Choices legend={t('exp.industry')} entries={entries('industry')} chosen={value.industries} onToggle={(key) => setValue({ ...value, industries: toggle(value.industries, key) })} /> : null}
        {step === 2 ? <><p>{t('exp.goalsHint')}</p><Choices legend={t('exp.goals')} entries={entries('objective')} chosen={value.objectives} onToggle={(key) => setValue({ ...value, objectives: toggle(value.objectives, key) })} /></> : null}
        {step === 3 ? <>
          <fieldset className="xp-levels"><legend className="xp-hidden">{t('exp.level')}</legend>
            {levels.map((level) => <label key={level} className={value.knowledgeLevel === level ? 'is-on' : ''}><input type="radio" name="xp-level" checked={value.knowledgeLevel === level} onChange={() => setValue({ ...value, knowledgeLevel: level })} /><strong>{t(`exp.${level}`)}</strong><span>{t(`exp.${level}Hint`)}</span></label>)}
          </fieldset>
          <label className="xp-select">{t('exp.style')}
            <select value={value.languageStyle ?? ''} onChange={(event) => setValue({ ...value, languageStyle: event.target.value || null })}>
              <option value="">{t('exp.none')}</option>{styles.map((style) => <option key={style} value={style}>{t(`exp.${style}`)}</option>)}
            </select>
          </label>
        </> : null}
        {step === 4 ? <Choices legend={t('exp.interests')} entries={entries('interest')} chosen={value.featureInterests} onToggle={(key) => setValue({ ...value, featureInterests: toggle(value.featureInterests, key) })} /> : null}
        {step === 5 ? <dl className="xp-summary">
          {([[t('exp.primary'), label('role', [value.primaryRole]), 0], [t('exp.secondary'), label('role', value.secondaryRoles), 0], [t('exp.industries'), label('industry', value.industries), 1], [t('exp.objectives'), label('objective', value.objectives), 2], [t('exp.knowledge'), value.knowledgeLevel ? t(`exp.${value.knowledgeLevel}` as Key) : t('exp.none'), 3], [t('exp.featureInterests'), label('interest', value.featureInterests), 4]] as const).map(([name, text, at]) => (
            <div key={name}><dt>{name}</dt><dd>{text}</dd><dd><button type="button" className="xp-link" onClick={() => setStep(at)} aria-label={`${t('exp.edit')}: ${name}`}>✎</button></dd></div>
          ))}
          {suggested.length ? <div><dt>{t('exp.recommended')}</dt><dd>{suggested.map((item) => item.label).join(', ')}</dd></div> : null}
        </dl> : null}
        {visitor && step === 5 ? <p className="xp-note">{t('exp.visitorNote')}</p> : null}
        {error ? <p className="xp-error" role="alert">{error}</p> : null}
      </div>
      <div className="xp-actions">
        {step > 0 ? <button type="button" onClick={() => setStep(step - 1)}>{t('exp.back')}</button> : null}
        {step < 5 ? <button type="button" className="xp-link" onClick={() => setStep(step + 1)}>{t('exp.skip')}</button> : null}
        {hasChoices(value) && step < 5 ? <button type="button" className="xp-link" disabled={busy} onClick={() => void save(false)}>{t('exp.later')}</button> : null}
        {step < 5 ? <button type="button" className="xp-main" onClick={() => setStep(step + 1)}>{t('exp.next')}</button>
          : <button type="button" className="xp-main" disabled={busy} onClick={() => void save(true)}>{busy ? t('exp.saving') : t('exp.finish')}</button>}
      </div>
    </dialog>
  );
}
