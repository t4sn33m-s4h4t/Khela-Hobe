/**
 * Khela Hobe TCG — Online collection, packs & decks.
 * Everything here reads/writes the SERVER inventory (online account).
 * The bot-play collection on this device is separate and untouched.
 */
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  createDeck,
  getCharacters,
  getCollection,
  getDecks,
  getMe,
  getPacks,
  openPack,
  validateOnlineDeck,
  type OnlineCardInstance,
  type OnlineCharacter,
  type OnlineDeck,
  type OnlinePackDef,
} from '../../../../game/tcg/onlineApi';
import { useOnlineSession } from '../../../../game/tcg/onlineSession';
import { ApiErrorBox, AuthPanel, ModeBanner } from '../../../../components/tcg/OnlineShared';
import { RarityChip } from '../../../../components/tcg/TcgCard';

export default function OnlineCollectionPage() {
  const hydrate = useOnlineSession((s) => s.hydrate);
  const hydrated = useOnlineSession((s) => s.hydrated);
  const user = useOnlineSession((s) => s.user);

  const [packs, setPacks] = useState<OnlinePackDef[]>([]);
  const [collection, setCollection] = useState<OnlineCardInstance[]>([]);
  const [characters, setCharacters] = useState<Map<string, OnlineCharacter>>(new Map());
  const [decks, setDecks] = useState<OnlineDeck[]>([]);
  const [coins, setCoins] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [lastOpened, setLastOpened] = useState<OnlineCardInstance[] | null>(null);
  const [deckName, setDeckName] = useState('');
  const [deckPicked, setDeckPicked] = useState<string[]>([]);
  const [deckError, setDeckError] = useState<string | null>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const refresh = async () => {
    const [col, deckRes, me] = await Promise.all([getCollection(), getDecks(), getMe()]);
    setCollection(col.collection);
    setDecks(deckRes);
    setCoins(me.user.coins);
  };

  useEffect(() => {
    if (!hydrated || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const [packRes, chars] = await Promise.all([getPacks(), getCharacters()]);
        if (cancelled) return;
        setPacks(packRes);
        setCharacters(new Map(chars.map((c) => [c.id, c])));
        await refresh();
      } catch (e) {
        if (!cancelled) setError(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, user]);

  if (!hydrated) return <p className="text-muted">Loading…</p>;
  if (!user) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl font-extrabold">Online collection</h1>
        <ModeBanner mode="online" />
        <AuthPanel />
      </div>
    );
  }
  if (loading) return <p className="text-muted">Loading…</p>;

  const doOpenPack = async (packId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await openPack(packId);
      setLastOpened(res.cards);
      setCoins(res.coins);
      await refresh();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const unique = new Set(collection.map((c) => c.characterId)).size;
  const deckValidation = validateOnlineDeck(deckPicked, collection);

  const toggleDeckPick = (instanceId: string) => {
    const inst = collection.find((c) => c.instanceId === instanceId);
    if (!inst) return;
    if (deckPicked.includes(instanceId)) {
      setDeckPicked((p) => p.filter((x) => x !== instanceId));
      return;
    }
    const copies = deckPicked.filter(
      (id) => collection.find((c) => c.instanceId === id)?.characterId === inst.characterId,
    ).length;
    if (copies >= 3) {
      setDeckError(`Max 3 copies of ${inst.name}.`);
      return;
    }
    if (deckPicked.length >= 20) {
      setDeckError('Deck is full at 20 cards.');
      return;
    }
    setDeckError(null);
    setDeckPicked((p) => [...p, instanceId]);
  };

  const saveDeck = async () => {
    if (!deckValidation.valid) {
      setDeckError(deckValidation.errors.join(' '));
      return;
    }
    setBusy(true);
    setDeckError(null);
    setError(null);
    try {
      await createDeck(deckName.trim() || `Deck ${decks.length + 1}`, deckPicked);
      setDeckPicked([]);
      setDeckName('');
      setDecks(await getDecks());
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const grouped = [...new Map(collection.map((c) => [c.characterId, c])).values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl font-extrabold">Online collection &amp; packs</h1>
        <p className="mt-2 text-sm text-muted">
          {user.username} · <span className="font-bold text-amber">{coins ?? '—'} coins (online)</span> · {unique}{' '}
          unique cards · {collection.length} total copies. Server inventory only.
        </p>
        <div className="mt-3">
          <ModeBanner mode="online" />
        </div>
      </section>

      <ApiErrorBox error={error} />

      <section className="grid gap-4 sm:grid-cols-2">
        {packs.map((pack) => (
          <div key={pack.id} className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-display text-xl font-bold">{pack.name}</h2>
              <span className="rounded-full bg-amber/15 px-3 py-1 text-sm font-bold tabular-nums text-amber">
                {pack.price} 🪙
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {pack.cardsPerPack} cards per pack
              {pack.guarantee ? ` · guaranteed ${pack.guarantee} or better` : ' · no guarantee'}
              {pack.id === 'event' ? ' · only while an event is active' : ''}
            </p>
            <div className="mt-3 space-y-1">
              {Object.entries(pack.rates).map(([r, rate]) => (
                <div key={r} className="flex items-center gap-2 text-xs">
                  <span className="w-20 font-semibold">{r}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-bg">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${rate * 100}%` }} />
                  </div>
                  <span className="w-10 text-right tabular-nums text-muted">{Math.round(rate * 100)}%</span>
                </div>
              ))}
            </div>
            <button
              onClick={() => void doOpenPack(pack.id)}
              disabled={busy || coins === null || coins < pack.price}
              className="mt-4 h-11 w-full rounded-xl bg-accent text-sm font-bold text-white disabled:opacity-40"
            >
              Open {pack.name} — {pack.price} coins
            </button>
          </div>
        ))}
      </section>

      {lastOpened && (
        <section className="rounded-2xl border border-amber/40 bg-surface p-5" aria-live="polite">
          <h2 className="font-display text-lg font-bold">Your pack — pulled cards</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {lastOpened.map((c) => (
              <li key={c.instanceId} className="flex flex-wrap gap-2">
                <span className="font-bold">{c.name}</span>
                <RarityChip rarity={c.rarity} />
                <span className="text-muted">{c.edition}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            A 4th+ copy of a character refunds 10 coins (server-side). Cards are already in your online collection.
          </p>
        </section>
      )}

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Your online cards</h2>
        {grouped.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No cards yet — open a pack above.</p>
        ) : (
          <ul className="mt-3 space-y-1 text-sm">
            {grouped.map((c) => {
              const count = collection.filter((x) => x.characterId === c.characterId).length;
              const ch = characters.get(c.characterId);
              return (
                <li key={c.characterId} className="flex flex-wrap items-center gap-2 border-b border-line/60 pb-1">
                  <span className="flex-1 font-bold">
                    {c.name}
                    {count > 1 && <span className="ml-1 text-xs text-muted">×{count}</span>}
                  </span>
                  <RarityChip rarity={c.rarity} />
                  <span className="text-xs text-muted tabular-nums">
                    {ch ? `${ch.hp} HP · ${ch.attack} ATK · ${ch.defence} DEF · ${ch.speed} SPD` : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Online decks ({deckPicked.length}/20 picked)</h2>
        <p className="mt-1 text-sm text-muted">
          Exactly 20 cards · max 3 copies of one character. Decks are stored server-side and validated there too.
        </p>
        {decks.map((d) => (
          <div key={d.deckId} className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-bg px-3 py-2.5">
            <span className="flex-1 text-sm font-bold">
              {d.name} <span className="font-normal text-muted">({d.cards.length} cards)</span>
              {d.isStarter && <span className="ml-2 text-xs font-bold uppercase text-amber">Starter</span>}
            </span>
          </div>
        ))}
        <div className="mt-4 flex gap-2">
          <input
            value={deckName}
            onChange={(e) => setDeckName(e.target.value)}
            placeholder="Deck name"
            aria-label="Deck name"
            className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-sm"
          />
          <button
            onClick={() => void saveDeck()}
            disabled={busy || !deckValidation.valid}
            className="h-11 rounded-xl bg-accent px-4 text-sm font-bold text-white disabled:opacity-40"
          >
            Save deck
          </button>
        </div>
        {deckError && (
          <p className="mt-2 text-sm font-semibold text-danger" role="alert">{deckError}</p>
        )}
        {!deckValidation.valid && deckPicked.length > 0 && !deckError && (
          <p className="mt-2 text-xs text-muted">{deckValidation.errors.join(' ')}</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {deckPicked.map((id) => {
            const inst = collection.find((c) => c.instanceId === id);
            if (!inst) return null;
            return (
              <button
                key={id}
                onClick={() => setDeckPicked((p) => p.filter((x) => x !== id))}
                className="rounded-full bg-accent/15 px-3 py-1.5 text-xs font-bold"
                title="Tap to remove"
              >
                {inst.name} ×
              </button>
            );
          })}
        </div>
        <div className="mt-4 space-y-1">
          {grouped.map((c) => {
            const copies = collection.filter((x) => x.characterId === c.characterId);
            return (
              <div key={c.characterId} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-40 truncate font-semibold">{c.name}</span>
                <div className="flex flex-wrap gap-1">
                  {copies.map((inst) => (
                    <button
                      key={inst.instanceId}
                      onClick={() => toggleDeckPick(inst.instanceId)}
                      aria-pressed={deckPicked.includes(inst.instanceId)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                        deckPicked.includes(inst.instanceId) ? 'bg-accent text-white' : 'border border-line bg-bg'
                      }`}
                    >
                      {inst.rarity} · {inst.edition}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-muted">
          Ready to fight? <Link href="/tcg/online/lobby" className="font-bold text-accent underline">Head to the ranked lobby →</Link>
        </p>
      </section>
    </div>
  );
}
