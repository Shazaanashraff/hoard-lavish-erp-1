/**
 * Pure rules for the website banner of an offer. No I/O and no imports, so the store, the POS offer form and the unit
 * tests all use this one file (the POS imports it from `web/lib`).
 *
 * The offer itself (name, description, products, dates) lives in the POS `offers` table and is made in the POS Offers
 * screen. What only the website needs lives in `web_content_blocks`, one row per offer, placement `offer:<offerId>`:
 * `{ show, imageUrl, ctaLabel }`. The banner headline is the offer name, its words are the offer description, and the
 * products shown are the ones ticked on the offer.
 */

export interface OfferBannerData {
  /** Show this offer as a banner on the Home page. */
  show: boolean;
  /** A picture the admin uploaded for the banner (https). With none, the ticked products' photos are used. */
  imageUrl: string | null;
  /** Button text; the button always opens the Offers page. */
  ctaLabel: string;
}

export const OFFER_BANNER_PREFIX = 'offer:';
export const OFFER_CTA_MAX = 28;
export const DEFAULT_OFFER_CTA = 'See the offer';
export const DEFAULT_OFFER_BANNER: OfferBannerData = { show: true, imageUrl: null, ctaLabel: DEFAULT_OFFER_CTA };

export const offerBannerPlacement = (offerId: string) => `${OFFER_BANNER_PREFIX}${offerId}`;
export const offerIdFromPlacement = (placement: string): string | null =>
  placement.startsWith(OFFER_BANNER_PREFIX) && placement.length > OFFER_BANNER_PREFIX.length ? placement.slice(OFFER_BANNER_PREFIX.length) : null;

function safeHttps(u: unknown): string | null {
  if (typeof u !== 'string') return null;
  const s = u.trim();
  if (s.length === 0 || s.length > 2000 || /\s/.test(s)) return null;
  try { return new URL(s).protocol === 'https:' ? s : null; } catch { return null; }
}

/** Whatever is stored → something safe to draw. Anything missing or odd falls back to the defaults. */
export function normalizeOfferBanner(raw: unknown): OfferBannerData {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const cta = typeof o.ctaLabel === 'string' ? o.ctaLabel.trim().slice(0, OFFER_CTA_MAX) : '';
  return {
    show: o.show === false ? false : true,
    imageUrl: safeHttps(o.imageUrl),
    ctaLabel: cta || DEFAULT_OFFER_CTA,
  };
}

/** The JSON that is stored. */
export function offerBannerToData(b: OfferBannerData): OfferBannerData {
  return normalizeOfferBanner(b);
}

/** A sentence for the admin, or null when it can be saved. */
export function validateOfferBanner(b: OfferBannerData): string | null {
  if (b.ctaLabel.trim().length > OFFER_CTA_MAX) return `Button text can be at most ${OFFER_CTA_MAX} characters.`;
  if (b.imageUrl && !safeHttps(b.imageUrl)) return 'The banner picture link must start with https://.';
  return null;
}

/** Offers that opted in to the Home page, best first, at most `max`. Offers with no stored row show by default. */
export function pickHomeOffers<T extends { id: string; priority: number }>(offers: T[], banners: Map<string, OfferBannerData>, max = 3): Array<T & { banner: OfferBannerData }> {
  return offers
    .map(o => ({ ...o, banner: banners.get(o.id) ?? DEFAULT_OFFER_BANNER }))
    .filter(o => o.banner.show)
    .sort((a, b) => b.priority - a.priority)
    .slice(0, max);
}

/**
 * Stock pictures used for an offer banner when the admin has not uploaded one: no-model shots (rail, folded shirts,
 * trousers, flat lay) alternating with the model in different poses. All are shot on the site cream #F4F0E9.
 */
export const OFFER_STOCK_IMAGES: { src: string; alt: string }[] = [
  { src: '/offers/rack.webp', alt: 'Linen shirts on a wooden rail' },
  { src: '/offers/poses-trio.webp', alt: 'The model in three poses' },
  { src: '/offers/folded-shirts.webp', alt: 'Folded linen shirts and white sneakers' },
  { src: '/offers/walking.webp', alt: 'The model walking in an olive shirt' },
  { src: '/offers/trousers.webp', alt: 'Trousers hanging on a rail' },
  { src: '/offers/stool.webp', alt: 'The model sitting on a stool in a mustard shirt' },
  { src: '/offers/flat-lay.webp', alt: 'A mustard shirt, chinos, belt and shoes laid flat' },
  { src: '/offers/leaning.webp', alt: 'The model leaning on the wall, arms folded' },
  { src: '/offers/look-back.webp', alt: 'The model looking back over his shoulder' },
];

/** A stable stock picture for an offer (the same offer always gets the same one). */
export function stockImageFor(offerId: string): { src: string; alt: string } {
  let h = 0;
  for (let i = 0; i < offerId.length; i++) h = (h * 31 + offerId.charCodeAt(i)) >>> 0;
  return OFFER_STOCK_IMAGES[h % OFFER_STOCK_IMAGES.length]!;
}
