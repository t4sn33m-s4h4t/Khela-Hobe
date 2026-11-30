import { motion } from 'motion/react';
import { Avatar } from '../game/avatar';
import type { CardData } from '../game/cards';

export type CardSize = 'hand' | 'arena' | 'collection' | 'modal';

const SIZE_CLASSES: Record<CardSize, string> = {
  hand: 'w-[104px] sm:w-[150px]',
  arena: 'w-[132px] sm:w-[208px]',
  collection: 'w-[132px] sm:w-[180px]',
  modal: 'w-[200px] sm:w-[240px]',
};

export function CardBack({ className = '' }: { className?: string }) {
  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden rounded-[10px] border-2 border-[#FFFFFF26] bg-[#141A30] sm:rounded-[12px] ${className}`}
      style={{ aspectRatio: '5 / 7' }}
    >
      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1.4px)',
          backgroundSize: '10px 10px',
        }}
      />
      <div className="absolute inset-2 rounded-[8px] border border-amber/50" />
      <div className="relative text-center">
        <div className="font-display text-4xl font-extrabold tracking-tight text-amber">KH</div>
        <div className="mt-1 text-[9px] font-semibold uppercase tracking-[0.3em] text-[#C9CEDD]/70">
          Khela Hobe
        </div>
      </div>
    </div>
  );
}

interface PlayingCardProps {
  card: CardData;
  size?: CardSize;
  faceDown?: boolean;
  /** 3D flip to the card back (duel loser) */
  flipped?: boolean;
  selected?: boolean;
  playable?: boolean;
  disabled?: boolean;
  winner?: boolean;
  onClick?: () => void;
  layoutId?: string;
  dimmed?: boolean;
}

export function PlayingCard({
  card,
  size = 'hand',
  faceDown = false,
  flipped = false,
  selected = false,
  playable = false,
  disabled = false,
  winner = false,
  onClick,
  layoutId,
  dimmed = false,
}: PlayingCardProps) {
  const showBack = faceDown || flipped;

  const face = (
    <div className="perspective-1000 h-full w-full">
      <motion.div
        className="preserve-3d relative h-full w-full"
        animate={{ rotateY: showBack ? 180 : 0 }}
        transition={{ duration: 0.6, ease: 'easeInOut' }}
      >
        {/* ---- front face ---- */}
        <div
          className={`backface-hidden absolute inset-0 overflow-hidden rounded-[10px] border-2 bg-cardface shadow-[0_10px_30px_rgba(0,0,0,0.45)] sm:rounded-[12px] ${
            winner
              ? 'border-amber shadow-[0_0_28px_rgba(255,176,32,0.55)]'
              : 'border-line'
          } ${selected ? 'ring-2 ring-accent' : ''} ${
            playable && !disabled ? 'ring-1 ring-accent/70' : ''
          } ${dimmed ? 'opacity-40 saturate-50' : ''}`}
        >
          {/* party accent strip */}
          <div
            className="absolute inset-x-0 top-0 z-10 h-[3px]"
            style={{ backgroundColor: card.color, opacity: 0.85 }}
          />
          {/* portrait — top ~62% */}
          <div className="absolute inset-x-0 top-0 h-[64%]">
            <Avatar config={card.avatar} className="h-full w-full" title={card.name} />
          </div>
          {/* nameplate — bottom ~26% */}
          <div className="absolute inset-x-0 bottom-0 flex h-[30%] items-center gap-2 border-t border-line bg-cardface px-2 py-1.5 sm:gap-2.5 sm:px-2.5">
            <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full ring-2 ring-ink/25 sm:h-10 sm:w-10">
              <Avatar config={card.avatar} className="h-full w-full" title={card.name} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 font-display text-[13px] font-bold leading-tight text-ink sm:text-[15px]">
                {card.name}
              </div>
              <span
                className="mt-1 inline-block rounded-full px-1.5 py-px text-[8px] font-bold uppercase tracking-[0.08em] sm:text-[9px]"
                style={{ backgroundColor: `${card.color}26`, color: card.color }}
              >
                {card.chip}
              </span>
            </div>
          </div>
        </div>

        {/* ---- back face ---- */}
        <div className="backface-hidden absolute inset-0 [transform:rotateY(180deg)]">
          <CardBack className="h-full w-full" />
        </div>
      </motion.div>
    </div>
  );

  const outerClass = `${SIZE_CLASSES[size]} ${onClick ? 'cursor-pointer' : ''} ${
    disabled ? 'cursor-not-allowed' : ''
  }`;

  if (layoutId) {
    return (
      <motion.div
        layoutId={layoutId}
        onClick={onClick}
        whileHover={disabled ? undefined : { y: -6 }}
        className={outerClass}
        style={{ aspectRatio: '5 / 7' }}
        role={onClick ? 'button' : undefined}
        aria-label={onClick ? `Card: ${card.name}` : undefined}
      >
        {face}
      </motion.div>
    );
  }

  return (
    <div
      onClick={onClick}
      className={outerClass}
      style={{ aspectRatio: '5 / 7' }}
      role={onClick ? 'button' : undefined}
      aria-label={onClick ? `Card: ${card.name}` : undefined}
    >
      {face}
    </div>
  );
}
