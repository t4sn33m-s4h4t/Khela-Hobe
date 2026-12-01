/**
 * Khela Hobe TCG — Dev panel (/tcg/dev).
 * Roster table with stats + balance simulation report, editable pack-rate
 * config and economy config (saved to the TCG save as overrides).
 */
'use client';

import { useMemo, useState } from 'react';
import { CARDS, getCard } from '../../../game/cards';
import { ECONOMY, PACKS, effectivePackDef, type PackType } from '../../../game/tcg/config';
import { runBalanceSim, type SimResult } from '../../../game/tcg/battle';
import { getTcgCharacter } from '../../../game/tcg/roles';
import { useTcgStore } from '../../../game/tcg/store';
import { RARITY_ORDER, type Rarity } from '../../../game/tcg/types';

export default function DevPage() {
  const data = useTcgStore((s) => s.data);
  const setConfigOverride = useTcgStore((s) => s.setConfigOverride);
  const [sim, setSim] = useState<{ results: SimResult[]; tuned: string[]; iterations: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const roster = useMemo(
    () =>
      CARDS.map((c) => {
        const t = getTcgCharacter(c.id);
        const simRow = sim?.results.find((r) => r.cardId === c.id);
        return { card: c, tcg: t, sim: simRow };
      }),
    [sim],
  );

  if (!data) return <p className="text-muted">Loading…</p>;

  const runSim = () => {
    setRunning(true);
    // Defer so the button state paints before the heavy sim runs.
    setTimeout(() => {
      const result = runBalanceSim(10, 20261201);
      setSim(result);
      setRunning(false);
    }, 50);
  };

  const savePackRate = (pack: PackType, rarity: Rarity, value: number) => {
    const def = effectivePackDef(pack, data.configOverrides);
    const rates = { ...def.rates, [rarity]: Math.max(0, Math.min(1, value)) };
    const total = Object.values(rates).reduce((a, b) => a + b, 0);
    const normalized = Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, v / total])) as Record<Rarity, number>;
    setConfigOverride(`pack:${pack}`, { ...def, rates: normalized });
    setSaved(`${PACKS[pack].name} rates updated (normalised to 100%).`);
  };

  const saveEconomy = (key: keyof typeof ECONOMY, value: number) => {
    const current = (data.configOverrides.economy as Record<string, unknown> | undefined) ?? {};
    setConfigOverride('economy', { ...current, [key]: value });
    setSaved(`Economy: ${key} set to ${value}.`);
  };

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl font-extrabold">Dev panel</h1>
        <p className="mt-2 text-sm text-muted">
          Roster, balance simulation and live config. Config edits are stored in your TCG save as overrides and take
          effect immediately.
        </p>
        {saved && <p className="mt-2 rounded-xl bg-accent/15 p-3 text-sm font-semibold text-ink" role="status">{saved}</p>}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">Balance simulation</h2>
          <button
            onClick={runSim}
            disabled={running}
            className="h-11 rounded-xl bg-accent px-5 text-sm font-bold text-white disabled:opacity-40"
          >
            {running ? 'Running…' : 'Run round-robin sim'}
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">
          All-vs-all auto-battles (10 sims per pairing in the browser; the test suite runs 40). Target band: every
          character&apos;s win rate within 35–65%. Outliers are auto-tuned within a ±10% stat band — never changing
          role, abilities or rarity.
        </p>
        {sim && (
          <div className="mt-3">
            <p className="text-sm">
              Iterations: {sim.iterations} · Characters auto-tuned:{' '}
              {sim.tuned.length === 0 ? 'none — roster is in balance' : sim.tuned.map((id) => getCard(id).name).join(', ')}
            </p>
            <p className="text-sm text-muted">
              Win-rate range: {Math.round(Math.min(...sim.results.map((r) => r.winRate)) * 100)}% –{' '}
              {Math.round(Math.max(...sim.results.map((r) => r.winRate)) * 100)}% · Mean rarity win rate —{' '}
              {RARITY_ORDER.map((r) => {
                const rows = sim.results.filter((x) => x.rarity === r);
                const avg = rows.reduce((a, x) => a + x.winRate, 0) / Math.max(1, rows.length);
                return `${r} ${Math.round(avg * 100)}%`;
              }).join(' · ')}
            </p>
          </div>
        )}
      </section>

      <section className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
              <th className="px-4 py-3">Character</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Rarity</th>
              <th className="px-4 py-3">HP</th>
              <th className="px-4 py-3">ATK</th>
              <th className="px-4 py-3">DEF</th>
              <th className="px-4 py-3">SPD</th>
              <th className="px-4 py-3">Win rate</th>
            </tr>
          </thead>
          <tbody>
            {roster.map(({ card, tcg, sim: simRow }) => (
              <tr key={card.id} className="border-b border-line/60">
                <td className="px-4 py-2 font-semibold">{card.name}</td>
                <td className="px-4 py-2 text-muted">{tcg.role}</td>
                <td className="px-4 py-2">{tcg.rarity}</td>
                <td className="px-4 py-2 tabular-nums">{tcg.stats.hp}</td>
                <td className="px-4 py-2 tabular-nums">{tcg.stats.attack}</td>
                <td className="px-4 py-2 tabular-nums">{tcg.stats.defence}</td>
                <td className="px-4 py-2 tabular-nums">{tcg.stats.speed}</td>
                <td className="px-4 py-2 tabular-nums">
                  {simRow ? (
                    <span className={simRow.winRate < 0.35 || simRow.winRate > 0.65 ? 'font-bold text-danger' : ''}>
                      {Math.round(simRow.winRate * 100)}%
                      {simRow.tuned ? ' (tuned)' : ''}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Pack rates (editable)</h2>
        <p className="mt-1 text-xs text-muted">Enter a rate as a decimal (0.60 = 60%). Values are normalised to 100% on save.</p>
        <div className="mt-4 space-y-4">
          {(Object.keys(PACKS) as PackType[]).map((pack) => {
            const def = effectivePackDef(pack, data.configOverrides);
            return (
              <div key={pack}>
                <h3 className="text-sm font-bold">{def.name} — {def.price} coins · guarantee: {def.guarantee ?? 'none'}</h3>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {RARITY_ORDER.map((r) => (
                    <label key={r} className="text-xs text-muted">
                      {r}
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="1"
                        defaultValue={def.rates[r].toFixed(2)}
                        onBlur={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isNaN(v)) savePackRate(pack, r, v);
                        }}
                        className="mt-1 h-10 w-full rounded-lg border border-line bg-bg px-2 text-sm text-ink"
                      />
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Economy (editable)</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {(
            [
              ['battleWinCoins', 'Battle win coins'],
              ['battleLossCoins', 'Battle loss coins'],
              ['dailyLoginCoins', 'Daily login coins'],
              ['dailyBattleCoinCap', 'Daily battle coin cap'],
              ['dailyMissionCoinCap', 'Daily mission coin cap'],
              ['weeklyChallengeCoins', 'Weekly challenge coins'],
            ] as [keyof typeof ECONOMY, string][]
          ).map(([key, label]) => (
            <label key={key} className="text-xs text-muted">
              {label}
              <input
                type="number"
                min="0"
                defaultValue={String((data.configOverrides.economy as Record<string, unknown> | undefined)?.[key] ?? ECONOMY[key])}
                onBlur={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) saveEconomy(key, v);
                }}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-bg px-2 text-sm text-ink"
              />
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
