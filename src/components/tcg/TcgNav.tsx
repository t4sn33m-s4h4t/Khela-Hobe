/**
 * Khela Hobe TCG — shared layout: top nav (Home / Packs / Collection /
 * Battle / Profile), coin balance, and a link back to the voting game.
 */
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useTcgStore } from '../../game/tcg/store';
import { useOnlineSession } from '../../game/tcg/onlineSession';

const NAV = [
  { href: '/tcg', label: 'Home' },
  { href: '/tcg/packs', label: 'Packs' },
  { href: '/tcg/collection', label: 'Collection' },
  { href: '/tcg/battle', label: 'Battle' },
  { href: '/tcg/online', label: 'Online' },
  { href: '/tcg/profile', label: 'Profile' },
];

export function TcgNav() {
  const pathname = usePathname();
  const hydrate = useTcgStore((s) => s.hydrate);
  const data = useTcgStore((s) => s.data);
  const hydrated = useTcgStore((s) => s.hydrated);
  const hydrateOnline = useOnlineSession((s) => s.hydrate);
  const onlineUser = useOnlineSession((s) => s.user);
  const refreshMe = useOnlineSession((s) => s.refreshMe);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    hydrateOnline();
  }, [hydrateOnline]);

  useEffect(() => {
    // The layout stays mounted across client-side navigation, so refresh
    // the online balance on each route change while logged in. (A full
    // reload already refreshes via hydrate(); this covers in-session buys.)
    if (useOnlineSession.getState().user) {
      refreshMe().catch(() => undefined);
    }
  }, [pathname, refreshMe]);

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
            <span
              className="rounded-full bg-amber/15 px-3 py-1.5 text-sm font-bold tabular-nums text-amber"
              title={onlineUser ? 'Coins (online, server)' : 'Coins (bot play, this device)'}
            >
              🪙 {onlineUser ? onlineUser.coins : data.user.coins}
            </span>
          )}
          {onlineUser ? (
            <Link
              href="/tcg/online"
              className="rounded-full bg-accent/15 px-3 py-1.5 text-sm font-bold text-accent"
              title="Online account — server inventory"
            >
              Online: {onlineUser.username}
            </Link>
          ) : (
            <Link
              href="/tcg/online"
              className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-bold text-muted"
              title="Log in to play ranked online"
            >
              Online: log in
            </Link>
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
