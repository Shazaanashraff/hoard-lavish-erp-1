import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="mx-auto max-w-xl page-pad py-24 text-center">
      <p className="text-sm tracking-[0.2em] text-muted">404</p>
      <h1 className="mt-2 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">We couldn’t find that page</h1>
      <p className="mt-2 text-muted">It may have moved, or the product may no longer be on the site.</p>
      <div className="mt-6 flex justify-center gap-3 text-sm">
        <Link href="/" className="btn">Back to the shop</Link>
        <Link href="/search" className="btn-line">Search</Link>
      </div>
    </section>
  );
}
