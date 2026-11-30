import { useEffect } from 'react';
import { TEAMS, nextPicker } from '../game/teams';
import { getCard } from '../game/cards';
import { Portrait } from '../game/avatar';

/**
 * Team picking: players pick one team each, in seating order. Each team
 * shows its 6 members (photo + name) so players can see what they pick.
 * In bot mode the bots pick for themselves after a short delay
 * (`autoPickBots`); in multiplayer the host and clients pick in turn and
 * the host broadcasts each pick live.
 */
export function TeamPickScreen({
  picks,
  playerNames,
  mySeat,
  onPick,
  autoPickBots = false,
}: {
  picks: readonly (string | null)[];
  playerNames: readonly string[];
  mySeat: number;
  onPick: (teamId: string) => void;
  autoPickBots?: boolean;
}) {
  const picker = nextPicker(picks);

  // Bots pick for themselves (bot mode only).
  useEffect(() => {
    if (!autoPickBots || picker === null || picker === mySeat) return;
    const remaining = TEAMS.filter((t) => !picks.includes(t.id));
    if (remaining.length === 0) return;
    const t = setTimeout(() => {
      const team = remaining[Math.floor(Math.random() * remaining.length)];
      onPick(team.id);
    }, 700);
    return () => clearTimeout(t);
  }, [picker, picks, autoPickBots, mySeat, onPick]);

  const allPicked = picker === null;
  const pickerName = picker !== null ? playerNames[picker] : null;

  return (
    <div>
      <div className="mb-3 text-center text-sm font-semibold text-ink" aria-live="polite">
        {allPicked
          ? 'All teams picked — ready to play!'
          : picker === mySeat
            ? 'Your turn — pick a team'
            : `Waiting for ${pickerName} to pick a team…`}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {TEAMS.map((team) => {
          const pickedBy = picks.indexOf(team.id);
          const taken = pickedBy !== -1;
          const mine = pickedBy === mySeat;
          const canPick = !taken && picker === mySeat;
          return (
            <button
              key={team.id}
              type="button"
              disabled={!canPick}
              onClick={() => onPick(team.id)}
              aria-label={`Pick team ${team.name}`}
              className={`rounded-2xl border p-3 text-left transition ${
                mine
                  ? 'border-accent bg-accent/15 ring-1 ring-accent'
                  : taken
                    ? 'cursor-not-allowed border-line bg-ink/[0.03] opacity-60'
                    : canPick
                      ? 'border-line bg-surface hover:border-accent hover:bg-accent/10 active:scale-[0.99]'
                      : 'border-line bg-surface opacity-80'
              }`}
            >
              <span className="flex items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-full ring-1 ring-ink/30"
                  style={{ backgroundColor: team.color }}
                />
                <span className="text-sm font-bold text-ink">{team.name}</span>
                {taken && (
                  <span className="ml-auto shrink-0 text-[11px] font-semibold text-muted">
                    {mine ? 'Your team' : `Picked by ${playerNames[pickedBy]}`}
                  </span>
                )}
                {!taken && canPick && (
                  <span className="ml-auto shrink-0 text-[11px] font-bold uppercase tracking-wide text-accent">
                    Pick
                  </span>
                )}
              </span>
              <span className="mt-1 block text-xs leading-snug text-muted">{team.blurb}</span>
              <span className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1.5">
                {team.cardIds.map((id) => {
                  const card = getCard(id);
                  return (
                    <span key={id} className="flex min-w-0 items-center gap-1.5">
                      <span className="h-6 w-6 shrink-0 overflow-hidden rounded-full ring-1 ring-ink/20">
                        <Portrait cardId={id} config={card.avatar} className="h-full w-full" title={card.name} />
                      </span>
                      <span className="min-w-0 truncate text-[11px] font-medium text-ink/85">
                        {card.name}
                      </span>
                    </span>
                  );
                })}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
