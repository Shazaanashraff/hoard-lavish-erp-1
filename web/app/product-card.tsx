import Link from 'next/link';
import { formatLKR } from '@/lib/money';
import type { WebProduct } from '@/lib/types';

/** Placeholder card: fields and layout follow the approved design later (decision B4). */
export function ProductCard({ product }: { product: WebProduct }) {
  const image = product.media.find(m => m.kind === 'IMAGE');
  const soldOut = product.totalStock <= 0;
  return (
    <Link href={`/products/${product.slug}`} className="group block">
      <div className="aspect-[3/4] overflow-hidden bg-neutral-100">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image.url} alt={image.alt || product.title} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-neutral-400">Photo coming soon</div>
        )}
      </div>
      <div className="mt-2 text-sm">
        <p className="font-medium">{product.title}</p>
        <p className={soldOut ? 'text-neutral-400' : ''}>
          {soldOut ? 'Sold out' : product.minPrice === product.maxPrice ? formatLKR(product.minPrice) : `From ${formatLKR(product.minPrice)}`}
        </p>
      </div>
    </Link>
  );
}
