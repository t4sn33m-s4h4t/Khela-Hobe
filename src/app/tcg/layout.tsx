import type { Metadata } from 'next';
import { TcgNav } from '../../components/tcg/TcgNav';

export const metadata: Metadata = {
  title: 'Khela Hobe TCG — Collect, Battle, Trade',
  description:
    'The Khela Hobe trading card game: open packs, build a 20-card deck, battle rival bots and climb the local ladder.',
};

export default function TcgLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="dark" className="min-h-dvh bg-bg font-sans text-ink">
      <TcgNav />
      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6">{children}</main>
    </div>
  );
}
