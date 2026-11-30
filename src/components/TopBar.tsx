import { useGameStore } from '../game/store';
import { sfx } from '../game/sound';
import { ROUNDS_PER_GAME } from '../game/engine';
import { IconSound, IconSun, IconMoon, IconBook, IconGrid, IconRestart, IconLog, IconChat } from './icons';

export function TopBar() {
  const game = useGameStore((s) => s.game);
  const settings = useGameStore((s) => s.settings);
  const setSettings = useGameStore((s) => s.setSettings);
  const setUi = useGameStore((s) => s.setUi);
  const toSetup = useGameStore((s) => s.toSetup);
  const ui = useGameStore((s) => s.ui);

  const round = game?.round ?? 1;
  const leader =
    game && game.players.length > 0
      ? game.players.reduce((a, b) => (b.roundWins > a.roundWins ? b : a), game.players[0])
      : null;

  const iconBtn =
    'flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-ink/5 text-ink/80 transition hover:bg-ink/10 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent sm:h-10 sm:w-10';

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-line bg-bg/90 px-3 backdrop-blur sm:px-4">
      <button
        onClick={() => {
          sfx.click();
          toSetup();
        }}
        className="flex items-center gap-2"
        aria-label="Khela Hobe — back to setup"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent font-display text-sm font-extrabold text-ink">
          KH
        </span>
        <span className="hidden font-display text-lg font-extrabold tracking-tight text-ink sm:block">
          KHELA HOBE
        </span>
      </button>

      {game && (
        <div className="mx-auto flex items-center gap-2 sm:gap-3">
          <span className="rounded-full bg-ink/5 px-2.5 py-1 text-xs font-semibold text-ink/85 sm:text-sm">
            <span className="sm:hidden">
              R{round}/{ROUNDS_PER_GAME}
            </span>
            <span className="hidden sm:inline">
              Round {round} / {ROUNDS_PER_GAME}
            </span>
          </span>
          <span className="hidden items-center gap-1 sm:flex" aria-label="Round progress">
            {Array.from({ length: ROUNDS_PER_GAME }, (_, i) => (
              <span
                key={i}
                className={`h-2 w-2 rounded-full ${i < round - 1 || (i === round - 1 && game.phase === 'roundEnd') ? 'bg-amber' : i === round - 1 ? 'bg-accent' : 'bg-ink/20'}`}
              />
            ))}
          </span>
          {leader && (
            <span className="hidden rounded-full bg-ink/5 px-2.5 py-1 text-xs font-medium text-muted md:block">
              Leader: {leader.name} ({leader.roundWins})
            </span>
          )}
        </div>
      )}

      <div className="ml-auto flex items-center gap-1.5">
        <button
          className={iconBtn}
          onClick={() => {
            sfx.init();
            setSettings({ sound: !settings.sound });
          }}
          aria-label={settings.sound ? 'Mute sound' : 'Unmute sound'}
        >
          <IconSound off={!settings.sound} />
        </button>
        <button
          className={iconBtn}
          onClick={() => setSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          aria-label="Toggle light / dark theme"
        >
          {settings.theme === 'dark' ? <IconSun /> : <IconMoon />}
        </button>
        <button className={iconBtn} onClick={() => setUi({ showRules: true })} aria-label="How to play">
          <IconBook />
        </button>
        <button
          className={iconBtn}
          onClick={() => setUi({ showCollection: true })}
          aria-label="Browse all 60 cards"
        >
          <IconGrid />
        </button>
        {game && (
          <>
            <button
              className={iconBtn}
              onClick={() => setUi({ showChat: !ui.showChat, showLog: false })}
              aria-label="Toggle in-game chat"
              aria-pressed={ui.showChat}
            >
              <IconChat />
            </button>
            <button
              className={`${iconBtn} xl:hidden`}
              onClick={() => setUi({ showLog: !ui.showLog, showChat: false })}
              aria-label="Toggle match log"
            >
              <IconLog />
            </button>
            <button
              className={iconBtn}
              onClick={() => {
                sfx.click();
                toSetup();
              }}
              aria-label="Restart — back to setup"
            >
              <IconRestart />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
