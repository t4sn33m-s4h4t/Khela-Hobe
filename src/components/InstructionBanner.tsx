import { useGameStore } from '../game/store';
import { getInstruction } from '../game/banner';

/** Phase-driven instruction banner — always says what to do right now. */
export function InstructionBanner() {
  const game = useGameStore((s) => s.game);
  const mySeat = useGameStore((s) => s.room?.mySeat ?? 0);
  const text = getInstruction(game, mySeat);
  return (
    <div className="mx-auto w-full max-w-[1200px] px-3 pt-3" aria-live="polite">
      <div className="rounded-xl border border-line bg-surface px-4 py-2.5 text-center text-sm font-semibold text-ink shadow-sm">
        {text}
      </div>
    </div>
  );
}
