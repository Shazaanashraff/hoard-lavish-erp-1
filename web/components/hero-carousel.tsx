'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { HeroSlide } from '@/lib/hero-core';

/**
 * The home banner media. One slide is a plain image or a looping muted video; two or more become a carousel:
 * cross-fade, dots, swipe, a Pause button, and a slide moves on after `intervalSec` (images) or when its video ends.
 * It stops moving while the tab is hidden and for people who ask for reduced motion.
 * Sits inside the hero's `overflow-hidden` box and fills it (`absolute inset-0`); the page draws the dark veil over it.
 */
export function HeroCarousel({ slides, intervalSec }: { slides: HeroSlide[]; intervalSec: number }) {
  const many = slides.length > 1;
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reduced, setReduced] = useState(false);
  const touchX = useRef<number | null>(null);

  const go = useCallback((to: number) => setActive(((to % slides.length) + slides.length) % slides.length), [slides.length]);
  const next = useCallback(() => setActive(i => (i + 1) % slides.length), [slides.length]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    const vis = () => setHidden(document.visibilityState === 'hidden');
    sync();
    vis();
    mq.addEventListener('change', sync);
    document.addEventListener('visibilitychange', vis);
    return () => {
      mq.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);

  const moving = many && !paused && !hidden && !reduced;
  const current = slides[active];

  // Images move on by the clock. Videos move on when they end (see SlideMedia); this timer is only the safety net
  // for a video that never finishes (broken file, slow network), so it never gets stuck.
  useEffect(() => {
    if (!moving) return;
    const ms = current.kind === 'VIDEO' ? 45_000 : intervalSec * 1000;
    const t = window.setTimeout(next, ms);
    return () => window.clearTimeout(t);
  }, [moving, active, current.kind, intervalSec, next]);

  return (
    <div
      className="absolute inset-0"
      {...(many ? { role: 'group', 'aria-roledescription': 'carousel', 'aria-label': 'Featured' } : {})}
      onTouchStart={many ? e => { touchX.current = e.touches[0].clientX; } : undefined}
      onTouchEnd={many ? e => {
        const start = touchX.current;
        touchX.current = null;
        if (start === null) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > 50) go(active + (dx < 0 ? 1 : -1));
      } : undefined}
    >
      {/* The slow zoom lives on this inner box only: an animated box traps z-index, which would bury the dots. */}
      <div className="kb absolute inset-0">
      {slides.map((s, i) => (
        <div
          key={`${i}-${s.url}`}
          aria-hidden={i !== active || undefined}
          className={`absolute inset-0 transition-opacity duration-[900ms] ease-in-out motion-reduce:transition-none ${i === active ? 'opacity-100' : 'opacity-0'}`}
        >
          <SlideMedia slide={s} first={i === 0} active={i === active} loop={!many} onEnded={many && i === active && moving ? next : undefined} />
        </div>
      ))}
      </div>

      {many && (
        <div
          className="absolute inset-x-0 top-2 z-[2] flex items-center justify-end gap-2 px-3 md:top-5 md:px-11"
        >
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => go(i)}
              aria-label={`Show slide ${i + 1} of ${slides.length}`}
              aria-current={i === active || undefined}
              className="flex h-8 w-6 items-center justify-center"
            >
              <span className={`block h-[3px] rounded-full bg-cream transition-all duration-300 ${i === active ? 'w-6 opacity-100' : 'w-3 opacity-45'}`} />
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPaused(p => !p)}
            aria-pressed={paused}
            className="ml-2 h-8 px-1 text-xs leading-none text-cream/80"
          >
            {paused ? 'Play' : 'Pause'}
          </button>
        </div>
      )}
    </div>
  );
}

function SlideMedia({ slide, first, active, loop, onEnded }: {
  slide: HeroSlide; first: boolean; active: boolean; loop: boolean; onEnded?: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  // Only the slide in view plays; the others rest on their first frame so they do not use the phone's battery.
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (active) {
      v.currentTime = 0;
      void v.play().catch(() => { /* autoplay blocked or file broken: the poster stays up */ });
    } else {
      v.pause();
    }
  }, [active]);

  if (slide.kind === 'VIDEO') {
    return (
      <video
        ref={ref}
        className="absolute inset-0 h-full w-full object-cover"
        src={slide.url}
        poster={slide.posterUrl ?? undefined}
        autoPlay={first}
        muted
        loop={loop}
        playsInline
        preload={first ? 'auto' : 'none'}
        onEnded={onEnded}
        onError={onEnded}
        aria-hidden
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="absolute inset-0 h-full w-full object-cover"
      src={slide.url}
      alt={slide.alt}
      loading={first ? 'eager' : 'lazy'}
      decoding="async"
      {...(first ? { fetchPriority: 'high' as const } : {})}
    />
  );
}
