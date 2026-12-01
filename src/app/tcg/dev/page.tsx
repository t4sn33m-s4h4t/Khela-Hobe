/**
 * Khela Hobe TCG — Dev panel (/tcg/dev).
 * Roster table with stats + balance simulation report, editable pack-rate
 * config and economy config (saved to the TCG save as overrides).
 */
'use client';

import { useEffect, useMemo, useState } from 'react';
import { CARDS, getCard } from '../../../game/cards';
import { ECONOMY, PACKS, effectivePackDef, type PackType } from '../../../game/tcg/config';
import { runBalanceSim, type SimResult } from '../../../game/tcg/battle';
import { getTcgCharacter } from '../../../game/tcg/roles';
import { useTcgStore } from '../../../game/tcg/store';
import { RARITY_ORDER, type Rarity } from '../../../game/tcg/types';
import {
  ONLINE_ADMIN_TOKEN_KEY,
  ONLINE_UNPUBLISHED_KEY,
  adminCreateCharacter,
  adminCreateEvent,
  adminGetBattles,
  adminGetTransfers,
  adminGetUsers,
  adminPublishCharacter,
  adminUpdateCharacter,
  getCharacters,
  isOnlineApiError,
  onlineErrorMessage,
  setAdminToken,
  type AdminCharacterResult,
  type AdminUserRow,
} from '../../../game/tcg/onlineApi';
import { useOnlineSession } from '../../../game/tcg/onlineSession';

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

      <OnlineAdminPanel />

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

/* ------------------------------------------------------------------ */
/* Online admin (Phase 6)                                              */
/*                                                                     */
/* The admin token is pasted by the developer, stored in localStorage  */
/* (never committed, never logged), and sent as `x-admin-token`.       */
/* Admin routes ALSO need a logged-in online session: without one the   */
/* Worker returns 401; with a session but no ADMIN_TOKEN secret set in */
/* the Cloudflare dashboard it returns 503 `admin_not_configured`.    */
/* No character is added, removed or replaced without the developer    */
/* approving it in this flow: creation is always unpublished, and the  */
/* roster only changes on Publish.                                     */
/* ------------------------------------------------------------------ */

type AdminStatus = 'unknown' | 'ready' | 'not-configured' | 'forbidden' | 'needs-login';

function readUnpublished(): { id: string; name: string }[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(window.localStorage.getItem(ONLINE_UNPUBLISHED_KEY) ?? '[]') as { id: string; name: string }[];
  } catch {
    return [];
  }
}

