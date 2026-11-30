import { useEffect, useState } from 'react';
import { useGameStore } from '../game/store';
import { TURN_MS, TURN_WARN_MS } from '../game/kick';

/**
 * The 2-minute turn countdown: a ring around the remaining time. Turns
 * amber-red under 30 seconds. Shown on the current player's chip during
 * play, and next to the vote hint during duels. Ticks every 500ms with a
 * cleanup on unmount.
 */
export function TurnTimer({ size = 36 }: { size?: number }) {
  const turnDeadline = useGameStore((s) => s.turnDeadline);
  const game = useGameStore((s) => s.game);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!turnDeadline) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [turnDeadline]);

  if (!turnDeadline || !game) return null;
  if (game.phase !== 'play' && game.phase !== 'duel' && game.phase !== 'finalDuel') {
    return null;
  }
  const remaining = Math.max(0, turnDeadline - now);
  const frac = remaining / TURN_MS;
  const secs = Math.ceil(remaining / 1000);
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, '0');
  const low = remaining <= TURN_WARN_MS;
  const r = 15;
  const c = 2 * Math.PI * r;

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="timer"
      aria-label={`${mm} minutes ${ss} seconds left on this turn`}
    >
      <svg width={size} height={size} viewBox="0 0 36 36" className="-rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke={low ? '#F2555A' : '#7C5CFF'}
          strokeWidth="3"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          strokeLinecap="round"
        />
      </svg>
      <span
        className={`absolute text-[10px] font-bold tabular-nums ${low ? 'text-danger' : 'text-ink'}`}
      >
        {mm}:{ss}
      </span>
    </div>
  );
}
