import { IBM_Plex_Mono, IBM_Plex_Sans_Arabic } from 'next/font/google';

/** The design system's families; the CSS variables are what the theme's --font-sans and --font-mono read. */
export const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex-arabic',
  display: 'swap',
});

export const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-plex-mono',
  display: 'swap',
});
