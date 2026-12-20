import Link from 'next/link';
import { Garment, swatchFor } from '@/components/garment';
import { availabilityLabel } from '@/lib/catalog-core';
import { formatLKR } from '@/lib/money';
import type { WebProduct } from '@/lib/types';

/** Product tile from the design board: photo, a small tag, name and price on one line, colour dots. */
export function ProductCard({ product, compact = false, newTag = false }: { product: WebProduct; compact?: boolean; newTag?: boolean }) {
  const image = product.media.find(m => m.kind === 'IMAGE');
  const soldOut = product.totalStock <= 0;
  // A number the admin set in the POS shows under the product (urgency); otherwise the usual low-stock tag on the photo.
  const custom = product.urgencyLeft !== null ? availabilityLabel(product.totalStock, 3, product.urgencyLeft) : null;
  const low = !soldOut && !custom && product.totalStock <= 3;
  const tag = soldOut ? 'Sold out' : low ? `Only ${product.totalStock} left` : product.compareAtPrice && product.compareAtPrice > product.minPrice ? 'Offer' : newTag ? 'New' : null;
  const price = product.minPrice === product.maxPrice ? formatLKR(product.minPrice) : `From ${formatLKR(product.minPrice)}`;
  const size = compact ? 'text-[13px]' : 'text-[13px] md:text-[15px]';
  return (
    <Link href={`/products/${product.slug}`} className="press group grid gap-3 text-ink">
      <div className={`relative aspect-[3/4] overflow-hidden ${soldOut ? 'opacity-55' : ''}`}>
        {tag && <span className="absolute left-3 top-3 z-[1] text-xs font-medium">{tag}</span>}
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image.url} alt={image.alt || product.title} loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" />
        ) : (
          <Garment title={product.title} color={product.colors[0]} />
        )}
      </div>
      <div className={`flex items-baseline justify-between gap-2.5 leading-5 ${size}`}>
        <span>{product.title}</span>
        <span className="whitespace-nowrap text-muted">{soldOut ? 'Notify me' : price}</span>
      </div>
      {custom && !soldOut && <p className="-mt-1 text-xs font-medium leading-4 text-gold">{custom}</p>}
      {product.colors.length > 1 && (
        <div className="flex gap-1.5" aria-label={`${product.colors.length} colours`}>
          {product.colors.slice(0, 6).map(c => (
            <span key={c} title={c} className="h-2 w-2 rounded-full shadow-[inset_0_0_0_1px_rgba(27,31,39,.15)] md:h-[9px] md:w-[9px]" style={{ background: swatchFor(c) }} />
          ))}
        </div>
      )}
    </Link>
  );
}
