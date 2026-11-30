import { describe, it, expect } from 'vitest';
import { formatChatTime, pickBanter, BANTER } from './chat';

describe('chat helpers', () => {
  it('formats message times as HH:MM', () => {
    const at = new Date(2026, 10, 30, 9, 5, 0).getTime();
    expect(formatChatTime(at)).toBe('09:05');
  });

  it('banter lines exist for every kind and are non-empty', () => {
    for (const kind of Object.keys(BANTER) as (keyof typeof BANTER)[]) {
      expect(BANTER[kind].length).toBeGreaterThan(0);
      for (const line of BANTER[kind]) {
        expect(line.length).toBeGreaterThan(10);
        // No insults aimed at a real person — jokes are about the game.
        expect(line.toLowerCase()).not.toContain('corrupt');
        expect(line.toLowerCase()).not.toContain('criminal');
      }
    }
  });

  it('picks a line of the requested kind', () => {
    const line = pickBanter('roundWin', () => 0);
    expect(BANTER.roundWin).toContain(line);
  });
});
