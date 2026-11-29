// The document font catalogue (font-catalog.ts), self-hosted by Next: no request ever goes to Google from a reader's browser.
// Each font only defines a CSS variable (--df-<id>) here; its files download only when text in that font is on screen,
// and nothing is preloaded, so a document that uses none of them loads none of them.
import { Bebas_Neue, Bodoni_Moda, Caveat, Cinzel, Comfortaa, Cormorant_Garamond, Crimson_Pro, DM_Sans, DM_Serif_Display, Dancing_Script, EB_Garamond, Figtree, Fira_Code, Fraunces, IBM_Plex_Mono, IBM_Plex_Sans, Inter, JetBrains_Mono, Josefin_Sans, Kalam, Lato, Libre_Baskerville, Lora, Manrope, Merriweather, Montserrat, Newsreader, Noto_Serif, Nunito, Nunito_Sans, Open_Sans, Outfit, PT_Serif, Patrick_Hand, Playfair_Display, Poppins, Quicksand, Raleway, Roboto, Roboto_Mono, Source_Code_Pro, Source_Sans_3, Source_Serif_4, Space_Mono, Spectral, Syne, Work_Sans } from 'next/font/google';

const inter = Inter({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-inter', display: 'swap', preload: false });
const roboto = Roboto({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-roboto', display: 'swap', preload: false });
const openSans = Open_Sans({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-open-sans', display: 'swap', preload: false });
const lato = Lato({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-lato', display: 'swap', preload: false });
const montserrat = Montserrat({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-montserrat', display: 'swap', preload: false });
const poppins = Poppins({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-poppins', display: 'swap', preload: false });
const workSans = Work_Sans({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-work-sans', display: 'swap', preload: false });
const dMSans = DM_Sans({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-dm-sans', display: 'swap', preload: false });
const manrope = Manrope({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-manrope', display: 'swap', preload: false });
const nunitoSans = Nunito_Sans({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-nunito-sans', display: 'swap', preload: false });
const iBMPlexSans = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-ibm-plex-sans', display: 'swap', preload: false });
const sourceSans3 = Source_Sans_3({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-source-sans', display: 'swap', preload: false });
const raleway = Raleway({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-raleway', display: 'swap', preload: false });
const figtree = Figtree({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-figtree', display: 'swap', preload: false });
const outfit = Outfit({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-outfit', display: 'swap', preload: false });
const playfairDisplay = Playfair_Display({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-playfair', display: 'swap', preload: false });
const lora = Lora({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-lora', display: 'swap', preload: false });
const merriweather = Merriweather({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-merriweather', display: 'swap', preload: false });
const eBGaramond = EB_Garamond({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-eb-garamond', display: 'swap', preload: false });
const libreBaskerville = Libre_Baskerville({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-libre-baskerville', display: 'swap', preload: false });
const crimsonPro = Crimson_Pro({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-crimson-pro', display: 'swap', preload: false });
const sourceSerif4 = Source_Serif_4({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-source-serif', display: 'swap', preload: false });
const cormorantGaramond = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-cormorant', display: 'swap', preload: false });
const notoSerif = Noto_Serif({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-noto-serif', display: 'swap', preload: false });
const pTSerif = PT_Serif({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-pt-serif', display: 'swap', preload: false });
const spectral = Spectral({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-spectral', display: 'swap', preload: false });
const newsreader = Newsreader({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-newsreader', display: 'swap', preload: false });
const fraunces = Fraunces({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-fraunces', display: 'swap', preload: false });
const dMSerifDisplay = DM_Serif_Display({ subsets: ['latin'], weight: ['400'], variable: '--df-dm-serif-display', display: 'swap', preload: false });
const bodoniModa = Bodoni_Moda({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-bodoni-moda', display: 'swap', preload: false });
const cinzel = Cinzel({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-cinzel', display: 'swap', preload: false });
const josefinSans = Josefin_Sans({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-josefin-sans', display: 'swap', preload: false });
const bebasNeue = Bebas_Neue({ subsets: ['latin'], weight: ['400'], variable: '--df-bebas-neue', display: 'swap', preload: false });
const syne = Syne({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-syne', display: 'swap', preload: false });
const jetBrainsMono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-jetbrains-mono', display: 'swap', preload: false });
const iBMPlexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-ibm-plex-mono', display: 'swap', preload: false });
const firaCode = Fira_Code({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-fira-code', display: 'swap', preload: false });
const sourceCodePro = Source_Code_Pro({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-source-code-pro', display: 'swap', preload: false });
const spaceMono = Space_Mono({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-space-mono', display: 'swap', preload: false });
const robotoMono = Roboto_Mono({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-roboto-mono', display: 'swap', preload: false });
const caveat = Caveat({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-caveat', display: 'swap', preload: false });
const dancingScript = Dancing_Script({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-dancing-script', display: 'swap', preload: false });
const kalam = Kalam({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-kalam', display: 'swap', preload: false });
const patrickHand = Patrick_Hand({ subsets: ['latin'], weight: ['400'], variable: '--df-patrick-hand', display: 'swap', preload: false });
const quicksand = Quicksand({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-quicksand', display: 'swap', preload: false });
const nunito = Nunito({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-nunito', display: 'swap', preload: false });
const comfortaa = Comfortaa({ subsets: ['latin'], weight: ['400', '700'], variable: '--df-comfortaa', display: 'swap', preload: false });

/** Class names that define every document font's variable; put them on any element that shows document text. */
export const docFontVariables = [inter.variable, roboto.variable, openSans.variable, lato.variable, montserrat.variable, poppins.variable, workSans.variable, dMSans.variable, manrope.variable, nunitoSans.variable, iBMPlexSans.variable, sourceSans3.variable, raleway.variable, figtree.variable, outfit.variable, playfairDisplay.variable, lora.variable, merriweather.variable, eBGaramond.variable, libreBaskerville.variable, crimsonPro.variable, sourceSerif4.variable, cormorantGaramond.variable, notoSerif.variable, pTSerif.variable, spectral.variable, newsreader.variable, fraunces.variable, dMSerifDisplay.variable, bodoniModa.variable, cinzel.variable, josefinSans.variable, bebasNeue.variable, syne.variable, jetBrainsMono.variable, iBMPlexMono.variable, firaCode.variable, sourceCodePro.variable, spaceMono.variable, robotoMono.variable, caveat.variable, dancingScript.variable, kalam.variable, patrickHand.variable, quicksand.variable, nunito.variable, comfortaa.variable].join(' ');
