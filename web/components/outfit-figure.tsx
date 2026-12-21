import { useId } from 'react';
import { swatchFor } from './garment';
import type { Outfit } from '@/lib/outfits-core';

/**
 * A person just standing, full length, no background. Until the model PNG cutouts arrive (`outfit.cutout`), the figure is
 * built from the shop's own shirt photo (already cut out in /public/preview) on a plain faceless body with drawn trousers
 * and shoes in the outfit's colours. Every figure shares one 860x2600 frame, so any two line up and any cutout can drop in.
 */
export const FIGURE_W = 860;
export const FIGURE_H = 2600;
const SKIN = ['#C9A184', '#D8B596', '#B98A68', '#8E6046'];
const HAIR = ['#2A211C', '#1B1714', '#3A2B22', '#15110F'];

/** Darken a #rrggbb colour by `k` (0 to 1) for shading. */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.round(v * (1 - k)));
  return `#${[f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)].map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Trousers: two straight legs, a crease down each, darker toward the edges. Shared by the figure and the outfit panel. */
export function PantArt({ color, uid }: { color: string; uid: string }) {
  const base = swatchFor(color);
  const dark = shade(base, 0.28);
  const L = 'M240 1180C226 1290 232 1390 246 1470L284 2446H418L428 1600 430 1180Z';
  const R = 'M620 1180C634 1290 628 1390 614 1470L576 2446H442L432 1600 430 1180Z';
  return (
    <g>
      <defs>
        <linearGradient id={`${uid}-pl`} x1="0" x2="1">
          <stop offset="0" stopColor={dark} /><stop offset=".28" stopColor={base} /><stop offset=".7" stopColor={base} /><stop offset="1" stopColor={shade(base, 0.12)} />
        </linearGradient>
        <linearGradient id={`${uid}-pr`} x1="0" x2="1">
          <stop offset="0" stopColor={shade(base, 0.12)} /><stop offset=".3" stopColor={base} /><stop offset=".72" stopColor={base} /><stop offset="1" stopColor={dark} />
        </linearGradient>
      </defs>
      <path d={L} fill={`url(#${uid}-pl)`} />
      <path d={R} fill={`url(#${uid}-pr)`} />
      {/* crease lines and the inner-leg shadow */}
      <path d="M338 1420 322 2430M522 1420 538 2430" stroke="#000" strokeOpacity=".09" strokeWidth="5" fill="none" />
      <path d="M428 1600 418 2446M432 1600 442 2446" stroke="#000" strokeOpacity=".22" strokeWidth="6" fill="none" />
      {/* hem */}
      <path d="M284 2420H418M442 2420H576" stroke="#000" strokeOpacity=".16" strokeWidth="5" />
    </g>
  );
}

function Shoes({ uid }: { uid: string }) {
  const L = 'M276 2440H420L424 2520C424 2562 384 2578 330 2578 276 2578 260 2548 266 2506Z';
  const R = 'M584 2440H440L436 2520C436 2562 476 2578 530 2578 584 2578 600 2548 594 2506Z';
  return (
    <g fill="#1B1A18">
      <defs>
        <linearGradient id={`${uid}-sh`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3A3835" /><stop offset="1" stopColor="#141312" /></linearGradient>
      </defs>
      <path d={L} fill={`url(#${uid}-sh)`} /><path d={R} fill={`url(#${uid}-sh)`} />
      <path d="M268 2566H424M436 2566H592" stroke="#EDE8DF" strokeOpacity=".5" strokeWidth="8" />
    </g>
  );
}

export function OutfitFigure({ outfit, className = '', priority = false }: { outfit: Outfit; className?: string; priority?: boolean }) {
  const uid = useId().replace(/:/g, '');
  const skin = SKIN[outfit.skin % SKIN.length];
  const hair = HAIR[outfit.skin % HAIR.length];
  const alt = `${outfit.shirt.color} ${outfit.shirt.title} with ${outfit.pant.color} ${outfit.pant.title}`;

  if (outfit.cutout) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={outfit.cutout} alt={alt} loading={priority ? 'eager' : 'lazy'} className={`block h-auto w-full ${className}`}
        style={{ aspectRatio: `${FIGURE_W} / ${FIGURE_H}` }} />
    );
  }

  return (
    <svg viewBox={`0 0 ${FIGURE_W} ${FIGURE_H}`} role="img" aria-label={alt} className={`block h-auto w-full overflow-visible ${className}`}>
      <defs>
        <radialGradient id={`${uid}-fl`} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#000" stopOpacity=".2" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${uid}-hd`} x1="0" x2="1"><stop offset="0" stopColor={shade(skin, 0.14)} /><stop offset=".45" stopColor={skin} /><stop offset="1" stopColor={shade(skin, 0.1)} /></linearGradient>
      </defs>
      {/* floor shadow */}
      <ellipse cx="430" cy="2578" rx="300" ry="30" fill={`url(#${uid}-fl)`} />
      {/* head and neck (faceless) */}
      <rect x="392" y="214" width="76" height="130" rx="30" fill={shade(skin, 0.08)} />
      <ellipse cx="430" cy="146" rx="80" ry="102" fill={`url(#${uid}-hd)`} />
      <path d="M350 140C346 58 410 34 442 36 506 40 516 96 510 142 492 110 470 92 430 92 394 92 366 112 350 140Z" fill={hair} />
      {/* hands, below the cuffs */}
      <ellipse cx="70" cy="1336" rx="34" ry="66" fill={skin} />
      <ellipse cx="790" cy="1336" rx="34" ry="66" fill={skin} />
      <PantArt color={outfit.pant.color} uid={uid} />
      <Shoes uid={uid} />
      {/* the shirt photo sits in the same frame, collar top at y=300, hem at about y=1320 */}
      <image href={outfit.shirtPhoto} x="0" y="276" width="860" height="1120" preserveAspectRatio="xMidYMin meet" />
    </svg>
  );
}
