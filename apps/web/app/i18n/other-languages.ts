import { de } from './de.ts';
import { es } from './es.ts';
import { fr } from './fr.ts';

/** The three non-English dictionaries together. Only the server side of core.ts (and tests) use this file; the browser loads one language at a time instead. */
export const otherLanguages = { de, es, fr };
