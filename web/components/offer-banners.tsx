import Link from 'next/link';
import type { ReactNode } from 'react';
import { Arrow } from './icons';

export interface OfferBanner {
  title: string;
  text: string;
  ctaLabel: string;
  visual: ReactNode;
  /** True when the visual is an uploaded picture: it fades into the page on the side that meets the words. */
  pictured?: boolean;
  /** Products ticked on the offer, shown under the words. */
  items?: { slug: string; title: string }[];
}

/**
 * Offer banners, mirrored: the first has the picture on the left and the words on the right, the next the other way
 * round. One cream surface all the way across, so there is no line or colour change in the middle. Everything on a
 * banner (picture, headline, words, button, products) is set in the POS offer.
 */
export function OfferBanners({ banners }: { banners: OfferBanner[] }) {
  return (
    <section aria-label="Offers" className="grid pb-24 md:pb-40">
      {banners.map((b, i) => {
        const imageLeft = i % 2 === 0;
        // a picture fades into the cream on the edge that faces the words
        const fade = b.pictured ? (imageLeft ? '[mask-image:linear-gradient(to_right,#000_72%,transparent)]' : '[mask-image:linear-gradient(to_left,#000_72%,transparent)]') : '';
        return (
          <div key={`${b.title}-${i}`} className="grid md:min-h-[560px] md:grid-cols-2">
            <div className={`relative aspect-[4/5] overflow-hidden md:aspect-auto ${imageLeft ? '' : 'md:order-2'}`}>
              <div className={`absolute inset-0 ${fade}`}>{b.visual}</div>
            </div>
            <div className={`flex flex-col justify-center gap-5 px-5 py-12 md:gap-7 md:px-16 md:py-20 ${imageLeft ? '' : 'md:order-1'}`}>
              <p className="mono !text-muted">Offer <span className="tabular-nums">{String(i + 1).padStart(2, '0')}</span></p>
              <h2 className="font-display text-[40px] font-medium leading-[1] tracking-[-0.05em] md:text-[64px]">{b.title}</h2>
              <p className="max-w-[420px] text-[16px] leading-[26px] text-muted md:text-lg md:leading-7">{b.text}</p>
              {b.items && b.items.length > 0 && (
                <ul className="flex max-w-[460px] flex-wrap gap-2" aria-label="In this offer">
                  {b.items.map(it => (
                    <li key={it.slug}><Link href={`/products/${it.slug}`} className="inline-block rounded-full border border-line2 px-3.5 py-1.5 text-[13px] leading-5 transition-colors hover:bg-surf">{it.title}</Link></li>
                  ))}
                </ul>
              )}
              <div className="mt-1"><Link href="/offers" className="btn">{b.ctaLabel}<Arrow /></Link></div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
