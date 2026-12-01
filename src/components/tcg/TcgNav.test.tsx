// @vitest-environment jsdom
/**
 * TCG header + home coins display.
 * When logged in online, the header chip and the home Coins card show the
 * server (online) balance; otherwise they show the local bot-play balance.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TcgNav } from './TcgNav';
import TcgHome from '../../app/tcg/page';
import { useTcgStore } from '../../game/tcg/store';
import { useOnlineSession } from '../../game/tcg/onlineSession';

vi.mock('next/navigation', () => ({ usePathname: () => '/tcg' }));
vi.mock('next/link', async () => {
  const React = await import('react');
  return {
    default: ({ href, children, ...props }: any) =>
      React.createElement('a', { href, ...props }, children),
  };
});

function render(el: React.ReactElement): { html: () => string; cleanup: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(el);
  });
  return {
    html: () => container.innerHTML,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

const ONLINE_USER = {
  id: 'user_test',
  username: 'tasneem',
  coins: 999999999,
  loginStreak: 1,
  createdAt: '2026-12-01',
};

beforeEach(() => {
  window.localStorage.clear();
  useTcgStore.setState({ data: null, hydrated: false });
  useOnlineSession.setState({ token: null, user: null, hydrated: false });
  act(() => {
    useTcgStore.getState().hydrate();
  });
});

describe('TcgNav coin chip', () => {
  it('shows local coins when not logged in online', () => {
    const localCoins = useTcgStore.getState().data?.user.coins;
    expect(localCoins).not.toBeNull();
    const { html, cleanup } = render(<TcgNav />);
    expect(html()).toContain(`🪙 ${localCoins}`);
    expect(html()).toContain('Coins (bot play, this device)');
    cleanup();
  });

  it('shows the online balance when logged in online', () => {
    const { html, cleanup } = render(<TcgNav />);
    act(() => {
      useOnlineSession.setState({ token: 'tok', user: ONLINE_USER, hydrated: true });
    });
    expect(html()).toContain('🪙 999999999');
    expect(html()).toContain('Coins (online, server)');
    expect(html()).toContain('Online: tasneem');
    cleanup();
  });

  it('falls back to local coins after logging out', () => {
    const localCoins = useTcgStore.getState().data?.user.coins;
    const { html, cleanup } = render(<TcgNav />);
    act(() => {
      useOnlineSession.setState({ token: 'tok', user: ONLINE_USER, hydrated: true });
    });
    expect(html()).toContain('🪙 999999999');
    act(() => {
      useOnlineSession.setState({ token: null, user: null, hydrated: true });
    });
    expect(html()).toContain(`🪙 ${localCoins}`);
    cleanup();
  });
});

describe('TcgHome coins card', () => {
  it('shows the online balance when logged in online', () => {
    act(() => {
      useOnlineSession.setState({ token: 'tok', user: ONLINE_USER, hydrated: true });
    });
    const { html, cleanup } = render(<TcgHome />);
    expect(html()).toContain('Coins (online)');
    expect(html()).toContain('999999999');
    cleanup();
  });

  it('shows local coins when not logged in online', () => {
    const localCoins = useTcgStore.getState().data?.user.coins;
    const { html, cleanup } = render(<TcgHome />);
    expect(html()).toContain('Coins');
    expect(html()).toContain(String(localCoins));
    cleanup();
  });
});
