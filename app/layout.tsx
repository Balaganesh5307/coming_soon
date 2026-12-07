import type { Metadata, Viewport } from 'next';
import { Cinzel, Montserrat, Orbitron } from 'next/font/google';
import { AudioProvider } from '@/components/AudioController';
import './globals.css';

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-montserrat',
  display: 'swap',
});

const cinzel = Cinzel({
  subsets: ['latin'],
  weight: ['400', '600', '700', '900'],
  variable: '--font-cinzel',
  display: 'swap',
});

const orbitron = Orbitron({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-orbitron',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'UDHAYAM IS COMING',
  description: 'Some doors should not be opened. Udhayam is coming.',
  openGraph: {
    type: 'website',
    title: 'UDHAYAM IS COMING',
    description: 'Some doors should not be opened. Udhayam is coming.',
    images: [
      {
        url: '/assets/hero-desktop.png',
        width: 1376,
        height: 768,
        alt: 'UDHAYAM IS COMING',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'UDHAYAM IS COMING',
    description: 'Some doors should not be opened. Udhayam is coming.',
    images: ['/assets/hero-desktop.png'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#000000',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${montserrat.variable} ${cinzel.variable} ${orbitron.variable}`}>
      <head>
        {/* Orientation-matched image preload */}
        <link
          rel="preload"
          as="image"
          href="/assets/hero-mobile.png"
          media="(orientation: portrait)"
        />
        <link
          rel="preload"
          as="image"
          href="/assets/hero-desktop.png"
          media="(orientation: landscape)"
        />
      </head>
      <body>
        <AudioProvider>{children}</AudioProvider>
      </body>
    </html>
  );
}
