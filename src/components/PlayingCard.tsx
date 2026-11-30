import { motion } from 'motion/react';
import { Portrait } from '../game/avatar';
import type { CardData } from '../game/cards';

export type CardSize = 'hand' | 'arena' | 'collection' | 'modal';

const SIZE_CLASSES: Record<CardSize, string> = {
  hand: 'w-[104px] sm:w-[150px]',
  arena: 'w-[132px] sm:w-[208px]',
  collection: 'w-[132px] sm:w-[180px]',
  modal: 'w-[200px] sm:w-[240px]',
};

/**
 * Original vector silhouette of the Jatiya Sangsad Bhaban — the National
 * Parliament House in Dhaka, designed by Louis Kahn. The iconic concrete
 * assembly block with its great triangular cutout and circular opening,
 * flanked by the smaller towers, above the lake. Drawn as clean geometric
 * art in the Midnight Parliament palette.
 */
function SangsadArt({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 160"
      className={className}
      role="img"
      aria-label="Jatiya Sangsad Bhaban silhouette"
      preserveAspectRatio="xMidYMid meet"
    >
      {/* lake */}
      <rect x="6" y="136" width="108" height="18" rx="2" fill="#0B0E1A" opacity="0.65" />
      <rect x="18" y="142" width="84" height="2" fill="#FFB020" opacity="0.35" />
      <rect x="30" y="148" width="60" height="2" fill="#7C5CFF" opacity="0.35" />
      {/* left tower */}
      <path d="M14 78 H36 V136 H14 Z" fill="#1A2140" stroke="#7C5CFF" strokeWidth="1.2" />
      <rect x="20" y="88" width="4" height="10" fill="#FFB020" opacity="0.75" />
      <rect x="26" y="88" width="4" height="10" fill="#FFB020" opacity="0.45" />
      <rect x="20" y="106" width="4" height="10" fill="#FFB020" opacity="0.45" />
      <rect x="26" y="106" width="4" height="10" fill="#FFB020" opacity="0.75" />
      {/* right tower */}
      <path d="M84 78 H106 V136 H84 Z" fill="#1A2140" stroke="#7C5CFF" strokeWidth="1.2" />
      <rect x="90" y="88" width="4" height="10" fill="#FFB020" opacity="0.75" />
      <rect x="96" y="88" width="4" height="10" fill="#FFB020" opacity="0.45" />
      <rect x="90" y="106" width="4" height="10" fill="#FFB020" opacity="0.45" />
      <rect x="96" y="106" width="4" height="10" fill="#FFB020" opacity="0.75" />
      {/* central assembly block */}
      <path d="M44 30 H76 V136 H44 Z" fill="#232B4A" stroke="#7C5CFF" strokeWidth="1.5" />
      {/* the great triangular cutout */}
      <path d="M60 44 L74 82 H46 Z" fill="#0B0E1A" stroke="#FFB020" strokeWidth="1.5" />
      {/* circular opening */}
      <circle cx="60" cy="98" r="9" fill="#0B0E1A" stroke="#FFB020" strokeWidth="1.5" />
      {/* slit windows */}
      <rect x="58" y="114" width="4" height="14" fill="#FFB020" opacity="0.8" />
      <rect x="48" y="114" width="3" height="14" fill="#FFB020" opacity="0.4" />
      <rect x="69" y="114" width="3" height="14" fill="#FFB020" opacity="0.4" />
    </svg>
  );
}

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
      <div className="relative flex h-full w-full flex-col items-center justify-center px-2 py-3">
        <SangsadArt className="h-[68%] w-auto max-w-full" />
        <div className="mt-2 text-center">
          <div className="text-[9px] font-semibold uppercase tracking-[0.3em] text-[#C9CEDD]/70">
            Khela Hobe
          </div>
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
  /** duel voting: this card can be tapped to vote for it */
  votable?: boolean;
  /** the viewer already voted for this card */
  votedFor?: boolean;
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
  votable = false,
  votedFor = false,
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
          } ${votable ? 'ring-2 ring-accent/70 hover:ring-accent' : ''} ${
            votedFor ? 'ring-2 ring-amber shadow-[0_0_28px_rgba(255,176,32,0.55)]' : ''
          } ${dimmed ? 'opacity-40 saturate-50' : ''}`}
        >
          {/* party accent strip */}
          <div
            className="absolute inset-x-0 top-0 z-10 h-[3px]"
            style={{ backgroundColor: card.color, opacity: 0.85 }}
          />
          {/* portrait — top ~62% */}
          <div className="absolute inset-x-0 top-0 h-[64%]">
            <Portrait cardId={card.id} config={card.avatar} className="h-full w-full" title={card.name} />
          </div>
          {/* nameplate — bottom ~26% */}
          <div className="absolute inset-x-0 bottom-0 flex h-[30%] items-center gap-2 border-t border-line bg-cardface px-2 py-1.5 sm:gap-2.5 sm:px-2.5">
            <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full ring-2 ring-ink/25 sm:h-10 sm:w-10">
              <Portrait cardId={card.id} config={card.avatar} className="h-full w-full" title={card.name} />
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
