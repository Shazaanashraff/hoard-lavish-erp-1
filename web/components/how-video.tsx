'use client';

import { useSyncExternalStore } from 'react';

export interface HowVideoSource { src: string; poster?: string | null }

const WIDE = '(min-width: 768px)'; // Tailwind md: the same break where the "How buying works" layout changes
const subscribe = (onChange: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
};

/**
 * The "How buying works" video: the desktop cut (browser window, mouse clicks) on computers and the phone cut (phone frame,
 * finger taps) on phones. Only the one that fits is loaded. Until the page is interactive the matching poster shows.
 */
export function HowVideo({ desktop, phone, label }: { desktop: HowVideoSource; phone: HowVideoSource; label: string }) {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => null);
  const v = wide === null ? null : wide ? desktop : phone;
  return (
    <>
      <picture>
        {desktop.poster && <source media={WIDE} srcSet={desktop.poster} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={phone.poster ?? desktop.poster ?? undefined} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
      </picture>
      {v && (
        <video key={v.src} src={v.src} poster={v.poster ?? undefined} autoPlay muted loop playsInline preload="metadata"
          aria-label={label} className="absolute inset-0 h-full w-full object-cover" />
      )}
    </>
  );
}
