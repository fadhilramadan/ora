import type { Metadata, Viewport } from 'next';
import { Manrope, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ORA. — The World, in Time.',
  description:
    'A quiet, precision world clock experience with interactive vector cartography, live solar terminator, and NTP-backed server time synchronization.',
  openGraph: {
    title: 'ORA. — The World, in Time.',
    description:
      'A quiet, precision world clock experience with interactive vector cartography, live solar terminator, and NTP-backed server time synchronization.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ORA. — The World, in Time.',
    description:
      'A quiet, precision world clock experience with interactive vector cartography, live solar terminator, and NTP-backed server time synchronization.',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f3ec' },
    { media: '(prefers-color-scheme: dark)', color: '#0d0f13' },
  ],
};

const themeInitScript = `
(function() {
  try {
    var stored = localStorage.getItem('ora-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (stored === 'dark' || (stored === 'system' && prefersDark)) {
      document.documentElement.classList.add('dark');
    } else if (stored === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        className="font-[family-name:var(--font-manrope)] antialiased selection:bg-[#b8432e]/20 selection:text-[#1a1816] dark:selection:bg-[#d9644c]/30 dark:selection:text-[#eeece6]"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
