/**
 * The paper a document is printed or downloaded as PDF on. One choice, remembered in this browser, used by every Print and PDF action
 * (the API accepts the same ids: apps/api/src/export/pdf.ts). Printing applies it as the page size just before the print dialog opens.
 */
export const papers = [
  { id: 'a4', css: 'A4', size: '210 × 297 mm' },
  { id: 'letter', css: 'letter', size: '8.5 × 11 in' },
  { id: 'legal', css: 'legal', size: '8.5 × 14 in' },
  { id: 'a3', css: 'A3', size: '297 × 420 mm' },
  { id: 'a5', css: 'A5', size: '148 × 210 mm' },
] as const;
export type Paper = (typeof papers)[number]['id'];

const KEY = 'aven.paper';
const isPaper = (value: unknown): value is Paper => papers.some((paper) => paper.id === value);

/** The saved choice, else Letter where it is the usual paper (North America, the Philippines) and A4 everywhere else. */
export function readPaper(): Paper {
  try { const saved = window.localStorage.getItem(KEY); if (isPaper(saved)) return saved; } catch { /* storage blocked: fall back to the locale */ }
  return typeof navigator !== 'undefined' && /-(US|CA|MX|PH)\b/i.test(navigator.language) ? 'letter' : 'a4';
}

export function savePaper(paper: Paper) {
  try { window.localStorage.setItem(KEY, paper); } catch { /* not remembered, still used for this print or download */ }
}

/** Sets the printed page size; call it before window.print() and on `beforeprint` (so the browser's own Print command uses it too). */
export function applyPrintPaper(paper: Paper = readPaper()) {
  const css = papers.find((entry) => entry.id === paper)?.css ?? 'A4';
  let style = document.getElementById('aven-paper');
  if (!style) { style = document.createElement('style'); style.id = 'aven-paper'; document.head.append(style); }
  style.textContent = `@media print { @page { size: ${css}; } }`;
}
