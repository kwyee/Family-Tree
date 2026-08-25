import type { Metadata, Viewport } from 'next';
import { Geist } from 'next/font/google';
import './globals.css';

const geist = Geist({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: '家譜 Family Tree',
  description:
    'Build your family tree and learn how to address your relatives in Chinese.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1, // the tree canvas handles its own pinch zoom
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${geist.className} antialiased bg-stone-50 text-stone-900`}>
        {children}
      </body>
    </html>
  );
}
