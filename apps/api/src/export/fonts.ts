/**
 * The document fonts beyond sans, serif and mono: the API's copy of apps/web/app/workspace/documents/font-catalog.ts (ids are
 * stored in documents, so both lists keep the same ids). Word exports name the real font (Word substitutes a similar one where
 * it is not installed); PDF exports use the generic family, which is bundled with the API.
 */
export type GenericFont = 'sans' | 'serif' | 'mono';
const catalogue: Record<string, { name: string; generic: GenericFont }> = {
  'inter': { name: 'Inter', generic: 'sans' },
  'roboto': { name: 'Roboto', generic: 'sans' },
  'open-sans': { name: 'Open Sans', generic: 'sans' },
  'lato': { name: 'Lato', generic: 'sans' },
  'montserrat': { name: 'Montserrat', generic: 'sans' },
  'poppins': { name: 'Poppins', generic: 'sans' },
  'work-sans': { name: 'Work Sans', generic: 'sans' },
  'dm-sans': { name: 'DM Sans', generic: 'sans' },
  'manrope': { name: 'Manrope', generic: 'sans' },
  'nunito-sans': { name: 'Nunito Sans', generic: 'sans' },
  'ibm-plex-sans': { name: 'IBM Plex Sans', generic: 'sans' },
  'source-sans': { name: 'Source Sans 3', generic: 'sans' },
  'raleway': { name: 'Raleway', generic: 'sans' },
  'figtree': { name: 'Figtree', generic: 'sans' },
  'outfit': { name: 'Outfit', generic: 'sans' },
  'playfair': { name: 'Playfair Display', generic: 'serif' },
  'lora': { name: 'Lora', generic: 'serif' },
  'merriweather': { name: 'Merriweather', generic: 'serif' },
  'eb-garamond': { name: 'EB Garamond', generic: 'serif' },
  'libre-baskerville': { name: 'Libre Baskerville', generic: 'serif' },
  'crimson-pro': { name: 'Crimson Pro', generic: 'serif' },
  'source-serif': { name: 'Source Serif 4', generic: 'serif' },
  'cormorant': { name: 'Cormorant Garamond', generic: 'serif' },
  'noto-serif': { name: 'Noto Serif', generic: 'serif' },
  'pt-serif': { name: 'PT Serif', generic: 'serif' },
  'spectral': { name: 'Spectral', generic: 'serif' },
  'newsreader': { name: 'Newsreader', generic: 'serif' },
  'fraunces': { name: 'Fraunces', generic: 'serif' },
  'dm-serif-display': { name: 'DM Serif Display', generic: 'serif' },
  'bodoni-moda': { name: 'Bodoni Moda', generic: 'serif' },
  'cinzel': { name: 'Cinzel', generic: 'serif' },
  'josefin-sans': { name: 'Josefin Sans', generic: 'sans' },
  'bebas-neue': { name: 'Bebas Neue', generic: 'sans' },
  'syne': { name: 'Syne', generic: 'sans' },
  'jetbrains-mono': { name: 'JetBrains Mono', generic: 'mono' },
  'ibm-plex-mono': { name: 'IBM Plex Mono', generic: 'mono' },
  'fira-code': { name: 'Fira Code', generic: 'mono' },
  'source-code-pro': { name: 'Source Code Pro', generic: 'mono' },
  'space-mono': { name: 'Space Mono', generic: 'mono' },
  'roboto-mono': { name: 'Roboto Mono', generic: 'mono' },
  'caveat': { name: 'Caveat', generic: 'sans' },
  'dancing-script': { name: 'Dancing Script', generic: 'serif' },
  'kalam': { name: 'Kalam', generic: 'sans' },
  'patrick-hand': { name: 'Patrick Hand', generic: 'sans' },
  'quicksand': { name: 'Quicksand', generic: 'sans' },
  'nunito': { name: 'Nunito', generic: 'sans' },
  'comfortaa': { name: 'Comfortaa', generic: 'sans' },
};

/** The generic family and, for a catalogue font, its real name; undefined for a name that is not a document font. */
export function fontInfo(id: string | undefined): { generic: GenericFont; name?: string } | undefined {
  if (!id) return undefined;
  if (id === 'sans' || id === 'serif' || id === 'mono') return { generic: id };
  const font = catalogue[id];
  return font ? { generic: font.generic, name: font.name } : undefined;
}
