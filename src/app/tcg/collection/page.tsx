/**
 * Khela Hobe TCG — Collection. Search by name, filter by rarity/edition,
 * sort by name/rarity/date, card detail view, duplicates shown, unowned
 * cards greyed with a silhouette + name.
 */
'use client';

import { useMemo, useState } from 'react';
import { CARDS, getCard } from '../../../game/cards';
import { getTcgCharacter } from '../../../game/tcg/roles';
import { useTcgStore } from '../../../game/tcg/store';
import { EDITIONS, RARITY_ORDER, ROLE_LABEL, type CardInstance, type Rarity, type Edition } from '../../../game/tcg/types';
import { RarityChip, TcgCard } from '../../../components/tcg/TcgCard';

type SortKey = 'name' | 'rarity' | 'date';

export default function CollectionPage() {
  const data = useTcgStore((s) => s.data);
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState<Rarity | 'All'>('All');
  const [edition, setEdition] = useState<Edition | 'All'>('All');
  const [sort, setSort] = useState<SortKey>('name');
  const [detailId, setDetailId] = useState<string | null>(null);

  const rows = useMemo(() => {
    if (!data) return [];
    const ownedByCard = new Map<string, typeof data.card_instances>();
    for (const inst of data.card_instances) {
      const list = ownedByCard.get(inst.cardId) ?? [];
      list.push(inst);
      ownedByCard.set(inst.cardId, list);
    }
    let list = CARDS.map((card) => {
      const instances = ownedByCard.get(card.id) ?? [];
      const filtered = instances.filter(
        (i) => (rarity === 'All' || i.rarity === rarity) && (edition === 'All' || i.edition === edition),
      );
      const latest = [...instances].sort((a, b) => b.acquiredAt.localeCompare(a.acquiredAt))[0];
      return { card, instances: filtered, owned: instances.length > 0, count: instances.length, latest };
    });
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((r) => r.card.name.toLowerCase().includes(q));
    }
    if (rarity !== 'All' || edition !== 'All') {
      list = list.filter((r) => r.instances.length > 0);
    }
    list.sort((a, b) => {
      if (sort === 'name') return a.card.name.localeCompare(b.card.name);
      if (sort === 'rarity') {
        const ra = RARITY_ORDER.indexOf(getTcgCharacter(a.card.id).rarity);
        const rb = RARITY_ORDER.indexOf(getTcgCharacter(b.card.id).rarity);
        return rb - ra;
      }
      const da = a.latest?.acquiredAt ?? '';
      const db = b.latest?.acquiredAt ?? '';
      return db.localeCompare(da);
    });
    return list;
  }, [data, query, rarity, edition, sort]);

  if (!data) return <p className="text-muted">Loading…</p>;

  const unique = new Set(data.card_instances.map((c) => c.cardId)).size;
  const detail = detailId ? rows.find((r) => r.card.id === detailId) : null;

  return (
    <div className="space-y-6">
      <section>
        <h1 className="font-display text-3xl font-extrabold">Collection</h1>
        <p className="mt-2 text-sm text-muted">
          {unique}/60 unique cards · {data.card_instances.length} total copies. Unowned cards are shown greyed — pull
          them from packs.
        </p>
      </section>

      <section className="flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name…"
          aria-label="Search cards by name"
          className="h-11 min-w-[180px] flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
        />
        <select
          value={rarity}
          onChange={(e) => setRarity(e.target.value as Rarity | 'All')}
          aria-label="Filter by rarity"
          className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
        >
          <option value="All">All rarities</option>
          {RARITY_ORDER.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
        <select
          value={edition}
          onChange={(e) => setEdition(e.target.value as Edition | 'All')}
          aria-label="Filter by edition"
          className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
        >
          <option value="All">All editions</option>
          {EDITIONS.map((e) => (
            <option key={e} value={e}>{e}</option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          aria-label="Sort cards"
          className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
        >
          <option value="name">Sort: Name</option>
          <option value="rarity">Sort: Rarity</option>
          <option value="date">Sort: Date acquired</option>
        </select>
      </section>

      <section className="flex flex-wrap gap-3" aria-label="Card collection">
        {rows.map(({ card, instances, owned, count }) => (
          <div key={card.id} className="relative">
            <TcgCard
              cardId={card.id}
              instance={instances[0] ?? null}
              unowned={!owned}
              onClick={() => setDetailId(card.id)}
            />
            {count > 1 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white">
                ×{count}
              </span>
            )}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted">No cards match those filters.</p>}
      </section>

      {detail && (
        <CardDetail
          cardId={detail.card.id}
          instances={detail.instances}
          count={detail.count}
          onClose={() => setDetailId(null)}
        />
      )}
    </div>
  );
}

function CardDetail({
  cardId,
  instances,
  count,
  onClose,
}: {
  cardId: string;
  instances: CardInstance[];
  count: number;
  onClose: () => void;
}) {
  const card = getCard(cardId);
  const tcg = getTcgCharacter(cardId);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-label={`${card.name} details`} onClick={onClose}>
      <div
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-line bg-surface p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex gap-4">
          <TcgCard cardId={cardId} instance={instances[0] ?? null} size="lg" unowned={count === 0} />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-extrabold">{card.name}</h2>
            <p className="mt-1 text-xs text-muted">{card.chip} · {ROLE_LABEL[tcg.role]}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <RarityChip rarity={tcg.rarity} />
              <span className="rounded-full bg-bg px-2 py-px text-[9px] font-bold uppercase tracking-wide text-muted">
                {tcg.stats.hp} HP · {tcg.stats.attack} ATK · {tcg.stats.defence} DEF · {tcg.stats.speed} SPD
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted">{card.bio}</p>
            <p className="mt-2 text-xs text-muted">
              Owned copies: <span className="font-bold text-ink">{count}</span>
              {count === 0 && ' — not pulled yet. Open packs to find this card.'}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Active abilities</h3>
            <ul className="mt-1 space-y-1">
              {tcg.actives.map((a) => (
                <li key={a.id} className="text-sm">
                  <span className="font-bold">{a.name}</span>
                  {a.signature && <span className="ml-1 text-[10px] font-bold uppercase text-amber">Signature</span>}
                  <span className="text-muted"> — {a.cost} energy. {a.description}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Passive</h3>
            <p className="mt-1 text-sm"><span className="font-bold">{tcg.passive.name}</span><span className="text-muted"> — {tcg.passive.description}</span></p>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Ultimate</h3>
            <p className="mt-1 text-sm"><span className="font-bold">{tcg.ultimate.name}</span><span className="text-muted"> — {tcg.ultimate.cost} energy. {tcg.ultimate.description}</span></p>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Upgrade / transform</h3>
            <p className="mt-1 text-sm text-muted">
              {tcg.upgrade.label} — requires owning a {tcg.upgrade.requiresRarity} or better copy of this card.
              Transform is temporary and never consumes the card.
            </p>
          </div>
          {instances.length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Your copies</h3>
              <ul className="mt-1 space-y-1">
                {instances.map((i) => (
                  <li key={i.instanceId} className="text-xs text-muted">
                    {i.rarity} · {i.edition} · acquired {i.acquiredAt.slice(0, 10)} · {i.history.join('; ')}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <button onClick={onClose} className="mt-5 h-11 w-full rounded-xl bg-accent text-sm font-bold text-white">
          Close
        </button>
      </div>
    </div>
  );
}
