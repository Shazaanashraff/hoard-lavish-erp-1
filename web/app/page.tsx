import { getProducts } from '@/lib/catalog';
import { ProductCard } from './product-card';

export default async function Home() {
  const products = await getProducts();
  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Shop</h1>
      {products.length === 0 ? (
        <p className="text-neutral-500">No products are published yet. Tick “On website” on products in the POS.</p>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {products.map(p => <ProductCard key={p.id} product={p} />)}
        </div>
      )}
    </section>
  );
}
