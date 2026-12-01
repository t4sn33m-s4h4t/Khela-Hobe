/**
 * Khela Hobe TCG — shared layout: top nav (Home / Packs / Collection /
 * Battle / Profile), coin balance, and a link back to the voting game.
 */
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useTcgStore } from '../../game/tcg/store';

const NAV = [
  { href: '/tcg', label: 'Home' },
  { href: '/tcg/packs', label: 'Packs' },
  { href: '/tcg/collection', label: 'Collection' },
  { href: '/tcg/battle', label: 'Battle' },
  { href: '/tcg/profile', label: 'Profile' },
];

export function TcgNav() {
  const pathname = usePathname();
  const hydrate = useTcgStore((s) => s.hydrate);
  const data = useTcgStore((s) => s.data);
  const hydrated = useTcgStore((s) => s.hydrated);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link href="/tcg" className="font-display text-lg font-extrabold tracking-tight text-ink">
          KHELA HOBE <span className="text-accent">TCG</span>
        </Link>
        <nav className="flex flex-wrap items-center gap-1" aria-label="TCG sections">
          {NAV.map((item) => {
            const active = pathname === item.href || (item.href !== '/tcg' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                  active ? 'bg-accent text-white' : 'text-muted hover:bg-surface hover:text-ink'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {hydrated && data && (
            <span className="rounded-full bg-amber/15 px-3 py-1.5 text-sm font-bold tabular-nums text-amber" title="Coins">
              🪙 {data.user.coins}
            </span>
          )}
          <Link
            href="/"
            className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink hover:border-accent"
          >
            Voting Game →
          </Link>
        </div>
      </div>
    </header>
  );
}

export function CoinNote({ children }: { children: React.ReactNode }) {
  return <p className="text-xs leading-relaxed text-muted">{children}</p>;
}
