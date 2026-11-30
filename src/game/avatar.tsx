import { useId, useState } from 'react';
import type { AvatarConfig } from './cards';
import { PHOTOS } from './photos';

/**
 * A card's portrait: the real photo when one exists (free license, from
 * Wikipedia / Wikimedia Commons), otherwise the illustrated SVG avatar.
 * A photo that fails to load falls back to the illustration — never a
 * broken image.
 */
export function Portrait({
  cardId,
  config,
  className,
  title,
}: {
  cardId: string;
  config: AvatarConfig;
  className?: string;
  title?: string;
}) {
  const photo = PHOTOS[cardId];
  const [failed, setFailed] = useState(false);
  if (photo && !failed) {
    return (
      <img
        src={photo.src}
        alt={title ?? 'Portrait'}
        className={className}
        style={{ objectFit: 'cover' }}
        draggable={false}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }
  return <Avatar config={config} className={className} title={title} />;
}

/** Does this card have a real photo? */
export function hasPhoto(cardId: string): boolean {
  return Boolean(PHOTOS[cardId]);
}

/**
 * Parametric flat-vector portrait. One consistent illustrated style for all
 * 60 politicians: head-and-shoulders, facing forward, duotone background.
 * No photos, no external images — pure inline SVG.
 */
export function Avatar({
  config,
  className,
  title,
}: {
  config: AvatarConfig;
  className?: string;
  title?: string;
}) {
  const patternId = useId();
  const { skin, hair, hairColor, facialHair, glasses, shirt, bg, scarf } = config;

  const skinDark = shade(skin, -18);

  return (
    <svg
      viewBox="0 0 200 200"
      className={className}
      role="img"
      aria-label={title ?? 'Portrait'}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <pattern id={patternId} width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.6" fill="#FFFFFF" fillOpacity="0.07" />
        </pattern>
      </defs>

      {/* background */}
      <rect width="200" height="200" fill={bg} />
      <rect width="200" height="200" fill={`url(#${patternId})`} />
      <circle cx="168" cy="26" r="52" fill="#FFFFFF" fillOpacity="0.05" />
      <circle cx="18" cy="170" r="40" fill="#FFFFFF" fillOpacity="0.04" />

      {/* hijab / scarf behind the head */}
      {hair === 'hijab' && (
        <path
          d="M100 22 C56 22 44 66 44 108 L44 200 L156 200 L156 108 C156 66 144 22 100 22 Z"
          fill={scarf ?? shirt}
        />
      )}

      {/* shoulders / clothing */}
      <path
        d="M34 200 L34 172 Q34 152 58 147 L142 147 Q166 152 166 172 L166 200 Z"
        fill={shirt}
      />
      <path d="M88 147 L100 162 L112 147 L112 200 L88 200 Z" fill="#00000022" />
      <path d="M92 147 L100 158 L108 147" fill="none" stroke="#FFFFFF" strokeOpacity="0.25" strokeWidth="2" />

      {/* neck */}
      <rect x="90" y="126" width="20" height="26" rx="6" fill={skinDark} />

      {/* ears */}
      <ellipse cx="59" cy="96" rx="7" ry="10" fill={skin} />
      <ellipse cx="141" cy="96" rx="7" ry="10" fill={skin} />

      {/* head */}
      <ellipse cx="100" cy="92" rx="41" ry="47" fill={skin} />

      {/* hijab face frame */}
      {hair === 'hijab' && (
        <path
          d="M100 34 C74 34 62 56 62 88 C62 118 74 138 100 138 C126 138 138 118 138 88 C138 56 126 34 100 34 Z"
          fill="none"
          stroke={scarf ?? shirt}
          strokeWidth="10"
        />
      )}

      {/* hair */}
      {hair === 'short' && (
        <path d="M59 92 Q58 46 100 44 Q142 46 141 92 Q138 62 100 60 Q62 62 59 92 Z" fill={hairColor} />
      )}
      {hair === 'side' && (
        <path
          d="M59 90 Q57 44 100 43 Q143 44 141 88 Q128 58 104 58 Q84 58 72 66 Q62 74 59 90 Z"
          fill={hairColor}
        />
      )}
      {hair === 'wavy' && (
        <path
          d="M59 92 Q56 46 78 44 Q86 38 96 44 Q106 36 116 44 Q136 42 141 92 Q138 60 100 58 Q62 60 59 92 Z"
          fill={hairColor}
        />
      )}
      {hair === 'curly' && (
        <g fill={hairColor}>
          <circle cx="70" cy="56" r="11" />
          <circle cx="86" cy="47" r="12" />
          <circle cx="104" cy="44" r="12" />
          <circle cx="122" cy="48" r="11" />
          <circle cx="134" cy="60" r="10" />
          <path d="M59 92 Q58 52 100 50 Q142 52 141 92 Q138 62 100 60 Q62 62 59 92 Z" />
        </g>
      )}
      {hair === 'cap' && (
        <path
          d="M63 80 Q64 46 100 46 Q136 46 137 80 Q120 64 100 64 Q80 64 63 80 Z"
          fill={scarf ?? '#E8E2D0'}
        />
      )}
      {hair === 'bald' && (
        <path d="M66 62 Q78 46 100 46 Q122 46 134 62" fill="none" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="4" strokeLinecap="round" />
      )}

      {/* eyebrows */}
      <rect x="76" y="84" width="16" height="3.4" rx="1.7" fill={hairColor} />
      <rect x="108" y="84" width="16" height="3.4" rx="1.7" fill={hairColor} />

      {/* eyes */}
      <circle cx="84" cy="94" r="3.6" fill="#1F2430" />
      <circle cx="116" cy="94" r="3.6" fill="#1F2430" />
      <circle cx="85.4" cy="92.6" r="1.2" fill="#FFFFFF" />
      <circle cx="117.4" cy="92.6" r="1.2" fill="#FFFFFF" />

      {/* glasses */}
      {glasses === 'round' && (
        <g fill="none" stroke="#14161F" strokeWidth="2.6">
          <circle cx="84" cy="94" r="11" />
          <circle cx="116" cy="94" r="11" />
          <path d="M95 94 L105 94" />
          <path d="M73 94 L64 92" />
          <path d="M127 94 L136 92" />
        </g>
      )}
      {glasses === 'square' && (
        <g fill="none" stroke="#14161F" strokeWidth="2.6">
          <rect x="73" y="84" width="22" height="19" rx="4" />
          <rect x="105" y="84" width="22" height="19" rx="4" />
          <path d="M95 93 L105 93" />
          <path d="M73 93 L64 91" />
          <path d="M127 93 L136 91" />
        </g>
      )}

      {/* nose */}
      <path d="M100 96 L98 108 Q100 111 103 108" fill="none" stroke={skinDark} strokeWidth="2.4" strokeLinecap="round" />

      {/* beard / moustache */}
      {facialHair === 'beard' && (
        <path
          d="M63 100 Q64 140 100 142 Q136 140 137 100 Q134 126 100 128 Q66 126 63 100 Z"
          fill={hairColor}
        />
      )}
      {facialHair === 'beard' && (
        <path d="M90 120 Q100 125 110 120" fill="none" stroke={skin} strokeWidth="3" strokeLinecap="round" />
      )}
      {facialHair === 'moustache' && (
        <g fill={hairColor}>
          <ellipse cx="92" cy="114" rx="9" ry="3.4" />
          <ellipse cx="108" cy="114" rx="9" ry="3.4" />
        </g>
      )}

      {/* mouth */}
      <path
        d="M90 121 Q100 127 110 121"
        fill="none"
        stroke={facialHair === 'beard' ? skin : '#7A4A3A'}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Darken (negative) or lighten (positive) a hex colour by percent. */
function shade(hex: string, percent: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, (n >> 16) + Math.round((255 * percent) / 100)));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + Math.round((255 * percent) / 100)));
  const b = Math.min(255, Math.max(0, (n & 0xff) + Math.round((255 * percent) / 100)));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
