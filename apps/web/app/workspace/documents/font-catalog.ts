/**
 * The fonts a document can use, beyond the three built-in ones (sans, serif, mono). Each id is stored in the document text
 * ({font-lora:…}) and on blocks, so ids never change once released. `generic` is the family to fall back to (and what PDF
 * export uses); the API keeps the same list in apps/api/src/export/fonts.ts. The font files are self-hosted (doc-fonts.ts)
 * and downloaded only when text actually uses one.
 */
export type FontCategory = 'sans' | 'serif' | 'display' | 'mono' | 'handwriting' | 'rounded';
export type CatalogFont = { id: string; name: string; category: FontCategory; generic: 'sans' | 'serif' | 'mono' };

export const fontCatalog: readonly CatalogFont[] = [
  { id: 'inter', name: 'Inter', category: 'sans', generic: 'sans' },
  { id: 'roboto', name: 'Roboto', category: 'sans', generic: 'sans' },
  { id: 'open-sans', name: 'Open Sans', category: 'sans', generic: 'sans' },
  { id: 'lato', name: 'Lato', category: 'sans', generic: 'sans' },
  { id: 'montserrat', name: 'Montserrat', category: 'sans', generic: 'sans' },
  { id: 'poppins', name: 'Poppins', category: 'sans', generic: 'sans' },
  { id: 'work-sans', name: 'Work Sans', category: 'sans', generic: 'sans' },
  { id: 'dm-sans', name: 'DM Sans', category: 'sans', generic: 'sans' },
  { id: 'manrope', name: 'Manrope', category: 'sans', generic: 'sans' },
  { id: 'nunito-sans', name: 'Nunito Sans', category: 'sans', generic: 'sans' },
  { id: 'ibm-plex-sans', name: 'IBM Plex Sans', category: 'sans', generic: 'sans' },
  { id: 'source-sans', name: 'Source Sans 3', category: 'sans', generic: 'sans' },
  { id: 'raleway', name: 'Raleway', category: 'sans', generic: 'sans' },
  { id: 'figtree', name: 'Figtree', category: 'sans', generic: 'sans' },
  { id: 'outfit', name: 'Outfit', category: 'sans', generic: 'sans' },
  { id: 'playfair', name: 'Playfair Display', category: 'serif', generic: 'serif' },
  { id: 'lora', name: 'Lora', category: 'serif', generic: 'serif' },
  { id: 'merriweather', name: 'Merriweather', category: 'serif', generic: 'serif' },
  { id: 'eb-garamond', name: 'EB Garamond', category: 'serif', generic: 'serif' },
  { id: 'libre-baskerville', name: 'Libre Baskerville', category: 'serif', generic: 'serif' },
  { id: 'crimson-pro', name: 'Crimson Pro', category: 'serif', generic: 'serif' },
  { id: 'source-serif', name: 'Source Serif 4', category: 'serif', generic: 'serif' },
  { id: 'cormorant', name: 'Cormorant Garamond', category: 'serif', generic: 'serif' },
  { id: 'noto-serif', name: 'Noto Serif', category: 'serif', generic: 'serif' },
  { id: 'pt-serif', name: 'PT Serif', category: 'serif', generic: 'serif' },
  { id: 'spectral', name: 'Spectral', category: 'serif', generic: 'serif' },
  { id: 'newsreader', name: 'Newsreader', category: 'serif', generic: 'serif' },
  { id: 'fraunces', name: 'Fraunces', category: 'display', generic: 'serif' },
  { id: 'dm-serif-display', name: 'DM Serif Display', category: 'display', generic: 'serif' },
  { id: 'bodoni-moda', name: 'Bodoni Moda', category: 'display', generic: 'serif' },
  { id: 'cinzel', name: 'Cinzel', category: 'display', generic: 'serif' },
  { id: 'josefin-sans', name: 'Josefin Sans', category: 'display', generic: 'sans' },
  { id: 'bebas-neue', name: 'Bebas Neue', category: 'display', generic: 'sans' },
  { id: 'syne', name: 'Syne', category: 'display', generic: 'sans' },
  { id: 'jetbrains-mono', name: 'JetBrains Mono', category: 'mono', generic: 'mono' },
  { id: 'ibm-plex-mono', name: 'IBM Plex Mono', category: 'mono', generic: 'mono' },
  { id: 'fira-code', name: 'Fira Code', category: 'mono', generic: 'mono' },
  { id: 'source-code-pro', name: 'Source Code Pro', category: 'mono', generic: 'mono' },
  { id: 'space-mono', name: 'Space Mono', category: 'mono', generic: 'mono' },
  { id: 'roboto-mono', name: 'Roboto Mono', category: 'mono', generic: 'mono' },
  { id: 'caveat', name: 'Caveat', category: 'handwriting', generic: 'sans' },
  { id: 'dancing-script', name: 'Dancing Script', category: 'handwriting', generic: 'serif' },
  { id: 'kalam', name: 'Kalam', category: 'handwriting', generic: 'sans' },
  { id: 'patrick-hand', name: 'Patrick Hand', category: 'handwriting', generic: 'sans' },
  { id: 'quicksand', name: 'Quicksand', category: 'rounded', generic: 'sans' },
  { id: 'nunito', name: 'Nunito', category: 'rounded', generic: 'sans' },
  { id: 'comfortaa', name: 'Comfortaa', category: 'rounded', generic: 'sans' },
];

export const fontCategories: readonly FontCategory[] = ['sans', 'serif', 'display', 'mono', 'handwriting', 'rounded'];
const byId = new Map(fontCatalog.map((font) => [font.id, font]));
export const catalogFont = (id: string | null | undefined) => (id ? byId.get(id) : undefined);

/** Every font name a document may store: the three built-in families and the catalogue. */
export const isFontName = (value: unknown): value is string => value === 'sans' || value === 'serif' || value === 'mono' || (typeof value === 'string' && byId.has(value));

const genericStack = { sans: 'var(--aven-interface-font), system-ui, sans-serif', serif: 'var(--aven-display-font), Georgia, serif', mono: "ui-monospace, 'SF Mono', Menlo, monospace" } as const;
/** The CSS font-family for a stored font name (a catalogue font falls back to its generic family while it loads or if it cannot). */
export function fontStack(id: string): string {
  if (id === 'sans' || id === 'serif' || id === 'mono') return genericStack[id];
  const font = byId.get(id);
  return font ? `var(--df-${font.id}), ${genericStack[font.generic]}` : genericStack.sans;
}
