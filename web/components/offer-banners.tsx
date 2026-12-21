import Link from 'next/link';
import type { ReactNode } from 'react';
import { Arrow } from './icons';

export interface OfferBanner { title: string; text: string; visual: ReactNode }

/**
 * Two (or one) offer banners, mirrored: the first has the picture on the left and the words on the right, the second
 * the picture on the right and the words on the left. Full width, no cards.
 */
export function OfferBanners({ banners }: { banners: OfferBanner[] }) {
  return (
    <section aria-label="Offers" className="grid pb-24 md:pb-40">
      {banners.map((b, i) => {
        const imageLeft = i % 2 === 0;
        const dark = i % 2 === 1;
        return (
          <div key={b.title} className="grid md:min-h-[560px] md:grid-cols-2">
            <div className={`relative aspect-[4/5] overflow-hidden bg-surf md:aspect-auto ${imageLeft ? '' : 'md:order-2'}`}>{b.visual}</div>
            <div className={`flex flex-col justify-center gap-5 px-5 py-12 md:gap-7 md:px-16 md:py-20 ${dark ? 'bg-ink text-cream' : 'bg-paper text-ink'} ${imageLeft ? '' : 'md:order-1'}`}>
              <p className={`mono ${dark ? '!text-cream/60' : '!text-muted'}`}>Offer <span className="tabular-nums">{String(i + 1).padStart(2, '0')}</span></p>
              <h2 className={`font-display text-[40px] font-medium leading-[1] tracking-[-0.05em] md:text-[64px] ${dark ? 'text-cream' : ''}`}>{b.title}</h2>
              <p className={`max-w-[420px] text-[16px] leading-[26px] md:text-lg md:leading-7 ${dark ? 'text-cream/75' : 'text-muted'}`}>{b.text}</p>
              <div className="mt-1"><Link href="/offers" className={dark ? 'btn-cream' : 'btn'}>See the offer<Arrow /></Link></div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
