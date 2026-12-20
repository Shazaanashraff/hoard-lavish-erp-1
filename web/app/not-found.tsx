import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="text-sm tracking-[0.2em] text-neutral-500">404</p>
      <h1 className="mt-2 text-2xl font-semibold">We couldn’t find that page</h1>
      <p className="mt-2 text-neutral-600">It may have moved, or the product may no longer be on the site.</p>
      <div className="mt-6 flex justify-center gap-3 text-sm">
        <Link href="/" className="bg-neutral-900 px-5 py-2.5 text-white">Back to the shop</Link>
        <Link href="/search" className="border border-neutral-900 px-5 py-2.5">Search</Link>
      </div>
    </section>
  );
}
