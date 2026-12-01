/**
 * Khela Hobe TCG — card face.
 * Same 1:1.4 ratio and Midnight Parliament frame language as the voting
 * game, plus a rarity-coloured frame, edition badge and a stats strip.
 * Unowned cards render greyed with a silhouette.
 */
'use client';

import { getCard } from '../../game/cards';
import { Portrait } from '../../game/avatar';
import { getTcgCharacter } from '../../game/tcg/roles';
import { RARITY_COLOR, ROLE_LABEL, type CardInstance, type Edition, type Rarity } from '../../game/tcg/types';

const EDITION_BADGE: Record<Edition, string> = {
  Standard: 'STD',
  'Alternate Art': 'ALT',
  'Full Art': 'FULL',
  Holographic: 'HOLO',
  'Secret Art': 'SECRET',
  'Limited Edition': 'LIMITED',
};

export function RarityChip({ rarity }: { rarity: Rarity }) {
  return (
    <span
      className="inline-block rounded-full px-2 py-px text-[9px] font-bold uppercase tracking-[0.08em]"
      style={{ backgroundColor: `${RARITY_COLOR[rarity]}26`, color: RARITY_COLOR[rarity] }}
    >
      {rarity}
    </span>
  );
}

export function TcgCard({
  cardId,
  instance,
  size = 'md',
  unowned = false,
  selected = false,
  onClick,
}: {
  cardId: string;
  instance?: CardInstance | null;
  size?: 'sm' | 'md' | 'lg';
  unowned?: boolean;
  selected?: boolean;
  onClick?: () => void;
}) {
  const card = getCard(cardId);
  const tcg = getTcgCharacter(cardId);
  const rarity = instance?.rarity ?? tcg.rarity;
  const edition = instance?.edition;
  const width = size === 'sm' ? 'w-[104px] sm:w-[132px]' : size === 'lg' ? 'w-[200px] sm:w-[240px]' : 'w-[132px] sm:w-[180px]';

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      aria-label={onClick ? `TCG card: ${card.name}` : undefined}
      className={`${width} ${onClick ? 'cursor-pointer' : ''} shrink-0`}
      style={{ aspectRatio: '5 / 7' }}
    >
      <div
        className={`relative flex h-full w-full flex-col overflow-hidden rounded-[10px] border-2 bg-cardface shadow-[0_10px_30px_rgba(0,0,0,0.45)] sm:rounded-[12px] ${
          selected ? 'ring-2 ring-accent' : ''
        } ${unowned ? 'opacity-50 saturate-[0.2]' : ''}`}
        style={{ borderColor: unowned ? 'rgba(255,255,255,0.12)' : `${RARITY_COLOR[rarity]}88` }}
      >
        {/* party accent strip */}
        <div className="absolute inset-x-0 top-0 z-10 h-[3px]" style={{ backgroundColor: card.color, opacity: 0.85 }} />
        {/* portrait */}
        <div className="relative h-[46%] w-full shrink-0">
          {unowned ? (
            <div className="flex h-full w-full items-center justify-center bg-surface">
              <span className="font-display text-4xl font-extrabold text-muted/50">?</span>
            </div>
          ) : (
            <Portrait cardId={card.id} config={card.avatar} className="h-full w-full" title={card.name} />
          )}
          {edition && edition !== 'Standard' && (
            <span className="absolute right-1 top-1 rounded bg-black/70 px-1.5 py-px text-[8px] font-bold uppercase tracking-wide text-amber">
              {EDITION_BADGE[edition]}
            </span>
          )}
        </div>
        {/* nameplate */}
        <div className="flex items-center gap-2 border-t border-line bg-cardface px-2 py-1.5">
          <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full ring-2 ring-ink/25">
            {unowned ? (
              <div className="h-full w-full bg-surface" />
            ) : (
              <Portrait cardId={card.id} config={card.avatar} className="h-full w-full" title={card.name} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="line-clamp-2 font-display text-[12px] font-bold leading-tight text-ink sm:text-[13px]">
              {card.name}
            </div>
            <RarityChip rarity={rarity} />
          </div>
        </div>
        {/* stats strip */}
        <div className="mt-auto grid grid-cols-4 gap-px border-t border-line bg-surface/60 px-1 py-1.5 text-center">
          {[
            ['HP', tcg.stats.hp],
            ['ATK', tcg.stats.attack],
            ['DEF', tcg.stats.defence],
            ['SPD', tcg.stats.speed],
          ].map(([label, value]) => (
            <div key={label as string}>
              <div className="text-[8px] font-bold uppercase tracking-wide text-muted">{label}</div>
              <div className="text-[13px] font-bold tabular-nums text-ink">{value}</div>
            </div>
          ))}
        </div>
        <div className="border-t border-line px-2 py-1 text-center text-[9px] font-semibold uppercase tracking-[0.08em] text-muted">
          {ROLE_LABEL[tcg.role]}
        </div>
      </div>
    </div>
  );
}
