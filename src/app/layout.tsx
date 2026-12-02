import type { Metadata } from 'next';
import { Sora, Inter } from 'next/font/google';
import './globals.css';

const sora = Sora({
  variable: '--font-display',
  subsets: ['latin'],
  weight: ['600', '700', '800'],
});

const inter = Inter({
  variable: '--font-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'Khela Hobe — Bangladesh Politics Card Game',
  description:
    'Play a politician, win the duel, take the round. A funny card game about Bangladesh politics where the vote decides who is the most powerful.',
  metadataBase: new URL('https://khela-hobe-eight.vercel.app'),
  openGraph: {
    title: 'Khela Hobe — Bangladesh Politics Card Game',
    description:
      'Play a politician, win the duel, take the round. A funny card game about Bangladesh politics where the vote decides who is the most powerful.',
    url: 'https://khela-hobe-eight.vercel.app',
    siteName: 'Khela Hobe',
    type: 'website',
    images: [
      {
        url: 'https://raw.githubusercontent.com/t4sn33m-s4h4t/Khela-Hobe/main/screenshot.png',
        width: 1280,
        height: 800,
        alt: 'Khela Hobe — Bangladesh politics card game',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Khela Hobe — Bangladesh Politics Card Game',
    description:
      'Play a politician, win the duel, take the round. A funny card game about Bangladesh politics where the vote decides who is the most powerful.',
    images: ['https://raw.githubusercontent.com/t4sn33m-s4h4t/Khela-Hobe/main/screenshot.png'],
  },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${sora.variable} ${inter.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
