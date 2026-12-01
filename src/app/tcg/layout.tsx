import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TcgNav } from '../../components/tcg/TcgNav';

export const metadata: Metadata = {
  title: 'Khela Hobe TCG — Collect, Battle, Trade',
  description:
    'The Khela Hobe trading card game: open packs, build a 20-card deck, battle rival bots and climb the local ladder.',
};

export default function TcgLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="dark" className="min-h-dvh bg-bg font-sans text-ink">
      {/* Suspense so usePathname() inside the nav streams instead of
          blocking prerendering of dynamic routes (e.g. /tcg/online/battle/[id]). */}
      <Suspense
        fallback={
          <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
            <div className="mx-auto flex max-w-6xl px-4 py-3 font-display text-lg font-extrabold tracking-tight">
              KHELA HOBE <span className="text-accent">TCG</span>
            </div>
          </header>
        }
      >
        <TcgNav />
      </Suspense>
      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6">{children}</main>
    </div>
  );
}
