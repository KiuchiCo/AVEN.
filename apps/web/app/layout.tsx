import type { Metadata, Viewport } from 'next';
import { Inter, Playfair_Display } from 'next/font/google';
import { headers } from 'next/headers';
import Script from 'next/script';
import { ErrorReporting } from './error-reporting';
import { ServiceWorkerRegistration } from './service-worker-registration';
import { timeZoneScript } from './time-zone-script';
import { requestLanguage } from './i18n/request-language';
import './globals.css';
import './mockup.css';
import './design-system.css';
import './redesign.css';
import './forms.css';
import './doc-fonts.css';
import './dock.css';
import './systems.css';
import './workspace/dashboard-builder/dashboard.css';

const display = Playfair_Display({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-display', display: 'swap' });
const interfaceFont = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-interface', display: 'swap' });

// Applies the saved theme before the first paint, and points the browser's own toolbar colour (theme-color) at the theme actually shown:
// light unless dark or system was chosen. The theme-color tags may come after this script, so it runs again once the page is parsed.
const themeScript = "var t;try{t=localStorage.getItem('aven-theme')}catch(e){}if(t==='light'||t==='dark'||t==='system')document.documentElement.dataset.theme=t;"
  + "function c(){document.querySelectorAll('meta[name=theme-color]').forEach(function(m){m.content=(t==='dark'||(t==='system'&&/dark/.test(m.getAttribute('media'))))?'#2B2A27':'#F8F6F1'})}c();document.addEventListener('DOMContentLoaded',c)";

export const metadata: Metadata = {
  title: 'AVEN.—Your entire world, organised.',
  description: 'A connected workspace for projects, documents, databases, and your day.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/assets/aven-icon.svg', apple: '/assets/aven-icon-192.png' },
  appleWebApp: { capable: true, title: 'AVEN.', statusBarStyle: 'default' },
};

// viewportFit: cover lets the page use the whole screen of a phone; the layout then keeps clear of the notch and home indicator with the safe-area insets.
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#F8F6F1' }, { media: '(prefers-color-scheme: dark)', color: '#2B2A27' }], viewportFit: 'cover' };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get('x-nonce') ?? undefined; // reading the request makes every page render per request, which a script nonce needs
  const language = await requestLanguage();

  return (
    <html lang={language} className={`${display.variable} ${interfaceFont.variable}`} suppressHydrationWarning>
      {/* A plain head script, not next/script: beforeInteractive waits for the main bundle, which is after the first paint,
          so a dark theme first painted light and then faded across. This runs before the body is drawn. */}
      <head><script id="aven-theme" nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <Script id="aven-time-zone" nonce={nonce} strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: timeZoneScript }} />
        <ErrorReporting />
        <ServiceWorkerRegistration />
        {children /* Clerk's browser scripts load only where needed: see clerk-provider.tsx */}
      </body>
    </html>
  );
}
