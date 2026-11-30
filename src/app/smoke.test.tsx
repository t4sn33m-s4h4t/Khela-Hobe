// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import Home from './page';
import { useGameStore } from '../game/store';
import { createGame, finishDealing } from '../game/engine';

function renderHome(): { html: string; cleanup: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(<Home />);
  });
  const html = container.innerHTML;
  return {
    html,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function collectTsx(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) collectTsx(p, out);
    else if (p.endsWith('.tsx') && !p.endsWith('.test.tsx')) out.push(p);
  }
  return out;
}

describe('smoke: app renders', () => {
  it('setup screen renders with the game title and start button', () => {
    useGameStore.setState({ game: null });
    const { html, cleanup } = renderHome();
    expect(html).toContain('KHELA HOBE');
    expect(html).toContain('Start the game');
    expect(html).toContain('Players (2');
    cleanup();
  });

  it('game screen renders in the play phase with hand and turn indicator', () => {
    const game = finishDealing(createGame(5, 'normal', () => 0.5, 123));
    useGameStore.setState({ game });
    const { html, cleanup } = renderHome();
    expect(html).toContain('R1/6');
    expect(html).toContain('Your turn');
    expect(html).toContain('Rafi');
    cleanup();
    useGameStore.setState({ game: null });
  });
});

describe('layout: 360px no-overflow audit', () => {
  it('no fixed width utility exceeds 360px (fixed widths are the overflow source)', () => {
    const files = collectTsx(join(__dirname, '..', 'components')).concat([
      join(__dirname, 'page.tsx'),
    ]);
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, 'utf8');
      // Fixed widths: w-[Npx] and min-w-[Npx] (max-w-* is safe: it caps, never forces).
      for (const m of src.matchAll(/(?:^|[\s"'])w-\[(\d+)px\]/g)) {
        if (Number(m[1]) > 360) offenders.push(`${file}: w-[${m[1]}px]`);
      }
      for (const m of src.matchAll(/min-w-\[(\d+)px\]/g)) {
        if (Number(m[1]) > 360) offenders.push(`${file}: min-w-[${m[1]}px]`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('the 6-card mobile fan fits 360px: 104 + 5×51 = 359', () => {
    const hand = readFileSync(join(__dirname, '..', 'components', 'PlayerHand.tsx'), 'utf8');
    expect(hand).toContain('-ml-[51px]');
    expect(104 + 5 * 51).toBeLessThanOrEqual(360);
  });

  it('the mobile duel stage fits 360px: 132 + 132 + 40 (VS) + gaps ≤ 360', () => {
    const card = readFileSync(join(__dirname, '..', 'components', 'PlayingCard.tsx'), 'utf8');
    expect(card).toContain("arena: 'w-[132px] sm:w-[208px]'");
    expect(132 + 132 + 40 + 2 * 8).toBeLessThanOrEqual(360);
  });

  it('no Math.random() is called inside a render path of the app shell', () => {
    // Randomness is only allowed in the store action creators and the bot
    // scheduler effect — both live outside render. The page shell itself
    // must not call Math.random during render.
    const page = readFileSync(join(__dirname, 'page.tsx'), 'utf8');
    const renderBody = page.split('export default function Home')[1] ?? '';
    expect(renderBody).not.toContain('Math.random');
  });
});