function writeUnpublished(list: { id: string; name: string }[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ONLINE_UNPUBLISHED_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

function displayPlayers(battle: Record<string, unknown>): string {
  const players = battle.players;
  if (Array.isArray(players)) {
    return players.map((p) => (p as { username?: string }).username ?? '?').join(' vs ');
  }
  if (typeof players === 'string') {
    try {
      const arr = JSON.parse(players) as { username?: string }[];
      return arr.map((p) => p.username ?? '?').join(' vs ');
    } catch {
      return players;
    }
  }
  return '—';
}

function readStoredAdminToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(ONLINE_ADMIN_TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

function OnlineAdminPanel() {
  const hydrateOnline = useOnlineSession((s) => s.hydrate);
  const onlineUser = useOnlineSession((s) => s.user);
  // Lazily initialised from localStorage (pure reads) — no setState in effects.
  const [tokenInput, setTokenInput] = useState(readStoredAdminToken);
  const [tokenSaved, setTokenSaved] = useState(() => readStoredAdminToken().length > 0);
  const [unpublished, setUnpublished] = useState<{ id: string; name: string }[]>(readUnpublished);
  const [status, setStatus] = useState<AdminStatus>('unknown');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Character creation form
  const [charName, setCharName] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [abilityDescription, setAbilityDescription] = useState('');
  const [abilityName, setAbilityName] = useState('');
  const [abilityKind, setAbilityKind] = useState('damage');
  const [abilityCost, setAbilityCost] = useState('3');
  const [abilityPower, setAbilityPower] = useState('12');
  const [group, setGroup] = useState('Other');
  const [fame, setFame] = useState('1');
  const [bio, setBio] = useState('');
  const [preview, setPreview] = useState<AdminCharacterResult | null>(null);

  // Edit / disable
  const [editId, setEditId] = useState('');
  const [editName, setEditName] = useState('');
  const [editEnabled, setEditEnabled] = useState(true);
  const [editPublished, setEditPublished] = useState(true);

  // Monitors
  const [users, setUsers] = useState<AdminUserRow[] | null>(null);
  const [battles, setBattles] = useState<Record<string, unknown>[] | null>(null);
  const [transfers, setTransfers] = useState<Record<string, unknown>[] | null>(null);

  // Event release
  const [eventName, setEventName] = useState('');
  const [eventStarts, setEventStarts] = useState('');
  const [eventEnds, setEventEnds] = useState('');

  useEffect(() => {
    hydrateOnline();
    // Hand the stored token to the API client (module state, not React
    // state). The input itself is initialised lazily above.
    setAdminToken(readStoredAdminToken() || null);
  }, [hydrateOnline]);

  const saveToken = () => {
    const t = tokenInput.trim();
    setAdminToken(t || null);
    try {
      if (t) window.localStorage.setItem(ONLINE_ADMIN_TOKEN_KEY, t);
      else window.localStorage.removeItem(ONLINE_ADMIN_TOKEN_KEY);
    } catch {
      /* ignore */
    }
    setTokenSaved(Boolean(t));
    setStatus('unknown');
    setNotice(t ? 'Admin token saved on this device (never committed, never logged).' : 'Admin token cleared.');
  };

  const classify = (e: unknown): void => {
    if (isOnlineApiError(e)) {
      if (e.isAdminNotConfigured) setStatus('not-configured');
      else if (e.status === 401) setStatus('needs-login');
      else if (e.status === 403) setStatus('forbidden');
      else setStatus('unknown');
    }
    setError(onlineErrorMessage(e));
  };

  const checkAccess = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminGetUsers();
      setStatus('ready');
      setNotice('Admin access works — ADMIN_TOKEN is set and accepted.');
    } catch (e) {
      classify(e);
    } finally {
      setBusy(false);
    }
  };

  const createCharacter = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminCreateCharacter({
        name: charName.trim(),
        photoUrl: photoUrl.trim(),
        abilityDescription: abilityDescription.trim(),
        abilityName: abilityName.trim() || undefined,
        abilityKind,
        abilityCost: Number(abilityCost) || 0,
        abilityPower: Number(abilityPower) || 0,
        group,
        fame: Number(fame) || 1,
        bio: bio.trim() || undefined,
      });
      setPreview(res);
      setNotice('Character generated — UNPUBLISHED. It is not in the roster until you press Publish.');
    } catch (e) {
      classify(e);
    } finally {
      setBusy(false);
    }
  };

  const publishPreview = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      await adminPublishCharacter(preview.character.id);
      const roster = await getCharacters();
      const inRoster = roster.some((c) => c.id === preview.character.id);
      setNotice(
        inRoster
          ? `${preview.character.name} is published and now appears in the public roster.`
          : `${preview.character.name} published, but not yet visible in the public roster — check the server.`,
      );
      setUnpublished((u) => {
        const next = u.filter((x) => x.id !== preview.character.id);
        writeUnpublished(next);
        return next;
      });
      setPreview(null);
    } catch (e) {
      classify(e);
    } finally {
      setBusy(false);
    }
  };

  const discardPreview = () => {
    if (!preview) return;
    // Creation already persisted the character as unpublished (there is no
    // DELETE endpoint). Keep the id in the drafts list so it can still be
    // published or edited later — it never reaches the roster meanwhile.
    const entry = { id: preview.character.id, name: preview.character.name };
    setUnpublished((u) => {
      const next = u.some((x) => x.id === entry.id) ? u : [...u, entry];
      writeUnpublished(next);
      return next;
    });
    setNotice(
      `${preview.character.name} left UNPUBLISHED (saved in drafts below). It does not appear in the roster or any collection.`,
    );
    setPreview(null);
  };

  const publishDraft = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await adminPublishCharacter(id);
      setNotice(`Character ${id} published.`);
      setUnpublished((u) => {
        const next = u.filter((x) => x.id !== id);
        writeUnpublished(next);
        return next;
      });
    } catch (e) {
      classify(e);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!editId.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await adminUpdateCharacter(editId.trim(), {
        ...(editName.trim() ? { name: editName.trim() } : {}),
        enabled: editEnabled ? 1 : 0,
        published: editPublished ? 1 : 0,
      });
      setNotice(
        `Character ${editId.trim()} updated (${editEnabled ? 'enabled' : 'disabled'}, ${editPublished ? 'published' : 'unpublished'}).`,
      );
    } catch (e) {
      classify(e);
    } finally {
      setBusy(false);
    }
  };

  const loadMonitors = async () => {
    setBusy(true);
    setError(null);
    try {
      const [u, b, t] = await Promise.all([adminGetUsers(), adminGetBattles(), adminGetTransfers()]);
      setUsers(u);
      setBattles(b);
      setTransfers(t);
      setStatus('ready');
    } catch (e) {
      classify(e);
    } finally {
      setBusy(false);
    }
  };

  const createEvent = async () => {
    if (!eventName.trim() || !eventStarts || !eventEnds) {
      setError('Event name, start and end are all required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await adminCreateEvent({
        name: eventName.trim(),
        startsAt: new Date(eventStarts).toISOString(),
        endsAt: new Date(eventEnds).toISOString(),
        packType: 'event',
      });
      setNotice(`Event pack configured: ${res.event.name} (${res.event.id}).`);
    } catch (e) {
      classify(e);
    } finally {
      setBusy(false);
    }
  };

  const statusLine =
    status === 'not-configured'
      ? 'Admin not configured yet — set the ADMIN_TOKEN secret in the Cloudflare dashboard (Worker → Settings → Variables → Secrets).'
      : status === 'needs-login'
        ? 'Log in to your online account first — admin routes need a session as well as the admin token.'
        : status === 'forbidden'
          ? 'The admin token was rejected (wrong token). Check the value in the Cloudflare dashboard.'
          : status === 'ready'
            ? 'Admin access confirmed.'
            : 'Admin status unknown — press “Check admin access”.';

  return (
    <section className="space-y-6 rounded-2xl border border-amber/40 bg-surface p-5">
      <div>
        <h2 className="font-display text-lg font-bold">Online admin</h2>
        <p className="mt-1 text-sm text-muted">
          Server-side administration for the live TCG API. The local roster/balance tools below are unaffected.
        </p>
        <p className="mt-2 rounded-xl bg-bg p-3 text-sm font-semibold" role="status">
          {statusLine}
        </p>
        {notice && (
          <p className="mt-2 rounded-xl bg-accent/15 p-3 text-sm font-semibold" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="mt-2 rounded-xl border border-danger/50 bg-danger/10 p-3 text-sm font-semibold text-danger" role="alert">
            {error}
          </p>
        )}
      </div>

      <div>
        <h3 className="text-sm font-bold">Admin token</h3>
        <p className="mt-1 text-xs text-muted">
          {onlineUser
            ? `Logged in online as ${onlineUser.username}. Paste the ADMIN_TOKEN below — it is stored only in this browser's localStorage, never committed and never shown in logs.`
            : 'Not logged in online — admin routes need a session too. Log in from the online hub first.'}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => {
              setTokenInput(e.target.value);
              setTokenSaved(false);
            }}
            placeholder="Paste ADMIN_TOKEN"
            aria-label="Admin token"
            autoComplete="off"
            className="h-11 min-w-[220px] flex-1 rounded-xl border border-line bg-bg px-3 text-sm"
          />
          <button onClick={saveToken} className="h-11 rounded-xl bg-accent px-4 text-sm font-bold text-white">
            {tokenSaved ? 'Token saved ✓' : 'Save token'}
          </button>
          <button onClick={() => void checkAccess()} disabled={busy || !onlineUser} className="h-11 rounded-xl border border-line bg-bg px-4 text-sm font-bold disabled:opacity-40">
            Check admin access
          </button>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-bold">Create a character — photo + name + ability only</h3>
        <p className="mt-1 text-xs text-muted">
          Role, stats, rarity, passive and ultimate are auto-generated by the server from the same generator as the
          roster. The supplied description becomes the signature ability. Created unpublished — nothing reaches the
          roster until you approve it.
        </p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input value={charName} onChange={(e) => setCharName(e.target.value)} placeholder="Name *" aria-label="Character name" className="h-11 rounded-xl border border-line bg-bg px-3 text-sm" />
          <input value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="Photo URL (Wikimedia Commons) *" aria-label="Photo URL" className="h-11 rounded-xl border border-line bg-bg px-3 text-sm" />
          <input value={abilityName} onChange={(e) => setAbilityName(e.target.value)} placeholder="Ability name (optional)" aria-label="Ability name" className="h-11 rounded-xl border border-line bg-bg px-3 text-sm" />
          <select value={abilityKind} onChange={(e) => setAbilityKind(e.target.value)} aria-label="Ability kind" className="h-11 rounded-xl border border-line bg-bg px-3 text-sm">
            {['damage', 'heal', 'debuff', 'shield', 'energy', 'counter', 'status', 'rally', 'transform'].map((k) => (
              <option key={k} value={k}>{k}</option>
            ))}
          </select>
          <input value={abilityCost} onChange={(e) => setAbilityCost(e.target.value)} type="number" min="0" placeholder="Ability cost (energy)" aria-label="Ability cost" className="h-11 rounded-xl border border-line bg-bg px-3 text-sm" />
          <input value={abilityPower} onChange={(e) => setAbilityPower(e.target.value)} type="number" min="0" placeholder="Ability power" aria-label="Ability power" className="h-11 rounded-xl border border-line bg-bg px-3 text-sm" />
          <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Group" className="h-11 rounded-xl border border-line bg-bg px-3 text-sm">
            {['BNP', 'AL', 'Jamaat', 'NCP', 'Jatiya Party', 'Interim', 'Media', 'Other'].map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <select value={fame} onChange={(e) => setFame(e.target.value)} aria-label="Fame" className="h-11 rounded-xl border border-line bg-bg px-3 text-sm">
            <option value="1">Fame 1</option>
            <option value="2">Fame 2</option>
            <option value="3">Fame 3</option>
          </select>
          <textarea value={abilityDescription} onChange={(e) => setAbilityDescription(e.target.value)} placeholder="Ability description * — e.g. A rousing speech that rallies the crowd." aria-label="Ability description" rows={2} className="rounded-xl border border-line bg-bg px-3 py-2 text-sm sm:col-span-2" />
          <input value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Bio (optional)" aria-label="Bio" className="h-11 rounded-xl border border-line bg-bg px-3 text-sm sm:col-span-2" />
        </div>
        <button
          onClick={() => void createCharacter()}
          disabled={busy || !charName.trim() || !photoUrl.trim() || !abilityDescription.trim()}
          className="mt-2 h-11 rounded-xl bg-accent px-5 text-sm font-bold text-white disabled:opacity-40"
        >
          Generate card preview
        </button>

        {preview && (
          <div className="mt-3 rounded-2xl border border-accent/50 bg-bg p-4" role="status">
            <h4 className="font-display text-base font-bold">
              Preview: {preview.character.name}
            </h4>
            <p className="mt-1 text-sm text-muted">
              ID <code>{preview.character.id}</code> · Role {preview.character.role} · Rarity{' '}
              {preview.character.rarity} · HP {preview.character.hp} · ATK {preview.character.attack} · DEF{' '}
              {preview.character.defence} · SPD {preview.character.speed} · Energy {preview.character.energy} ·{' '}
              {preview.published ? 'Published' : 'UNPUBLISHED — not in the roster'}
            </p>
            <ul className="mt-2 space-y-1 text-sm">
              {preview.abilities.map((a) => (
                <li key={a.id}>
                  <span className="font-bold">{a.name}</span>
                  <span className="text-muted"> — {a.abilityKind} · {a.cost} energy · {a.description}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 rounded-xl bg-surface p-3 text-sm">
              <span className="font-bold">Balance report vs roster ({preview.balance.rosterSize} cards):</span>{' '}
              mean HP {preview.balance.meanHp} · mean ATK {preview.balance.meanAttack} · HP vs mean{' '}
              {preview.balance.hpVsMeanPct > 0 ? '+' : ''}{preview.balance.hpVsMeanPct}% · ATK vs mean{' '}
              {preview.balance.attackVsMeanPct > 0 ? '+' : ''}{preview.balance.attackVsMeanPct}% ·{' '}
              {preview.balance.withinTenPctBand ? 'within the ±10% band ✓' : 'OUTSIDE the ±10% band — review before publishing'}
              <p className="mt-1 text-xs text-muted">{preview.balance.note}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => void publishPreview()} disabled={busy} className="h-11 rounded-xl bg-accent px-5 text-sm font-bold text-white disabled:opacity-40">
                Approve &amp; publish to roster
              </button>
              <button onClick={discardPreview} disabled={busy} className="h-11 rounded-xl border border-line bg-surface px-5 text-sm font-bold disabled:opacity-40">
                Discard (keep unpublished in drafts)
              </button>
            </div>
          </div>
        )}

        {unpublished.length > 0 && (
          <div className="mt-3 rounded-xl border border-line bg-bg p-3">
            <h4 className="text-sm font-bold">Unpublished drafts (never in the roster)</h4>
            <ul className="mt-2 space-y-1 text-sm">
              {unpublished.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-2">
                  <span className="flex-1">{d.name} <span className="text-muted">({d.id})</span></span>
                  <button onClick={() => void publishDraft(d.id)} disabled={busy} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">
                    Publish
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div>
        <h3 className="text-sm font-bold">Edit / disable a character</h3>
        <p className="mt-1 text-xs text-muted">Patch by character id. Disabling hides the character from the roster (enabled=0).</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input value={editId} onChange={(e) => setEditId(e.target.value)} placeholder="Character id" aria-label="Character id to edit" className="h-11 min-w-[160px] flex-1 rounded-xl border border-line bg-bg px-3 text-sm" />
          <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="New name (optional)" aria-label="New name" className="h-11 min-w-[160px] flex-1 rounded-xl border border-line bg-bg px-3 text-sm" />
          <label className="flex h-11 items-center gap-2 rounded-xl border border-line bg-bg px-3 text-sm">
            <input type="checkbox" checked={editEnabled} onChange={(e) => setEditEnabled(e.target.checked)} /> Enabled
          </label>
          <label className="flex h-11 items-center gap-2 rounded-xl border border-line bg-bg px-3 text-sm">
            <input type="checkbox" checked={editPublished} onChange={(e) => setEditPublished(e.target.checked)} /> Published
          </label>
          <button onClick={() => void saveEdit()} disabled={busy || !editId.trim()} className="h-11 rounded-xl bg-accent px-4 text-sm font-bold text-white disabled:opacity-40">
            Save changes
          </button>
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Player activity monitor</h3>
          <button onClick={() => void loadMonitors()} disabled={busy || !onlineUser} className="h-10 rounded-xl border border-line bg-bg px-4 text-sm font-bold disabled:opacity-40">
            Load users, battles &amp; transfers
          </button>
        </div>
        {users && (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase text-muted">
                  <th className="px-2 py-2">User</th>
                  <th className="px-2 py-2">Coins</th>
                  <th className="px-2 py-2">Streak</th>
                  <th className="px-2 py-2">Created</th>
                  <th className="px-2 py-2">Last login</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-line/60">
                    <td className="px-2 py-1.5 font-semibold">{u.username}</td>
                    <td className="px-2 py-1.5 tabular-nums">{u.coins}</td>
                    <td className="px-2 py-1.5 tabular-nums">{u.login_streak}</td>
                    <td className="px-2 py-1.5 text-muted">{String(u.created_at ?? '').slice(0, 10)}</td>
                    <td className="px-2 py-1.5 text-muted">{String(u.last_login ?? '').slice(0, 10) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {battles && (
          <div className="mt-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-muted">Recent battles ({battles.length})</h4>
            <ul className="mt-1 space-y-1 text-sm">
              {battles.slice(0, 10).map((b, i) => (
                <li key={String(b.battle_id ?? b.battleId ?? `battle-${i}`)} className="text-muted">
                  {displayPlayers(b)} · {String(b.mode ?? '')} · {String(b.status ?? '')} ·{' '}
                  {String(b.created_at ?? b.createdAt ?? '').slice(0, 10)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div>
        <h3 className="text-sm font-bold">Transfer history (card-snatching)</h3>
        {transfers ? (
          transfers.length === 0 ? (
            <p className="mt-1 text-sm text-muted">No snatch transfers recorded yet.</p>
          ) : (
            <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto text-sm">
              {transfers.map((t, i) => (
                <li key={String(t.tx_id ?? t.txId ?? `tx-${i}`)} className="flex flex-wrap gap-2 border-b border-line/60 pb-1">
                  <span className="text-muted">{String(t.note ?? 'Snatch transfer')}</span>
                  <span className="text-muted">· {String(t.at ?? '').slice(0, 10)}</span>
                  <span className="font-mono text-xs">{String(t.related_instance_id ?? t.relatedInstanceId ?? '')}</span>
                </li>
              ))}
            </ul>
          )
        ) : (
          <p className="mt-1 text-sm text-muted">Load the activity monitor above to see transfers.</p>
        )}
      </div>

      <div>
        <h3 className="text-sm font-bold">Special event release</h3>
        <p className="mt-1 text-xs text-muted">
          Configures an event pack (400 coins) that is only openable while the event is active.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input value={eventName} onChange={(e) => setEventName(e.target.value)} placeholder="Event name" aria-label="Event name" className="h-11 min-w-[180px] flex-1 rounded-xl border border-line bg-bg px-3 text-sm" />
          <label className="text-xs text-muted">
            Starts
            <input value={eventStarts} onChange={(e) => setEventStarts(e.target.value)} type="datetime-local" aria-label="Event starts" className="mt-1 block h-11 rounded-xl border border-line bg-bg px-3 text-sm" />
          </label>
          <label className="text-xs text-muted">
            Ends
            <input value={eventEnds} onChange={(e) => setEventEnds(e.target.value)} type="datetime-local" aria-label="Event ends" className="mt-1 block h-11 rounded-xl border border-line bg-bg px-3 text-sm" />
          </label>
          <button onClick={() => void createEvent()} disabled={busy || !eventName.trim() || !eventStarts || !eventEnds} className="h-11 self-end rounded-xl bg-accent px-4 text-sm font-bold text-white disabled:opacity-40">
            Configure event pack
          </button>
        </div>
      </div>
    </section>
  );
}
